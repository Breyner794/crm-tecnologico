import {
  Body,
  Controller,
  DefaultValuePipe,
  Delete,
  Get,
  Param,
  ParseIntPipe,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';

import { AdminOnly, Audit, CurrentUser } from '../../common/decorators';
import type { AuthenticatedUser } from '../../common/decorators';
import { InventoryService } from './inventory.service';
import {
  BulkPriceUpdateDto,
  CreateCategoryDto,
  CreateInventoryItemDto,
  CreateStockMovementDto,
  QueryInventoryDto,
  QueryMovementsDto,
  UpdateCategoryDto,
  UpdateInventoryItemDto,
} from './dto/inventory.dto';

/**
 * Inventario. La gestión completa es del administrador; el técnico solo
 * dispone de la búsqueda de componentes, que usa desde la pantalla de la
 * orden para registrar lo que instaló. En esa búsqueda no se le muestra
 * el costo ni los precios mínimos.
 */
@ApiTags('inventario')
@ApiBearerAuth('access-token')
@Controller({ path: 'inventario', version: '1' })
export class InventoryController {
  constructor(private readonly inventory: InventoryService) {}

  // ------------------------------------------------------------------
  //  Búsqueda disponible para técnicos
  // ------------------------------------------------------------------

  @Get('buscar')
  @ApiOperation({
    summary: 'Buscar componentes por SKU o nombre para asignarlos a una orden',
  })
  lookup(
    @CurrentUser('role') role: UserRole,
    @Query('limit', new DefaultValuePipe(15), ParseIntPipe) limit: number,
    @Query('q') term?: string,
  ) {
    return this.inventory.lookup(term ?? '', role, limit);
  }

  // ------------------------------------------------------------------
  //  Categorías (administrador)
  // ------------------------------------------------------------------

  @Get('categorias')
  @AdminOnly()
  @ApiOperation({ summary: 'Listar categorías' })
  findCategories() {
    return this.inventory.findCategories();
  }

  @Post('categorias')
  @AdminOnly()
  @ApiOperation({ summary: 'Crear una categoría' })
  @Audit({
    action: 'inventory.category_created',
    entity: 'InventoryCategory',
    entityIdFrom: 'result',
  })
  createCategory(
    @Body() dto: CreateCategoryDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.inventory.createCategory(dto, actor);
  }

  @Patch('categorias/:id')
  @AdminOnly()
  @ApiOperation({ summary: 'Actualizar una categoría' })
  updateCategory(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateCategoryDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.inventory.updateCategory(id, dto, actor);
  }

  @Delete('categorias/:id')
  @AdminOnly()
  @ApiOperation({ summary: 'Eliminar una categoría vacía' })
  removeCategory(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.inventory.removeCategory(id, actor);
  }

  // ------------------------------------------------------------------
  //  Panel y movimientos (administrador)
  // ------------------------------------------------------------------

  @Get('resumen')
  @AdminOnly()
  @ApiOperation({ summary: 'Valor del inventario y alertas de reposición' })
  summary() {
    return this.inventory.getSummary();
  }

  @Get('movimientos')
  @AdminOnly()
  @ApiOperation({ summary: 'Kardex: todas las entradas y salidas' })
  findMovements(@Query() query: QueryMovementsDto) {
    return this.inventory.findMovements(query);
  }

  // ------------------------------------------------------------------
  //  Artículos
  // ------------------------------------------------------------------

  @Post()
  @AdminOnly()
  @ApiOperation({ summary: 'Crear un artículo con sus cuatro precios de venta' })
  @Audit({
    action: 'inventory.item_created',
    entity: 'InventoryItem',
    entityIdFrom: 'result',
  })
  createItem(
    @Body() dto: CreateInventoryItemDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.inventory.createItem(dto, actor);
  }

  @Get()
  @AdminOnly()
  @ApiOperation({ summary: 'Listar el catálogo nuevo y de segunda mano' })
  findItems(@Query() query: QueryInventoryDto, @CurrentUser('role') role: UserRole) {
    return this.inventory.findItems(query, role);
  }

  @Post('precios/masivo')
  @AdminOnly()
  @ApiOperation({ summary: 'Ajustar precios de varios artículos por porcentaje' })
  @Audit({ action: 'inventory.bulk_price_updated', entity: 'InventoryItem' })
  bulkPrices(@Body() dto: BulkPriceUpdateDto, @CurrentUser() actor: AuthenticatedUser) {
    return this.inventory.bulkUpdatePrices(dto, actor);
  }

  @Get(':id')
  @AdminOnly()
  @ApiOperation({ summary: 'Detalle del artículo con su kardex reciente' })
  findItem(@Param('id', ParseUUIDPipe) id: string, @CurrentUser('role') role: UserRole) {
    return this.inventory.findItem(id, role);
  }

  @Patch(':id')
  @AdminOnly()
  @ApiOperation({ summary: 'Actualizar datos o precios del artículo' })
  @Audit({
    action: 'inventory.item_updated',
    entity: 'InventoryItem',
    entityIdFrom: 'params',
  })
  updateItem(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateInventoryItemDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.inventory.updateItem(id, dto, actor);
  }

  @Post(':id/movimientos')
  @AdminOnly()
  @ApiOperation({ summary: 'Registrar una entrada o salida de existencias' })
  @Audit({
    action: 'inventory.stock_moved',
    entity: 'InventoryItem',
    entityIdFrom: 'params',
  })
  createMovement(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CreateStockMovementDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.inventory.createMovement(id, dto, actor);
  }

  @Delete(':id')
  @AdminOnly()
  @ApiOperation({ summary: 'Eliminar el artículo del catálogo' })
  @Audit({
    action: 'inventory.item_deleted',
    entity: 'InventoryItem',
    entityIdFrom: 'params',
  })
  removeItem(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.inventory.removeItem(id, actor);
  }
}
