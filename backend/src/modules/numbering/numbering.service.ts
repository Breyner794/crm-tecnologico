import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';

import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import {
  claveFormato,
  CounterService,
  FORMATOS_POR_DEFECTO,
  NOMBRES_SERIE,
  SERIES,
  type CounterPrefix,
  type FormatoSerie,
} from '../../common/services/counter.service';
import { UpdateSeriesFormatDto } from './dto/numbering.dto';

/**
 * Numeración de órdenes, clientes, ventas y garantías.
 *
 * El taller decide cómo se llaman sus consecutivos, igual que ya hace
 * con las etiquetas que pega a los equipos. La regla importante es que
 * cambiar el formato **no renumera nada**: lo ya emitido conserva su
 * número, porque esos números viajan en documentos impresos, correos y
 * enlaces de seguimiento que el cliente ya tiene. El formato nuevo rige
 * a partir del siguiente registro.
 */
@Injectable()
export class NumberingService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly counters: CounterService,
    private readonly audit: AuditService,
  ) {}

  /** Las cuatro series con su formato, su vista previa y lo ya emitido. */
  async listar() {
    const year = new Date().getFullYear();

    return Promise.all(
      SERIES.map(async (serie) => {
        const formato = await this.counters.leerFormato(serie);
        const [emitidos, ultimo, siguiente] = await Promise.all([
          this.contarEmitidos(serie),
          this.ultimoEmitido(serie),
          this.previsualizar(serie, formato, year),
        ]);

        return {
          serie,
          nombre: NOMBRES_SERIE[serie],
          formato,
          porDefecto: FORMATOS_POR_DEFECTO[serie],
          personalizado: await this.estaPersonalizada(serie),
          year,
          siguiente,
          emitidos,
          ultimo,
        };
      }),
    );
  }

  async actualizar(
    serie: CounterPrefix,
    dto: UpdateSeriesFormatDto,
    actor: { id: string; email: string },
  ) {
    const anterior = await this.counters.leerFormato(serie);
    const porDefecto = FORMATOS_POR_DEFECTO[serie];

    const formato: FormatoSerie = {
      prefix: dto.prefix.trim(),
      includeYear: dto.includeYear ?? porDefecto.includeYear,
      padding: dto.padding ?? porDefecto.padding,
      startAt: dto.startAt ?? porDefecto.startAt,
    };

    await this.prisma.setting.upsert({
      where: { key: claveFormato(serie) },
      create: {
        key: claveFormato(serie),
        value: formato as unknown as Prisma.InputJsonValue,
        description: `Formato del consecutivo de ${NOMBRES_SERIE[serie].toLowerCase()}`,
        isPublic: false,
      },
      update: { value: formato as unknown as Prisma.InputJsonValue },
    });

    const year = new Date().getFullYear();

    // Reiniciar es borrar la fila del contador: la siguiente generación
    // la vuelve a crear arrancando en el número de inicio.
    if (dto.resetCounter) {
      await this.prisma.counter.deleteMany({ where: { id: `${serie}-${year}` } });
    }

    await this.audit.record({
      action: 'numbering.updated',
      entity: 'Setting',
      entityId: claveFormato(serie),
      summary:
        `Se cambió el formato del consecutivo de ${NOMBRES_SERIE[serie].toLowerCase()}` +
        (dto.resetCounter ? ' y se reinició el contador del año en curso.' : '.') +
        ' Los registros ya numerados conservan su número.',
      before: anterior,
      after: formato,
      actorId: actor.id,
      actorEmail: actor.email,
    });

    return {
      serie,
      nombre: NOMBRES_SERIE[serie],
      formato,
      porDefecto,
      personalizado: true,
      year,
      siguiente: await this.previsualizar(serie, formato, year),
      emitidos: await this.contarEmitidos(serie),
      ultimo: await this.ultimoEmitido(serie),
    };
  }

  /** Vuelve al formato que trae la aplicación. */
  async restablecer(serie: CounterPrefix, actor: { id: string; email: string }) {
    const anterior = await this.counters.leerFormato(serie);

    await this.prisma.setting.deleteMany({ where: { key: claveFormato(serie) } });

    await this.audit.record({
      action: 'numbering.updated',
      entity: 'Setting',
      entityId: claveFormato(serie),
      summary: `Se restableció el formato por defecto del consecutivo de ${NOMBRES_SERIE[
        serie
      ].toLowerCase()}`,
      before: anterior,
      after: FORMATOS_POR_DEFECTO[serie],
      actorId: actor.id,
      actorEmail: actor.email,
    });

    return this.listar();
  }

  // ------------------------------------------------------------------
  //  Interno
  // ------------------------------------------------------------------

  /**
   * Qué número saldría si ahora mismo se creara un registro, sin
   * consumirlo. Se salta los que ya estén emitidos, igual que hace el
   * generador real.
   */
  private async previsualizar(
    serie: CounterPrefix,
    formato: FormatoSerie,
    year: number,
  ): Promise<string> {
    const counter = await this.prisma.counter.findUnique({
      where: { id: `${serie}-${year}` },
    });

    let numero = counter ? Math.max(counter.value + 1, formato.startAt) : formato.startAt;

    for (let intento = 0; intento < 1000; intento += 1) {
      const candidato = this.counters.formatear(formato, numero, year);
      if (!(await this.counters.estaEnUso(serie, candidato, this.prisma))) {
        return candidato;
      }
      numero += 1;
    }

    return this.counters.formatear(formato, numero, year);
  }

  private async estaPersonalizada(serie: CounterPrefix): Promise<boolean> {
    const ajuste = await this.prisma.setting.findUnique({
      where: { key: claveFormato(serie) },
      select: { key: true },
    });

    return Boolean(ajuste);
  }

  private contarEmitidos(serie: CounterPrefix): Promise<number> {
    switch (serie) {
      case 'ORD':
        return this.prisma.serviceOrder.count();
      case 'CLI':
        return this.prisma.customer.count();
      case 'VTA':
        return this.prisma.sale.count();
      case 'GAR':
        return this.prisma.warranty.count();
    }
  }

  private async ultimoEmitido(serie: CounterPrefix): Promise<string | null> {
    switch (serie) {
      case 'ORD': {
        const fila = await this.prisma.serviceOrder.findFirst({
          orderBy: { createdAt: 'desc' },
          select: { orderNumber: true },
        });
        return fila?.orderNumber ?? null;
      }
      case 'CLI': {
        const fila = await this.prisma.customer.findFirst({
          orderBy: { createdAt: 'desc' },
          select: { code: true },
        });
        return fila?.code ?? null;
      }
      case 'VTA': {
        const fila = await this.prisma.sale.findFirst({
          orderBy: { createdAt: 'desc' },
          select: { saleNumber: true },
        });
        return fila?.saleNumber ?? null;
      }
      case 'GAR': {
        const fila = await this.prisma.warranty.findFirst({
          orderBy: { createdAt: 'desc' },
          select: { code: true },
        });
        return fila?.code ?? null;
      }
    }
  }
}
