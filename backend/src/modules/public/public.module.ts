import { Module } from '@nestjs/common';

import { PublicService } from './public.service';
import { BoardController, PublicController } from './public.controller';

@Module({
  controllers: [PublicController, BoardController],
  providers: [PublicService],
  exports: [PublicService],
})
export class PublicModule {}
