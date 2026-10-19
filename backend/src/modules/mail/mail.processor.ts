import { OnWorkerEvent, Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import { Job } from 'bullmq';

import { BrevoProvider } from './brevo.provider';
import { MAIL_QUEUE, SendMailJob } from './mail.types';

/**
 * Trabajador de la cola de correos. BullMQ reintenta con espera
 * exponencial según la configuración global, así que aquí solo hay que
 * dejar propagar el error para que el reintento ocurra.
 */
@Processor(MAIL_QUEUE, { concurrency: 5 })
export class MailProcessor extends WorkerHost {
  private readonly logger = new Logger(MailProcessor.name);

  constructor(private readonly brevo: BrevoProvider) {
    super();
  }

  async process(job: Job<SendMailJob>): Promise<{ messageId: string | null }> {
    const messageId = await this.brevo.send(job.data);
    return { messageId };
  }

  /**
   * BullMQ expone los fallos como evento del trabajador, no como un
   * método que se pueda sobrescribir: sin este decorador el aviso no
   * llegaría nunca y los correos perdidos pasarían desapercibidos.
   */
  @OnWorkerEvent('failed')
  onFailed(job: Job<SendMailJob>, error: Error): void {
    const intentos = job.attemptsMade;
    const maximo = job.opts.attempts ?? 1;

    if (intentos >= maximo) {
      this.logger.error(
        `Correo descartado tras ${intentos} intentos — "${job.data.subject}" para ` +
          `${job.data.to.map((t) => t.email).join(', ')}: ${error.message}`,
      );
    } else {
      this.logger.warn(
        `Intento ${intentos}/${maximo} fallido para "${job.data.subject}": ${error.message}`,
      );
    }
  }
}
