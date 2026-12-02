import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { EquipmentType } from '@prisma/client';
import { Transform } from 'class-transformer';
import {
  IsArray,
  IsBoolean,
  IsEnum,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  MinLength,
} from 'class-validator';

import { PaginationDto } from '../../../common/dto/pagination.dto';

const recortar = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

/** Número de serie en mayúsculas: evita duplicados por capitalización. */
const normalizarSerie = ({ value }: { value: unknown }) =>
  typeof value === 'string' && value.trim() !== ''
    ? value.trim().toUpperCase()
    : undefined;

export class CreateEquipmentDto {
  @ApiProperty({ description: 'Cliente dueño del equipo' })
  @IsUUID('4', { message: 'Debes indicar un cliente válido' })
  customerId: string;

  @ApiProperty({ enum: EquipmentType, default: EquipmentType.LAPTOP })
  @IsEnum(EquipmentType, { message: 'El tipo de equipo no es válido' })
  type: EquipmentType = EquipmentType.LAPTOP;

  @ApiPropertyOptional({ example: 'Lenovo' })
  @IsOptional()
  @Transform(recortar)
  @IsString()
  @MaxLength(80)
  brand?: string;

  @ApiPropertyOptional({ example: 'ThinkPad T480' })
  @IsOptional()
  @Transform(recortar)
  @IsString()
  @MaxLength(120)
  model?: string;

  @ApiPropertyOptional({ description: 'Número de serie del fabricante' })
  @IsOptional()
  @Transform(normalizarSerie)
  @IsString()
  @MaxLength(80)
  serialNumber?: string;

  @ApiPropertyOptional({ description: 'Etiqueta interna que se pega al equipo' })
  @IsOptional()
  @Transform(recortar)
  @IsString()
  @MaxLength(40)
  internalTag?: string;

  @ApiPropertyOptional({
    description: 'Ficha técnica libre: CPU, RAM, disco, sistema operativo',
    example: { cpu: 'i5-8350U', ram: '16 GB', disco: 'SSD 512 GB', so: 'Windows 11' },
  })
  @IsOptional()
  @IsObject()
  specs?: Record<string, unknown>;

  @ApiPropertyOptional({
    description: 'Accesorios que normalmente acompañan al equipo',
    example: ['cargador', 'maletín'],
  })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  accessories?: string[];

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  notes?: string;
}

export class UpdateEquipmentDto {
  @ApiPropertyOptional({ enum: EquipmentType })
  @IsOptional()
  @IsEnum(EquipmentType)
  type?: EquipmentType;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(recortar)
  @IsString()
  @MaxLength(80)
  brand?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(recortar)
  @IsString()
  @MaxLength(120)
  model?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(normalizarSerie)
  @IsString()
  @MaxLength(80)
  serialNumber?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(recortar)
  @IsString()
  @MaxLength(40)
  internalTag?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsObject()
  specs?: Record<string, unknown>;

  @ApiPropertyOptional()
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  accessories?: string[];

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  notes?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

/** Traslada un equipo a otro cliente (venta de segunda mano, corrección). */
export class TransferEquipmentDto {
  @ApiProperty({ description: 'Nuevo propietario del equipo' })
  @IsUUID('4', { message: 'Debes indicar un cliente válido' })
  newCustomerId: string;

  @ApiProperty({ description: 'Motivo del cambio de propietario' })
  @IsString()
  @MinLength(5, { message: 'Explica brevemente el motivo del traslado' })
  @MaxLength(500)
  reason: string;
}

export class QueryEquipmentDto extends PaginationDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID('4')
  customerId?: string;

  @ApiPropertyOptional({ enum: EquipmentType })
  @IsOptional()
  @IsEnum(EquipmentType)
  type?: EquipmentType;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(recortar)
  @IsString()
  @MaxLength(80)
  brand?: string;

  @ApiPropertyOptional({ description: 'Incluir equipos dados de baja' })
  @IsOptional()
  @Transform(({ value }) => value === true || value === 'true' || value === '1')
  @IsBoolean()
  includeDeleted?: boolean;
}
