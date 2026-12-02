/**
 * Limpia los datos de la base sin borrar los usuarios.
 *
 * Deja la aplicación "en cero" para empezar a trabajar de verdad:
 * borra clientes, equipos, órdenes, inventario, ventas, garantías y
 * registros, pero conserva las cuentas de usuario (si se borraran,
 * nadie podría entrar) y, por defecto, la configuración (ajustes,
 * plantillas, categorías y centro de ayuda).
 *
 * Uso:
 *   npm run db:reset-data                  # pide confirmación
 *   npm run db:reset-data -- --si          # sin preguntar
 *   npm run db:reset-data -- --todo        # también la configuración
 *
 * Opciones:
 *   --si, --yes            No pedir confirmación.
 *   --todo, --all          Borra también la configuración (ajustes,
 *                          plantillas, categorías, centro de ayuda).
 *   --conservar-auditoria  Mantiene audit_logs y error_logs.
 *   --cerrar-sesiones      Borra los refresh tokens (obliga a volver a
 *                          iniciar sesión). Los códigos de verificación
 *                          se borran siempre.
 *   --archivos             Borra también los archivos subidos del disco
 *                          (STORAGE_LOCAL_PATH).
 *   --forzar-produccion    Necesario si NODE_ENV=production.
 *   --dry-run              Solo muestra qué se borraría.
 */

import { PrismaClient } from '@prisma/client';
import * as dotenv from 'dotenv';
import * as fs from 'node:fs/promises';
import * as path from 'node:path';
import * as readline from 'node:readline/promises';

import { tablasALimpiar } from '../modules/maintenance/maintenance.tables';

dotenv.config();

const prisma = new PrismaClient();

// ---------------------------------------------------------------------
//  Opciones
// ---------------------------------------------------------------------

const args = process.argv.slice(2);
const tiene = (...nombres: string[]) => nombres.some((n) => args.includes(n));

const opciones = {
  sinPreguntar: tiene('--si', '--yes', '-y'),
  todo: tiene('--todo', '--all'),
  conservarAuditoria: tiene('--conservar-auditoria', '--keep-audit'),
  cerrarSesiones: tiene('--cerrar-sesiones', '--logout'),
  archivos: tiene('--archivos', '--files'),
  forzarProduccion: tiene('--forzar-produccion', '--force-production'),
  dryRun: tiene('--dry-run', '--simular'),
};

// ---------------------------------------------------------------------
//  Tablas
// ---------------------------------------------------------------------

// El catálogo vive en el módulo de mantenimiento: el panel web y este
// script borran exactamente lo mismo. `users` nunca entra en la lista.

function tablasABorrar(): string[] {
  return tablasALimpiar({
    incluirConfiguracion: opciones.todo,
    conservarAuditoria: opciones.conservarAuditoria,
    cerrarSesiones: opciones.cerrarSesiones,
  });
}

// ---------------------------------------------------------------------
//  Utilidades
// ---------------------------------------------------------------------

const log = (mensaje: string) => console.log(`  ${mensaje}`);
const seccion = (titulo: string) => console.log(`\n▸ ${titulo}`);

/** Nombres de las tablas que existen de verdad en el esquema actual. */
async function tablasExistentes(): Promise<Set<string>> {
  const filas = await prisma.$queryRaw<Array<{ table_name: string }>>`
    SELECT table_name FROM information_schema.tables
    WHERE table_schema = current_schema()
  `;
  return new Set(filas.map((f) => f.table_name));
}

/** Cuenta filas de una tabla que ya se sabe que existe. */
async function contar(tabla: string): Promise<number> {
  const filas = await prisma.$queryRawUnsafe<Array<{ n: bigint }>>(
    `SELECT COUNT(*)::bigint AS n FROM "${tabla}"`,
  );
  return Number(filas[0]?.n ?? 0);
}

async function confirmar(total: number, usuarios: number): Promise<boolean> {
  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
  });

  try {
    console.log(
      `\n  Se van a borrar ${total} registros. Se conservan ${usuarios} usuarios.`,
    );
    const respuesta = await rl.question(
      '  Escribe LIMPIAR para continuar (cualquier otra cosa cancela): ',
    );
    return respuesta.trim() === 'LIMPIAR';
  } finally {
    rl.close();
  }
}

