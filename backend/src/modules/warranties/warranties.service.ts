import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { ItemCondition, Prisma, WarrantyStatus } from '@prisma/client';

import { PrismaService } from '../../prisma/prisma.service';
import { CounterService } from '../../common/services/counter.service';
import { PaginatedResult } from '../../common/dto/pagination.dto';
import { AuditService } from '../audit/audit.service';
import {
  ClaimWarrantyDto,
  QueryWarrantiesDto,
  VoidWarrantyDto,
} from './dto/warranty.dto';

/**
 * Control de garantías.
 *
 * Responde la pregunta concreta del negocio: de todo lo que se le vendió
 * o instaló a este cliente, qué tiene garantía vigente y qué no. Los
 * registros se emiten automáticamente al completar una orden o al
 * confirmar una venta, para que nadie tenga que acordarse de hacerlo.
 */
@Injectable()
export class WarrantiesService {
  private readonly logger = new Logger(WarrantiesService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly counters: CounterService,
    private readonly audit: AuditService,
  ) {}

  // ==================================================================
  //  Emisión automática
  // ==================================================================

  /**
   * Emite las garantías de una orden completada: una por cada componente
   * instalado que la lleve, más una por la mano de obra si se pactaron
   * días de garantía del servicio.
   */
  async issueForOrder(
    orderId: string,
    garantia?: { startsAt: Date; warrantyCaseId: string },
  ): Promise<number> {
    const orden = await this.prisma.serviceOrder.findUnique({
      where: { id: orderId },
      include: {
        parts: true,
        warranties: { select: { orderPartId: true, orderId: true, saleItemId: true } },
      },
    });

    if (!orden) return 0;

    // Idempotente: completar dos veces la misma orden no debe duplicar
    // los certificados de garantía.
    const yaEmitidasPorParte = new Set(
      orden.warranties.map((w) => w.orderPartId).filter(Boolean),
    );
    const yaEmitidaManoDeObra = orden.warranties.some(
      (w) => w.orderId === orderId && !w.orderPartId && !w.saleItemId,
    );

    const aCrear: Prisma.WarrantyCreateManyInput[] = [];
    const inicioOrden = orden.completedAt ?? new Date();

    for (const parte of orden.parts) {
      if (yaEmitidasPorParte.has(parte.id)) continue;

      // La pieza de reemplazo empieza su garantía cuando se completa la
      // garantía de la orden, no en la fecha de la entrega original.
      const inicio =
        garantia && parte.warrantyCaseId === garantia.warrantyCaseId
          ? garantia.startsAt
          : inicioOrden;

      const cubierto = parte.hasWarranty && parte.warrantyMonths > 0;

      aCrear.push({
        code: await this.counters.next('GAR'),
        customerId: orden.customerId,
        orderId: orden.id,
        orderPartId: parte.id,
        itemName: parte.description,
        serialNumber: parte.serialNumber,
        condition: parte.condition,
        status: cubierto ? WarrantyStatus.ACTIVE : WarrantyStatus.NOT_COVERED,
        months: parte.warrantyMonths,
        startsAt: inicio,
        endsAt: cubierto ? this.addMonths(inicio, parte.warrantyMonths) : null,
        voidReason: cubierto
          ? null
          : (parte.warrantyNote ?? 'Componente entregado sin garantía'),
      });
    }

    // Garantía de la mano de obra, independiente de las piezas.
    if (!yaEmitidaManoDeObra && orden.serviceWarrantyDays > 0) {
      const fin = new Date(inicioOrden);
      fin.setDate(fin.getDate() + orden.serviceWarrantyDays);

      aCrear.push({
        code: await this.counters.next('GAR'),
        customerId: orden.customerId,
        orderId: orden.id,
        itemName: `Mano de obra — orden ${orden.orderNumber}`,
        status: WarrantyStatus.ACTIVE,
        months: Math.round(orden.serviceWarrantyDays / 30),
        startsAt: inicioOrden,
        endsAt: fin,
      });
    }

    // Las piezas sustituidas en la garantía dejan su certificado como
    // reclamado: el cliente hizo valer esa garantía con el cambio.
    if (garantia) {
      const reemplazos = orden.parts.filter(
        (p) => p.warrantyCaseId === garantia.warrantyCaseId && p.replacesPartId,
      );

      for (const reemplazo of reemplazos) {
        await this.prisma.warranty.updateMany({
          where: {
            orderPartId: reemplazo.replacesPartId!,
            status: WarrantyStatus.ACTIVE,
          },
          data: {
            status: WarrantyStatus.CLAIMED,
            claimedAt: garantia.startsAt,
            claimNote: `Reemplazado por ${reemplazo.description} en la garantía de la orden ${orden.orderNumber}`,
          },
        });
      }
    }

    if (aCrear.length === 0) return 0;

    await this.prisma.warranty.createMany({ data: aCrear });

    await this.audit.record({
      action: 'warranty.issued',
      entity: 'ServiceOrder',
      entityId: orderId,
      summary:
        `Se emitieron ${aCrear.length} registro(s) de garantía para la orden ` +
        `${orden.orderNumber}`,
      after: { count: aCrear.length },
    });

    return aCrear.length;
  }

