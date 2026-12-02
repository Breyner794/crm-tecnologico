import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { HelpResourceKind } from '@prisma/client';
import { Transform } from 'class-transformer';
import {
  IsArray,
  IsBoolean,
  IsEnum,
  IsInt,
  IsObject,
  IsOptional,
  IsString,
  IsUrl,
  IsUUID,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';

import { PaginationDto } from '../../../common/dto/pagination.dto';

const recortar = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

export class CreateHelpCategoryDto {
  @ApiProperty({ example: 'Controladores y BIOS' })
  @Transform(recortar)
  @IsString()
  @MinLength(2)
  @MaxLength(80)
  name: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(400)
  description?: string;

  @ApiPropertyOptional({ description: 'Nombre del icono a mostrar' })
  @IsOptional()
  @IsString()
  @MaxLength(40)
  icon?: string;

  @ApiPropertyOptional({ description: 'Orden de aparición' })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(999)
  sortOrder?: number;
}

export class CreateHelpResourceDto {
  @ApiProperty({
    enum: HelpResourceKind,
    description: 'LINK para una página externa, FILE para un archivo subido',
  })
  @IsEnum(HelpResourceKind, { message: 'El tipo debe ser LINK o FILE' })
  kind: HelpResourceKind;

  @ApiProperty({ example: 'Descarga de controladores Lenovo ThinkPad' })
  @Transform(recortar)
  @IsString()
  @MinLength(3, { message: 'El título debe tener al menos 3 caracteres' })
  @MaxLength(180)
  title: string;

  @ApiPropertyOptional({ description: 'Para qué sirve y cuándo usarlo' })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  description?: string;

  @ApiPropertyOptional({ description: 'URL externa. Obligatoria si kind = LINK' })
  @IsOptional()
  @Transform(recortar)
  @IsUrl(
    { require_protocol: true, protocols: ['http', 'https'] },
    { message: 'La URL debe empezar por http:// o https://' },
  )
  @MaxLength(1000)
  url?: string;

  @ApiPropertyOptional({ description: 'Ruta del archivo. Obligatoria si kind = FILE' })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  fileUrl?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(260)
  fileName?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(120)
  mimeType?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(0)
  sizeBytes?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID('4')
  categoryId?: string;

  @ApiPropertyOptional({
    description: 'Etiquetas para filtrar',
    example: ['bios', 'lenovo'],
  })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  @MaxLength(30, { each: true })
  tags?: string[];

  @ApiPropertyOptional({
    description:
      'Credenciales compartidas del portal del fabricante. Se guardan cifradas ' +
      'y solo las ve el personal autenticado.',
  })
  @IsOptional()
  @IsObject()
  sharedLogin?: { username?: string; password?: string; note?: string };

  @ApiPropertyOptional({ description: 'Fijar arriba en el listado' })
  @IsOptional()
  @IsBoolean()
  isPinned?: boolean;
}

export class UpdateHelpResourceDto {
  @ApiPropertyOptional()
  @IsOptional()
  @Transform(recortar)
  @IsString()
  @MinLength(3)
  @MaxLength(180)
  title?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  description?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(recortar)
  @IsUrl({ require_protocol: true, protocols: ['http', 'https'] })
  @MaxLength(1000)
  url?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID('4')
  categoryId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  tags?: string[];

  @ApiPropertyOptional()
  @IsOptional()
  @IsObject()
  sharedLogin?: { username?: string; password?: string; note?: string };

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isPinned?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

export class QueryHelpDto extends PaginationDto {
  @ApiPropertyOptional({ enum: HelpResourceKind })
  @IsOptional()
  @IsEnum(HelpResourceKind)
  kind?: HelpResourceKind;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID('4')
  categoryId?: string;

  @ApiPropertyOptional({ description: 'Filtrar por etiqueta' })
  @IsOptional()
  @Transform(recortar)
  @IsString()
  @MaxLength(30)
  tag?: string;

  @ApiPropertyOptional({ description: 'Incluir recursos desactivados' })
  @IsOptional()
  @Transform(({ value }) => value === true || value === 'true' || value === '1')
  @IsBoolean()
  includeInactive?: boolean;
}
