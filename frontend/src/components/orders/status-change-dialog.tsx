import { useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { AlertCircle, ArrowRight, RefreshCw } from 'lucide-react';
import { toast } from 'sonner';

import { ordersApi } from '@/api';
import { queryKeys } from '@/lib/query-client';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { Textarea } from '@/components/ui/input';
import { Label } from '@/components/ui/primitives';
import { OrderStatusBadge } from '@/components/shared/status-badge';
import { cn } from '@/lib/utils';
import type { OrderStatus, ServiceOrder } from '@/types';

interface StatusChangeDialogProps {
  order: ServiceOrder;
  onDone: () => void;
  /** Control externo: lo usa el menu de acciones de cada fila del listado. */
  open?: boolean;
  onOpenChange?: (abierto: boolean) => void;
}

/**
 * Cambio de estado.
 *
 * Solo ofrece los estados a los que el backend permite pasar desde el
 * actual, y avisa por adelantado de los dos requisitos que el servidor
 * va a exigir al completar: responsable asignado, y diagnóstico y
 * solución escritos. Así el bloqueo no llega como sorpresa.
 */
export function StatusChangeDialog({
  order,
  onDone,
  open,
  onOpenChange,
}: StatusChangeDialogProps) {
  const [abiertoInterno, setAbiertoInterno] = useState(false);
  const controlado = open !== undefined;
  const abierto = controlado ? open : abiertoInterno;

  const cambiarApertura = (valor: boolean) => {
    if (!controlado) setAbiertoInterno(valor);
    onOpenChange?.(valor);
  };

  const [destino, setDestino] = useState<OrderStatus | null>(null);
  const [nota, setNota] = useState('');

  const { data: catalogos } = useQuery({
    queryKey: queryKeys.orders.catalogs,
    queryFn: ordersApi.catalogs,
    staleTime: 10 * 60_000,
  });

  const cambiar = useMutation({
    mutationFn: () => ordersApi.changeStatus(order.id, destino!, nota || undefined),
    onSuccess: (resultado) => {
      toast.success(`La orden pasó a «${resultado.statusLabel}»`);
      cambiarApertura(false);
      setDestino(null);
      setNota('');
      onDone();
    },
  });

  // La entrega y la cancelación tienen su propio flujo: piden datos que
  // aquí no se recogen.
  const disponibles = (catalogos?.transitions[order.status] ?? []).filter(
    (estado) => estado !== 'DELIVERED' && estado !== 'CANCELLED',
  );

  const etiqueta = (estado: OrderStatus) =>
    catalogos?.statuses.find((s) => s.value === estado)?.label ?? estado;

  // --- Requisitos para completar ---
  const faltaResponsable = !order.assignedTo;
  const faltaDiagnostico = !order.diagnosis?.trim();
  const faltaSolucion = !order.solution?.trim();

  const bloqueos =
    destino === 'COMPLETED'
      ? [
          faltaResponsable && 'asignar un técnico responsable',
          faltaDiagnostico && 'escribir el diagnóstico',
          faltaSolucion && 'escribir la solución aplicada',
        ].filter((valor): valor is string => Boolean(valor))
      : [];

  const puedeEnviar = Boolean(destino) && bloqueos.length === 0;

  return (
    <Dialog open={abierto} onOpenChange={cambiarApertura}>
      {!controlado && (
        <DialogTrigger asChild>
          <Button size="sm" disabled={disponibles.length === 0}>
            <RefreshCw />
            Cambiar estado
          </Button>
        </DialogTrigger>
      )}

      <DialogContent>
        <DialogHeader>
          <DialogTitle>Cambiar el estado de la orden</DialogTitle>
          <DialogDescription>
            La orden {order.orderNumber} está en «{order.statusLabel}». Elige el estado al
            que pasa y, si quieres, deja una nota del cambio.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="space-y-2">
            <Label>Nuevo estado</Label>

            <div className="grid gap-2 sm:grid-cols-2">
              {disponibles.map((estado) => (
                <button
                  key={estado}
                  type="button"
                  onClick={() => setDestino(estado)}
                  className={cn(
                    'flex items-center gap-2 rounded-md border p-2.5 text-left transition-colors',
                    destino === estado
                      ? 'border-primary bg-primary/5'
                      : 'hover:border-primary/40',
                  )}
                >
                  <OrderStatusBadge status={estado} label={etiqueta(estado)} />
                </button>
              ))}
            </div>

            {disponibles.length === 0 && (
              <p className="text-sm text-muted-foreground">
                Desde este estado no hay transiciones disponibles.
              </p>
            )}
          </div>

          {/* Requisitos pendientes para completar la orden */}
          {bloqueos.length > 0 && (
            <div className="flex gap-2.5 rounded-md border border-amber-500/40 bg-amber-500/[0.06] p-3">
              <AlertCircle className="mt-0.5 size-4 shrink-0 text-amber-600 dark:text-amber-400" />

              <div className="space-y-1 text-sm">
                <p className="font-medium">Antes de completar la orden falta:</p>
                <ul className="space-y-0.5 text-xs leading-relaxed text-muted-foreground">
                  {bloqueos.map((bloqueo) => (
                    <li key={bloqueo} className="flex gap-1.5">
                      <span aria-hidden="true">•</span>
                      {bloqueo}
                    </li>
                  ))}
                </ul>
                <p className="pt-0.5 text-xs leading-relaxed text-muted-foreground">
                  Sin un responsable no hay a quién preguntarle qué se hizo, y sin
                  diagnóstico ni solución la orden no deja historial del equipo.
                </p>
              </div>
            </div>
          )}

          {destino && (
            <div className="flex items-center justify-center gap-3 rounded-md bg-muted/60 p-3">
              <OrderStatusBadge status={order.status} label={order.statusLabel} />
              <ArrowRight className="size-4 text-muted-foreground" />
              <OrderStatusBadge status={destino} label={etiqueta(destino)} />
            </div>
          )}

          <div className="space-y-1.5">
            <Label htmlFor="nota-estado">Nota del cambio (opcional)</Label>
            <Textarea
              id="nota-estado"
              rows={3}
              value={nota}
              onChange={(evento) => setNota(evento.target.value)}
              placeholder="Por ejemplo: se pidió el repuesto al proveedor, llega el jueves."
            />
            <p className="text-xs text-muted-foreground">
              Queda en el historial de la orden, visible solo para el personal.
            </p>
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => cambiarApertura(false)}>
            Cancelar
          </Button>
          <Button
            disabled={!puedeEnviar}
            loading={cambiar.isPending}
            onClick={() => cambiar.mutate()}
          >
            Cambiar estado
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
