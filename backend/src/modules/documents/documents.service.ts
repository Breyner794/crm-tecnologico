import { Injectable, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Prisma } from '@prisma/client';

import { PrismaService } from '../../prisma/prisma.service';
import { MoneyService } from '../../common/services/money.service';
import { SettingsService } from '../settings/settings.service';
import { TemplatesService } from '../templates/templates.service';
import {
  ETIQUETAS_ESTADO,
  ETIQUETAS_PRIORIDAD,
  ETIQUETAS_TIPO_SERVICIO,
} from '../orders/orders.constants';
import { DatosEmpresa, PdfBuilder } from './pdf-builder';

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
 *  - Comprobante de recepción: se firma al dejar el equipo. Deja
 *    constancia de en qué estado llegó, qué accesorios traía y qué dijo
 *    el cliente. Es la defensa de ambas partes si luego hay discusión.
 *
 *  - Orden de servicio: se entrega al retirar. Dice qué se hizo, qué se
 *    instaló, qué garantía tiene cada cosa y cuánto se cobró.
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
  ) {}

  // ==================================================================
  //  Comprobante de recepción
  // ==================================================================

  async buildIntakeReceipt(
    orderId: string,
  ): Promise<{ buffer: Buffer; fileName: string }> {
    const orden = await this.prisma.serviceOrder.findUnique({
      where: { id: orderId },
      include: {
        customer: true,
        equipment: true,
        createdBy: { select: { fullName: true } },
      },
    });

    if (!orden || orden.deletedAt) throw new NotFoundException('La orden no existe');

    // El texto narrativo y el pie los manda la plantilla activa; si no
    // hay plantilla se usan los ajustes de siempre, para que la
    // generación del PDF nunca dependa de ella.
    const plantilla = await this.templates.renderForDocument('orden.recepcion', {
      orderId: orden.id,
    });

    const aviso =
      plantilla?.body?.trim() ||
      (await this.settings.get<string>('documentos.textoRecepcion', ''));

    const pie =
      plantilla?.footerNote?.trim() ||
      `Conserva este comprobante y tu número de orden ${orden.orderNumber}: lo ` +
        `necesitarás para consultar el avance y para retirar el equipo.`;

    const pdf = new PdfBuilder(this.empresa(), {
      title: `Comprobante de recepción ${orden.orderNumber}`,
      subject: 'Recepción de equipo para servicio técnico',
    });

    pdf.header('Comprobante de recepción', orden.orderNumber);

    // --- Cliente ---
    pdf.section('Datos del cliente').dataGrid([
      ['Cliente', orden.customer.companyName ?? orden.customer.fullName],
      ['Código', orden.customer.code],
      ['Documento', orden.customer.documentId],
      ['Teléfono', orden.customer.phone],
      ['Correo', orden.customer.email],
      ['Ciudad', orden.customer.city],
    ]);

    // --- Equipo ---
    pdf.section('Equipo recibido').dataGrid([
      ['Tipo', orden.equipment?.type],
      ['Marca y modelo', this.describeEquipment(orden.equipment)],
      ['Número de serie', orden.equipment?.serialNumber],
      ['Etiqueta interna', orden.equipment?.internalTag],
      ['Recibido el', orden.receivedAt.toLocaleString('es')],
      ['Recibido por', orden.createdBy?.fullName],
    ]);

    // --- Accesorios: lo que más genera discusiones al entregar ---
    pdf.section('Accesorios entregados');

    const accesorios = this.parseAccessories(orden.intakeAccessories);

    pdf.table(
      ['Accesorio', 'Cantidad', 'Observación'],
      accesorios.map((a) => [a.name, String(a.quantity), a.note ?? '—']),
      {
        widths: [0.45, 0.15, 0.4],
        align: ['left', 'center', 'left'],
        emptyMessage: 'El cliente no entregó accesorios con el equipo.',
      },
    );

    // --- Estado físico ---
    pdf.section('Estado del equipo al recibirlo');
    pdf.paragraph(orden.intakeCondition, {
      placeholder: 'No se registraron observaciones sobre el estado físico del equipo.',
    });

    // --- Falla reportada ---
    pdf.section('Falla reportada por el cliente');
    pdf.paragraph(orden.reportedProblem);

    if (orden.customerNotes?.trim()) {
      pdf.section('Observaciones del cliente');
      pdf.paragraph(orden.customerNotes);
    }

    // --- Condiciones del servicio ---
    pdf.section('Condiciones del servicio').dataGrid(
      [
        ['Tipo de servicio', ETIQUETAS_TIPO_SERVICIO[orden.serviceKind]],
        ['Prioridad', ETIQUETAS_PRIORIDAD[orden.priority]],
        [
          'Entrega estimada',
          orden.promisedAt ? orden.promisedAt.toLocaleDateString('es') : 'Por confirmar',
        ],
        [
          'Respaldo de datos',
          orden.hasBackup
            ? 'El cliente declara tener respaldo'
            : 'El cliente NO declara tener respaldo',
        ],
        [
          'Presupuesto inicial',
          orden.laborCost.greaterThan(0)
            ? `${orden.laborCost.toFixed(2)} ${orden.currency} (mano de obra estimada)`
            : 'Pendiente de diagnóstico',
        ],
      ],
      2,
    );

    if (aviso) pdf.notice(aviso);

    pdf.notice(pie);

    pdf.signatures(['Firma del cliente', 'Firma de quien recibe']);
    pdf.footer(`${this.empresa().name} — Comprobante de recepción ${orden.orderNumber}`);

    return {
      buffer: await pdf.build(),
      fileName: `recepcion_${orden.orderNumber}.pdf`,
    };
  }

  // ==================================================================
  //  Orden de servicio para el cliente
  // ==================================================================

  async buildOrderDocument(
    orderId: string,
  ): Promise<{ buffer: Buffer; fileName: string }> {
    const orden = await this.prisma.serviceOrder.findUnique({
      where: { id: orderId },
      include: {
        customer: true,
        equipment: true,
        assignedTo: { select: { fullName: true } },
        parts: { orderBy: { createdAt: 'asc' } },
        warranties: { orderBy: { startsAt: 'asc' } },
        notes: {
          where: { visibility: 'CUSTOMER', deletedAt: null },
          orderBy: { createdAt: 'asc' },
          select: { body: true, createdAt: true },
        },
      },
    });

    if (!orden || orden.deletedAt) throw new NotFoundException('La orden no existe');

    const plantilla = await this.templates.renderForDocument('orden.entrega', {
      orderId: orden.id,
    });

    const textoGarantia =
      plantilla?.body?.trim() ||
      (await this.settings.get<string>('documentos.textoGarantia', ''));

    const pieLegal = plantilla?.footerNote?.trim();

    const pdf = new PdfBuilder(this.empresa(), {
      title: `Orden de servicio ${orden.orderNumber}`,
      subject: 'Informe de servicio técnico',
    });

    pdf.header('Orden de servicio', orden.orderNumber, ETIQUETAS_ESTADO[orden.status]);

    // --- Cliente y equipo ---
    pdf.section('Cliente y equipo').dataGrid([
      ['Cliente', orden.customer.companyName ?? orden.customer.fullName],
      ['Código', orden.customer.code],
      ['Teléfono', orden.customer.phone],
      ['Documento', orden.customer.documentId],
      ['Equipo', this.describeEquipment(orden.equipment)],
      ['Número de serie', orden.equipment?.serialNumber],
    ]);

    // --- Fechas y responsable ---
    pdf.section('Trazabilidad').dataGrid([
      ['Recibido', orden.receivedAt.toLocaleString('es')],
      ['Técnico responsable', orden.assignedTo?.fullName ?? 'Sin asignar'],
      [
        'Completado',
        orden.completedAt ? orden.completedAt.toLocaleString('es') : 'En proceso',
      ],
      [
        'Entregado',
        orden.deliveredAt
          ? `${orden.deliveredAt.toLocaleString('es')}${
              orden.deliveredToName ? ` a ${orden.deliveredToName}` : ''
            }`
          : 'Pendiente de entrega',
      ],
      ['Tipo de servicio', ETIQUETAS_TIPO_SERVICIO[orden.serviceKind]],
      ['Estado', ETIQUETAS_ESTADO[orden.status]],
    ]);

    // --- El trabajo ---
    pdf.section('Falla reportada');
    pdf.paragraph(orden.reportedProblem);

    pdf.section('Diagnóstico');
    pdf.paragraph(orden.diagnosis, { placeholder: 'Pendiente de diagnóstico.' });

    pdf.section('Trabajo realizado');
    pdf.paragraph(orden.solution, { placeholder: 'Pendiente de ejecución.' });

    if (orden.recommendations?.trim()) {
      pdf.section('Recomendaciones');
      pdf.paragraph(orden.recommendations);
    }

    // --- Componentes instalados y su garantía ---
    pdf.section('Componentes instalados');

    pdf.table(
      ['Componente', 'Condición', 'Cant.', 'Garantía', 'Importe'],
      orden.parts.map((p) => [
        p.sku ? `${p.description}\n${p.sku}` : p.description,
        this.conditionLabel(p.condition),
        String(p.quantity),
        p.hasWarranty && p.warrantyMonths > 0
          ? `${p.warrantyMonths} ${p.warrantyMonths === 1 ? 'mes' : 'meses'}`
          : 'Sin garantía',
        `${p.lineTotal.toFixed(2)}`,
      ]),
      {
        widths: [0.37, 0.15, 0.09, 0.19, 0.2],
        align: ['left', 'left', 'center', 'left', 'right'],
        emptyMessage: 'No se instalaron componentes en esta orden.',
      },
    );

    // --- Importes ---
    const totales: Array<[string, string]> = [
      ['Mano de obra', `${orden.laborCost.toFixed(2)} ${orden.currency}`],
      ['Componentes', `${orden.partsCost.toFixed(2)} ${orden.currency}`],
    ];

    if (orden.discount.greaterThan(0)) {
      totales.push(['Descuento', `-${orden.discount.toFixed(2)} ${orden.currency}`]);
    }

    totales.push(['TOTAL', `${orden.totalCost.toFixed(2)} ${orden.currency}`]);

    pdf.totals(totales);

    pdf.dataGrid(
      [
        ['Estado del pago', orden.isPaid ? 'Pagado' : 'Pendiente de pago'],
        [
          'Forma de pago',
          orden.paymentMethod ? this.paymentLabel(orden.paymentMethod) : '—',
        ],
      ],
      2,
    );

    // --- Garantías ---
    if (orden.warranties.length > 0) {
      pdf.section('Garantías emitidas');

      pdf.table(
        ['Código', 'Cubre', 'Vigencia', 'Estado'],
        orden.warranties.map((w) => [
          w.code,
          w.itemName,
          w.endsAt ? `Hasta ${w.endsAt.toLocaleDateString('es')}` : 'Sin cobertura',
          this.warrantyLabel(w.status),
        ]),
        {
          widths: [0.22, 0.38, 0.22, 0.18],
          align: ['left', 'left', 'left', 'left'],
        },
      );
    }

    if (orden.serviceWarrantyDays > 0) {
      pdf.notice(
        `La mano de obra de esta orden tiene ${orden.serviceWarrantyDays} días de ` +
          `garantía contados desde la fecha de entrega, y cubre únicamente la ` +
          `falla descrita en este documento.`,
      );
    }

    // --- Avisos al cliente registrados durante el trabajo ---
    if (orden.notes.length > 0) {
      pdf.section('Avisos durante el servicio');

      for (const nota of orden.notes) {
        pdf.paragraph(`${nota.createdAt.toLocaleDateString('es')} — ${nota.body}`);
      }
    }

    if (textoGarantia) pdf.notice(textoGarantia);
    if (pieLegal) pdf.notice(pieLegal);

    pdf.signatures(['Firma del cliente', 'Firma del taller']);
    pdf.footer(`${this.empresa().name} — Orden ${orden.orderNumber}`);

    return {
      buffer: await pdf.build(),
      fileName: `orden_${orden.orderNumber}.pdf`,
    };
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
