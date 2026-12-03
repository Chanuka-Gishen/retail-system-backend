import { Injectable, UnauthorizedException } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { ConfigService } from '@nestjs/config';
import { DatabaseService } from '../../database/database.service';
import { AuthService } from '../auth.service';
import { AnyJwtPayload, AuthenticatedUserContext, MerchantJwtPayload, MerchantUserRole } from '@/common/types';

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy, 'jwt') {
  constructor(
    configService: ConfigService,
    private db: DatabaseService,
    private authService: AuthService,
  ) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: configService.get<string>('JWT_ACCESS_SECRET', 'super-secret-jwt-access-key-development-minimum-32-chars'),
    });
  }

  async validate(payload: AnyJwtPayload): Promise<AuthenticatedUserContext> {
    if (payload.type !== 'access') {
      throw new UnauthorizedException('Invalid token type: expected access token.');
    }

    if (payload.isPlatformUser) {
      return {
        userId: payload.sub,
        email: payload.email,
        role: payload.role,
        isPlatformUser: true,
        permissions: ['*'], // SuperAdmin/Platform roles have global access
      };
    }

    const merchant = payload as MerchantJwtPayload;
    // Resolve live role & permissions so role/custom-role updates take effect immediately without waiting for JWT expiry
    const dbUser = await this.db.merchantUser.findUnique({
      where: { id: merchant.sub },
      select: {
        id: true,
        isActive: true,
        role: true,
        isOwner: true,
        customRole: { select: { permissions: true } },
      },
    });

    if (!dbUser || !dbUser.isActive) {
      throw new UnauthorizedException('User account is inactive or no longer exists.');
    }

    const liveRole = dbUser.role as unknown as MerchantUserRole;
    const livePermissions =
      dbUser.role === 'MERCHANT_OWNER' || dbUser.isOwner
        ? ['*']
        : dbUser.customRole && Array.isArray(dbUser.customRole.permissions)
          ? (dbUser.customRole.permissions as string[])
          : this.authService.getDefaultRolePermissions(liveRole);

    return {
      userId: merchant.sub,
      email: merchant.email,
      merchantId: merchant.merchantId,
      role: dbUser.isOwner ? MerchantUserRole.MERCHANT_OWNER : liveRole,
      branchIds: merchant.branchIds || [],
      warehouseIds: merchant.warehouseIds || [],
      permissions: livePermissions,
      isPlatformUser: false,
    };
  }
}
