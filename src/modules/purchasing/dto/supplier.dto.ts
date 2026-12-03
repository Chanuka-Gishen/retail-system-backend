import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsBoolean,
  IsEmail,
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Min,
  MinLength,
} from 'class-validator';
import { Transform, Type } from 'class-transformer';
import { SupplierStatus, SupplierType } from '@prisma/client';

const CONTACT_PHONE_REGEX = /^0\d{9}$/;
const CONTACT_PHONE_MSG = 'Contact number must be 10 digits starting with 0 (format: 0xxxxxxxxx)';

const emptyToUndefined = ({ value }: { value: any }) =>
  typeof value === 'string' && value.trim() === ''
    ? undefined
    : typeof value === 'string'
    ? value.trim()
    : value;

const emptyToNull = ({ value }: { value: any }) =>
  typeof value === 'string' && value.trim() === ''
    ? null
    : typeof value === 'string'
    ? value.trim()
    : value;

export class CreateSupplierDto {
  @ApiPropertyOptional({ example: 'SUP-0001', description: 'Unique supplier code (auto-generated if left blank)' })
  @IsOptional()
  @Transform(emptyToUndefined)
  @IsString()
  @MinLength(2)
  code?: string;

  @ApiProperty({ example: 'Dilmah Ceylon Tea Company PLC', description: 'Supplier business name' })
  @IsString()
  @IsNotEmpty()
  @MinLength(2)
  name!: string;

  @ApiPropertyOptional({ example: 'PV12345' })
  @IsOptional()
  @Transform(emptyToUndefined)
  @IsString()
  businessRegNumber?: string;

  @ApiPropertyOptional({ enum: SupplierType, default: SupplierType.COMPANY })
  @IsOptional()
  @Transform(emptyToUndefined)
  @IsEnum(SupplierType)
  supplierType?: SupplierType = SupplierType.COMPANY;

  @ApiPropertyOptional({ description: 'Supplier category UUID' })
  @IsOptional()
  @Transform(emptyToUndefined)
  @IsUUID('4')
  categoryId?: string;

  @ApiPropertyOptional({ enum: SupplierStatus, default: SupplierStatus.ACTIVE })
  @IsOptional()
  @Transform(emptyToUndefined)
  @IsEnum(SupplierStatus)
  status?: SupplierStatus = SupplierStatus.ACTIVE;

  @ApiPropertyOptional({ example: 'Mr. Roshan Fernando' })
  @IsOptional()
  @Transform(emptyToUndefined)
  @IsString()
  contactPerson?: string;

  @ApiPropertyOptional({ example: 'orders@dilmahtea.com' })
  @IsOptional()
  @Transform(emptyToUndefined)
  @IsEmail()
  email?: string;

  @ApiPropertyOptional({ example: '0114822000' })
  @IsOptional()
  @Transform(emptyToUndefined)
  @IsString()
  @Matches(CONTACT_PHONE_REGEX, { message: CONTACT_PHONE_MSG })
  phone?: string;

  @ApiPropertyOptional({ example: '0774822001' })
  @IsOptional()
  @Transform(emptyToUndefined)
  @IsString()
  @Matches(CONTACT_PHONE_REGEX, { message: CONTACT_PHONE_MSG })
  phoneSecondary?: string;

  @ApiPropertyOptional({ example: 'https://dilmahtea.com' })
  @IsOptional()
  @Transform(emptyToUndefined)
  @IsString()
  website?: string;

  @ApiPropertyOptional({ example: '111 Negombo Road, Peliyagoda' })
  @IsOptional()
  @Transform(emptyToUndefined)
  @IsString()
  address?: string;

  @ApiPropertyOptional({ example: 'Peliyagoda' })
  @IsOptional()
  @Transform(emptyToUndefined)
  @IsString()
  city?: string;

  @ApiPropertyOptional({ example: 'Gampaha' })
  @IsOptional()
  @Transform(emptyToUndefined)
  @IsString()
  district?: string;

  @ApiPropertyOptional({ example: 'Sri Lanka' })
  @IsOptional()
  @Transform(emptyToUndefined)
  @IsString()
  country?: string = 'Sri Lanka';

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(emptyToUndefined)
  @IsString()
  billingAddress?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(emptyToUndefined)
  @IsString()
  deliveryAddress?: string;

