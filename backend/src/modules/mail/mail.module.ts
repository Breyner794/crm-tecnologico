import { Global, Module } from '@nestjs/common';
import { BullModule } from '@nestjs/bullmq';

import { BrevoProvider } from './brevo.provider';
import { MailService } from './mail.service';
import { MailProcessor } from './mail.processor';
import { MAIL_QUEUE } from './mail.types';

/**
 * Global: autenticación, órdenes, errores y reportes envían correos.
 */
@Global()
@Module({
  imports: [BullModule.registerQueue({ name: MAIL_QUEUE })],
  providers: [BrevoProvider, MailService, MailProcessor],
  exports: [MailService],
})
export class MailModule {}
