import { Badge, type BadgeProps } from '@/components/ui/badge';
import type {
  ItemCondition,
  OrderPriority,
  OrderStatus,
  PriceTier,
  SaleStatus,
  WarrantyStatus,
} from '@/types';

type Variante = NonNullable<BadgeProps['variant']>;

/**
 * Etiquetas de estado.
 *
 * El color es información, no decoración: el ámbar significa siempre
 * "esperando algo externo" y el verde "terminado". Quien mira el tablero
 * de lejos debe poder leerlo por color antes de leer el texto.
 */

const ESTADOS_ORDEN: Record<OrderStatus, { label: string; variant: Variante }> = {
  PENDING: { label: 'Pendiente', variant: 'muted' },
  DIAGNOSING: { label: 'En diagnóstico', variant: 'info' },
  QUOTING_PARTS: { label: 'Cotizando', variant: 'warning' },
  WAITING_APPROVAL: { label: 'Esperando aprobación', variant: 'warning' },
  WAITING_PARTS: { label: 'Esperando componentes', variant: 'warning' },
  IN_REPAIR: { label: 'En reparación', variant: 'default' },
  TESTING: { label: 'En pruebas', variant: 'purple' },
  MAINTENANCE: { label: 'Mantenimiento', variant: 'info' },
  COMPLETED: { label: 'Completada', variant: 'success' },
  DELIVERED: { label: 'Entregada', variant: 'secondary' },
  CANCELLED: { label: 'Cancelada', variant: 'destructive' },
};

export function OrderStatusBadge({
  status,
  label,
}: {
  status: OrderStatus;
  label?: string;
}) {
  const config = ESTADOS_ORDEN[status] ?? { label: status, variant: 'muted' as Variante };
  return <Badge variant={config.variant}>{label ?? config.label}</Badge>;
}

const PRIORIDADES: Record<OrderPriority, { label: string; variant: Variante }> = {
  LOW: { label: 'Baja', variant: 'muted' },
  NORMAL: { label: 'Normal', variant: 'secondary' },
  HIGH: { label: 'Alta', variant: 'warning' },
  URGENT: { label: 'Urgente', variant: 'destructive' },
};

export function PriorityBadge({ priority }: { priority: OrderPriority }) {
  const config = PRIORIDADES[priority] ?? { label: priority, variant: 'muted' as Variante };

  // La prioridad normal no se destaca: solo lo que se sale de lo normal
  // merece atención visual.
  if (priority === 'NORMAL') {
    return <span className="text-xs text-muted-foreground">{config.label}</span>;
  }

  return <Badge variant={config.variant}>{config.label}</Badge>;
}

const CONDICIONES: Record<ItemCondition, { label: string; variant: Variante }> = {
  NEW: { label: 'Nuevo', variant: 'success' },
  USED: { label: 'Usado', variant: 'warning' },
  REFURBISHED: { label: 'Reacondicionado', variant: 'info' },
  DAMAGED: { label: 'Averiado', variant: 'destructive' },
  FOR_PARTS: { label: 'Para repuestos', variant: 'muted' },
};

export function ConditionBadge({
  condition,
  label,
}: {
  condition: ItemCondition;
  label?: string;
}) {
  const config = CONDICIONES[condition] ?? { label: condition, variant: 'muted' as Variante };
  return <Badge variant={config.variant}>{label ?? config.label}</Badge>;
}

const ESTADOS_VENTA: Record<SaleStatus, { label: string; variant: Variante }> = {
  DRAFT: { label: 'Borrador', variant: 'muted' },
  CONFIRMED: { label: 'Confirmada', variant: 'info' },
  PAID: { label: 'Pagada', variant: 'success' },
  PARTIALLY_PAID: { label: 'Pago parcial', variant: 'warning' },
  CANCELLED: { label: 'Cancelada', variant: 'destructive' },
  REFUNDED: { label: 'Reembolsada', variant: 'secondary' },
};

export function SaleStatusBadge({ status, label }: { status: SaleStatus; label?: string }) {
  const config = ESTADOS_VENTA[status] ?? { label: status, variant: 'muted' as Variante };
  return <Badge variant={config.variant}>{label ?? config.label}</Badge>;
}

const ESTADOS_GARANTIA: Record<WarrantyStatus, { label: string; variant: Variante }> = {
  ACTIVE: { label: 'Vigente', variant: 'success' },
  EXPIRED: { label: 'Vencida', variant: 'muted' },
  VOID: { label: 'Anulada', variant: 'destructive' },
  NOT_COVERED: { label: 'Sin garantía', variant: 'secondary' },
  CLAIMED: { label: 'Reclamada', variant: 'info' },
};

export function WarrantyStatusBadge({
  status,
  label,
}: {
  status: WarrantyStatus;
  label?: string;
}) {
  const config = ESTADOS_GARANTIA[status] ?? { label: status, variant: 'muted' as Variante };
  return <Badge variant={config.variant}>{label ?? config.label}</Badge>;
}

export const ETIQUETAS_NIVEL_PRECIO: Record<PriceTier, string> = {
  DISTRIBUTOR: 'Venta a distribuidor',
  DISTRIBUTOR_MIN: 'Mínimo distribuidor',
  END_USER: 'Venta a cliente final',
  END_USER_MIN: 'Mínimo cliente final',
  CUSTOM: 'Precio manual',
};

export function PriceTierBadge({ tier }: { tier: PriceTier }) {
  const esDistribuidor = tier === 'DISTRIBUTOR' || tier === 'DISTRIBUTOR_MIN';
  const esMinimo = tier === 'DISTRIBUTOR_MIN' || tier === 'END_USER_MIN';

  return (
    <Badge variant={esMinimo ? 'warning' : esDistribuidor ? 'info' : 'secondary'}>
      {ETIQUETAS_NIVEL_PRECIO[tier] ?? tier}
    </Badge>
  );
}

export const ETIQUETAS_TIPO_SERVICIO: Record<string, string> = {
  HARDWARE: 'Hardware',
  SOFTWARE: 'Software',
  BOTH: 'Hardware y software',
  OTHER: 'Otro',
};

export const ETIQUETAS_TIPO_EQUIPO: Record<string, string> = {
  LAPTOP: 'Portátil',
  DESKTOP: 'Escritorio',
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

export const ETIQUETAS_TIPO_CLIENTE: Record<string, string> = {
  INDIVIDUAL: 'Persona',
  BUSINESS: 'Empresa',
  DISTRIBUTOR: 'Distribuidor',
};

export const ETIQUETAS_FORMA_PAGO: Record<string, string> = {
  CASH: 'Efectivo',
  TRANSFER: 'Transferencia',
  CARD: 'Tarjeta',
  CREDIT: 'Crédito',
  MIXED: 'Mixto',
  OTHER: 'Otro',
};

export const ETIQUETAS_MOVIMIENTO: Record<string, string> = {
  PURCHASE_IN: 'Entrada por compra',
  SALE_OUT: 'Salida por venta',
  ORDER_OUT: 'Instalado en orden',
  RETURN_IN: 'Devolución',
  ADJUST_IN: 'Ajuste positivo',
  ADJUST_OUT: 'Ajuste negativo',
  TRANSFER_IN: 'Traslado entrante',
  TRANSFER_OUT: 'Traslado saliente',
  WARRANTY_OUT: 'Salida por garantía',
};
