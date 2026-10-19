import { Controller, Get, VERSION_NEUTRAL } from '@nestjs/common';
import {
  HealthCheck,
  HealthCheckService,
  HealthIndicatorResult,
  MemoryHealthIndicator,
} from '@nestjs/terminus';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import Redis from 'ioredis';
import { ConfigService } from '@nestjs/config';

import { Public } from '../../common/decorators';
import { PrismaService } from '../../prisma/prisma.service';
import { SearchService } from '../search/search.service';

/**
 * Estado del servicio. Es público porque lo consultan los balanceadores
 * y el orquestador, y a propósito no revela versiones ni detalles de
 * configuración: solo si cada dependencia responde.
 */
/**
 * Sin prefijo y sin versión: queda en `/health` y `/health/ready`.
 *
 * Los balanceadores y el orquestador apuntan a una ruta fija, y hacerles
 * seguir el versionado de la API significaría reconfigurarlos cada vez
 * que esta suba de versión. La exclusión del prefijo se declara en
 * `main.ts` y la neutralidad de versión, aquí.
 */
@ApiTags('salud')
@Controller({ path: 'health', version: VERSION_NEUTRAL })
export class HealthController {
  constructor(
    private readonly health: HealthCheckService,
    private readonly memory: MemoryHealthIndicator,
    private readonly prisma: PrismaService,
    private readonly search: SearchService,
    private readonly config: ConfigService,
  ) {}

  /** Comprobación ligera: ¿el proceso está vivo? */
  @Public()
  @Get()
  @ApiOperation({ summary: 'Comprobación de vida del proceso' })
  live() {
    return { status: 'ok', timestamp: new Date().toISOString() };
  }

  /** Comprobación completa: ¿puede atender peticiones de verdad? */
  @Public()
  @Get('ready')
  @HealthCheck()
  @ApiOperation({ summary: 'Estado de la base de datos, Redis y la búsqueda' })
  ready() {
    return this.health.check([
      () => this.checkDatabase(),
      () => this.checkRedis(),
      () => this.checkSearch(),
      () => this.memory.checkHeap('memoria', 512 * 1024 * 1024),
    ]);
  }

  // ------------------------------------------------------------------

  private async checkDatabase(): Promise<HealthIndicatorResult> {
    const inicio = Date.now();

    try {
      await this.prisma.$queryRaw`SELECT 1`;
      return {
        base_de_datos: { status: 'up', responseTimeMs: Date.now() - inicio },
      };
    } catch (error) {
      return {
        base_de_datos: {
          status: 'down',
          message: error instanceof Error ? error.message : 'sin conexión',
        },
      };
    }
  }

  private async checkRedis(): Promise<HealthIndicatorResult> {
    const cliente = new Redis({
      host: this.config.get<string>('redis.host'),
      port: this.config.get<number>('redis.port'),
      password: this.config.get<string>('redis.password'),
      db: this.config.get<number>('redis.db'),
      // Sin reintentos: esta comprobación debe responder rápido.
      maxRetriesPerRequest: 1,
      connectTimeout: 2000,
      lazyConnect: true,
    });

    const inicio = Date.now();

    try {
      await cliente.connect();
      await cliente.ping();
      return { redis: { status: 'up', responseTimeMs: Date.now() - inicio } };
    } catch (error) {
      return {
        redis: {
          status: 'down',
          message: error instanceof Error ? error.message : 'sin conexión',
        },
      };
    } finally {
      cliente.disconnect();
    }
  }

  /**
   * La búsqueda no es crítica: si Meilisearch no está, la aplicación
   * sigue funcionando con PostgreSQL. Por eso se reporta como degradada
   * y no como caída.
   */
  private checkSearch(): HealthIndicatorResult {
    const habilitada = this.config.get<boolean>('search.enabled', false);

    if (!habilitada) {
      return { busqueda: { status: 'up', mode: 'postgres', note: 'desactivada' } };
    }

    return this.search.isAvailable()
      ? { busqueda: { status: 'up', mode: 'meilisearch' } }
      : { busqueda: { status: 'up', mode: 'postgres', note: 'degradada' } };
  }
}
