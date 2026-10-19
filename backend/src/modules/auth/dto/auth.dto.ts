import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsEmail,
  IsNotEmpty,
  IsOptional,
  IsString,
  Length,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';

/** Normaliza correos para que `Juan@X.com ` y `juan@x.com` sean el mismo. */
const normalizarEmail = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim().toLowerCase() : value;

/**
 * Política de contraseñas. Se valida aquí y también en el servicio,
 * porque el cambio de contraseña puede originarse en flujos distintos.
 */
export const REGLA_PASSWORD =
  /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9]).{10,}$/;

export const MENSAJE_PASSWORD =
  'La contraseña debe tener al menos 10 caracteres e incluir mayúscula, ' +
  'minúscula, número y un carácter especial';

export class LoginDto {
  @ApiProperty({ example: 'tecnico@taller.com' })
  @Transform(normalizarEmail)
  @IsEmail({}, { message: 'Escribe un correo electrónico válido' })
  email: string;

  @ApiProperty()
  @IsString()
  @IsNotEmpty({ message: 'La contraseña es obligatoria' })
  @MaxLength(128)
  password: string;
}

export class RequestEmailVerificationDto {
  @ApiProperty()
  @Transform(normalizarEmail)
  @IsEmail({}, { message: 'Escribe un correo electrónico válido' })
  email: string;
}

export class ConfirmEmailDto {
  @ApiProperty()
  @Transform(normalizarEmail)
  @IsEmail({}, { message: 'Escribe un correo electrónico válido' })
  email: string;

  @ApiProperty({ example: '483920', description: 'Código recibido por correo' })
  @IsString()
  @Matches(/^\d+$/, { message: 'El código solo contiene números' })
  @Length(4, 12, { message: 'El código no tiene la longitud esperada' })
  code: string;
}

export class RequestPasswordResetDto {
  @ApiProperty()
  @Transform(normalizarEmail)
  @IsEmail({}, { message: 'Escribe un correo electrónico válido' })
  email: string;
}

export class ConfirmPasswordResetDto {
  @ApiProperty()
  @Transform(normalizarEmail)
  @IsEmail({}, { message: 'Escribe un correo electrónico válido' })
  email: string;

  @ApiProperty({ example: '483920' })
  @IsString()
  @Matches(/^\d+$/, { message: 'El código solo contiene números' })
  @Length(4, 12)
  code: string;

  @ApiProperty()
  @IsString()
  @MinLength(10, { message: MENSAJE_PASSWORD })
  @MaxLength(128)
  @Matches(REGLA_PASSWORD, { message: MENSAJE_PASSWORD })
  newPassword: string;
}

export class ChangePasswordDto {
  @ApiProperty()
  @IsString()
  @IsNotEmpty({ message: 'Debes escribir tu contraseña actual' })
  @MaxLength(128)
  currentPassword: string;

  @ApiProperty()
  @IsString()
  @MinLength(10, { message: MENSAJE_PASSWORD })
  @MaxLength(128)
  @Matches(REGLA_PASSWORD, { message: MENSAJE_PASSWORD })
  newPassword: string;
}

export class RefreshTokenDto {
  @ApiPropertyOptional({
    description: 'Solo si el cliente no usa la cookie httpOnly',
  })
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  refreshToken?: string;
}

// ---------------------------------------------------------------------
//  Respuestas
// ---------------------------------------------------------------------

export class AuthUserResponse {
  @ApiProperty() id: string;
  @ApiProperty() email: string;
  @ApiProperty() fullName: string;
  @ApiProperty({ enum: ['ADMIN', 'TECHNICIAN'] }) role: string;
  @ApiProperty() isActive: boolean;
  @ApiPropertyOptional() avatarUrl?: string | null;
  @ApiPropertyOptional() lastLoginAt?: Date | null;
}

export class LoginResponse {
  @ApiProperty() accessToken: string;
  @ApiProperty() refreshToken: string;
  @ApiProperty({ description: 'Segundos de vida del token de acceso' })
  expiresIn: number;
  @ApiProperty({ type: AuthUserResponse }) user: AuthUserResponse;
}
