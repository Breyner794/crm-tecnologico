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
import { OrdersService } from './orders.service';
import {
  ETIQUETAS_ESTADO,
  ETIQUETAS_PRIORIDAD,
  ETIQUETAS_TIPO_SERVICIO,
  TRANSICIONES_PERMITIDAS,
} from './orders.constants';
import {
  AddOrderPartDto,
  AssignOrderDto,
  CancelOrderDto,
  ChangeStatusDto,
  CreateOrderDto,
  CreateOrderEvidenceDto,
  CreateOrderNoteDto,
  DeliverOrderDto,
  QueryOrdersDto,
  ReopenForWarrantyDto,
  UpdateOrderAdminDto,
  UpdateOrderTechnicalDto,
  UpdateWarrantyCaseDto,
} from './dto/order.dto';

/**
 * Órdenes de servicio.
 *
 * Es la única sección de datos a la que accede el rol técnico, junto con
 * la de documentación. Dentro de ella puede: ver todas las órdenes,
 * asignárselas, mover el estado, dejar notas, registrar la solución y
 * las recomendaciones, adjuntar evidencias y anotar los componentes
 * instalados. Lo que no puede es tocar los datos del cliente ni los
 * importes, que están en las rutas marcadas como administrativas.
 */
@ApiTags('ordenes')
@ApiBearerAuth('access-token')
@Controller({ path: 'ordenes', version: '1' })
export class OrdersController {
  constructor(private readonly orders: OrdersService) {}

  // ------------------------------------------------------------------
  //  Catálogos de apoyo para la interfaz
  // ------------------------------------------------------------------

  @Get('catalogos')
  @ApiOperation({ summary: 'Estados, prioridades y transiciones permitidas' })
  catalogs() {
    return {
      statuses: Object.entries(ETIQUETAS_ESTADO).map(([value, label]) => ({
        value,
        label,
      })),
      priorities: Object.entries(ETIQUETAS_PRIORIDAD).map(([value, label]) => ({
        value,
        label,
      })),
      serviceKinds: Object.entries(ETIQUETAS_TIPO_SERVICIO).map(([value, label]) => ({
        value,
        label,
      })),
      transitions: TRANSICIONES_PERMITIDAS,
    };
  }

  @Get('panel')
  @ApiOperation({ summary: 'Contadores del panel inicial' })
  dashboard(@CurrentUser() actor: AuthenticatedUser) {
    return this.orders.getDashboard(actor);
  }

  // ------------------------------------------------------------------
  //  Alta (administrador: implica registrar o enlazar al cliente)
  // ------------------------------------------------------------------

  @Post()
  @AdminOnly()
  @ApiOperation({ summary: 'Abrir una orden de servicio al recibir un equipo' })
  @Audit({ action: 'order.created', entity: 'ServiceOrder', entityIdFrom: 'result' })
  create(@Body() dto: CreateOrderDto, @CurrentUser() actor: AuthenticatedUser) {
    return this.orders.create(dto, actor);
  }

  // ------------------------------------------------------------------
  //  Consulta (técnicos y administrador)
  // ------------------------------------------------------------------

  @Get()
  @ApiOperation({ summary: 'Listar órdenes con filtros' })
  findAll(@Query() query: QueryOrdersDto, @CurrentUser() actor: AuthenticatedUser) {
    return this.orders.findAll(query, actor);
  }

