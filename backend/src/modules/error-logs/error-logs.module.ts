import { Global, Module } from '@nestjs/common';

import { ErrorLogsService } from './error-logs.service';
import { ErrorLogsController } from './error-logs.controller';

/**
 * Global porque el filtro de excepciones, que es global, escribe aquí
 * todos los fallos 5xx de la aplicación.
 */
@Global()
@Module({
  controllers: [ErrorLogsController],
  providers: [ErrorLogsService],
  exports: [ErrorLogsService],
})
export class ErrorLogsModule {}
