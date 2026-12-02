import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';

import { AdminOnly, Audit, CurrentUser } from '../../common/decorators';
import type { AuthenticatedUser } from '../../common/decorators';
import { WarrantiesService } from './warranties.service';
import {
  ClaimWarrantyDto,
  QueryWarrantiesDto,
  VoidWarrantyDto,
} from './dto/warranty.dto';

@ApiTags('garantias')
@ApiBearerAuth('access-token')
@AdminOnly()
@Controller({ path: 'garantias', version: '1' })
export class WarrantiesController {
  constructor(private readonly warranties: WarrantiesService) {}

  @Get()
  @ApiOperation({ summary: 'Listar garantías con filtros' })
  findAll(@Query() query: QueryWarrantiesDto) {
    return this.warranties.findAll(query);
  }

  @Get('resumen')
  @ApiOperation({ summary: 'Resumen por estado y próximas a vencer' })
  summary() {
    return this.warranties.getSummary();
  }

  @Get('verificar')
  @ApiOperation({
    summary: 'Comprobar garantía por código, serie o número de orden/venta',
  })
  check(@Query('q') term: string) {
    return this.warranties.check(term ?? '');
  }

  @Get(':id')
  @ApiOperation({ summary: 'Detalle del registro de garantía' })
  findOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.warranties.findOne(id);
  }

  @Post(':id/reclamar')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Registrar que el cliente hizo valer la garantía' })
  @Audit({ action: 'warranty.claimed', entity: 'Warranty', entityIdFrom: 'params' })
  claim(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ClaimWarrantyDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.warranties.claim(id, dto, actor);
  }

  @Post(':id/anular')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Anular la garantía indicando el motivo' })
  @Audit({ action: 'warranty.voided', entity: 'Warranty', entityIdFrom: 'params' })
  voidWarranty(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: VoidWarrantyDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.warranties.void(id, dto, actor);
  }
}
