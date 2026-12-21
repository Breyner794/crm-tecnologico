import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  EvidenceKind,
  ItemCondition,
  NoteVisibility,
  OrderPriority,
  OrderStatus,
  PaymentMethod,
  PriceTier,
  ServiceKind,
} from '@prisma/client';
import { Transform, Type } from 'class-transformer';
import {
  IsArray,
  IsBoolean,
  IsDateString,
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
  ValidateNested,
} from 'class-validator';

import { PaginationDto } from '../../../common/dto/pagination.dto';

const recortar = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

const aBooleano = ({ value }: { value: unknown }) =>
  value === true || value === 'true' || value === '1';

// ---------------------------------------------------------------------
//  Recepción del equipo
// ---------------------------------------------------------------------

export class IntakeAccessoryDto {
  @ApiProperty({ example: 'Cargador original' })
  @Transform(recortar)
  @IsString()
  @MinLength(2)
  @MaxLength(80)
  name: string;

  @ApiPropertyOptional({ default: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  quantity?: number;

  @ApiPropertyOptional({ description: 'Detalle del accesorio' })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  note?: string;
}

export class CreateOrderDto {
  @ApiProperty({ description: 'Cliente dueño del equipo' })
  @IsUUID('4', { message: 'Debes indicar un cliente válido' })
  customerId: string;

  @ApiPropertyOptional({ description: 'Equipo que se recibe, si está registrado' })
  @IsOptional()
  @IsUUID('4')
  equipmentId?: string;

  @ApiProperty({ description: 'Falla que reporta el cliente' })
  @Transform(recortar)
  @IsString()
  @MinLength(10, { message: 'Describe el problema con al menos 10 caracteres' })
  @MaxLength(4000)
  reportedProblem: string;

  @ApiPropertyOptional({
    description:
      'Resumen sin datos personales. Es lo único que se muestra en el tablero ' +
      'público de pendientes. Si se omite, se genera del problema reportado.',
  })
  @IsOptional()
  @Transform(recortar)
  @IsString()
  @MaxLength(220)
  publicDescription?: string;

  @ApiPropertyOptional({ enum: ServiceKind, default: ServiceKind.HARDWARE })
  @IsOptional()
  @IsEnum(ServiceKind)
  serviceKind?: ServiceKind;

  @ApiPropertyOptional({ enum: OrderPriority, default: OrderPriority.NORMAL })
  @IsOptional()
  @IsEnum(OrderPriority)
  priority?: OrderPriority;

  @ApiPropertyOptional({ description: 'Técnico responsable desde el inicio' })
  @IsOptional()
  @IsUUID('4')
  assignedToId?: string;

  @ApiPropertyOptional({
    type: [IntakeAccessoryDto],
    description: 'Accesorios que entrega el cliente con el equipo',
  })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => IntakeAccessoryDto)
  intakeAccessories?: IntakeAccessoryDto[];

  @ApiPropertyOptional({
    description: 'Estado físico al recibir: golpes, rayones, piezas faltantes',
  })
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  intakeCondition?: string;

  @ApiPropertyOptional({ description: 'Observaciones que menciona el cliente' })
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  customerNotes?: string;

  @ApiPropertyOptional({
    description:
      'Clave o PIN de desbloqueo si el cliente la facilita. Se guarda cifrada ' +
      'y solo se descifra para quien trabaja la orden.',
  })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  accessCredentials?: string;

  @ApiPropertyOptional({
    description: 'El cliente confirma que tiene respaldo de sus datos',
  })
  @IsOptional()
  @IsBoolean()
  hasBackup?: boolean;

  @ApiPropertyOptional({ description: 'Fecha prometida de entrega' })
  @IsOptional()
  @IsDateString({}, { message: 'La fecha prometida debe tener formato ISO' })
  promisedAt?: string;

  @ApiPropertyOptional({ description: 'Costo estimado de mano de obra' })
  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  laborCost?: number;

  @ApiPropertyOptional({
    description: 'Enviar al cliente el enlace de seguimiento por correo',
  })
  @IsOptional()
  @IsBoolean()
  sendTrackingEmail?: boolean;
}

// ---------------------------------------------------------------------
//  Actualización
// ---------------------------------------------------------------------

/** Campos que puede editar un técnico: el trabajo, nunca el cliente. */
export class UpdateOrderTechnicalDto {
  @ApiPropertyOptional({ description: 'Qué se encontró al revisar' })
  @IsOptional()
  @IsString()
  @MaxLength(6000)
  diagnosis?: string;

  @ApiPropertyOptional({ description: 'Qué se hizo para resolverlo' })
  @IsOptional()
  @IsString()
  @MaxLength(6000)
  solution?: string;

  @ApiPropertyOptional({ description: 'Recomendaciones para el cliente' })
  @IsOptional()
  @IsString()
  @MaxLength(4000)
  recommendations?: string;

