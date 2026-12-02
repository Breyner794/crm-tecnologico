import { Injectable, Logger } from '@nestjs/common';
import { ItemCondition, OrderStatus, Prisma, SaleStatus } from '@prisma/client';

import { PrismaService } from '../../prisma/prisma.service';
import { MoneyService } from '../../common/services/money.service';
import { ETIQUETAS_ESTADO } from '../orders/orders.constants';

export interface RangoFechas {
  from: Date;
  to: Date;
  label: string;
}

/** Ventas con utilidad consideradas "reales": las canceladas no cuentan. */
const VENTAS_VALIDAS: SaleStatus[] = [
  SaleStatus.CONFIRMED,
  SaleStatus.PAID,
  SaleStatus.PARTIALLY_PAID,
];

/**
 * Reportes de operación y dinero.
 *
 * Responde las preguntas del administrador: cuánto se ganó por
 * reparaciones y cuánto por venta de mercancía, separando distribuidor
 * de cliente final y nuevo de segunda mano, y cuánto aportó cada
 * técnico o vendedor.
 */
@Injectable()
export class ReportsService {
  private readonly logger = new Logger(ReportsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly money: MoneyService,
  ) {}

  // ==================================================================
  //  Reporte consolidado del período
  // ==================================================================

  async getPeriodReport(from: Date, to: Date) {
    const [ordenes, ventas, inventario, tecnicos] = await Promise.all([
      this.getOrdersSummary(from, to),
      this.getSalesSummary(from, to),
      this.getInventoryMovementSummary(from, to),
      this.getStaffPerformance(from, to),
    ]);

    const ingresoReparaciones = ordenes.revenue.total;
    const ingresoVentas = ventas.revenue.net;
    const utilidadVentas = ventas.revenue.profit;

    return {
      period: {
        from,
        to,
        days: Math.max(1, Math.ceil((to.getTime() - from.getTime()) / 86400000)),
      },

      // La utilidad de las reparaciones descuenta el costo real de los
      // componentes instalados: la mano de obra es margen directo.
      totals: {
        repairRevenue: ingresoReparaciones,
        repairPartsCost: ordenes.revenue.partsCost,
        repairProfit: this.round(ingresoReparaciones - ordenes.revenue.partsCost),
        salesRevenue: ingresoVentas,
        salesCost: ventas.revenue.cost,
        salesProfit: utilidadVentas,
        grandRevenue: this.round(ingresoReparaciones + ingresoVentas),
        grandProfit: this.round(
          ingresoReparaciones - ordenes.revenue.partsCost + utilidadVentas,
        ),
      },

      orders: ordenes,
      sales: ventas,
      inventory: inventario,
      staff: tecnicos,
    };
  }

  /** Semana en curso o la anterior, de lunes a domingo. */
  async getWeeklyReport(offset = 0) {
    const rango = this.weekRange(offset);
    return { ...rango, ...(await this.getPeriodReport(rango.from, rango.to)) };
  }

  /** Mes en curso o uno anterior. */
  async getMonthlyReport(offset = 0) {
    const rango = this.monthRange(offset);
    return { ...rango, ...(await this.getPeriodReport(rango.from, rango.to)) };
  }

  // ==================================================================
  //  Órdenes de servicio
  // ==================================================================

