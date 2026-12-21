import { OrderStatus } from '@prisma/client';

/** Etiquetas en español para la interfaz, los documentos y los correos. */
export const ETIQUETAS_ESTADO: Record<OrderStatus, string> = {
  PENDING: 'Pendiente',
  DIAGNOSING: 'En diagnóstico',
  QUOTING_PARTS: 'Cotizando componentes',
  WAITING_APPROVAL: 'Esperando aprobación del cliente',
  WAITING_PARTS: 'Esperando componentes',
  IN_REPAIR: 'En reparación',
  TESTING: 'En pruebas',
  MAINTENANCE: 'En mantenimiento',
  COMPLETED: 'Completada',
  DELIVERED: 'Entregada',
  CANCELLED: 'Cancelada',
};

/**
 * Descripción pensada para el cliente. El tablero público y el enlace de
 * seguimiento usan estos textos: explican la espera sin revelar detalles
 * internos del taller.
 */
export const ETIQUETAS_ESTADO_PUBLICAS: Record<OrderStatus, string> = {
  PENDING: 'Recepción registrada — en espera de diagnóstico',
  DIAGNOSING: 'En revisión técnica',
  QUOTING_PARTS: 'Cotizando los componentes necesarios',
  WAITING_APPROVAL: 'Esperando tu aprobación del presupuesto',
  WAITING_PARTS: 'Esperando la llegada de componentes',
  IN_REPAIR: 'En reparación',
  TESTING: 'En pruebas finales',
  MAINTENANCE: 'En mantenimiento',
  COMPLETED: 'Listo para retirar',
  DELIVERED: 'Entregado',
  CANCELLED: 'Cancelado',
};

/**
 * Nombre legible del tipo de equipo. Vive aquí porque lo usan tanto los
 * documentos y correos como la página pública de seguimiento.
 */
export const ETIQUETAS_EQUIPO: Record<string, string> = {
  LAPTOP: 'Portátil',
  DESKTOP: 'Equipo de escritorio',
  ALL_IN_ONE: 'Todo en uno',
  SERVER: 'Servidor',
  PRINTER: 'Impresora',
  MONITOR: 'Monitor',
  PHONE: 'Teléfono',
  TABLET: 'Tableta',
  CONSOLE: 'Consola',
  NETWORK_DEVICE: 'Equipo de red',
  PERIPHERAL: 'Periférico',
  OTHER: 'Otro',
};

/**
 * Estados a los que se puede pasar desde cada estado.
 *
 * El flujo no es lineal a propósito: un equipo en pruebas puede volver a
 * reparación, y una cotización puede quedar sin aprobación. Lo que no se
 * permite es reabrir algo ya entregado ni saltar directo de pendiente a
 * completado sin pasar por el trabajo.
 */
