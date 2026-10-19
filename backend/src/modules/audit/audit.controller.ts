import { Controller, Get, Param, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';

import { AdminOnly } from '../../common/decorators';
import { AuditService } from './audit.service';
import { QueryAuditDto } from './dto/query-audit.dto';

/**
 * La bitácora es de solo lectura y exclusiva del administrador: un
 * técnico no puede consultar ni alterar el registro de actividad.
 */
@ApiTags('auditoria')
@ApiBearerAuth('access-token')
@AdminOnly()
@Controller({ path: 'auditoria', version: '1' })
export class AuditController {
  constructor(private readonly audit: AuditService) {}

  @Get()
  @ApiOperation({ summary: 'Listar la actividad registrada con filtros' })
  findAll(@Query() query: QueryAuditDto) {
    return this.audit.findAll(query);
  }

  @Get('opciones')
  @ApiOperation({ summary: 'Entidades y acciones disponibles para filtrar' })
  options() {
    return this.audit.getFilterOptions();
  }

  @Get(':entity/:entityId')
  @ApiOperation({ summary: 'Historial completo de un registro' })
  findByEntity(@Param('entity') entity: string, @Param('entityId') entityId: string) {
    return this.audit.findByEntity(entity, entityId);
  }
}
