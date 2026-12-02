import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { CustomerType, PriceTier, Prisma } from '@prisma/client';

import { PrismaService } from '../../prisma/prisma.service';
import { CounterService } from '../../common/services/counter.service';
import { PaginatedResult } from '../../common/dto/pagination.dto';
import { AuditService } from '../audit/audit.service';
import { SearchService } from '../search/search.service';
import {
  CreateCustomerDto,
  QueryCustomersDto,
  UpdateCustomerDto,
} from './dto/customer.dto';

/**
 * Clientes. Solo el administrador los crea y modifica; el técnico los ve
 * únicamente a través de la orden en la que trabaja.
 */
@Injectable()
export class CustomersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly counters: CounterService,
    private readonly audit: AuditService,
    private readonly search: SearchService,
  ) {}

  // ------------------------------------------------------------------
  //  Creación
  // ------------------------------------------------------------------

  async create(dto: CreateCustomerDto, actor: { id: string; email: string }) {
    // Documento repetido: casi siempre es el mismo cliente registrado
    // dos veces, lo que luego parte su historial en dos.
    if (dto.documentId) {
      const duplicado = await this.prisma.customer.findFirst({
        where: { documentId: dto.documentId, deletedAt: null },
        select: { id: true, code: true, fullName: true },
      });

      if (duplicado) {
        throw new ConflictException(
          `El documento ${dto.documentId} ya está registrado a nombre de ` +
            `${duplicado.fullName} (${duplicado.code}). Usa ese registro para no ` +
            `dividir su historial.`,
        );
      }
    }

    const cliente = await this.prisma.$transaction(async (tx) => {
      const code = await this.counters.next('CLI', tx);

      return tx.customer.create({
        data: {
          code,
          fullName: dto.fullName,
          type: dto.type,
          phone: dto.phone,
          companyName: dto.companyName,
          documentId: dto.documentId,
          email: dto.email,
          altPhone: dto.altPhone,
          address: dto.address,
          city: dto.city,
          state: dto.state,
          country: dto.country,
          notes: dto.notes,
          defaultPriceTier: dto.defaultPriceTier ?? this.defaultTierFor(dto.type),
          metadata: dto.metadata as Prisma.InputJsonValue | undefined,
          createdById: actor.id,
        },
      });
    });

    void this.search.indexCustomer(cliente);

    await this.audit.record({
      action: 'customer.created',
      entity: 'Customer',
      entityId: cliente.id,
      summary: `Se registró el cliente ${cliente.fullName} (${cliente.code})`,
      after: cliente,
      actorId: actor.id,
      actorEmail: actor.email,
    });

    return cliente;
  }

  // ------------------------------------------------------------------
  //  Consulta
  // ------------------------------------------------------------------

  async findAll(query: QueryCustomersDto): Promise<PaginatedResult<unknown>> {
    const where: Prisma.CustomerWhereInput = {};

    if (!query.includeDeleted) where.deletedAt = null;
    if (query.type) where.type = query.type;
    if (query.city) where.city = { contains: query.city, mode: 'insensitive' };

    if (query.search) {
      where.OR = [
        { fullName: { contains: query.search, mode: 'insensitive' } },
        { companyName: { contains: query.search, mode: 'insensitive' } },
        { code: { contains: query.search, mode: 'insensitive' } },
        { documentId: { contains: query.search, mode: 'insensitive' } },
        { phone: { contains: query.search } },
        { altPhone: { contains: query.search } },
        { email: { contains: query.search, mode: 'insensitive' } },
      ];
    }

    const [data, total] = await this.prisma.$transaction([
      this.prisma.customer.findMany({
        where,
        skip: query.skip,
        take: query.take,
        orderBy: query.buildOrderBy(
          ['createdAt', 'fullName', 'code', 'city'] as const,
          'createdAt',
        ),
        include: {
          _count: { select: { equipment: true, serviceOrders: true, sales: true } },
        },
      }),
      this.prisma.customer.count({ where }),
    ]);

    return new PaginatedResult(data, total, query.page, query.limit);
  }

  async findOne(id: string) {
    const cliente = await this.prisma.customer.findUnique({
      where: { id },
      include: {
        equipment: {
          where: { deletedAt: null },
          orderBy: { createdAt: 'desc' },
          include: { _count: { select: { serviceOrders: true } } },
        },
        createdBy: { select: { id: true, fullName: true, email: true } },
        _count: { select: { serviceOrders: true, sales: true, warranties: true } },
      },
    });

    if (!cliente) throw new NotFoundException('El cliente no existe');
    return cliente;
  }

  /**
   * Ficha completa: equipos, historial de órdenes, compras y garantías.
   * Es la vista que responde «¿qué se le hizo a este cliente y cuándo?».
   */
  async getHistory(id: string) {
    const cliente = await this.prisma.customer.findUnique({
      where: { id },
      select: {
        id: true,
        code: true,
        fullName: true,
        type: true,
        phone: true,
        email: true,
      },
    });

    if (!cliente) throw new NotFoundException('El cliente no existe');

    const [equipos, ordenes, ventas, garantias] = await this.prisma.$transaction([
      this.prisma.equipment.findMany({
        where: { customerId: id, deletedAt: null },
        orderBy: { createdAt: 'desc' },
        // El contador de ordenes se muestra en la ficha del cliente: sin
        // este include llegaba siempre en 0 aunque el equipo tuviera
        // historial. Se excluyen las ordenes anuladas (deletedAt).
        include: {
          _count: { select: { serviceOrders: { where: { deletedAt: null } } } },
        },
      }),
      this.prisma.serviceOrder.findMany({
        where: { customerId: id, deletedAt: null },
        orderBy: { receivedAt: 'desc' },
        take: 100,
        select: {
          id: true,
          orderNumber: true,
          status: true,
          serviceKind: true,
          reportedProblem: true,
          diagnosis: true,
          solution: true,
          totalCost: true,
          currency: true,
          receivedAt: true,
          deliveredAt: true,
          equipment: { select: { id: true, type: true, brand: true, model: true } },
          assignedTo: { select: { id: true, fullName: true } },
          _count: { select: { parts: true, evidences: true } },
        },
      }),
      this.prisma.sale.findMany({
        where: { customerId: id, deletedAt: null },
        orderBy: { soldAt: 'desc' },
        take: 100,
        select: {
          id: true,
          saleNumber: true,
          status: true,
          priceTier: true,
          total: true,
          currency: true,
          soldAt: true,
          seller: { select: { id: true, fullName: true } },
          items: {
            select: {
              description: true,
              sku: true,
              quantity: true,
              unitPrice: true,
              condition: true,
              hasWarranty: true,
              warrantyMonths: true,
            },
          },
        },
      }),
      this.prisma.warranty.findMany({
        where: { customerId: id },
        orderBy: { startsAt: 'desc' },
        take: 200,
      }),
    ]);

    return {
      customer: cliente,
      equipment: equipos,
      orders: ordenes,
      sales: ventas,
      warranties: garantias,
    };
  }

  /** Búsqueda rápida para los selectores (al crear una orden o venta). */
  async quickSearch(term: string, limit = 10) {
    if (!term || term.trim().length < 2) return [];

    const texto = term.trim();

    return this.prisma.customer.findMany({
      where: {
        deletedAt: null,
        OR: [
          { fullName: { contains: texto, mode: 'insensitive' } },
          { companyName: { contains: texto, mode: 'insensitive' } },
          { code: { contains: texto, mode: 'insensitive' } },
          { documentId: { contains: texto, mode: 'insensitive' } },
          { phone: { contains: texto } },
        ],
      },
      select: {
        id: true,
        code: true,
        fullName: true,
        companyName: true,
        type: true,
        phone: true,
        email: true,
        documentId: true,
        defaultPriceTier: true,
      },
      take: limit,
      orderBy: { fullName: 'asc' },
    });
  }

  // ------------------------------------------------------------------
  //  Modificación
  // ------------------------------------------------------------------

  async update(id: string, dto: UpdateCustomerDto, actor: { id: string; email: string }) {
    const anterior = await this.prisma.customer.findUnique({ where: { id } });

    if (!anterior || anterior.deletedAt)
      throw new NotFoundException('El cliente no existe');

    if (dto.documentId && dto.documentId !== anterior.documentId) {
      const duplicado = await this.prisma.customer.findFirst({
        where: { documentId: dto.documentId, deletedAt: null, id: { not: id } },
        select: { code: true, fullName: true },
      });

      if (duplicado) {
        throw new ConflictException(
          `El documento ${dto.documentId} ya pertenece a ${duplicado.fullName} (${duplicado.code})`,
        );
      }
    }

    const actualizado = await this.prisma.customer.update({
      where: { id },
      data: {
        fullName: dto.fullName,
        type: dto.type,
        phone: dto.phone,
        companyName: dto.companyName,
        documentId: dto.documentId,
        email: dto.email,
        altPhone: dto.altPhone,
        address: dto.address,
        city: dto.city,
        state: dto.state,
        country: dto.country,
        notes: dto.notes,
        defaultPriceTier: dto.defaultPriceTier,
        metadata: dto.metadata as Prisma.InputJsonValue | undefined,
      },
    });

    void this.search.indexCustomer(actualizado);

    await this.audit.record({
      action: 'customer.updated',
      entity: 'Customer',
      entityId: id,
      summary: `Se actualizó el cliente ${actualizado.fullName} (${actualizado.code})`,
      before: anterior,
      after: actualizado,
      actorId: actor.id,
      actorEmail: actor.email,
    });

    return actualizado;
  }

  // ------------------------------------------------------------------
  //  Baja
  // ------------------------------------------------------------------

  /**
   * Baja lógica: el cliente queda referenciado por órdenes y ventas, y
   * su historial debe seguir disponible para garantías y reclamos.
   */
  async remove(id: string, actor: { id: string; email: string }) {
    const cliente = await this.prisma.customer.findUnique({
      where: { id },
      select: { id: true, code: true, fullName: true, deletedAt: true },
    });

    if (!cliente || cliente.deletedAt)
      throw new NotFoundException('El cliente no existe');

    const abiertas = await this.prisma.serviceOrder.count({
      where: {
        customerId: id,
        deletedAt: null,
        status: { notIn: ['DELIVERED', 'CANCELLED'] },
      },
    });

    if (abiertas > 0) {
      throw new ConflictException(
        `${cliente.fullName} tiene ${abiertas} orden${abiertas === 1 ? '' : 'es'} en curso. ` +
          `Cierra o cancela esas órdenes antes de dar de baja al cliente.`,
      );
    }

    const eliminado = await this.prisma.customer.update({
      where: { id },
      data: { deletedAt: new Date() },
    });

    void this.search.removeCustomer(id);

    await this.audit.record({
      action: 'customer.deleted',
      entity: 'Customer',
      entityId: id,
      summary: `${actor.email} dio de baja al cliente ${cliente.fullName} (${cliente.code})`,
      before: cliente,
      actorId: actor.id,
      actorEmail: actor.email,
    });

    return eliminado;
  }

  async restore(id: string, actor: { id: string; email: string }) {
    const cliente = await this.prisma.customer.findUnique({ where: { id } });

    if (!cliente) throw new NotFoundException('El cliente no existe');
    if (!cliente.deletedAt)
      throw new BadRequestException('Este cliente no está dado de baja');

    const restaurado = await this.prisma.customer.update({
      where: { id },
      data: { deletedAt: null },
    });

    void this.search.indexCustomer(restaurado);

    await this.audit.record({
      action: 'customer.restored',
      entity: 'Customer',
      entityId: id,
      summary: `${actor.email} restauró al cliente ${cliente.fullName} (${cliente.code})`,
      actorId: actor.id,
      actorEmail: actor.email,
    });

    return restaurado;
  }

  // ------------------------------------------------------------------

  /** Un distribuidor factura por defecto con la lista de distribuidor. */
  private defaultTierFor(type: CustomerType): PriceTier {
    return type === CustomerType.DISTRIBUTOR ? PriceTier.DISTRIBUTOR : PriceTier.END_USER;
  }
}
