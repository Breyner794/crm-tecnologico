import {
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Res,
  StreamableFile,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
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
  async intake(
    @Param('id', ParseUUIDPipe) id: string,
    @Res({ passthrough: true }) response: Response,
  ): Promise<StreamableFile> {
    const { buffer, fileName } = await this.documents.buildIntakeReceipt(id);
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
  async order(
    @Param('id', ParseUUIDPipe) id: string,
    @Res({ passthrough: true }) response: Response,
  ): Promise<StreamableFile> {
    const { buffer, fileName } = await this.documents.buildOrderDocument(id);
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
