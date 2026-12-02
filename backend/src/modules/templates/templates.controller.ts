import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { TemplateKind } from '@prisma/client';

import { AdminOnly, Audit, CurrentUser } from '../../common/decorators';
import type { AuthenticatedUser } from '../../common/decorators';
import { TemplatesService } from './templates.service';
import {
  CreateTemplateDto,
  PreviewTemplateDto,
  QueryTemplatesDto,
  SendTemplateEmailDto,
  UpdateTemplateDto,
} from './dto/template.dto';

/**
 * Plantillas de correos y documentos. Solo el administrador: lo que se
 * edita aquí sale impreso o enviado con el nombre del taller.
 */
@ApiTags('plantillas')
@ApiBearerAuth('access-token')
@AdminOnly()
@Controller({ path: 'plantillas', version: '1' })
export class TemplatesController {
  constructor(private readonly templates: TemplatesService) {}

  @Get()
  @ApiOperation({ summary: 'Listar plantillas, filtrables por canal y tipo' })
  findAll(@Query() query: QueryTemplatesDto) {
    return this.templates.findAll(query);
  }

  /**
   * Antes de `:key`: declarado después, Nest tomaría «marcadores» por
   * una clave de plantilla.
   */
  @Get('marcadores')
  @ApiOperation({ summary: 'Catálogo de marcadores disponibles por tipo de plantilla' })
  markers(@Query('kind') kind?: TemplateKind) {
    return this.templates.markers(kind);
  }

  @Post()
  @ApiOperation({ summary: 'Crear una plantilla' })
  @Audit({
    action: 'template.created',
    entity: 'DocumentTemplate',
    entityIdFrom: 'result',
  })
  create(@Body() dto: CreateTemplateDto, @CurrentUser() actor: AuthenticatedUser) {
    return this.templates.create(dto, actor);
  }

  @Get(':key')
  @ApiOperation({ summary: 'Detalle de una plantilla' })
  findOne(@Param('key') key: string) {
    return this.templates.findByKey(key);
  }

  @Patch(':key')
  @ApiOperation({ summary: 'Editar el nombre, el asunto o el cuerpo de una plantilla' })
  @Audit({
    action: 'template.updated',
    entity: 'DocumentTemplate',
    entityIdFrom: 'params',
    entityIdField: 'key',
  })
  update(
    @Param('key') key: string,
    @Body() dto: UpdateTemplateDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.templates.update(key, dto, actor);
  }

  @Post(':key/vista-previa')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Renderizar la plantilla con datos de ejemplo o con una orden o venta real',
  })
  preview(@Param('key') key: string, @Body() dto: PreviewTemplateDto) {
    return this.templates.preview(key, dto);
  }

  @Post(':key/restaurar')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Devolver una plantilla de fábrica a su texto original' })
  @Audit({
    action: 'template.restored',
    entity: 'DocumentTemplate',
    entityIdFrom: 'params',
    entityIdField: 'key',
  })
  restore(@Param('key') key: string, @CurrentUser() actor: AuthenticatedUser) {
    return this.templates.restore(key, actor);
  }

  @Post(':key/enviar-correo')
  @HttpCode(HttpStatus.ACCEPTED)
  @ApiOperation({ summary: 'Enviar al cliente un correo armado con esta plantilla' })
  @Audit({
    action: 'template.email_sent',
    entity: 'DocumentTemplate',
    entityIdFrom: 'params',
    entityIdField: 'key',
  })
  sendEmail(
    @Param('key') key: string,
    @Body() dto: SendTemplateEmailDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.templates.sendEmail(key, dto, actor);
  }

  @Delete(':key')
  @ApiOperation({ summary: 'Eliminar una plantilla creada a mano' })
  @Audit({
    action: 'template.deleted',
    entity: 'DocumentTemplate',
    entityIdFrom: 'params',
    entityIdField: 'key',
  })
  remove(@Param('key') key: string, @CurrentUser() actor: AuthenticatedUser) {
    return this.templates.remove(key, actor);
  }
}
