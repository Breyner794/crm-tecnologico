import {
  Controller,
  DefaultValuePipe,
  Get,
  ParseIntPipe,
  Query,
  Res,
  StreamableFile,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';

import { AdminOnly } from '../../common/decorators';
import { ReportsService } from './reports.service';
import { ReportsExportService } from './reports-export.service';

/**
 * Reportes. Sección exclusiva del administrador: incluye los ingresos,
 * los márgenes y el rendimiento individual del personal.
 */
@ApiTags('reportes')
@ApiBearerAuth('access-token')
@AdminOnly()
@Controller({ path: 'reportes', version: '1' })
export class ReportsController {
  constructor(
    private readonly reports: ReportsService,
    private readonly exporter: ReportsExportService,
  ) {}

  @Get('semanal')
  @ApiOperation({ summary: 'Reporte de la semana (offset 0 = actual, 1 = anterior)' })
  weekly(@Query('offset', new DefaultValuePipe(0), ParseIntPipe) offset: number) {
    return this.reports.getWeeklyReport(offset);
  }

  @Get('mensual')
  @ApiOperation({ summary: 'Reporte del mes (offset 0 = actual, 1 = anterior)' })
  monthly(@Query('offset', new DefaultValuePipe(0), ParseIntPipe) offset: number) {
    return this.reports.getMonthlyReport(offset);
  }

  @Get('periodo')
  @ApiOperation({ summary: 'Reporte de un rango de fechas a medida' })
  period(@Query('from') from: string, @Query('to') to: string) {
    const { desde, hasta } = this.parseRange(from, to);
    return this.reports.getPeriodReport(desde, hasta);
  }

  @Get('personal')
  @ApiOperation({
    summary: 'Métricas por técnico y vendedor: reparaciones y mercancía vendida',
  })
  staff(@Query('from') from: string, @Query('to') to: string) {
    const { desde, hasta } = this.parseRange(from, to);
    return this.reports.getStaffPerformance(desde, hasta);
  }

  @Get('ventas')
  @ApiOperation({ summary: 'Reporte de ventas por nivel de precio y condición' })
  sales(@Query('from') from: string, @Query('to') to: string) {
    const { desde, hasta } = this.parseRange(from, to);
    return this.reports.getSalesSummary(desde, hasta);
  }

  @Get('ordenes')
  @ApiOperation({ summary: 'Reporte de órdenes de servicio y tiempos de respuesta' })
  orders(@Query('from') from: string, @Query('to') to: string) {
    const { desde, hasta } = this.parseRange(from, to);
    return this.reports.getOrdersSummary(desde, hasta);
  }

  @Get('ingresos/serie')
  @ApiOperation({ summary: 'Ingresos por día, para las gráficas del panel' })
  revenueSeries(@Query('from') from: string, @Query('to') to: string) {
    const { desde, hasta } = this.parseRange(from, to);
    return this.reports.getRevenueTimeSeries(desde, hasta);
  }

  // ------------------------------------------------------------------
  //  Exportación
  // ------------------------------------------------------------------

  @Get('exportar/excel')
  @ApiOperation({ summary: 'Descargar el reporte del período en Excel' })
  async exportExcel(
    @Query('from') from: string,
    @Query('to') to: string,
    @Res({ passthrough: true }) response: Response,
  ): Promise<StreamableFile> {
    const { desde, hasta } = this.parseRange(from, to);
    const buffer = await this.exporter.buildPeriodWorkbook(desde, hasta);

    const nombre = `reporte_${this.formatDate(desde)}_${this.formatDate(hasta)}.xlsx`;

    response.set({
      'Content-Type':
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': `attachment; filename="${nombre}"`,
    });

    return new StreamableFile(buffer);
  }

  // ------------------------------------------------------------------

  /**
   * Interpreta el rango. Si no llega nada, usa el mes en curso: es el
   * período que más se consulta.
   */
  private parseRange(from?: string, to?: string): { desde: Date; hasta: Date } {
    if (!from && !to) {
      const mes = this.reports.monthRange(0);
      return { desde: mes.from, hasta: mes.to };
    }

    const desde = from ? new Date(from) : new Date(0);
    const hasta = to ? new Date(to) : new Date();

    // Si llega solo la fecha sin hora, se incluye el día completo.
    if (to && /^\d{4}-\d{2}-\d{2}$/.test(to)) hasta.setHours(23, 59, 59, 999);
    if (from && /^\d{4}-\d{2}-\d{2}$/.test(from)) desde.setHours(0, 0, 0, 0);

    return { desde, hasta };
  }

  private formatDate(fecha: Date): string {
    return fecha.toISOString().slice(0, 10);
  }
}