  async getOrdersSummary(from: Date, to: Date) {
    const enRango: Prisma.ServiceOrderWhereInput = {
      deletedAt: null,
      receivedAt: { gte: from, lte: to },
    };

    const [recibidas, porEstado, porTipo, porPrioridad, entregadas] = await Promise.all([
      this.prisma.serviceOrder.count({ where: enRango }),
      this.prisma.serviceOrder.groupBy({
        by: ['status'],
        where: enRango,
        _count: { _all: true },
        orderBy: { status: 'asc' },
      }),
      this.prisma.serviceOrder.groupBy({
        by: ['serviceKind'],
        where: enRango,
        _count: { _all: true },
        orderBy: { serviceKind: 'asc' },
      }),
      this.prisma.serviceOrder.groupBy({
        by: ['priority'],
        where: enRango,
        _count: { _all: true },
        orderBy: { priority: 'asc' },
      }),
      // El ingreso se cuenta por fecha de entrega, no de recepción:
      // es cuando el dinero entra realmente.
      this.prisma.serviceOrder.aggregate({
        where: {
          deletedAt: null,
          status: OrderStatus.DELIVERED,
          deliveredAt: { gte: from, lte: to },
        },
        _count: { _all: true },
        _sum: { totalCost: true, laborCost: true, partsCost: true, discount: true },
      }),
    ]);

    // Costo real de los componentes instalados en las órdenes entregadas
    // del período: es lo que convierte el ingreso en utilidad.
    const costoComponentes = await this.prisma.$queryRaw<Array<{ total: string }>>`
      SELECT COALESCE(SUM(p."unitCost" * p.quantity), 0)::text AS total
      FROM order_parts p
      JOIN service_orders o ON o.id = p."orderId"
      WHERE o."deletedAt" IS NULL
        AND o.status = 'DELIVERED'
        AND o."deliveredAt" BETWEEN ${from} AND ${to}
    `;

    const tiempos = await this.getTurnaroundTimes(from, to);

    return {
      received: recibidas,
      delivered: entregadas._count._all,
      byStatus: porEstado.map((e) => ({
        status: e.status,
        label: ETIQUETAS_ESTADO[e.status],
        count: e._count._all,
      })),
      byServiceKind: porTipo.map((t) => ({
        serviceKind: t.serviceKind,
        count: t._count._all,
      })),
      byPriority: porPrioridad.map((p) => ({
        priority: p.priority,
        count: p._count._all,
      })),
      revenue: {
        total: this.money.toNumber(entregadas._sum.totalCost),
        labor: this.money.toNumber(entregadas._sum.laborCost),
        parts: this.money.toNumber(entregadas._sum.partsCost),
        discounts: this.money.toNumber(entregadas._sum.discount),
        partsCost: Number(costoComponentes[0]?.total ?? 0),
      },
      turnaround: tiempos,
    };
  }

  /** Tiempo medio desde la recepción hasta la entrega. */
  private async getTurnaroundTimes(from: Date, to: Date) {
    const resultado = await this.prisma.$queryRaw<
      Array<{
        avgHours: string | null;
        medianHours: string | null;
        maxHours: string | null;
      }>
    >`
      SELECT
        AVG(EXTRACT(EPOCH FROM ("deliveredAt" - "receivedAt")) / 3600)::text  AS "avgHours",
        PERCENTILE_CONT(0.5) WITHIN GROUP (
          ORDER BY EXTRACT(EPOCH FROM ("deliveredAt" - "receivedAt")) / 3600
        )::text                                                              AS "medianHours",
        MAX(EXTRACT(EPOCH FROM ("deliveredAt" - "receivedAt")) / 3600)::text AS "maxHours"
      FROM service_orders
      WHERE "deletedAt" IS NULL
        AND status = 'DELIVERED'
        AND "deliveredAt" IS NOT NULL
        AND "deliveredAt" BETWEEN ${from} AND ${to}
    `;

    const fila = resultado[0];
    const redondear = (valor: string | null | undefined) =>
      valor ? Math.round(Number(valor) * 10) / 10 : null;

    return {
      averageHours: redondear(fila?.avgHours),
      medianHours: redondear(fila?.medianHours),
      maxHours: redondear(fila?.maxHours),
    };
  }

  // ==================================================================
  //  Ventas
  // ==================================================================

