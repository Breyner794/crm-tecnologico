import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  ItemCondition,
  PaymentMethod,
  PriceTier,
  SaleStatus,
} from '@prisma/client';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsEnum,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';

import { PaginationDto } from '../../../common/dto/pagination.dto';

const recortar = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

export class SaleItemInputDto {
  @ApiPropertyOptional({ description: 'Artículo del inventario' })
  @IsOptional()
  @IsUUID('4')
  inventoryItemId?: string;

  @ApiPropertyOptional({
    description: 'Descripción libre. Obligatoria si no hay artículo de inventario.',
  })
  @IsOptional()
  @Transform(recortar)
  @IsString()
  @MinLength(3)
  @MaxLength(220)
  description?: string;

  @ApiProperty({ default: 1 })
  @Type(() => Number)
  @IsInt({ message: 'La cantidad debe ser un número entero' })
  @Min(1, { message: 'La cantidad debe ser al menos 1' })
  quantity: number;

  @ApiPropertyOptional({
    enum: PriceTier,
    description: 'Nivel de precio de esta línea. Por defecto, el de la venta.',
  })
  @IsOptional()
  @IsEnum(PriceTier)
  priceTier?: PriceTier;

  @ApiPropertyOptional({
    description:
      'Precio manual. Se valida contra el mínimo autorizado del nivel; solo un ' +
      'administrador puede bajar de ese piso.',
  })
  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  unitPrice?: number;

  @ApiPropertyOptional({ description: 'Descuento aplicado a la línea' })
  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  discount?: number;

  @ApiPropertyOptional({ enum: ItemCondition })
  @IsOptional()
  @IsEnum(ItemCondition)
  condition?: ItemCondition;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(({ value }) =>
    typeof value === 'string' ? value.trim().toUpperCase() : value,
  )
  @IsString()
  @MaxLength(80)
  serialNumber?: string;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  hasWarranty?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(240)
  warrantyMonths?: number;

  @ApiPropertyOptional({
    description: 'Aclaración de la garantía, o motivo de venderlo sin ella',
  })
  @IsOptional()
  @IsString()
  @MaxLength(400)
  warrantyNote?: string;
}

export class CreateSaleDto {
  @ApiPropertyOptional({ description: 'Cliente registrado' })
  @IsOptional()
  @IsUUID('4')
  customerId?: string;

  @ApiPropertyOptional({
    description: 'Nombre del comprador cuando es venta de mostrador sin registro',
  })
  @IsOptional()
  @Transform(recortar)
  @IsString()
  @MinLength(3)
  @MaxLength(160)
  walkInName?: string;

  @ApiProperty({
    description:
      'Empleado al que se acredita la venta. Es lo que alimenta la métrica ' +
      'de ventas por técnico o vendedor.',
  })
  @IsUUID('4', { message: 'Debes indicar quién realizó la venta' })
  sellerId: string;

  @ApiProperty({
    enum: PriceTier,
    description: 'Nivel de precio de la venta: distribuidor o cliente final',
  })
  @IsEnum(PriceTier, { message: 'El nivel de precio no es válido' })
  priceTier: PriceTier;

  @ApiProperty({ type: [SaleItemInputDto] })
  @IsArray()
  @ArrayMinSize(1, { message: 'La venta debe tener al menos un artículo' })
  @ValidateNested({ each: true })
  @Type(() => SaleItemInputDto)
  items: SaleItemInputDto[];

  @ApiPropertyOptional({ description: 'Descuento sobre el total' })
  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  discount?: number;

  @ApiPropertyOptional({ description: 'Impuesto en porcentaje' })
  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(100)
  taxRate?: number;

  @ApiPropertyOptional({ enum: PaymentMethod })
  @IsOptional()
  @IsEnum(PaymentMethod)
  paymentMethod?: PaymentMethod;

  @ApiPropertyOptional({ description: 'Monto recibido' })
  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  amountPaid?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  notes?: string;

  @ApiPropertyOptional({
    default: true,
    description:
      'Confirmar la venta de inmediato: descuenta inventario y emite garantías. ' +
      'En false queda como borrador.',
  })
  @IsOptional()
  @IsBoolean()
  confirm?: boolean;
}

export class UpdateSaleDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID('4')
  sellerId?: string;

  @ApiPropertyOptional({ enum: PaymentMethod })
  @IsOptional()
  @IsEnum(PaymentMethod)
  paymentMethod?: PaymentMethod;

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  amountPaid?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  notes?: string;
}

export class CancelSaleDto {
  @ApiProperty({ description: 'Motivo de la cancelación' })
  @IsString()
  @MinLength(10, { message: 'Explica el motivo de la cancelación' })
  @MaxLength(1000)
  reason: string;

  @ApiPropertyOptional({
    default: true,
    description: 'Devolver los artículos al inventario',
  })
  @IsOptional()
  @IsBoolean()
  restoreStock?: boolean;
}

export class QuerySalesDto extends PaginationDto {
  @ApiPropertyOptional({ enum: SaleStatus })
  @IsOptional()
  @IsEnum(SaleStatus)
  status?: SaleStatus;

  @ApiPropertyOptional({ enum: PriceTier })
  @IsOptional()
  @IsEnum(PriceTier)
  priceTier?: PriceTier;

  @ApiPropertyOptional({ description: 'Filtrar por vendedor' })
  @IsOptional()
  @IsUUID('4')
  sellerId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID('4')
  customerId?: string;

  @ApiPropertyOptional({
    enum: ItemCondition,
    description: 'Ventas que incluyan artículos de esta condición',
  })
  @IsOptional()
  @IsEnum(ItemCondition)
  itemCondition?: ItemCondition;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  from?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  to?: string;
}