export const TRANSICIONES_PERMITIDAS: Record<OrderStatus, OrderStatus[]> = {
  PENDING: [
    OrderStatus.DIAGNOSING,
    OrderStatus.IN_REPAIR,
    OrderStatus.MAINTENANCE,
    OrderStatus.QUOTING_PARTS,
    OrderStatus.CANCELLED,
  ],
  DIAGNOSING: [
    OrderStatus.QUOTING_PARTS,
    OrderStatus.WAITING_APPROVAL,
    OrderStatus.IN_REPAIR,
    OrderStatus.MAINTENANCE,
    OrderStatus.TESTING,
    OrderStatus.COMPLETED,
    OrderStatus.PENDING,
    OrderStatus.CANCELLED,
  ],
  QUOTING_PARTS: [
    OrderStatus.WAITING_APPROVAL,
    OrderStatus.WAITING_PARTS,
    OrderStatus.IN_REPAIR,
    OrderStatus.DIAGNOSING,
    OrderStatus.CANCELLED,
  ],
  WAITING_APPROVAL: [
    OrderStatus.WAITING_PARTS,
    OrderStatus.IN_REPAIR,
    OrderStatus.QUOTING_PARTS,
    OrderStatus.DIAGNOSING,
    OrderStatus.COMPLETED,
    OrderStatus.CANCELLED,
  ],
  WAITING_PARTS: [
    OrderStatus.IN_REPAIR,
    OrderStatus.QUOTING_PARTS,
    OrderStatus.TESTING,
    OrderStatus.CANCELLED,
  ],
  IN_REPAIR: [
    OrderStatus.TESTING,
    OrderStatus.WAITING_PARTS,
    OrderStatus.QUOTING_PARTS,
    OrderStatus.MAINTENANCE,
    OrderStatus.COMPLETED,
    OrderStatus.DIAGNOSING,
    OrderStatus.CANCELLED,
  ],
  TESTING: [
    OrderStatus.COMPLETED,
    // Falló la prueba: vuelve al banco de trabajo.
    OrderStatus.IN_REPAIR,
    OrderStatus.WAITING_PARTS,
    OrderStatus.DIAGNOSING,
    OrderStatus.CANCELLED,
  ],
  MAINTENANCE: [
    OrderStatus.TESTING,
    OrderStatus.IN_REPAIR,
    OrderStatus.COMPLETED,
    OrderStatus.CANCELLED,
  ],
  COMPLETED: [
    OrderStatus.DELIVERED,
    // Se detectó algo al entregar y hay que retomarla.
    OrderStatus.IN_REPAIR,
    OrderStatus.TESTING,
  ],
  // Una orden entregada o cancelada es definitiva: cualquier trabajo
  // posterior se registra como una orden nueva, para no perder el
  // historial de lo ya facturado.
  DELIVERED: [],
  CANCELLED: [],
};

/** Estados que cuentan como "orden cerrada". */
export const ESTADOS_CERRADOS: OrderStatus[] = [
  OrderStatus.DELIVERED,
  OrderStatus.CANCELLED,
];

/**
 * Estados en los que ya no se tocan los componentes instalados.
 *
 * Va más allá de los cerrados porque al completar la orden se emiten
 * los certificados de garantía de cada pieza: si después se agrega o
 * se quita una, los certificados dejan de corresponder con lo que
 * lleva el equipo. Para cambiarlos hay que devolver la orden a
 * reparación, que es una transición permitida.
 */
export const ESTADOS_SIN_CAMBIOS_DE_COMPONENTES: OrderStatus[] = [
  OrderStatus.COMPLETED,
  ...ESTADOS_CERRADOS,
];

/** Estados que exigen que la orden tenga un técnico responsable. */
export const ESTADOS_QUE_EXIGEN_RESPONSABLE: OrderStatus[] = [
  OrderStatus.COMPLETED,
  OrderStatus.DELIVERED,
];

/** Estados que aparecen en el tablero de pendientes. */
export const ESTADOS_EN_TABLERO: OrderStatus[] = [
  OrderStatus.PENDING,
  OrderStatus.DIAGNOSING,
  OrderStatus.QUOTING_PARTS,
  OrderStatus.WAITING_APPROVAL,
  OrderStatus.WAITING_PARTS,
  OrderStatus.IN_REPAIR,
  OrderStatus.TESTING,
  OrderStatus.MAINTENANCE,
  OrderStatus.COMPLETED,
];

export const ETIQUETAS_PRIORIDAD: Record<string, string> = {
  LOW: 'Baja',
  NORMAL: 'Normal',
  HIGH: 'Alta',
  URGENT: 'Urgente',
};

export const ETIQUETAS_TIPO_SERVICIO: Record<string, string> = {
  HARDWARE: 'Hardware',
  SOFTWARE: 'Software',
  BOTH: 'Hardware y software',
  OTHER: 'Otro',
};

/**
 * Caracteres mínimos para reabrir una orden por garantía. Obliga a dejar
 * por escrito qué falla trae el equipo de vuelta, cuándo empezó y qué
 * dice el cliente: es lo que después decide si la garantía procede.
 */
export const MIN_CARACTERES_GARANTIA = 100;

/** Caracteres mínimos de la observación al entregar una garantía. */
export const MIN_CARACTERES_ENTREGA_GARANTIA = 15;

/** Largo real del texto: los espacios repetidos cuentan como uno. */
export function contarCaracteres(texto: string | null | undefined): number {
  if (!texto) return 0;
  return texto.replace(/\s+/g, ' ').trim().length;
}
