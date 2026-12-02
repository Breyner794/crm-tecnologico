import { Module } from '@nestjs/common';

import { MaintenanceService } from './maintenance.service';
import { MaintenanceController } from './maintenance.controller';

/**
 * Respaldo, restauración y limpieza de datos. AuditModule y
 * SearchModule son globales, así que no hace falta importarlos.
 */
@Module({
  controllers: [MaintenanceController],
  providers: [MaintenanceService],
  exports: [MaintenanceService],
})
export class MaintenanceModule {}
