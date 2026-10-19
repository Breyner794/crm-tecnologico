import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Cron, CronExpression } from '@nestjs/schedule';

import { MailService } from '../mail/mail.service';
import { ErrorLogsService } from '../error-logs/error-logs.service';
import { WarrantiesService } from '../warranties/warranties.service';
import { TokenService } from '../auth/token.service';
import { ReportsService } from './reports.service';

/**
 * Tareas programadas.
 *
 * Todas se protegen con try/catch y registran el fallo como error
 * crítico: una tarea que revienta en silencio es peor que no tenerla,
 * porque nadie se enteraría de que dejó de ejecutarse.
 */
@Injectable()
export class ReportsScheduler {
  private readonly logger = new Logger(ReportsScheduler.name);
  private readonly moneda: string;

  constructor(
    private readonly reports: ReportsService,
    private readonly mail: MailService,
    private readonly warranties: WarrantiesService,
    private readonly tokens: TokenService,
    private readonly errorLogs: ErrorLogsService,
    private readonly config: ConfigService,
  ) {
    this.moneda = this.config.get<string>('company.currency', 'USD');
  }

  /** Resumen de la semana anterior, los lunes a las 7 de la mañana. */
  @Cron('0 7 * * 1', { name: 'reporte-semanal' })
  async sendWeeklyReport(): Promise<void> {
    try {
      const reporte = await this.reports.getWeeklyReport(1);

      await this.mail.sendPeriodicReport({
        periodLabel: reporte.label,
        rows: this.buildRows(reporte),
      });

      this.logger.log(`Reporte semanal enviado: ${reporte.label}`);
    } catch (error) {
      await this.errorLogs.recordCritical(
        'reportes',
        'Falló el envío del reporte semanal programado',
        error,
      );
    }
  }

  /** Resumen del mes anterior, el día 1 a las 7 de la mañana. */
  @Cron('0 7 1 * *', { name: 'reporte-mensual' })
  async sendMonthlyReport(): Promise<void> {
    try {
      const reporte = await this.reports.getMonthlyReport(1);

      await this.mail.sendPeriodicReport({
        periodLabel: `mensual — ${reporte.label}`,
        rows: this.buildRows(reporte),
      });

      this.logger.log(`Reporte mensual enviado: ${reporte.label}`);
    } catch (error) {
      await this.errorLogs.recordCritical(
        'reportes',
        'Falló el envío del reporte mensual programado',
        error,
      );
    }
  }

  /** Marca garantías vencidas cada noche. */
  @Cron(CronExpression.EVERY_DAY_AT_1AM, { name: 'vencer-garantias' })
  async expireWarranties(): Promise<void> {
    try {
      await this.warranties.expireOverdue();
    } catch (error) {
      await this.errorLogs.recordCritical(
        'garantias',
        'Falló la tarea de vencimiento de garantías',
        error,
      );
    }
  }

  /** Limpieza de sesiones caducadas y errores resueltos antiguos. */
  @Cron(CronExpression.EVERY_DAY_AT_3AM, { name: 'limpieza' })
  async cleanup(): Promise<void> {
    try {
      const sesiones = await this.tokens.purgeExpired(30);
      const errores = await this.errorLogs.purgeResolvedOlderThan(90);

      if (sesiones > 0 || errores > 0) {
        this.logger.log(
          `Limpieza nocturna: ${sesiones} sesión(es) caducada(s) y ` +
            `${errores} error(es) resuelto(s) depurados`,
        );
      }
    } catch (error) {
      await this.errorLogs.recordCritical(
        'mantenimiento',
        'Falló la limpieza nocturna programada',
        error,
      );
    }
  }

  // ------------------------------------------------------------------

  private buildRows(
    reporte: Awaited<ReturnType<ReportsService['getWeeklyReport']>>,
  ): Array<{ label: string; value: string }> {
    const t = reporte.totals;
    const importe = (valor: number) =>
      `${valor.toLocaleString('es', { minimumFractionDigits: 2 })} ${this.moneda}`;

    return [
      { label: 'Órdenes recibidas', value: String(reporte.orders.received) },
      { label: 'Órdenes entregadas', value: String(reporte.orders.delivered) },
      {
        label: 'Tiempo medio de entrega',
        value: reporte.orders.turnaround.averageHours
          ? `${reporte.orders.turnaround.averageHours} h`
          : 'sin datos',
      },
      { label: 'Ingreso por reparaciones', value: importe(t.repairRevenue) },
      { label: 'Ventas registradas', value: String(reporte.sales.count) },
      { label: 'Ingreso por ventas', value: importe(t.salesRevenue) },
      { label: 'Ingreso total', value: importe(t.grandRevenue) },
      { label: 'Utilidad total', value: importe(t.grandProfit) },
    ];
  }
}
