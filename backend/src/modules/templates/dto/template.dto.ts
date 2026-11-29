import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { TemplateChannel, TemplateKind } from '@prisma/client';
import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsEmail,
  IsEnum,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';

const recortar = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

export class CreateTemplateDto {
  @ApiProperty({
    example: 'correo.recordatorio',
    description: 'Clave legible, en minúsculas y separada por puntos',
  })
  @Transform(recortar)
  @IsString()
  @MinLength(3, { message: 'La clave debe tener al menos 3 caracteres' })
  @MaxLength(80)
  @Matches(/^[a-z0-9]+(?:[._-][a-z0-9]+)*$/, {
    message:
      'La clave solo admite minúsculas, números y los separadores punto, ' +
      'guion y guion bajo (por ejemplo: correo.recordatorio)',
  })
  key: string;

  @ApiProperty({ example: 'Recordatorio de retiro del equipo' })
  @Transform(recortar)
  @IsString()
  @MinLength(3, { message: 'El nombre debe tener al menos 3 caracteres' })
  @MaxLength(120)
  name: string;

  @ApiProperty({ enum: TemplateChannel })
  @IsEnum(TemplateChannel, {
    message: 'El canal debe ser EMAIL, DOCUMENT o WHATSAPP',
  })
  channel: TemplateChannel;

  @ApiProperty({ enum: TemplateKind })
  @IsEnum(TemplateKind, { message: 'El tipo de plantilla no es válido' })
  kind: TemplateKind;

  @ApiPropertyOptional({ description: 'Asunto del correo; se ignora en otros canales' })
  @IsOptional()
  @Transform(recortar)
  @IsString()
  @MaxLength(200)
  subject?: string;

  @ApiProperty({ description: 'Cuerpo con marcadores del tipo {{cliente.nombre}}' })
  @IsString()
  @MinLength(10, { message: 'El cuerpo debe tener al menos 10 caracteres' })
  @MaxLength(8000)
  body: string;

  @ApiPropertyOptional({ description: 'Pie legal o nota de cierre' })
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  footerNote?: string;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

export class UpdateTemplateDto {
  @ApiPropertyOptional()
  @IsOptional()
  @Transform(recortar)
  @IsString()
  @MinLength(3, { message: 'El nombre debe tener al menos 3 caracteres' })
  @MaxLength(120)
  name?: string;

  @ApiPropertyOptional({ description: 'Asunto del correo; se ignora en otros canales' })
  @IsOptional()
  @Transform(recortar)
  @IsString()
  @MaxLength(200)
  subject?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MinLength(10, { message: 'El cuerpo debe tener al menos 10 caracteres' })
  @MaxLength(8000)
  body?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  footerNote?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

export class QueryTemplatesDto {
  @ApiPropertyOptional({ enum: TemplateChannel })
  @IsOptional()
  @IsEnum(TemplateChannel, {
    message: 'El canal debe ser EMAIL, DOCUMENT o WHATSAPP',
  })
  channel?: TemplateChannel;

  @ApiPropertyOptional({ enum: TemplateKind })
  @IsOptional()
  @IsEnum(TemplateKind, { message: 'El tipo de plantilla no es válido' })
  kind?: TemplateKind;
}

export class PreviewTemplateDto {
  @ApiPropertyOptional({ description: 'Orden real con la que renderizar' })
  @IsOptional()
  @IsUUID('4', { message: 'El identificador de la orden no es válido' })
  orderId?: string;

  @ApiPropertyOptional({ description: 'Venta real con la que renderizar' })
  @IsOptional()
  @IsUUID('4', { message: 'El identificador de la venta no es válido' })
  saleId?: string;

  @ApiPropertyOptional({
    description: 'Valores que sobrescriben los de ejemplo, por marcador',
    example: { 'cliente.nombre': 'María Restrepo' },
  })
  @IsOptional()
  @IsObject({ message: 'Los datos deben enviarse como un objeto' })
  data?: Record<string, unknown>;
}

export class SendTemplateEmailDto {
  @ApiProperty({ example: 'cliente@correo.test' })
  @Transform(recortar)
  @IsEmail({}, { message: 'El correo de destino no es válido' })
  email: string;

  @ApiPropertyOptional({ description: 'Nombre del destinatario' })
  @IsOptional()
  @Transform(recortar)
  @IsString()
  @MaxLength(140)
  name?: string;

  @ApiPropertyOptional({ description: 'Orden con la que rellenar los marcadores' })
  @IsOptional()
  @IsUUID('4', { message: 'El identificador de la orden no es válido' })
  orderId?: string;

  @ApiPropertyOptional({ description: 'Venta con la que rellenar los marcadores' })
  @IsOptional()
  @IsUUID('4', { message: 'El identificador de la venta no es válido' })
  saleId?: string;
}
