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
import { CreditNoteStatus } from '@prisma/client';

const emptyToUndefined = ({ value }: { value: any }) =>
  typeof value === 'string' && value.trim() === '' ? undefined : typeof value === 'string' ? value.trim() : value;

export class CreditNoteItemDto {
  @ApiPropertyOptional({ description: 'Optional catalog ProductVariant UUID' })
  @IsOptional()
  @Transform(emptyToUndefined)
  @IsUUID('4')
  variantId?: string;

  @ApiProperty({ example: 'Samsung Galaxy S23 screen allowance / returned unit' })
  @IsString()
  @IsNotEmpty()
  description!: string;

  @ApiPropertyOptional({ example: '356789101234567' })
  @IsOptional()
  @Transform(emptyToUndefined)
  @IsString()
  imeiNumber?: string;

  @ApiPropertyOptional({ example: 'SN-12345' })
  @IsOptional()
  @Transform(emptyToUndefined)
  @IsString()
  serialNumber?: string;

  @ApiProperty({ example: 1 })
  @IsNumber({ maxDecimalPlaces: 3 })
  @Min(0.001)
  quantity!: number;

  @ApiProperty({ example: 15000 })
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  unitPrice!: number;

  @ApiPropertyOptional({ description: 'Restock quantity back into warehouse inventory', default: false })
  @IsOptional()
  @IsBoolean()
  restockToInventory?: boolean = false;
}

export class CreateCreditNoteDto {
  @ApiProperty({ description: 'Branch UUID' })
  @IsUUID('4')
  @IsNotEmpty()
  branchId!: string;

  @ApiPropertyOptional({ description: 'Warehouse UUID for inventory restock' })
  @IsOptional()
  @Transform(emptyToUndefined)
  @IsUUID('4')
  warehouseId?: string;

  @ApiPropertyOptional({ description: 'Registered Customer UUID' })
  @IsOptional()
  @Transform(emptyToUndefined)
  @IsUUID('4')
  customerId?: string;

  @ApiPropertyOptional({ description: 'Optional original Sales Invoice UUID' })
  @IsOptional()
  @Transform(emptyToUndefined)
  @IsUUID('4')
  saleId?: string;

  @ApiPropertyOptional({ description: 'Optional PARTIALLY_PAID invoice UUID to apply this credit note to immediately' })
  @IsOptional()
  @Transform(emptyToUndefined)
  @IsUUID('4')
  applyToSaleId?: string;

  @ApiPropertyOptional({ example: 'SALES_ADJUSTMENT', default: 'SALES_ADJUSTMENT' })
  @IsOptional()
  @IsString()
  sourceType?: string = 'SALES_ADJUSTMENT';

  @ApiPropertyOptional({ example: 'Price match credit / returned accessory' })
  @IsOptional()
  @IsString()
  reason?: string;

  @ApiPropertyOptional({ example: 0, default: 0 })
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  taxAmount?: number = 0;

  @ApiPropertyOptional({ description: 'Optional expiry date ISO string' })
  @IsOptional()
  @Transform(emptyToUndefined)
  @IsString()
  expiresAt?: string;

  @ApiProperty({ type: [CreditNoteItemDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => CreditNoteItemDto)
  items!: CreditNoteItemDto[];
}

export class ApplyCreditNoteDto {
  @ApiProperty({ description: 'Target PARTIALLY_PAID Sales Invoice UUID' })
  @IsUUID('4')
  @IsNotEmpty()
  saleId!: string;

  @ApiPropertyOptional({ description: 'Amount to apply (defaults to min(remaining credit note, invoice due))' })
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.01)
  amount?: number;
}

export class ListCreditNotesQueryDto {
  @ApiPropertyOptional()
  @IsOptional()
  @Transform(emptyToUndefined)
  @IsUUID('4')
  customerId?: string;

  @ApiPropertyOptional({ enum: CreditNoteStatus })
  @IsOptional()
  @Transform(emptyToUndefined)
  @IsEnum(CreditNoteStatus)
  status?: CreditNoteStatus;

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
