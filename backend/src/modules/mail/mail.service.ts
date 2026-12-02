import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectQueue } from '@nestjs/bullmq';
import { Queue } from 'bullmq';

import { BrevoProvider } from './brevo.provider';
import { plantillas } from './mail.templates';
import {
  CriticalErrorAlert,
  MAIL_QUEUE,
  MailRecipient,
  OrderNotification,
  SendMailJob,
} from './mail.types';

/**
 * Punto único de envío de correos.
 *
 * Todo sale por la cola de Redis para que una caída de Brevo no haga
 * fallar la operación del usuario (crear un usuario, cerrar una orden).
 * Si Redis tampoco está disponible, se intenta el envío directo: es
 * preferible un envío sincrónico lento a perder el código de
 * verificación que alguien está esperando para entrar.
 */
@Injectable()
export class MailService {
  private readonly logger = new Logger(MailService.name);
  private readonly companyName: string;
  private readonly adminEmail?: string;
  private readonly frontendUrl: string;
  private readonly codeTtlMinutes: number;

  constructor(
    private readonly config: ConfigService,
    private readonly brevo: BrevoProvider,
    @InjectQueue(MAIL_QUEUE) private readonly queue: Queue<SendMailJob>,
  ) {
    this.companyName = this.config.get<string>('company.name', 'CRM Tecnológico');
    this.adminEmail = this.config.get<string>('mail.adminEmail');
    this.frontendUrl = this.config.get<string>('app.frontendUrl', '');
    this.codeTtlMinutes = this.config.get<number>('auth.verificationCodeTtlMinutes', 30);
  }

  // ------------------------------------------------------------------
  //  Correos a usuarios del sistema
  // ------------------------------------------------------------------

  /** Código de confirmación de cuenta. Sin confirmar no hay login. */
  async sendEmailVerification(to: MailRecipient, code: string): Promise<void> {
    const { subject, html, text } = plantillas.verifyEmail({
      companyName: this.companyName,
      fullName: to.name ?? to.email,
      code,
      minutes: this.codeTtlMinutes,
    });

    // Prioridad alta: hay alguien esperando frente a la pantalla.
    await this.dispatch({ to: [to], subject, html, text, tags: ['verificacion'] }, 1);
  }

  /** Código de recuperación de contraseña. */
  async sendPasswordReset(to: MailRecipient, code: string): Promise<void> {
    const { subject, html, text } = plantillas.passwordReset({
      companyName: this.companyName,
      fullName: to.name ?? to.email,
      code,
      minutes: this.codeTtlMinutes,
    });

    await this.dispatch({ to: [to], subject, html, text, tags: ['recuperacion'] }, 1);
  }

  // ------------------------------------------------------------------
  //  Notificaciones al administrador
  // ------------------------------------------------------------------

  async sendUserCreatedNotice(params: {
    newUserName: string;
    newUserEmail: string;
    role: string;
    createdBy: string;
  }): Promise<void> {
    if (!this.adminEmail) return;

    const { subject, html, text } = plantillas.userCreatedAdminNotice({
      companyName: this.companyName,
      ...params,
    });

    await this.dispatch({
      to: [{ email: this.adminEmail }],
      subject,
      html,
      text,
      tags: ['admin', 'usuarios'],
    });
  }

  async sendCriticalErrorAlert(alert: CriticalErrorAlert): Promise<void> {
    if (!this.adminEmail) {
      this.logger.warn(
        `Error crítico sin notificar: no hay ADMIN_NOTIFICATION_EMAIL configurado ` +
          `(incidente ${alert.incidentId})`,
      );
      return;
    }

    const { subject, html, text } = plantillas.criticalError({
      companyName: this.companyName,
      ...alert,
    });

    await this.dispatch(
      {
        to: [{ email: this.adminEmail }],
        subject,
        html,
        text,
        tags: ['alerta', 'critico'],
      },
      1,
    );
  }

  async sendOrderStatusNotice(notification: OrderNotification): Promise<void> {
    if (!this.adminEmail) return;

    const { subject, html, text } = plantillas.orderStatusChanged({
      companyName: this.companyName,
      orderNumber: notification.orderNumber,
      customerName: notification.customerName,
      statusLabel: notification.statusLabel,
      equipment: notification.equipment,
      technicianName: notification.technicianName,
      note: notification.note,
      trackingUrl: notification.trackingUrl,
    });

    await this.dispatch({
      to: [{ email: this.adminEmail }],
      subject,
      html,
      text,
      tags: ['admin', 'ordenes'],
    });
  }

  async sendPeriodicReport(params: {
    periodLabel: string;
    rows: Array<{ label: string; value: string }>;
  }): Promise<void> {
    if (!this.adminEmail) return;

    const { subject, html, text } = plantillas.periodicReport({
      companyName: this.companyName,
      periodLabel: params.periodLabel,
      rows: params.rows,
      dashboardUrl: this.frontendUrl ? `${this.frontendUrl}/reportes` : undefined,
    });

    await this.dispatch({
      to: [{ email: this.adminEmail }],
      subject,
      html,
      text,
      tags: ['admin', 'reportes'],
    });
  }

  // ------------------------------------------------------------------
  //  Correos al cliente
  // ------------------------------------------------------------------

  /** Enlace personal de seguimiento de la orden. */
  async sendTrackingLink(params: {
    to: MailRecipient;
    orderNumber: string;
    trackingUrl: string;
    equipment?: string;
  }): Promise<void> {
    const { subject, html, text } = plantillas.trackingLink({
      companyName: this.companyName,
      customerName: params.to.name ?? 'cliente',
      orderNumber: params.orderNumber,
      trackingUrl: params.trackingUrl,
      equipment: params.equipment,
    });

    await this.dispatch({
      to: [params.to],
      subject,
      html,
      text,
      tags: ['cliente', 'seguimiento'],
    });
  }

  /**
   * Correo al cliente armado con una plantilla editable del panel.
   *
   * Los códigos de verificación y de recuperación no pasan por aquí a
   * propósito: son parte del acceso al sistema y no deben depender de
   * un texto que alguien pueda editar o desactivar.
   */
  async sendFromTemplate(params: {
    to: MailRecipient;
    templateKey: string;
    title: string;
    subject: string;
    body: string;
    footerNote?: string;
  }): Promise<void> {
    const { subject, html, text } = plantillas.customerMessage({
      companyName: this.companyName,
      title: params.title,
      subject: params.subject,
      body: params.body,
      footerNote: params.footerNote,
    });

    await this.dispatch({
      to: [params.to],
      subject,
      html,
      text,
      tags: ['cliente', 'plantilla', params.templateKey],
    });
  }

  // ------------------------------------------------------------------
  //  Despacho
  // ------------------------------------------------------------------

  /** Encola el correo; si la cola no responde, lo envía directamente. */
  private async dispatch(job: SendMailJob, priority = 5): Promise<void> {
    try {
      await this.queue.add('send', job, { priority });
    } catch (queueError) {
      this.logger.warn(
        `No se pudo encolar el correo "${job.subject}" (${
          queueError instanceof Error ? queueError.message : queueError
        }). Se intenta el envío directo.`,
      );

      try {
        await this.brevo.send(job);
      } catch (sendError) {
        // Último recurso: queda registrado para que el administrador
        // sepa que el mensaje no llegó a destino.
        this.logger.error(
          `El correo "${job.subject}" para ${job.to.map((t) => t.email).join(', ')} ` +
            `no pudo entregarse: ${sendError instanceof Error ? sendError.message : sendError}`,
        );
      }
    }
  }
}
