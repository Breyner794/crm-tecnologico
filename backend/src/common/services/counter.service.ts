import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';

export type CounterPrefix = 'ORD' | 'CLI' | 'VTA' | 'GAR';

/**
 * Genera los números legibles que ve la gente: ORD-2026-000045.
 * El incremento ocurre dentro de la transacción del registro que lo
 * consume, así dos recepciones simultáneas no pueden obtener el mismo
 * número (la fila del contador queda bloqueada hasta el commit).
 */
@Injectable()
export class CounterService {
  constructor(private readonly prisma: PrismaService) {}

  async next(
    prefix: CounterPrefix,
    tx?: Prisma.TransactionClient,
    year = new Date().getFullYear(),
  ): Promise<string> {
    const client = tx ?? this.prisma;
    const id = `${prefix}-${year}`;

    const counter = await client.counter.upsert({
      where: { id },
      create: { id, prefix, year, value: 1 },
      update: { value: { increment: 1 } },
    });

    return `${prefix}-${year}-${String(counter.value).padStart(6, '0')}`;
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
    const id = `${prefix}-${year}`;

    const counter = await client.counter.upsert({
      where: { id },
      create: { id, prefix, year, value: count },
      update: { value: { increment: count } },
    });

    const last = counter.value;
    const first = last - count + 1;

    return Array.from(
      { length: count },
      (_, i) => `${prefix}-${year}-${String(first + i).padStart(6, '0')}`,
    );
  }
}
