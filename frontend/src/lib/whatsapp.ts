/**
 * Envío manual de seguimiento por WhatsApp.
 *
 * No hay integración con la API de WhatsApp: aquí sólo se redacta el
 * mensaje y se arma el enlace `wa.me`. Quien atiende abre la conversación
 * ya escrita y pulsa «enviar» en WhatsApp, de modo que el mensaje sale
 * desde la línea del taller y queda en su historial de chats.
 *
 * Los textos viven en `PLANTILLAS` como funciones puras para que, cuando
 * exista un módulo de plantillas configurable en el servidor, baste con
 * reemplazar la fuente de esas cadenas sin tocar las pantallas.
 */

import { formatDate, formatMoney, MONEDA } from '@/lib/utils';
import type { OrderStatus } from '@/types';

// ---------------------------------------------------------------------
//  Teléfono
// ---------------------------------------------------------------------

/**
 * Indicativo que se asume cuando el número viene escrito como local.
 *
 * Supuesto: el taller opera en Colombia (+57). Los celulares
 * colombianos tienen 10 dígitos y empiezan por 3; los fijos nuevos
 * también tienen 10 dígitos pero empiezan por 6 y rara vez tienen
 * WhatsApp. Si algún día el taller atiende otro país, basta pasar otro
 * `indicativoPorDefecto` o leerlo de la configuración.
 */
export const INDICATIVO_POR_DEFECTO = '57';

/** Longitud máxima de un número en formato internacional (E.164). */
const MAX_DIGITOS_E164 = 15;

/**
 * Deja el número en el formato que espera `wa.me`: sólo dígitos, con
 * indicativo de país y sin signos ni ceros de marcación.
 *
 * Devuelve `null` cuando el número no sirve para abrir un chat: vacío,
 * un fijo de 7 u 8 dígitos sin indicativo de área, o una cadena
 * demasiado larga para ser un número real.
 */
export function normalizarTelefono(
  telefono: string | null | undefined,
  indicativoPorDefecto: string = INDICATIVO_POR_DEFECTO,
): string | null {
  if (!telefono) return null;

  let digitos = telefono.replace(/\D/g, '');

  // Prefijos de marcación internacional: 00 en Europa, 011 en América.
  digitos = digitos.replace(/^(?:00|011)/, '');

  // El cero de marcación nacional y el del operador no viajan en el
  // número internacional.
  digitos = digitos.replace(/^0+/, '');

  if (digitos.length < 10 || digitos.length > MAX_DIGITOS_E164) return null;

  // Número escrito como local: le falta el indicativo de país.
  if (digitos.length === 10) return `${indicativoPorDefecto}${digitos}`;

  return digitos;
}

/**
 * El número tal como se lee en voz alta aquí: sin el indicativo de país
 * y agrupado de tres en tres.
 *
 * El `+57` sobra en pantalla —quien lee la página está en Colombia y
 * marca el número local—, pero sigue haciendo falta en el enlace
 * `tel:` y en el de WhatsApp, así que solo se quita de la vista.
 */
export function formatearTelefonoLocal(
  telefono: string | null | undefined,
  indicativoPorDefecto: string = INDICATIVO_POR_DEFECTO,
): string {
  if (!telefono) return '';

  const normalizado = normalizarTelefono(telefono, indicativoPorDefecto);

  // Si no se pudo normalizar se devuelve lo que haya escrito el taller:
  // un fijo corto o una extensión siguen siendo útiles en pantalla.
  if (!normalizado) return telefono.trim();

  const local = normalizado.startsWith(indicativoPorDefecto)
    ? normalizado.slice(indicativoPorDefecto.length)
    : normalizado;

  if (local.length === 10) {
    return `${local.slice(0, 3)} ${local.slice(3, 6)} ${local.slice(6)}`;
  }

  if (local.length === 7) {
    return `${local.slice(0, 3)} ${local.slice(3)}`;
  }

  return local;
}

/**
 * Si conviene mostrar el botón de WhatsApp para este número. Es una
 * heurística: sólo descarta lo que con seguridad no abre un chat.
 */
export function esNumeroWhatsAppProbable(
  telefono: string | null | undefined,
  indicativoPorDefecto: string = INDICATIVO_POR_DEFECTO,
): boolean {
  return normalizarTelefono(telefono, indicativoPorDefecto) !== null;
}

