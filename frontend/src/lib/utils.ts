import { type ClassValue, clsx } from 'clsx';
import { twMerge } from 'tailwind-merge';

/** Combina clases de Tailwind resolviendo los conflictos. */
export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

const LOCALE = 'es-CO';

/** Moneda del taller. Debe coincidir con `DEFAULT_CURRENCY` del backend. */
export const MONEDA = import.meta.env.VITE_CURRENCY ?? 'COP';

/**
 * País del taller. Se usa para rellenar por defecto la dirección del
 * cliente: casi todos son locales, y escribirlo una y otra vez solo
 * conseguiría que se dejara vacío.
 */
export const PAIS_POR_DEFECTO = import.meta.env.VITE_COUNTRY ?? 'Colombia';

/**
 * Monedas que en la práctica no usan decimales. El peso colombiano los
 * tiene sobre el papel, pero nadie factura centavos: mostrarlos llena
 * las tablas de ",00" sin aportar nada.
 */
const SIN_DECIMALES = new Set(['COP', 'CLP', 'PYG', 'JPY', 'KRW', 'VND']);

/**
 * Formatea importes. Se usa `tabular-nums` en las celdas para que las
 * columnas de dinero queden alineadas al comparar.
 */
export function formatMoney(
  valor: number | string | null | undefined,
  moneda: string = MONEDA,
): string {
  const numero = typeof valor === 'string' ? Number(valor) : (valor ?? 0);

  if (!Number.isFinite(numero)) return '—';

  const decimales = SIN_DECIMALES.has(moneda) ? 0 : 2;

  return new Intl.NumberFormat(LOCALE, {
    style: 'currency',
    currency: moneda,
    minimumFractionDigits: decimales,
    maximumFractionDigits: decimales,
  }).format(numero);
}

/**
 * Símbolo de la moneda, tal como lo escribe el idioma del taller: «$»
 * para el peso colombiano, «US$» para el dólar visto desde aquí.
 *
 * Se saca del mismo formateador que imprime los importes, así el
 * símbolo que acompaña al campo y el que luego se muestra en la ficha
 * no pueden discrepar.
 */
export function simboloMoneda(moneda: string = MONEDA): string {
  const partes = new Intl.NumberFormat(LOCALE, {
    style: 'currency',
    currency: moneda,
  }).formatToParts(0);

  return partes.find((parte) => parte.type === 'currency')?.value ?? '$';
}

/**
 * Paso del campo de precio según la moneda: en pesos no tiene sentido
 * que las flechas del input muevan de centavo en centavo.
 */
export const PASO_PRECIO = SIN_DECIMALES.has(MONEDA) ? '1' : '0.01';

export function formatNumber(valor: number | null | undefined): string {
  if (valor === null || valor === undefined || !Number.isFinite(valor)) return '—';
  return new Intl.NumberFormat(LOCALE).format(valor);
}

export function formatPercent(valor: number | null | undefined): string {
  if (valor === null || valor === undefined || !Number.isFinite(valor)) return '—';
  return `${valor.toFixed(1)} %`;
}

export function formatDate(valor: string | Date | null | undefined): string {
  if (!valor) return '—';

  const fecha = typeof valor === 'string' ? new Date(valor) : valor;
  if (Number.isNaN(fecha.getTime())) return '—';

  return new Intl.DateTimeFormat(LOCALE, {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(fecha);
}

export function formatDateTime(valor: string | Date | null | undefined): string {
  if (!valor) return '—';

  const fecha = typeof valor === 'string' ? new Date(valor) : valor;
  if (Number.isNaN(fecha.getTime())) return '—';

  return new Intl.DateTimeFormat(LOCALE, {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(fecha);
}

/**
 * Tiempo relativo en español. En un taller interesa más "hace 3 días"
 * que la fecha exacta: dice de un golpe cuánto lleva esperando algo.
 */
export function formatRelative(valor: string | Date | null | undefined): string {
  if (!valor) return '—';

  const fecha = typeof valor === 'string' ? new Date(valor) : valor;
  if (Number.isNaN(fecha.getTime())) return '—';

  const segundos = Math.round((Date.now() - fecha.getTime()) / 1000);
  const futuro = segundos < 0;
  const abs = Math.abs(segundos);

  const unidades: Array<[Intl.RelativeTimeFormatUnit, number]> = [
    ['year', 31536000],
    ['month', 2592000],
    ['week', 604800],
    ['day', 86400],
    ['hour', 3600],
    ['minute', 60],
  ];

  const formateador = new Intl.RelativeTimeFormat(LOCALE, { numeric: 'auto' });

  for (const [unidad, factor] of unidades) {
    if (abs >= factor) {
      const cantidad = Math.round(abs / factor);
      return formateador.format(futuro ? cantidad : -cantidad, unidad);
    }
  }

  return 'hace un momento';
}

/** Días transcurridos desde una fecha, para "lleva N días en el taller". */
export function daysSince(valor: string | Date | null | undefined): number {
  if (!valor) return 0;

  const fecha = typeof valor === 'string' ? new Date(valor) : valor;
  if (Number.isNaN(fecha.getTime())) return 0;

  return Math.max(0, Math.floor((Date.now() - fecha.getTime()) / 86400000));
}

/** Iniciales para los avatares, sin depender de imágenes. */
export function initials(nombre: string | null | undefined): string {
  if (!nombre) return '?';

  return nombre
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((parte) => parte[0]?.toUpperCase() ?? '')
    .join('');
}

export function formatFileSize(bytes: number | null | undefined): string {
  if (!bytes) return '—';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/** Retrasa la ejecución: se usa en los campos de búsqueda. */
export function debounce<T extends (...args: never[]) => void>(fn: T, ms = 350) {
  let temporizador: ReturnType<typeof setTimeout>;

  return (...args: Parameters<T>) => {
    clearTimeout(temporizador);
    temporizador = setTimeout(() => fn(...args), ms);
  };
}
