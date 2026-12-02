import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  ArrayMinSize,
  IsArray,
  IsEnum,
  IsIn,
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
import { GRNStatus } from '@prisma/client';

const emptyToUndefined = ({ value }: { value: any }) =>
  typeof value === 'string' && value.trim() === ''
    ? undefined
    : typeof value === 'string'
    ? value.trim()
    : value;

export class GRNItemDto {
  @ApiProperty({ description: 'Product variant UUID' })
  @IsUUID('4')
  @IsNotEmpty()
  variantId!: string;

  @ApiPropertyOptional({ enum: ['PIECES', 'CARTONS'], default: 'PIECES' })
  @IsOptional()
  @IsIn(['PIECES', 'CARTONS'])
  receiveUnitType?: 'PIECES' | 'CARTONS' = 'PIECES';

  @ApiPropertyOptional({ description: 'Number of cartons received (when receiving by cartons)', default: 0 })
  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 3 })
  @Min(0)
  cartonsReceived?: number = 0;

  @ApiPropertyOptional({ description: 'Pieces per carton (defaults to item carton size)', default: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  piecesPerCarton?: number;

  @ApiPropertyOptional({ description: 'Additional loose pieces received alongside cartons or in pieces mode', default: 0 })
  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 3 })
  @Min(0)
  loosePiecesReceived?: number = 0;

  @ApiPropertyOptional({ description: 'Quantity ordered on PO (pieces)', default: 0 })
  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 3 })
  @Min(0)
  orderedQuantity?: number = 0;

  @ApiProperty({ description: 'Total physical paid quantity delivered by supplier (in pieces)', example: 100 })
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 3 })
  @Min(0)
  quantityReceived!: number;

  @ApiProperty({ description: 'Good condition paid quantity accepted into warehouse stock (in pieces)', example: 98 })
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 3 })
  @Min(0)
  acceptedQuantity!: number;

  @ApiPropertyOptional({ description: 'Damaged quantity quarantined/rejected (in pieces)', default: 0 })
  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 3 })
  @Min(0)
  damagedQuantity?: number = 0;

  @ApiPropertyOptional({ description: 'Rejected quantity sent back or discarded (in pieces)', default: 0 })
  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 3 })
  @Min(0)
  rejectedQuantity?: number = 0;

  @ApiPropertyOptional({ description: 'Free bonus units provided by supplier (in pieces)', default: 0 })
  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 3 })
  @Min(0)
  freeQuantity?: number = 0;

  @ApiProperty({ description: 'Unit cost per piece', example: 450.0 })
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  unitCost!: number;

  @ApiPropertyOptional({ description: 'Discount amount', default: 0 })
  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  discountAmount?: number = 0;

  @ApiPropertyOptional({ description: 'Tax amount', default: 0 })
  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  taxAmount?: number = 0;

  @ApiPropertyOptional({ description: 'Lot / Batch number', example: 'BATCH-2026-X1' })
  @IsOptional()
  @Transform(emptyToUndefined)
  @IsString()
  batchNumber?: string;

  @ApiPropertyOptional({ description: 'Serial number', example: 'SN-998811' })
  @IsOptional()
  @Transform(emptyToUndefined)
  @IsString()
  serialNumber?: string;

  @ApiPropertyOptional({ description: 'Manufacturing date ISO' })
  @IsOptional()
  @Transform(emptyToUndefined)
  @IsString()
  manufacturingDate?: string;

  @ApiPropertyOptional({ description: 'Expiry date ISO' })
  @IsOptional()
  @Transform(emptyToUndefined)
  @IsString()
  expiryDate?: string;
}

export class CreateGoodsReceivedNoteDto {
  @ApiProperty({ description: 'Supplier UUID' })
  @IsUUID('4')
  @IsNotEmpty()
  supplierId!: string;

  @ApiPropertyOptional({ description: 'Receiving branch UUID' })
  @IsOptional()
  @Transform(emptyToUndefined)
  @IsUUID('4')
  branchId?: string;

  @ApiProperty({ description: 'Destination warehouse UUID' })
  @IsUUID('4')
  @IsNotEmpty()
  warehouseId!: string;

  @ApiPropertyOptional({ description: 'Linked PO UUID if receiving against purchase order' })
  @IsOptional()
  @Transform(emptyToUndefined)
  @IsUUID('4')
  purchaseOrderId?: string;

  @ApiPropertyOptional({ description: 'Supplier Delivery Note / Dispatch Advice reference', example: 'DN-88192' })
  @IsOptional()
  @Transform(emptyToUndefined)
  @IsString()
  deliveryNoteNumber?: string;

  @ApiPropertyOptional({ description: 'Supplier Invoice reference', example: 'INV-44012' })
  @IsOptional()
  @Transform(emptyToUndefined)
  @IsString()
  supplierInvoiceRef?: string;

  @ApiPropertyOptional({ description: 'Vehicle or driver reference', example: 'WP-CAB-1234' })
  @IsOptional()
  @Transform(emptyToUndefined)
  @IsString()
  vehicleReference?: string;

  @ApiPropertyOptional({ description: 'Freight, duty, and landed costs allocated', default: 0 })
  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  landedCosts?: number = 0;

  @ApiPropertyOptional({ description: 'Receiving inspection remarks' })
  @IsOptional()
  @Transform(emptyToUndefined)
  @IsString()
  remarks?: string;

  @ApiProperty({ type: [GRNItemDto], description: 'Received line items' })
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => GRNItemDto)
  items!: GRNItemDto[];
}

export class ListGRNQueryDto {
  @ApiPropertyOptional({ description: 'Filter by supplier UUID' })
  @IsOptional()
  @Transform(emptyToUndefined)
  @IsUUID('4')
  supplierId?: string;

  @ApiPropertyOptional({ description: 'Filter by warehouse UUID' })
  @IsOptional()
  @Transform(emptyToUndefined)
  @IsUUID('4')
  warehouseId?: string;

  @ApiPropertyOptional({ description: 'Filter by branch UUID' })
  @IsOptional()
  @Transform(emptyToUndefined)
  @IsUUID('4')
  branchId?: string;

  @ApiPropertyOptional({ description: 'Filter by Purchase Order UUID' })
  @IsOptional()
  @Transform(emptyToUndefined)
  @IsUUID('4')
  purchaseOrderId?: string;

  @ApiPropertyOptional({ enum: GRNStatus, description: 'Filter by GRN status' })
  @IsOptional()
  @Transform(emptyToUndefined)
  @IsEnum(GRNStatus)
  status?: GRNStatus;

  @ApiPropertyOptional({ description: 'Search by GRN number, delivery note, or supplier invoice' })
  @IsOptional()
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
