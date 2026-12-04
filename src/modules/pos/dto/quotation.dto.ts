import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  ArrayMinSize,
  IsArray,
  IsDateString,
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
import { QuotationStatus } from '@prisma/client';
import { TenderPaymentDto } from './checkout.dto';

export class QuotationItemDto {
  @ApiProperty({ description: 'Product variant UUID' })
  @IsUUID('4')
  @IsNotEmpty()
  variantId!: string;

  @ApiProperty({ example: 2.0, description: 'Quoted quantity' })
  @IsNumber({ maxDecimalPlaces: 3 })
  @Min(0.001)
  quantity!: number;

  @ApiPropertyOptional({
    example: 720.0,
    description: 'Custom quoted unit price (defaults to catalog variant sellingPrice if omitted)',
  })
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  unitPrice?: number;

  @ApiPropertyOptional({ example: 0, description: 'Line discount amount', default: 0 })
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  discountAmount?: number = 0;

  @ApiPropertyOptional({ description: 'Optional line item note' })
  @IsOptional()
  @IsString()
  notes?: string;
}

export class CreateQuotationDto {
  @ApiPropertyOptional({ description: 'Branch UUID (defaults to main active branch)' })
  @IsOptional()
  @Transform(({ value }) => (!value || value === '' ? undefined : value))
  @IsUUID('4')
  branchId?: string;

  @ApiPropertyOptional({ description: 'Warehouse UUID (defaults to branch defaultWarehouseId)' })
  @IsOptional()
  @Transform(({ value }) => (!value || value === '' ? undefined : value))
  @IsUUID('4')
  warehouseId?: string;

  @ApiPropertyOptional({ description: 'Customer UUID' })
  @IsOptional()
  @Transform(({ value }) => (!value || value === '' ? undefined : value))
  @IsUUID('4')
  customerId?: string;

  @ApiPropertyOptional({ description: 'Optional manual quotation number (auto-generated QUO-... if omitted)' })
  @IsOptional()
  @Transform(({ value }) =>
    !value || (typeof value === 'string' && value.trim() === '')
      ? undefined
      : typeof value === 'string'
        ? value.trim()
        : value,
  )
  @IsString()
  quotationNumber?: string;

  @ApiPropertyOptional({ description: 'Quotation validity date (ISO string)' })
  @IsOptional()
  @IsDateString()
  validUntil?: string;

  @ApiPropertyOptional({ example: 0, description: 'Bill/cart level discount amount', default: 0 })
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  discountAmount?: number = 0;

  @ApiPropertyOptional({ description: 'Quotation remarks or terms' })
  @IsOptional()
  @IsString()
  notes?: string;

  @ApiProperty({ type: [QuotationItemDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => QuotationItemDto)
  items!: QuotationItemDto[];
}

export class UpdateQuotationDto {
  @ApiPropertyOptional({ description: 'Customer UUID' })
  @IsOptional()
  @Transform(({ value }) => (value === '' ? null : value))
  customerId?: string | null;

  @ApiPropertyOptional({ description: 'Quotation validity date (ISO string)' })
  @IsOptional()
  @Transform(({ value }) => (value === '' ? null : value))
  validUntil?: string | null;

  @ApiPropertyOptional({ example: 0, description: 'Bill/cart level discount amount' })
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  discountAmount?: number;

  @ApiPropertyOptional({ description: 'Quotation remarks or terms' })
  @IsOptional()
  @IsString()
  notes?: string;

  @ApiPropertyOptional({ type: [QuotationItemDto] })
  @IsOptional()
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => QuotationItemDto)
  items?: QuotationItemDto[];
}

export class ConvertQuotationItemDto {
  @ApiProperty({ description: 'QuotationItem UUID to convert into the sale' })
  @IsUUID('4')
  @IsNotEmpty()
  quotationItemId!: string;

  @ApiPropertyOptional({ description: 'Quantity to convert (defaults to full remaining quoted quantity)' })
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 3 })
  @Min(0.001)
  quantity?: number;

  @ApiPropertyOptional({ description: 'Optional overridden custom unit price (defaults to quoted unitPrice)' })
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  unitPrice?: number;

  @ApiPropertyOptional({ description: 'Optional overridden discount amount (defaults to proportional quoted discount)' })
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  discountAmount?: number;

  @ApiPropertyOptional({ description: 'Optional specific batch UUID' })
  @IsOptional()
  @Transform(({ value }) => (!value || value === '' ? undefined : value))
  @IsUUID('4')
  batchId?: string;
}

export class ConvertQuotationToSaleDto {
  @ApiPropertyOptional({ description: 'Branch UUID (defaults to quotation branch)' })
  @IsOptional()
  @Transform(({ value }) => (!value || value === '' ? undefined : value))
  @IsUUID('4')
  branchId?: string;

  @ApiPropertyOptional({ description: 'Warehouse UUID (defaults to quotation warehouse)' })
  @IsOptional()
  @Transform(({ value }) => (!value || value === '' ? undefined : value))
  @IsUUID('4')
  warehouseId?: string;

  @ApiPropertyOptional({ description: 'POS Terminal UUID' })
  @IsOptional()
  @Transform(({ value }) => (!value || value === '' ? undefined : value))
  @IsUUID('4')
  posTerminalId?: string;

  @ApiPropertyOptional({ description: 'Cash Session UUID' })
  @IsOptional()
  @Transform(({ value }) => (!value || value === '' ? undefined : value))
  @IsUUID('4')
  cashSessionId?: string;

  @ApiPropertyOptional({ description: 'Override Customer UUID (defaults to quotation customer)' })
  @IsOptional()
  @Transform(({ value }) => (!value || value === '' ? undefined : value))
  @IsUUID('4')
  customerId?: string;

  @ApiPropertyOptional({ description: 'Optional custom invoice number (auto INV-... if omitted)' })
  @IsOptional()
  @Transform(({ value }) => (!value || value === '' ? undefined : value))
  @IsString()
  invoiceNumber?: string;

  @ApiPropertyOptional({ description: 'Cart level discount amount' })
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  cartDiscountAmount?: number;

  @ApiProperty({ type: [ConvertQuotationItemDto], description: 'Selected quotation items to convert into sale' })
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => ConvertQuotationItemDto)
  items!: ConvertQuotationItemDto[];

  @ApiProperty({ type: [TenderPaymentDto], description: 'Tender payments covering the converted sale total' })
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => TenderPaymentDto)
  payments!: TenderPaymentDto[];
}

export class ListQuotationsQueryDto {
  @ApiPropertyOptional({ default: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number = 1;

  @ApiPropertyOptional({ default: 20 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  limit?: number = 20;

  @ApiPropertyOptional({ description: 'Search by quotation number or customer name/phone' })
  @IsOptional()
  @IsString()
  search?: string;

  @ApiPropertyOptional({ enum: QuotationStatus })
  @IsOptional()
  @IsEnum(QuotationStatus)
  status?: QuotationStatus;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID('4')
  customerId?: string;
}
