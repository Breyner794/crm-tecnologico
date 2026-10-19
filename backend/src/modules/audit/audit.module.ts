import { Global, Module } from '@nestjs/common';

import { AuditService } from './audit.service';
import { AuditController } from './audit.controller';

/**
 * Global: el interceptor de auditoría y casi todos los servicios de
 * dominio necesitan escribir en la bitácora.
 */
@Global()
@Module({
  controllers: [AuditController],
  providers: [AuditService],
  exports: [AuditService],
})
export class AuditModule {}
