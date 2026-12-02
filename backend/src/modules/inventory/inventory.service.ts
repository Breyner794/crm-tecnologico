import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  InventoryItem,
  ItemCondition,
  Prisma,
  StockMovementType,
  UserRole,
} from '@prisma/client';

import { PrismaService } from '../../prisma/prisma.service';
import { MoneyService } from '../../common/services/money.service';
import { PaginatedResult } from '../../common/dto/pagination.dto';
import { AuditService } from '../audit/audit.service';
import { SearchService } from '../search/search.service';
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

/** Movimientos que restan existencia. El resto suma. */
const MOVIMIENTOS_DE_SALIDA = new Set<StockMovementType>([
  StockMovementType.SALE_OUT,
  StockMovementType.ORDER_OUT,
  StockMovementType.ADJUST_OUT,
  StockMovementType.TRANSFER_OUT,
  StockMovementType.WARRANTY_OUT,
]);

/**
 * Inventario multipropósito: un único catálogo para mercancía nueva y de
 * segunda mano, con los cuatro niveles de precio que fija el
 * administrador y un kardex donde queda toda entrada y salida.
 */
@Injectable()
export class InventoryService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly money: MoneyService,
    private readonly audit: AuditService,
    private readonly search: SearchService,
  ) {}

  // ==================================================================
  //  Categorías
  // ==================================================================

  async createCategory(dto: CreateCategoryDto, actor: { id: string; email: string }) {
    const slug = this.slugify(dto.name);

    const existente = await this.prisma.inventoryCategory.findFirst({
      where: { OR: [{ name: dto.name }, { slug }] },
      select: { id: true, name: true },
    });

    if (existente) {
      throw new ConflictException(`Ya existe la categoría "${existente.name}"`);
    }

    const categoria = await this.prisma.inventoryCategory.create({
      data: {
        name: dto.name,
        slug,
        description: dto.description,
        parentId: dto.parentId,
      },
    });

    await this.audit.record({
      action: 'inventory.category_created',
      entity: 'InventoryCategory',
      entityId: categoria.id,
      summary: `Se creó la categoría "${categoria.name}"`,
      actorId: actor.id,
      actorEmail: actor.email,
    });

    return categoria;
  }

  async findCategories() {
    return this.prisma.inventoryCategory.findMany({
      orderBy: { name: 'asc' },
      include: {
        _count: { select: { items: true, children: true } },
        parent: { select: { id: true, name: true } },
      },
    });
  }

  async updateCategory(
    id: string,
    dto: UpdateCategoryDto,
    actor: { id: string; email: string },
  ) {
    const categoria = await this.prisma.inventoryCategory.findUnique({ where: { id } });
    if (!categoria) throw new NotFoundException('La categoría no existe');

    // Una categoría no puede ser su propio padre ni descender de sí misma.
    if (dto.parentId) {
      if (dto.parentId === id) {
        throw new BadRequestException(
          'Una categoría no puede ser su propia categoría padre',
        );
      }
      await this.assertNoCycle(id, dto.parentId);
    }

    const actualizada = await this.prisma.inventoryCategory.update({
      where: { id },
      data: {
        name: dto.name,
        slug: dto.name ? this.slugify(dto.name) : undefined,
        description: dto.description,
        parentId: dto.parentId,
      },
    });

    await this.audit.record({
      action: 'inventory.category_updated',
      entity: 'InventoryCategory',
      entityId: id,
      summary: `Se actualizó la categoría "${actualizada.name}"`,
      before: categoria,
      after: actualizada,
      actorId: actor.id,
      actorEmail: actor.email,
    });

    return actualizada;
  }

  async removeCategory(id: string, actor: { id: string; email: string }) {
    const categoria = await this.prisma.inventoryCategory.findUnique({
      where: { id },
      include: { _count: { select: { items: true, children: true } } },
    });

    if (!categoria) throw new NotFoundException('La categoría no existe');

    if (categoria._count.items > 0) {
      throw new ConflictException(
        `La categoría tiene ${categoria._count.items} artículo(s). Reasígnalos antes de eliminarla.`,
      );
    }

    if (categoria._count.children > 0) {
      throw new ConflictException(
        'La categoría tiene subcategorías. Elimínalas o reasígnalas primero.',
      );
    }

    await this.prisma.inventoryCategory.delete({ where: { id } });

    await this.audit.record({
      action: 'inventory.category_deleted',
      entity: 'InventoryCategory',
      entityId: id,
      summary: `Se eliminó la categoría "${categoria.name}"`,
      actorId: actor.id,
      actorEmail: actor.email,
    });

    return { message: `Categoría "${categoria.name}" eliminada` };
  }

  // ==================================================================
  //  Artículos
  // ==================================================================

  async createItem(dto: CreateInventoryItemDto, actor: { id: string; email: string }) {
    const existente = await this.prisma.inventoryItem.findUnique({
      where: { sku: dto.sku },
      select: { id: true, name: true, deletedAt: true },
    });

    if (existente) {
      throw new ConflictException(
        existente.deletedAt
          ? `El SKU ${dto.sku} pertenece a un artículo eliminado ("${existente.name}"). Restáuralo o usa otro SKU.`
          : `El SKU ${dto.sku} ya está en uso por "${existente.name}"`,
      );
    }

    this.assertPriceCoherence(dto);

    const articulo = await this.prisma.$transaction(async (tx) => {
      const creado = await tx.inventoryItem.create({
        data: {
          sku: dto.sku,
          name: dto.name,
          description: dto.description,
          condition: dto.condition,
          conditionNote: dto.conditionNote,
          categoryId: dto.categoryId,
          brand: dto.brand,
          model: dto.model,
          barcode: dto.barcode,
          unit: dto.unit ?? 'unidad',
          trackSerial: dto.trackSerial ?? false,
          costPrice: new Prisma.Decimal(dto.costPrice),
          priceDistributor: new Prisma.Decimal(dto.priceDistributor),
          priceDistributorMin: new Prisma.Decimal(dto.priceDistributorMin),
          priceEndUser: new Prisma.Decimal(dto.priceEndUser),
          priceEndUserMin: new Prisma.Decimal(dto.priceEndUserMin),
          taxRate: new Prisma.Decimal(dto.taxRate ?? 0),
          stockQty: dto.stockQty ?? 0,
          reorderLevel: dto.reorderLevel ?? 0,
          location: dto.location,
          supplier: dto.supplier,
          warrantyMonths: dto.warrantyMonths ?? 0,
          hasWarranty: dto.hasWarranty ?? true,
          attributes: dto.attributes as Prisma.InputJsonValue | undefined,
          imageUrl: dto.imageUrl,
          createdById: actor.id,
        },
      });

      // La existencia inicial entra como movimiento, para que el kardex
      // cuadre con la existencia desde el primer día.
      if ((dto.stockQty ?? 0) > 0) {
        await tx.stockMovement.create({
          data: {
            itemId: creado.id,
            type: StockMovementType.PURCHASE_IN,
            quantity: dto.stockQty!,
            balanceAfter: dto.stockQty!,
            unitCost: new Prisma.Decimal(dto.costPrice),
            reference: 'Existencia inicial',
            note: 'Registro inicial del artículo en el catálogo',
            userId: actor.id,
          },
        });
      }

      return creado;
    });

    void this.search.indexInventoryItem(articulo);

    await this.audit.record({
      action: 'inventory.item_created',
      entity: 'InventoryItem',
      entityId: articulo.id,
      summary:
        `Se creó el artículo ${articulo.sku} — ${articulo.name} ` +
        `(${this.conditionLabel(articulo.condition)})`,
      after: articulo,
      actorId: actor.id,
      actorEmail: actor.email,
    });

    return articulo;
  }

  async findItems(
    query: QueryInventoryDto,
    role: UserRole,
  ): Promise<PaginatedResult<unknown>> {
    const where: Prisma.InventoryItemWhereInput = { deletedAt: null };

    if (!query.includeInactive) where.isActive = true;
    if (query.condition) where.condition = query.condition;
    if (query.categoryId) where.categoryId = query.categoryId;
    if (query.brand) where.brand = { contains: query.brand, mode: 'insensitive' };
    if (query.inStock) where.stockQty = { gt: 0 };

    if (query.search) {
      where.OR = [
        { name: { contains: query.search, mode: 'insensitive' } },
        { sku: { contains: query.search, mode: 'insensitive' } },
        { barcode: { contains: query.search, mode: 'insensitive' } },
        { brand: { contains: query.search, mode: 'insensitive' } },
        { model: { contains: query.search, mode: 'insensitive' } },
        { description: { contains: query.search, mode: 'insensitive' } },
      ];
    }

    const [data, total] = await this.prisma.$transaction([
      this.prisma.inventoryItem.findMany({
        where,
        skip: query.skip,
        take: query.take,
        orderBy: query.buildOrderBy(
          ['createdAt', 'name', 'sku', 'stockQty', 'priceEndUser'] as const,
          'name',
        ),
        include: { category: { select: { id: true, name: true } } },
      }),
      this.prisma.inventoryItem.count({ where }),
    ]);

    // El filtro de existencia baja compara dos columnas, lo que Prisma no
    // expresa en `where`; se aplica después de traer la página.
    const filtrados = query.lowStock
      ? data.filter((i) => i.stockQty <= i.reorderLevel)
      : data;

    return new PaginatedResult(
      filtrados.map((i) => this.presentItem(i, role)),
      query.lowStock ? filtrados.length : total,
      query.page,
      query.limit,
    );
  }

  async findItem(id: string, role: UserRole) {
    const articulo = await this.prisma.inventoryItem.findUnique({
      where: { id },
      include: {
        category: { select: { id: true, name: true } },
        createdBy: { select: { id: true, fullName: true } },
        movements: {
          orderBy: { createdAt: 'desc' },
          take: 50,
          include: {
            user: { select: { id: true, fullName: true } },
            order: { select: { id: true, orderNumber: true } },
            sale: { select: { id: true, saleNumber: true } },
          },
        },
      },
    });

    if (!articulo || articulo.deletedAt)
      throw new NotFoundException('El artículo no existe');

    return {
      ...this.presentItem(articulo, role),
      category: articulo.category,
      createdBy: articulo.createdBy,
      movements: role === UserRole.ADMIN ? articulo.movements : undefined,
    };
  }

  /**
   * Búsqueda por SKU o nombre para asignar componentes a una orden o a
   * una venta. El técnico la usa desde la pantalla de la orden, por eso
   * está disponible para ambos roles — con los costos ocultos.
   */
  async lookup(term: string, role: UserRole, limit = 15) {
    if (!term || term.trim().length < 2) return [];

    const texto = term.trim();

    const items = await this.prisma.inventoryItem.findMany({
      where: {
        deletedAt: null,
        isActive: true,
        OR: [
          { sku: { contains: texto, mode: 'insensitive' } },
          { name: { contains: texto, mode: 'insensitive' } },
          { barcode: { contains: texto, mode: 'insensitive' } },
          { brand: { contains: texto, mode: 'insensitive' } },
          { model: { contains: texto, mode: 'insensitive' } },
        ],
      },
      take: limit,
      orderBy: [{ stockQty: 'desc' }, { name: 'asc' }],
    });

    return items.map((i) => this.presentItem(i, role));
  }

  async updateItem(
    id: string,
    dto: UpdateInventoryItemDto,
    actor: { id: string; email: string },
  ) {
    const anterior = await this.prisma.inventoryItem.findUnique({ where: { id } });
    if (!anterior || anterior.deletedAt)
      throw new NotFoundException('El artículo no existe');

    // Se valida la coherencia sobre el resultado final, mezclando lo que
    // llega con lo que ya estaba.
    this.assertPriceCoherence({
      priceDistributor: dto.priceDistributor ?? anterior.priceDistributor.toNumber(),
      priceDistributorMin:
        dto.priceDistributorMin ?? anterior.priceDistributorMin.toNumber(),
      priceEndUser: dto.priceEndUser ?? anterior.priceEndUser.toNumber(),
      priceEndUserMin: dto.priceEndUserMin ?? anterior.priceEndUserMin.toNumber(),
      costPrice: dto.costPrice ?? anterior.costPrice.toNumber(),
    });

    const actualizado = await this.prisma.inventoryItem.update({
      where: { id },
      data: {
        name: dto.name,
        condition: dto.condition,
        conditionNote: dto.conditionNote,
        description: dto.description,
        categoryId: dto.categoryId,
        brand: dto.brand,
        model: dto.model,
        barcode: dto.barcode,
        unit: dto.unit,
        trackSerial: dto.trackSerial,
        costPrice:
          dto.costPrice !== undefined ? new Prisma.Decimal(dto.costPrice) : undefined,
        priceDistributor:
          dto.priceDistributor !== undefined
            ? new Prisma.Decimal(dto.priceDistributor)
            : undefined,
        priceDistributorMin:
          dto.priceDistributorMin !== undefined
            ? new Prisma.Decimal(dto.priceDistributorMin)
            : undefined,
        priceEndUser:
          dto.priceEndUser !== undefined
            ? new Prisma.Decimal(dto.priceEndUser)
            : undefined,
        priceEndUserMin:
          dto.priceEndUserMin !== undefined
            ? new Prisma.Decimal(dto.priceEndUserMin)
            : undefined,
        taxRate: dto.taxRate !== undefined ? new Prisma.Decimal(dto.taxRate) : undefined,
        reorderLevel: dto.reorderLevel,
        location: dto.location,
        supplier: dto.supplier,
        warrantyMonths: dto.warrantyMonths,
        hasWarranty: dto.hasWarranty,
        isActive: dto.isActive,
        attributes: dto.attributes as Prisma.InputJsonValue | undefined,
        imageUrl: dto.imageUrl,
      },
    });

    void this.search.indexInventoryItem(actualizado);

    const cambioPrecios = this.describePriceChange(anterior, actualizado);

    await this.audit.record({
      action: cambioPrecios ? 'inventory.price_updated' : 'inventory.item_updated',
      entity: 'InventoryItem',
      entityId: id,
      summary:
        cambioPrecios ??
        `Se actualizó el artículo ${actualizado.sku} — ${actualizado.name}`,
      before: anterior,
      after: actualizado,
      actorId: actor.id,
      actorEmail: actor.email,
    });

    return actualizado;
  }

  /** Cambio porcentual de precios sobre un conjunto de artículos. */
  async bulkUpdatePrices(dto: BulkPriceUpdateDto, actor: { id: string; email: string }) {
    if (!dto.percentage) {
      throw new BadRequestException('Indica el porcentaje de ajuste a aplicar');
    }

    const articulos = await this.prisma.inventoryItem.findMany({
      where: { id: { in: dto.itemIds }, deletedAt: null },
    });

    if (articulos.length === 0) {
      throw new NotFoundException('No se encontró ninguno de los artículos indicados');
    }

    const factor = new Prisma.Decimal(1).add(new Prisma.Decimal(dto.percentage).div(100));

    const actualizados = await this.prisma.$transaction(
      articulos.map((a) =>
        this.prisma.inventoryItem.update({
          where: { id: a.id },
          data: {
            priceDistributor: this.money.round(a.priceDistributor.mul(factor)),
            priceDistributorMin: this.money.round(a.priceDistributorMin.mul(factor)),
            priceEndUser: this.money.round(a.priceEndUser.mul(factor)),
            priceEndUserMin: this.money.round(a.priceEndUserMin.mul(factor)),
          },
        }),
      ),
    );

    await this.audit.record({
      action: 'inventory.bulk_price_updated',
      entity: 'InventoryItem',
      summary:
        `Ajuste de ${dto.percentage > 0 ? '+' : ''}${dto.percentage}% en los 4 niveles de ` +
        `precio de ${actualizados.length} artículo(s). Motivo: ${dto.reason}`,
      before: articulos.map((a) => ({
        sku: a.sku,
        priceDistributor: a.priceDistributor.toFixed(2),
        priceEndUser: a.priceEndUser.toFixed(2),
      })),
      after: actualizados.map((a) => ({
        sku: a.sku,
        priceDistributor: a.priceDistributor.toFixed(2),
        priceEndUser: a.priceEndUser.toFixed(2),
      })),
      actorId: actor.id,
      actorEmail: actor.email,
    });

    for (const a of actualizados) void this.search.indexInventoryItem(a);

    return {
      message: `Se ajustaron los precios de ${actualizados.length} artículo(s)`,
      updated: actualizados.length,
    };
  }

  async removeItem(id: string, actor: { id: string; email: string }) {
    const articulo = await this.prisma.inventoryItem.findUnique({
      where: { id },
      select: { id: true, sku: true, name: true, stockQty: true, deletedAt: true },
    });

    if (!articulo || articulo.deletedAt)
      throw new NotFoundException('El artículo no existe');

    if (articulo.stockQty > 0) {
      throw new ConflictException(
        `El artículo todavía tiene ${articulo.stockQty} unidad(es) en existencia. ` +
          `Registra la salida antes de eliminarlo del catálogo.`,
      );
    }

    const eliminado = await this.prisma.inventoryItem.update({
      where: { id },
      data: { deletedAt: new Date(), isActive: false },
    });

    void this.search.removeInventoryItem(id);

    await this.audit.record({
      action: 'inventory.item_deleted',
      entity: 'InventoryItem',
      entityId: id,
      summary: `${actor.email} eliminó el artículo ${articulo.sku} — ${articulo.name}`,
      before: articulo,
      actorId: actor.id,
      actorEmail: actor.email,
    });

    return eliminado;
  }

  // ==================================================================
  //  Movimientos de existencias
  // ==================================================================

  /**
   * Registra una entrada o salida manual. Las salidas por venta o por
   * instalación en una orden las generan esos módulos, no esta ruta.
   */
  async createMovement(
    itemId: string,
    dto: CreateStockMovementDto,
    actor: { id: string; email: string },
  ) {
    return this.prisma.$transaction(async (tx) => {
      // Se vuelve a leer dentro de la transacción: dos entradas o salidas
      // simultáneas deben partir de la misma existencia real.
      const articulo = await tx.inventoryItem.findUnique({ where: { id: itemId } });

      if (!articulo || articulo.deletedAt) {
        throw new NotFoundException('El artículo no existe');
      }

      const esSalida = MOVIMIENTOS_DE_SALIDA.has(dto.type);
      const delta = esSalida ? -dto.quantity : dto.quantity;
      const nuevoSaldo = articulo.stockQty + delta;

      if (nuevoSaldo < 0) {
        throw new BadRequestException(
          `No hay existencia suficiente de ${articulo.name} (${articulo.sku}). ` +
            `Disponible: ${articulo.stockQty}, se intenta sacar: ${dto.quantity}.`,
        );
      }

      if (articulo.trackSerial && dto.serialNumbers) {
        if (dto.serialNumbers.length !== dto.quantity) {
          throw new BadRequestException(
            `Este artículo se controla por serie: indica ${dto.quantity} número(s) de serie, ` +
              `recibimos ${dto.serialNumbers.length}.`,
          );
        }
      }

      const movimiento = await tx.stockMovement.create({
        data: {
          itemId,
          type: dto.type,
          quantity: dto.quantity,
          balanceAfter: nuevoSaldo,
          unitCost:
            dto.unitCost !== undefined ? new Prisma.Decimal(dto.unitCost) : undefined,
          reference: dto.reference,
          note: dto.note,
          serialNumbers: dto.serialNumbers as Prisma.InputJsonValue | undefined,
          userId: actor.id,
        },
      });

      // Una entrada por compra a otro precio actualiza el costo de
      // referencia: sin eso, el margen que se reporta queda desfasado.
      const actualizarCosto =
        dto.type === StockMovementType.PURCHASE_IN && dto.unitCost !== undefined;

      await tx.inventoryItem.update({
        where: { id: itemId },
        data: {
          stockQty: nuevoSaldo,
          ...(actualizarCosto ? { costPrice: new Prisma.Decimal(dto.unitCost!) } : {}),
        },
      });

      await this.audit.record({
        action: 'inventory.stock_moved',
        entity: 'InventoryItem',
        entityId: itemId,
        summary:
          `${this.movementLabel(dto.type)} de ${dto.quantity} × ${articulo.name} ` +
          `(${articulo.sku}). Existencia: ${articulo.stockQty} → ${nuevoSaldo}` +
          (dto.reference ? `. Ref: ${dto.reference}` : ''),
        before: { stockQty: articulo.stockQty },
        after: { stockQty: nuevoSaldo, movementType: dto.type },
        actorId: actor.id,
        actorEmail: actor.email,
      });

      return movimiento;
    });
  }

  async findMovements(query: QueryMovementsDto): Promise<PaginatedResult<unknown>> {
    const where: Prisma.StockMovementWhereInput = {};

    if (query.itemId) where.itemId = query.itemId;
    if (query.type) where.type = query.type;

    if (query.from || query.to) {
      where.createdAt = {
        ...(query.from ? { gte: new Date(query.from) } : {}),
        ...(query.to ? { lte: this.endOfDay(query.to) } : {}),
      };
    }

    const [data, total] = await this.prisma.$transaction([
      this.prisma.stockMovement.findMany({
        where,
        skip: query.skip,
        take: query.take,
        orderBy: { createdAt: query.sortOrder },
        include: {
          item: {
            select: { id: true, sku: true, name: true, condition: true, unit: true },
          },
          user: { select: { id: true, fullName: true } },
          order: { select: { id: true, orderNumber: true } },
          sale: { select: { id: true, saleNumber: true } },
        },
      }),
      this.prisma.stockMovement.count({ where }),
    ]);

    return new PaginatedResult(data, total, query.page, query.limit);
  }

  // ==================================================================
  //  Panel de inventario
  // ==================================================================

  /** Valor del inventario y alertas de reposición. */
  async getSummary() {
    const [porCondicion, bajoMinimo, sinExistencia, totales] = await Promise.all([
      this.prisma.inventoryItem.groupBy({
        by: ['condition'],
        where: { deletedAt: null, isActive: true },
        _count: { _all: true },
        _sum: { stockQty: true },
        orderBy: { condition: 'asc' },
      }),
      // SQL directo porque la comparación es entre dos columnas de la
      // misma fila, algo que el `where` de Prisma no expresa.
      //
      // Nota sobre nombres: las tablas van en snake_case (`@@map`) pero
      // las columnas conservan el camelCase del modelo, así que hay que
      // entrecomillarlas. Lo mismo aplica al resto del SQL del proyecto.
      this.prisma.$queryRaw<
        Array<{
          id: string;
          sku: string;
          name: string;
          stockQty: number;
          reorderLevel: number;
        }>
      >`
        SELECT id, sku, name, "stockQty", "reorderLevel"
        FROM inventory_items
        WHERE "deletedAt" IS NULL
          AND "isActive" = true
          AND "reorderLevel" > 0
          AND "stockQty" <= "reorderLevel"
        ORDER BY ("stockQty" - "reorderLevel") ASC
        LIMIT 50
      `,
      this.prisma.inventoryItem.count({
        where: { deletedAt: null, isActive: true, stockQty: 0 },
      }),
      this.prisma.inventoryItem.aggregate({
        where: { deletedAt: null, isActive: true },
        _count: { _all: true },
        _sum: { stockQty: true },
      }),
    ]);

    // El valor del inventario multiplica costo por existencia línea a
    // línea; no se puede resolver con un `_sum` de Prisma.
    const valores = await this.prisma.$queryRaw<
      Array<{
        condition: string;
        costValue: string;
        retailValue: string;
      }>
    >`
      SELECT condition::text                                        AS condition,
             COALESCE(SUM("costPrice" * "stockQty"), 0)::text        AS "costValue",
             COALESCE(SUM("priceEndUser" * "stockQty"), 0)::text     AS "retailValue"
      FROM inventory_items
      WHERE "deletedAt" IS NULL AND "isActive" = true
      GROUP BY condition
    `;

    return {
      totalItems: totales._count._all,
      totalUnits: totales._sum.stockQty ?? 0,
      outOfStock: sinExistencia,
      byCondition: porCondicion.map((c) => {
        const valor = valores.find((v) => v.condition === c.condition);
        return {
          condition: c.condition,
          label: this.conditionLabel(c.condition),
          items: c._count._all,
          units: c._sum.stockQty ?? 0,
          costValue: Number(valor?.costValue ?? 0),
          retailValue: Number(valor?.retailValue ?? 0),
        };
      }),
      inventoryCostValue: valores.reduce((acc, v) => acc + Number(v.costValue), 0),
      inventoryRetailValue: valores.reduce((acc, v) => acc + Number(v.retailValue), 0),
      lowStockAlerts: bajoMinimo.map((i) => ({
        id: i.id,
        sku: i.sku,
        name: i.name,
        stockQty: Number(i.stockQty),
        reorderLevel: Number(i.reorderLevel),
      })),
    };
  }

  // ==================================================================
  //  Internos
  // ==================================================================

  /**
   * Oculta el costo y los mínimos al personal que no es administrador:
   * son información de negocio, y los mínimos no deben circular porque
   * son el piso que el vendedor no puede cruzar sin autorización.
   */
  private presentItem(item: InventoryItem, role: UserRole) {
    const base = {
      id: item.id,
      sku: item.sku,
      barcode: item.barcode,
      name: item.name,
      description: item.description,
      condition: item.condition,
      conditionLabel: this.conditionLabel(item.condition),
      conditionNote: item.conditionNote,
      brand: item.brand,
      model: item.model,
      unit: item.unit,
      trackSerial: item.trackSerial,
      currency: item.currency,
      priceDistributor: this.money.toNumber(item.priceDistributor),
      priceEndUser: this.money.toNumber(item.priceEndUser),
      taxRate: this.money.toNumber(item.taxRate),
      stockQty: item.stockQty,
      reservedQty: item.reservedQty,
      availableQty: item.stockQty - item.reservedQty,
      location: item.location,
      warrantyMonths: item.warrantyMonths,
      hasWarranty: item.hasWarranty,
      imageUrl: item.imageUrl,
      attributes: item.attributes,
      isActive: item.isActive,
      categoryId: item.categoryId,
      createdAt: item.createdAt,
      updatedAt: item.updatedAt,
    };

    if (role !== UserRole.ADMIN) return base;

    return {
      ...base,
      costPrice: this.money.toNumber(item.costPrice),
      priceDistributorMin: this.money.toNumber(item.priceDistributorMin),
      priceEndUserMin: this.money.toNumber(item.priceEndUserMin),
      reorderLevel: item.reorderLevel,
      supplier: item.supplier,
      marginEndUser: this.money.toNumber(
        this.money.marginPercent(item.priceEndUser, item.costPrice),
      ),
      marginDistributor: this.money.toNumber(
        this.money.marginPercent(item.priceDistributor, item.costPrice),
      ),
    };
  }

  /**
   * Comprueba que los cuatro precios tengan sentido entre sí. Un mínimo
   * por encima del precio de lista haría que toda venta normal pareciera
   * estar bajo el piso.
   */
  private assertPriceCoherence(precios: {
    costPrice: number;
    priceDistributor: number;
    priceDistributorMin: number;
    priceEndUser: number;
    priceEndUserMin: number;
  }): void {
    const problemas: string[] = [];

    if (precios.priceDistributorMin > precios.priceDistributor) {
      problemas.push(
        'el mínimo de distribuidor no puede ser mayor que el precio de venta a distribuidor',
      );
    }

    if (precios.priceEndUserMin > precios.priceEndUser) {
      problemas.push(
        'el mínimo de cliente final no puede ser mayor que el precio de venta a cliente final',
      );
    }

    // El precio a distribuidor por encima del de cliente final suele ser
    // un error de captura (se invirtieron las columnas).
    if (precios.priceDistributor > precios.priceEndUser && precios.priceEndUser > 0) {
      problemas.push(
        'el precio a distribuidor es mayor que el de cliente final; revisa si se ' +
          'invirtieron las columnas',
      );
    }

    if (problemas.length > 0) {
      throw new BadRequestException(
        `Los precios no son coherentes: ${problemas.join('; ')}.`,
      );
    }
  }

  private describePriceChange(
    antes: InventoryItem,
    despues: InventoryItem,
  ): string | null {
    const campos: Array<[keyof InventoryItem, string]> = [
      ['costPrice', 'costo'],
      ['priceDistributor', 'venta a distribuidor'],
      ['priceDistributorMin', 'mínimo distribuidor'],
      ['priceEndUser', 'venta a cliente final'],
      ['priceEndUserMin', 'mínimo cliente final'],
    ];

    const cambios = campos
      .filter(([campo]) => {
        const a = antes[campo] as Prisma.Decimal;
        const b = despues[campo] as Prisma.Decimal;
        return !a.equals(b);
      })
      .map(([campo, etiqueta]) => {
        const a = antes[campo] as Prisma.Decimal;
        const b = despues[campo] as Prisma.Decimal;
        return `${etiqueta} ${a.toFixed(2)} → ${b.toFixed(2)}`;
      });

    return cambios.length ? `Precios de ${despues.sku}: ${cambios.join(', ')}` : null;
  }

  /** Impide que una categoría termine siendo descendiente de sí misma. */
  private async assertNoCycle(categoryId: string, parentId: string): Promise<void> {
    let actual: string | null = parentId;
    const visitados = new Set<string>([categoryId]);

    while (actual) {
      if (visitados.has(actual)) {
        throw new BadRequestException('Esa jerarquía crearía un ciclo entre categorías');
      }
      visitados.add(actual);

      const padre: { parentId: string | null } | null =
        await this.prisma.inventoryCategory.findUnique({
          where: { id: actual },
          select: { parentId: true },
        });

      actual = padre?.parentId ?? null;
    }
  }

  private conditionLabel(condition: ItemCondition | string): string {
    const etiquetas: Record<string, string> = {
      NEW: 'Nuevo',
      USED: 'Usado',
      REFURBISHED: 'Reacondicionado',
      DAMAGED: 'Averiado',
      FOR_PARTS: 'Para repuestos',
    };
    return etiquetas[condition] ?? String(condition);
  }

  private movementLabel(type: StockMovementType): string {
    const etiquetas: Record<StockMovementType, string> = {
      PURCHASE_IN: 'Entrada por compra',
      SALE_OUT: 'Salida por venta',
      ORDER_OUT: 'Salida por instalación en orden',
      RETURN_IN: 'Entrada por devolución',
      ADJUST_IN: 'Ajuste positivo',
      ADJUST_OUT: 'Ajuste negativo',
      TRANSFER_IN: 'Traslado de entrada',
      TRANSFER_OUT: 'Traslado de salida',
      WARRANTY_OUT: 'Salida por garantía',
    };
    return etiquetas[type] ?? type;
  }

  private slugify(texto: string): string {
    return texto
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '');
  }

  private endOfDay(value: string): Date {
    const fecha = new Date(value);
    if (/^\d{4}-\d{2}-\d{2}$/.test(value)) fecha.setHours(23, 59, 59, 999);
    return fecha;
  }
}
