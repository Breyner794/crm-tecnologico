import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
  OnModuleInit,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DocumentTemplate, TemplateChannel, TemplateKind } from '@prisma/client';

import { PrismaService } from '../../prisma/prisma.service';
import { CryptoService } from '../../common/services/crypto.service';
import type { AuthenticatedUser } from '../../common/decorators';
import { AuditService } from '../audit/audit.service';
import { MailService } from '../mail/mail.service';
import {
  ETIQUETAS_ESTADO,
  ETIQUETAS_PRIORIDAD,
  ETIQUETAS_TIPO_SERVICIO,
} from '../orders/orders.constants';
import {
  CreateTemplateDto,
  PreviewTemplateDto,
  QueryTemplatesDto,
  SendTemplateEmailDto,
  UpdateTemplateDto,
} from './dto/template.dto';
import {
  MARCADORES_POR_TIPO,
  PLANTILLAS_POR_DEFECTO,
  datosDeEjemplo,
} from './templates.defaults';

/** Resultado de sustituir los marcadores de una plantilla. */
export interface TextoRenderizado {
  key: string;
  subject?: string;
  body: string;
  footerNote?: string;
  /** Marcadores que la plantilla pide y los datos no traen. */
  missingMarkers: string[];
}

const ETIQUETAS_PAGO: Record<string, string> = {
  CASH: 'Efectivo',
  TRANSFER: 'Transferencia',
  CARD: 'Tarjeta',
  CREDIT: 'Crédito',
  MIXED: 'Mixto',
  OTHER: 'Otro',
};

const ETIQUETAS_EQUIPO: Record<string, string> = {
  LAPTOP: 'Portátil',
  DESKTOP: 'Equipo de escritorio',
  ALL_IN_ONE: 'Todo en uno',
  SERVER: 'Servidor',
  PRINTER: 'Impresora',
  MONITOR: 'Monitor',
  PHONE: 'Teléfono',
  TABLET: 'Tableta',
  CONSOLE: 'Consola',
  NETWORK_DEVICE: 'Equipo de red',
  PERIPHERAL: 'Periférico',
  OTHER: 'Otro',
};

/**
 * Plantillas de los textos que el taller envía o imprime.
 *
 * Antes vivían repartidos entre los ajustes y los literales del código,
 * así que cambiar una frase obligaba a desplegar. Ahora el
 * administrador los edita desde el panel y los marcadores
 * `{{cliente.nombre}}` se sustituyen al renderizar.
 *
 * Regla de oro: nada de esto puede tumbar una operación. Un marcador
 * desconocido queda vacío y se registra, y si no hay plantilla activa
 * quien la pide usa su texto de respaldo.
 */
@Injectable()
export class TemplatesService implements OnModuleInit {
  private readonly logger = new Logger(TemplatesService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly config: ConfigService,
    private readonly crypto: CryptoService,
    private readonly mail: MailService,
  ) {}

  /**
   * Las plantillas de fábrica se aseguran al arrancar: así una
   * instalación que ya existía gana los textos nuevos sin volver a
   * ejecutar la semilla. Si la base de datos no responde, el arranque
   * continúa: sin plantillas todo sigue funcionando con los respaldos.
   */
  async onModuleInit(): Promise<void> {
    try {
      const creadas = await this.ensureDefaults();
      if (creadas > 0) {
        this.logger.log(`${creadas} plantilla(s) de fábrica creada(s)`);
      }
    } catch (error) {
      this.logger.warn(
        `No se pudieron asegurar las plantillas de fábrica: ${
          error instanceof Error ? error.message : error
        }`,
      );
    }
  }

  /** Crea las plantillas de fábrica que falten, sin tocar lo editado. */
  async ensureDefaults(): Promise<number> {
    let creadas = 0;

    for (const plantilla of PLANTILLAS_POR_DEFECTO) {
      const existente = await this.prisma.documentTemplate.findUnique({
        where: { key: plantilla.key },
        select: { key: true },
      });

      if (existente) continue;

      await this.prisma.documentTemplate.create({
        data: { ...plantilla, isDefault: true },
      });
      creadas += 1;
    }

    return creadas;
  }

