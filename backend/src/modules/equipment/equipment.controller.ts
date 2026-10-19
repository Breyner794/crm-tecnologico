import {
  Body,
  Controller,
  Delete,
  Get,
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
  constructor(private readonly equipment: EquipmentService) {}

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

  @Delete(':id')
  @ApiOperation({ summary: 'Dar de baja el equipo' })
  @Audit({ action: 'equipment.deleted', entity: 'Equipment', entityIdFrom: 'params' })
  remove(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() actor: AuthenticatedUser) {
    return this.equipment.remove(id, actor);
  }
}
