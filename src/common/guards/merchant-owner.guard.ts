import {
  Injectable,
  CanActivate,
  ExecutionContext,
  ForbiddenException,
} from '@nestjs/common';
import { AuthenticatedUserContext, PlatformUserRole, MerchantUserRole } from '@/common/types';

/**
 * Restricts route access exclusively to the Merchant Owner (not staff) or Platform Super Admin.
 */
@Injectable()
export class MerchantOwnerGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest();
    const user = request.user as AuthenticatedUserContext | undefined;

    if (!user) {
      throw new ForbiddenException('Access denied: unauthenticated.');
    }

    if (
      user.role === PlatformUserRole.SUPER_ADMIN ||
      user.role === MerchantUserRole.MERCHANT_OWNER
    ) {
      return true;
    }

    throw new ForbiddenException(
      'Access denied: only the Merchant Owner or Super Admin is permitted to perform this action.',
    );
  }
}