  // ==================================================================
  //  Consulta
  // ==================================================================

  async findAll(query: QueryTemplatesDto): Promise<DocumentTemplate[]> {
    return this.prisma.documentTemplate.findMany({
      where: {
        channel: query.channel,
        kind: query.kind,
      },
      orderBy: [{ channel: 'asc' }, { kind: 'asc' }, { name: 'asc' }],
      include: { updatedBy: { select: { fullName: true } } },
    });
  }

  async findByKey(key: string): Promise<DocumentTemplate> {
    const plantilla = await this.prisma.documentTemplate.findUnique({
      where: { key },
      include: { updatedBy: { select: { fullName: true } } },
    });

    if (!plantilla) throw new NotFoundException(`La plantilla "${key}" no existe`);

    return plantilla;
  }

  /** Marcadores que tiene sentido ofrecer, agrupados por origen. */
  markers(kind?: TemplateKind) {
    if (kind) {
      const grupos = MARCADORES_POR_TIPO[kind];

      if (!grupos) {
        throw new BadRequestException(`El tipo de plantilla "${kind}" no existe`);
      }

      return { kind, groups: grupos };
    }

    return {
      kind: null,
      byKind: Object.entries(MARCADORES_POR_TIPO).map(([tipo, groups]) => ({
        kind: tipo as TemplateKind,
        groups,
      })),
    };
  }

  // ==================================================================
  //  Escritura
  // ==================================================================

  async create(dto: CreateTemplateDto, actor: AuthenticatedUser) {
    const existente = await this.prisma.documentTemplate.findUnique({
      where: { key: dto.key },
      select: { key: true },
    });

    if (existente) {
      throw new ConflictException(`Ya existe una plantilla con la clave "${dto.key}"`);
    }

    const plantilla = await this.prisma.documentTemplate.create({
      data: {
        key: dto.key,
        name: dto.name,
        channel: dto.channel,
        kind: dto.kind,
        // El asunto solo se guarda en el canal de correo: en un PDF no
        // significa nada y confundiría a quien edite después.
        subject: dto.channel === TemplateChannel.EMAIL ? dto.subject : null,
        body: dto.body,
        footerNote: dto.footerNote,
        isActive: dto.isActive ?? true,
        isDefault: false,
        updatedById: actor.id,
      },
    });

    await this.audit.record({
      action: 'template.created',
      entity: 'DocumentTemplate',
      entityId: plantilla.id,
      summary: `Se creó la plantilla "${plantilla.name}" (${plantilla.key})`,
      after: { key: plantilla.key, channel: plantilla.channel, kind: plantilla.kind },
      actorId: actor.id,
      actorEmail: actor.email,
      actorRole: actor.role,
    });

    return plantilla;
  }

  async update(key: string, dto: UpdateTemplateDto, actor: AuthenticatedUser) {
    const anterior = await this.prisma.documentTemplate.findUnique({ where: { key } });

    if (!anterior) throw new NotFoundException(`La plantilla "${key}" no existe`);

    const plantilla = await this.prisma.documentTemplate.update({
      where: { key },
      data: {
        name: dto.name,
        subject:
          anterior.channel === TemplateChannel.EMAIL ? dto.subject : anterior.subject,
        body: dto.body,
        footerNote: dto.footerNote,
        isActive: dto.isActive,
        updatedById: actor.id,
      },
    });

    await this.audit.record({
      action: 'template.updated',
      entity: 'DocumentTemplate',
      entityId: plantilla.id,
      summary: `Se editó la plantilla "${plantilla.name}" (${plantilla.key})`,
      before: {
        subject: anterior.subject,
        body: anterior.body,
        footerNote: anterior.footerNote,
        isActive: anterior.isActive,
      },
      after: {
        subject: plantilla.subject,
        body: plantilla.body,
        footerNote: plantilla.footerNote,
        isActive: plantilla.isActive,
      },
      actorId: actor.id,
      actorEmail: actor.email,
      actorRole: actor.role,
    });

    return plantilla;
  }

