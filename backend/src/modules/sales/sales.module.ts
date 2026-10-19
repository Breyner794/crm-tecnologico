import { Module } from '@nestjs/common';

import { SalesService } from './sales.service';
import { SalesController } from './sales.controller';
import { WarrantiesModule } from '../warranties/warranties.module';

@Module({
  imports: [WarrantiesModule],
  controllers: [SalesController],
  providers: [SalesService],
  exports: [SalesService],
})
export class SalesModule {}
