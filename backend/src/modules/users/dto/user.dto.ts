import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { UserRole } from '@prisma/client';
import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsEmail,
  IsEnum,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';

import { PaginationDto } from '../../../common/dto/pagination.dto';
import { MENSAJE_PASSWORD, REGLA_PASSWORD } from '../../auth/dto/auth.dto';

const normalizarEmail = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim().toLowerCase() : value;

const recortar = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

export class CreateUserDto {
  @ApiProperty({ example: 'tecnico@taller.com' })
  @Transform(normalizarEmail)
  @IsEmail({}, { message: 'Escribe un correo electrónico válido' })
  @MaxLength(180)
  email: string;

  @ApiProperty({ example: 'Juan Pérez' })
  @Transform(recortar)
  @IsString()
  @MinLength(3, { message: 'El nombre debe tener al menos 3 caracteres' })
  @MaxLength(140)
  fullName: string;

  @ApiProperty({ description: 'Contraseña inicial; el usuario puede cambiarla' })
  @IsString()
  @MinLength(10, { message: MENSAJE_PASSWORD })
  @MaxLength(128)
  @Matches(REGLA_PASSWORD, { message: MENSAJE_PASSWORD })
  password: string;

  @ApiProperty({ enum: UserRole, default: UserRole.TECHNICIAN })
  @IsEnum(UserRole, { message: 'El rol debe ser ADMIN o TECHNICIAN' })
  role: UserRole = UserRole.TECHNICIAN;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(recortar)
  @IsString()
  @MaxLength(40)
  phone?: string;
}

export class UpdateUserDto {
  @ApiPropertyOptional()
  @IsOptional()
  @Transform(recortar)
  @IsString()
  @MinLength(3)
  @MaxLength(140)
  fullName?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(recortar)
  @IsString()
  @MaxLength(40)
  phone?: string;

  @ApiPropertyOptional({ enum: UserRole })
  @IsOptional()
  @IsEnum(UserRole)
  role?: UserRole;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(500)
  avatarUrl?: string;
}

/** Cambio de contraseña hecho por un administrador sobre otra cuenta. */
export class AdminResetPasswordDto {
  @ApiProperty()
  @IsString()
  @MinLength(10, { message: MENSAJE_PASSWORD })
  @MaxLength(128)
  @Matches(REGLA_PASSWORD, { message: MENSAJE_PASSWORD })
  newPassword: string;

  @ApiPropertyOptional({
    default: true,
    description: 'Cerrar todas las sesiones abiertas del usuario',
  })
  @IsOptional()
  @IsBoolean()
  revokeSessions?: boolean = true;
}

export class QueryUsersDto extends PaginationDto {
  @ApiPropertyOptional({ enum: UserRole })
  @IsOptional()
  @IsEnum(UserRole)
  role?: UserRole;

  @ApiPropertyOptional({ description: 'Filtrar por estado de la cuenta' })
  @IsOptional()
  @Transform(({ value }) => value === true || value === 'true' || value === '1')
  @IsBoolean()
  onlyActive?: boolean;

  @ApiPropertyOptional({ description: 'Incluir cuentas eliminadas' })
  @IsOptional()
  @Transform(({ value }) => value === true || value === 'true' || value === '1')
  @IsBoolean()
  includeDeleted?: boolean;
}
