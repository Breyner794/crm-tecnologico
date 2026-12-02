import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Post,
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

import { AdminOnly, CurrentUser } from '../../common/decorators';
import type { AuthenticatedUser } from '../../common/decorators';
import { MaintenanceService } from './maintenance.service';
import { ClearDataDto, RestoreDto } from './dto/maintenance.dto';

/** Un respaldo es texto: 64 MB dan de sobra y acotan el abuso. */
const MAXIMO_RESPALDO_BYTES = 64 * 1024 * 1024;

/**
 * Mantenimiento de datos. Solo para el administrador: aquí se descarga
 * el respaldo, se vacían los datos de prueba y se restaura si hace
 * falta. Las tres operaciones quedan en la bitácora de auditoría.
 */
@ApiTags('mantenimiento')
@ApiBearerAuth('access-token')
@AdminOnly()
@Controller({ path: 'mantenimiento', version: '1' })
export class MaintenanceController {
  constructor(private readonly maintenance: MaintenanceService) {}

  @Get('resumen')
  @ApiOperation({ summary: 'Cuántos registros hay en cada tabla' })
  resumen() {
    return this.maintenance.resumen();
  }

  @Get('respaldo')
  @ApiOperation({ summary: 'Descargar un respaldo completo en JSON' })
  async respaldo(
    @CurrentUser() actor: AuthenticatedUser,
    @Res({ passthrough: true }) response: Response,
  ): Promise<StreamableFile> {
    const respaldo = await this.maintenance.respaldar(actor);
    const nombre = this.maintenance.nombreArchivo();

    response.set({
      'Content-Type': 'application/json; charset=utf-8',
      'Content-Disposition': `attachment; filename="${nombre}"`,
    });

    return new StreamableFile(Buffer.from(JSON.stringify(respaldo), 'utf-8'));
  }

  @Post('limpiar')
  @ApiOperation({
    summary: 'Vaciar los datos conservando las cuentas de usuario',
  })
  limpiar(@Body() dto: ClearDataDto, @CurrentUser() actor: AuthenticatedUser) {
    return this.maintenance.limpiar(
      {
        incluirConfiguracion: dto.incluirConfiguracion,
        conservarAuditoria: dto.conservarAuditoria,
        cerrarSesiones: dto.cerrarSesiones,
      },
      actor,
    );
  }

  @Post('restaurar')
  @ApiOperation({ summary: 'Restaurar la base desde un archivo de respaldo' })
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      required: ['file', 'confirmacion'],
      properties: {
        file: { type: 'string', format: 'binary' },
        confirmacion: { type: 'string', example: 'RESTAURAR' },
      },
    },
  })
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: MAXIMO_RESPALDO_BYTES, files: 1 },
    }),
  )
  async restaurar(
    @UploadedFile() file: Express.Multer.File | undefined,
    @Body() dto: RestoreDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    if (!file?.buffer?.length) {
      throw new BadRequestException('Debes adjuntar el archivo de respaldo');
    }

    let contenido: unknown;
    try {
      contenido = JSON.parse(file.buffer.toString('utf-8'));
    } catch {
      throw new BadRequestException(
        'El archivo no es un JSON válido. Usa el respaldo tal como se descargó.',
      );
    }

    return this.maintenance.restaurar(contenido, actor);
  }
}