  @ApiPropertyOptional({ example: 'TIN-987654321' })
  @IsOptional()
  @Transform(emptyToUndefined)
  @IsString()
  taxNumber?: string;

  @ApiPropertyOptional({ example: 30, default: 30 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  creditDays?: number = 30;

  @ApiPropertyOptional({ example: 500000.0, default: 0 })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  creditLimit?: number = 0;

  @ApiPropertyOptional({ example: 0, default: 0 })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  openingBalance?: number = 0;

  @ApiPropertyOptional({ example: 'BANK_TRANSFER' })
  @IsOptional()
  @Transform(emptyToUndefined)
  @IsString()
  preferredPaymentMethod?: string;

  @ApiPropertyOptional({ example: 'LKR', default: 'LKR' })
  @IsOptional()
  @Transform(emptyToUndefined)
  @IsString()
  defaultCurrency?: string = 'LKR';

  @ApiPropertyOptional({ example: 'Commercial Bank of Ceylon' })
  @IsOptional()
  @Transform(emptyToUndefined)
  @IsString()
  bankName?: string;

  @ApiPropertyOptional({ example: 'Peliyagoda' })
  @IsOptional()
  @Transform(emptyToUndefined)
  @IsString()
  bankBranch?: string;

  @ApiPropertyOptional({ example: 'Dilmah Ceylon Tea Co PLC' })
  @IsOptional()
  @Transform(emptyToUndefined)
  @IsString()
  bankAccountName?: string;

  @ApiPropertyOptional({ example: '100012345678' })
  @IsOptional()
  @Transform(emptyToUndefined)
  @IsString()
  bankAccountNumber?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(emptyToUndefined)
  @IsString()
  notes?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(emptyToUndefined)
  @IsString()
  internalRemarks?: string;
}

export class UpdateSupplierDto {
  @ApiPropertyOptional({ example: 'SUP-DILMAH' })
  @IsOptional()
  @Transform(emptyToUndefined)
  @IsString()
  @MinLength(2)
  code?: string;

  @ApiPropertyOptional({ example: 'Dilmah Ceylon Tea PLC' })
  @IsOptional()
  @Transform(emptyToUndefined)
  @IsString()
  @MinLength(2)
  name?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(emptyToNull)
  @IsString()
  businessRegNumber?: string | null;

  @ApiPropertyOptional({ enum: SupplierType })
  @IsOptional()
  @Transform(emptyToUndefined)
  @IsEnum(SupplierType)
  supplierType?: SupplierType;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(emptyToNull)
  @IsUUID('4')
  categoryId?: string | null;

  @ApiPropertyOptional({ enum: SupplierStatus })
  @IsOptional()
  @Transform(emptyToUndefined)
  @IsEnum(SupplierStatus)
  status?: SupplierStatus;

  @ApiPropertyOptional({ example: 'Mr. Roshan Fernando' })
  @IsOptional()
  @Transform(emptyToNull)
  @IsString()
  contactPerson?: string | null;

  @ApiPropertyOptional({ example: 'orders@dilmahtea.com' })
  @IsOptional()
  @Transform(emptyToNull)
  @IsEmail()
  email?: string | null;

  @ApiPropertyOptional({ example: '0114822000' })
  @IsOptional()
  @Transform(emptyToNull)
  @IsString()
  @Matches(CONTACT_PHONE_REGEX, { message: CONTACT_PHONE_MSG })
  phone?: string | null;

  @ApiPropertyOptional({ example: '0774822001' })
  @IsOptional()
  @Transform(emptyToNull)
  @IsString()
  @Matches(CONTACT_PHONE_REGEX, { message: CONTACT_PHONE_MSG })
  phoneSecondary?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(emptyToNull)
  @IsString()
  website?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(emptyToNull)
  @IsString()
  address?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(emptyToNull)
  @IsString()
  city?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(emptyToNull)
  @IsString()
  district?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(emptyToNull)
  @IsString()
  country?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(emptyToNull)
  @IsString()
  billingAddress?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(emptyToNull)
  @IsString()
  deliveryAddress?: string | null;

  @ApiPropertyOptional({ example: 'TIN-987654321' })
  @IsOptional()
  @Transform(emptyToNull)
  @IsString()
  taxNumber?: string | null;

  @ApiPropertyOptional({ example: 45 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  creditDays?: number;

  @ApiPropertyOptional({ example: 600000 })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  creditLimit?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(emptyToNull)
  @IsString()
  preferredPaymentMethod?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(emptyToUndefined)
  @IsString()
  defaultCurrency?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(emptyToNull)
  @IsString()
  bankName?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(emptyToNull)
  @IsString()
  bankBranch?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(emptyToNull)
  @IsString()
  bankAccountName?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(emptyToNull)
  @IsString()
  bankAccountNumber?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(emptyToNull)
  @IsString()
  notes?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(emptyToNull)
  @IsString()
  internalRemarks?: string | null;

  @ApiPropertyOptional({ example: true })
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

export class UpdateSupplierStatusDto {
  @ApiProperty({ enum: SupplierStatus })
  @IsEnum(SupplierStatus)
  status!: SupplierStatus;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(emptyToUndefined)
  @IsString()
  remarks?: string;
}

export class CreateSupplierContactDto {
  @ApiProperty({ example: 'Kamal Silva' })
  @IsString()
  @IsNotEmpty()
  name!: string;

  @ApiPropertyOptional({ example: 'Sales Manager' })
  @IsOptional()
  @Transform(emptyToUndefined)
  @IsString()
  designation?: string;

  @ApiProperty({ example: '0771234567' })
  @IsString()
  @IsNotEmpty()
  @Matches(CONTACT_PHONE_REGEX, { message: CONTACT_PHONE_MSG })
  phone!: string;

  @ApiPropertyOptional({ example: 'kamal@dilmahtea.com' })
  @IsOptional()
  @Transform(emptyToUndefined)
  @IsEmail()
  email?: string;

  @ApiPropertyOptional({ example: 'Sales' })
  @IsOptional()
  @Transform(emptyToUndefined)
  @IsString()
  contactType?: string;

  @ApiPropertyOptional({ example: false })
  @IsOptional()
  @IsBoolean()
  isPrimary?: boolean;
}

export class UpdateSupplierContactDto {
  @ApiPropertyOptional({ example: 'Kamal Silva' })
  @IsOptional()
  @Transform(emptyToUndefined)
  @IsString()
  name?: string;

  @ApiPropertyOptional({ example: 'Senior Sales Director' })
  @IsOptional()
  @Transform(emptyToNull)
  @IsString()
  designation?: string | null;

  @ApiPropertyOptional({ example: '0771234567' })
  @IsOptional()
  @Transform(emptyToUndefined)
  @IsString()
  @Matches(CONTACT_PHONE_REGEX, { message: CONTACT_PHONE_MSG })
  phone?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(emptyToNull)
  @IsEmail()
  email?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(emptyToNull)
  @IsString()
  contactType?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isPrimary?: boolean;
}

export class CreateSupplierCategoryDto {
  @ApiProperty({ example: 'WHOLESALE' })
  @IsString()
  @IsNotEmpty()
  code!: string;

  @ApiProperty({ example: 'Wholesale Suppliers' })
  @IsString()
  @IsNotEmpty()
  name!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(emptyToUndefined)
  @IsString()
  description?: string;
}

export class UpdateSupplierCategoryDto {
  @ApiPropertyOptional()
  @IsOptional()
  @Transform(emptyToUndefined)
  @IsString()
  code?: string;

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
  @IsBoolean()
  isActive?: boolean;
}

export class ListSuppliersQueryDto {
  @ApiPropertyOptional({ description: 'Search by supplier code, name, contact person, or email' })
  @IsOptional()
  @IsString()
  search?: string;

  @ApiPropertyOptional({ enum: SupplierStatus })
  @IsOptional()
  @Transform(emptyToUndefined)
  @IsEnum(SupplierStatus)
  status?: SupplierStatus;

  @ApiPropertyOptional({ description: 'Filter by category UUID' })
  @IsOptional()
  @Transform(emptyToUndefined)
  @IsUUID('4')
  categoryId?: string;

  @ApiPropertyOptional({ description: 'Filter by active status' })
  @IsOptional()
  @Type(() => Boolean)
  @IsBoolean()
  isActive?: boolean;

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
