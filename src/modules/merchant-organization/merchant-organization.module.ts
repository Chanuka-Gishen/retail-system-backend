import { Module } from '@nestjs/common';
import { BranchController } from './controllers/branch.controller';
import { WarehouseController } from './controllers/warehouse.controller';
import { MerchantUserController } from './controllers/merchant-user.controller';
import { RoleController } from './controllers/role.controller';
import { MerchantBillingController } from './controllers/merchant-billing.controller';
import { MerchantSettingsController } from './controllers/merchant-settings.controller';
import { BranchService } from './services/branch.service';
import { WarehouseService } from './services/warehouse.service';
import { MerchantUserService } from './services/merchant-user.service';
import { RoleService } from './services/role.service';
import { MerchantBillingService } from './services/merchant-billing.service';
import { MerchantSettingsService } from './services/merchant-settings.service';

@Module({
  controllers: [
    BranchController,
    WarehouseController,
    MerchantUserController,
    RoleController,
    MerchantBillingController,
    MerchantSettingsController,
  ],
  providers: [
    BranchService,
    WarehouseService,
    MerchantUserService,
    RoleService,
    MerchantBillingService,
    MerchantSettingsService,
  ],
  exports: [
    BranchService,
    WarehouseService,
    MerchantUserService,
    RoleService,
    MerchantBillingService,
    MerchantSettingsService,
  ],
})
export class MerchantOrganizationModule {}
