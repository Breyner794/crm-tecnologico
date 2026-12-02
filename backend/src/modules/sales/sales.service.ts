import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  ItemCondition,
  Prisma,
  PriceTier,
  SaleStatus,
  StockMovementType,
} from '@prisma/client';

import { PrismaService } from '../../prisma/prisma.service';
import { CounterService } from '../../common/services/counter.service';
import { MoneyService } from '../../common/services/money.service';
import { PaginatedResult } from '../../common/dto/pagination.dto';
import type { AuthenticatedUser } from '../../common/decorators';
import { AuditService } from '../audit/audit.service';
import { WarrantiesService } from '../warranties/warranties.service';
import {
  CancelSaleDto,
  CreateSaleDto,
  QuerySalesDto,
  SaleItemInputDto,
  UpdateSaleDto,
} from './dto/sale.dto';

/** Línea ya resuelta, lista para guardarse. */
interface LineaResuelta {
  inventoryItemId?: string;
  description: string;
  sku?: string;
  serialNumber?: string;
  condition: ItemCondition;
  quantity: number;
  priceTier: PriceTier;
  unitPrice: Prisma.Decimal;
  unitCost: Prisma.Decimal;
  discount: Prisma.Decimal;
  lineTotal: Prisma.Decimal;
  lineCost: Prisma.Decimal;
  hasWarranty: boolean;
  warrantyMonths: number;
  warrantyNote?: string;
}

/**
 * Ventas de mercancía, nueva y de segunda mano.
 *
 * El vendedor se elige al registrar la venta —puede ser un técnico o un
 * vendedor— y es lo que permite después medir cuánto vendió cada quien.
 * Al confirmar, se descuenta el inventario y se emiten las garantías en
 * la misma transacción: no puede quedar mercancía cobrada sin descontar.
 */
