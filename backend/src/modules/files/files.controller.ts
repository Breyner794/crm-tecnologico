import {
  Controller,
  Get,
  Param,
  Post,
  Query,
  Res,
  StreamableFile,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  ApiBearerAuth,
  ApiBody,
  ApiConsumes,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import type { Response } from 'express';

import { CurrentUser, Public } from '../../common/decorators';
import { FilesService } from './files.service';

/**
 * Subida y entrega de archivos: evidencias de las órdenes, documentación
 * técnica y firmas de entrega.
 *
 * Ambos roles pueden subir: el técnico necesita adjuntar las fotos del
 * antes y el después, y aportar documentación.
 */
@ApiTags('archivos')
@ApiBearerAuth('access-token')
@Controller({ path: 'files', version: '1' })
export class FilesController {
  constructor(private readonly files: FilesService) {}

  @Post('subir')
  @UseInterceptors(FileInterceptor('file'))
  @ApiConsumes('multipart/form-data')
  @ApiOperation({
    summary: 'Subir un archivo y obtener la ruta para asociarlo a un registro',
  })
  @ApiBody({
    schema: {
      type: 'object',
      properties: {
        file: { type: 'string', format: 'binary' },
        carpeta: {
          type: 'string',
          enum: ['evidencias', 'documentacion', 'firmas'],
          default: 'evidencias',
        },
        referencia: {
          type: 'string',
          description: 'Agrupa el archivo, por ejemplo el número de orden',
        },
      },
    },
  })
  async upload(
    @UploadedFile() file: Express.Multer.File,
    @Query('carpeta') carpeta: 'evidencias' | 'documentacion' | 'firmas' = 'evidencias',
    @Query('referencia') referencia?: string,
    @CurrentUser('email') email?: string,
  ) {
    const resultado = await this.files.save(file, carpeta, referencia);
    return { ...resultado, uploadedBy: email };
  }

  /**
   * Entrega el archivo.
   *
   * Las rutas tienen la forma `carpeta/AAAA-MM/nombre` y, cuando el
   * archivo se agrupó por una referencia, `carpeta/AAAA-MM/ref/nombre`.
   * Se declaran los dos casos de forma explícita en lugar de usar un
   * comodín: así la ruta queda acotada y el servicio solo tiene que
   * comprobar que no se salga del directorio de almacenamiento.
   *
   * La lectura es pública a propósito. El navegador pide las imágenes
   * con una etiqueta `<img>`, que no envía la cabecera de autorización,
   * y la página de seguimiento del cliente necesita mostrar las
   * evidencias marcadas como visibles sin tener sesión. La protección
   * está en el nombre: cada archivo se guarda con un identificador
   * aleatorio de 128 bits, imposible de adivinar o enumerar. La subida,
   * en cambio, sigue exigiendo sesión.
   */
  @Public()
  @Get(':folder/:period/:filename')
  @ApiOperation({ summary: 'Descargar un archivo almacenado' })
  download(
    @Param('folder') folder: string,
    @Param('period') period: string,
    @Param('filename') filename: string,
    @Res({ passthrough: true }) response: Response,
  ): Promise<StreamableFile> {
    return this.stream(`${folder}/${period}/${filename}`, response);
  }

  @Public()
  @Get(':folder/:period/:reference/:filename')
  @ApiOperation({ summary: 'Descargar un archivo agrupado por referencia' })
  downloadGrouped(
    @Param('folder') folder: string,
    @Param('period') period: string,
    @Param('reference') reference: string,
    @Param('filename') filename: string,
    @Res({ passthrough: true }) response: Response,
  ): Promise<StreamableFile> {
    return this.stream(`${folder}/${period}/${reference}/${filename}`, response);
  }

  private async stream(
    rutaRelativa: string,
    response: Response,
  ): Promise<StreamableFile> {
    const { stream, sizeBytes, fileName } = await this.files.getReadStream(rutaRelativa);

    response.set({
      'Content-Length': String(sizeBytes),
      // `inline` para que las fotos se vean en el navegador en lugar de
      // descargarse; el nombre se mantiene por si se guardan.
      'Content-Disposition': `inline; filename="${fileName}"`,
      // Los archivos no cambian: su nombre es único por diseño.
      'Cache-Control': 'private, max-age=86400',
    });

    return new StreamableFile(stream);
  }
}
