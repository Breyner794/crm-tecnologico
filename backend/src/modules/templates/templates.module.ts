import { Global, Module } from '@nestjs/common';

import { TemplatesService } from './templates.service';
import { TemplatesController } from './templates.controller';

/**
 * Global: los documentos imprimibles y el módulo de correo piden
 * plantillas, igual que la configuración.
 */
@Global()
@Module({
  controllers: [TemplatesController],
  providers: [TemplatesService],
  exports: [TemplatesService],
})
export class TemplatesModule {}
