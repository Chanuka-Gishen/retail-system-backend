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
import { Type, Transform } from 'class-transformer';
import { SaleStatus, TenderType } from '@prisma/client';

export class CartItemDto {
  @ApiProperty({ description: 'Product variant UUID' })
  @IsUUID('4')
  @IsNotEmpty()
  variantId!: string;

  @ApiProperty({ example: 2.0, description: 'Sold quantity' })
  @IsNumber({ maxDecimalPlaces: 3 })
  @Min(0.001)
  quantity!: number;

  @ApiPropertyOptional({
    example: 750.0,
    description: 'Unit selling price (defaults to catalog variant sellingPrice if omitted)',
  })
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  unitPrice?: number;

  @ApiPropertyOptional({ example: 50.0, description: 'Item line discount amount', default: 0 })
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  discountAmount?: number = 0;

  @ApiPropertyOptional({ description: 'Optional specific ProductBatch UUID chosen by cashier (if omitted, FEFO/FIFO applies)' })
  @IsOptional()
  @IsUUID('4')
  batchId?: string;

  @ApiPropertyOptional({ description: 'Optional QuotationItem UUID when converting from a quotation' })
  @IsOptional()
  @Transform(({ value }) => (!value || value === '' ? undefined : value))
  @IsUUID('4')
  quotationItemId?: string;

  @ApiPropertyOptional({ description: 'Optional IMEI number captured on this sale line' })
  @IsOptional()
  @Transform(({ value }) => (!value || typeof value === 'string' && value.trim() === '' ? undefined : typeof value === 'string' ? value.trim() : value))
  @IsString()
  imeiNumber?: string;

  @ApiPropertyOptional({ description: 'Optional Serial number captured on this sale line' })
  @IsOptional()
  @Transform(({ value }) => (!value || typeof value === 'string' && value.trim() === '' ? undefined : typeof value === 'string' ? value.trim() : value))
  @IsString()
  serialNumber?: string;
}

export class TenderPaymentDto {
  @ApiProperty({ enum: TenderType, example: TenderType.CASH, description: 'Payment tender type' })
  @IsEnum(TenderType)
  @IsNotEmpty()
  tenderType!: TenderType;

  @ApiProperty({ example: 1500.0, description: 'Amount tendered with this payment method' })
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.01)
  amount!: number;

  @ApiPropertyOptional({
    example: 'AUTH-VISA-998822',
    description: 'Card authorization code, slip reference, or transaction id',
  })
  @IsOptional()
  @IsString()
  referenceNumber?: string;
}

export class CreateCheckoutDto {
  @ApiProperty({ description: 'Branch UUID where sale occurred' })
  @IsUUID('4')
  @IsNotEmpty()
  branchId!: string;

  @ApiPropertyOptional({
    description: 'Warehouse UUID from which stock is deducted (defaults to branch defaultWarehouseId if omitted)',
  })
  @IsOptional()
  @Transform(({ value }) => (!value || value === '' ? undefined : value))
  @IsUUID('4')
  warehouseId?: string;

  @ApiPropertyOptional({ description: 'POS Terminal UUID' })
  @IsOptional()
  @Transform(({ value }) => (!value || value === '' ? undefined : value))
  @IsUUID('4')
  posTerminalId?: string;

  @ApiPropertyOptional({ description: 'Cash Drawer Session UUID (auto-detected from active terminal if omitted)' })
  @IsOptional()
  @Transform(({ value }) => (!value || value === '' ? undefined : value))
  @IsUUID('4')
  cashSessionId?: string;

  @ApiPropertyOptional({ description: 'Customer UUID for member loyalty and credit sales' })
  @IsOptional()
  @Transform(({ value }) => (!value || value === '' ? undefined : value))
  @IsUUID('4')
  customerId?: string;

  @ApiPropertyOptional({
    example: 'INV-BR-01-00001',
    description: 'Optional custom invoice number (auto-generated in sequential order if omitted)',
  })
  @IsOptional()
  @Transform(({ value }) => (!value || typeof value === 'string' && value.trim() === '' ? undefined : typeof value === 'string' ? value.trim() : value))
  @IsString()
  invoiceNumber?: string;

  @ApiPropertyOptional({
    example: 'op-pos01-uuid-12345',
    description: 'Client-generated idempotency operation ID (prevents double charging / duplicate checkout)',
  })
  @IsOptional()
  @IsString()
  clientOperationId?: string;

  @ApiPropertyOptional({ description: 'Optional source Quotation UUID when converting quotation to sale' })
  @IsOptional()
  @Transform(({ value }) => (!value || value === '' ? undefined : value))
  @IsUUID('4')
  quotationId?: string;

  @ApiPropertyOptional({ example: 0, description: 'Additional cart-level discount amount', default: 0 })
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  cartDiscountAmount?: number = 0;

  @ApiProperty({ type: [CartItemDto], description: 'Items in the checkout basket' })
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => CartItemDto)
  items!: CartItemDto[];

  @ApiProperty({ type: [TenderPaymentDto], description: 'Payment tender allocations (supports split payment)' })
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => TenderPaymentDto)
  payments!: TenderPaymentDto[];

  @ApiPropertyOptional({ description: 'Whether this checkout was recorded offline and synced', default: false })
  @IsOptional()
  @IsBoolean()
  isOfflineSync?: boolean = false;

  @ApiPropertyOptional({ description: 'Original timestamp when offline checkout occurred' })
  @IsOptional()
  @IsString()
  completedAt?: string;

  @ApiPropertyOptional({ description: 'Due date for invoice payments' })
  @IsOptional()
  @IsString()
  dueDate?: string;

  @ApiPropertyOptional({ description: 'Invoice notes or trade-in reference' })
  @IsOptional()
  @IsString()
  notes?: string;
}