  @ApiPropertyOptional({ enum: ServiceKind })
  @IsOptional()
  @IsEnum(ServiceKind)
  serviceKind?: ServiceKind;

  @ApiPropertyOptional({ enum: OrderPriority })
  @IsOptional()
  @IsEnum(OrderPriority)
  priority?: OrderPriority;

  @ApiPropertyOptional({ description: 'Días de garantía sobre la mano de obra' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(3650)
  serviceWarrantyDays?: number;
}

/** Campos exclusivos del administrador. */
export class UpdateOrderAdminDto extends UpdateOrderTechnicalDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID('4')
  equipmentId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(recortar)
  @IsString()
  @MinLength(10)
  @MaxLength(4000)
  reportedProblem?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(recortar)
  @IsString()
  @MaxLength(220)
  publicDescription?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  intakeCondition?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  customerNotes?: string;

  @ApiPropertyOptional({ type: [IntakeAccessoryDto] })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => IntakeAccessoryDto)
  intakeAccessories?: IntakeAccessoryDto[];

  @ApiPropertyOptional({ description: 'null borra la fecha comprometida' })
  @IsOptional()
  @IsDateString()
  promisedAt?: string | null;

  @ApiPropertyOptional({ description: 'Mano de obra' })
  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  laborCost?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  discount?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isPaid?: boolean;

  @ApiPropertyOptional({ enum: PaymentMethod })
  @IsOptional()
  @IsEnum(PaymentMethod)
  paymentMethod?: PaymentMethod;

  @ApiPropertyOptional({
    description:
      'Clave o PIN de desbloqueo. Se guarda cifrada. Una cadena vacía la borra.',
  })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  accessCredentials?: string;

  @ApiPropertyOptional({
    description: 'El cliente confirma que tiene respaldo de sus datos',
  })
  @IsOptional()
  @IsBoolean()
  hasBackup?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsObject()
  metadata?: Record<string, unknown>;
}

// ---------------------------------------------------------------------
//  Cambios de estado y asignación
// ---------------------------------------------------------------------

export class ChangeStatusDto {
  @ApiProperty({ enum: OrderStatus })
  @IsEnum(OrderStatus, { message: 'El estado indicado no es válido' })
  status: OrderStatus;

  @ApiPropertyOptional({ description: 'Nota que acompaña el cambio de estado' })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  note?: string;
}

export class AssignOrderDto {
  @ApiPropertyOptional({
    description:
      'Técnico responsable. Si se omite, el técnico se asigna la orden a sí mismo.',
  })
  @IsOptional()
  @IsUUID('4')
  assignedToId?: string;
}

export class DeliverOrderDto {
  @ApiProperty({ description: 'Nombre de quien retira el equipo' })
  @Transform(recortar)
  @IsString()
  @MinLength(3, { message: 'Indica el nombre de quien retira el equipo' })
  @MaxLength(160)
  deliveredToName: string;

  @ApiPropertyOptional({ enum: PaymentMethod })
  @IsOptional()
  @IsEnum(PaymentMethod)
  paymentMethod?: PaymentMethod;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  isPaid?: boolean;

  @ApiPropertyOptional({ description: 'Firma digital capturada en la entrega' })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  signatureUrl?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  note?: string;
}

// ---------------------------------------------------------------------
//  Garantía: reapertura de una orden entregada
// ---------------------------------------------------------------------

export class ReopenForWarrantyDto {
  @ApiProperty({
    description:
      'Por qué el equipo vuelve por garantía. Mínimo 100 caracteres: qué falla trae, ' +
      'desde cuándo y qué relación tiene con el trabajo entregado.',
  })
  @Transform(recortar)
  @IsString()
  @MinLength(100, {
    message: 'Explica con detalle por qué el equipo vuelve por garantía',
  })
  @MaxLength(20000)
  reason: string;
}

/** Trabajo técnico de la garantía. No toca el diagnóstico original. */
export class UpdateWarrantyCaseDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(8000)
  diagnosis?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(8000)
  solution?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(8000)
  recommendations?: string;
}

export class CancelOrderDto {
  @ApiProperty({ description: 'Motivo de la cancelación' })
  @IsString()
  @MinLength(10, { message: 'Explica el motivo de la cancelación' })
  @MaxLength(1000)
  reason: string;
}

// ---------------------------------------------------------------------
//  Notas, evidencias y componentes
// ---------------------------------------------------------------------

export class CreateOrderNoteDto {
  @ApiProperty()
  @Transform(recortar)
  @IsString()
  @MinLength(2, { message: 'La nota no puede estar vacía' })
  @MaxLength(4000)
  body: string;

  @ApiPropertyOptional({
    enum: NoteVisibility,
    default: NoteVisibility.INTERNAL,
    description: 'CUSTOMER la hace visible en el enlace público de seguimiento',
  })
  @IsOptional()
  @IsEnum(NoteVisibility)
  visibility?: NoteVisibility;

