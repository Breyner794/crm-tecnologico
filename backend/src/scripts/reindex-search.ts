/**
 * Reconstruye los índices de búsqueda desde PostgreSQL.
 *
 * Se ejecuta con `npm run search:reindex`. Útil después de una
 * importación masiva, de un cambio en los campos indexados, o si
 * Meilisearch estuvo caído y se perdieron escrituras.
 */

import { NestFactory } from '@nestjs/core';
import { Logger } from '@nestjs/common';

import { AppModule } from '../app.module';
import { SearchService } from '../modules/search/search.service';

async function main() {
  const logger = new Logger('reindex');

  // Contexto sin servidor HTTP: solo se necesitan los proveedores.
  const app = await NestFactory.createApplicationContext(AppModule, {
    logger: ['error', 'warn', 'log'],
  });

  try {
    const search = app.get(SearchService);

    if (!search.isAvailable()) {
      logger.error(
        'Meilisearch no está disponible. Revisa que el contenedor esté arriba ' +
          '(docker compose up -d meilisearch) y que SEARCH_ENABLED=true.',
      );
      process.exitCode = 1;
      return;
    }

    logger.log('Reindexando…');
    const resultado = await search.reindexAll();

    logger.log(
      `Listo: ${resultado.customers} clientes, ${resultado.orders} órdenes, ` +
        `${resultado.inventory} artículos.`,
    );
  } catch (error) {
    logger.error(
      `Falló el reindexado: ${error instanceof Error ? error.message : error}`,
    );
    process.exitCode = 1;
  } finally {
    await app.close();
  }
}

void main();