/**
 * Enlace que abre la conversación con el mensaje ya escrito. Devuelve
 * `null` si el número no es utilizable, para que quien llame decida si
 * oculta o deshabilita el botón.
 */
export function enlaceWhatsApp(
  telefono: string | null | undefined,
  mensaje: string,
  indicativoPorDefecto: string = INDICATIVO_POR_DEFECTO,
): string | null {
  const numero = normalizarTelefono(telefono, indicativoPorDefecto);
  if (!numero) return null;

  return `https://wa.me/${numero}?text=${encodeURIComponent(mensaje)}`;
}

/**
 * Abre WhatsApp en una pestaña nueva. Devuelve `false` si el número no
 * servía, para poder avisar en pantalla.
 */
export function abrirWhatsApp(
  telefono: string | null | undefined,
  mensaje: string,
  indicativoPorDefecto: string = INDICATIVO_POR_DEFECTO,
): boolean {
  const enlace = enlaceWhatsApp(telefono, mensaje, indicativoPorDefecto);
  if (!enlace) return false;

  window.open(enlace, '_blank', 'noopener,noreferrer');
  return true;
}

// ---------------------------------------------------------------------
//  Datos que entran en los mensajes
// ---------------------------------------------------------------------

/** Datos del taller que firman el mensaje. */
export interface DatosTaller {
  nombre: string;
  telefono?: string | null;
  direccion?: string | null;
  /**
   * Horario de atención. Hoy no existe como ajuste en el servidor; queda
   * previsto para cuando el módulo de configuración lo incluya.
   */
  horario?: string | null;
  /** Ajuste `documentos.diasRetiroEquipo`: plazo para recoger el equipo. */
  diasRetiro?: number | null;
}

/** Nombre del taller cuando todavía no llegó la configuración. */
export const NOMBRE_TALLER_POR_DEFECTO: string = import.meta.env.VITE_APP_NAME ?? '4Tech';

export const TALLER_POR_DEFECTO: DatosTaller = { nombre: NOMBRE_TALLER_POR_DEFECTO };

interface BaseMensaje {
  /** Nombre del cliente tal como está registrado. */
  cliente: string;
  taller?: DatosTaller;
}

export interface DatosRecepcion extends BaseMensaje {
  orderNumber: string;
  /** Marca y modelo ya combinados, o el tipo de equipo. */
  equipo?: string | null;
  problema?: string | null;
  promisedAt?: string | Date | null;
  enlaceSeguimiento?: string | null;
}

export interface DatosAvance extends BaseMensaje {
  orderNumber: string;
  /** Estado en español, el mismo que se ve en la interfaz. */
  estado: string;
  equipo?: string | null;
  /** Diagnóstico o nota breve; se recorta si viene muy largo. */
  nota?: string | null;
  enlaceSeguimiento?: string | null;
}

export interface DatosListo extends BaseMensaje {
  orderNumber: string;
  equipo?: string | null;
  total?: number | null;
  moneda?: string;
  isPaid?: boolean;
}

export interface DatosSeguimientoGeneral extends BaseMensaje {
  /** Motivo del contacto, si quien escribe quiere concretarlo. */
  motivo?: string | null;
}

// ---------------------------------------------------------------------
//  Textos
// ---------------------------------------------------------------------

/** Largo al que se recorta el diagnóstico para que el mensaje sea legible. */
const MAX_NOTA = 220;

/**
 * Une líneas descartando los datos ausentes: un campo opcional vacío no
 * debe dejar un hueco. La cadena vacía sí se conserva, porque es como se
 * escriben las líneas en blanco que separan los bloques del mensaje.
 */
function parrafo(...lineas: Array<string | null | undefined | false>): string {
  return lineas
    .filter((linea): linea is string => typeof linea === 'string')
    .join('\n');
}

/** Sólo el primer nombre: tratar de «señor Pérez García» suena a cobranza. */
function primerNombre(nombre: string): string {
  return nombre.trim().split(/\s+/)[0] || nombre.trim();
}

