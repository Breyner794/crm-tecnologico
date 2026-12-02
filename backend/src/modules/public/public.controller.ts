import {
  Controller,
  DefaultValuePipe,
  Get,
  Param,
  ParseIntPipe,
  Query,
} from '@nestjs/common';
import { OrderStatus } from '@prisma/client';
import { Throttle } from '@nestjs/throttler';
import { ApiOperation, ApiTags } from '@nestjs/swagger';

import { AdminOnly, Public } from '../../common/decorators';
import { PublicService } from './public.service';

/**
 * Rutas sin autenticación.
 *
 * El límite de peticiones es estricto: estas rutas son el único punto de
 * la aplicación accesible desde fuera sin credenciales, y el método de
 * consulta por número de orden hay que protegerlo de intentos por
 * fuerza bruta.
 */
@ApiTags('publico')
@Controller({ path: 'publico', version: '1' })
export class PublicController {
  constructor(private readonly publicService: PublicService) {}

  @Public()
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @Get('info')
  @ApiOperation({ summary: 'Datos del taller visibles sin iniciar sesión' })
  info() {
    return this.publicService.getPublicInfo();
  }

  @Public()
  // Limitado con holgura: la pantalla del local refresca cada pocos segundos.
  @Throttle({ default: { limit: 120, ttl: 60_000 } })
  @Get('tablero')
  @ApiOperation({
    summary:
      'Tablero de órdenes pendientes. Solo número de orden, descripción y estado: ' +
      'sin nombres, teléfonos ni correos.',
  })
  board(
    @Query('limit', new DefaultValuePipe(100), ParseIntPipe) limit: number,
    @Query('status') status?: string,
  ) {
    const estados = status
      ? (status
          .split(',')
          .map((s) => s.trim().toUpperCase())
          .filter((s): s is OrderStatus => s in OrderStatus) as OrderStatus[])
      : undefined;

    return this.publicService.getPendingBoard({ status: estados, limit });
  }

  @Public()
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @Get('seguimiento/consultar')
  @ApiOperation({
    summary: 'Consultar una orden con el número y el teléfono o documento del titular',
  })
  trackByNumber(
    @Query('orden') orderNumber: string,
    @Query('dato') verification: string,
  ) {
    return this.publicService.trackByOrderNumber(orderNumber ?? '', verification ?? '');
  }

  @Public()
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  @Get('seguimiento/:token')
  @ApiOperation({ summary: 'Seguimiento mediante el enlace firmado del cliente' })
  trackByToken(@Param('token') token: string) {
    return this.publicService.trackBySignedToken(token);
  }
}

/**
 * El tablero también se expone bajo una ruta autenticada, para la
 * pantalla interna del administrador. Es el mismo contenido depurado:
 * así la vista que se proyecta en el local no depende de una sesión
 * abierta, y el administrador puede revisarla desde su panel.
 */
@ApiTags('publico')
@Controller({ path: 'tablero', version: '1' })
export class BoardController {
  constructor(private readonly publicService: PublicService) {}

  @AdminOnly()
  @Get()
  @ApiOperation({ summary: 'Tablero de pendientes para la pantalla del local' })
  board(@Query('limit', new DefaultValuePipe(100), ParseIntPipe) limit: number) {
    return this.publicService.getPendingBoard({ limit });
  }
}
