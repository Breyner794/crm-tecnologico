import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { CustomerType, PriceTier } from '@prisma/client';
import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsEmail,
  IsEnum,
  IsObject,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
} from 'class-validator';

import { PaginationDto } from '../../../common/dto/pagination.dto';

const recortar = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

const normalizarEmail = ({ value }: { value: unknown }) =>
  typeof value === 'string' && value.trim() !== ''
    ? value.trim().toLowerCase()
    : undefined;

export class CreateCustomerDto {
  @ApiProperty({ example: 'María Gómez' })
  @Transform(recortar)
  @IsString()
  @MinLength(3, { message: 'El nombre debe tener al menos 3 caracteres' })
  @MaxLength(160)
  fullName: string;

  @ApiProperty({ enum: CustomerType, default: CustomerType.INDIVIDUAL })
  @IsEnum(CustomerType, {
    message: 'El tipo debe ser INDIVIDUAL, BUSINESS o DISTRIBUTOR',
  })
  type: CustomerType = CustomerType.INDIVIDUAL;

  @ApiProperty({ example: '+57 300 000 0000', description: 'Teléfono de contacto' })
  @Transform(recortar)
  @IsString()
  @MinLength(6, { message: 'El teléfono debe tener al menos 6 dígitos' })
  @MaxLength(40)
  phone: string;

  @ApiPropertyOptional({ description: 'Razón social si es empresa o distribuidor' })
  @IsOptional()
  @Transform(recortar)
  @IsString()
  @MaxLength(180)
  companyName?: string;

  @ApiPropertyOptional({ description: 'Documento de identidad, NIT o RUC' })
  @IsOptional()
  @Transform(recortar)
  @IsString()
  @MaxLength(40)
  documentId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(normalizarEmail)
  @IsEmail({}, { message: 'El correo del cliente no es válido' })
  @MaxLength(180)
  email?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(recortar)
  @IsString()
  @MaxLength(40)
  altPhone?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(recortar)
  @IsString()
  @MaxLength(250)
  address?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(recortar)
  @IsString()
  @MaxLength(80)
  city?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(recortar)
  @IsString()
  @MaxLength(80)
  state?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(recortar)
  @IsString()
  @MaxLength(80)
  country?: string;

  @ApiPropertyOptional({ description: 'Observaciones internas sobre el cliente' })
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  notes?: string;

  @ApiPropertyOptional({
    enum: PriceTier,
    description: 'Nivel de precio que se sugiere al facturarle',
  })
  @IsOptional()
  @IsEnum(PriceTier)
  defaultPriceTier?: PriceTier;

  @ApiPropertyOptional({ description: 'Datos adicionales sin estructura fija' })
  @IsOptional()
  @IsObject()
  metadata?: Record<string, unknown>;
}

export class UpdateCustomerDto {
  @ApiPropertyOptional()
  @IsOptional()
  @Transform(recortar)
  @IsString()
  @MinLength(3)
  @MaxLength(160)
  fullName?: string;

  @ApiPropertyOptional({ enum: CustomerType })
  @IsOptional()
  @IsEnum(CustomerType)
  type?: CustomerType;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(recortar)
  @IsString()
  @MinLength(6)
  @MaxLength(40)
  phone?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(recortar)
  @IsString()
  @MaxLength(180)
  companyName?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(recortar)
  @IsString()
  @MaxLength(40)
  documentId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(normalizarEmail)
  @IsEmail({}, { message: 'El correo del cliente no es válido' })
  email?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(recortar)
  @IsString()
  @MaxLength(40)
  altPhone?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(recortar)
  @IsString()
  @MaxLength(250)
  address?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(recortar)
  @IsString()
  @MaxLength(80)
  city?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(recortar)
  @IsString()
  @MaxLength(80)
  state?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(recortar)
  @IsString()
  @MaxLength(80)
  country?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  notes?: string;

  @ApiPropertyOptional({ enum: PriceTier })
  @IsOptional()
  @IsEnum(PriceTier)
  defaultPriceTier?: PriceTier;

  @ApiPropertyOptional()
  @IsOptional()
  @IsObject()
  metadata?: Record<string, unknown>;
}

export class QueryCustomersDto extends PaginationDto {
  @ApiPropertyOptional({ enum: CustomerType })
  @IsOptional()
  @IsEnum(CustomerType)
  type?: CustomerType;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(recortar)
  @IsString()
  @MaxLength(80)
  city?: string;

  @ApiPropertyOptional({ description: 'Incluir clientes dados de baja' })
  @IsOptional()
  @Transform(({ value }) => value === true || value === 'true' || value === '1')
  @IsBoolean()
  includeDeleted?: boolean;
}
