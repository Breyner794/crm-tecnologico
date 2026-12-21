import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NoteVisibility, OrderStatus, Prisma } from '@prisma/client';

import { PrismaService } from '../../prisma/prisma.service';
import { CryptoService } from '../../common/services/crypto.service';
import { MoneyService } from '../../common/services/money.service';
import {
  ESTADOS_EN_TABLERO,
  ETIQUETAS_EQUIPO,
  ETIQUETAS_ESTADO,
  ETIQUETAS_ESTADO_PUBLICAS,
} from '../orders/orders.constants';

/**
 * Lo que ve el mundo exterior, sin autenticación.
 *
 * Son dos cosas distintas y conviene no confundirlas:
 *
 *  1. El enlace de seguimiento del cliente: firmado y ligado a una sola
 *     orden. Quien lo tiene ve el avance de *su* equipo, con las notas
 *     que el taller marcó como visibles.
 *
 *  2. El tablero de pendientes para la pantalla del local: muestra
 *     número de orden, una descripción del problema y el estado. Sin
 *     nombres, sin teléfonos, sin correos. La idea es que quien espera
 *     entienda que hay cola, guiándose por su número de orden.
 */
@Injectable()
export class PublicService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly crypto: CryptoService,
    private readonly money: MoneyService,
    private readonly config: ConfigService,
  ) {}

  // ==================================================================
  //  Seguimiento del cliente
  // ==================================================================

  /**
   * Resuelve el enlace firmado. La firma HMAC se comprueba antes de
   * tocar la base de datos: un token inventado se rechaza sin consultar.
   */
  async trackBySignedToken(signedToken: string) {
    const token = this.crypto.verifyPublicLink(signedToken);

    if (!token) {
      throw new BadRequestException(
        'El enlace no es válido o fue alterado. Pide uno nuevo en el taller, o ' +
          'consulta con tu número de orden.',
      );
    }

    const orden = await this.prisma.serviceOrder.findUnique({
      where: { publicToken: token },
      include: {
        equipment: {
          select: { type: true, brand: true, model: true, serialNumber: true },
        },
        notes: {
          where: { visibility: NoteVisibility.CUSTOMER, deletedAt: null },
          orderBy: { createdAt: 'desc' },
          select: { body: true, createdAt: true },
        },
        evidences: {
          where: { isPublic: true },
          orderBy: { createdAt: 'asc' },
          select: { kind: true, fileUrl: true, thumbnailUrl: true, caption: true },
        },
        statusHistory: {
          orderBy: { createdAt: 'asc' },
          select: { toStatus: true, createdAt: true, warrantyCaseId: true },
        },
        // Ramas de garantía. El motivo interno no se publica.
        warrantyCases: {
          orderBy: { sequence: 'asc' },
          select: {
            id: true,
            sequence: true,
            status: true,
            openedAt: true,
            resolvedAt: true,
            solution: true,
            recommendations: true,
            surchargePaid: true,
          },
        },
        parts: {
          select: {
            description: true,
            quantity: true,
            condition: true,
            hasWarranty: true,
            warrantyMonths: true,
            // El precio que se le cobra, nunca `unitCost`: ese es lo
            // que le costó al taller y no sale de aquí.
            unitPrice: true,
            lineTotal: true,
            id: true,
            warrantyCaseId: true,
            replacesPartId: true,
          },
          orderBy: { createdAt: 'asc' },
        },
        warranties: {
          select: {
            code: true,
            itemName: true,
            status: true,
            months: true,
            startsAt: true,
            endsAt: true,
          },
        },
      },
    });

    if (!orden || orden.deletedAt) {
      throw new NotFoundException('No encontramos la orden asociada a este enlace');
    }

    return this.presentForCustomer(orden);
  }

  /**
   * Consulta alternativa para quien perdió el enlace: número de orden
   * más un dato que solo el titular conoce (teléfono o documento).
   *
   * La doble comprobación evita que alguien pruebe números de orden
   * secuenciales y lea las órdenes de otras personas.
   */
  async trackByOrderNumber(orderNumber: string, verification: string) {
    const numero = orderNumber.trim().toUpperCase();
    const dato = verification.trim();

    if (!numero || dato.length < 4) {
      throw new BadRequestException(
        'Escribe tu número de orden y tu teléfono o documento para verificar',
      );
    }

    const orden = await this.prisma.serviceOrder.findUnique({
      where: { orderNumber: numero },
      include: {
        customer: { select: { phone: true, altPhone: true, documentId: true } },
        equipment: {
          select: { type: true, brand: true, model: true, serialNumber: true },
        },
        notes: {
          where: { visibility: NoteVisibility.CUSTOMER, deletedAt: null },
          orderBy: { createdAt: 'desc' },
          select: { body: true, createdAt: true },
        },
        evidences: {
          where: { isPublic: true },
          orderBy: { createdAt: 'asc' },
          select: { kind: true, fileUrl: true, thumbnailUrl: true, caption: true },
        },
        statusHistory: {
          orderBy: { createdAt: 'asc' },
          select: { toStatus: true, createdAt: true, warrantyCaseId: true },
        },
        // Ramas de garantía. El motivo interno no se publica.
        warrantyCases: {
          orderBy: { sequence: 'asc' },
          select: {
            id: true,
            sequence: true,
            status: true,
            openedAt: true,
            resolvedAt: true,
            solution: true,
            recommendations: true,
            surchargePaid: true,
          },
        },
        parts: {
          select: {
            description: true,
            quantity: true,
            condition: true,
            hasWarranty: true,
            warrantyMonths: true,
            // El precio que se le cobra, nunca `unitCost`: ese es lo
            // que le costó al taller y no sale de aquí.
            unitPrice: true,
            lineTotal: true,
            id: true,
            warrantyCaseId: true,
            replacesPartId: true,
          },
          orderBy: { createdAt: 'asc' },
        },
        warranties: {
          select: {
            code: true,
            itemName: true,
            status: true,
            months: true,
            startsAt: true,
            endsAt: true,
          },
        },
      },
    });

    // Mensaje idéntico si la orden no existe o el dato no coincide: no
    // se confirma la existencia de un número de orden ajeno.
    const errorGenerico = new NotFoundException(
      'No encontramos una orden con esos datos. Revisa el número de orden y el ' +
        'teléfono o documento con el que la registraste.',
    );

    if (!orden || orden.deletedAt) throw errorGenerico;

    // Se comparan solo los últimos dígitos: así basta con recordar el
    // final del teléfono, sin exponer el dato completo.
    const candidatos = [
      orden.customer.phone,
      orden.customer.altPhone,
      orden.customer.documentId,
    ].filter((v): v is string => !!v);

    const coincide = candidatos.some((valor) => {
      const limpio = valor.replace(/\D/g, '');
      const entrada = dato.replace(/\D/g, '');

      if (entrada.length >= 4 && limpio.length >= 4) {
        return limpio.endsWith(entrada) || limpio === entrada;
      }

      return valor.toLowerCase() === dato.toLowerCase();
    });

    if (!coincide) throw errorGenerico;

    return this.presentForCustomer(orden);
  }

  // ==================================================================
  //  Tablero de pendientes para la pantalla del local
  // ==================================================================

  /**
   * Órdenes en curso sin ningún dato identificable del cliente. Solo el
   * número de orden, la descripción del problema y el estado.
   */
  async getPendingBoard(params: { status?: OrderStatus[]; limit?: number }) {
    const estados =
      params.status?.filter((e) => ESTADOS_EN_TABLERO.includes(e)) ?? ESTADOS_EN_TABLERO;

    const where: Prisma.ServiceOrderWhereInput = {
      deletedAt: null,
      status: { in: estados },
    };

    const [ordenes, porEstado] = await Promise.all([
      this.prisma.serviceOrder.findMany({
        where,
        // El orden refleja la cola real del taller: lo urgente primero,
        // y dentro de cada prioridad, lo que llegó antes.
        orderBy: [{ priority: 'desc' }, { receivedAt: 'asc' }],
        take: params.limit ?? 100,
        select: {
          // Deliberadamente NO se seleccionan customer ni equipment:
          // no debe haber forma de que un dato personal llegue aquí.
          orderNumber: true,
          publicDescription: true,
          reportedProblem: true,
          status: true,
          priority: true,
          serviceKind: true,
          receivedAt: true,
          promisedAt: true,
        },
      }),
      this.prisma.serviceOrder.groupBy({
        by: ['status'],
        where,
        _count: { _all: true },
        orderBy: { status: 'asc' },
      }),
    ]);

    return {
      generatedAt: new Date(),
      companyName: this.config.get<string>('company.name', ''),
      counts: porEstado.map((e) => ({
        status: e.status,
        label: ETIQUETAS_ESTADO[e.status],
        publicLabel: ETIQUETAS_ESTADO_PUBLICAS[e.status],
        count: e._count._all,
      })),
      total: ordenes.length,
      orders: ordenes.map((o) => ({
        orderNumber: o.orderNumber,
        // Si no se escribió un resumen público, se recorta el problema
        // reportado antes de publicarlo.
        description: o.publicDescription ?? this.sanitizeDescription(o.reportedProblem),
        status: o.status,
        statusLabel: ETIQUETAS_ESTADO_PUBLICAS[o.status],
        priority: o.priority,
        serviceKind: o.serviceKind,
        receivedAt: o.receivedAt,
        // Días en el taller: ayuda a entender la cola sin dar fechas
        // comprometidas que luego se incumplan.
        daysInShop: Math.max(
          0,
          Math.floor((Date.now() - o.receivedAt.getTime()) / 86400000),
        ),
      })),
    };
  }

  /** Datos del taller que pueden mostrarse sin iniciar sesión. */
  async getPublicInfo() {
    const ajustes = await this.prisma.setting.findMany({ where: { isPublic: true } });

    return {
      companyName: this.config.get<string>('company.name', ''),
      phone: this.config.get<string>('company.phone', ''),
      email: this.config.get<string>('company.email', ''),
      address: this.config.get<string>('company.address', ''),
      settings: Object.fromEntries(ajustes.map((a) => [a.key, a.value])),
    };
  }

  // ==================================================================
  //  Presentación
  // ==================================================================

  /**
   * Vista de la orden para el cliente.
   *
   * Lo que se entrega: estado y su explicación, equipo, fechas, qué se
   * hizo, recomendaciones, componentes instalados con su garantía y el
   * total a pagar.
   *
   * Lo que nunca sale: diagnóstico interno crudo, notas internas,
   * costos del taller, márgenes, el técnico asignado, la clave de
   * desbloqueo y los datos de otros clientes.
   */
  private async presentForCustomer(orden: {
    orderNumber: string;
    status: OrderStatus;
    serviceKind: string;
    reportedProblem: string;
    publicDescription: string | null;
    solution: string | null;
    recommendations: string | null;
    intakeAccessories: unknown;
    intakeCondition: string | null;
    customerNotes: string | null;
    laborCost: Prisma.Decimal;
    partsCost: Prisma.Decimal;
    discount: Prisma.Decimal;
    totalCost: Prisma.Decimal;
    currency: string;
    isPaid: boolean;
    serviceWarrantyDays: number;
    receivedAt: Date;
    promisedAt: Date | null;
    completedAt: Date | null;
    deliveredAt: Date | null;
    cancelledAt: Date | null;
    equipment: {
      type: string;
      brand: string | null;
      model: string | null;
      serialNumber: string | null;
    } | null;
    notes: Array<{ body: string; createdAt: Date }>;
    evidences: Array<{
      kind: string;
      fileUrl: string;
      thumbnailUrl: string | null;
      caption: string | null;
    }>;
    statusHistory: Array<{
      toStatus: OrderStatus;
      createdAt: Date;
      warrantyCaseId: string | null;
    }>;
    warrantyCases: Array<{
      id: string;
      sequence: number;
      status: string;
      openedAt: Date;
      resolvedAt: Date | null;
      solution: string | null;
      recommendations: string | null;
      surchargePaid: boolean | null;
    }>;
    parts: Array<{
      description: string;
      quantity: number;
      condition: string;
      hasWarranty: boolean;
      warrantyMonths: number;
      unitPrice: Prisma.Decimal;
      lineTotal: Prisma.Decimal;
      id: string;
      warrantyCaseId: string | null;
      replacesPartId: string | null;
    }>;
    warranties: Array<{
      code: string;
      itemName: string;
      status: string;
      months: number;
      startsAt: Date;
      endsAt: Date | null;
    }>;
  }) {
    return {
      orderNumber: orden.orderNumber,
      status: orden.status,
      statusLabel: ETIQUETAS_ESTADO_PUBLICAS[orden.status],
      serviceKind: orden.serviceKind,

      equipment: orden.equipment
        ? {
            type: orden.equipment.type,
            typeLabel: ETIQUETAS_EQUIPO[orden.equipment.type] ?? orden.equipment.type,
            brand: orden.equipment.brand,
            model: orden.equipment.model,
            // El cliente reconoce su equipo por el serial: es el dato
            // que permite verificar que se le devuelve el mismo que dejó.
            serialNumber: orden.equipment.serialNumber,
            label:
              [orden.equipment.brand, orden.equipment.model].filter(Boolean).join(' ') ||
              ETIQUETAS_EQUIPO[orden.equipment.type] ||
              orden.equipment.type,
          }
        : null,

      // Lo que el cliente declaró al dejar el equipo, para que pueda
      // verificar que se registró bien.
      reportedProblem: orden.reportedProblem,
      intakeCondition: orden.intakeCondition,
      intakeAccessories: orden.intakeAccessories,
      customerNotes: orden.customerNotes,

      // Resultado del trabajo. El diagnóstico interno no se publica.
      solution: orden.solution,
      recommendations: orden.recommendations,

      // Desglose del cobro. El taller no es responsable de IVA, así que
      // no hay línea de impuesto: lo que se suma es mano de obra más
      // repuestos, menos el descuento aplicado.
      laborCost: this.money.toNumber(orden.laborCost),
      partsCost: this.money.toNumber(orden.partsCost),
      discount: this.money.toNumber(orden.discount),
      total: this.money.toNumber(orden.totalCost),
      currency: orden.currency,
      isPaid: orden.isPaid,
      serviceWarrantyDays: orden.serviceWarrantyDays,

      receivedAt: orden.receivedAt,
      promisedAt: orden.promisedAt,
      completedAt: orden.completedAt,
      deliveredAt: orden.deliveredAt,
      cancelledAt: orden.cancelledAt,

      updates: orden.notes.map((n) => ({ message: n.body, at: n.createdAt })),
      photos: orden.evidences,

      // Trabajo original. Lo de cada garantía va en su propia rama.
      timeline: orden.statusHistory
        .filter((h) => !h.warrantyCaseId)
        .map((h) => ({
          status: h.toStatus,
          label: ETIQUETAS_ESTADO_PUBLICAS[h.toStatus],
          at: h.createdAt,
        })),

      warrantyBranches: orden.warrantyCases.map((c) => ({
        sequence: c.sequence,
        isOpen: c.status === 'OPEN',
        openedAt: c.openedAt,
        resolvedAt: c.resolvedAt,
        solution: c.solution,
        recommendations: c.recommendations,
        // Lo que el cliente paga de más en esta garantía y si ya lo pagó.
        surchargeTotal: this.money.toNumber(
          orden.parts
            .filter((p) => p.warrantyCaseId === c.id)
            .reduce((suma, p) => suma.add(p.lineTotal), new Prisma.Decimal(0)),
        ),
        surchargePaid: c.surchargePaid === true,
        timeline: orden.statusHistory
          .filter((h) => h.warrantyCaseId === c.id)
          .map((h, indice) => ({
            status: h.toStatus,
            // El primer movimiento es el reingreso: se nombra así.
            label:
              indice === 0
                ? 'Reingreso por garantía — en revisión'
                : ETIQUETAS_ESTADO_PUBLICAS[h.toStatus],
            at: h.createdAt,
          })),
      })),

      // Los ids internos no salen: cada pieza se identifica por su
      // posición, y un reemplazo apunta a la posición de la que sustituye.
      installedParts: orden.parts.map((p) => {
        const sustituida = p.replacesPartId
          ? orden.parts.findIndex((otra) => otra.id === p.replacesPartId)
          : -1;
        const caso = p.warrantyCaseId
          ? orden.warrantyCases.find((c) => c.id === p.warrantyCaseId)
          : undefined;

        return {
          ref: orden.parts.indexOf(p),
          description: p.description,
          quantity: p.quantity,
          condition: p.condition,
          hasWarranty: p.hasWarranty,
          warrantyMonths: p.warrantyMonths,
          unitPrice: this.money.toNumber(p.unitPrice),
          lineTotal: this.money.toNumber(p.lineTotal),
          isWarrantyReplacement: !!p.warrantyCaseId,
          warrantySequence: caso?.sequence ?? null,
          replacesRef: sustituida >= 0 ? sustituida : null,
        };
      }),

      warranties: orden.warranties.map((w) => ({
        code: w.code,
        itemName: w.itemName,
        status: w.status,
        months: w.months,
        startsAt: w.startsAt,
        endsAt: w.endsAt,
        isValid: w.status === 'ACTIVE' && (!w.endsAt || w.endsAt >= new Date()),
      })),

      companyName: this.config.get<string>('company.name', ''),
      companyPhone: this.config.get<string>('company.phone', ''),
      companyAddress: this.config.get<string>('company.address', ''),
      // WhatsApp y horario se editan desde el panel: cambian más a
      // menudo que el resto de datos de la empresa, que viven en el
      // entorno del servidor y exigen un despliegue.
      companyWhatsapp: await this.ajustePublico('taller.whatsapp'),
      companySchedule: await this.ajustePublico('taller.horarios'),
    };
  }

  /** Texto de un ajuste marcado como público; cadena vacía si no está. */
  private async ajustePublico(key: string): Promise<string> {
    const ajuste = await this.prisma.setting.findUnique({ where: { key } });

    if (!ajuste || !ajuste.isPublic) return '';

    return typeof ajuste.value === 'string' ? ajuste.value : '';
  }

  /**
   * Recorta y limpia el texto que se publica en el tablero. Quita
   * correos y secuencias largas de dígitos que podrían ser teléfonos o
   * documentos escritos por error dentro de la descripción del problema.
   */
  private sanitizeDescription(texto: string): string {
    const limpio = texto
      .replace(/\s+/g, ' ')
      .replace(/[\w.+-]+@[\w-]+\.[\w.]+/g, '')
      .replace(/\b\d{7,}\b/g, '')
      .trim();

    return limpio.length > 160 ? `${limpio.slice(0, 157)}…` : limpio;
  }
}