export class CreateSalesInvoiceDto {
  @ApiProperty({ description: 'Branch UUID where invoice is issued' })
  @IsUUID('4')
  @IsNotEmpty()
  branchId!: string;

  @ApiPropertyOptional({ description: 'Warehouse UUID for stock deduction (defaults to branch defaultWarehouseId)' })
  @IsOptional()
  @Transform(({ value }) => (!value || value === '' ? undefined : value))
  @IsUUID('4')
  warehouseId?: string;

  @ApiPropertyOptional({ description: 'Customer UUID (required if partially paid or unpaid)' })
  @IsOptional()
  @Transform(({ value }) => (!value || value === '' ? undefined : value))
  @IsUUID('4')
  customerId?: string;

  @ApiPropertyOptional({ description: 'Optional custom invoice number (auto-generated sequentially if omitted)' })
  @IsOptional()
  @Transform(({ value }) => (!value || (typeof value === 'string' && value.trim() === '') ? undefined : typeof value === 'string' ? value.trim() : value))
  @IsString()
  invoiceNumber?: string;

  @ApiPropertyOptional({ example: 0, default: 0 })
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  cartDiscountAmount?: number = 0;

  @ApiPropertyOptional({ description: 'Payment due date ISO string' })
  @IsOptional()
  @IsString()
  dueDate?: string;

  @ApiPropertyOptional({ description: 'Optional notes / terms' })
  @IsOptional()
  @IsString()
  notes?: string;

  @ApiPropertyOptional({ description: 'Optional source quotation UUID' })
  @IsOptional()
  @Transform(({ value }) => (!value || value === '' ? undefined : value))
  @IsUUID('4')
  quotationId?: string;

  @ApiProperty({ type: [CartItemDto], description: 'Invoice line items' })
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => CartItemDto)
  items!: CartItemDto[];

  @ApiPropertyOptional({ type: [TenderPaymentDto], description: 'Initial payments (empty or less than total creates PARTIALLY_PAID invoice)' })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => TenderPaymentDto)
  payments?: TenderPaymentDto[];
}

export class RecordInvoicePaymentDto {
  @ApiPropertyOptional({ type: [TenderPaymentDto], description: 'Payment tender breakdown for installment' })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => TenderPaymentDto)
  payments?: TenderPaymentDto[];

  @ApiPropertyOptional({ description: 'Optional CustomerCreditNote UUID to apply toward this invoice balance' })
  @IsOptional()
  @Transform(({ value }) => (!value || value === '' ? undefined : value))
  @IsUUID('4')
  creditNoteId?: string;

  @ApiPropertyOptional({ description: 'Optional amount from the credit note to apply (defaults to min(remainingNote, invoiceDue))' })
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.01)
  creditNoteAmount?: number;

  @ApiPropertyOptional({ description: 'Payment notes' })
  @IsOptional()
  @IsString()
  notes?: string;
}

export class ListSalesQueryDto {
  @ApiPropertyOptional({ description: 'Filter by branch UUID' })
  @IsOptional()
  @IsUUID('4')
  branchId?: string;

  @ApiPropertyOptional({ description: 'Filter by warehouse UUID' })
  @IsOptional()
  @IsUUID('4')
  warehouseId?: string;

  @ApiPropertyOptional({ description: 'Filter by POS terminal UUID' })
  @IsOptional()
  @IsUUID('4')
  posTerminalId?: string;

  @ApiPropertyOptional({ description: 'Filter by cash session UUID' })
  @IsOptional()
  @IsUUID('4')
  cashSessionId?: string;

  @ApiPropertyOptional({ description: 'Filter by cashier UUID' })
  @IsOptional()
  @IsUUID('4')
  cashierId?: string;

  @ApiPropertyOptional({ description: 'Filter by customer UUID' })
  @IsOptional()
  @IsUUID('4')
  customerId?: string;

  @ApiPropertyOptional({ enum: SaleStatus, description: 'Filter by sale status' })
  @IsOptional()
  @IsEnum(SaleStatus)
  status?: SaleStatus;

  @ApiPropertyOptional({ description: 'Search by invoice number or client operation ID' })
  @IsOptional()
  @IsString()
  search?: string;

  @ApiPropertyOptional({ description: 'Filter by source channel (POS, INVOICE, TRADE_IN)' })
  @IsOptional()
  @Transform(({ value }) => (!value || value === '' ? undefined : value))
  @IsString()
  sourceChannel?: string;

  @ApiPropertyOptional({
    description: 'Period preset filter: TODAY, YESTERDAY, DAYS_7, DAYS_30, THIS_WEEK, WEEKS_4, WEEKS_12, THIS_MONTH, MONTHS_3, MONTHS_6, THIS_YEAR',
  })
  @IsOptional()
  @Transform(({ value }) => (!value || value === '' ? undefined : value))
  @IsString()
  period?: string;

  @ApiPropertyOptional({ description: 'Start date ISO string' })
  @IsOptional()
  @IsString()
  startDate?: string;

  @ApiPropertyOptional({ description: 'End date ISO string' })
  @IsOptional()
  @IsString()
  endDate?: string;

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
