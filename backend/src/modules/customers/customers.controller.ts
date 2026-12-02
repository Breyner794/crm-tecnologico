import {
  Body,
  Controller,
  DefaultValuePipe,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseIntPipe,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';

import { AdminOnly, Audit, CurrentUser } from '../../common/decorators';
import type { AuthenticatedUser } from '../../common/decorators';
import { CustomersService } from './customers.service';
import {
  CreateCustomerDto,
  QueryCustomersDto,
  UpdateCustomerDto,
} from './dto/customer.dto';

/**
 * Sección exclusiva del administrador: el técnico no puede crear ni
 * editar la información del cliente, solo consultarla dentro de la orden
 * que tiene asignada.
 */
@ApiTags('clientes')
@ApiBearerAuth('access-token')
@AdminOnly()
@Controller({ path: 'clientes', version: '1' })
export class CustomersController {
  constructor(private readonly customers: CustomersService) {}

  @Post()
  @ApiOperation({ summary: 'Registrar un cliente' })
  @Audit({ action: 'customer.created', entity: 'Customer', entityIdFrom: 'result' })
  create(@Body() dto: CreateCustomerDto, @CurrentUser() actor: AuthenticatedUser) {
    return this.customers.create(dto, actor);
  }

  @Get()
  @ApiOperation({ summary: 'Listar clientes con filtros y búsqueda' })
  findAll(@Query() query: QueryCustomersDto) {
    return this.customers.findAll(query);
  }

  @Get('buscar')
  @ApiOperation({ summary: 'Búsqueda rápida para selectores' })
  quickSearch(
    @Query('limit', new DefaultValuePipe(10), ParseIntPipe) limit: number,
    @Query('q') term?: string,
  ) {
    return this.customers.quickSearch(term ?? '', limit);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Detalle del cliente con sus equipos' })
  findOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.customers.findOne(id);
  }

  @Get(':id/historial')
  @ApiOperation({
    summary: 'Historial completo: equipos, órdenes, compras y garantías',
  })
  history(@Param('id', ParseUUIDPipe) id: string) {
    return this.customers.getHistory(id);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Actualizar los datos del cliente' })
  @Audit({ action: 'customer.updated', entity: 'Customer', entityIdFrom: 'params' })
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateCustomerDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.customers.update(id, dto, actor);
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Dar de baja al cliente (baja lógica)' })
  @Audit({ action: 'customer.deleted', entity: 'Customer', entityIdFrom: 'params' })
  remove(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.customers.remove(id, actor);
  }

  @Post(':id/restaurar')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Restaurar un cliente dado de baja' })
  @Audit({ action: 'customer.restored', entity: 'Customer', entityIdFrom: 'params' })
  restore(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.customers.restore(id, actor);
  }
}
