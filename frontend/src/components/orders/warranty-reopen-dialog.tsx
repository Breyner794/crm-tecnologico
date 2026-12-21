import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { ShieldAlert } from 'lucide-react';
import { toast } from 'sonner';

import { ordersApi } from '@/api';
import { cn, formatDate } from '@/lib/utils';
import {
  CLASES_BOTON_GARANTIA,
  MIN_CARACTERES_GARANTIA,
  contarCaracteres,
} from '@/lib/garantia';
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
import { WarrantyStatusBadge } from '@/components/shared/status-badge';
import type { ServiceOrder } from '@/types';

interface WarrantyReopenDialogProps {
  order: ServiceOrder;
  onDone: () => void;
}

/**
 * Reapertura de una orden entregada por garantía.
 *
 * El motivo es obligatorio y largo a propósito: es lo que después decide
 * si la garantía procedía, así que tiene que quedar completo por escrito.
 */
export function WarrantyReopenDialog({ order, onDone }: WarrantyReopenDialogProps) {
  const [abierto, setAbierto] = useState(false);
  const [motivo, setMotivo] = useState('');

  const caracteres = contarCaracteres(motivo);
  const faltan = Math.max(0, MIN_CARACTERES_GARANTIA - caracteres);
  const progreso = Math.min(100, (caracteres / MIN_CARACTERES_GARANTIA) * 100);
  const siguiente = order.warrantyCases.length + 1;

  const reabrir = useMutation({
    mutationFn: () => ordersApi.reopenForWarranty(order.id, motivo.trim()),
    onSuccess: () => {
      toast.success(`Orden ${order.orderNumber} reabierta por garantía #${siguiente}`, {
        description: 'El equipo vuelve a diagnóstico. Lo entregado queda como historial.',
      });
      setAbierto(false);
      setMotivo('');
      onDone();
    },
  });

  const ahora = new Date();

  return (
    <Dialog open={abierto} onOpenChange={setAbierto}>
      <DialogTrigger asChild>
        <Button size="sm" className={CLASES_BOTON_GARANTIA}>
          <ShieldAlert />
          Garantía
        </Button>
      </DialogTrigger>

      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>
            Reabrir {order.orderNumber} por garantía #{siguiente}
          </DialogTitle>
          <DialogDescription>
            La orden vuelve a diagnóstico. Lo que se entregó —diagnóstico, solución,
            componentes y evidencias— queda fijo como historial; el trabajo de la garantía
            se registra aparte.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          {order.warranties.length > 0 && (
            <div className="space-y-2 rounded-md border bg-muted/30 p-3">
              <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                Garantías emitidas en esta orden
              </p>
              <ul className="space-y-1.5">
                {order.warranties.map((garantia) => {
                  const vencida = garantia.endsAt && new Date(garantia.endsAt) < ahora;
                  return (
                    <li
                      key={garantia.id}
                      className="flex items-center justify-between gap-3 text-sm"
                    >
                      <span className="min-w-0 flex-1 truncate">{garantia.itemName}</span>
                      {garantia.endsAt && (
                        <span
                          className={cn(
                            'shrink-0 text-xs',
                            vencida ? 'text-destructive' : 'text-muted-foreground',
                          )}
                        >
                          {vencida ? 'Venció' : 'Vence'} el {formatDate(garantia.endsAt)}
                        </span>
                      )}
                      <WarrantyStatusBadge status={garantia.status} />
                    </li>
                  );
                })}
              </ul>
            </div>
          )}

          <div className="space-y-1.5">
            <Label htmlFor="motivo-garantia" required>
              ¿Por qué vuelve el equipo?
            </Label>
            <Textarea
              id="motivo-garantia"
              rows={10}
              autoFocus
              value={motivo}
              onChange={(evento) => setMotivo(evento.target.value)}
              placeholder="Qué falla trae el equipo, desde cuándo, en qué condiciones aparece, qué dice el cliente, qué relación tiene con el trabajo entregado y qué se observó al recibirlo de nuevo (golpes, humedad, sellos)…"
              invalid={motivo.length > 0 && faltan > 0}
            />

            <div className="space-y-1">
              <div className="h-1.5 overflow-hidden rounded-full bg-muted">
                <div
                  className={cn(
                    'h-full rounded-full transition-all',
                    faltan === 0 ? 'bg-emerald-500' : 'bg-amber-500',
                  )}
                  style={{ width: `${progreso}%` }}
                />
              </div>
              <p
                className={cn(
                  'flex justify-between text-xs',
                  faltan === 0
                    ? 'text-emerald-700 dark:text-emerald-400'
                    : 'text-muted-foreground',
                )}
              >
                <span>
                  {faltan === 0
                    ? 'Motivo completo.'
                    : `Faltan ${faltan} ${faltan === 1 ? 'carácter' : 'caracteres'}.`}
                </span>
                <span className="tabular-nums">
                  {caracteres} / {MIN_CARACTERES_GARANTIA} caracteres
                </span>
              </p>
            </div>
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => setAbierto(false)}>
            Volver
          </Button>
          <Button
            className={CLASES_BOTON_GARANTIA}
            disabled={faltan > 0}
            loading={reabrir.isPending}
            onClick={() => reabrir.mutate()}
          >
            <ShieldAlert />
            Reabrir por garantía
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
