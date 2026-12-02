import { ApiPropertyOptional } from '@nestjs/swagger';
import { LogLevel } from '@prisma/client';
import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsEnum,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
} from 'class-validator';

import { PaginationDto } from '../../../common/dto/pagination.dto';

const aBooleano = ({ value }: { value: unknown }) =>
  value === true || value === 'true' || value === '1';

export class QueryErrorLogsDto extends PaginationDto {
  @ApiPropertyOptional({ enum: LogLevel })
  @IsOptional()
  @IsEnum(LogLevel, { message: 'level no es un nivel válido' })
  level?: LogLevel;

  @ApiPropertyOptional({ description: 'Módulo donde ocurrió el error' })
  @IsOptional()
  @IsString()
  @MaxLength(60)
  module?: string;

  @ApiPropertyOptional({ description: 'Usuario afectado' })
  @IsOptional()
  @IsUUID('4')
  userId?: string;

  @ApiPropertyOptional({ description: 'Mostrar solo los pendientes de atender' })
  @IsOptional()
  @Transform(aBooleano)
  @IsBoolean()
  onlyUnresolved?: boolean;

  @ApiPropertyOptional({ description: 'Mostrar solo los ya resueltos' })
  @IsOptional()
  @Transform(aBooleano)
  @IsBoolean()
  onlyResolved?: boolean;

  @ApiPropertyOptional({ description: 'Desde (ISO)' })
  @IsOptional()
  @IsString()
  from?: string;

  @ApiPropertyOptional({ description: 'Hasta (ISO)' })
  @IsOptional()
  @IsString()
  to?: string;
}
