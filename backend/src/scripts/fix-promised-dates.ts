/**
 * Corrige las fechas prometidas guardadas con el desfase de un día.
 *
 * Hasta la corrección en la pantalla de nueva orden, el formulario
 * enviaba la fecha como medianoche UTC (`new Date('2026-12-09')`).
 * Al mostrarla en la zona del taller (UTC−5 en Colombia), esa fecha
 * retrocedía al día anterior: se pedía el 9 y la orden decía el 8.
 *
 * Este script busca las órdenes cuya `promisedAt` cae exactamente en
 * la medianoche UTC —la huella de ese error— y la vuelve a anclar al
 * mediodía de la zona del taller, que es lo que guarda hoy la
 * aplicación. El mediodía deja 12 horas de margen a cada lado, así que
 * la fecha ya no puede saltar de día en ninguna zona horaria.
 *
 * Uso:
 *   npm run db:fix-promised-dates              # solo muestra qué cambiaría
 *   npm run db:fix-promised-dates -- --aplicar # escribe los cambios
 *
 * Opciones:
 *   --aplicar, --apply   Guarda los cambios (sin esto, solo simula).
 *   --tz=<zona>          Zona del taller. Por defecto, la de TZ.
 */

import { PrismaClient } from '@prisma/client';
import * as dotenv from 'dotenv';

dotenv.config();

const prisma = new PrismaClient();

const args = process.argv.slice(2);
const tiene = (...nombres: string[]) => nombres.some((n) => args.includes(n));

const zonaArg = args.find((a) => a.startsWith('--tz='))?.slice('--tz='.length);

const opciones = {
  aplicar: tiene('--aplicar', '--apply'),
  zona: zonaArg || process.env.TZ || 'America/Bogota',
};

/**
 * Instante que corresponde al mediodía de `zona` en el día civil que
 * la fecha dada ocupa en UTC.
 *
 * El desfase de la zona se mide con `Intl`, que conoce los cambios de
 * horario de verano, en lugar de fijar un número de horas a mano.
 */
function mediodiaLocal(fecha: Date, zona: string): Date {
  const [año, mes, dia] = fecha.toISOString().slice(0, 10).split('-').map(Number);

  // Primera aproximación: mediodía UTC de ese día.
  let instante = Date.UTC(año, mes - 1, dia, 12, 0, 0, 0);

  // Dos pasadas: la segunda recalcula el desfase por si la primera
  // corrección cruzó un cambio de horario de verano.
  for (let i = 0; i < 2; i++) {
    const desfase = desfaseZona(new Date(instante), zona);
    instante = Date.UTC(año, mes - 1, dia, 12, 0, 0, 0) - desfase;
  }

  return new Date(instante);
}

/** Desfase de la zona respecto a UTC, en milisegundos, en ese instante. */
function desfaseZona(instante: Date, zona: string): number {
  const partes = new Intl.DateTimeFormat('en-US', {
    timeZone: zona,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).formatToParts(instante);

  const valor = (tipo: string) =>
    Number(partes.find((p) => p.type === tipo)?.value ?? '0');

  const comoUtc = Date.UTC(
    valor('year'),
    valor('month') - 1,
    valor('day'),
    valor('hour'),
    valor('minute'),
    valor('second'),
  );

  return comoUtc - instante.getTime();
}

/** Fecha legible en la zona del taller, para el informe. */
function enZona(fecha: Date, zona: string): string {
  return new Intl.DateTimeFormat('es-CO', {
    timeZone: zona,
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(fecha);
}

async function main() {
  const { zona, aplicar } = opciones;

  const candidatas = await prisma.serviceOrder.findMany({
    where: { promisedAt: { not: null } },
    select: { id: true, orderNumber: true, promisedAt: true },
    orderBy: { orderNumber: 'asc' },
  });

  // La huella del error: medianoche UTC exacta. Las fechas guardadas
  // correctamente llevan la hora del mediodía local, así que no entran.
  const afectadas = candidatas.filter((o: (typeof candidatas)[number]) => {
    const f = o.promisedAt as Date;
    return (
      f.getUTCHours() === 0 &&
      f.getUTCMinutes() === 0 &&
      f.getUTCSeconds() === 0 &&
      f.getUTCMilliseconds() === 0
    );
  });

  console.log(`Zona del taller: ${zona}`);
  console.log(`Órdenes con fecha prometida: ${candidatas.length}`);
  console.log(`Con el desfase de un día: ${afectadas.length}\n`);

  if (afectadas.length === 0) {
    console.log('No hay nada que corregir.');
    return;
  }

  for (const orden of afectadas) {
    const antes = orden.promisedAt as Date;
    const despues = mediodiaLocal(antes, zona);

    console.log(
      `  ${orden.orderNumber}: ${enZona(antes, zona)} → ${enZona(despues, zona)}` +
        `  (${antes.toISOString()} → ${despues.toISOString()})`,
    );

    if (aplicar) {
      await prisma.serviceOrder.update({
        where: { id: orden.id },
        data: { promisedAt: despues },
      });
    }
  }

  console.log(
    aplicar
      ? `\nListo: ${afectadas.length} órdenes corregidas.`
      : `\nSimulación. Vuelve a ejecutarlo con --aplicar para guardar los cambios.`,
  );
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