  @Get('numero/:orderNumber')
  @ApiOperation({ summary: 'Buscar una orden por su número' })
  findByNumber(
    @Param('orderNumber') orderNumber: string,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.orders.findByNumber(orderNumber, actor);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Detalle de la orden' })
  findOne(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.orders.findOne(id, actor);
  }

  // ------------------------------------------------------------------
  //  Trabajo técnico
  // ------------------------------------------------------------------

  @Patch(':id/tecnico')
  @ApiOperation({
    summary: 'Registrar diagnóstico, solución y recomendaciones',
  })
  @Audit({
    action: 'order.technical_updated',
    entity: 'ServiceOrder',
    entityIdFrom: 'params',
  })
  updateTechnical(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateOrderTechnicalDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.orders.updateTechnical(id, dto, actor);
  }

  @Patch(':id/estado')
  @ApiOperation({
    summary: 'Cambiar el estado. Completar exige responsable, diagnóstico y solución.',
  })
  @Audit({
    action: 'order.status_changed',
    entity: 'ServiceOrder',
    entityIdFrom: 'params',
  })
  changeStatus(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ChangeStatusDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.orders.changeStatus(id, dto, actor);
  }

  @Patch(':id/asignar')
  @ApiOperation({
    summary: 'Asignar responsable. El técnico solo puede tomarla para sí mismo.',
  })
  @Audit({ action: 'order.assigned', entity: 'ServiceOrder', entityIdFrom: 'params' })
  assign(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AssignOrderDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.orders.assign(id, dto, actor);
  }

  @Post(':id/tomar')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Tomar la orden como responsable' })
  @Audit({ action: 'order.assigned', entity: 'ServiceOrder', entityIdFrom: 'params' })
  claim(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() actor: AuthenticatedUser) {
    return this.orders.assign(id, {}, actor);
  }

  // ------------------------------------------------------------------
  //  Notas
  // ------------------------------------------------------------------

  @Post(':id/notas')
  @ApiOperation({ summary: 'Agregar una nota interna o visible al cliente' })
  @Audit({ action: 'order.note_added', entity: 'ServiceOrder', entityIdFrom: 'params' })
  addNote(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CreateOrderNoteDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.orders.addNote(id, dto, actor);
  }

  @Delete(':id/notas/:noteId')
  @ApiOperation({ summary: 'Eliminar una nota' })
  removeNote(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('noteId', ParseUUIDPipe) noteId: string,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.orders.removeNote(id, noteId, actor);
  }

  // ------------------------------------------------------------------
  //  Evidencias del antes y el después
  // ------------------------------------------------------------------

  @Post(':id/evidencias')
  @ApiOperation({ summary: 'Adjuntar evidencia del antes o el después' })
  @Audit({
    action: 'order.evidence_added',
    entity: 'ServiceOrder',
    entityIdFrom: 'params',
  })
  addEvidence(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CreateOrderEvidenceDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.orders.addEvidence(id, dto, actor);
  }

  @Delete(':id/evidencias/:evidenceId')
  @ApiOperation({ summary: 'Eliminar una evidencia' })
  removeEvidence(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('evidenceId', ParseUUIDPipe) evidenceId: string,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.orders.removeEvidence(id, evidenceId, actor);
  }

  // ------------------------------------------------------------------
  //  Componentes instalados
  // ------------------------------------------------------------------

  @Patch(':id/garantia/:caseId')
  @ApiOperation({ summary: 'Registrar el trabajo técnico de la garantía en curso' })
  @Audit({
    action: 'order.warranty_work_updated',
    entity: 'ServiceOrder',
    entityIdFrom: 'params',
  })
  updateWarrantyCase(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('caseId', ParseUUIDPipe) caseId: string,
    @Body() dto: UpdateWarrantyCaseDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.orders.updateWarrantyCase(id, caseId, dto, actor);
  }

  @Post(':id/componentes')
  @ApiOperation({
    summary: 'Registrar un componente instalado y descontarlo del inventario',
  })
  @Audit({ action: 'order.part_added', entity: 'ServiceOrder', entityIdFrom: 'params' })
  addPart(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AddOrderPartDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.orders.addPart(id, dto, actor);
  }

  @Delete(':id/componentes/:partId')
  @ApiOperation({ summary: 'Retirar un componente y devolverlo al inventario' })
  @Audit({ action: 'order.part_removed', entity: 'ServiceOrder', entityIdFrom: 'params' })
  removePart(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('partId', ParseUUIDPipe) partId: string,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.orders.removePart(id, partId, actor);
  }

  // ------------------------------------------------------------------
  //  Cierre (administrador)
  // ------------------------------------------------------------------

  @Patch(':id')
  @AdminOnly()
  @ApiOperation({ summary: 'Actualizar datos de recepción, costos y cobro' })
  @Audit({ action: 'order.updated', entity: 'ServiceOrder', entityIdFrom: 'params' })
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateOrderAdminDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.orders.updateAdmin(id, dto, actor);
  }

  @Post(':id/entregar')
  @AdminOnly()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Entregar el equipo y cerrar la orden' })
  @Audit({ action: 'order.delivered', entity: 'ServiceOrder', entityIdFrom: 'params' })
  deliver(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: DeliverOrderDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.orders.deliver(id, dto, actor);
  }

  @Post(':id/garantia')
  @AdminOnly()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Reabrir una orden entregada por garantía (motivo de 100 caracteres o más)',
  })
  @Audit({
    action: 'order.warranty_reopened',
    entity: 'ServiceOrder',
    entityIdFrom: 'params',
  })
  reopenForWarranty(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ReopenForWarrantyDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.orders.reopenForWarranty(id, dto, actor);
  }

  @Post(':id/cancelar')
  @AdminOnly()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Cancelar la orden indicando el motivo' })
  @Audit({ action: 'order.cancelled', entity: 'ServiceOrder', entityIdFrom: 'params' })
  cancel(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CancelOrderDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.orders.cancel(id, dto, actor);
  }

  @Delete(':id')
  @AdminOnly()
  @ApiOperation({ summary: 'Archivar una orden ya cerrada' })
  @Audit({ action: 'order.deleted', entity: 'ServiceOrder', entityIdFrom: 'params' })
  remove(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.orders.remove(id, actor);
  }
}