  /** Emite las garantías de los artículos de una venta confirmada. */
  async issueForSale(saleId: string): Promise<number> {
    const venta = await this.prisma.sale.findUnique({
      where: { id: saleId },
      include: {
        items: true,
        warranties: { select: { saleItemId: true } },
      },
    });

    if (!venta) return 0;

    const yaEmitidas = new Set(venta.warranties.map((w) => w.saleItemId).filter(Boolean));
    const aCrear: Prisma.WarrantyCreateManyInput[] = [];
    const inicio = venta.soldAt ?? new Date();

    for (const item of venta.items) {
      if (yaEmitidas.has(item.id)) continue;

      const cubierto = item.hasWarranty && item.warrantyMonths > 0;

      aCrear.push({
        code: await this.counters.next('GAR'),
        customerId: venta.customerId,
        saleId: venta.id,
        saleItemId: item.id,
        itemName: item.description,
        serialNumber: item.serialNumber,
        condition: item.condition,
        status: cubierto ? WarrantyStatus.ACTIVE : WarrantyStatus.NOT_COVERED,
        months: item.warrantyMonths,
        startsAt: inicio,
        endsAt: cubierto ? this.addMonths(inicio, item.warrantyMonths) : null,
        voidReason: cubierto
          ? null
          : (item.warrantyNote ??
            (item.condition === ItemCondition.USED
              ? 'Artículo de segunda mano vendido sin garantía'
              : 'Artículo vendido sin garantía')),
      });
    }

    if (aCrear.length === 0) return 0;

    await this.prisma.warranty.createMany({ data: aCrear });

    await this.audit.record({
      action: 'warranty.issued',
      entity: 'Sale',
      entityId: saleId,
      summary:
        `Se emitieron ${aCrear.length} registro(s) de garantía para la venta ` +
        `${venta.saleNumber}`,
      after: { count: aCrear.length },
    });

    return aCrear.length;
  }

  // ==================================================================
  //  Consulta
  // ==================================================================

  async findAll(query: QueryWarrantiesDto): Promise<PaginatedResult<unknown>> {
    const where: Prisma.WarrantyWhereInput = {};

    if (query.status) where.status = query.status;
    if (query.customerId) where.customerId = query.customerId;

    if (query.onlyActive) {
      where.status = WarrantyStatus.ACTIVE;
      where.endsAt = { gte: new Date() };
    }

    if (query.expiringInDays !== undefined) {
      const limite = new Date();
      limite.setDate(limite.getDate() + query.expiringInDays);
      where.status = WarrantyStatus.ACTIVE;
      where.endsAt = { gte: new Date(), lte: limite };
    }

    if (query.search) {
      where.OR = [
        { code: { contains: query.search, mode: 'insensitive' } },
        { itemName: { contains: query.search, mode: 'insensitive' } },
        { serialNumber: { contains: query.search, mode: 'insensitive' } },
        { customer: { fullName: { contains: query.search, mode: 'insensitive' } } },
        { customer: { code: { contains: query.search, mode: 'insensitive' } } },
      ];
    }

    const [data, total] = await this.prisma.$transaction([
      this.prisma.warranty.findMany({
        where,
        skip: query.skip,
        take: query.take,
        orderBy: query.buildOrderBy(['startsAt', 'endsAt', 'code'] as const, 'startsAt'),
        include: {
          customer: { select: { id: true, code: true, fullName: true, phone: true } },
          order: { select: { id: true, orderNumber: true } },
          sale: { select: { id: true, saleNumber: true } },
        },
      }),
      this.prisma.warranty.count({ where }),
    ]);

    return new PaginatedResult(
      data.map((w) => this.present(w)),
      total,
      query.page,
      query.limit,
    );
  }

