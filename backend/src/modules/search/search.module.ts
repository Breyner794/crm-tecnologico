import { Global, Module } from '@nestjs/common';

import { SearchService } from './search.service';
import { SearchController } from './search.controller';

/**
 * Global: clientes, órdenes e inventario indexan sus cambios al guardar.
 */
@Global()
@Module({
  controllers: [SearchController],
  providers: [SearchService],
  exports: [SearchService],
})
export class SearchModule {}
