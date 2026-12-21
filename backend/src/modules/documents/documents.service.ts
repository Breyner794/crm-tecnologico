import { Injectable, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Prisma } from '@prisma/client';

import { PrismaService } from '../../prisma/prisma.service';
import { MoneyService } from '../../common/services/money.service';
import { SettingsService } from '../settings/settings.service';
import { TemplatesService } from '../templates/templates.service';
import { FilesService } from '../files/files.service';
import {
  ETIQUETAS_EQUIPO,
  ETIQUETAS_PRIORIDAD,
  ETIQUETAS_TIPO_SERVICIO,
} from '../orders/orders.constants';
import { DatosEmpresa, PdfBuilder } from './pdf-builder';
import {
  DIRECCION_4TECH,
  Formato4Tech,
  GARANTIA_SALIDA,
  TERMINOS_INGRESO,
} from './formato-4tech';

/** Accesorio entregado con el equipo, ya normalizado. */
interface Accesorio {
  name: string;
  quantity: number;
  note?: string;
}

/**
 * Documentos imprimibles que se entregan al cliente.
 *
 * Son tres y cada uno cumple una función distinta:
 *
 *  - Formato de ingreso: se entrega al dejar el equipo. Deja constancia
 *    de en qué estado llegó, qué accesorios traía y qué falla reporta.
 *
 *  - Formato de salida: se entrega al retirar. Dice qué se hizo, qué se
 *    recomienda y cuánto se cobró.
 *
 *  Los dos siguen la plantilla impresa del taller (ver `formato-4tech`).
 *
 *  - Comprobante de venta: para la mercancía vendida, con su garantía.
 */
