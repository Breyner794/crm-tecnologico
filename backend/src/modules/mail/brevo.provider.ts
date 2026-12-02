import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as Brevo from '@getbrevo/brevo';

import type { SendMailJob } from './mail.types';

/**
 * Cliente de Brevo. Encapsula el SDK para que el resto del código no
 * dependa de su forma concreta, y para poder funcionar en modo simulado
 * cuando MAIL_ENABLED=false (en desarrollo se escribe en el log en lugar
 * de gastar envíos reales).
 */
@Injectable()
export class BrevoProvider implements OnModuleInit {
  private readonly logger = new Logger(BrevoProvider.name);
  private api?: Brevo.TransactionalEmailsApi;
  private enabled = false;
  private sender!: { email: string; name: string };

  constructor(private readonly config: ConfigService) {}

  onModuleInit(): void {
    this.enabled = this.config.get<boolean>('mail.enabled', false);
    this.sender = {
      email: this.config.get<string>('mail.senderEmail', 'no-responder@localhost'),
      name: this.config.get<string>('mail.senderName', 'CRM Tecnológico'),
    };

    if (!this.enabled) {
      this.logger.warn(
        'Envío de correos desactivado (MAIL_ENABLED=false). Los mensajes se ' +
          'registrarán en el log en lugar de enviarse.',
      );
      return;
    }

    const apiKey = this.config.get<string>('mail.brevoApiKey');
    if (!apiKey) {
      // La validación del entorno ya lo impide, pero si alguien cambia la
      // configuración en caliente conviene degradar en vez de reventar.
      this.enabled = false;
      this.logger.error(
        'MAIL_ENABLED=true pero falta BREVO_API_KEY. Correos desactivados.',
      );
      return;
    }

    this.api = new Brevo.TransactionalEmailsApi();
    this.api.setApiKey(Brevo.TransactionalEmailsApiApiKeys.apiKey, apiKey);
    this.logger.log(`Brevo listo. Remitente: ${this.sender.name} <${this.sender.email}>`);
  }

  /**
   * Envía el correo. Devuelve el identificador del mensaje en Brevo, o
   * null en modo simulado. Lanza si el envío real falla, para que la
   * cola pueda reintentar.
   */
  async send(job: SendMailJob): Promise<string | null> {
    if (!this.enabled || !this.api) {
      this.logger.debug(
        `[correo simulado] Para: ${job.to.map((t) => t.email).join(', ')} | ` +
          `Asunto: ${job.subject}`,
      );
      return null;
    }

    const mensaje = new Brevo.SendSmtpEmail();
    mensaje.sender = this.sender;
    mensaje.to = job.to.map((t) => ({ email: t.email, name: t.name }));
    mensaje.subject = job.subject;
    mensaje.htmlContent = job.html;
    if (job.text) mensaje.textContent = job.text;
    if (job.replyTo)
      mensaje.replyTo = { email: job.replyTo.email, name: job.replyTo.name };
    if (job.tags?.length) mensaje.tags = job.tags;

    try {
      const respuesta = await this.api.sendTransacEmail(mensaje);
      const messageId = (respuesta.body as { messageId?: string } | undefined)?.messageId;
      this.logger.log(`Correo enviado a ${job.to[0]?.email}: ${job.subject}`);
      return messageId ?? null;
    } catch (error) {
      // El SDK envuelve el error HTTP; se extrae lo útil para el log.
      const detalle = this.describeError(error);
      this.logger.error(
        `Fallo al enviar "${job.subject}" a ${job.to[0]?.email}: ${detalle}`,
      );
      throw new Error(`Brevo rechazó el envío: ${detalle}`);
    }
  }

  isEnabled(): boolean {
    return this.enabled;
  }

  private describeError(error: unknown): string {
    if (error && typeof error === 'object') {
      const e = error as {
        response?: { statusCode?: number; body?: unknown };
        body?: { message?: string; code?: string };
        message?: string;
      };
      const codigo = e.response?.statusCode ? `HTTP ${e.response.statusCode}` : '';
      const cuerpo = e.body?.message ?? e.message ?? '';
      const clave = e.body?.code ? ` (${e.body.code})` : '';
      return [codigo, cuerpo + clave].filter(Boolean).join(' — ') || 'error desconocido';
    }
    return String(error);
  }
}