  /** Devuelve una plantilla de fábrica a su texto original. */
  async restore(key: string, actor: AuthenticatedUser) {
    const plantilla = await this.prisma.documentTemplate.findUnique({ where: { key } });

    if (!plantilla) throw new NotFoundException(`La plantilla "${key}" no existe`);

    const original = PLANTILLAS_POR_DEFECTO.find((p) => p.key === key);

    if (!plantilla.isDefault || !original) {
      throw new BadRequestException(
        `La plantilla "${key}" no viene de fábrica, así que no hay texto original al que volver`,
      );
    }

    const restaurada = await this.prisma.documentTemplate.update({
      where: { key },
      data: {
        name: original.name,
        subject: original.subject ?? null,
        body: original.body,
        footerNote: original.footerNote ?? null,
        isActive: true,
        updatedById: actor.id,
      },
    });

    await this.audit.record({
      action: 'template.restored',
      entity: 'DocumentTemplate',
      entityId: restaurada.id,
      summary: `Se restauró la plantilla de fábrica "${restaurada.key}"`,
      before: { body: plantilla.body, subject: plantilla.subject },
      after: { body: restaurada.body, subject: restaurada.subject },
      actorId: actor.id,
      actorEmail: actor.email,
      actorRole: actor.role,
    });

    return restaurada;
  }

  async remove(key: string, actor: AuthenticatedUser) {
    const plantilla = await this.prisma.documentTemplate.findUnique({ where: { key } });

    if (!plantilla) throw new NotFoundException(`La plantilla "${key}" no existe`);

    // Borrar una de fábrica dejaría a los documentos sin su texto: se
    // desactiva o se restaura, pero no se elimina.
    if (plantilla.isDefault) {
      throw new BadRequestException(
        `La plantilla "${key}" viene de fábrica: puedes desactivarla o restaurarla, pero no eliminarla`,
      );
    }

    await this.prisma.documentTemplate.delete({ where: { key } });

    await this.audit.record({
      action: 'template.deleted',
      entity: 'DocumentTemplate',
      entityId: plantilla.id,
      summary: `Se eliminó la plantilla "${plantilla.name}" (${plantilla.key})`,
      before: { key: plantilla.key, name: plantilla.name },
      actorId: actor.id,
      actorEmail: actor.email,
      actorRole: actor.role,
    });

    return { message: `Se eliminó la plantilla "${plantilla.name}"` };
  }

  // ==================================================================
  //  Renderizado
  // ==================================================================

  /**
   * Sustituye los marcadores de la plantilla. Un marcador desconocido
   * queda vacío y se devuelve en `missingMarkers`: un documento con un
   * hueco es recuperable, uno que no se genera no.
   */
  async render(key: string, datos: Record<string, unknown>): Promise<TextoRenderizado> {
    const plantilla = await this.findByKey(key);
    return this.renderTemplate(plantilla, datos);
  }

  private renderTemplate(
    plantilla: Pick<DocumentTemplate, 'key' | 'subject' | 'body' | 'footerNote'>,
    datos: Record<string, unknown>,
  ): TextoRenderizado {
    const faltantes = new Set<string>();

    const sustituir = (texto: string | null): string | undefined => {
      if (!texto) return undefined;

      return texto.replace(
        /\{\{\s*([\w.-]+)\s*\}\}/g,
        (_coincidencia, marcador: string) => {
          const valor = datos[marcador];

          if (valor === undefined || valor === null || valor === '') {
            faltantes.add(marcador);
            return '';
          }

          return String(valor);
        },
      );
    };

    const resultado: TextoRenderizado = {
      key: plantilla.key,
      subject: sustituir(plantilla.subject),
      body: sustituir(plantilla.body) ?? '',
      footerNote: sustituir(plantilla.footerNote),
      missingMarkers: [...faltantes],
    };

    if (resultado.missingMarkers.length > 0) {
      this.logger.warn(
        `La plantilla "${plantilla.key}" pide marcadores sin dato: ` +
          `${resultado.missingMarkers.join(', ')}`,
      );
    }

    return resultado;
  }

