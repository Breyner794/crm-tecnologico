import { ConflictException, Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';

export type CounterPrefix = 'ORD' | 'CLI' | 'VTA' | 'GAR';

/** Las series que el taller puede configurar desde el panel. */
export const SERIES: CounterPrefix[] = ['ORD', 'CLI', 'VTA', 'GAR'];

/**
 * Cómo se escribe el número de una serie.
 *
 * `ORD-2026-000045` sale de `prefix: 'ORD-'`, `includeYear: true` y
 * `padding: 6`. Quitando el año y bajando a cuatro dígitos queda
 * `ORD-0045`.
 */
export interface FormatoSerie {
  /** Lo que va antes del número: «ORD-», «OS/», «4T-». */
  prefix: string;
  /** Si el año se intercala entre el prefijo y el número. */
  includeYear: boolean;
  /** Dígitos del número: con 4, el 45 se escribe 0045. */
  padding: number;
  /** Primer número de la serie. */
  startAt: number;
}

/** Lo que se usa mientras nadie haya configurado la serie. */
export const FORMATOS_POR_DEFECTO: Record<CounterPrefix, FormatoSerie> = {
  ORD: { prefix: 'ORD-', includeYear: true, padding: 6, startAt: 1 },
  CLI: { prefix: 'CLI-', includeYear: true, padding: 6, startAt: 1 },
  VTA: { prefix: 'VTA-', includeYear: true, padding: 6, startAt: 1 },
  GAR: { prefix: 'GAR-', includeYear: true, padding: 6, startAt: 1 },
};

export const NOMBRES_SERIE: Record<CounterPrefix, string> = {
  ORD: 'Órdenes de servicio',
  CLI: 'Clientes',
  VTA: 'Ventas',
  GAR: 'Garantías',
};

/** Clave del ajuste donde vive el formato de cada serie. */
export function claveFormato(serie: CounterPrefix): string {
  return `numeracion.${serie}`;
}

/**
 * Genera los números legibles que ve la gente: ORD-2026-000045.
 *
 * El formato de cada serie se configura desde el panel y se guarda en
 * los ajustes; mientras no se toque nada rige `FORMATOS_POR_DEFECTO`,
 * que es lo que el sistema ha usado siempre.
 *
 * El incremento ocurre dentro de la transacción del registro que lo
 * consume, así dos recepciones simultáneas no pueden obtener el mismo
 * número (la fila del contador queda bloqueada hasta el commit).
 *
 * Cambiar el formato no toca lo ya emitido: las órdenes viejas
 * conservan su número. Por eso, antes de entregar un número se
 * comprueba que no exista ya; si el formato nuevo choca con uno
 * antiguo, se avanza hasta encontrar uno libre en lugar de reventar con
 * un error de clave duplicada en mitad de una recepción.
 */
@Injectable()
export class CounterService {
  constructor(private readonly prisma: PrismaService) {}

  async next(
    prefix: CounterPrefix,
    tx?: Prisma.TransactionClient,
    year = new Date().getFullYear(),
  ): Promise<string> {
    const [numero] = await this.nextBatch(prefix, 1, tx, year);
    return numero;
  }

  /**
   * Varios números del mismo tipo en una sola operación, para cargas
   * masivas (importación de inventario o clientes).
   */
  async nextBatch(
    prefix: CounterPrefix,
    count: number,
    tx?: Prisma.TransactionClient,
    year = new Date().getFullYear(),
  ): Promise<string[]> {
    const client = tx ?? this.prisma;
    const formato = await this.leerFormato(prefix, client);
    const id = `${prefix}-${year}`;

    const numeros: string[] = [];
    // Tope de seguridad: si tras mil intentos todo está ocupado, algo
    // va muy mal en el formato y es mejor avisar que seguir girando.
    let intentos = 0;

    while (numeros.length < count && intentos < count + 1000) {
      intentos += 1;

      const counter = await client.counter.upsert({
        where: { id },
        create: { id, prefix, year, value: formato.startAt },
        update: { value: { increment: 1 } },
      });

      // Si el inicio configurado quedó por encima del contador —porque
      // alguien subió `startAt` sin reiniciar— se respeta el inicio y se
      // deja el contador alineado.
      let valor = counter.value;

      if (valor < formato.startAt) {
        valor = formato.startAt;
        await client.counter.update({ where: { id }, data: { value: valor } });
      }

      const candidato = this.formatear(formato, valor, year);

      if (!(await this.estaEnUso(prefix, candidato, client))) {
        numeros.push(candidato);
      }
    }

    if (numeros.length < count) {
      throw new ConflictException(
        `No se pudo generar un número libre para la serie ${prefix}. Revisa su ` +
          'formato en Configuración → Numeración.',
      );
    }

    return numeros;
  }

  // ------------------------------------------------------------------
  //  Formato
  // ------------------------------------------------------------------

  /** Cómo quedaría el número `numero` con el formato dado. */
  formatear(formato: FormatoSerie, numero: number, year: number): string {
    const anio = formato.includeYear ? `${year}-` : '';
    return `${formato.prefix}${anio}${String(numero).padStart(formato.padding, '0')}`;
  }

  /** Formato vigente de una serie, con los valores por defecto aplicados. */
  async leerFormato(
    prefix: CounterPrefix,
    client: Prisma.TransactionClient | PrismaService = this.prisma,
  ): Promise<FormatoSerie> {
    const porDefecto = FORMATOS_POR_DEFECTO[prefix];
    const ajuste = await client.setting.findUnique({
      where: { key: claveFormato(prefix) },
    });

    if (!ajuste || typeof ajuste.value !== 'object' || ajuste.value === null) {
      return porDefecto;
    }

    const guardado = ajuste.value as Record<string, unknown>;

    return {
      prefix: typeof guardado.prefix === 'string' ? guardado.prefix : porDefecto.prefix,
      includeYear:
        typeof guardado.includeYear === 'boolean'
          ? guardado.includeYear
          : porDefecto.includeYear,
      padding: this.enteroEntre(guardado.padding, 1, 12, porDefecto.padding),
      startAt: this.enteroEntre(guardado.startAt, 1, 1_000_000, porDefecto.startAt),
    };
  }

  // ------------------------------------------------------------------
  //  Interno
  // ------------------------------------------------------------------

  /**
   * ¿Ese número ya está emitido? Se mira la tabla que consume la serie,
   * porque el contador no sabe nada de lo que se numeró antes de un
   * cambio de formato. Es público porque la vista previa del panel
   * necesita la misma comprobación sin consumir número.
   */
  async estaEnUso(
    prefix: CounterPrefix,
    valor: string,
    client: Prisma.TransactionClient | PrismaService,
  ): Promise<boolean> {
    switch (prefix) {
      case 'ORD':
        return Boolean(
          await client.serviceOrder.findUnique({
            where: { orderNumber: valor },
            select: { id: true },
          }),
        );
      case 'CLI':
        return Boolean(
          await client.customer.findUnique({
            where: { code: valor },
            select: { id: true },
          }),
        );
      case 'VTA':
        return Boolean(
          await client.sale.findUnique({
            where: { saleNumber: valor },
            select: { id: true },
          }),
        );
      case 'GAR':
        return Boolean(
          await client.warranty.findUnique({
            where: { code: valor },
            select: { id: true },
          }),
        );
    }
  }

  private enteroEntre(
    valor: unknown,
    min: number,
    max: number,
    porDefecto: number,
  ): number {
    const n = Number(valor);
    if (!Number.isFinite(n)) return porDefecto;
    return Math.min(Math.max(Math.trunc(n), min), max);
  }
}
