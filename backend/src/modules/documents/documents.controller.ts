import {
  BadRequestException,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Query,
  Res,
  StreamableFile,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';

import { AdminOnly, Audit } from '../../common/decorators';
import { DocumentsService } from './documents.service';

/**
 * Descarga de documentos imprimibles.
 *
 * El comprobante de recepción y la orden los puede emitir cualquiera del
 * personal: el técnico también necesita imprimir la orden al entregar un
 * equipo. El comprobante de venta es administrativo.
 */
@ApiTags('documentos')
@ApiBearerAuth('access-token')
@Controller({ path: 'documentos', version: '1' })
export class DocumentsController {
  constructor(private readonly documents: DocumentsService) {}

  @Get('ordenes/:id/recepcion')
  @ApiOperation({
    summary:
      'Comprobante de recepción: estado del equipo, accesorios y notas del cliente',
  })
  @Audit({
    action: 'document.intake_printed',
    entity: 'ServiceOrder',
    entityIdFrom: 'params',
    summary: 'Se imprimió el comprobante de recepción',
  })
  @ApiQuery({ name: 'garantia', required: false, description: 'Número de la garantía' })
  async intake(
    @Param('id', ParseUUIDPipe) id: string,
    @Res({ passthrough: true }) response: Response,
    @Query('garantia') garantia?: string,
  ): Promise<StreamableFile> {
    const { buffer, fileName } = await this.documents.buildIntakeReceipt(
      id,
      this.numeroGarantia(garantia),
    );
    return this.sendPdf(response, buffer, fileName);
  }

  @Get('ordenes/:id')
  @ApiOperation({
    summary: 'Orden de servicio para el cliente: qué se hizo, qué se instaló y garantías',
  })
  @Audit({
    action: 'document.order_printed',
    entity: 'ServiceOrder',
    entityIdFrom: 'params',
    summary: 'Se imprimió la orden de servicio',
  })
  @ApiQuery({ name: 'garantia', required: false, description: 'Número de la garantía' })
  async order(
    @Param('id', ParseUUIDPipe) id: string,
    @Res({ passthrough: true }) response: Response,
    @Query('garantia') garantia?: string,
  ): Promise<StreamableFile> {
    const { buffer, fileName } = await this.documents.buildOrderDocument(
      id,
      this.numeroGarantia(garantia),
    );
    return this.sendPdf(response, buffer, fileName);
  }

  @Get('ventas/:id')
  @AdminOnly()
  @ApiOperation({ summary: 'Comprobante de venta con el detalle de garantías' })
  @Audit({
    action: 'document.sale_printed',
    entity: 'Sale',
    entityIdFrom: 'params',
    summary: 'Se imprimió el comprobante de venta',
  })
  async sale(
    @Param('id', ParseUUIDPipe) id: string,
    @Res({ passthrough: true }) response: Response,
  ): Promise<StreamableFile> {
    const { buffer, fileName } = await this.documents.buildSaleDocument(id);
    return this.sendPdf(response, buffer, fileName);
  }

  // ------------------------------------------------------------------

  /**
   * `?garantia=n` es opcional: sin él se emite el documento del servicio
   * original. Se interpreta aquí porque `ParseIntPipe` de esta versión
   * de Nest rechaza el parámetro ausente.
   */
  private numeroGarantia(valor?: string): number | undefined {
    if (valor === undefined || valor === '') return undefined;

    const numero = Number(valor);
    if (!Number.isInteger(numero) || numero < 1) {
      throw new BadRequestException('El número de garantía no es válido');
    }
    return numero;
  }

  private sendPdf(response: Response, buffer: Buffer, fileName: string): StreamableFile {
    response.set({
      'Content-Type': 'application/pdf',
      // `inline` abre el PDF en el navegador, que es lo que se quiere
      // para revisarlo antes de imprimir.
      'Content-Disposition': `inline; filename="${fileName}"`,
      'Content-Length': String(buffer.length),
      'Cache-Control': 'no-store',
    });

    return new StreamableFile(buffer);
  }
}
