/**
 * Respaldo, restauración y limpieza de datos.
 *
 * Pensado para el momento en que el taller termina las pruebas y quiere
 * empezar a trabajar con datos reales: se descarga un respaldo, se
 * vacían los datos de ejemplo y, si algo salió mal, se restaura.
 *
 * Las cuentas de usuario nunca se borran en la limpieza — sin ellas
 * nadie podría volver a entrar.
 */

import {
  BadRequestException,
  Injectable,
  InternalServerErrorException,
  Logger,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';

import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { SearchService } from '../search/search.service';
import type { AuthenticatedUser } from '../../common/decorators';
import {
  AUTORRELACIONES,
  FORMATO_RESPALDO,
  TABLAS,
  TABLAS_INTOCABLES,
  TABLAS_RESPALDO,
  VERSION_RESPALDO,
  tablasALimpiar,
  type OpcionesLimpieza,
  type Respaldo,
} from './maintenance.tables';

/** Límite generoso: una transacción de restauración puede tardar. */
const TIMEOUT_TRANSACCION_MS = 180_000;

/** Tamaño de lote al reinsertar, para no armar sentencias enormes. */
const LOTE = 500;

type DelegadoPrisma = {
  count: (args?: unknown) => Promise<number>;
  findMany: (args?: unknown) => Promise<Array<Record<string, unknown>>>;
  createMany: (args: unknown) => Promise<{ count: number }>;
  update: (args: unknown) => Promise<unknown>;
};

export interface ResumenTabla {
  tabla: string;
  etiqueta: string;
  grupo: string;
  filas: number;
}

export interface ResultadoLimpieza {
  tablasVaciadas: string[];
  registrosBorrados: number;
  usuariosConservados: number;
}

export interface ResultadoRestauracion {
  tablasRestauradas: number;
  registrosInsertados: number;
  generadoEn: string;
  cuentaReinsertada: boolean;
}

@Injectable()
export class MaintenanceService {
  private readonly logger = new Logger(MaintenanceService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly search: SearchService,
  ) {}

  // ------------------------------------------------------------------
  //  Resumen
  // ------------------------------------------------------------------

  /** Cuántas filas tiene cada tabla, para mostrarlo antes de borrar. */
  async resumen(): Promise<{
    tablas: ResumenTabla[];
    totalOperativo: number;
    usuarios: number;
  }> {
    const tablas: ResumenTabla[] = [];

    for (const definicion of TABLAS) {
      const filas = await this.delegado(definicion.modelo).count();
      tablas.push({
        tabla: definicion.tabla,
        etiqueta: definicion.etiqueta,
        grupo: definicion.grupo,
        filas,
      });
    }

    return {
      tablas,
      totalOperativo: tablas
        .filter((t) => t.grupo === 'operativo')
        .reduce((suma, t) => suma + t.filas, 0),
      usuarios: tablas.find((t) => t.tabla === 'users')?.filas ?? 0,
    };
  }

  // ------------------------------------------------------------------
  //  Respaldo
  // ------------------------------------------------------------------

  /**
   * Arma el respaldo completo. Incluye los usuarios (con su hash de
   * contraseña, que es lo que permite volver al estado exacto) y deja
   * fuera las sesiones y los códigos de un solo uso.
   */
  async respaldar(actor?: AuthenticatedUser): Promise<Respaldo> {
    const tablas: Respaldo['tablas'] = {};

    for (const definicion of TABLAS_RESPALDO) {
      // Sin orderBy: no todas las tablas tienen `createdAt`, y el orden
      // dentro de cada tabla no influye en la restauración.
      tablas[definicion.tabla] = await this.delegado(definicion.modelo).findMany();
    }

    const respaldo: Respaldo = {
      formato: FORMATO_RESPALDO,
      version: VERSION_RESPALDO,
      generadoEn: new Date().toISOString(),
      generadoPor: actor?.email,
      tablas,
    };

    await this.audit.record({
      action: 'maintenance.backup_downloaded',
      entity: 'Database',
      summary: `Respaldo con ${this.contarFilas(tablas)} registros`,
      actorId: actor?.id,
      actorEmail: actor?.email,
      actorRole: actor?.role,
    });

    return respaldo;
  }

  /** Nombre sugerido del archivo de respaldo. */
  nombreArchivo(fecha = new Date()): string {
    const marca = fecha.toISOString().slice(0, 16).replace(/[:T]/g, '-');
    return `crm-respaldo-${marca}.json`;
  }

  // ------------------------------------------------------------------
  //  Limpieza
  // ------------------------------------------------------------------

  /**
   * Vacía los datos conservando las cuentas de usuario. Un solo
   * TRUNCATE con todas las tablas evita problemas de orden entre claves
   * foráneas y reinicia los consecutivos.
   */
  async limpiar(
    opciones: OpcionesLimpieza,
    actor?: AuthenticatedUser,
  ): Promise<ResultadoLimpieza> {
    const existentes = await this.tablasExistentes();
    const objetivo = tablasALimpiar(opciones).filter((t) => existentes.has(t));

    if (objetivo.length === 0) {
      throw new BadRequestException('No hay tablas que limpiar');
    }

    let registros = 0;
    for (const tabla of objetivo) {
      const definicion = TABLAS.find((t) => t.tabla === tabla);
      if (definicion) registros += await this.delegado(definicion.modelo).count();
    }

    await this.truncar(objetivo);

    const usuarios = await this.prisma.user.count();

    await this.audit.record({
      action: 'maintenance.data_cleared',
      entity: 'Database',
      summary:
        `Limpieza de ${registros} registros en ${objetivo.length} tablas; ` +
        `${usuarios} usuarios conservados`,
      after: { tablas: objetivo, opciones },
      actorId: actor?.id,
      actorEmail: actor?.email,
      actorRole: actor?.role,
    });

    await this.vaciarIndices();

    this.logger.warn(
      `Limpieza de datos ejecutada por ${actor?.email ?? 'consola'}: ` +
        `${registros} registros en ${objetivo.length} tablas`,
    );

    return {
      tablasVaciadas: objetivo,
      registrosBorrados: registros,
      usuariosConservados: usuarios,
    };
  }

  // ------------------------------------------------------------------
  //  Restauración
  // ------------------------------------------------------------------

  /**
   * Reemplaza el contenido de la base por el del respaldo. Todo ocurre
   * en una transacción: si algo falla, la base queda como estaba.
   *
   * Si la cuenta de quien restaura no viene en el respaldo, se vuelve a
   * insertar al final — de lo contrario se quedaría fuera del sistema
   * que acaba de restaurar.
   */
  async restaurar(
    contenido: unknown,
    actor?: AuthenticatedUser,
  ): Promise<ResultadoRestauracion> {
    const respaldo = this.validarRespaldo(contenido);
    const existentes = await this.tablasExistentes();

    const aRestaurar = TABLAS_RESPALDO.filter(
      (t) => existentes.has(t.tabla) && Array.isArray(respaldo.tablas[t.tabla]),
    );

    if (aRestaurar.length === 0) {
      throw new BadRequestException(
        'El respaldo no contiene ninguna tabla que exista en esta base de datos',
      );
    }

    // La cuenta propia se guarda antes de vaciar: si el respaldo es de
    // antes de que existiera, hay que devolverla.
    const cuentaPropia = actor
      ? await this.prisma.user.findUnique({ where: { id: actor.id } })
      : null;

    const filasUsuarios = respaldo.tablas['users'] ?? [];
    const cuentaEnRespaldo = filasUsuarios.some(
      (fila) => fila.id === actor?.id || fila.email === actor?.email,
    );

    let insertados = 0;

    try {
      await this.prisma.$transaction(
        async (tx) => {
          // Se vacía todo lo que el respaldo va a reemplazar, usuarios
          // incluidos: una restauración devuelve el estado exacto.
          const aVaciar = [
            ...aRestaurar.map((t) => t.tabla),
            'refresh_tokens',
            'verification_codes',
          ].filter((t) => existentes.has(t));

          await tx.$executeRawUnsafe(
            `TRUNCATE TABLE ${aVaciar
              .map((t) => `"${t}"`)
              .join(', ')} RESTART IDENTITY CASCADE`,
          );

          for (const definicion of aRestaurar) {
            const filas = respaldo.tablas[definicion.tabla] ?? [];
            if (filas.length === 0) continue;

            const campoPadre = AUTORRELACIONES[definicion.tabla];
            const delegado = this.delegado(definicion.modelo, tx);

            // Auto-relación: primero sin padre, después se enlaza.
            const preparadas = campoPadre
              ? filas.map((fila) => ({ ...fila, [campoPadre]: null }))
              : filas;

            for (let i = 0; i < preparadas.length; i += LOTE) {
              const lote = preparadas.slice(i, i + LOTE);
              const { count } = await delegado.createMany({ data: lote });
              insertados += count;
            }

            if (campoPadre) {
              for (const fila of filas) {
                if (!fila[campoPadre]) continue;
                await delegado.update({
                  where: { id: fila.id },
                  data: { [campoPadre]: fila[campoPadre] },
                });
              }
            }
          }

          // Devolver la cuenta propia si el respaldo no la traía.
          if (cuentaPropia && !cuentaEnRespaldo) {
            // Por el delegado genérico: el tipo estricto de Prisma no
            // acepta un registro leído tal cual cuando trae JSON nulo.
            await this.delegado('user', tx).createMany({ data: [cuentaPropia] });
          }
        },
        { timeout: TIMEOUT_TRANSACCION_MS, maxWait: 15_000 },
      );
    } catch (error) {
      const detalle = error instanceof Error ? error.message : String(error);
      this.logger.error(`Falló la restauración: ${detalle}`);
      throw new BadRequestException(
        `No se pudo restaurar el respaldo (no se cambió nada): ${detalle}`,
      );
    }

    await this.audit.record({
      action: 'maintenance.backup_restored',
      entity: 'Database',
      summary:
        `Restauración de ${insertados} registros en ${aRestaurar.length} tablas ` +
        `desde un respaldo del ${respaldo.generadoEn}`,
      actorId: actor?.id,
      actorEmail: actor?.email,
      actorRole: actor?.role,
    });

    await this.reconstruirIndices();

    return {
      tablasRestauradas: aRestaurar.length,
      registrosInsertados: insertados,
      generadoEn: respaldo.generadoEn,
      cuentaReinsertada: Boolean(cuentaPropia) && !cuentaEnRespaldo,
    };
  }

  // ------------------------------------------------------------------
  //  Interno
  // ------------------------------------------------------------------

  /** Comprueba cabecera y forma del archivo antes de tocar la base. */
  private validarRespaldo(contenido: unknown): Respaldo {
    if (!contenido || typeof contenido !== 'object') {
      throw new BadRequestException('El archivo no contiene un respaldo válido');
    }

    const candidato = contenido as Partial<Respaldo>;

    if (candidato.formato !== FORMATO_RESPALDO) {
      throw new BadRequestException(
        'El archivo no es un respaldo de este sistema (falta la marca de formato)',
      );
    }

    if (candidato.version !== VERSION_RESPALDO) {
      throw new BadRequestException(
        `El respaldo es de la versión ${String(candidato.version)} y este ` +
          `sistema espera la ${VERSION_RESPALDO}`,
      );
    }

    if (!candidato.tablas || typeof candidato.tablas !== 'object') {
      throw new BadRequestException('El respaldo no trae datos de ninguna tabla');
    }

    const desconocidas = Object.keys(candidato.tablas).filter(
      (tabla) => !TABLAS.some((t) => t.tabla === tabla),
    );
    if (desconocidas.length > 0) {
      throw new BadRequestException(
        `El respaldo trae tablas que no existen en el sistema: ${desconocidas.join(', ')}`,
      );
    }

    return {
      formato: candidato.formato,
      version: candidato.version,
      generadoEn: candidato.generadoEn ?? 'fecha desconocida',
      generadoPor: candidato.generadoPor,
      tablas: candidato.tablas,
    };
  }

  /** Nombres de las tablas presentes en el esquema actual. */
  private async tablasExistentes(): Promise<Set<string>> {
    const filas = await this.prisma.$queryRaw<Array<{ table_name: string }>>`
      SELECT table_name FROM information_schema.tables
      WHERE table_schema = current_schema()
    `;
    return new Set(filas.map((f) => f.table_name));
  }

  private async truncar(tablas: string[]): Promise<void> {
    const seguras = tablas.filter((t) => !TABLAS_INTOCABLES.has(t));

    if (seguras.length !== tablas.length) {
      // No debería pasar: `tablasALimpiar` ya filtra. Si pasa, es un
      // error de programación y vale más fallar que borrar usuarios.
      throw new InternalServerErrorException(
        'Se intentó vaciar una tabla protegida; la operación se canceló',
      );
    }

    await this.prisma.$executeRawUnsafe(
      `TRUNCATE TABLE ${seguras.map((t) => `"${t}"`).join(', ')} RESTART IDENTITY CASCADE`,
    );
  }

  private delegado(modelo: string, cliente?: Prisma.TransactionClient): DelegadoPrisma {
    const base = (cliente ?? this.prisma) as unknown as Record<string, DelegadoPrisma>;
    const delegado = base[modelo];

    if (!delegado) {
      throw new InternalServerErrorException(
        `El modelo "${modelo}" no existe en Prisma; revisa maintenance.tables.ts`,
      );
    }

    return delegado;
  }

  private contarFilas(tablas: Respaldo['tablas']): number {
    return Object.values(tablas).reduce((suma, filas) => suma + filas.length, 0);
  }

  /** Vacía los índices de búsqueda; nunca interrumpe la operación. */
  private async vaciarIndices(): Promise<void> {
    try {
      await this.search.clearAll();
    } catch (error) {
      this.logger.warn(
        `No se pudieron vaciar los índices de búsqueda: ${
          error instanceof Error ? error.message : error
        }`,
      );
    }
  }

  private async reconstruirIndices(): Promise<void> {
    try {
      await this.search.reindexAll();
    } catch (error) {
      this.logger.warn(
        `No se pudieron reconstruir los índices: ${
          error instanceof Error ? error.message : error
        }`,
      );
    }
  }
}
