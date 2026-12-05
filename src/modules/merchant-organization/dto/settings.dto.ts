import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsEnum, IsInt, IsNumber, IsOptional, Max, Min } from 'class-validator';
import { MerchantShopType } from '@/common/types';

export class UpdateMerchantSettingsDto {
  @ApiPropertyOptional({ enum: MerchantShopType, example: MerchantShopType.RETAIL, description: 'Shop business category (RETAIL vs MOBILE_ELECTRONICS)' })
  @IsOptional()
  @IsEnum(MerchantShopType)
  shopType?: MerchantShopType;

  @ApiPropertyOptional({ example: 1.0, description: 'Currency value (LKR) of 1 customer loyalty point' })
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.01)
  loyaltyPointValue?: number;

  @ApiPropertyOptional({ example: 100.0, description: 'Spend amount (LKR) required to earn 1 customer loyalty point' })
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(1)
  loyaltyEarnAmount?: number;

  @ApiPropertyOptional({ example: 24, description: 'Item-to-item exchange return ticket validity duration in hours' })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(720)
  exchangeVoucherExpiryHours?: number;
}
