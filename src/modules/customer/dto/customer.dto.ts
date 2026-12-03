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
  Matches,
  Min,
} from 'class-validator';
import { Transform, Type } from 'class-transformer';
import { TenderType } from '@prisma/client';

const emptyToUndefined = ({ value }: { value: any }) =>
  typeof value === 'string' && value.trim() === '' ? undefined : typeof value === 'string' ? value.trim() : value;

const trimString = ({ value }: { value: any }) =>
  typeof value === 'string' ? value.trim() : value;

export class CreateCustomerDto {
  @ApiPropertyOptional({ example: 'CUST-00101', description: 'Customer unique code (auto-generated if omitted)' })
  @IsOptional()
  @Transform(emptyToUndefined)
  @IsString()
  code?: string;

  @ApiProperty({ example: 'Anura Kumara', description: 'Customer full or business name' })
  @Transform(trimString)
  @IsString()
  @IsNotEmpty()
  name!: string;

  @ApiPropertyOptional({ example: 'anura@example.com', description: 'Contact email' })
  @IsOptional()
  @Transform(emptyToUndefined)
  @IsEmail()
  email?: string;

  @ApiProperty({ example: '0771234567', description: 'Mandatory 10-digit mobile phone number' })
  @Transform(trimString)
  @IsString()
  @IsNotEmpty({ message: 'Mobile phone number is required' })
  @Matches(/^\d{10}$/, { message: 'Mobile phone number must be exactly 10 digits (e.g. 0771234567)' })
  phone!: string;

  @ApiPropertyOptional({ example: 'VAT-888999000', description: 'Customer Tax / VAT identification number' })
  @IsOptional()
  @Transform(emptyToUndefined)
  @IsString()
  taxNumber?: string;

  @ApiPropertyOptional({ example: 50000.0, description: 'Maximum approved credit limit (LKR)', default: 0 })
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  creditLimit?: number = 0;
}

export class UpdateCustomerDto {
  @ApiPropertyOptional({ example: 'Anura Kumara Dissanayake' })
  @IsOptional()
  @Transform(emptyToUndefined)
  @IsString()
  name?: string;

  @ApiPropertyOptional({ example: 'anura.k@example.com' })
  @IsOptional()
  @Transform(emptyToUndefined)
  @IsEmail()
  email?: string;

  @ApiPropertyOptional({ example: '0779876543', description: '10-digit mobile phone number' })
  @IsOptional()
  @Transform(trimString)
  @IsString()
  @Matches(/^\d{10}$/, { message: 'Mobile phone number must be exactly 10 digits (e.g. 0771234567)' })
  phone?: string;

  @ApiPropertyOptional({ example: 'VAT-888999001' })
  @IsOptional()
  @Transform(emptyToUndefined)
  @IsString()
  taxNumber?: string;

  @ApiPropertyOptional({ example: 75000.0 })
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  creditLimit?: number;

  @ApiPropertyOptional({ example: true })
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

export class ListCustomersQueryDto {
  @ApiPropertyOptional({ description: 'Search query across name, phone, or customer code' })
  @IsOptional()
  @IsString()
  search?: string;

  @ApiPropertyOptional({ description: 'Filter by exact phone number' })
  @IsOptional()
  @IsString()
  phone?: string;

  @ApiPropertyOptional({ description: 'Filter active status' })
  @IsOptional()
  @IsBoolean()
  @Type(() => Boolean)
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

export class AdjustLoyaltyPointsDto {
  @ApiProperty({
    example: 50,
    description: 'Points delta (positive to grant promotional/bonus points, negative to manually redeem)',
  })
  @IsInt()
  points!: number;

  @ApiProperty({ example: 'Promotional loyalty bonus for anniversary month' })
  @IsString()
  @IsNotEmpty()
  reason!: string;
}

export class SettleBalanceDto {
  @ApiProperty({ example: 15000.0, description: 'Amount settled towards outstanding balance' })
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.01)
  amount!: number;

  @ApiProperty({ enum: TenderType, example: TenderType.CASH, description: 'Payment tender used' })
  @IsEnum(TenderType)
  tenderType!: TenderType;

  @ApiPropertyOptional({ example: 'CHQ-882291', description: 'Bank cheque number, slip number or ref' })
  @IsOptional()
  @IsString()
  referenceNumber?: string;

  @ApiPropertyOptional({ example: 'Monthly balance settlement' })
  @IsOptional()
  @IsString()
  notes?: string;
}