function recortar(texto: string, maximo = MAX_NOTA): string {
  const limpio = texto.trim().replace(/\s+/g, ' ');
  return limpio.length > maximo ? `${limpio.slice(0, maximo - 1).trimEnd()}…` : limpio;
}

/**
 * Textos de los mensajes. Agrupados por plantilla y sin lógica de
 * pantalla, pensando en que más adelante lleguen del servidor.
 */
const PLANTILLAS = {
  comun: {
    saludo: (cliente: string, taller: DatosTaller) =>
      `Hola ${primerNombre(cliente)}, le escribimos de ${taller.nombre}.`,

    seguimiento: (enlace?: string | null) =>
      enlace ? `Puede seguir el estado en cualquier momento aquí:\n${enlace}` : null,

    firma: (taller: DatosTaller) =>
      parrafo(
        'Quedamos atentos a cualquier inquietud.',
        '',
        taller.nombre,
        taller.telefono ? `Tel. ${taller.telefono}` : null,
      ),
  },

  recepcion: {
    intro: 'Recibimos su equipo y ya quedó registrado en el taller.',
    orden: (numero: string) => `Orden: ${numero}`,
    equipo: (equipo?: string | null) => (equipo ? `Equipo: ${equipo}` : null),
    problema: (problema?: string | null) =>
      problema ? `Falla reportada: ${recortar(problema)}` : null,
    promesa: (fecha?: string | Date | null) =>
      fecha ? `Fecha estimada de entrega: ${formatDate(fecha)}` : null,
    cierre: 'Le avisaremos por este mismo medio en cuanto haya novedades.',
  },

  avance: {
    intro: 'Le contamos cómo va su equipo.',
    orden: (numero: string, equipo?: string | null) =>
      equipo ? `Orden: ${numero} · ${equipo}` : `Orden: ${numero}`,
    estado: (estado: string) => `Estado actual: ${estado}`,
    nota: (nota?: string | null) => (nota ? `Detalle: ${recortar(nota)}` : null),
  },

  listo: {
    intro: '¡Buenas noticias! Su equipo ya está listo para retirar. 🎉',
    orden: (numero: string, equipo?: string | null) =>
      equipo ? `Orden: ${numero} · ${equipo}` : `Orden: ${numero}`,
    total: (total: number, moneda: string) =>
      `Total a pagar: ${formatMoney(total, moneda)}`,
    pagado: 'La orden ya está pagada, sólo falta retirar el equipo.',
    donde: (taller: DatosTaller) =>
      parrafo(
        taller.direccion ? `Dirección: ${taller.direccion}` : null,
        taller.horario ? `Horario de atención: ${taller.horario}` : null,
        taller.diasRetiro
          ? `Puede retirarlo dentro de los próximos ${taller.diasRetiro} días.`
          : null,
      ) || null,
    cierre: 'Por favor traiga el comprobante de la orden al venir por el equipo.',
  },

  general: {
    intro: 'Queremos saber cómo le ha ido con el equipo después del servicio.',
    motivo: (motivo?: string | null) => (motivo ? recortar(motivo, 400) : null),
    cierre:
      'Si necesita una revisión, un mantenimiento o tiene alguna duda, escríbanos por aquí.',
  },
} as const;

// ---------------------------------------------------------------------
//  Constructores de mensaje
// ---------------------------------------------------------------------

/** Se recibió el equipo. */
export function mensajeRecepcion({
  cliente,
  taller = TALLER_POR_DEFECTO,
  orderNumber,
  equipo,
  problema,
  promisedAt,
  enlaceSeguimiento,
}: DatosRecepcion): string {
  const { comun, recepcion } = PLANTILLAS;

  return parrafo(
    comun.saludo(cliente, taller),
    '',
    recepcion.intro,
    '',
    recepcion.orden(orderNumber),
    recepcion.equipo(equipo),
    recepcion.problema(problema),
    recepcion.promesa(promisedAt),
    '',
    recepcion.cierre,
    comun.seguimiento(enlaceSeguimiento) ? '' : null,
    comun.seguimiento(enlaceSeguimiento),
    '',
    comun.firma(taller),
  );
}

