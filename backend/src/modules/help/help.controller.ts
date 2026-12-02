import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';

import { AdminOnly, Audit, CurrentUser } from '../../common/decorators';
import type { AuthenticatedUser } from '../../common/decorators';
import { HelpService } from './help.service';
import {
  CreateHelpCategoryDto,
  CreateHelpResourceDto,
  QueryHelpDto,
  UpdateHelpResourceDto,
} from './dto/help.dto';

/**
 * Documentación y enlaces de ayuda. Accesible a los dos roles: es la
 * segunda sección que ve el técnico, junto con las órdenes. Tanto él
 * como el administrador pueden aportar recursos.
 */
@ApiTags('ayuda')
@ApiBearerAuth('access-token')
@Controller({ path: 'ayuda', version: '1' })
export class HelpController {
  constructor(private readonly help: HelpService) {}

  // ------------------------------------------------------------------
  //  Categorías
  // ------------------------------------------------------------------

  @Get('categorias')
  @ApiOperation({ summary: 'Listar categorías de documentación' })
  findCategories() {
    return this.help.findCategories();
  }

  @Post('categorias')
  @AdminOnly()
  @ApiOperation({ summary: 'Crear una categoría de documentación' })
  createCategory(
    @Body() dto: CreateHelpCategoryDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.help.createCategory(dto, actor);
  }

  @Delete('categorias/:id')
  @AdminOnly()
  @ApiOperation({ summary: 'Eliminar una categoría vacía' })
  removeCategory(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.help.removeCategory(id, actor);
  }

  // ------------------------------------------------------------------
  //  Recursos
  // ------------------------------------------------------------------

  @Post()
  @ApiOperation({ summary: 'Agregar un enlace o un archivo de documentación' })
  @Audit({
    action: 'help.resource_created',
    entity: 'HelpResource',
    entityIdFrom: 'result',
  })
  create(@Body() dto: CreateHelpResourceDto, @CurrentUser() actor: AuthenticatedUser) {
    return this.help.createResource(dto, actor);
  }

  @Get()
  @ApiOperation({ summary: 'Buscar documentación por título, etiqueta o categoría' })
  findAll(@Query() query: QueryHelpDto) {
    return this.help.findResources(query);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Detalle del recurso' })
  findOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.help.findResource(id);
  }

  @Post(':id/abrir')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Registrar la visita y obtener el destino del recurso',
  })
  open(@Param('id', ParseUUIDPipe) id: string) {
    return this.help.registerClick(id);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Actualizar un recurso' })
  @Audit({
    action: 'help.resource_updated',
    entity: 'HelpResource',
    entityIdFrom: 'params',
  })
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateHelpResourceDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.help.updateResource(id, dto, actor);
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Eliminar un recurso' })
  @Audit({
    action: 'help.resource_deleted',
    entity: 'HelpResource',
    entityIdFrom: 'params',
  })
  remove(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.help.removeResource(id, actor);
  }
}
