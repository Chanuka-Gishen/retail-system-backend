import { Controller, Get, Put, Body, UseGuards } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { MerchantSettingsService } from '../services/merchant-settings.service';
import { UpdateMerchantSettingsDto } from '../dto/settings.dto';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { TenantGuard } from '../../../common/guards/tenant.guard';
import { MerchantOwnerGuard } from '../../../common/guards/merchant-owner.guard';
import { CurrentUser } from '../../../common/decorators/current-user.decorator';
import { AuthenticatedUserContext } from '@/common/types';

@ApiTags('Merchant - Store Settings')
@ApiBearerAuth('JWT-auth')
@UseGuards(JwtAuthGuard, TenantGuard)
@Controller('merchant/settings')
export class MerchantSettingsController {
  constructor(private settingsService: MerchantSettingsService) {}

  @Get()
  @ApiOperation({ summary: 'Get loyalty point value and return ticket expiry defaults/config' })
  async getSettings(@CurrentUser() user: AuthenticatedUserContext) {
    return this.settingsService.getSettings(user.merchantId!);
  }

  @Put()
  @UseGuards(MerchantOwnerGuard)
  @ApiOperation({ summary: 'Update merchant loyalty point value and return ticket expiry hours (Merchant Owner only)' })
  async updateSettings(
    @Body() dto: UpdateMerchantSettingsDto,
    @CurrentUser() user: AuthenticatedUserContext,
  ) {
    return this.settingsService.updateSettings(user.merchantId!, dto, user.userId);
  }
}
