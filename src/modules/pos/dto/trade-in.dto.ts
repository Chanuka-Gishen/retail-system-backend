import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Min,
  ValidateNested,
} from 'class-validator';
import { Transform, Type } from 'class-transformer';
import { TradeInStatus } from '@prisma/client';
import { CartItemDto, TenderPaymentDto } from './checkout.dto';

const emptyToUndefined = ({ value }: { value: any }) =>
  typeof value === 'string' && value.trim() === '' ? undefined : typeof value === 'string' ? value.trim() : value;

export class TradeInNewPurchaseDto {
  @ApiProperty({ type: [CartItemDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => CartItemDto)
  items!: CartItemDto[];

  @ApiPropertyOptional({ enum: ['INVOICE', 'POS'], default: 'INVOICE' })
  @IsOptional()
  @IsString()
  settlementChannel?: 'INVOICE' | 'POS' = 'INVOICE';

  @ApiPropertyOptional({ example: 0, default: 0 })
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  cartDiscountAmount?: number = 0;

  @ApiPropertyOptional({ type: [TenderPaymentDto], description: 'Additional cash/card/bank payments beyond trade-in value' })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => TenderPaymentDto)
  payments?: TenderPaymentDto[];

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(emptyToUndefined)
  @IsString()
  dueDate?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(emptyToUndefined)
  @IsString()
  notes?: string;
}

export class CreateTradeInDto {
  @ApiProperty({ description: 'Branch UUID' })
  @IsUUID('4')
  @IsNotEmpty()
  branchId!: string;

  @ApiPropertyOptional({ description: 'Destination warehouse UUID where traded item returns to stock' })
  @IsOptional()
  @Transform(emptyToUndefined)
  @IsUUID('4')
  warehouseId?: string;

  @ApiPropertyOptional({ description: 'Customer UUID' })
  @IsOptional()
  @Transform(emptyToUndefined)
  @IsUUID('4')
  customerId?: string;

  @ApiPropertyOptional({ description: 'Original sale/invoice UUID if item was originally sold here' })
  @IsOptional()
  @Transform(emptyToUndefined)
  @IsUUID('4')
  originalSaleId?: string;

  @ApiPropertyOptional({ description: 'Existing catalog ProductVariant UUID to restock into (optional: creates Pre-Owned/Trade-In SKU if omitted)' })
  @IsOptional()
  @Transform(emptyToUndefined)
  @IsUUID('4')
  receivedVariantId?: string;

  @ApiProperty({ example: 'iPhone 14 Pro 256GB (Space Black)' })
  @IsString()
  @IsNotEmpty()
  itemName!: string;

  @ApiPropertyOptional({ example: 'IPH14PRO-256' })
  @IsOptional()
  @Transform(emptyToUndefined)
  @IsString()
  itemCode?: string;

  @ApiPropertyOptional({ example: '356789101234567' })
  @IsOptional()
  @Transform(emptyToUndefined)
  @IsString()
  imeiNumber?: string;

  @ApiPropertyOptional({ example: 'SN-F2L99210' })
  @IsOptional()
  @Transform(emptyToUndefined)
  @IsString()
  serialNumber?: string;

  @ApiPropertyOptional({ example: 'GOOD', default: 'GOOD' })
  @IsOptional()
  @IsString()
  conditionGrade?: string = 'GOOD';

  @ApiPropertyOptional({ example: '87% battery health, minor bezel wear' })
  @IsOptional()
  @Transform(emptyToUndefined)
  @IsString()
  conditionNotes?: string;

  @ApiPropertyOptional({ example: 1, default: 1 })
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 3 })
  @Min(0.001)
  quantity?: number = 1;

  @ApiPropertyOptional({ example: 280000 })
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  originalSoldPrice?: number;

  @ApiProperty({ example: 165000, description: 'Reduced trade-in valuation credited to customer and recorded as batch inventory cost' })
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.01)
  tradeInValue!: number;

  @ApiPropertyOptional({ example: 195000, description: 'Resale selling price for the traded-in unit (defaults to tradeInValue)' })
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.01)
  resaleSellingPrice?: number;

  @ApiPropertyOptional({ enum: ['APPLY_TO_PURCHASE', 'ISSUE_CREDIT_NOTE'], default: 'APPLY_TO_PURCHASE' })
  @IsOptional()
  @IsString()
  settlementMode?: 'APPLY_TO_PURCHASE' | 'ISSUE_CREDIT_NOTE' = 'APPLY_TO_PURCHASE';

  @ApiPropertyOptional({ description: 'Create a distinct Pre-Owned/Trade-In SKU in catalog when restocking', default: false })
  @IsOptional()
  @IsBoolean()
  createDedicatedUsedItem?: boolean = false;

  @ApiPropertyOptional({ type: TradeInNewPurchaseDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => TradeInNewPurchaseDto)
  newPurchase?: TradeInNewPurchaseDto;
}

export class ListTradeInsQueryDto {
  @ApiPropertyOptional({ enum: TradeInStatus })
  @IsOptional()
  @Transform(emptyToUndefined)
  @IsEnum(TradeInStatus)
  status?: TradeInStatus;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(emptyToUndefined)
  @IsString()
  period?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(emptyToUndefined)
  @IsString()
  search?: string;

  @ApiPropertyOptional({ default: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page: number = 1;

  @ApiPropertyOptional({ default: 20 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  limit: number = 20;
}
