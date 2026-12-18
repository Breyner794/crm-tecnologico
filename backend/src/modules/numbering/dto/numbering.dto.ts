import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  IsBoolean,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

const recortar = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

/** Formato de una serie de numeración, tal como se edita en el panel. */
export class UpdateSeriesFormatDto {
  @ApiProperty({
    description: 'Texto que va antes del número. Puede llevar guion o barra.',
    example: 'ORD-',
  })
  @Transform(recortar)
  @IsString()
  @MaxLength(20, { message: 'El prefijo no puede pasar de 20 caracteres' })
  @Matches(/^[A-Za-z0-9ÁÉÍÓÚÑáéíóúñ._/-]{1,20}$/, {
    message: 'El prefijo solo admite letras, números, punto, guion, guion bajo y barra',
  })
  prefix: string;

  @ApiPropertyOptional({
    description: 'Si el año se intercala entre el prefijo y el número',
    default: true,
  })
  @IsOptional()
  @IsBoolean()
  includeYear?: boolean;

  @ApiPropertyOptional({
    description: 'Dígitos del número: con 4, la orden 45 queda como ORD-2026-0045',
    default: 6,
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(12)
  padding?: number;

  @ApiPropertyOptional({ description: 'Primer número de la serie', default: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(1_000_000)
  startAt?: number;

  @ApiPropertyOptional({
    description:
      'Reiniciar el contador del año en curso para que la serie vuelva a empezar ' +
      'en el número de inicio. Lo ya emitido no se toca.',
    default: false,
  })
  @IsOptional()
  @IsBoolean()
  resetCounter?: boolean;
}
