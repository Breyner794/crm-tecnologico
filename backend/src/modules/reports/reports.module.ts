import { Module } from '@nestjs/common';

import { ReportsService } from './reports.service';
import { ReportsController } from './reports.controller';
import { ReportsExportService } from './reports-export.service';
import { ReportsScheduler } from './reports.scheduler';
import { WarrantiesModule } from '../warranties/warranties.module';

@Module({
  imports: [WarrantiesModule],
  controllers: [ReportsController],
  providers: [ReportsService, ReportsExportService, ReportsScheduler],
  exports: [ReportsService],
})
export class ReportsModule {}
