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
import { EquipmentService } from './equipment.service';
import { EquipmentTagsService } from './equipment-tags.service';
import { CheckTagDto, CreateTagPrefixDto } from './dto/equipment-tag.dto';
import {
  CreateEquipmentDto,
  QueryEquipmentDto,
  TransferEquipmentDto,
  UpdateEquipmentDto,
} from './dto/equipment.dto';

@ApiTags('clientes')
@ApiBearerAuth('access-token')
@AdminOnly()
@Controller({ path: 'equipos', version: '1' })
export class EquipmentController {
  constructor(
    private readonly equipment: EquipmentService,
    private readonly tags: EquipmentTagsService,
  ) {}

  // ------------------------------------------------------------------
  //  Etiqueta interna
  //
  //  Estas rutas van antes de `:id`: con el orden contrario, Nest
  //  interpretaría «etiquetas» como un identificador.
  // ------------------------------------------------------------------

  @Get('etiquetas/prefijos')
  @ApiOperation({ summary: 'Consecutivos de etiqueta interna configurados' })
  listTagPrefixes() {
    return this.tags.listarPrefijos();
  }

  @Post('etiquetas/prefijos')
  @ApiOperation({ summary: 'Crear un consecutivo de etiqueta interna' })
  @Audit({ action: 'equipment.tag_prefix_created', entity: 'Setting' })
  createTagPrefix(
    @Body() dto: CreateTagPrefixDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.tags.crearPrefijo(dto, actor);
  }

  @Delete('etiquetas/prefijos/:prefix')
  @ApiOperation({ summary: 'Quitar un consecutivo (los equipos rotulados no se tocan)' })
  @Audit({ action: 'equipment.tag_prefix_deleted', entity: 'Setting' })
  removeTagPrefix(
    @Param('prefix') prefix: string,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.tags.eliminarPrefijo(prefix, actor);
  }

  @Get('etiquetas/sugerir/:prefix')
  @ApiOperation({ summary: 'Siguiente etiqueta libre de un consecutivo' })
  suggestTag(@Param('prefix') prefix: string) {
    return this.tags.sugerir(prefix);
  }

  @Get('etiquetas/disponible')
  @ApiOperation({ summary: 'Comprobar que una etiqueta no esté repetida' })
  checkTag(@Query() query: CheckTagDto) {
    return this.tags.verificarDisponible(query.valor, query.equipoId);
  }

  @Post()
  @ApiOperation({ summary: 'Registrar un equipo y enlazarlo a un cliente' })
  @Audit({ action: 'equipment.created', entity: 'Equipment', entityIdFrom: 'result' })
  create(@Body() dto: CreateEquipmentDto, @CurrentUser() actor: AuthenticatedUser) {
    return this.equipment.create(dto, actor);
  }

  @Get()
  @ApiOperation({ summary: 'Listar equipos con filtros' })
  findAll(@Query() query: QueryEquipmentDto) {
    return this.equipment.findAll(query);
  }

  @Get('serie/:serial')
  @ApiOperation({ summary: 'Buscar un equipo por número de serie' })
  findBySerial(@Param('serial') serial: string) {
    return this.equipment.findBySerial(serial);
  }

  @Get('cliente/:customerId')
  @ApiOperation({ summary: 'Equipos de un cliente' })
  findByCustomer(@Param('customerId', ParseUUIDPipe) customerId: string) {
    return this.equipment.findByCustomer(customerId);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Detalle del equipo con todo su historial de servicio' })
  findOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.equipment.findOne(id);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Actualizar los datos del equipo' })
  @Audit({ action: 'equipment.updated', entity: 'Equipment', entityIdFrom: 'params' })
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateEquipmentDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.equipment.update(id, dto, actor);
  }

  @Patch(':id/trasladar')
  @ApiOperation({ summary: 'Cambiar el propietario del equipo' })
  @Audit({ action: 'equipment.transferred', entity: 'Equipment', entityIdFrom: 'params' })
  transfer(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: TransferEquipmentDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.equipment.transfer(id, dto, actor);
  }

  @Post(':id/restaurar')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Deshacer la baja de un equipo' })
  @Audit({ action: 'equipment.restored', entity: 'Equipment', entityIdFrom: 'params' })
  restore(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.equipment.restore(id, actor);
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Dar de baja el equipo' })
  @Audit({ action: 'equipment.deleted', entity: 'Equipment', entityIdFrom: 'params' })
  remove(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.equipment.remove(id, actor);
  }
}