  /**
   * Variante tolerante para los PDF: devuelve null si no hay plantilla
   * activa o si algo falla, para que quien la pide use su respaldo.
   */
  async renderForDocument(
    key: string,
    origen: { orderId?: string; saleId?: string },
  ): Promise<{ body: string; footerNote?: string } | null> {
    try {
      const plantilla = await this.prisma.documentTemplate.findUnique({ where: { key } });

      if (!plantilla || !plantilla.isActive) return null;

      const datos = origen.orderId
        ? await this.datosDeOrden(origen.orderId)
        : origen.saleId
          ? await this.datosDeVenta(origen.saleId)
          : {};

      const { body, footerNote } = this.renderTemplate(plantilla, datos);

      return { body, footerNote };
    } catch (error) {
      this.logger.warn(
        `No se pudo aplicar la plantilla "${key}": ${
          error instanceof Error ? error.message : error
        }`,
      );
      return null;
    }
  }

  /** Vista previa con datos de ejemplo o con una orden o venta real. */
  async preview(key: string, dto: PreviewTemplateDto) {
    const plantilla = await this.findByKey(key);

    const base = dto.orderId
      ? await this.datosDeOrden(dto.orderId)
      : dto.saleId
        ? await this.datosDeVenta(dto.saleId)
        : datosDeEjemplo(plantilla.kind);

    const datos: Record<string, unknown> = { ...base, ...(dto.data ?? {}) };
    const renderizado = this.renderTemplate(plantilla, datos);

    return {
      ...renderizado,
      channel: plantilla.channel,
      kind: plantilla.kind,
      source: dto.orderId ? 'order' : dto.saleId ? 'sale' : 'example',
    };
  }

  /**
   * Envía al cliente un correo armado con una plantilla del canal
   * EMAIL, reutilizando la cola y el proveedor de siempre.
   */
  async sendEmail(key: string, dto: SendTemplateEmailDto, actor: AuthenticatedUser) {
    const plantilla = await this.findByKey(key);

    if (plantilla.channel !== TemplateChannel.EMAIL) {
      throw new BadRequestException(
        `La plantilla "${key}" no es de correo: su canal es ${plantilla.channel}`,
      );
    }

    if (!plantilla.isActive) {
      throw new BadRequestException(`La plantilla "${key}" está desactivada`);
    }

    const datos = dto.orderId
      ? await this.datosDeOrden(dto.orderId)
      : dto.saleId
        ? await this.datosDeVenta(dto.saleId)
        : datosDeEjemplo(plantilla.kind);

    const renderizado = this.renderTemplate(plantilla, datos);

    await this.mail.sendFromTemplate({
      to: { email: dto.email, name: dto.name },
      templateKey: plantilla.key,
      title: plantilla.name,
      subject: renderizado.subject ?? plantilla.name,
      body: renderizado.body,
      footerNote: renderizado.footerNote,
    });

    await this.audit.record({
      action: 'template.email_sent',
      entity: 'DocumentTemplate',
      entityId: plantilla.id,
      summary: `Se envió la plantilla "${plantilla.key}" a ${dto.email}`,
      after: { to: dto.email, orderId: dto.orderId, saleId: dto.saleId },
      actorId: actor.id,
      actorEmail: actor.email,
      actorRole: actor.role,
    });

    return {
      message: `El correo se encoló para ${dto.email}`,
      missingMarkers: renderizado.missingMarkers,
    };
  }

  // ==================================================================
  //  Datos reales para los marcadores
  // ==================================================================

  private datosDeEmpresa(): Record<string, string> {
    return {
      'empresa.nombre': this.config.get<string>('company.name', 'Taller'),
      'empresa.identificacion': this.config.get<string>('company.documentId', ''),
      'empresa.direccion': this.config.get<string>('company.address', ''),
      'empresa.telefono': this.config.get<string>('company.phone', ''),
      'empresa.correo': this.config.get<string>('company.email', ''),
      'fecha.hoy': new Date().toLocaleDateString('es'),
    };
  }

