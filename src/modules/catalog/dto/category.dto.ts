import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsBoolean, IsOptional, IsString, IsUUID, MinLength } from 'class-validator';

const emptyToUndefined = ({ value }: { value: any }) =>
  typeof value === 'string' && value.trim() === '' ? undefined : typeof value === 'string' ? value.trim() : value;

const emptyToNull = ({ value }: { value: any }) =>
  typeof value === 'string' && value.trim() === '' ? null : typeof value === 'string' ? value.trim() : value;

export class CreateCategoryDto {
  @ApiPropertyOptional({ example: 'CAT-0001', description: 'Category code (auto-generated if left blank)' })
  @IsOptional()
  @Transform(emptyToUndefined)
  @IsString()
  @MinLength(2)
  code?: string;

  @ApiProperty({ example: 'Beverages' })
  @IsString()
  @MinLength(2)
  name!: string;

  @ApiPropertyOptional({ example: 'Hot, cold and bottled beverages' })
  @IsOptional()
  @Transform(emptyToUndefined)
  @IsString()
  description?: string;

  @ApiPropertyOptional({ example: 'parent-category-uuid' })
  @IsOptional()
  @Transform(emptyToUndefined)
  @IsUUID('4')
  parentId?: string;
}

export class UpdateCategoryDto {
  @ApiPropertyOptional({ example: 'CAT-BEV' })
  @IsOptional()
  @Transform(emptyToUndefined)
  @IsString()
  @MinLength(2)
  code?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(emptyToUndefined)
  @IsString()
  @MinLength(2)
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
  parentId?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}
