import {
  Controller,
  DefaultValuePipe,
  Get,
  ParseIntPipe,
  Post,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';

import { AdminOnly, Audit } from '../../common/decorators';
import { SearchService } from './search.service';

@ApiTags('busqueda')
@ApiBearerAuth('access-token')
@AdminOnly()
@Controller({ path: 'busqueda', version: '1' })
export class SearchController {
  constructor(private readonly search: SearchService) {}

  @Get()
  @ApiOperation({ summary: 'Búsqueda global en clientes, órdenes e inventario' })
  searchGlobal(
    @Query('limit', new DefaultValuePipe(5), ParseIntPipe) limit: number,
    @Query('q') term?: string,
  ) {
    return this.search.searchGlobal(term ?? '', limit);
  }

  @Post('reindexar')
  @ApiOperation({ summary: 'Reconstruir los índices de búsqueda' })
  @Audit({ action: 'search.reindexed', entity: 'Search' })
  reindex() {
    return this.search.reindexAll();
  }
}
