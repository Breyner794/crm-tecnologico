import {
  Body,
  Controller,
  DefaultValuePipe,
  Get,
  Param,
  ParseIntPipe,
  ParseUUIDPipe,
  Patch,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';

import { AdminOnly, Audit, CurrentUser } from '../../common/decorators';
import { ErrorLogsService } from './error-logs.service';
import { QueryErrorLogsDto } from './dto/query-error-logs.dto';
import { ResolveErrorDto } from './dto/resolve-error.dto';

@ApiTags('errores')
@ApiBearerAuth('access-token')
@AdminOnly()
@Controller({ path: 'errores', version: '1' })
export class ErrorLogsController {
  constructor(private readonly errorLogs: ErrorLogsService) {}

  @Get()
  @ApiOperation({ summary: 'Listar errores capturados' })
  findAll(@Query() query: QueryErrorLogsDto) {
    return this.errorLogs.findAll(query);
  }

  @Get('resumen')
  @ApiOperation({ summary: 'Resumen por nivel y módulo para el panel' })
  // `DefaultValuePipe` antes de `ParseIntPipe`: el parámetro es opcional
  // y sin un valor por defecto la conversión recibe `undefined` y falla.
  summary(@Query('days', new DefaultValuePipe(7), ParseIntPipe) days: number) {
    return this.errorLogs.getSummary(days);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Detalle de un error con su traza y contexto' })
  findOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.errorLogs.findOne(id);
  }

  @Patch(':id/resolver')
  @ApiOperation({ summary: 'Marcar el error como atendido' })
  @Audit({ action: 'error.resolved', entity: 'ErrorLog', entityIdFrom: 'params' })
  resolve(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ResolveErrorDto,
    @CurrentUser('email') email: string,
  ) {
    return this.errorLogs.resolve(id, dto, email);
  }
}