  @ApiPropertyOptional({ description: 'Minutos dedicados al trabajo' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(10000)
  minutesSpent?: number;
}

export class CreateOrderEvidenceDto {
  @ApiProperty({
    enum: EvidenceKind,
    description: 'Antes, después, recepción o documento',
  })
  @IsEnum(EvidenceKind, { message: 'El tipo de evidencia no es válido' })
  kind: EvidenceKind;

  @ApiProperty({ description: 'Ruta devuelta por el módulo de archivos' })
  @IsString()
  @MaxLength(500)
  fileUrl: string;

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
  @Type(() => Number)
  @IsInt()
  @Min(0)
  sizeBytes?: number;

  @ApiPropertyOptional({ description: 'Descripción de lo que muestra la evidencia' })
  @IsOptional()
  @IsString()
  @MaxLength(400)
  caption?: string;

  @ApiPropertyOptional({
    default: false,
    description: 'Mostrar esta evidencia al cliente en su enlace de seguimiento',
  })
  @IsOptional()
  @IsBoolean()
  isPublic?: boolean;
}

export class AddOrderPartDto {
  @ApiPropertyOptional({
    description:
      'Artículo del inventario. Se omite si el componente no se maneja en catálogo.',
  })
  @IsOptional()
  @IsUUID('4')
  inventoryItemId?: string;

  @ApiPropertyOptional({
    description: 'Descripción del componente. Obligatoria si no viene del inventario.',
  })
  @IsOptional()
  @Transform(recortar)
  @IsString()
  @MinLength(3)
  @MaxLength(220)
  description?: string;

  @ApiPropertyOptional({ default: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1, { message: 'La cantidad debe ser al menos 1' })
  quantity?: number;

  @ApiPropertyOptional({
    enum: PriceTier,
    description: 'Nivel de precio a aplicar. Por defecto, el del cliente.',
  })
  @IsOptional()
  @IsEnum(PriceTier)
  priceTier?: PriceTier;

  @ApiPropertyOptional({
    description:
      'Precio manual. Se valida contra el mínimo autorizado del nivel. En garantía es ' +
      'el excedente por unidad que paga el cliente (0 = sin cargo).',
  })
  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  unitPrice?: number;

  @ApiPropertyOptional({ enum: ItemCondition })
  @IsOptional()
  @IsEnum(ItemCondition)
  condition?: ItemCondition;

  @ApiPropertyOptional({ description: 'Serie del componente instalado' })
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

  @ApiPropertyOptional({ description: 'Meses de garantía del componente' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(240)
  warrantyMonths?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(400)
  warrantyNote?: string;

  @ApiPropertyOptional({
    description:
      'Solo en garantía: componente instalado que esta pieza reemplaza. ' +
      'Se omite si la pieza se agrega sin sustituir otra.',
  })
  @IsOptional()
  @IsUUID('4')
  replacesPartId?: string;

  @ApiPropertyOptional({
    default: true,
    description: 'Descontar la cantidad del inventario al registrar el componente',
  })
  @IsOptional()
  @IsBoolean()
  deductStock?: boolean;
}

// ---------------------------------------------------------------------
//  Consulta
// ---------------------------------------------------------------------

export class QueryOrdersDto extends PaginationDto {
  @ApiPropertyOptional({ enum: OrderStatus, isArray: true })
  @IsOptional()
  @Transform(({ value }) =>
    typeof value === 'string' ? value.split(',').map((v) => v.trim()) : value,
  )
  @IsArray()
  @IsEnum(OrderStatus, { each: true, message: 'Uno de los estados no es válido' })
  status?: OrderStatus[];

  @ApiPropertyOptional({ enum: OrderPriority })
  @IsOptional()
  @IsEnum(OrderPriority)
  priority?: OrderPriority;

  @ApiPropertyOptional({ enum: ServiceKind })
  @IsOptional()
  @IsEnum(ServiceKind)
  serviceKind?: ServiceKind;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID('4')
  customerId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID('4')
  equipmentId?: string;

  @ApiPropertyOptional({ description: 'Filtrar por técnico responsable' })
  @IsOptional()
  @IsUUID('4')
  assignedToId?: string;

  @ApiPropertyOptional({ description: 'Solo órdenes sin responsable asignado' })
  @IsOptional()
  @Transform(aBooleano)
  @IsBoolean()
  unassigned?: boolean;

  @ApiPropertyOptional({ description: 'Solo las órdenes asignadas a quien consulta' })
  @IsOptional()
  @Transform(aBooleano)
  @IsBoolean()
  mine?: boolean;

  @ApiPropertyOptional({ description: 'Solo órdenes abiertas' })
  @IsOptional()
  @Transform(aBooleano)
  @IsBoolean()
  onlyOpen?: boolean;

  @ApiPropertyOptional({ description: 'Órdenes que pasaron la fecha prometida' })
  @IsOptional()
  @Transform(aBooleano)
  @IsBoolean()
  overdue?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  from?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  to?: string;
}