/** Vacía el almacenamiento local de archivos subidos. */
async function borrarArchivos(): Promise<void> {
  const base = path.resolve(process.env.STORAGE_LOCAL_PATH || './storage');

  seccion('Archivos subidos');

  let entradas: string[];
  try {
    entradas = await fs.readdir(base);
  } catch {
    log(`No hay nada que borrar en ${base}`);
    return;
  }

  if (opciones.dryRun) {
    log(`Se borrarían ${entradas.length} entradas de ${base}`);
    return;
  }

  for (const entrada of entradas) {
    await fs.rm(path.join(base, entrada), { recursive: true, force: true });
  }
  log(`${entradas.length} entradas borradas de ${base}`);
}

/** Vacía los índices de Meilisearch si está configurado. */
async function limpiarBusqueda(): Promise<void> {
  if (String(process.env.SEARCH_ENABLED) !== 'true') return;

  const host = process.env.MEILI_HOST;
  if (!host) return;

  seccion('Índices de búsqueda');

  if (opciones.dryRun) {
    log('Se vaciarían los índices customers, orders e inventory');
    return;
  }

  try {
    const { MeiliSearch } = await import('meilisearch');
    const cliente = new MeiliSearch({
      host,
      apiKey: process.env.MEILI_MASTER_KEY,
    });

    for (const indice of ['customers', 'orders', 'inventory']) {
      await cliente.index(indice).deleteAllDocuments();
    }
    log('Índices vaciados');
  } catch (error) {
    log(
      `No se pudieron vaciar los índices (${
        error instanceof Error ? error.message : error
      }). Ejecuta "npm run search:reindex" cuando Meilisearch esté arriba.`,
    );
  }
}

// ---------------------------------------------------------------------
//  Principal
// ---------------------------------------------------------------------

async function main() {
  if (process.env.NODE_ENV === 'production' && !opciones.forzarProduccion) {
    console.error(
      '\n✗ NODE_ENV=production. Si de verdad quieres limpiar esta base, ' +
        'añade --forzar-produccion.\n',
    );
    process.exit(1);
  }

  let enLaBase: Set<string>;
  try {
    enLaBase = await tablasExistentes();
  } catch (error) {
    console.error(
      '\n✗ No se pudo conectar a la base de datos. Revisa DATABASE_URL y que ' +
        'PostgreSQL esté arriba (docker compose up -d postgres).\n',
    );
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  }

  if (!enLaBase.has('users')) {
    console.error(
      '\n✗ La tabla "users" no existe: el esquema no está migrado. Ejecuta ' +
        '"npm run prisma:deploy" antes de limpiar.\n',
    );
    process.exit(1);
  }

  seccion('Qué se va a borrar');

  const existentes: string[] = [];
  let total = 0;

  for (const tabla of tablasABorrar()) {
    if (!enLaBase.has(tabla)) {
      log(`${tabla}: no existe en el esquema (se omite)`);
      continue;
    }
    const n = await contar(tabla);
    existentes.push(tabla);
    total += n;
    if (n > 0) log(`${tabla}: ${n}`);
  }

  const usuarios = await contar('users');

  seccion('Qué se conserva');
  log(`users: ${usuarios}`);
  if (opciones.conservarAuditoria) log('audit_logs y error_logs');
  if (!opciones.cerrarSesiones) log('refresh_tokens (las sesiones siguen vivas)');
  if (!opciones.todo) {
    log('settings, document_templates, inventory_categories, help_* ');
  }

  if (opciones.dryRun) {
    seccion('Simulación');
    log(`${total} registros en ${existentes.length} tablas. No se borró nada.`);
    return;
  }

  if (total === 0 && !opciones.archivos) {
    console.log('\n✓ La base ya está limpia.\n');
    return;
  }

  if (!opciones.sinPreguntar) {
    const ok = await confirmar(total, usuarios);
    if (!ok) {
      console.log('\n✗ Cancelado. No se borró nada.\n');
      process.exitCode = 1;
      return;
    }
  }

  seccion('Borrando');

  // Un solo TRUNCATE con todas las tablas: evita problemas de orden
  // entre claves foráneas y reinicia los contadores de secuencia.
  const lista = existentes.map((t) => `"${t}"`).join(', ');
  await prisma.$executeRawUnsafe(`TRUNCATE TABLE ${lista} RESTART IDENTITY CASCADE`);
  log(`${existentes.length} tablas vaciadas (${total} registros)`);

  await limpiarBusqueda();

  if (opciones.archivos) await borrarArchivos();

  console.log('\n✓ Base de datos limpia. Los usuarios siguen intactos.\n');

  if (opciones.todo) {
    console.log(
      '  Borraste la configuración: ejecuta "npm run db:seed" para volver a ' +
        'crear categorías, plantillas y ajustes.\n',
    );
  }
}

main()
  .catch((error) => {
    console.error('\n✗ Falló la limpieza:\n');
    console.error(error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
