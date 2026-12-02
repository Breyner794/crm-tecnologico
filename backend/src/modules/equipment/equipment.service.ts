import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';

import { PrismaService } from '../../prisma/prisma.service';
import { PaginatedResult } from '../../common/dto/pagination.dto';
import { AuditService } from '../audit/audit.service';
import { EquipmentTagsService } from './equipment-tags.service';
import {
  CreateEquipmentDto,
  QueryEquipmentDto,
  TransferEquipmentDto,
  UpdateEquipmentDto,
} from './dto/equipment.dto';

/**
 * Equipos de los clientes.
 *
 * Es la pieza que da sentido al historial: cada orden apunta a un equipo,
 * así se puede responder qué se le hizo a ese portátil concreto, cuándo,
 * qué problema tenía, cómo se resolvió y qué componentes se le pusieron.
 */
@Injectable()
export class EquipmentService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly tags: EquipmentTagsService,
  ) {}

  // ------------------------------------------------------------------
  //  Creación
  // ------------------------------------------------------------------

  async create(dto: CreateEquipmentDto, actor: { id: string; email: string }) {
    const cliente = await this.prisma.customer.findUnique({
      where: { id: dto.customerId },
      select: { id: true, code: true, fullName: true, deletedAt: true },
    });

    if (!cliente || cliente.deletedAt) {
      throw new NotFoundException('El cliente indicado no existe');
    }

    // Serie repetida: puede ser el mismo equipo ya registrado, incluso a
    // nombre de otro cliente (reventa). Conviene avisar antes de duplicar.
    if (dto.serialNumber) {
      const existente = await this.prisma.equipment.findFirst({
        where: { serialNumber: dto.serialNumber, deletedAt: null },
        select: {
          id: true,
          customer: { select: { code: true, fullName: true } },
        },
      });

      if (existente) {
        throw new ConflictException(
          `La serie ${dto.serialNumber} ya está registrada a nombre de ` +
            `${existente.customer.fullName} (${existente.customer.code}). ` +
            `Si el equipo cambió de dueño, usa la opción de traslado.`,
        );
      }
    }

    // La etiqueta interna es la que el personal lee en el mostrador: dos
    // equipos con la misma rompen el inventario físico del taller.
    await this.tags.asegurarEtiquetaLibre(dto.internalTag);

    const equipo = await this.prisma.equipment.create({
      data: {
        customerId: dto.customerId,
        type: dto.type,
        brand: dto.brand,
        model: dto.model,
        serialNumber: dto.serialNumber,
        internalTag: dto.internalTag,
        specs: dto.specs as Prisma.InputJsonValue | undefined,
        accessories: dto.accessories as Prisma.InputJsonValue | undefined,
        notes: dto.notes,
        createdById: actor.id,
      },
      include: { customer: { select: { id: true, code: true, fullName: true } } },
    });

    await this.audit.record({
      action: 'equipment.created',
      entity: 'Equipment',
      entityId: equipo.id,
      summary: `Se registró ${this.describe(equipo)} para ${cliente.fullName} (${cliente.code})`,
      after: equipo,
      actorId: actor.id,
      actorEmail: actor.email,
    });

    return equipo;
  }

  // ------------------------------------------------------------------
  //  Consulta
  // ------------------------------------------------------------------

  async findAll(query: QueryEquipmentDto): Promise<PaginatedResult<unknown>> {
    const where: Prisma.EquipmentWhereInput = {};

    if (!query.includeDeleted) where.deletedAt = null;
    if (query.customerId) where.customerId = query.customerId;
    if (query.type) where.type = query.type;
    if (query.brand) where.brand = { contains: query.brand, mode: 'insensitive' };

    if (query.search) {
      where.OR = [
        { brand: { contains: query.search, mode: 'insensitive' } },
        { model: { contains: query.search, mode: 'insensitive' } },
        { serialNumber: { contains: query.search, mode: 'insensitive' } },
        { internalTag: { contains: query.search, mode: 'insensitive' } },
        { customer: { fullName: { contains: query.search, mode: 'insensitive' } } },
        { customer: { code: { contains: query.search, mode: 'insensitive' } } },
      ];
    }

    const [data, total] = await this.prisma.$transaction([
      this.prisma.equipment.findMany({
        where,
        skip: query.skip,
        take: query.take,
        orderBy: query.buildOrderBy(
          ['createdAt', 'brand', 'model', 'type'] as const,
          'createdAt',
        ),
        include: {
          customer: { select: { id: true, code: true, fullName: true, phone: true } },
          _count: { select: { serviceOrders: { where: { deletedAt: null } } } },
        },
      }),
      this.prisma.equipment.count({ where }),
    ]);

    return new PaginatedResult(data, total, query.page, query.limit);
  }

  async findOne(id: string) {
    const equipo = await this.prisma.equipment.findUnique({
      where: { id },
      include: {
        customer: {
          select: { id: true, code: true, fullName: true, phone: true, email: true },
        },
        createdBy: { select: { id: true, fullName: true } },
        serviceOrders: {
          where: { deletedAt: null },
          orderBy: { receivedAt: 'desc' },
          select: {
            id: true,
            orderNumber: true,
            status: true,
            serviceKind: true,
            reportedProblem: true,
            diagnosis: true,
            solution: true,
            recommendations: true,
            totalCost: true,
            currency: true,
            receivedAt: true,
            deliveredAt: true,
            assignedTo: { select: { id: true, fullName: true } },
            parts: {
              select: {
                description: true,
                sku: true,
                quantity: true,
                condition: true,
                hasWarranty: true,
                warrantyMonths: true,
                serialNumber: true,
              },
            },
          },
        },
      },
    });

    if (!equipo) throw new NotFoundException('El equipo no existe');
    return equipo;
  }

  /** Equipos de un cliente, para el selector al abrir una orden. */
  async findByCustomer(customerId: string) {
    return this.prisma.equipment.findMany({
      where: { customerId, deletedAt: null, isActive: true },
      select: {
        id: true,
        type: true,
        brand: true,
        model: true,
        serialNumber: true,
        internalTag: true,
        accessories: true,
        _count: { select: { serviceOrders: { where: { deletedAt: null } } } },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  /** Búsqueda por número de serie: el caso típico en el mostrador. */
  async findBySerial(serial: string) {
    const equipo = await this.prisma.equipment.findFirst({
      where: { serialNumber: serial.trim().toUpperCase(), deletedAt: null },
      include: {
        customer: { select: { id: true, code: true, fullName: true, phone: true } },
        serviceOrders: {
          where: { deletedAt: null },
          orderBy: { receivedAt: 'desc' },
          take: 10,
          select: {
            id: true,
            orderNumber: true,
            status: true,
            reportedProblem: true,
            solution: true,
            receivedAt: true,
            deliveredAt: true,
          },
        },
      },
    });

    if (!equipo) {
      throw new NotFoundException(
        `No hay ningún equipo registrado con la serie ${serial}`,
      );
    }

    return equipo;
  }

  // ------------------------------------------------------------------
  //  Modificación
  // ------------------------------------------------------------------

  async update(
    id: string,
    dto: UpdateEquipmentDto,
    actor: { id: string; email: string },
  ) {
    const anterior = await this.prisma.equipment.findUnique({ where: { id } });

    if (!anterior || anterior.deletedAt)
      throw new NotFoundException('El equipo no existe');

    if (dto.serialNumber && dto.serialNumber !== anterior.serialNumber) {
      const duplicado = await this.prisma.equipment.findFirst({
        where: { serialNumber: dto.serialNumber, deletedAt: null, id: { not: id } },
        select: { customer: { select: { code: true, fullName: true } } },
      });

      if (duplicado) {
        throw new ConflictException(
          `La serie ${dto.serialNumber} ya pertenece a un equipo de ` +
            `${duplicado.customer.fullName} (${duplicado.customer.code})`,
        );
      }
    }

    if (dto.internalTag && dto.internalTag !== anterior.internalTag) {
      await this.tags.asegurarEtiquetaLibre(dto.internalTag, id);
    }

    const actualizado = await this.prisma.equipment.update({
      where: { id },
      data: {
        type: dto.type,
        brand: dto.brand,
        model: dto.model,
        serialNumber: dto.serialNumber,
        internalTag: dto.internalTag,
        specs: dto.specs as Prisma.InputJsonValue | undefined,
        accessories: dto.accessories as Prisma.InputJsonValue | undefined,
        notes: dto.notes,
        isActive: dto.isActive,
      },
      include: { customer: { select: { id: true, code: true, fullName: true } } },
    });

    await this.audit.record({
      action: 'equipment.updated',
      entity: 'Equipment',
      entityId: id,
      summary: `Se actualizó ${this.describe(actualizado)}`,
      before: anterior,
      after: actualizado,
      actorId: actor.id,
      actorEmail: actor.email,
    });

    return actualizado;
  }

  /**
   * Cambio de propietario. Las órdenes anteriores no se mueven: siguen
   * perteneciendo al cliente que las encargó, porque son el registro de
   * un trabajo hecho y facturado a esa persona.
   */
  async transfer(
    id: string,
    dto: TransferEquipmentDto,
    actor: { id: string; email: string },
  ) {
    const equipo = await this.prisma.equipment.findUnique({
      where: { id },
      include: { customer: { select: { id: true, code: true, fullName: true } } },
    });

    if (!equipo || equipo.deletedAt) throw new NotFoundException('El equipo no existe');

    if (equipo.customerId === dto.newCustomerId) {
      throw new BadRequestException('El equipo ya pertenece a ese cliente');
    }

    const nuevoCliente = await this.prisma.customer.findUnique({
      where: { id: dto.newCustomerId },
      select: { id: true, code: true, fullName: true, deletedAt: true },
    });

    if (!nuevoCliente || nuevoCliente.deletedAt) {
      throw new NotFoundException('El cliente de destino no existe');
    }

    const abiertas = await this.prisma.serviceOrder.count({
      where: {
        equipmentId: id,
        deletedAt: null,
        status: { notIn: ['DELIVERED', 'CANCELLED'] },
      },
    });

    if (abiertas > 0) {
      throw new ConflictException(
        `Este equipo tiene ${abiertas} orden${abiertas === 1 ? '' : 'es'} en curso. ` +
          `Cierra esas órdenes antes de trasladarlo a otro cliente.`,
      );
    }

    const trasladado = await this.prisma.equipment.update({
      where: { id },
      data: {
        customerId: dto.newCustomerId,
        notes: [
          equipo.notes,
          `[${new Date().toLocaleDateString('es')}] Trasladado de ` +
            `${equipo.customer.fullName} a ${nuevoCliente.fullName}: ${dto.reason}`,
        ]
          .filter(Boolean)
          .join('\n'),
      },
      include: { customer: { select: { id: true, code: true, fullName: true } } },
    });

    await this.audit.record({
      action: 'equipment.transferred',
      entity: 'Equipment',
      entityId: id,
      summary:
        `${this.describe(equipo)} pasó de ${equipo.customer.fullName} ` +
        `(${equipo.customer.code}) a ${nuevoCliente.fullName} (${nuevoCliente.code}). ` +
        `Motivo: ${dto.reason}`,
      before: { customerId: equipo.customerId },
      after: { customerId: dto.newCustomerId, reason: dto.reason },
      actorId: actor.id,
      actorEmail: actor.email,
    });

    return trasladado;
  }

  // ------------------------------------------------------------------
  //  Baja
  // ------------------------------------------------------------------

  /**
   * Deshace una baja.
   *
   * El equipo se reactiva también: una baja apaga `isActive`, y
   * restaurarlo dejándolo inactivo obligaría a un segundo paso que nadie
   * entiende desde la interfaz.
   */
  async restore(id: string, actor: { id: string; email: string }) {
    const equipo = await this.prisma.equipment.findUnique({
      where: { id },
      include: { customer: { select: { id: true, code: true, fullName: true } } },
    });

    if (!equipo) throw new NotFoundException('El equipo no existe');

    if (!equipo.deletedAt) {
      throw new BadRequestException('Este equipo no está dado de baja');
    }

    // La etiqueta pudo reasignarse a otro equipo mientras este estaba de
    // baja; se devuelve sin etiqueta antes que crear un duplicado.
    let etiqueta = equipo.internalTag;

    if (etiqueta) {
      const ocupada = await this.prisma.equipment.findFirst({
        where: {
          internalTag: { equals: etiqueta, mode: 'insensitive' },
          deletedAt: null,
          id: { not: id },
        },
        select: { id: true },
      });

      if (ocupada) etiqueta = null;
    }

    const restaurado = await this.prisma.equipment.update({
      where: { id },
      data: { deletedAt: null, isActive: true, internalTag: etiqueta },
      include: { customer: { select: { id: true, code: true, fullName: true } } },
    });

    await this.audit.record({
      action: 'equipment.restored',
      entity: 'Equipment',
      entityId: id,
      summary:
        `${actor.email} restauró ${this.describe(equipo)} de ` +
        `${equipo.customer.fullName} (${equipo.customer.code})` +
        (etiqueta === null && equipo.internalTag
          ? `. Se quitó la etiqueta ${equipo.internalTag}: ya estaba asignada a otro equipo.`
          : ''),
      before: equipo,
      after: restaurado,
      actorId: actor.id,
      actorEmail: actor.email,
    });

    return restaurado;
  }

  async remove(id: string, actor: { id: string; email: string }) {
    const equipo = await this.prisma.equipment.findUnique({
      where: { id },
      select: {
        id: true,
        brand: true,
        model: true,
        type: true,
        serialNumber: true,
        deletedAt: true,
      },
    });

    if (!equipo || equipo.deletedAt) throw new NotFoundException('El equipo no existe');

    const abiertas = await this.prisma.serviceOrder.count({
      where: {
        equipmentId: id,
        deletedAt: null,
        status: { notIn: ['DELIVERED', 'CANCELLED'] },
      },
    });

    if (abiertas > 0) {
      throw new ConflictException(
        `No se puede dar de baja: el equipo tiene ${abiertas} orden` +
          `${abiertas === 1 ? '' : 'es'} en curso.`,
      );
    }

    const eliminado = await this.prisma.equipment.update({
      where: { id },
      data: { deletedAt: new Date(), isActive: false },
    });

    await this.audit.record({
      action: 'equipment.deleted',
      entity: 'Equipment',
      entityId: id,
      summary: `${actor.email} dio de baja ${this.describe(equipo)}`,
      before: equipo,
      actorId: actor.id,
      actorEmail: actor.email,
    });

    return eliminado;
  }

  // ------------------------------------------------------------------

  /** Descripción corta y legible del equipo para la bitácora. */
  private describe(equipo: {
    type: string;
    brand?: string | null;
    model?: string | null;
    serialNumber?: string | null;
  }): string {
    const partes = [equipo.brand, equipo.model].filter(Boolean).join(' ');
    const base = partes || equipo.type.toLowerCase();
    return equipo.serialNumber ? `${base} (serie ${equipo.serialNumber})` : base;
  }
}
