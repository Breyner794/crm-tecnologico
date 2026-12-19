import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  ItemCondition,
  NoteVisibility,
  OrderStatus,
  Prisma,
  PriceTier,
  ServiceKind,
  StockMovementType,
  UserRole,
} from '@prisma/client';

import { PrismaService } from '../../prisma/prisma.service';
import { CounterService } from '../../common/services/counter.service';
import { CryptoService } from '../../common/services/crypto.service';
import { MoneyService } from '../../common/services/money.service';
import { PaginatedResult } from '../../common/dto/pagination.dto';
import type { AuthenticatedUser } from '../../common/decorators';
import { AuditService } from '../audit/audit.service';
import { MailService } from '../mail/mail.service';
import { SearchService } from '../search/search.service';
import { WarrantiesService } from '../warranties/warranties.service';
import {
  ESTADOS_CERRADOS,
  ESTADOS_SIN_CAMBIOS_DE_COMPONENTES,
  ESTADOS_QUE_EXIGEN_RESPONSABLE,
  ETIQUETAS_ESTADO,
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
  UpdateOrderAdminDto,
  UpdateOrderTechnicalDto,
} from './dto/order.dto';

@Injectable()
export class OrdersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly counters: CounterService,
    private readonly crypto: CryptoService,
    private readonly money: MoneyService,
    private readonly audit: AuditService,
    private readonly mail: MailService,
    private readonly search: SearchService,
    private readonly warranties: WarrantiesService,
    private readonly config: ConfigService,
  ) {}

  // ==================================================================
  //  Recepción de la orden
  // ==================================================================

  async create(dto: CreateOrderDto, actor: AuthenticatedUser) {
    const cliente = await this.prisma.customer.findUnique({
      where: { id: dto.customerId },
      select: {
        id: true,
        code: true,
        fullName: true,
        email: true,
        deletedAt: true,
      },
    });

    if (!cliente || cliente.deletedAt) {
      throw new NotFoundException('El cliente indicado no existe');
    }

    // El equipo debe pertenecer a ese cliente: de lo contrario el
    // historial del equipo quedaría mezclado entre dos personas.
    if (dto.equipmentId) {
      const equipo = await this.prisma.equipment.findUnique({
        where: { id: dto.equipmentId },
        select: { id: true, customerId: true, deletedAt: true },
      });

      if (!equipo || equipo.deletedAt) {
        throw new NotFoundException('El equipo indicado no existe');
      }

      if (equipo.customerId !== dto.customerId) {
        throw new BadRequestException(
          'El equipo seleccionado pertenece a otro cliente. Regístralo a nombre de ' +
            'este cliente o usa la opción de traslado.',
        );
      }
    }

    if (dto.assignedToId) await this.assertAssignable(dto.assignedToId);

    const orden = await this.prisma.$transaction(async (tx) => {
      const orderNumber = await this.counters.next('ORD', tx);
      const publicToken = this.crypto.generateOpaqueToken(24);

      const creada = await tx.serviceOrder.create({
        data: {
          orderNumber,
          publicToken,
          customerId: dto.customerId,
          equipmentId: dto.equipmentId,
          assignedToId: dto.assignedToId,
          assignedAt: dto.assignedToId ? new Date() : undefined,
          createdById: actor.id,
          status: OrderStatus.PENDING,
          priority: dto.priority ?? 'NORMAL',
          serviceKind: dto.serviceKind ?? ServiceKind.HARDWARE,
          reportedProblem: dto.reportedProblem,
          publicDescription:
            dto.publicDescription ?? this.buildPublicDescription(dto.reportedProblem),
          intakeAccessories: dto.intakeAccessories as Prisma.InputJsonValue | undefined,
          intakeCondition: dto.intakeCondition,
          customerNotes: dto.customerNotes,
          // La clave de desbloqueo no se guarda en claro.
          accessCredentials: dto.accessCredentials
            ? this.crypto.encrypt(dto.accessCredentials)
            : undefined,
          hasBackup: dto.hasBackup ?? false,
          promisedAt: dto.promisedAt ? new Date(dto.promisedAt) : undefined,
          laborCost: new Prisma.Decimal(dto.laborCost ?? 0),
          totalCost: new Prisma.Decimal(dto.laborCost ?? 0),
          currency: this.config.get<string>('company.currency', 'USD'),
        },
      });

      await tx.orderStatusHistory.create({
        data: {
          orderId: creada.id,
          fromStatus: null,
          toStatus: OrderStatus.PENDING,
          note: 'Equipo recibido en el taller',
          changedById: actor.id,
        },
      });

      return creada;
    });

    const detalle = await this.findOne(orden.id, actor);

    void this.search.indexOrder(detalle);

    // Enlace de seguimiento al cliente, si tiene correo y se pidió.
    if (dto.sendTrackingEmail && cliente.email) {
      await this.mail.sendTrackingLink({
        to: { email: cliente.email, name: cliente.fullName },
        orderNumber: orden.orderNumber,
        trackingUrl: this.buildTrackingUrl(orden.publicToken),
        equipment: this.describeEquipment(detalle.equipment),
      });
    }

    await this.audit.record({
      action: 'order.created',
      entity: 'ServiceOrder',
      entityId: orden.id,
      summary:
        `Se abrió la orden ${orden.orderNumber} para ${cliente.fullName} ` +
        `(${cliente.code})`,
      after: { orderNumber: orden.orderNumber, status: orden.status },
      actorId: actor.id,
      actorEmail: actor.email,
      actorRole: actor.role,
    });

    return detalle;
  }

  // ==================================================================
  //  Consulta
  // ==================================================================

  async findAll(query: QueryOrdersDto, actor: AuthenticatedUser) {
    const where: Prisma.ServiceOrderWhereInput = { deletedAt: null };

    if (query.status?.length) where.status = { in: query.status };
    if (query.priority) where.priority = query.priority;
    if (query.serviceKind) where.serviceKind = query.serviceKind;
    if (query.customerId) where.customerId = query.customerId;
    if (query.equipmentId) where.equipmentId = query.equipmentId;

    // El técnico puede ver todas las órdenes: es lo que le permite tomar
    // trabajo nuevo. `mine` solo filtra su propia bandeja.
    if (query.mine) where.assignedToId = actor.id;
    else if (query.assignedToId) where.assignedToId = query.assignedToId;

    if (query.unassigned) where.assignedToId = null;
    if (query.onlyOpen) where.status = { notIn: ESTADOS_CERRADOS };

    if (query.overdue) {
      where.promisedAt = { lt: new Date() };
      where.status = { notIn: ESTADOS_CERRADOS };
    }

    if (query.from || query.to) {
      where.receivedAt = {
        ...(query.from ? { gte: new Date(query.from) } : {}),
        ...(query.to ? { lte: this.endOfDay(query.to) } : {}),
      };
    }

    if (query.search) {
      where.OR = [
        { orderNumber: { contains: query.search, mode: 'insensitive' } },
        { reportedProblem: { contains: query.search, mode: 'insensitive' } },
        { diagnosis: { contains: query.search, mode: 'insensitive' } },
        { solution: { contains: query.search, mode: 'insensitive' } },
        { customer: { fullName: { contains: query.search, mode: 'insensitive' } } },
        { customer: { code: { contains: query.search, mode: 'insensitive' } } },
        { customer: { phone: { contains: query.search } } },
        { equipment: { serialNumber: { contains: query.search, mode: 'insensitive' } } },
      ];
    }

    const [data, total] = await this.prisma.$transaction([
      this.prisma.serviceOrder.findMany({
        where,
        skip: query.skip,
        take: query.take,
        orderBy: query.buildOrderBy(
          [
            'receivedAt',
            'promisedAt',
            'orderNumber',
            'priority',
            'status',
            'updatedAt',
          ] as const,
          'receivedAt',
        ),
        include: {
          customer: {
            select: { id: true, code: true, fullName: true, phone: true, type: true },
          },
          equipment: {
            select: {
              id: true,
              type: true,
              brand: true,
              model: true,
              serialNumber: true,
            },
          },
          assignedTo: { select: { id: true, fullName: true } },
          _count: { select: { parts: true, notes: true, evidences: true } },
        },
      }),
      this.prisma.serviceOrder.count({ where }),
    ]);

    return new PaginatedResult(
      data.map((o) => this.presentListItem(o, actor.role)),
      total,
      query.page,
      query.limit,
    );
  }

  async findOne(id: string, actor: AuthenticatedUser) {
    const orden = await this.prisma.serviceOrder.findUnique({
      where: { id },
      include: {
        customer: true,
        equipment: true,
        assignedTo: { select: { id: true, fullName: true, email: true, role: true } },
        createdBy: { select: { id: true, fullName: true } },
        notes: {
          where: { deletedAt: null },
          orderBy: { createdAt: 'desc' },
          include: { author: { select: { id: true, fullName: true, role: true } } },
        },
        evidences: {
          orderBy: { createdAt: 'asc' },
          include: { uploadedBy: { select: { id: true, fullName: true } } },
        },
        parts: {
          orderBy: { createdAt: 'asc' },
          include: {
            addedBy: { select: { id: true, fullName: true } },
            inventoryItem: {
              select: { id: true, sku: true, name: true, stockQty: true },
            },
          },
        },
        statusHistory: {
          orderBy: { createdAt: 'desc' },
          include: { changedBy: { select: { id: true, fullName: true } } },
        },
        warranties: { orderBy: { startsAt: 'desc' } },
      },
    });

    if (!orden || orden.deletedAt) throw new NotFoundException('La orden no existe');

    return this.presentDetail(orden, actor);
  }

  async findByNumber(orderNumber: string, actor: AuthenticatedUser) {
    const orden = await this.prisma.serviceOrder.findUnique({
      where: { orderNumber: orderNumber.trim().toUpperCase() },
      select: { id: true },
    });

    if (!orden) {
      throw new NotFoundException(`No existe la orden ${orderNumber}`);
    }

    return this.findOne(orden.id, actor);
  }

  /** Contadores para el panel inicial, según el rol de quien entra. */
  async getDashboard(actor: AuthenticatedUser) {
    const abiertas: Prisma.ServiceOrderWhereInput = {
      deletedAt: null,
      status: { notIn: ESTADOS_CERRADOS },
    };

    const [porEstado, sinAsignar, mias, vencidas, listasParaEntregar] = await Promise.all(
      [
        this.prisma.serviceOrder.groupBy({
          by: ['status'],
          where: { deletedAt: null },
          _count: { _all: true },
          orderBy: { status: 'asc' },
        }),
        this.prisma.serviceOrder.count({ where: { ...abiertas, assignedToId: null } }),
        this.prisma.serviceOrder.count({
          where: { ...abiertas, assignedToId: actor.id },
        }),
        this.prisma.serviceOrder.count({
          where: { ...abiertas, promisedAt: { lt: new Date() } },
        }),
        this.prisma.serviceOrder.count({
          where: { deletedAt: null, status: OrderStatus.COMPLETED },
        }),
      ],
    );

    return {
      byStatus: porEstado.map((e) => ({
        status: e.status,
        label: ETIQUETAS_ESTADO[e.status],
        count: e._count._all,
      })),
      unassigned: sinAsignar,
      assignedToMe: mias,
      overdue: vencidas,
      readyForPickup: listasParaEntregar,
      totalOpen: porEstado
        .filter((e) => !ESTADOS_CERRADOS.includes(e.status))
        .reduce((acc, e) => acc + e._count._all, 0),
    };
  }

  // ==================================================================
  //  Actualización
  // ==================================================================

  /** Campos del trabajo técnico: diagnóstico, solución, recomendaciones. */
  async updateTechnical(
    id: string,
    dto: UpdateOrderTechnicalDto,
    actor: AuthenticatedUser,
  ) {
    const orden = await this.loadEditable(id);

    const actualizada = await this.prisma.serviceOrder.update({
      where: { id },
      data: {
        diagnosis: dto.diagnosis,
        solution: dto.solution,
        recommendations: dto.recommendations,
        serviceKind: dto.serviceKind,
        priority: dto.priority,
        serviceWarrantyDays: dto.serviceWarrantyDays,
      },
    });

    await this.audit.record({
      action: 'order.technical_updated',
      entity: 'ServiceOrder',
      entityId: id,
      summary: `Se actualizó el trabajo técnico de la orden ${orden.orderNumber}`,
      before: {
        diagnosis: orden.diagnosis,
        solution: orden.solution,
        recommendations: orden.recommendations,
      },
      after: {
        diagnosis: actualizada.diagnosis,
        solution: actualizada.solution,
        recommendations: actualizada.recommendations,
      },
      actorId: actor.id,
      actorEmail: actor.email,
      actorRole: actor.role,
    });

    return this.findOne(id, actor);
  }

  /** Campos administrativos: datos de recepción, costos y cobro. */
  async updateAdmin(id: string, dto: UpdateOrderAdminDto, actor: AuthenticatedUser) {
    const orden = await this.loadEditable(id);

    if (dto.equipmentId && dto.equipmentId !== orden.equipmentId) {
      const equipo = await this.prisma.equipment.findUnique({
        where: { id: dto.equipmentId },
        select: { customerId: true, deletedAt: true },
      });

      if (!equipo || equipo.deletedAt) throw new NotFoundException('El equipo no existe');

      if (equipo.customerId !== orden.customerId) {
        throw new BadRequestException('Ese equipo pertenece a otro cliente');
      }
    }

    await this.prisma.serviceOrder.update({
      where: { id },
      data: {
        equipmentId: dto.equipmentId,
        reportedProblem: dto.reportedProblem,
        publicDescription: dto.publicDescription,
        intakeCondition: dto.intakeCondition,
        customerNotes: dto.customerNotes,
        intakeAccessories: dto.intakeAccessories as Prisma.InputJsonValue | undefined,
        // null borra la fecha; undefined la deja como estaba.
        promisedAt:
          dto.promisedAt === undefined
            ? undefined
            : dto.promisedAt
              ? new Date(dto.promisedAt)
              : null,
        diagnosis: dto.diagnosis,
        solution: dto.solution,
        recommendations: dto.recommendations,
        serviceKind: dto.serviceKind,
        priority: dto.priority,
        serviceWarrantyDays: dto.serviceWarrantyDays,
        laborCost:
          dto.laborCost !== undefined ? new Prisma.Decimal(dto.laborCost) : undefined,
        discount:
          dto.discount !== undefined ? new Prisma.Decimal(dto.discount) : undefined,
        isPaid: dto.isPaid,
        paymentMethod: dto.paymentMethod,
        // Cadena vacía = el cliente retira la clave; se borra en vez de cifrar "".
        accessCredentials:
          dto.accessCredentials === undefined
            ? undefined
            : dto.accessCredentials
              ? this.crypto.encrypt(dto.accessCredentials)
              : null,
        hasBackup: dto.hasBackup,
        metadata: dto.metadata as Prisma.InputJsonValue | undefined,
      },
    });

    // Cambiar mano de obra o descuento altera el total a cobrar.
    if (dto.laborCost !== undefined || dto.discount !== undefined) {
      await this.recalculateTotals(id);
    }

    const detalle = await this.findOne(id, actor);
    void this.search.indexOrder(detalle);

    await this.audit.record({
      action: 'order.updated',
      entity: 'ServiceOrder',
      entityId: id,
      summary: `Se actualizó la orden ${orden.orderNumber}`,
      before: orden,
      after: detalle,
      actorId: actor.id,
      actorEmail: actor.email,
      actorRole: actor.role,
    });

    return detalle;
  }

  // ==================================================================
  //  Estados
  // ==================================================================

  /**
   * Cambia el estado validando el flujo y, sobre todo, la regla central
   * del taller: una orden no se cierra sin técnico responsable.
   */
  async changeStatus(id: string, dto: ChangeStatusDto, actor: AuthenticatedUser) {
    const orden = await this.prisma.serviceOrder.findUnique({
      where: { id },
      include: {
        customer: { select: { id: true, fullName: true, code: true } },
        equipment: { select: { type: true, brand: true, model: true } },
        assignedTo: { select: { id: true, fullName: true } },
      },
    });

    if (!orden || orden.deletedAt) throw new NotFoundException('La orden no existe');

    if (orden.status === dto.status) {
      throw new BadRequestException(
        `La orden ya está en estado "${ETIQUETAS_ESTADO[dto.status]}"`,
      );
    }

    // La entrega y la cancelación tienen sus propias operaciones, porque
    // requieren datos adicionales (quién retira, motivo).
    if (dto.status === OrderStatus.DELIVERED) {
      throw new BadRequestException(
        'Para entregar la orden usa la operación de entrega: hay que registrar ' +
          'quién retira el equipo.',
      );
    }

    if (dto.status === OrderStatus.CANCELLED) {
      throw new BadRequestException(
        'Para cancelar la orden usa la operación de cancelación: hay que indicar el motivo.',
      );
    }

    this.assertTransition(orden.status, dto.status);
    this.assertHasResponsible(dto.status, orden.assignedToId, orden.orderNumber);

    // Cerrar sin diagnóstico ni solución deja la orden sin el registro de
    // lo que se hizo, que es justo lo que este sistema busca conservar.
    if (dto.status === OrderStatus.COMPLETED) {
      const faltantes: string[] = [];
      if (!orden.diagnosis?.trim()) faltantes.push('el diagnóstico');
      if (!orden.solution?.trim()) faltantes.push('la solución aplicada');

      if (faltantes.length > 0) {
        throw new BadRequestException(
          `No se puede completar la orden ${orden.orderNumber} sin registrar ` +
            `${faltantes.join(' y ')}.`,
        );
      }
    }

    const actualizada = await this.prisma.$transaction(async (tx) => {
      const resultado = await tx.serviceOrder.update({
        where: { id },
        data: {
          status: dto.status,
          startedAt:
            orden.startedAt ??
            (this.esEstadoDeTrabajo(dto.status) ? new Date() : undefined),
          completedAt: dto.status === OrderStatus.COMPLETED ? new Date() : undefined,
        },
      });

      await tx.orderStatusHistory.create({
        data: {
          orderId: id,
          fromStatus: orden.status,
          toStatus: dto.status,
          note: dto.note,
          changedById: actor.id,
        },
      });

      return resultado;
    });

    // Al completar se emiten las garantías de los componentes instalados
    // y de la mano de obra.
    if (dto.status === OrderStatus.COMPLETED) {
      await this.warranties.issueForOrder(id);
    }

    await this.audit.record({
      action: 'order.status_changed',
      entity: 'ServiceOrder',
      entityId: id,
      summary:
        `Orden ${orden.orderNumber}: ${ETIQUETAS_ESTADO[orden.status]} → ` +
        `${ETIQUETAS_ESTADO[dto.status]}` +
        (dto.note ? `. ${dto.note}` : ''),
      before: { status: orden.status },
      after: { status: dto.status },
      actorId: actor.id,
      actorEmail: actor.email,
      actorRole: actor.role,
    });

    void this.mail.sendOrderStatusNotice({
      orderNumber: orden.orderNumber,
      customerName: orden.customer.fullName,
      status: dto.status,
      statusLabel: ETIQUETAS_ESTADO[dto.status],
      equipment: this.describeEquipment(orden.equipment),
      technicianName: orden.assignedTo?.fullName,
      note: dto.note,
      trackingUrl: this.buildTrackingUrl(orden.publicToken),
    });

    void this.search.indexOrder({ ...actualizada, customer: orden.customer });

    return this.findOne(id, actor);
  }

  /**
   * Asignación. Un técnico puede tomar una orden para sí mismo, que es
   * cómo se reparte el trabajo nuevo; asignar a otra persona es del
   * administrador.
   */
  async assign(id: string, dto: AssignOrderDto, actor: AuthenticatedUser) {
    const orden = await this.prisma.serviceOrder.findUnique({
      where: { id },
      select: {
        id: true,
        orderNumber: true,
        status: true,
        deletedAt: true,
        assignedToId: true,
        assignedTo: { select: { fullName: true } },
      },
    });

    if (!orden || orden.deletedAt) throw new NotFoundException('La orden no existe');

    if (ESTADOS_CERRADOS.includes(orden.status)) {
      throw new ConflictException(
        `La orden ${orden.orderNumber} ya está ${ETIQUETAS_ESTADO[
          orden.status
        ].toLowerCase()} y no admite cambios de responsable.`,
      );
    }

    const destino = dto.assignedToId ?? actor.id;

    if (actor.role !== UserRole.ADMIN && destino !== actor.id) {
      throw new ForbiddenException(
        'Como técnico solo puedes asignarte órdenes a ti mismo. Pídele a un ' +
          'administrador que la asigne a otra persona.',
      );
    }

    // Quitarle a otro técnico una orden en curso debe ser una decisión
    // consciente del administrador, no un efecto lateral.
    if (
      orden.assignedToId &&
      orden.assignedToId !== destino &&
      actor.role !== UserRole.ADMIN
    ) {
      throw new ForbiddenException(
        `La orden ${orden.orderNumber} ya está a cargo de ${orden.assignedTo?.fullName}. ` +
          `Solo un administrador puede reasignarla.`,
      );
    }

    await this.assertAssignable(destino);

    const actualizada = await this.prisma.$transaction(async (tx) => {
      const resultado = await tx.serviceOrder.update({
        where: { id },
        data: { assignedToId: destino, assignedAt: new Date() },
        include: { assignedTo: { select: { id: true, fullName: true } } },
      });

      await tx.orderStatusHistory.create({
        data: {
          orderId: id,
          fromStatus: orden.status,
          toStatus: orden.status,
          note:
            destino === actor.id
              ? `${actor.fullName} tomó la orden`
              : `Asignada a ${resultado.assignedTo?.fullName}`,
          changedById: actor.id,
        },
      });

      return resultado;
    });

    await this.audit.record({
      action: 'order.assigned',
      entity: 'ServiceOrder',
      entityId: id,
      summary:
        `Orden ${orden.orderNumber} asignada a ${actualizada.assignedTo?.fullName}` +
        (orden.assignedTo ? ` (antes: ${orden.assignedTo.fullName})` : ''),
      before: { assignedToId: orden.assignedToId },
      after: { assignedToId: destino },
      actorId: actor.id,
      actorEmail: actor.email,
      actorRole: actor.role,
    });

    return this.findOne(id, actor);
  }

  /** Entrega del equipo al cliente. Cierra la orden. */
  async deliver(id: string, dto: DeliverOrderDto, actor: AuthenticatedUser) {
    const orden = await this.prisma.serviceOrder.findUnique({
      where: { id },
      include: {
        customer: { select: { fullName: true, code: true } },
        equipment: { select: { type: true, brand: true, model: true } },
        assignedTo: { select: { id: true, fullName: true } },
      },
    });

    if (!orden || orden.deletedAt) throw new NotFoundException('La orden no existe');

    if (orden.status === OrderStatus.DELIVERED) {
      throw new ConflictException(
        `La orden ${orden.orderNumber} ya fue entregada el ` +
          `${orden.deliveredAt?.toLocaleDateString('es')}`,
      );
    }

    if (orden.status !== OrderStatus.COMPLETED) {
      throw new BadRequestException(
        `Solo se puede entregar una orden completada. La orden ${orden.orderNumber} ` +
          `está en estado "${ETIQUETAS_ESTADO[orden.status]}".`,
      );
    }

    // Segunda comprobación de la regla: ni por esta vía se cierra una
    // orden sin responsable.
    this.assertHasResponsible(
      OrderStatus.DELIVERED,
      orden.assignedToId,
      orden.orderNumber,
    );

    await this.prisma.$transaction(async (tx) => {
      await tx.serviceOrder.update({
        where: { id },
        data: {
          status: OrderStatus.DELIVERED,
          deliveredAt: new Date(),
          deliveredToName: dto.deliveredToName,
          signatureUrl: dto.signatureUrl,
          isPaid: dto.isPaid ?? true,
          paymentMethod: dto.paymentMethod ?? orden.paymentMethod,
        },
      });

      await tx.orderStatusHistory.create({
        data: {
          orderId: id,
          fromStatus: orden.status,
          toStatus: OrderStatus.DELIVERED,
          note: `Entregado a ${dto.deliveredToName}` + (dto.note ? `. ${dto.note}` : ''),
          changedById: actor.id,
        },
      });
    });

    await this.audit.record({
      action: 'order.delivered',
      entity: 'ServiceOrder',
      entityId: id,
      summary:
        `Orden ${orden.orderNumber} entregada a ${dto.deliveredToName} ` +
        `(cliente ${orden.customer.fullName})`,
      after: { deliveredToName: dto.deliveredToName, isPaid: dto.isPaid ?? true },
      actorId: actor.id,
      actorEmail: actor.email,
      actorRole: actor.role,
    });

    void this.mail.sendOrderStatusNotice({
      orderNumber: orden.orderNumber,
      customerName: orden.customer.fullName,
      status: OrderStatus.DELIVERED,
      statusLabel: ETIQUETAS_ESTADO.DELIVERED,
      equipment: this.describeEquipment(orden.equipment),
      technicianName: orden.assignedTo?.fullName,
      note: `Retirado por ${dto.deliveredToName}`,
    });

    return this.findOne(id, actor);
  }

  /** Cancelación con motivo obligatorio. Devuelve los componentes al stock. */
  async cancel(id: string, dto: CancelOrderDto, actor: AuthenticatedUser) {
    const orden = await this.prisma.serviceOrder.findUnique({
      where: { id },
      include: {
        customer: { select: { fullName: true } },
        parts: {
          select: { id: true, inventoryItemId: true, quantity: true, description: true },
        },
      },
    });

    if (!orden || orden.deletedAt) throw new NotFoundException('La orden no existe');

    if (ESTADOS_CERRADOS.includes(orden.status)) {
      throw new ConflictException(
        `La orden ${orden.orderNumber} ya está ${ETIQUETAS_ESTADO[
          orden.status
        ].toLowerCase()}`,
      );
    }

    await this.prisma.$transaction(async (tx) => {
      // Los componentes reservados para esta orden vuelven al inventario:
      // si no, quedarían contados como consumidos sin haberse usado.
      for (const parte of orden.parts) {
        if (!parte.inventoryItemId) continue;

        const articulo = await tx.inventoryItem.findUnique({
          where: { id: parte.inventoryItemId },
          select: { stockQty: true, name: true },
        });
        if (!articulo) continue;

        const nuevoSaldo = articulo.stockQty + parte.quantity;

        await tx.inventoryItem.update({
          where: { id: parte.inventoryItemId },
          data: { stockQty: nuevoSaldo },
        });

        await tx.stockMovement.create({
          data: {
            itemId: parte.inventoryItemId,
            type: StockMovementType.RETURN_IN,
            quantity: parte.quantity,
            balanceAfter: nuevoSaldo,
            reference: orden.orderNumber,
            note: `Devolución por cancelación de la orden ${orden.orderNumber}`,
            orderId: id,
            userId: actor.id,
          },
        });
      }

      await tx.serviceOrder.update({
        where: { id },
        data: {
          status: OrderStatus.CANCELLED,
          cancelledAt: new Date(),
          cancelReason: dto.reason,
        },
      });

      await tx.orderStatusHistory.create({
        data: {
          orderId: id,
          fromStatus: orden.status,
          toStatus: OrderStatus.CANCELLED,
          note: dto.reason,
          changedById: actor.id,
        },
      });
    });

    await this.audit.record({
      action: 'order.cancelled',
      entity: 'ServiceOrder',
      entityId: id,
      summary:
        `Orden ${orden.orderNumber} cancelada. Motivo: ${dto.reason}. ` +
        `Se devolvieron ${orden.parts.length} componente(s) al inventario.`,
      before: { status: orden.status },
      after: { status: OrderStatus.CANCELLED, reason: dto.reason },
      actorId: actor.id,
      actorEmail: actor.email,
      actorRole: actor.role,
    });

    return this.findOne(id, actor);
  }

  // ==================================================================
  //  Notas
  // ==================================================================

  async addNote(id: string, dto: CreateOrderNoteDto, actor: AuthenticatedUser) {
    const orden = await this.loadEditable(id);

    const nota = await this.prisma.orderNote.create({
      data: {
        orderId: id,
        body: dto.body,
        visibility: dto.visibility ?? NoteVisibility.INTERNAL,
        minutesSpent: dto.minutesSpent,
        authorId: actor.id,
      },
      include: { author: { select: { id: true, fullName: true, role: true } } },
    });

    await this.audit.record({
      action: 'order.note_added',
      entity: 'ServiceOrder',
      entityId: id,
      summary:
        `Nota ${nota.visibility === NoteVisibility.CUSTOMER ? 'visible al cliente' : 'interna'} ` +
        `en la orden ${orden.orderNumber}`,
      after: { noteId: nota.id, visibility: nota.visibility },
      actorId: actor.id,
      actorEmail: actor.email,
      actorRole: actor.role,
    });

    return nota;
  }

  /** Cada quien borra sus propias notas; el administrador, cualquiera. */
  async removeNote(orderId: string, noteId: string, actor: AuthenticatedUser) {
    const nota = await this.prisma.orderNote.findUnique({
      where: { id: noteId },
      select: { id: true, orderId: true, authorId: true, deletedAt: true },
    });

    if (!nota || nota.deletedAt || nota.orderId !== orderId) {
      throw new NotFoundException('La nota no existe en esta orden');
    }

    if (actor.role !== UserRole.ADMIN && nota.authorId !== actor.id) {
      throw new ForbiddenException('Solo puedes eliminar las notas que escribiste');
    }

    await this.prisma.orderNote.update({
      where: { id: noteId },
      data: { deletedAt: new Date() },
    });

    await this.audit.record({
      action: 'order.note_deleted',
      entity: 'ServiceOrder',
      entityId: orderId,
      summary: 'Se eliminó una nota de la orden',
      actorId: actor.id,
      actorEmail: actor.email,
      actorRole: actor.role,
    });

    return { message: 'Nota eliminada' };
  }

  // ==================================================================
  //  Evidencias
  // ==================================================================

  async addEvidence(id: string, dto: CreateOrderEvidenceDto, actor: AuthenticatedUser) {
    const orden = await this.loadEditable(id);

    const evidencia = await this.prisma.orderEvidence.create({
      data: {
        orderId: id,
        kind: dto.kind,
        fileUrl: dto.fileUrl,
        fileName: dto.fileName,
        mimeType: dto.mimeType,
        sizeBytes: dto.sizeBytes,
        caption: dto.caption,
        isPublic: dto.isPublic ?? false,
        uploadedById: actor.id,
      },
      include: { uploadedBy: { select: { id: true, fullName: true } } },
    });

    await this.audit.record({
      action: 'order.evidence_added',
      entity: 'ServiceOrder',
      entityId: id,
      summary: `Evidencia (${dto.kind}) agregada a la orden ${orden.orderNumber}`,
      after: { evidenceId: evidencia.id, kind: dto.kind },
      actorId: actor.id,
      actorEmail: actor.email,
      actorRole: actor.role,
    });

    return evidencia;
  }

  async removeEvidence(orderId: string, evidenceId: string, actor: AuthenticatedUser) {
    const evidencia = await this.prisma.orderEvidence.findUnique({
      where: { id: evidenceId },
      select: { id: true, orderId: true, uploadedById: true, kind: true },
    });

    if (!evidencia || evidencia.orderId !== orderId) {
      throw new NotFoundException('La evidencia no existe en esta orden');
    }

    if (actor.role !== UserRole.ADMIN && evidencia.uploadedById !== actor.id) {
      throw new ForbiddenException('Solo puedes eliminar las evidencias que subiste');
    }

    await this.prisma.orderEvidence.delete({ where: { id: evidenceId } });

    await this.audit.record({
      action: 'order.evidence_deleted',
      entity: 'ServiceOrder',
      entityId: orderId,
      summary: `Se eliminó una evidencia (${evidencia.kind}) de la orden`,
      actorId: actor.id,
      actorEmail: actor.email,
      actorRole: actor.role,
    });

    return { message: 'Evidencia eliminada' };
  }

  // ==================================================================
  //  Componentes instalados
  // ==================================================================

  /**
   * Registra un componente instalado. Si viene del inventario, descuenta
   * existencia y deja el movimiento en el kardex, todo en la misma
   * transacción: no puede quedar una pieza cobrada sin descontar.
   */
  async addPart(id: string, dto: AddOrderPartDto, actor: AuthenticatedUser) {
    const orden = await this.prisma.serviceOrder.findUnique({
      where: { id },
      include: { customer: { select: { defaultPriceTier: true, fullName: true } } },
    });

    if (!orden || orden.deletedAt) throw new NotFoundException('La orden no existe');

    if (ESTADOS_SIN_CAMBIOS_DE_COMPONENTES.includes(orden.status)) {
      throw new ConflictException(
        `La orden ${orden.orderNumber} está ${ETIQUETAS_ESTADO[
          orden.status
        ].toLowerCase()}: ya no admite componentes nuevos.` +
          (orden.status === OrderStatus.COMPLETED
            ? ' Sus garantías ya se emitieron; para agregar uno, devuélvela a reparación.'
            : ''),
      );
    }

    if (!dto.inventoryItemId && !dto.description) {
      throw new BadRequestException(
        'Indica un artículo del inventario o escribe la descripción del componente',
      );
    }

    const cantidad = dto.quantity ?? 1;
    const tier = dto.priceTier ?? orden.customer.defaultPriceTier;

    const parte = await this.prisma.$transaction(async (tx) => {
      let descripcion = dto.description ?? '';
      let sku: string | undefined;
      let condicion = dto.condition ?? ItemCondition.NEW;
      let unitPrice = new Prisma.Decimal(dto.unitPrice ?? 0);
      let unitCost = new Prisma.Decimal(0);
      let mesesGarantia = dto.warrantyMonths ?? 0;
      let tieneGarantia = dto.hasWarranty ?? true;

      if (dto.inventoryItemId) {
        const articulo = await tx.inventoryItem.findUnique({
          where: { id: dto.inventoryItemId },
        });

        if (!articulo || articulo.deletedAt) {
          throw new NotFoundException('El artículo del inventario no existe');
        }

        const descontar = dto.deductStock !== false;

        if (descontar && articulo.stockQty < cantidad) {
          throw new BadRequestException(
            `No hay existencia suficiente de ${articulo.name} (${articulo.sku}). ` +
              `Disponible: ${articulo.stockQty}, se necesitan: ${cantidad}.`,
          );
        }

        // Los datos se congelan: si el catálogo cambia después, la orden
        // sigue mostrando lo que realmente se instaló y a qué precio.
        descripcion = dto.description ?? articulo.name;
        sku = articulo.sku;
        condicion = dto.condition ?? articulo.condition;
        unitCost = articulo.costPrice;
        mesesGarantia = dto.warrantyMonths ?? articulo.warrantyMonths;
        tieneGarantia = dto.hasWarranty ?? articulo.hasWarranty;

        const { unitPrice: precioResuelto } = this.money.resolveUnitPrice({
          item: articulo,
          tier,
          manualPrice: dto.unitPrice,
          actorRole: actor.role,
        });
        unitPrice = precioResuelto;

        if (descontar) {
          const nuevoSaldo = articulo.stockQty - cantidad;

          await tx.inventoryItem.update({
            where: { id: articulo.id },
            data: { stockQty: nuevoSaldo },
          });

          await tx.stockMovement.create({
            data: {
              itemId: articulo.id,
              type: StockMovementType.ORDER_OUT,
              quantity: cantidad,
              balanceAfter: nuevoSaldo,
              unitCost: articulo.costPrice,
              reference: orden.orderNumber,
              note: `Instalado en la orden ${orden.orderNumber}`,
              serialNumbers: dto.serialNumber
                ? ([dto.serialNumber] as Prisma.InputJsonValue)
                : undefined,
              orderId: id,
              userId: actor.id,
            },
          });
        }
      }

      const totales = this.money.lineTotals({ unitPrice, unitCost, quantity: cantidad });

      return tx.orderPart.create({
        data: {
          orderId: id,
          inventoryItemId: dto.inventoryItemId,
          description: descripcion,
          sku,
          serialNumber: dto.serialNumber,
          condition: condicion,
          quantity: cantidad,
          priceTier: tier,
          unitPrice: totales.unitPrice,
          unitCost: totales.unitCost,
          lineTotal: totales.lineTotal,
          hasWarranty: tieneGarantia,
          warrantyMonths: mesesGarantia,
          warrantyNote: dto.warrantyNote,
          addedById: actor.id,
        },
        include: { inventoryItem: { select: { id: true, sku: true, name: true } } },
      });
    });

    await this.recalculateTotals(id);

    await this.audit.record({
      action: 'order.part_added',
      entity: 'ServiceOrder',
      entityId: id,
      summary:
        `Se instaló ${cantidad} × ${parte.description}` +
        (parte.sku ? ` (${parte.sku})` : '') +
        ` en la orden ${orden.orderNumber} a ${parte.unitPrice.toFixed(2)} ` +
        `(${this.money.tierLabel(tier)})`,
      after: {
        partId: parte.id,
        description: parte.description,
        quantity: cantidad,
        unitPrice: parte.unitPrice.toFixed(2),
        priceTier: tier,
      },
      actorId: actor.id,
      actorEmail: actor.email,
      actorRole: actor.role,
    });

    return parte;
  }

  /** Quita un componente y devuelve la existencia al inventario. */
  async removePart(orderId: string, partId: string, actor: AuthenticatedUser) {
    const parte = await this.prisma.orderPart.findUnique({
      where: { id: partId },
      include: { order: { select: { id: true, orderNumber: true, status: true } } },
    });

    if (!parte || parte.orderId !== orderId) {
      throw new NotFoundException('El componente no existe en esta orden');
    }

    if (ESTADOS_SIN_CAMBIOS_DE_COMPONENTES.includes(parte.order.status)) {
      throw new ConflictException(
        parte.order.status === OrderStatus.COMPLETED
          ? 'La orden ya está completada y sus garantías emitidas: para quitar un ' +
              'componente, devuélvela a reparación.'
          : 'No se pueden quitar componentes de una orden entregada o cancelada',
      );
    }

    await this.prisma.$transaction(async (tx) => {
      if (parte.inventoryItemId) {
        const articulo = await tx.inventoryItem.findUnique({
          where: { id: parte.inventoryItemId },
          select: { stockQty: true },
        });

        if (articulo) {
          const nuevoSaldo = articulo.stockQty + parte.quantity;

          await tx.inventoryItem.update({
            where: { id: parte.inventoryItemId },
            data: { stockQty: nuevoSaldo },
          });

          await tx.stockMovement.create({
            data: {
              itemId: parte.inventoryItemId,
              type: StockMovementType.RETURN_IN,
              quantity: parte.quantity,
              balanceAfter: nuevoSaldo,
              reference: parte.order.orderNumber,
              note: `Se retiró de la orden ${parte.order.orderNumber}`,
              orderId: orderId,
              userId: actor.id,
            },
          });
        }
      }

      await tx.orderPart.delete({ where: { id: partId } });
    });

    await this.recalculateTotals(orderId);

    await this.audit.record({
      action: 'order.part_removed',
      entity: 'ServiceOrder',
      entityId: orderId,
      summary:
        `Se retiró ${parte.quantity} × ${parte.description} de la orden ` +
        `${parte.order.orderNumber} y volvió al inventario`,
      before: { partId, description: parte.description, quantity: parte.quantity },
      actorId: actor.id,
      actorEmail: actor.email,
      actorRole: actor.role,
    });

    return { message: 'Componente retirado y existencia devuelta al inventario' };
  }

  // ==================================================================
  //  Baja
  // ==================================================================

  async remove(id: string, actor: AuthenticatedUser) {
    const orden = await this.prisma.serviceOrder.findUnique({
      where: { id },
      select: { id: true, orderNumber: true, status: true, deletedAt: true },
    });

    if (!orden || orden.deletedAt) throw new NotFoundException('La orden no existe');

    if (!ESTADOS_CERRADOS.includes(orden.status)) {
      throw new ConflictException(
        `La orden ${orden.orderNumber} está en curso. Cancélala con su motivo en ` +
          `lugar de eliminarla, para que quede el registro de por qué no se hizo.`,
      );
    }

    await this.prisma.serviceOrder.update({
      where: { id },
      data: { deletedAt: new Date() },
    });

    void this.search.removeOrder(id);

    await this.audit.record({
      action: 'order.deleted',
      entity: 'ServiceOrder',
      entityId: id,
      summary: `${actor.email} archivó la orden ${orden.orderNumber}`,
      before: orden,
      actorId: actor.id,
      actorEmail: actor.email,
      actorRole: actor.role,
    });

    return { message: `Orden ${orden.orderNumber} archivada` };
  }

  // ==================================================================
  //  Internos
  // ==================================================================

  /** Recalcula el total a cobrar sumando los componentes y la mano de obra. */
  private async recalculateTotals(orderId: string): Promise<void> {
    const orden = await this.prisma.serviceOrder.findUnique({
      where: { id: orderId },
      select: {
        laborCost: true,
        discount: true,
        parts: { select: { lineTotal: true } },
      },
    });

    if (!orden) return;

    const partsCost = orden.parts.reduce(
      (acc, p) => acc.add(p.lineTotal),
      new Prisma.Decimal(0),
    );

    const total = this.money.round(
      Prisma.Decimal.max(
        partsCost.add(orden.laborCost).sub(orden.discount),
        new Prisma.Decimal(0),
      ),
    );

    await this.prisma.serviceOrder.update({
      where: { id: orderId },
      data: { partsCost: this.money.round(partsCost), totalCost: total },
    });
  }

  /** Carga la orden comprobando que siga abierta a modificaciones. */
  private async loadEditable(id: string) {
    const orden = await this.prisma.serviceOrder.findUnique({ where: { id } });

    if (!orden || orden.deletedAt) throw new NotFoundException('La orden no existe');

    if (ESTADOS_CERRADOS.includes(orden.status)) {
      throw new ConflictException(
        `La orden ${orden.orderNumber} está ${ETIQUETAS_ESTADO[
          orden.status
        ].toLowerCase()} y ya no se puede modificar. Si hay trabajo nuevo, abre otra orden.`,
      );
    }

    return orden;
  }

  private assertTransition(desde: OrderStatus, hacia: OrderStatus): void {
    const permitidos = TRANSICIONES_PERMITIDAS[desde] ?? [];

    if (!permitidos.includes(hacia)) {
      const opciones = permitidos.map((e) => ETIQUETAS_ESTADO[e]).join(', ');

      throw new BadRequestException(
        `No se puede pasar de "${ETIQUETAS_ESTADO[desde]}" a "${ETIQUETAS_ESTADO[hacia]}". ` +
          (opciones
            ? `Desde este estado solo se puede ir a: ${opciones}.`
            : `Este estado es final.`),
      );
    }
  }

  /**
   * Regla central del taller: no se cierra una orden sin responsable.
   * Si no hay alguien a cargo, no hay a quién preguntarle qué se hizo.
   */
  private assertHasResponsible(
    estado: OrderStatus,
    assignedToId: string | null,
    orderNumber: string,
  ): void {
    if (!ESTADOS_QUE_EXIGEN_RESPONSABLE.includes(estado)) return;

    if (!assignedToId) {
      throw new BadRequestException(
        `La orden ${orderNumber} no tiene técnico responsable, así que no se puede ` +
          `marcar como "${ETIQUETAS_ESTADO[estado]}". Asigna primero un responsable ` +
          `(un técnico puede tomarla él mismo).`,
      );
    }
  }

  private async assertAssignable(userId: string): Promise<void> {
    const usuario = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        fullName: true,
        isActive: true,
        deletedAt: true,
        emailVerifiedAt: true,
      },
    });

    if (!usuario || usuario.deletedAt) {
      throw new NotFoundException('El usuario indicado como responsable no existe');
    }

    if (!usuario.isActive || !usuario.emailVerifiedAt) {
      throw new BadRequestException(
        `${usuario.fullName} no puede recibir órdenes: su cuenta está inactiva o ` +
          `pendiente de confirmar el correo.`,
      );
    }
  }

  private esEstadoDeTrabajo(estado: OrderStatus): boolean {
    const enBanco: OrderStatus[] = [
      OrderStatus.DIAGNOSING,
      OrderStatus.IN_REPAIR,
      OrderStatus.MAINTENANCE,
      OrderStatus.TESTING,
    ];

    return enBanco.includes(estado);
  }

  /**
   * Resumen para el tablero público: sin nombres, teléfonos ni correos.
   * Se recorta el problema reportado a una frase corta.
   */
  private buildPublicDescription(problema: string): string {
    const limpio = problema
      .replace(/\s+/g, ' ')
      // Se eliminan correos y secuencias largas de dígitos que podrían
      // ser teléfonos o documentos colados en la descripción.
      .replace(/[\w.+-]+@[\w-]+\.[\w.]+/g, '')
      .replace(/\b\d{7,}\b/g, '')
      .trim();

    return limpio.length > 180 ? `${limpio.slice(0, 177)}…` : limpio;
  }

  private buildTrackingUrl(publicToken: string): string {
    const base = this.config.get<string>(
      'app.publicTrackingUrl',
      'http://localhost:5173/seguimiento',
    );
    return `${base}/${this.crypto.signPublicLink(publicToken)}`;
  }

  private describeEquipment(
    equipo?: { type?: string; brand?: string | null; model?: string | null } | null,
  ): string | undefined {
    if (!equipo) return undefined;
    const partes = [equipo.brand, equipo.model].filter(Boolean).join(' ');
    return partes || equipo.type;
  }

  // ------------------------------------------------------------------
  //  Presentación
  // ------------------------------------------------------------------

  private presentListItem(
    orden: Prisma.ServiceOrderGetPayload<{
      include: {
        customer: {
          select: { id: true; code: true; fullName: true; phone: true; type: true };
        };
        equipment: {
          select: { id: true; type: true; brand: true; model: true; serialNumber: true };
        };
        assignedTo: { select: { id: true; fullName: true } };
        _count: { select: { parts: true; notes: true; evidences: true } };
      };
    }>,
    role: UserRole,
  ) {
    const abierta = !ESTADOS_CERRADOS.includes(orden.status);

    return {
      ...orden,
      statusLabel: ETIQUETAS_ESTADO[orden.status],
      totalCost: this.money.toNumber(orden.totalCost),
      isOverdue: abierta && !!orden.promisedAt && orden.promisedAt < new Date(),
      // El técnico no necesita el teléfono del cliente en el listado
      // general; lo ve en la orden que está trabajando.
      customer:
        role === UserRole.ADMIN
          ? orden.customer
          : { ...orden.customer, phone: undefined },
    };
  }

  /**
   * Detalle de la orden.
   *
   * El técnico ve todo lo necesario para trabajar —incluido el teléfono
   * del cliente para avisarle— pero no el documento de identidad, la
   * dirección, las notas comerciales ni los costos internos.
   */
  private presentDetail(
    orden: Prisma.ServiceOrderGetPayload<{
      include: {
        customer: true;
        equipment: true;
        assignedTo: { select: { id: true; fullName: true; email: true; role: true } };
        createdBy: { select: { id: true; fullName: true } };
        notes: {
          include: { author: { select: { id: true; fullName: true; role: true } } };
        };
        evidences: { include: { uploadedBy: { select: { id: true; fullName: true } } } };
        parts: {
          include: {
            addedBy: { select: { id: true; fullName: true } };
            inventoryItem: {
              select: { id: true; sku: true; name: true; stockQty: true };
            };
          };
        };
        statusHistory: {
          include: { changedBy: { select: { id: true; fullName: true } } };
        };
        warranties: true;
      };
    }>,
    actor: AuthenticatedUser,
  ) {
    const esAdmin = actor.role === UserRole.ADMIN;
    const abierta = !ESTADOS_CERRADOS.includes(orden.status);

    const cliente = esAdmin
      ? orden.customer
      : {
          id: orden.customer.id,
          code: orden.customer.code,
          fullName: orden.customer.fullName,
          type: orden.customer.type,
          phone: orden.customer.phone,
          city: orden.customer.city,
        };

    return {
      id: orden.id,
      orderNumber: orden.orderNumber,
      status: orden.status,
      statusLabel: ETIQUETAS_ESTADO[orden.status],
      priority: orden.priority,
      serviceKind: orden.serviceKind,

      customer: cliente,
      equipment: orden.equipment,
      assignedTo: orden.assignedTo,
      assignedAt: orden.assignedAt,
      createdBy: orden.createdBy,

      reportedProblem: orden.reportedProblem,
      publicDescription: orden.publicDescription,
      intakeAccessories: orden.intakeAccessories,
      intakeCondition: orden.intakeCondition,
      customerNotes: orden.customerNotes,
      hasBackup: orden.hasBackup,
      // La clave de desbloqueo se descifra solo para el personal que
      // trabaja la orden, y nunca sale en los listados.
      accessCredentials: orden.accessCredentials
        ? this.crypto.decrypt(orden.accessCredentials)
        : null,

      diagnosis: orden.diagnosis,
      solution: orden.solution,
      recommendations: orden.recommendations,

      // Importes: el técnico ve lo que se cobra, no el costo ni el margen.
      laborCost: this.money.toNumber(orden.laborCost),
      partsCost: this.money.toNumber(orden.partsCost),
      discount: this.money.toNumber(orden.discount),
      totalCost: this.money.toNumber(orden.totalCost),
      currency: orden.currency,
      isPaid: orden.isPaid,
      paymentMethod: orden.paymentMethod,
      ...(esAdmin
        ? {
            partsInternalCost: this.money.toNumber(
              orden.parts.reduce(
                (acc, p) => acc.add(p.unitCost.mul(p.quantity)),
                new Prisma.Decimal(0),
              ),
            ),
          }
        : {}),

      serviceWarrantyDays: orden.serviceWarrantyDays,
      receivedAt: orden.receivedAt,
      promisedAt: orden.promisedAt,
      startedAt: orden.startedAt,
      completedAt: orden.completedAt,
      deliveredAt: orden.deliveredAt,
      deliveredToName: orden.deliveredToName,
      cancelledAt: orden.cancelledAt,
      cancelReason: orden.cancelReason,
      isOverdue: abierta && !!orden.promisedAt && orden.promisedAt < new Date(),

      notes: orden.notes,
      evidences: orden.evidences,
      parts: orden.parts.map((p) => ({
        id: p.id,
        description: p.description,
        sku: p.sku,
        serialNumber: p.serialNumber,
        condition: p.condition,
        quantity: p.quantity,
        priceTier: p.priceTier,
        unitPrice: this.money.toNumber(p.unitPrice),
        lineTotal: this.money.toNumber(p.lineTotal),
        hasWarranty: p.hasWarranty,
        warrantyMonths: p.warrantyMonths,
        warrantyNote: p.warrantyNote,
        addedBy: p.addedBy,
        inventoryItem: p.inventoryItem,
        createdAt: p.createdAt,
        ...(esAdmin ? { unitCost: this.money.toNumber(p.unitCost) } : {}),
      })),
      statusHistory: orden.statusHistory.map((h) => ({
        ...h,
        fromLabel: h.fromStatus ? ETIQUETAS_ESTADO[h.fromStatus] : null,
        toLabel: ETIQUETAS_ESTADO[h.toStatus],
      })),
      warranties: orden.warranties,

      trackingUrl: esAdmin ? this.buildTrackingUrl(orden.publicToken) : undefined,
      createdAt: orden.createdAt,
      updatedAt: orden.updatedAt,
    };
  }

  private endOfDay(value: string): Date {
    const fecha = new Date(value);
    if (/^\d{4}-\d{2}-\d{2}$/.test(value)) fecha.setHours(23, 59, 59, 999);
    return fecha;
  }
}
