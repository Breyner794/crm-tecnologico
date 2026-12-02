import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { ItemCondition, StockMovementType } from '@prisma/client';
import { Transform, Type } from 'class-transformer';
import {
  IsArray,
  IsBoolean,
  IsEnum,
  IsInt,
  IsNumber,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';

import { PaginationDto } from '../../../common/dto/pagination.dto';

const recortar = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

/** El SKU se normaliza en mayúsculas sin espacios: es la clave de búsqueda. */
const normalizarSku = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim().toUpperCase().replace(/\s+/g, '-') : value;

const aBooleano = ({ value }: { value: unknown }) =>
  value === true || value === 'true' || value === '1';

// ---------------------------------------------------------------------
//  Categorías
// ---------------------------------------------------------------------

export class CreateCategoryDto {
  @ApiProperty({ example: 'Memorias RAM' })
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

  @ApiPropertyOptional({ description: 'Categoría padre, para agrupar' })
  @IsOptional()
  @IsUUID('4')
  parentId?: string;
}

export class UpdateCategoryDto {
  @ApiPropertyOptional()
  @IsOptional()
  @Transform(recortar)
  @IsString()
  @MinLength(2)
  @MaxLength(80)
  name?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(400)
  description?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID('4')
  parentId?: string;
}

// ---------------------------------------------------------------------
//  Artículos
// ---------------------------------------------------------------------

export class CreateInventoryItemDto {
  @ApiProperty({ example: 'RAM-DDR4-8GB-2666', description: 'Código interno único' })
  @Transform(normalizarSku)
  @IsString()
  @MinLength(2, { message: 'El SKU debe tener al menos 2 caracteres' })
  @MaxLength(60)
  sku: string;

  @ApiProperty({ example: 'Memoria RAM DDR4 8 GB 2666 MHz' })
  @Transform(recortar)
  @IsString()
  @MinLength(3, { message: 'El nombre debe tener al menos 3 caracteres' })
  @MaxLength(180)
  name: string;

  @ApiProperty({
    enum: ItemCondition,
    default: ItemCondition.NEW,
    description: 'Permite manejar mercancía nueva y de segunda mano en el mismo catálogo',
  })
  @IsEnum(ItemCondition, { message: 'La condición del artículo no es válida' })
  condition: ItemCondition = ItemCondition.NEW;

  @ApiPropertyOptional({ description: 'Estado real cuando es de segunda mano' })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  conditionNote?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  description?: string;

  // Null desasigna la categoría: `undefined` dejaría la anterior puesta.
  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsUUID('4')
  categoryId?: string | null;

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

  @ApiPropertyOptional({ description: 'Código de barras del fabricante' })
  @IsOptional()
  @Transform(recortar)
  @IsString()
  @MaxLength(80)
  barcode?: string;

  @ApiPropertyOptional({ default: 'unidad' })
  @IsOptional()
  @Transform(recortar)
  @IsString()
  @MaxLength(20)
  unit?: string;

  @ApiPropertyOptional({
    default: false,
    description: 'Activar para artículos que se controlan por número de serie',
  })
  @IsOptional()
  @IsBoolean()
  trackSerial?: boolean;

  // --- Costo y los cuatro precios de venta ---

  @ApiProperty({ description: 'Costo de adquisición' })
  @Type(() => Number)
  @IsNumber(
    { maxDecimalPlaces: 2 },
    { message: 'El costo debe ser un número con 2 decimales' },
  )
  @Min(0, { message: 'El costo no puede ser negativo' })
  costPrice: number;

  @ApiProperty({ description: 'Venta a distribuidor' })
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  priceDistributor: number;

  @ApiProperty({ description: 'Mínimo autorizado para distribuidor' })
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  priceDistributorMin: number;

  @ApiProperty({ description: 'Venta a cliente final' })
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  priceEndUser: number;

  @ApiProperty({ description: 'Mínimo autorizado para cliente final' })
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  priceEndUserMin: number;

  @ApiPropertyOptional({ description: 'Impuesto aplicable en porcentaje' })
  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(100)
  taxRate?: number;

  // --- Existencias ---

  @ApiPropertyOptional({ description: 'Existencia inicial', default: 0 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  stockQty?: number;

  @ApiPropertyOptional({ description: 'Existencia mínima para avisar de reposición' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  reorderLevel?: number;

  @ApiPropertyOptional({ description: 'Ubicación física en bodega' })
  @IsOptional()
  @Transform(recortar)
  @IsString()
  @MaxLength(80)
  location?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(recortar)
  @IsString()
  @MaxLength(140)
  supplier?: string;

  @ApiPropertyOptional({ description: 'Meses de garantía que se ofrecen al venderlo' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(240)
  warrantyMonths?: number;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  hasWarranty?: boolean;

  @ApiPropertyOptional({ description: 'Atributos variables según la categoría' })
  @IsOptional()
  @IsObject()
  attributes?: Record<string, unknown>;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(500)
  imageUrl?: string;
}

export class UpdateInventoryItemDto {
  @ApiPropertyOptional()
  @IsOptional()
  @Transform(recortar)
  @IsString()
  @MinLength(3)
  @MaxLength(180)
  name?: string;

  @ApiPropertyOptional({ enum: ItemCondition })
  @IsOptional()
  @IsEnum(ItemCondition)
  condition?: ItemCondition;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(500)
  conditionNote?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  description?: string;

  // Null desasigna la categoría: `undefined` dejaría la anterior puesta.
  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsUUID('4')
  categoryId?: string | null;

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
  @Transform(recortar)
  @IsString()
  @MaxLength(80)
  barcode?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(recortar)
  @IsString()
  @MaxLength(20)
  unit?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  trackSerial?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  costPrice?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  priceDistributor?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  priceDistributorMin?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  priceEndUser?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  priceEndUserMin?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(100)
  taxRate?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  reorderLevel?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(recortar)
  @IsString()
  @MaxLength(80)
  location?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(recortar)
  @IsString()
  @MaxLength(140)
  supplier?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(240)
  warrantyMonths?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  hasWarranty?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsObject()
  attributes?: Record<string, unknown>;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(500)
  imageUrl?: string;
}

/** Actualización masiva de precios, por categoría o por condición. */
export class BulkPriceUpdateDto {
  @ApiProperty({ description: 'Artículos a los que se aplica el cambio' })
  @IsArray()
  @IsUUID('4', { each: true })
  itemIds: string[];

  @ApiPropertyOptional({ description: 'Porcentaje a aplicar sobre los precios actuales' })
  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(-90)
  @Max(900)
  percentage?: number;

  @ApiProperty({ description: 'Motivo del cambio; queda en la bitácora' })
  @IsString()
  @MinLength(5, { message: 'Indica el motivo del cambio de precios' })
  @MaxLength(300)
  reason: string;
}

// ---------------------------------------------------------------------
//  Movimientos de existencias
// ---------------------------------------------------------------------

export class CreateStockMovementDto {
  @ApiProperty({ enum: StockMovementType })
  @IsEnum(StockMovementType, { message: 'El tipo de movimiento no es válido' })
  type: StockMovementType;

  @ApiProperty({ description: 'Cantidad, siempre positiva' })
  @Type(() => Number)
  @IsInt({ message: 'La cantidad debe ser un número entero' })
  @Min(1, { message: 'La cantidad debe ser al menos 1' })
  quantity: number;

  @ApiPropertyOptional({ description: 'Costo unitario, para entradas por compra' })
  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  unitCost?: number;

  @ApiPropertyOptional({ description: 'Factura de compra, guía o referencia' })
  @IsOptional()
  @Transform(recortar)
  @IsString()
  @MaxLength(120)
  reference?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(500)
  note?: string;

  @ApiPropertyOptional({
    description: 'Series involucradas, si el artículo las controla',
  })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  serialNumbers?: string[];
}

// ---------------------------------------------------------------------
//  Consulta
// ---------------------------------------------------------------------

export class QueryInventoryDto extends PaginationDto {
  @ApiPropertyOptional({
    enum: ItemCondition,
    description: 'Nuevo, usado, reacondicionado…',
  })
  @IsOptional()
  @IsEnum(ItemCondition)
  condition?: ItemCondition;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID('4')
  categoryId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(recortar)
  @IsString()
  @MaxLength(80)
  brand?: string;

  @ApiPropertyOptional({ description: 'Solo artículos con existencia disponible' })
  @IsOptional()
  @Transform(aBooleano)
  @IsBoolean()
  inStock?: boolean;

  @ApiPropertyOptional({ description: 'Solo artículos en o por debajo del mínimo' })
  @IsOptional()
  @Transform(aBooleano)
  @IsBoolean()
  lowStock?: boolean;

  @ApiPropertyOptional({ description: 'Incluir artículos desactivados' })
  @IsOptional()
  @Transform(aBooleano)
  @IsBoolean()
  includeInactive?: boolean;
}

export class QueryMovementsDto extends PaginationDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID('4')
  itemId?: string;

  @ApiPropertyOptional({ enum: StockMovementType })
  @IsOptional()
  @IsEnum(StockMovementType)
  type?: StockMovementType;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  from?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  to?: string;
}
