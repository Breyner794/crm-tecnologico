import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  Min,
  MaxLength,
} from 'class-validator';

const recortar = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

/** Consecutivo de etiqueta interna que el taller define en el panel. */
export class CreateTagPrefixDto {
  @ApiProperty({
    description: 'Texto que va antes del número. Puede llevar guion o barra.',
    example: 'PC-',
  })
  @Transform(recortar)
  @IsString()
  @MaxLength(20, { message: 'El prefijo no puede pasar de 20 caracteres' })
  @Matches(/^[A-Za-z0-9ÁÉÍÓÚÑáéíóúñ._/-]{1,20}$/, {
    message: 'El prefijo solo admite letras, números, punto, guion, guion bajo y barra',
  })
  prefix: string;

  @ApiPropertyOptional({
    description: 'Dígitos del número: con 4, el equipo 7 queda como PC-0007',
    default: 4,
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(10)
  padding?: number;

  @ApiPropertyOptional({ description: 'Primer número de la serie', default: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(1_000_000)
  startAt?: number;
}

export class CheckTagDto {
  @ApiProperty({ description: 'Etiqueta que se quiere usar', example: 'PC-0007' })
  @Transform(recortar)
  @IsString()
  @MaxLength(40)
  valor: string;

  @ApiPropertyOptional({
    description: 'Equipo que se está editando, para no compararlo consigo mismo',
  })
  @IsOptional()
  @IsUUID('4')
  equipoId?: string;
}