/** Avance o cambio de estado. */
export function mensajeAvance({
  cliente,
  taller = TALLER_POR_DEFECTO,
  orderNumber,
  estado,
  equipo,
  nota,
  enlaceSeguimiento,
}: DatosAvance): string {
  const { comun, avance } = PLANTILLAS;

  return parrafo(
    comun.saludo(cliente, taller),
    '',
    avance.intro,
    '',
    avance.orden(orderNumber, equipo),
    avance.estado(estado),
    avance.nota(nota),
    comun.seguimiento(enlaceSeguimiento) ? '' : null,
    comun.seguimiento(enlaceSeguimiento),
    '',
    comun.firma(taller),
  );
}

/** Equipo listo para retirar. */
export function mensajeListo({
  cliente,
  taller = TALLER_POR_DEFECTO,
  orderNumber,
  equipo,
  total,
  moneda = MONEDA,
  isPaid,
}: DatosListo): string {
  const { comun, listo } = PLANTILLAS;
  const donde = listo.donde(taller);

  return parrafo(
    comun.saludo(cliente, taller),
    '',
    listo.intro,
    '',
    listo.orden(orderNumber, equipo),
    isPaid ? listo.pagado : typeof total === 'number' ? listo.total(total, moneda) : null,
    donde ? '' : null,
    donde,
    '',
    listo.cierre,
    '',
    comun.firma(taller),
  );
}

/** Seguimiento genérico, sin una orden concreta. */
export function mensajeSeguimientoGeneral({
  cliente,
  taller = TALLER_POR_DEFECTO,
  motivo,
}: DatosSeguimientoGeneral): string {
  const { comun, general } = PLANTILLAS;

  return parrafo(
    comun.saludo(cliente, taller),
    '',
    general.motivo(motivo) ?? general.intro,
    '',
    general.cierre,
    '',
    comun.firma(taller),
  );
}

// ---------------------------------------------------------------------
//  Elección de plantilla según el estado de la orden
// ---------------------------------------------------------------------

export interface DatosOrdenWhatsApp {
  cliente: string;
  taller?: DatosTaller;
  status: OrderStatus;
  /** Etiqueta del estado en español, la misma que se ve en la interfaz. */
  estadoLabel: string;
  orderNumber: string;
  equipo?: string | null;
  problema?: string | null;
  promisedAt?: string | Date | null;
  diagnosis?: string | null;
  solution?: string | null;
  total?: number | null;
  moneda?: string;
  isPaid?: boolean;
  enlaceSeguimiento?: string | null;
}

/**
 * Plantilla que corresponde al momento en que está la orden.
 *
 * Una orden recién abierta pide el acuse de recepción; una terminada,
 * el aviso de retiro; cualquier estado intermedio, un avance. La ya
 * entregada se trata como posventa: avisar de un retiro que ya ocurrió
 * sólo confunde al cliente.
 */
export function mensajeSegunEstadoOrden(datos: DatosOrdenWhatsApp): string {
  const {
    cliente,
    taller,
    status,
    estadoLabel,
    orderNumber,
    equipo,
    problema,
    promisedAt,
    diagnosis,
    solution,
    total,
    moneda,
    isPaid,
    enlaceSeguimiento,
  } = datos;

  if (status === 'PENDING') {
    return mensajeRecepcion({
      cliente,
      taller,
      orderNumber,
      equipo,
      problema,
      promisedAt,
      enlaceSeguimiento,
    });
  }

  if (status === 'COMPLETED') {
    return mensajeListo({
      cliente,
      taller,
      orderNumber,
      equipo,
      total,
      moneda,
      isPaid,
    });
  }

  if (status === 'DELIVERED') {
    return mensajeSeguimientoGeneral({ cliente, taller });
  }

  return mensajeAvance({
    cliente,
    taller,
    orderNumber,
    estado: estadoLabel,
    equipo,
    nota: solution ?? diagnosis ?? null,
    enlaceSeguimiento,
  });
}

/** Nombre del botón según la plantilla que va a usarse. */
export function etiquetaSegunEstadoOrden(status: OrderStatus): string {
  if (status === 'PENDING') return 'Avisar la recepción por WhatsApp';
  if (status === 'COMPLETED') return 'Avisar que está listo por WhatsApp';
  if (status === 'DELIVERED') return 'Hacer seguimiento por WhatsApp';
  return 'Enviar avance por WhatsApp';
}
