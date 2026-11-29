import { Module } from '@nestjs/common';

import { EquipmentService } from './equipment.service';
import { EquipmentTagsService } from './equipment-tags.service';
import { EquipmentController } from './equipment.controller';

@Module({
  controllers: [EquipmentController],
  providers: [EquipmentService, EquipmentTagsService],
  exports: [EquipmentService, EquipmentTagsService],
})
export class EquipmentModule {}