  async getSalesSummary(from: Date, to: Date) {
    const enRango: Prisma.SaleWhereInput = {
      deletedAt: null,
      status: { in: VENTAS_VALIDAS },
      soldAt: { gte: from, lte: to },
    };

    const [totales, porNivel, porFormaPago] = await Promise.all([
      this.prisma.sale.aggregate({
        where: enRango,
        _count: { _all: true },
        _sum: { subtotal: true, discount: true, tax: true, total: true, totalCost: true },
      }),
      this.prisma.sale.groupBy({
        by: ['priceTier'],
        where: enRango,
        _count: { _all: true },
        _sum: { total: true, totalCost: true },
        orderBy: { priceTier: 'asc' },
      }),
      this.prisma.sale.groupBy({
        by: ['paymentMethod'],
        where: enRango,
        _count: { _all: true },
        _sum: { total: true },
        orderBy: { paymentMethod: 'asc' },
      }),
    ]);

    // Desglose nuevo / segunda mano: se agrupa por línea, porque una
    // misma venta puede mezclar ambas condiciones.
    const porCondicion = await this.prisma.$queryRaw<
      Array<{
        condition: string;
        lines: bigint;
        units: bigint;
        revenue: string;
        cost: string;
      }>
    >`
      SELECT i.condition::text                                  AS condition,
             COUNT(*)                                           AS lines,
             COALESCE(SUM(i.quantity), 0)                       AS units,
             COALESCE(SUM(i."lineTotal"), 0)::text              AS revenue,
             COALESCE(SUM(i."unitCost" * i.quantity), 0)::text   AS cost
      FROM sale_items i
      JOIN sales s ON s.id = i."saleId"
      WHERE s."deletedAt" IS NULL
        AND s.status IN ('CONFIRMED', 'PAID', 'PARTIALLY_PAID')
        AND s."soldAt" BETWEEN ${from} AND ${to}
      GROUP BY i.condition
    `;

    // Artículos más vendidos del período.
    const masVendidos = await this.prisma.$queryRaw<
      Array<{
        sku: string | null;
        description: string;
        condition: string;
        units: bigint;
        revenue: string;
      }>
    >`
      SELECT i.sku,
             i.description,
             i.condition::text                      AS condition,
             COALESCE(SUM(i.quantity), 0)           AS units,
             COALESCE(SUM(i."lineTotal"), 0)::text  AS revenue
      FROM sale_items i
      JOIN sales s ON s.id = i."saleId"
      WHERE s."deletedAt" IS NULL
        AND s.status IN ('CONFIRMED', 'PAID', 'PARTIALLY_PAID')
        AND s."soldAt" BETWEEN ${from} AND ${to}
      GROUP BY i.sku, i.description, i.condition
      ORDER BY units DESC
      LIMIT 20
    `;

    const bruto = this.money.toNumber(totales._sum.total);
    const impuesto = this.money.toNumber(totales._sum.tax);
    const costo = this.money.toNumber(totales._sum.totalCost);
    const neto = this.round(bruto - impuesto);

    return {
      count: totales._count._all,
      revenue: {
        gross: bruto,
        tax: impuesto,
        net: neto,
        cost: costo,
        profit: this.round(neto - costo),
        discounts: this.money.toNumber(totales._sum.discount),
        marginPercent: neto > 0 ? this.round(((neto - costo) / neto) * 100) : 0,
      },
      byPriceTier: porNivel.map((n) => ({
        priceTier: n.priceTier,
        label: this.money.tierLabel(n.priceTier),
        count: n._count._all,
        revenue: this.money.toNumber(n._sum.total),
        cost: this.money.toNumber(n._sum.totalCost),
        profit: this.round(
          this.money.toNumber(n._sum.total) - this.money.toNumber(n._sum.totalCost),
        ),
      })),
      byCondition: porCondicion.map((c) => ({
        condition: c.condition,
        label: this.conditionLabel(c.condition),
        lines: Number(c.lines),
        units: Number(c.units),
        revenue: Number(c.revenue),
        cost: Number(c.cost),
        profit: this.round(Number(c.revenue) - Number(c.cost)),
      })),
      byPaymentMethod: porFormaPago.map((p) => ({
        paymentMethod: p.paymentMethod ?? 'SIN_ESPECIFICAR',
        count: p._count._all,
        revenue: this.money.toNumber(p._sum.total),
      })),
      topItems: masVendidos.map((i) => ({
        sku: i.sku,
        description: i.description,
        condition: i.condition,
        units: Number(i.units),
        revenue: Number(i.revenue),
      })),
    };
  }

  // ==================================================================
  //  Métricas por técnico y vendedor
  // ==================================================================

