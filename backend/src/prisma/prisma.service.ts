import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { Prisma, PrismaClient } from '@prisma/client';

@Injectable()
export class PrismaService
  extends PrismaClient<Prisma.PrismaClientOptions, 'query' | 'warn' | 'error'>
  implements OnModuleInit, OnModuleDestroy
{
  private readonly logger = new Logger(PrismaService.name);

  constructor() {
    super({
      log: [
        { emit: 'event', level: 'query' },
        { emit: 'event', level: 'warn' },
        { emit: 'event', level: 'error' },
      ],
      errorFormat: 'minimal',
    });
  }

  async onModuleInit(): Promise<void> {
    if (process.env.NODE_ENV !== 'production') {
      // Solo en desarrollo: consultas lentas a la vista para detectar
      // índices faltantes antes de que lleguen a producción.
      this.$on('query', (e) => {
        if (e.duration > 300) {
          this.logger.warn(`Consulta lenta (${e.duration}ms): ${e.query}`);
        }
      });
    }

    this.$on('error', (e) => this.logger.error(`Error de base de datos: ${e.message}`));
    this.$on('warn', (e) => this.logger.warn(e.message));

    try {
      await this.$connect();
      this.logger.log('Conexión con PostgreSQL establecida');
    } catch (error) {
      // Fallo de arranque: el mensaje debe decir qué revisar, no solo
      // el stack del driver.
      const detalle = error instanceof Error ? error.message : String(error);
      this.logger.error(
        `No se pudo conectar a PostgreSQL. Verifica que el contenedor esté arriba ` +
          `(docker compose up -d postgres) y que DATABASE_URL sea correcta. Detalle: ${detalle}`,
      );
      throw error;
    }
  }

  async onModuleDestroy(): Promise<void> {
    await this.$disconnect();
  }

  /**
   * Borra todas las tablas. Solo disponible en pruebas: evita que un
   * script apuntando al entorno equivocado vacíe datos reales.
   */
  async truncateAll(): Promise<void> {
    if (process.env.NODE_ENV === 'production') {
      throw new Error('truncateAll está deshabilitado en producción');
    }

    const tables = await this.$queryRaw<Array<{ tablename: string }>>`
      SELECT tablename FROM pg_tables
      WHERE schemaname = 'public' AND tablename NOT LIKE '_prisma%'
    `;

    const lista = tables.map((t) => `"public"."${t.tablename}"`).join(', ');
    if (lista) {
      await this.$executeRawUnsafe(`TRUNCATE TABLE ${lista} RESTART IDENTITY CASCADE`);
    }
  }
}
