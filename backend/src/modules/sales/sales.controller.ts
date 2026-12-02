import {
  Body,
  Controller,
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
import { SalesService } from './sales.service';
import {
  CancelSaleDto,
  CreateSaleDto,
  QuerySalesDto,
  UpdateSaleDto,
} from './dto/sale.dto';

/**
 * Ventas. Sección administrativa: es donde se acredita manualmente al
 * vendedor —técnico o vendedor— que hizo la venta, dato que después
 * alimenta la métrica por empleado.
 */
@ApiTags('ventas')
@ApiBearerAuth('access-token')
@AdminOnly()
@Controller({ path: 'ventas', version: '1' })
export class SalesController {
  constructor(private readonly sales: SalesService) {}

  @Post()
  @ApiOperation({ summary: 'Registrar una venta a distribuidor o cliente final' })
  @Audit({ action: 'sale.created', entity: 'Sale', entityIdFrom: 'result' })
  create(@Body() dto: CreateSaleDto, @CurrentUser() actor: AuthenticatedUser) {
    return this.sales.create(dto, actor);
  }

  @Get()
  @ApiOperation({ summary: 'Listar ventas con filtros' })
  findAll(@Query() query: QuerySalesDto) {
    return this.sales.findAll(query);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Detalle de la venta con utilidad y garantías' })
  findOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.sales.findOne(id);
  }

  @Post(':id/confirmar')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Confirmar un borrador: descuenta inventario y emite garantías',
  })
  @Audit({ action: 'sale.confirmed', entity: 'Sale', entityIdFrom: 'params' })
  confirm(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.sales.confirm(id, actor);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Ajustar vendedor acreditado, pago y observaciones' })
  @Audit({ action: 'sale.updated', entity: 'Sale', entityIdFrom: 'params' })
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateSaleDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.sales.update(id, dto, actor);
  }

  @Post(':id/cancelar')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Cancelar la venta y devolver la mercancía' })
  @Audit({ action: 'sale.cancelled', entity: 'Sale', entityIdFrom: 'params' })
  cancel(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CancelSaleDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.sales.cancel(id, dto, actor);
  }
}
