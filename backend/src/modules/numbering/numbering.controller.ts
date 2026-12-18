import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Put,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';

import { AdminOnly, CurrentUser } from '../../common/decorators';
import type { AuthenticatedUser } from '../../common/decorators';
import { SERIES, type CounterPrefix } from '../../common/services/counter.service';
import { NumberingService } from './numbering.service';
import { UpdateSeriesFormatDto } from './dto/numbering.dto';

@ApiTags('configuracion')
@ApiBearerAuth('access-token')
@AdminOnly()
@Controller({ path: 'numeracion', version: '1' })
export class NumberingController {
  constructor(private readonly numbering: NumberingService) {}

  @Get()
  @ApiOperation({ summary: 'Formato y estado de cada consecutivo' })
  listar() {
    return this.numbering.listar();
  }

  @Put(':serie')
  @ApiOperation({ summary: 'Cambiar el formato de un consecutivo' })
  actualizar(
    @Param('serie') serie: string,
    @Body() dto: UpdateSeriesFormatDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.numbering.actualizar(this.validarSerie(serie), dto, actor);
  }

  @Delete(':serie')
  @ApiOperation({ summary: 'Volver al formato por defecto del consecutivo' })
  restablecer(@Param('serie') serie: string, @CurrentUser() actor: AuthenticatedUser) {
    return this.numbering.restablecer(this.validarSerie(serie), actor);
  }

  private validarSerie(valor: string): CounterPrefix {
    const serie = valor.toUpperCase() as CounterPrefix;

    if (!SERIES.includes(serie)) {
      throw new BadRequestException(
        `Consecutivo desconocido: «${valor}». Son ${SERIES.join(', ')}.`,
      );
    }

    return serie;
  }
}