  /**
   * Rendimiento del personal: reparaciones cerradas e importe facturado
   * por un lado, y mercancía vendida —separando nuevo de segunda mano—
   * por el otro. Son dos cosas distintas y se miden aparte, porque el
   * responsable de una orden no siempre es quien vende.
   */
  async getStaffPerformance(from: Date, to: Date) {
    const personal = await this.prisma.user.findMany({
      where: { deletedAt: null },
      select: { id: true, fullName: true, email: true, role: true, isActive: true },
      orderBy: { fullName: 'asc' },
    });

    // --- Reparaciones: se acreditan al técnico responsable ---
    const reparaciones = await this.prisma.serviceOrder.groupBy({
      by: ['assignedToId'],
      where: {
        deletedAt: null,
        status: OrderStatus.DELIVERED,
        deliveredAt: { gte: from, lte: to },
        assignedToId: { not: null },
      },
      _count: { _all: true },
      _sum: { totalCost: true, laborCost: true, partsCost: true },
      orderBy: { assignedToId: 'asc' },
    });

    // --- Ventas: se acreditan al vendedor elegido en la venta ---
    const ventasPorVendedor = await this.prisma.$queryRaw<
      Array<{
        sellerId: string;
        newUnits: bigint;
        newRevenue: string;
        usedUnits: bigint;
        usedRevenue: string;
        totalRevenue: string;
        totalCost: string;
        saleCount: bigint;
      }>
    >`
      SELECT s."sellerId",
             COALESCE(SUM(CASE WHEN i.condition = 'NEW'  THEN i.quantity    ELSE 0 END), 0)        AS "newUnits",
             COALESCE(SUM(CASE WHEN i.condition = 'NEW'  THEN i."lineTotal" ELSE 0 END), 0)::text  AS "newRevenue",
             COALESCE(SUM(CASE WHEN i.condition <> 'NEW' THEN i.quantity    ELSE 0 END), 0)        AS "usedUnits",
             COALESCE(SUM(CASE WHEN i.condition <> 'NEW' THEN i."lineTotal" ELSE 0 END), 0)::text  AS "usedRevenue",
             COALESCE(SUM(i."lineTotal"), 0)::text                                                 AS "totalRevenue",
             COALESCE(SUM(i."unitCost" * i.quantity), 0)::text                                     AS "totalCost",
             COUNT(DISTINCT s.id)                                                                  AS "saleCount"
      FROM sale_items i
      JOIN sales s ON s.id = i."saleId"
      WHERE s."deletedAt" IS NULL
        AND s.status IN ('CONFIRMED', 'PAID', 'PARTIALLY_PAID')
        AND s."sellerId" IS NOT NULL
        AND s."soldAt" BETWEEN ${from} AND ${to}
      GROUP BY s."sellerId"
    `;

    // --- Carga de trabajo abierta en este momento ---
    const cargaActual = await this.prisma.serviceOrder.groupBy({
      by: ['assignedToId'],
      where: {
        deletedAt: null,
        status: { notIn: [OrderStatus.DELIVERED, OrderStatus.CANCELLED] },
        assignedToId: { not: null },
      },
      orderBy: { assignedToId: 'asc' },
      _count: { _all: true },
    });

    const filas = personal.map((persona) => {
      const rep = reparaciones.find((r) => r.assignedToId === persona.id);
      const ven = ventasPorVendedor.find((v) => v.sellerId === persona.id);
      const carga = cargaActual.find((c) => c.assignedToId === persona.id);

      const ingresoRep = this.money.toNumber(rep?._sum.totalCost);
      const costoRep = this.money.toNumber(rep?._sum.partsCost);
      const ingresoVentas = Number(ven?.totalRevenue ?? 0);
      const costoVentas = Number(ven?.totalCost ?? 0);

      return {
        user: {
          id: persona.id,
          fullName: persona.fullName,
          email: persona.email,
          role: persona.role,
          isActive: persona.isActive,
        },
        repairs: {
          completed: rep?._count._all ?? 0,
          revenue: ingresoRep,
          labor: this.money.toNumber(rep?._sum.laborCost),
          partsBilled: costoRep,
        },
        sales: {
          count: Number(ven?.saleCount ?? 0),
          newUnits: Number(ven?.newUnits ?? 0),
          newRevenue: Number(ven?.newRevenue ?? 0),
          usedUnits: Number(ven?.usedUnits ?? 0),
          usedRevenue: Number(ven?.usedRevenue ?? 0),
          revenue: ingresoVentas,
          cost: costoVentas,
          profit: this.round(ingresoVentas - costoVentas),
        },
        openOrders: carga?._count._all ?? 0,
        totalRevenue: this.round(ingresoRep + ingresoVentas),
      };
    });

    // Solo quien tuvo actividad o tiene trabajo abierto, para que la
    // tabla no se llene de ceros.
    return filas
      .filter((f) => f.repairs.completed > 0 || f.sales.count > 0 || f.openOrders > 0)
      .sort((a, b) => b.totalRevenue - a.totalRevenue);
  }

  // ==================================================================
  //  Inventario
  // ==================================================================

  async getInventoryMovementSummary(from: Date, to: Date) {
    const porTipo = await this.prisma.stockMovement.groupBy({
      by: ['type'],
      where: { createdAt: { gte: from, lte: to } },
      _count: { _all: true },
      _sum: { quantity: true },
      orderBy: { type: 'asc' },
    });

    const masMovidos = await this.prisma.$queryRaw<
      Array<{
        sku: string;
        name: string;
        condition: string;
        unitsOut: bigint;
      }>
    >`
      SELECT it.sku,
             it.name,
             it.condition::text            AS condition,
             COALESCE(SUM(m.quantity), 0)  AS "unitsOut"
      FROM stock_movements m
      JOIN inventory_items it ON it.id = m."itemId"
      WHERE m."createdAt" BETWEEN ${from} AND ${to}
        AND m.type IN ('SALE_OUT', 'ORDER_OUT')
      GROUP BY it.sku, it.name, it.condition
      ORDER BY "unitsOut" DESC
      LIMIT 20
    `;

    return {
      byType: porTipo.map((t) => ({
        type: t.type,
        movements: t._count._all,
        units: t._sum.quantity ?? 0,
      })),
      topMoved: masMovidos.map((i) => ({
        sku: i.sku,
        name: i.name,
        condition: i.condition,
        unitsOut: Number(i.unitsOut),
      })),
    };
  }

