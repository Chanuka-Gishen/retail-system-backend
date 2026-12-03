import {
  Injectable,
  CanActivate,
  ExecutionContext,
  ForbiddenException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { AuthenticatedUserContext, PlatformUserRole, MerchantUserRole } from '@/common/types';
import { PERMISSIONS_KEY } from '../decorators/require-permissions.decorator';

@Injectable()
export class PermissionsGuard implements CanActivate {
  constructor(private reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const requiredPermissions = this.reflector.getAllAndOverride<string[]>(PERMISSIONS_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    if (!requiredPermissions || requiredPermissions.length === 0) {
      return true;
    }

    const request = context.switchToHttp().getRequest();
    const user = request.user as AuthenticatedUserContext | undefined;

    if (!user) {
      throw new ForbiddenException('Access denied: unauthenticated.');
    }

    // Super Admin and Merchant Owner have wildcard administrative permissions
    if (
      user.role === PlatformUserRole.SUPER_ADMIN ||
      user.role === MerchantUserRole.MERCHANT_OWNER
    ) {
      return true;
    }

    const userPermissions = user.permissions || [];
    if (userPermissions.includes('*')) {
      return true;
    }

    const userPermSet = new Set(userPermissions);
    const matchesPermission = (required: string): boolean => {
      if (userPermSet.has(required)) return true;
      const [mod] = required.split('.');
      if (mod && userPermSet.has(`${mod}.manage`)) return true;
      if (required === 'catalog.product.view' && (userPermSet.has('catalog.product.manage') || userPermSet.has('catalog.pricing.manage'))) return true;
      if (required === 'customer.view' && (userPermSet.has('customer.create') || userPermSet.has('customer.manage'))) return true;
      if (required === 'accounting.view' && (userPermSet.has('accounting.journal.manage') || userPermSet.has('accounting.reports.view') || userPermSet.has('accounting.coa.manage'))) return true;
      if (required === 'merchant.settings.view' && userPermSet.has('merchant.settings.edit')) return true;
      return false;
    };

    // Route grants access if the user holds ANY of the declared permissions for the action
    const hasPermission = requiredPermissions.some((perm) => matchesPermission(perm));

    if (!hasPermission) {
      throw new ForbiddenException('Access denied: insufficient permissions.');
    }

    return true;
  }
}
