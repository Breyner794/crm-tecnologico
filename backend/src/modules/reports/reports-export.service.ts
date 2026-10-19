import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import ExcelJS from 'exceljs';

import { ReportsService } from './reports.service';

/**
 * Exportación de reportes a Excel. Una hoja por bloque, con los totales
 * ya calculados: la idea es que el archivo se pueda abrir y leer sin
 * tener que rehacer ninguna cuenta.
 */
@Injectable()
export class ReportsExportService {
  constructor(
    private readonly reports: ReportsService,
    private readonly config: ConfigService,
  ) {}

  async buildPeriodWorkbook(from: Date, to: Date): Promise<Buffer> {
    const datos = await this.reports.getPeriodReport(from, to);
    const moneda = this.config.get<string>('company.currency', 'USD');

    const libro = new ExcelJS.Workbook();
    libro.creator = this.config.get<string>('company.name', 'CRM Tecnológico');
    libro.created = new Date();

    // ---------------- Resumen ----------------
    const resumen = libro.addWorksheet('Resumen');
    resumen.columns = [
      { header: 'Concepto', key: 'concepto', width: 38 },
      { header: `Importe (${moneda})`, key: 'valor', width: 18 },
    ];

    this.styleHeader(resumen);

    const t = datos.totals;
    const filasResumen: Array<[string, number | string]> = [
      ['Período', `${this.fecha(from)} — ${this.fecha(to)}`],
      ['Órdenes recibidas', datos.orders.received],
      ['Órdenes entregadas', datos.orders.delivered],
      ['Ingreso por reparaciones', t.repairRevenue],
      ['Costo de componentes instalados', t.repairPartsCost],
      ['Utilidad en reparaciones', t.repairProfit],
      ['Ventas registradas', datos.sales.count],
      ['Ingreso por ventas (sin impuesto)', t.salesRevenue],
      ['Costo de la mercancía vendida', t.salesCost],
      ['Utilidad en ventas', t.salesProfit],
      ['INGRESO TOTAL', t.grandRevenue],
      ['UTILIDAD TOTAL', t.grandProfit],
    ];

    for (const [concepto, valor] of filasResumen) {
      const fila = resumen.addRow({ concepto, valor });
      if (concepto.startsWith('INGRESO') || concepto.startsWith('UTILIDAD')) {
        fila.font = { bold: true };
      }
      if (typeof valor === 'number' && concepto.toLowerCase().includes('ingreso')) {
        fila.getCell('valor').numFmt = '#,##0.00';
      }
    }

    // ---------------- Personal ----------------
    const personal = libro.addWorksheet('Personal');
    personal.columns = [
      { header: 'Empleado', key: 'nombre', width: 28 },
      { header: 'Rol', key: 'rol', width: 14 },
      { header: 'Reparaciones', key: 'reparaciones', width: 14 },
      { header: 'Ingreso reparaciones', key: 'ingresoRep', width: 20 },
      { header: 'Unidades nuevas', key: 'unidadesNuevas', width: 17 },
      { header: 'Ingreso nuevo', key: 'ingresoNuevo', width: 16 },
      { header: 'Unidades usadas', key: 'unidadesUsadas', width: 17 },
      { header: 'Ingreso usado', key: 'ingresoUsado', width: 16 },
      { header: 'Utilidad en ventas', key: 'utilidadVentas', width: 18 },
      { header: 'Órdenes abiertas', key: 'abiertas', width: 16 },
      { header: 'Ingreso total', key: 'total', width: 16 },
    ];

    this.styleHeader(personal);

    for (const p of datos.staff) {
      personal.addRow({
        nombre: p.user.fullName,
        rol: p.user.role === 'ADMIN' ? 'Administrador' : 'Técnico',
        reparaciones: p.repairs.completed,
        ingresoRep: p.repairs.revenue,
        unidadesNuevas: p.sales.newUnits,
        ingresoNuevo: p.sales.newRevenue,
        unidadesUsadas: p.sales.usedUnits,
        ingresoUsado: p.sales.usedRevenue,
        utilidadVentas: p.sales.profit,
        abiertas: p.openOrders,
        total: p.totalRevenue,
      });
    }

    this.formatCurrencyColumns(personal, [
      'ingresoRep',
      'ingresoNuevo',
      'ingresoUsado',
      'utilidadVentas',
      'total',
    ]);

    // ---------------- Ventas por nivel de precio ----------------
    const niveles = libro.addWorksheet('Ventas por nivel');
    niveles.columns = [
      { header: 'Nivel de precio', key: 'nivel', width: 26 },
      { header: 'Ventas', key: 'cantidad', width: 10 },
      { header: 'Ingreso', key: 'ingreso', width: 16 },
      { header: 'Costo', key: 'costo', width: 16 },
      { header: 'Utilidad', key: 'utilidad', width: 16 },
    ];

    this.styleHeader(niveles);

    for (const n of datos.sales.byPriceTier) {
      niveles.addRow({
        nivel: n.label,
        cantidad: n.count,
        ingreso: n.revenue,
        costo: n.cost,
        utilidad: n.profit,
      });
    }

    this.formatCurrencyColumns(niveles, ['ingreso', 'costo', 'utilidad']);

    // ---------------- Nuevo vs. segunda mano ----------------
    const condiciones = libro.addWorksheet('Nuevo vs usado');
    condiciones.columns = [
      { header: 'Condición', key: 'condicion', width: 20 },
      { header: 'Líneas', key: 'lineas', width: 10 },
      { header: 'Unidades', key: 'unidades', width: 12 },
      { header: 'Ingreso', key: 'ingreso', width: 16 },
      { header: 'Costo', key: 'costo', width: 16 },
      { header: 'Utilidad', key: 'utilidad', width: 16 },
    ];

    this.styleHeader(condiciones);

    for (const c of datos.sales.byCondition) {
      condiciones.addRow({
        condicion: c.label,
        lineas: c.lines,
        unidades: c.units,
        ingreso: c.revenue,
        costo: c.cost,
        utilidad: c.profit,
      });
    }

    this.formatCurrencyColumns(condiciones, ['ingreso', 'costo', 'utilidad']);

    // ---------------- Artículos más vendidos ----------------
    const top = libro.addWorksheet('Más vendidos');
    top.columns = [
      { header: 'SKU', key: 'sku', width: 22 },
      { header: 'Artículo', key: 'descripcion', width: 40 },
      { header: 'Condición', key: 'condicion', width: 16 },
      { header: 'Unidades', key: 'unidades', width: 12 },
      { header: 'Ingreso', key: 'ingreso', width: 16 },
    ];

    this.styleHeader(top);

    for (const i of datos.sales.topItems) {
      top.addRow({
        sku: i.sku ?? '—',
        descripcion: i.description,
        condicion: i.condition,
        unidades: i.units,
        ingreso: i.revenue,
      });
    }

    this.formatCurrencyColumns(top, ['ingreso']);

    // ---------------- Órdenes por estado ----------------
    const estados = libro.addWorksheet('Órdenes por estado');
    estados.columns = [
      { header: 'Estado', key: 'estado', width: 30 },
      { header: 'Cantidad', key: 'cantidad', width: 12 },
    ];

    this.styleHeader(estados);

    for (const e of datos.orders.byStatus) {
      estados.addRow({ estado: e.label, cantidad: e.count });
    }

    const buffer = await libro.xlsx.writeBuffer();
    return Buffer.from(buffer);
  }

  // ------------------------------------------------------------------

  private styleHeader(hoja: ExcelJS.Worksheet): void {
    const encabezado = hoja.getRow(1);
    encabezado.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    encabezado.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: 'FF1D4ED8' },
    };
    encabezado.alignment = { vertical: 'middle' };
    encabezado.height = 20;
    hoja.views = [{ state: 'frozen', ySplit: 1 }];
  }

  private formatCurrencyColumns(hoja: ExcelJS.Worksheet, claves: string[]): void {
    for (const clave of claves) {
      hoja.getColumn(clave).numFmt = '#,##0.00';
    }
  }

  private fecha(valor: Date): string {
    return valor.toLocaleDateString('es');
  }
}