  async findOne(id: string) {
    const garantia = await this.prisma.warranty.findUnique({
      where: { id },
      include: {
        customer: true,
        order: {
          select: { id: true, orderNumber: true, solution: true, deliveredAt: true },
        },
        sale: { select: { id: true, saleNumber: true, soldAt: true } },
        orderPart: true,
        saleItem: true,
      },
    });

    if (!garantia) throw new NotFoundException('El registro de garantía no existe');
    return this.present(garantia);
  }

  /**
   * Comprobación en mostrador: ¿esta pieza tiene garantía vigente?
   * Se busca por código de garantía, serie o número de orden/venta.
   */
  async check(term: string) {
    const texto = term.trim();

    if (texto.length < 3) {
      throw new BadRequestException('Escribe al menos 3 caracteres para buscar');
    }

    const resultados = await this.prisma.warranty.findMany({
      where: {
        OR: [
          { code: { equals: texto, mode: 'insensitive' } },
          { serialNumber: { equals: texto, mode: 'insensitive' } },
          { order: { orderNumber: { equals: texto, mode: 'insensitive' } } },
          { sale: { saleNumber: { equals: texto, mode: 'insensitive' } } },
        ],
      },
      include: {
        customer: { select: { id: true, code: true, fullName: true, phone: true } },
        order: { select: { id: true, orderNumber: true } },
        sale: { select: { id: true, saleNumber: true } },
      },
      orderBy: { startsAt: 'desc' },
      take: 20,
    });

    if (resultados.length === 0) {
      throw new NotFoundException(
        `No hay registros de garantía que coincidan con "${term}". Verifica el ` +
          `código, la serie o el número de orden.`,
      );
    }

    return resultados.map((w) => this.present(w));
  }

  // ==================================================================
  //  Operaciones
  // ==================================================================

  /** Registra que el cliente hizo valer la garantía. */
  async claim(id: string, dto: ClaimWarrantyDto, actor: { id: string; email: string }) {
    const garantia = await this.prisma.warranty.findUnique({
      where: { id },
      include: { customer: { select: { fullName: true } } },
    });

    if (!garantia) throw new NotFoundException('El registro de garantía no existe');

    if (garantia.status === WarrantyStatus.NOT_COVERED) {
      throw new BadRequestException(
        `${garantia.itemName} se entregó sin garantía` +
          (garantia.voidReason ? `: ${garantia.voidReason}` : ''),
      );
    }

    if (garantia.status === WarrantyStatus.VOID) {
      throw new BadRequestException(
        `Esta garantía está anulada` +
          (garantia.voidReason ? `: ${garantia.voidReason}` : ''),
      );
    }

    if (garantia.endsAt && garantia.endsAt < new Date()) {
      throw new BadRequestException(
        `La garantía de ${garantia.itemName} venció el ` +
          `${garantia.endsAt.toLocaleDateString('es')}`,
      );
    }

    const actualizada = await this.prisma.warranty.update({
      where: { id },
      data: {
        status: WarrantyStatus.CLAIMED,
        claimedAt: new Date(),
        claimNote: dto.note,
      },
    });

    await this.audit.record({
      action: 'warranty.claimed',
      entity: 'Warranty',
      entityId: id,
      summary:
        `${garantia.customer?.fullName ?? 'El cliente'} hizo valer la garantía ` +
        `${garantia.code} de ${garantia.itemName}. ${dto.note}`,
      before: { status: garantia.status },
      after: { status: WarrantyStatus.CLAIMED },
      actorId: actor.id,
      actorEmail: actor.email,
    });

    return this.present(actualizada);
  }