@Injectable()
export class DocumentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly money: MoneyService,
    private readonly settings: SettingsService,
    private readonly templates: TemplatesService,
    private readonly config: ConfigService,
    private readonly files: FilesService,
  ) {}

  // ==================================================================
  //  Formato de ingreso (recepción)
  // ==================================================================

  /**
   * Sin `garantia`, el ingreso del servicio original. Con el número de
   * una garantía, el reingreso de esa garantía: la falla es el motivo
   * con que se reabrió la orden.
   */
  async buildIntakeReceipt(
    orderId: string,
    garantia?: number,
  ): Promise<{ buffer: Buffer; fileName: string }> {
    const orden = await this.cargarOrden(orderId);
    const caso = this.casoDeGarantia(orden, garantia);

    const pdf = new Formato4Tech({
      title: `Formato de ingreso ${orden.orderNumber}${caso ? ` garantía #${caso.sequence}` : ''}`,
      subject: 'Recepción de equipo para servicio técnico',
      author: this.empresa().name,
    });

    pdf.encabezado({
      logoPath: await this.logoPath(),
      nombreTaller: this.empresa().name,
      titulo: caso ? 'FORMATO DE INGRESO — GARANTÍA' : 'FORMATO DE INGRESO',
      lineas: [
        caso ? `${orden.orderNumber} · Garantía #${caso.sequence}` : orden.orderNumber,
        `Emitido el ${this.fechaHora(caso ? caso.openedAt : orden.receivedAt)}`,
      ],
    });

    this.bloquesComunes(pdf, orden, caso);

    pdf.centrado([TERMINOS_INGRESO], 22).centrado([DIRECCION_4TECH], 0);

    return {
      buffer: await pdf.build(),
      fileName: `ingreso_${orden.orderNumber}${this.sufijo(caso)}.pdf`,
    };
  }

  // ==================================================================
  //  Formato de salida (orden para el cliente)
  // ==================================================================

  /**
   * Sin `garantia`, la salida del servicio original con su total. Con el
   * número de una garantía, la salida de esa garantía: su trabajo, sus
   * recomendaciones y solo el excedente que se cobró en ella.
   */
  async buildOrderDocument(
    orderId: string,
    garantia?: number,
  ): Promise<{ buffer: Buffer; fileName: string }> {
    const orden = await this.cargarOrden(orderId);
    const caso = this.casoDeGarantia(orden, garantia);

    const pdf = new Formato4Tech({
      title: `Formato de salida ${orden.orderNumber}${caso ? ` garantía #${caso.sequence}` : ''}`,
      subject: 'Entrega de equipo de servicio técnico',
      author: this.empresa().name,
    });

    const entregado = caso ? caso.resolvedAt : orden.deliveredAt;

    pdf.encabezado({
      logoPath: await this.logoPath(),
      nombreTaller: this.empresa().name,
      titulo: caso ? 'FORMATO DE SALIDA — GARANTÍA' : 'FORMATO DE SALIDA',
      lineas: [
        caso ? `${orden.orderNumber} · Garantía #${caso.sequence}` : orden.orderNumber,
        `Emitido el ${this.fechaHora(new Date())}`,
        entregado ? `Entregado el ${this.fechaHora(entregado)}` : 'Pendiente de entrega',
      ],
    });

    this.bloquesComunes(pdf, orden, caso);

    if (caso) {
      const excedente = orden.parts
        .filter((p) => p.warrantyCaseId === caso.id)
        .reduce((suma, p) => suma.add(p.lineTotal), new Prisma.Decimal(0));

      pdf.seccion('Trabajo realizado').parrafo(caso.solution, 'Pendiente de ejecución.');
      pdf
        .seccion('Recomendaciones')
        .parrafo(caso.recommendations, 'Sin recomendaciones.');

      pdf.total(
        excedente.greaterThan(0) ? this.dinero(excedente, orden.currency) : 'Sin cargo',
        excedente.greaterThan(0)
          ? caso.surchargePaymentMethod
            ? this.paymentLabel(caso.surchargePaymentMethod)
            : caso.surchargePaid === false
              ? 'Pendiente de pago'
              : '—'
          : 'No aplica',
      );
    } else {
      pdf.seccion('Trabajo realizado').parrafo(orden.solution, 'Pendiente de ejecución.');
      pdf
        .seccion('Recomendaciones')
        .parrafo(orden.recommendations, 'Sin recomendaciones.');

      pdf.total(
        this.dinero(orden.totalCost, orden.currency),
        orden.paymentMethod ? this.paymentLabel(orden.paymentMethod) : '—',
      );
    }

    pdf.centrado(GARANTIA_SALIDA, 18).centrado([DIRECCION_4TECH], 0);

    return {
      buffer: await pdf.build(),
      fileName: `salida_${orden.orderNumber}${this.sufijo(caso)}.pdf`,
    };
  }

  private casoDeGarantia(
    orden: Awaited<ReturnType<DocumentsService['cargarOrden']>>,
    garantia?: number,
  ) {
    if (garantia === undefined) return null;

    const caso = orden.warrantyCases.find((c) => c.sequence === garantia);
    if (!caso) {
      throw new NotFoundException(
        `La orden ${orden.orderNumber} no tiene la garantía #${garantia}`,
      );
    }
    return caso;
  }

  private sufijo(caso: { sequence: number } | null): string {
    return caso ? `_garantia-${caso.sequence}` : '';
  }

  /** Lo que comparten los dos formatos, en el orden de la plantilla. */
  private bloquesComunes(
    pdf: Formato4Tech,
    orden: Awaited<ReturnType<DocumentsService['cargarOrden']>>,
    caso: { reason: string } | null,
  ): void {
    const cliente = orden.customer;

    pdf.seccion('Datos del cliente').lista([
      ['Nombre completo', cliente.companyName ?? cliente.fullName],
      ['Celular', cliente.phone],
      ['Correo', cliente.email],
      ['Dirección', cliente.address],
      ['Ciudad', cliente.city],
    ]);

    const accesorios = this.parseAccessories(orden.intakeAccessories)
      .map((a) => (a.quantity > 1 ? `${a.name} (x${a.quantity})` : a.name))
      .join(', ');

    pdf.seccion('Información sobre el equipo').columnas(
      [
        ['Tipo', orden.equipment ? ETIQUETAS_EQUIPO[orden.equipment.type] : null],
        ['Marca y modelo', this.describeEquipment(orden.equipment)],
        ['Serial', orden.equipment?.serialNumber],
      ],
      [
        ['Accesorios adicionales', accesorios || 'Ninguno'],
        ['Estado del equipo', orden.intakeCondition || 'Sin observaciones'],
        ['Recibido por', orden.createdBy?.fullName],
      ],
    );

    // En una garantía, la falla es el motivo con que volvió el equipo.
    pdf
      .seccion('Falla reportada por el cliente')
      .parrafo(caso ? caso.reason : orden.reportedProblem);

    pdf.seccion('Condiciones del servicio').columnas(
      [
        ['Tipo de servicio', ETIQUETAS_TIPO_SERVICIO[orden.serviceKind]],
        [
          'Entrega estimada',
          orden.promisedAt ? this.fecha(orden.promisedAt) : 'Por confirmar',
        ],
        [
          'Presupuesto inicial',
          orden.laborCost.greaterThan(0)
            ? this.dinero(orden.laborCost, orden.currency)
            : 'Pendiente de diagnóstico',
        ],
      ],
      [
        ['Prioridad', ETIQUETAS_PRIORIDAD[orden.priority]],
        ['Respaldo de datos', orden.hasBackup ? 'Sí' : 'No'],
      ],
    );

    pdf.linea(
      'Técnico a cargo',
      orden.assignedTo?.fullName ?? 'Pendiente por asignar',
      !orden.assignedTo,
    );
  }

  private async cargarOrden(orderId: string) {
    const orden = await this.prisma.serviceOrder.findUnique({
      where: { id: orderId },
      include: {
        customer: true,
        equipment: true,
        createdBy: { select: { fullName: true } },
        assignedTo: { select: { fullName: true } },
        warrantyCases: { orderBy: { sequence: 'asc' } },
        parts: {
          where: { warrantyCaseId: { not: null } },
          select: { warrantyCaseId: true, lineTotal: true },
        },
      },
    });

    if (!orden || orden.deletedAt) throw new NotFoundException('La orden no existe');
    return orden;
  }

  /** El logo que se subió en Ajustes; si no hay, el de la configuración. */
  private async logoPath(): Promise<string | null> {
    const url = await this.settings.get<string>('marca.logoSidebar', '');
    const indice = url.indexOf('/marca/');

    if (indice !== -1) {
      const ruta = this.files.absolutePath(url.slice(indice + 1));
      if (ruta) return ruta;
    }

    return this.empresa().logoPath || null;
  }

  private fechaHora(fecha: Date): string {
    return fecha.toLocaleString('es-CO', { timeZone: this.zonaHoraria() });
  }

  private fecha(fecha: Date): string {
    return fecha.toLocaleDateString('es-CO', { timeZone: this.zonaHoraria() });
  }

  private zonaHoraria(): string {
    return this.config.get<string>('app.timezone') ?? 'America/Bogota';
  }

  private dinero(valor: Prisma.Decimal, moneda: string): string {
    return new Intl.NumberFormat('es-CO', {
      style: 'currency',
      currency: moneda,
      maximumFractionDigits: 0,
    }).format(valor.toNumber());
  }

  // ==================================================================
  //  Comprobante de venta
  // ==================================================================

  async buildSaleDocument(saleId: string): Promise<{ buffer: Buffer; fileName: string }> {
    const venta = await this.prisma.sale.findUnique({
      where: { id: saleId },
      include: {
        customer: true,
        seller: { select: { fullName: true } },
        items: { orderBy: { createdAt: 'asc' } },
        warranties: { orderBy: { startsAt: 'asc' } },
      },
    });

    if (!venta || venta.deletedAt) throw new NotFoundException('La venta no existe');

    const plantilla = await this.templates.renderForDocument('venta.factura', {
      saleId: venta.id,
    });

    const textoGarantia =
      plantilla?.body?.trim() ||
      (await this.settings.get<string>('documentos.textoGarantia', ''));

    const pieLegal = plantilla?.footerNote?.trim();

    const pdf = new PdfBuilder(this.empresa(), {
      title: `Comprobante de venta ${venta.saleNumber}`,
      subject: 'Comprobante de venta',
    });

    pdf.header('Comprobante de venta', venta.saleNumber);

    pdf.section('Datos de la venta').dataGrid([
      [
        'Cliente',
        venta.customer?.companyName ?? venta.customer?.fullName ?? venta.walkInName,
      ],
      ['Código', venta.customer?.code],
      ['Documento', venta.customer?.documentId],
      ['Teléfono', venta.customer?.phone],
      ['Fecha', venta.soldAt.toLocaleString('es')],
      ['Atendido por', venta.seller?.fullName],
      ['Lista de precios', this.money.tierLabel(venta.priceTier)],
      [
        'Forma de pago',
        venta.paymentMethod ? this.paymentLabel(venta.paymentMethod) : '—',
      ],
    ]);

    pdf.section('Artículos');

    pdf.table(
      ['Artículo', 'Condición', 'Cant.', 'Precio', 'Importe'],
      venta.items.map((i) => [
        [
          i.description,
          i.sku ? i.sku : null,
          i.serialNumber ? `Serie: ${i.serialNumber}` : null,
        ]
          .filter(Boolean)
          .join('\n'),
        this.conditionLabel(i.condition),
        String(i.quantity),
        i.unitPrice.toFixed(2),
        i.lineTotal.toFixed(2),
      ]),
      {
        widths: [0.4, 0.14, 0.09, 0.17, 0.2],
        align: ['left', 'left', 'center', 'right', 'right'],
      },
    );

    const totales: Array<[string, string]> = [
      ['Subtotal', `${venta.subtotal.toFixed(2)} ${venta.currency}`],
    ];

    if (venta.discount.greaterThan(0)) {
      totales.push(['Descuento', `-${venta.discount.toFixed(2)} ${venta.currency}`]);
    }

    if (venta.tax.greaterThan(0)) {
      totales.push(['Impuesto', `${venta.tax.toFixed(2)} ${venta.currency}`]);
    }

    totales.push(['TOTAL', `${venta.total.toFixed(2)} ${venta.currency}`]);

    if (venta.amountPaid.greaterThan(0) && venta.amountPaid.lessThan(venta.total)) {
      totales.push(['Pagado', `${venta.amountPaid.toFixed(2)} ${venta.currency}`]);
      totales.push([
        'SALDO PENDIENTE',
        `${venta.total.sub(venta.amountPaid).toFixed(2)} ${venta.currency}`,
      ]);
    }

    pdf.totals(totales);

    // --- Garantías: qué queda cubierto y qué no ---
    const conGarantia = venta.items.filter((i) => i.hasWarranty && i.warrantyMonths > 0);
    const sinGarantia = venta.items.filter(
      (i) => !i.hasWarranty || i.warrantyMonths === 0,
    );

    pdf.section('Garantía de los artículos');

    if (conGarantia.length > 0) {
      pdf.table(
        ['Artículo', 'Garantía', 'Vence'],
        conGarantia.map((i) => {
          const garantia = venta.warranties.find((w) => w.saleItemId === i.id);
          return [
            i.description,
            `${i.warrantyMonths} ${i.warrantyMonths === 1 ? 'mes' : 'meses'}`,
            garantia?.endsAt ? garantia.endsAt.toLocaleDateString('es') : '—',
          ];
        }),
        { widths: [0.5, 0.25, 0.25], align: ['left', 'left', 'left'] },
      );
    }

    if (sinGarantia.length > 0) {
      pdf.notice(
        `Se entregan SIN GARANTÍA: ${sinGarantia
          .map((i) => i.description)
          .join('; ')}. El cliente declara conocer y aceptar esta condición.`,
      );
    }

    if (textoGarantia) pdf.notice(textoGarantia);
    if (pieLegal) pdf.notice(pieLegal);

    pdf.signatures(['Firma del cliente', 'Firma del vendedor']);
    pdf.footer(`${this.empresa().name} — Venta ${venta.saleNumber}`);

    return {
      buffer: await pdf.build(),
      fileName: `venta_${venta.saleNumber}.pdf`,
    };
  }

  // ==================================================================
  //  Internos
  // ==================================================================

  private empresa(): DatosEmpresa {
    return {
      name: this.config.get<string>('company.name', 'Taller'),
      documentId: this.config.get<string>('company.documentId'),
      address: this.config.get<string>('company.address'),
      phone: this.config.get<string>('company.phone'),
      email: this.config.get<string>('company.email'),
      logoPath: this.config.get<string>('company.logoPath'),
    };
  }

  private describeEquipment(
    equipo?: { type: string; brand: string | null; model: string | null } | null,
  ): string {
    if (!equipo) return 'No especificado';
    const partes = [equipo.brand, equipo.model].filter(Boolean).join(' ');
    return partes || equipo.type;
  }

  /**
   * Los accesorios se guardan como JSON libre, porque cada taller anota
   * cosas distintas. Aquí se normalizan a una forma única, aceptando
   * tanto una lista de textos como de objetos.
   */
  private parseAccessories(valor: Prisma.JsonValue | null): Accesorio[] {
    if (!valor || !Array.isArray(valor)) return [];

    const normalizados: Accesorio[] = [];

    for (const entrada of valor) {
      if (typeof entrada === 'string') {
        normalizados.push({ name: entrada, quantity: 1 });
        continue;
      }

      if (
        entrada &&
        typeof entrada === 'object' &&
        !Array.isArray(entrada) &&
        'name' in entrada
      ) {
        const objeto = entrada as { name: unknown; quantity?: unknown; note?: unknown };

        normalizados.push({
          name: String(objeto.name),
          quantity: typeof objeto.quantity === 'number' ? objeto.quantity : 1,
          note: objeto.note ? String(objeto.note) : undefined,
        });
      }
    }

    return normalizados;
  }

  private conditionLabel(condition: string): string {
    const etiquetas: Record<string, string> = {
      NEW: 'Nuevo',
      USED: 'Usado',
      REFURBISHED: 'Reacondicionado',
      DAMAGED: 'Averiado',
      FOR_PARTS: 'Para repuestos',
    };
    return etiquetas[condition] ?? condition;
  }

  private paymentLabel(method: string): string {
    const etiquetas: Record<string, string> = {
      CASH: 'Efectivo',
      TRANSFER: 'Transferencia',
      CARD: 'Tarjeta',
      CREDIT: 'Crédito',
      MIXED: 'Mixto',
      OTHER: 'Otro',
    };
    return etiquetas[method] ?? method;
  }

  private warrantyLabel(status: string): string {
    const etiquetas: Record<string, string> = {
      ACTIVE: 'Vigente',
      EXPIRED: 'Vencida',
      VOID: 'Anulada',
      NOT_COVERED: 'Sin garantía',
      CLAIMED: 'Reclamada',
    };
    return etiquetas[status] ?? status;
  }
}
