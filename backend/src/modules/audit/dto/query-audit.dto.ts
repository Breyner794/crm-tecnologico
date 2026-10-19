import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';

import { PaginationDto } from '../../../common/dto/pagination.dto';

export class QueryAuditDto extends PaginationDto {
  @ApiPropertyOptional({ description: 'Filtrar por el usuario que ejecutó la acción' })
  @IsOptional()
  @IsUUID('4', { message: 'actorId debe ser un identificador válido' })
  actorId?: string;

  @ApiPropertyOptional({ description: 'Entidad afectada, por ejemplo ServiceOrder' })
  @IsOptional()
  @IsString()
  @MaxLength(60)
  entity?: string;

  @ApiPropertyOptional({ description: 'Identificador del registro afectado' })
  @IsOptional()
  @IsString()
  @MaxLength(60)
  entityId?: string;

  @ApiPropertyOptional({ description: 'Acción, por ejemplo order.status_changed' })
  @IsOptional()
  @IsString()
  @MaxLength(80)
  action?: string;

  @ApiPropertyOptional({ description: 'Desde (ISO)' })
  @IsOptional()
  @IsString()
  from?: string;

  @ApiPropertyOptional({ description: 'Hasta (ISO)' })
  @IsOptional()
  @IsString()
  to?: string;
}
