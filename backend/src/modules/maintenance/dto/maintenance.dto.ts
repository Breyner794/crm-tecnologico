import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { Equals, IsBoolean, IsOptional } from 'class-validator';

/** El texto exacto que hay que escribir para confirmar. */
export const FRASE_LIMPIEZA = 'LIMPIAR';
export const FRASE_RESTAURACION = 'RESTAURAR';

/** Los formularios envían "true"/"false" como texto. */
const aBooleano = () =>
  Transform(({ value }) => {
    if (typeof value === 'boolean') return value;
    if (value === 'true') return true;
    if (value === 'false') return false;
    return value;
  });

export class ClearDataDto {
  @ApiProperty({
    example: FRASE_LIMPIEZA,
    description: 'Debe ser exactamente LIMPIAR; evita borrados por accidente',
  })
  @Equals(FRASE_LIMPIEZA, {
    message: `Para confirmar debes escribir ${FRASE_LIMPIEZA}`,
  })
  confirmacion: string;

  @ApiPropertyOptional({
    description: 'Borra también ajustes, plantillas, categorías y centro de ayuda',
  })
  @IsOptional()
  @aBooleano()
  @IsBoolean({ message: 'incluirConfiguracion debe ser verdadero o falso' })
  incluirConfiguracion?: boolean;

  @ApiPropertyOptional({ description: 'Conserva la auditoría y el registro de errores' })
  @IsOptional()
  @aBooleano()
  @IsBoolean({ message: 'conservarAuditoria debe ser verdadero o falso' })
  conservarAuditoria?: boolean;

  @ApiPropertyOptional({
    description: 'Cierra todas las sesiones abiertas (obliga a volver a entrar)',
  })
  @IsOptional()
  @aBooleano()
  @IsBoolean({ message: 'cerrarSesiones debe ser verdadero o falso' })
  cerrarSesiones?: boolean;
}

export class RestoreDto {
  @ApiProperty({
    example: FRASE_RESTAURACION,
    description: 'Debe ser exactamente RESTAURAR; la restauración reemplaza todo',
  })
  @Equals(FRASE_RESTAURACION, {
    message: `Para confirmar debes escribir ${FRASE_RESTAURACION}`,
  })
  confirmacion: string;
}