  /** Anula la garantía: mal uso, sello roto, daño por líquido. */
  async void(id: string, dto: VoidWarrantyDto, actor: { id: string; email: string }) {
    const garantia = await this.prisma.warranty.findUnique({ where: { id } });

    if (!garantia) throw new NotFoundException('El registro de garantía no existe');

    if (garantia.status === WarrantyStatus.VOID) {
      throw new BadRequestException('Esta garantía ya está anulada');
    }

    const actualizada = await this.prisma.warranty.update({
      where: { id },
      data: { status: WarrantyStatus.VOID, voidReason: dto.reason },
    });

    await this.audit.record({
      action: 'warranty.voided',
      entity: 'Warranty',
      entityId: id,
      summary:
        `Se anuló la garantía ${garantia.code} de ${garantia.itemName}. ` +
        `Motivo: ${dto.reason}`,
      before: { status: garantia.status },
      after: { status: WarrantyStatus.VOID, reason: dto.reason },
      actorId: actor.id,
      actorEmail: actor.email,
    });

    return this.present(actualizada);
  }

  /**
   * Marca como vencidas las garantías cuya fecha ya pasó. La ejecuta una
   * tarea programada; también sirve ejecutarla a mano.
   */
  async expireOverdue(): Promise<number> {
    const { count } = await this.prisma.warranty.updateMany({
      where: {
        status: WarrantyStatus.ACTIVE,
        endsAt: { not: null, lt: new Date() },
      },
      data: { status: WarrantyStatus.EXPIRED },
    });

    if (count > 0) {
      this.logger.log(`Se marcaron ${count} garantía(s) como vencidas`);
    }

    return count;
  }

  /** Resumen para el panel del administrador. */
  async getSummary() {
    const en30Dias = new Date();
    en30Dias.setDate(en30Dias.getDate() + 30);

    const [porEstado, porVencer] = await Promise.all([
      this.prisma.warranty.groupBy({
        by: ['status'],
        _count: { _all: true },
        orderBy: { status: 'asc' },
      }),
      this.prisma.warranty.findMany({
        where: {
          status: WarrantyStatus.ACTIVE,
          endsAt: { gte: new Date(), lte: en30Dias },
        },
        select: {
          id: true,
          code: true,
          itemName: true,
          endsAt: true,
          customer: { select: { fullName: true, phone: true } },
        },
        orderBy: { endsAt: 'asc' },
        take: 50,
      }),
    ]);

    return {
      byStatus: porEstado.map((s) => ({
        status: s.status,
        label: this.statusLabel(s.status),
        count: s._count._all,
      })),
      expiringSoon: porVencer,
    };
  }

  // ==================================================================
  //  Internos
  // ==================================================================

  private present<
    T extends {
      status: WarrantyStatus;
      endsAt: Date | null;
      months: number;
    },
  >(garantia: T) {
    const vigente =
      garantia.status === WarrantyStatus.ACTIVE &&
      (!garantia.endsAt || garantia.endsAt >= new Date());

    const diasRestantes = garantia.endsAt
      ? Math.ceil((garantia.endsAt.getTime() - Date.now()) / 86400000)
      : null;

    return {
      ...garantia,
      statusLabel: this.statusLabel(garantia.status),
      isValid: vigente,
      daysRemaining: diasRestantes !== null && diasRestantes > 0 ? diasRestantes : 0,
    };
  }

  private statusLabel(status: WarrantyStatus): string {
    const etiquetas: Record<WarrantyStatus, string> = {
      ACTIVE: 'Vigente',
      EXPIRED: 'Vencida',
      VOID: 'Anulada',
      NOT_COVERED: 'Sin garantía',
      CLAIMED: 'Reclamada',
    };
    return etiquetas[status] ?? status;
  }

  /**
   * Suma meses respetando el fin de mes: 31 de enero + 1 mes es el 28 o
   * 29 de febrero, no el 2 o 3 de marzo.
   */
  private addMonths(fecha: Date, meses: number): Date {
    const resultado = new Date(fecha);
    const diaOriginal = resultado.getDate();

    resultado.setMonth(resultado.getMonth() + meses);

    if (resultado.getDate() !== diaOriginal) {
      resultado.setDate(0);
    }

    return resultado;
  }
}
