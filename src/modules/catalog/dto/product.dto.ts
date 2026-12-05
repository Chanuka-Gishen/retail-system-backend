import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsArray,
  IsBoolean,
  IsInt,
  IsNumber,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { Transform, Type } from 'class-transformer';

const emptyToUndefined = ({ value }: { value: any }) =>
  typeof value === 'string' && value.trim() === '' ? undefined : typeof value === 'string' ? value.trim() : value;

const emptyToNull = ({ value }: { value: any }) =>
  typeof value === 'string' && value.trim() === '' ? null : typeof value === 'string' ? value.trim() : value;

export class CreateVariantItemDto {
  @ApiProperty({ example: 'PRD-COFFEE-MUG-BLU' })
  @IsString()
  @MinLength(2)
  sku!: string;

  @ApiPropertyOptional({ example: '8901234567890' })
  @IsOptional()
  @Transform(emptyToUndefined)
  @IsString()
  barcode?: string;

  @ApiPropertyOptional({ example: '356789101234567', description: 'IMEI number for mobile/electronic devices' })
  @IsOptional()
  @Transform(emptyToUndefined)
  @IsString()
  imeiNumber?: string;

  @ApiPropertyOptional({ example: 'SN-APPL-998821', description: 'Serial / Part / Asset number for electronics' })
  @IsOptional()
  @Transform(emptyToUndefined)
  @IsString()
  serialNumber?: string;

  @ApiProperty({ example: 'Ceramic Coffee Mug - Royal Blue' })
  @IsString()
  @MinLength(1)
  variantName!: string;

  @ApiPropertyOptional({ example: { Color: 'Royal Blue', Size: '350ml' } })
  @IsOptional()
  @IsObject()
  attributeValues?: Record<string, any>;

  @ApiProperty({ example: 450.0 })
  @IsNumber()
  @Min(0)
  costPrice!: number;

  @ApiProperty({ example: 850.0 })
  @IsNumber()
  @Min(0)
  sellingPrice!: number;

  @ApiPropertyOptional({ example: 750.0 })
  @IsOptional()
  @IsNumber()
  @Min(0)
  minSellingPrice?: number;

  @ApiPropertyOptional({ example: 10, default: 10 })
  @IsOptional()
  @IsNumber()
  @Min(0)
  reorderPoint?: number;

  @ApiPropertyOptional({ example: 10.0, description: 'Default variant discount percentage', default: 0 })
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  discountPercentage?: number;

  @ApiPropertyOptional({ example: 50.0, description: 'Default variant flat discount amount', default: 0 })
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  discountAmount?: number;

  @ApiPropertyOptional({ example: 12, description: 'Number of pieces per carton', default: 1 })
  @IsOptional()
  @IsInt()
  @Min(1)
  piecesPerCarton?: number;
}

export class CreateProductDto {
  @ApiPropertyOptional({ example: 'ITM-0001', description: 'Item code / SKU (auto-generated if left blank)' })
  @IsOptional()
  @Transform(emptyToUndefined)
  @IsString()
  @MinLength(2)
  code?: string;

  @ApiProperty({ example: 'Premium Ceramic Coffee Mug' })
  @IsString()
  @MinLength(2)
  name!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  description?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(emptyToUndefined)
  @IsUUID('4')
  categoryId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(emptyToUndefined)
  @IsUUID('4')
  brandId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(emptyToUndefined)
  @IsUUID('4')
  taxProfileId?: string;

  @ApiPropertyOptional({ default: 'PCS' })
  @IsOptional()
  @IsString()
  unit?: string;

  @ApiPropertyOptional({ example: 12, description: 'Pieces per carton for wholesale/GRN conversion', default: 1 })
  @IsOptional()
  @IsInt()
  @Min(1)
  piecesPerCarton?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(emptyToUndefined)
  @IsString()
  imageUrl?: string;

  @ApiPropertyOptional({ example: 'SKU', description: 'Primary identifier mode: SKU, IMEI, or SERIAL' })
  @IsOptional()
  @Transform(emptyToUndefined)
  @IsString()
  itemIdentifierType?: string;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  hasVariants?: boolean;

  // Single default variant fields (used when hasVariants is false)
  @ApiPropertyOptional({ example: '8901234567890' })
  @IsOptional()
  @Transform(emptyToUndefined)
  @IsString()
  barcode?: string;

  @ApiPropertyOptional({ example: '356789101234567', description: 'IMEI number for mobile/electronic devices' })
  @IsOptional()
  @Transform(emptyToUndefined)
  @IsString()
  imeiNumber?: string;

  @ApiPropertyOptional({ example: 'SN-APPL-998821', description: 'Serial / Part / Asset number for electronics' })
  @IsOptional()
  @Transform(emptyToUndefined)
  @IsString()
  serialNumber?: string;

  @ApiPropertyOptional({ example: 450.0 })
  @IsOptional()
  @IsNumber()
  @Min(0)
  costPrice?: number;

  @ApiPropertyOptional({ example: 850.0 })
  @IsOptional()
  @IsNumber()
  @Min(0)
  sellingPrice?: number;

  @ApiPropertyOptional({ example: 750.0 })
  @IsOptional()
  @IsNumber()
  @Min(0)
  minSellingPrice?: number;

  @ApiPropertyOptional({ example: 10 })
  @IsOptional()
  @IsNumber()
  @Min(0)
  reorderPoint?: number;

  @ApiPropertyOptional({ example: 10.0, description: 'Default single variant discount percentage', default: 0 })
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  discountPercentage?: number;

  @ApiPropertyOptional({ example: 50.0, description: 'Default single variant discount amount', default: 0 })
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  discountAmount?: number;

  // Multi-variant array (used when hasVariants is true)
  @ApiPropertyOptional({ type: [CreateVariantItemDto] })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => CreateVariantItemDto)
  variants?: CreateVariantItemDto[];
}

export class UpdateProductDto {
  @ApiPropertyOptional()
  @IsOptional()
  @Transform(emptyToUndefined)
  @IsString()
  name?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(emptyToNull)
  @IsString()
  description?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(emptyToNull)
  @IsUUID('4')
  categoryId?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(emptyToNull)
  @IsUUID('4')
  brandId?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(emptyToNull)
  @IsUUID('4')
  taxProfileId?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  unit?: string;

  @ApiPropertyOptional({ example: 12, description: 'Pieces per carton' })
  @IsOptional()
  @IsInt()
  @Min(1)
  piecesPerCarton?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(emptyToNull)
  @IsString()
  imageUrl?: string | null;

  @ApiPropertyOptional({ example: 'SKU' })
  @IsOptional()
  @Transform(emptyToUndefined)
  @IsString()
  itemIdentifierType?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

export class UpdateVariantDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  variantName?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(emptyToNull)
  @IsString()
  barcode?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(emptyToNull)
  @IsString()
  imeiNumber?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(emptyToNull)
  @IsString()
  serialNumber?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber()
  @Min(0)
  costPrice?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber()
  @Min(0)
  sellingPrice?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber()
  @Min(0)
  minSellingPrice?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber()
  @Min(0)
  reorderPoint?: number;

  @ApiPropertyOptional({ example: 10.0, description: 'Discount percentage' })
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  discountPercentage?: number;

  @ApiPropertyOptional({ example: 50.0, description: 'Discount amount' })
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  discountAmount?: number;

  @ApiPropertyOptional({ example: 12, description: 'Pieces per carton' })
  @IsOptional()
  @IsInt()
  @Min(1)
  piecesPerCarton?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}