  private async datosDeOrden(orderId: string): Promise<Record<string, string>> {
    const orden = await this.prisma.serviceOrder.findUnique({
      where: { id: orderId },
      include: {
        customer: true,
        equipment: true,
        assignedTo: { select: { fullName: true } },
      },
    });

    if (!orden || orden.deletedAt) throw new NotFoundException('La orden no existe');

    return {
      ...this.datosDeEmpresa(),
      'cliente.nombre': orden.customer.companyName ?? orden.customer.fullName,
      'cliente.codigo': orden.customer.code,
      'cliente.documento': orden.customer.documentId ?? '',
      'cliente.telefono': orden.customer.phone,
      'cliente.correo': orden.customer.email ?? '',
      'cliente.ciudad': orden.customer.city ?? '',
      'equipo.tipo': orden.equipment
        ? (ETIQUETAS_EQUIPO[orden.equipment.type] ?? orden.equipment.type)
        : '',
      'equipo.marca': orden.equipment?.brand ?? '',
      'equipo.modelo': orden.equipment?.model ?? '',
      'equipo.serie': orden.equipment?.serialNumber ?? '',
      'equipo.etiqueta': orden.equipment?.internalTag ?? '',
      'orden.numero': orden.orderNumber,
      'orden.estado': ETIQUETAS_ESTADO[orden.status],
      'orden.prioridad': ETIQUETAS_PRIORIDAD[orden.priority] ?? orden.priority,
      'orden.tipoServicio':
        ETIQUETAS_TIPO_SERVICIO[orden.serviceKind] ?? orden.serviceKind,
      'orden.problema': orden.reportedProblem,
      'orden.diagnostico': orden.diagnosis ?? '',
      'orden.solucion': orden.solution ?? '',
      'orden.recomendaciones': orden.recommendations ?? '',
      'orden.tecnico': orden.assignedTo?.fullName ?? '',
      'orden.manoDeObra': orden.laborCost.toFixed(2),
      'orden.componentes': orden.partsCost.toFixed(2),
      'orden.descuento': orden.discount.toFixed(2),
      'orden.total': orden.totalCost.toFixed(2),
      'orden.moneda': orden.currency,
      'orden.fechaRecepcion': orden.receivedAt.toLocaleDateString('es'),
      'orden.fechaPromesa': orden.promisedAt?.toLocaleDateString('es') ?? '',
      'orden.fechaEntrega': orden.deliveredAt?.toLocaleDateString('es') ?? '',
      'orden.diasGarantiaServicio': String(orden.serviceWarrantyDays),
      'orden.enlaceSeguimiento': this.enlaceSeguimiento(orden.publicToken),
    };
  }

  private async datosDeVenta(saleId: string): Promise<Record<string, string>> {
    const venta = await this.prisma.sale.findUnique({
      where: { id: saleId },
      include: {
        customer: true,
        seller: { select: { fullName: true } },
        items: { orderBy: { createdAt: 'asc' } },
      },
    });

    if (!venta || venta.deletedAt) throw new NotFoundException('La venta no existe');

    return {
      ...this.datosDeEmpresa(),
      'cliente.nombre':
        venta.customer?.companyName ?? venta.customer?.fullName ?? venta.walkInName ?? '',
      'cliente.codigo': venta.customer?.code ?? '',
      'cliente.documento': venta.customer?.documentId ?? '',
      'cliente.telefono': venta.customer?.phone ?? '',
      'cliente.correo': venta.customer?.email ?? '',
      'cliente.ciudad': venta.customer?.city ?? '',
      'venta.numero': venta.saleNumber,
      'venta.fecha': venta.soldAt.toLocaleDateString('es'),
      'venta.vendedor': venta.seller?.fullName ?? '',
      'venta.items': venta.items
        .map((i) => `${i.quantity} x ${i.description} — ${i.lineTotal.toFixed(2)}`)
        .join('\n'),
      'venta.subtotal': venta.subtotal.toFixed(2),
      'venta.descuento': venta.discount.toFixed(2),
      'venta.impuesto': venta.tax.toFixed(2),
      'venta.total': venta.total.toFixed(2),
      'venta.moneda': venta.currency,
      'venta.metodoPago': venta.paymentMethod
        ? (ETIQUETAS_PAGO[venta.paymentMethod] ?? venta.paymentMethod)
        : '',
    };
  }

  private enlaceSeguimiento(publicToken: string): string {
    const base = this.config.get<string>(
      'app.publicTrackingUrl',
      'http://localhost:5173/seguimiento',
    );
    return `${base}/${this.crypto.signPublicLink(publicToken)}`;
  }
}