  // ==================================================================
  //  Series temporales para gráficas
  // ==================================================================

  /** Ingresos por día del período, para la gráfica del panel. */
  async getRevenueTimeSeries(from: Date, to: Date) {
    const filas = await this.prisma.$queryRaw<
      Array<{
        day: Date;
        repairRevenue: string;
        salesRevenue: string;
      }>
    >`
      WITH dias AS (
        SELECT generate_series(
          date_trunc('day', ${from}::timestamp),
          date_trunc('day', ${to}::timestamp),
          '1 day'
        ) AS day
      ),
      reparaciones AS (
        SELECT date_trunc('day', "deliveredAt") AS day,
               COALESCE(SUM("totalCost"), 0)    AS revenue
        FROM service_orders
        WHERE "deletedAt" IS NULL
          AND status = 'DELIVERED'
          AND "deliveredAt" BETWEEN ${from} AND ${to}
        GROUP BY 1
      ),
      ventas AS (
        SELECT date_trunc('day', "soldAt") AS day,
               COALESCE(SUM(total), 0)     AS revenue
        FROM sales
        WHERE "deletedAt" IS NULL
          AND status IN ('CONFIRMED', 'PAID', 'PARTIALLY_PAID')
          AND "soldAt" BETWEEN ${from} AND ${to}
        GROUP BY 1
      )
      SELECT d.day,
             COALESCE(r.revenue, 0)::text AS "repairRevenue",
             COALESCE(v.revenue, 0)::text AS "salesRevenue"
      FROM dias d
      LEFT JOIN reparaciones r ON r.day = d.day
      LEFT JOIN ventas v       ON v.day = d.day
      ORDER BY d.day
    `;

    return filas.map((f) => ({
      date: f.day,
      repairRevenue: Number(f.repairRevenue),
      salesRevenue: Number(f.salesRevenue),
      total: this.round(Number(f.repairRevenue) + Number(f.salesRevenue)),
    }));
  }

  // ==================================================================
  //  Rangos de fechas
  // ==================================================================

  /** Semana de lunes a domingo. offset 0 = la actual, 1 = la pasada. */
  weekRange(offset = 0): RangoFechas {
    const hoy = new Date();
    const diaSemana = hoy.getDay();
    // getDay() da 0 para domingo; el lunes es el inicio de la semana.
    const desplazamientoLunes = diaSemana === 0 ? -6 : 1 - diaSemana;

    const inicio = new Date(hoy);
    inicio.setDate(hoy.getDate() + desplazamientoLunes - offset * 7);
    inicio.setHours(0, 0, 0, 0);

    const fin = new Date(inicio);
    fin.setDate(inicio.getDate() + 6);
    fin.setHours(23, 59, 59, 999);

    return {
      from: inicio,
      to: fin,
      label: `Semana del ${inicio.toLocaleDateString('es')} al ${fin.toLocaleDateString('es')}`,
    };
  }

  monthRange(offset = 0): RangoFechas {
    const hoy = new Date();
    const inicio = new Date(hoy.getFullYear(), hoy.getMonth() - offset, 1, 0, 0, 0, 0);
    // Día 0 del mes siguiente es el último día de este mes.
    const fin = new Date(inicio.getFullYear(), inicio.getMonth() + 1, 0, 23, 59, 59, 999);

    return {
      from: inicio,
      to: fin,
      label: inicio.toLocaleDateString('es', { month: 'long', year: 'numeric' }),
    };
  }

  // ==================================================================
  //  Internos
  // ==================================================================

  private round(valor: number): number {
    return Math.round(valor * 100) / 100;
  }

  private conditionLabel(condition: string): string {
    const etiquetas: Record<string, string> = {
      [ItemCondition.NEW]: 'Nuevo',
      [ItemCondition.USED]: 'Usado',
      [ItemCondition.REFURBISHED]: 'Reacondicionado',
      [ItemCondition.DAMAGED]: 'Averiado',
      [ItemCondition.FOR_PARTS]: 'Para repuestos',
    };
    return etiquetas[condition] ?? condition;
  }
}