@Injectable()
export class SalesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly counters: CounterService,
    private readonly money: MoneyService,
    private readonly audit: AuditService,
    private readonly warranties: WarrantiesService,
    private readonly config: ConfigService,
  ) {}

  // ==================================================================
  //  Registro
  // ==================================================================

  async create(dto: CreateSaleDto, actor: AuthenticatedUser) {
    if (!dto.customerId && !dto.walkInName) {
      throw new BadRequestException(
        'Indica el cliente registrado o el nombre del comprador de mostrador',
      );
    }

    const vendedor = await this.prisma.user.findUnique({
      where: { id: dto.sellerId },
      select: { id: true, fullName: true, isActive: true, deletedAt: true },
    });

    if (!vendedor || vendedor.deletedAt) {
      throw new NotFoundException('El vendedor indicado no existe');
    }

    if (dto.customerId) {
      const cliente = await this.prisma.customer.findUnique({
        where: { id: dto.customerId },
        select: { id: true, deletedAt: true },
      });

      if (!cliente || cliente.deletedAt) {
        throw new NotFoundException('El cliente indicado no existe');
      }
    }

    const confirmar = dto.confirm !== false;
    const taxRate = dto.taxRate ?? this.config.get<number>('company.taxRate', 0);

    const venta = await this.prisma.$transaction(async (tx) => {
      const lineas = await this.resolveLines(tx, dto.items, dto.priceTier, actor);

      const totales = this.money.documentTotals({
        lines: lineas,
        globalDiscount: dto.discount,
        taxRate,
      });

      const saleNumber = await this.counters.next('VTA', tx);

      const creada = await tx.sale.create({
        data: {
          saleNumber,
          customerId: dto.customerId,
          walkInName: dto.walkInName,
          sellerId: dto.sellerId,
          createdById: actor.id,
          priceTier: dto.priceTier,
          status: confirmar ? SaleStatus.CONFIRMED : SaleStatus.DRAFT,
          paymentMethod: dto.paymentMethod,
          currency: this.config.get<string>('company.currency', 'USD'),
          subtotal: totales.subtotal,
          discount: totales.discount,
          tax: totales.tax,
          total: totales.total,
          totalCost: totales.totalCost,
          amountPaid: new Prisma.Decimal(dto.amountPaid ?? 0),
          notes: dto.notes,
          items: {
            create: lineas.map((l) => ({
              inventoryItemId: l.inventoryItemId,
              description: l.description,
              sku: l.sku,
              serialNumber: l.serialNumber,
              condition: l.condition,
              quantity: l.quantity,
              priceTier: l.priceTier,
              unitPrice: l.unitPrice,
              unitCost: l.unitCost,
              discount: l.discount,
              lineTotal: l.lineTotal,
              hasWarranty: l.hasWarranty,
              warrantyMonths: l.warrantyMonths,
              warrantyNote: l.warrantyNote,
            })),
          },
        },
        include: { items: true },
      });

      // El inventario se descuenta solo al confirmar: un borrador no
      // debe inmovilizar mercancía que todavía puede no venderse.
      if (confirmar) {
        await this.deductStock(tx, creada.id, creada.saleNumber, lineas, actor.id);
      }

      // Pago completo registrado de entrada.
      if (dto.amountPaid !== undefined && confirmar) {
        const pagado = new Prisma.Decimal(dto.amountPaid);
        if (pagado.greaterThanOrEqualTo(totales.total) && totales.total.greaterThan(0)) {
          await tx.sale.update({
            where: { id: creada.id },
            data: { status: SaleStatus.PAID },
          });
        } else if (pagado.greaterThan(0)) {
          await tx.sale.update({
            where: { id: creada.id },
            data: { status: SaleStatus.PARTIALLY_PAID },
          });
        }
      }

      return creada;
    });

    if (confirmar) await this.warranties.issueForSale(venta.id);

    await this.audit.record({
      action: 'sale.created',
      entity: 'Sale',
      entityId: venta.id,
      summary:
        `Venta ${venta.saleNumber} por ${venta.total.toFixed(2)} ` +
        `${venta.currency} (${this.money.tierLabel(dto.priceTier)}), ` +
        `${venta.items.length} línea(s), vendedor: ${vendedor.fullName}` +
        (confirmar ? '' : ' — borrador'),
      after: {
        saleNumber: venta.saleNumber,
        total: venta.total.toFixed(2),
        status: venta.status,
        sellerId: dto.sellerId,
      },
      actorId: actor.id,
      actorEmail: actor.email,
      actorRole: actor.role,
    });

    return this.findOne(venta.id);
  }

  /** Confirma un borrador: descuenta inventario y emite garantías. */
  async confirm(id: string, actor: AuthenticatedUser) {
    const venta = await this.prisma.sale.findUnique({
      where: { id },
      include: { items: true },
    });

    if (!venta || venta.deletedAt) throw new NotFoundException('La venta no existe');

    if (venta.status !== SaleStatus.DRAFT) {
      throw new ConflictException(
        `La venta ${venta.saleNumber} ya fue confirmada; su estado es ` +
          `"${this.statusLabel(venta.status)}".`,
      );
    }

    await this.prisma.$transaction(async (tx) => {
      const lineas: LineaResuelta[] = venta.items.map((i) => ({
        inventoryItemId: i.inventoryItemId ?? undefined,
        description: i.description,
        sku: i.sku ?? undefined,
        serialNumber: i.serialNumber ?? undefined,
        condition: i.condition,
        quantity: i.quantity,
        priceTier: i.priceTier,
        unitPrice: i.unitPrice,
        unitCost: i.unitCost,
        discount: i.discount,
        lineTotal: i.lineTotal,
        lineCost: i.unitCost.mul(i.quantity),
        hasWarranty: i.hasWarranty,
        warrantyMonths: i.warrantyMonths,
        warrantyNote: i.warrantyNote ?? undefined,
      }));

      await this.deductStock(tx, venta.id, venta.saleNumber, lineas, actor.id);

      await tx.sale.update({
        where: { id },
        data: { status: SaleStatus.CONFIRMED, soldAt: new Date() },
      });
    });

    await this.warranties.issueForSale(id);

    await this.audit.record({
      action: 'sale.confirmed',
      entity: 'Sale',
      entityId: id,
      summary: `Se confirmó la venta ${venta.saleNumber} y se descontó el inventario`,
      before: { status: SaleStatus.DRAFT },
      after: { status: SaleStatus.CONFIRMED },
      actorId: actor.id,
      actorEmail: actor.email,
      actorRole: actor.role,
    });

    return this.findOne(id);
  }

  // ==================================================================
  //  Consulta
  // ==================================================================

  async findAll(query: QuerySalesDto): Promise<PaginatedResult<unknown>> {
    const where: Prisma.SaleWhereInput = { deletedAt: null };

    if (query.status) where.status = query.status;
    if (query.priceTier) where.priceTier = query.priceTier;
    if (query.sellerId) where.sellerId = query.sellerId;
    if (query.customerId) where.customerId = query.customerId;
    if (query.itemCondition) {
      where.items = { some: { condition: query.itemCondition } };
    }

    if (query.from || query.to) {
      where.soldAt = {
        ...(query.from ? { gte: new Date(query.from) } : {}),
        ...(query.to ? { lte: this.endOfDay(query.to) } : {}),
      };
    }

    if (query.search) {
      where.OR = [
        { saleNumber: { contains: query.search, mode: 'insensitive' } },
        { walkInName: { contains: query.search, mode: 'insensitive' } },
        { customer: { fullName: { contains: query.search, mode: 'insensitive' } } },
        { customer: { code: { contains: query.search, mode: 'insensitive' } } },
        { items: { some: { sku: { contains: query.search, mode: 'insensitive' } } } },
        {
          items: {
            some: { description: { contains: query.search, mode: 'insensitive' } },
          },
        },
        {
          items: {
            some: { serialNumber: { contains: query.search, mode: 'insensitive' } },
          },
        },
      ];
    }

    const [data, total] = await this.prisma.$transaction([
      this.prisma.sale.findMany({
        where,
        skip: query.skip,
        take: query.take,
        orderBy: query.buildOrderBy(['soldAt', 'saleNumber', 'total'] as const, 'soldAt'),
        include: {
          customer: { select: { id: true, code: true, fullName: true, type: true } },
          seller: { select: { id: true, fullName: true, role: true } },
          _count: { select: { items: true } },
        },
      }),
      this.prisma.sale.count({ where }),
    ]);

    return new PaginatedResult(
      data.map((v) => ({
        ...v,
        statusLabel: this.statusLabel(v.status),
        tierLabel: this.money.tierLabel(v.priceTier),
        subtotal: this.money.toNumber(v.subtotal),
        discount: this.money.toNumber(v.discount),
        tax: this.money.toNumber(v.tax),
        total: this.money.toNumber(v.total),
        totalCost: this.money.toNumber(v.totalCost),
        profit: this.money.toNumber(v.total.sub(v.tax).sub(v.totalCost)),
        amountPaid: this.money.toNumber(v.amountPaid),
        balance: this.money.toNumber(v.total.sub(v.amountPaid)),
      })),
      total,
      query.page,
      query.limit,
    );
  }

  async findOne(id: string) {
    const venta = await this.prisma.sale.findUnique({
      where: { id },
      include: {
        customer: true,
        seller: { select: { id: true, fullName: true, email: true, role: true } },
        createdBy: { select: { id: true, fullName: true } },
        items: {
          include: {
            inventoryItem: {
              select: { id: true, sku: true, name: true, stockQty: true },
            },
          },
        },
        warranties: true,
      },
    });

    if (!venta || venta.deletedAt) throw new NotFoundException('La venta no existe');

    const utilidad = venta.total.sub(venta.tax).sub(venta.totalCost);

    return {
      ...venta,
      statusLabel: this.statusLabel(venta.status),
      tierLabel: this.money.tierLabel(venta.priceTier),
      subtotal: this.money.toNumber(venta.subtotal),
      discount: this.money.toNumber(venta.discount),
      tax: this.money.toNumber(venta.tax),
      total: this.money.toNumber(venta.total),
      totalCost: this.money.toNumber(venta.totalCost),
      profit: this.money.toNumber(utilidad),
      marginPercent: this.money.toNumber(
        this.money.marginPercent(venta.total.sub(venta.tax), venta.totalCost),
      ),
      amountPaid: this.money.toNumber(venta.amountPaid),
      balance: this.money.toNumber(venta.total.sub(venta.amountPaid)),
      items: venta.items.map((i) => ({
        ...i,
        unitPrice: this.money.toNumber(i.unitPrice),
        unitCost: this.money.toNumber(i.unitCost),
        discount: this.money.toNumber(i.discount),
        lineTotal: this.money.toNumber(i.lineTotal),
        tierLabel: this.money.tierLabel(i.priceTier),
      })),
    };
  }

  // ==================================================================
  //  Modificación
  // ==================================================================

  /**
   * Solo se ajustan datos administrativos: vendedor acreditado, forma de
   * pago, abonos y observaciones. Los artículos y precios de una venta
   * confirmada no se editan — se cancela y se registra de nuevo, para
   * que el inventario y las garantías queden coherentes.
   */
  async update(id: string, dto: UpdateSaleDto, actor: AuthenticatedUser) {
    const venta = await this.prisma.sale.findUnique({ where: { id } });

    if (!venta || venta.deletedAt) throw new NotFoundException('La venta no existe');

    if (venta.status === SaleStatus.CANCELLED) {
      throw new ConflictException('Una venta cancelada no se puede modificar');
    }

    if (dto.sellerId) {
      const vendedor = await this.prisma.user.findUnique({
        where: { id: dto.sellerId },
        select: { id: true, deletedAt: true },
      });

      if (!vendedor || vendedor.deletedAt) {
        throw new NotFoundException('El vendedor indicado no existe');
      }
    }

    let estado = venta.status;

    if (dto.amountPaid !== undefined && venta.status !== SaleStatus.DRAFT) {
      const pagado = new Prisma.Decimal(dto.amountPaid);

      if (pagado.greaterThan(venta.total)) {
        throw new BadRequestException(
          `El monto pagado (${pagado.toFixed(2)}) supera el total de la venta ` +
            `(${venta.total.toFixed(2)})`,
        );
      }

      if (pagado.greaterThanOrEqualTo(venta.total)) estado = SaleStatus.PAID;
      else if (pagado.greaterThan(0)) estado = SaleStatus.PARTIALLY_PAID;
      else estado = SaleStatus.CONFIRMED;
    }

    await this.prisma.sale.update({
      where: { id },
      data: {
        sellerId: dto.sellerId,
        paymentMethod: dto.paymentMethod,
        amountPaid:
          dto.amountPaid !== undefined ? new Prisma.Decimal(dto.amountPaid) : undefined,
        notes: dto.notes,
        status: estado,
      },
    });

    await this.audit.record({
      action: 'sale.updated',
      entity: 'Sale',
      entityId: id,
      summary:
        `Se actualizó la venta ${venta.saleNumber}` +
        (dto.sellerId && dto.sellerId !== venta.sellerId
          ? ' (cambió el vendedor acreditado)'
          : ''),
      before: {
        sellerId: venta.sellerId,
        amountPaid: venta.amountPaid.toFixed(2),
        status: venta.status,
      },
      after: { sellerId: dto.sellerId, amountPaid: dto.amountPaid, status: estado },
      actorId: actor.id,
      actorEmail: actor.email,
      actorRole: actor.role,
    });

    return this.findOne(id);
  }

  /** Cancela la venta y, por defecto, devuelve la mercancía al inventario. */
  async cancel(id: string, dto: CancelSaleDto, actor: AuthenticatedUser) {
    const venta = await this.prisma.sale.findUnique({
      where: { id },
      include: { items: true },
    });

    if (!venta || venta.deletedAt) throw new NotFoundException('La venta no existe');

    if (venta.status === SaleStatus.CANCELLED) {
      throw new ConflictException(`La venta ${venta.saleNumber} ya está cancelada`);
    }

    const devolver = dto.restoreStock !== false && venta.status !== SaleStatus.DRAFT;

    await this.prisma.$transaction(async (tx) => {
      if (devolver) {
        for (const item of venta.items) {
          if (!item.inventoryItemId) continue;

          const articulo = await tx.inventoryItem.findUnique({
            where: { id: item.inventoryItemId },
            select: { stockQty: true },
          });
          if (!articulo) continue;

          const nuevoSaldo = articulo.stockQty + item.quantity;

          await tx.inventoryItem.update({
            where: { id: item.inventoryItemId },
            data: { stockQty: nuevoSaldo },
          });

          await tx.stockMovement.create({
            data: {
              itemId: item.inventoryItemId,
              type: StockMovementType.RETURN_IN,
              quantity: item.quantity,
              balanceAfter: nuevoSaldo,
              unitCost: item.unitCost,
              reference: venta.saleNumber,
              note: `Devolución por cancelación de la venta ${venta.saleNumber}`,
              saleId: id,
              userId: actor.id,
            },
          });
        }
      }

      // Las garantías de una venta cancelada dejan de tener efecto.
      await tx.warranty.updateMany({
        where: { saleId: id },
        data: {
          status: 'VOID',
          voidReason: `Venta ${venta.saleNumber} cancelada: ${dto.reason}`,
        },
      });

      await tx.sale.update({
        where: { id },
        data: {
          status: SaleStatus.CANCELLED,
          cancelledAt: new Date(),
          notes: [venta.notes, `Cancelada: ${dto.reason}`].filter(Boolean).join('\n'),
        },
      });
    });

    await this.audit.record({
      action: 'sale.cancelled',
      entity: 'Sale',
      entityId: id,
      summary:
        `Venta ${venta.saleNumber} cancelada. Motivo: ${dto.reason}.` +
        (devolver
          ? ` Se devolvieron ${venta.items.length} línea(s) al inventario.`
          : ' No se devolvió inventario.'),
      before: { status: venta.status },
      after: { status: SaleStatus.CANCELLED, reason: dto.reason },
      actorId: actor.id,
      actorEmail: actor.email,
      actorRole: actor.role,
    });

    return this.findOne(id);
  }

  // ==================================================================
  //  Internos
  // ==================================================================

  /**
   * Resuelve cada línea: precio según el nivel, costo real, condición y
   * garantía, tomando del catálogo lo que no venga en la petición.
   */
  private async resolveLines(
    tx: Prisma.TransactionClient,
    items: SaleItemInputDto[],
    tierVenta: PriceTier,
    actor: AuthenticatedUser,
  ): Promise<LineaResuelta[]> {
    const lineas: LineaResuelta[] = [];

    for (const [indice, item] of items.entries()) {
      const posicion = `línea ${indice + 1}`;

      if (!item.inventoryItemId && !item.description) {
        throw new BadRequestException(
          `En la ${posicion}: indica un artículo del inventario o escribe la descripción`,
        );
      }

      const tier = item.priceTier ?? tierVenta;

      // --- Artículo libre, sin inventario ---
      if (!item.inventoryItemId) {
        if (item.unitPrice === undefined) {
          throw new BadRequestException(
            `En la ${posicion}: un artículo que no está en el inventario necesita precio`,
          );
        }

        const totales = this.money.lineTotals({
          unitPrice: item.unitPrice,
          unitCost: 0,
          quantity: item.quantity,
          discount: item.discount,
        });

        lineas.push({
          description: item.description!,
          serialNumber: item.serialNumber,
          condition: item.condition ?? ItemCondition.NEW,
          quantity: item.quantity,
          priceTier: PriceTier.CUSTOM,
          unitPrice: totales.unitPrice,
          unitCost: totales.unitCost,
          discount: totales.discount,
          lineTotal: totales.lineTotal,
          lineCost: totales.lineCost,
          hasWarranty: item.hasWarranty ?? false,
          warrantyMonths: item.warrantyMonths ?? 0,
          warrantyNote: item.warrantyNote,
        });

        continue;
      }

      // --- Artículo del catálogo ---
      const articulo = await tx.inventoryItem.findUnique({
        where: { id: item.inventoryItemId },
      });

      if (!articulo || articulo.deletedAt) {
        throw new NotFoundException(`En la ${posicion}: el artículo no existe`);
      }

      if (!articulo.isActive) {
        throw new BadRequestException(
          `En la ${posicion}: "${articulo.name}" está desactivado en el catálogo`,
        );
      }

      const { unitPrice } = this.money.resolveUnitPrice({
        item: articulo,
        tier,
        manualPrice: item.unitPrice,
        actorRole: actor.role,
      });

      const totales = this.money.lineTotals({
        unitPrice,
        unitCost: articulo.costPrice,
        quantity: item.quantity,
        discount: item.discount,
      });

      lineas.push({
        inventoryItemId: articulo.id,
        // Se congelan nombre y SKU: el documento debe seguir siendo
        // legible aunque el catálogo cambie después.
        description: item.description ?? articulo.name,
        sku: articulo.sku,
        serialNumber: item.serialNumber,
        condition: item.condition ?? articulo.condition,
        quantity: item.quantity,
        priceTier: tier,
        unitPrice: totales.unitPrice,
        unitCost: totales.unitCost,
        discount: totales.discount,
        lineTotal: totales.lineTotal,
        lineCost: totales.lineCost,
        hasWarranty: item.hasWarranty ?? articulo.hasWarranty,
        warrantyMonths: item.warrantyMonths ?? articulo.warrantyMonths,
        warrantyNote: item.warrantyNote,
      });
    }

    return lineas;
  }

  /** Descuenta existencia y deja el movimiento en el kardex. */
  private async deductStock(
    tx: Prisma.TransactionClient,
    saleId: string,
    saleNumber: string,
    lineas: LineaResuelta[],
    userId: string,
  ): Promise<void> {
    for (const linea of lineas) {
      if (!linea.inventoryItemId) continue;

      // Lectura dentro de la transacción: dos ventas simultáneas del
      // mismo artículo no pueden partir de la misma existencia.
      const articulo = await tx.inventoryItem.findUnique({
        where: { id: linea.inventoryItemId },
        select: { stockQty: true, name: true, sku: true },
      });

      if (!articulo) continue;

      if (articulo.stockQty < linea.quantity) {
        throw new BadRequestException(
          `No hay existencia suficiente de ${articulo.name} (${articulo.sku}). ` +
            `Disponible: ${articulo.stockQty}, se intenta vender: ${linea.quantity}.`,
        );
      }

      const nuevoSaldo = articulo.stockQty - linea.quantity;

      await tx.inventoryItem.update({
        where: { id: linea.inventoryItemId },
        data: { stockQty: nuevoSaldo },
      });

      await tx.stockMovement.create({
        data: {
          itemId: linea.inventoryItemId,
          type: StockMovementType.SALE_OUT,
          quantity: linea.quantity,
          balanceAfter: nuevoSaldo,
          unitCost: linea.unitCost,
          reference: saleNumber,
          note: `Venta ${saleNumber}`,
          serialNumbers: linea.serialNumber
            ? ([linea.serialNumber] as Prisma.InputJsonValue)
            : undefined,
          saleId,
          userId,
        },
      });
    }
  }

  private statusLabel(status: SaleStatus): string {
    const etiquetas: Record<SaleStatus, string> = {
      DRAFT: 'Borrador',
      CONFIRMED: 'Confirmada',
      PAID: 'Pagada',
      PARTIALLY_PAID: 'Pago parcial',
      CANCELLED: 'Cancelada',
      REFUNDED: 'Reembolsada',
    };
    return etiquetas[status] ?? status;
  }

  private endOfDay(value: string): Date {
    const fecha = new Date(value);
    if (/^\d{4}-\d{2}-\d{2}$/.test(value)) fecha.setHours(23, 59, 59, 999);
    return fecha;
  }
}
