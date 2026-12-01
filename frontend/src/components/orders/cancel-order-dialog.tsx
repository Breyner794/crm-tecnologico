import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { Ban } from 'lucide-react';
import { toast } from 'sonner';

import { ordersApi } from '@/api';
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
import type { ServiceOrder } from '@/types';

interface CancelOrderDialogProps {
  order: ServiceOrder;
  onDone: () => void;
  /** Control externo: lo usa el menu de acciones de cada fila del listado. */
  open?: boolean;
  onOpenChange?: (abierto: boolean) => void;
}

/**
 * Cancelación de la orden.
 *
 * El motivo es obligatorio: una orden cancelada sin explicación deja un
 * hueco en el historial del equipo, y es justo lo que hay que evitar.
 * Al cancelar, los componentes vuelven al inventario.
 */
export function CancelOrderDialog({
  order,
  onDone,
  open,
  onOpenChange,
}: CancelOrderDialogProps) {
  const [abiertoInterno, setAbiertoInterno] = useState(false);
  const controlado = open !== undefined;
  const abierto = controlado ? open : abiertoInterno;

  const cambiarApertura = (valor: boolean) => {
    if (!controlado) setAbiertoInterno(valor);
    onOpenChange?.(valor);
  };

  const [motivo, setMotivo] = useState('');

  const cancelar = useMutation({
    mutationFn: () => ordersApi.cancel(order.id, motivo.trim()),
    onSuccess: () => {
      toast.success(`Orden ${order.orderNumber} cancelada`, {
        description:
          order.parts.length > 0
            ? `${order.parts.length} componente(s) volvieron al inventario.`
            : undefined,
      });
      cambiarApertura(false);
      setMotivo('');
      onDone();
    },
  });

  const motivoValido = motivo.trim().length >= 10;

  return (
    <Dialog open={abierto} onOpenChange={cambiarApertura}>
      {!controlado && (
        <DialogTrigger asChild>
          <Button variant="outline" size="sm" className="text-destructive">
            <Ban />
            Cancelar
          </Button>
        </DialogTrigger>
      )}

      <DialogContent>
        <DialogHeader>
          <DialogTitle>Cancelar la orden {order.orderNumber}</DialogTitle>
          <DialogDescription>
            La orden quedará cerrada de forma definitiva.
            {order.parts.length > 0 &&
              ` Los ${order.parts.length} componente(s) registrados volverán al inventario.`}{' '}
            Si el trabajo se retoma más adelante habrá que abrir una orden nueva.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-1.5">
          <Label htmlFor="motivo-cancelacion" required>
            Motivo de la cancelación
          </Label>
          <Textarea
            id="motivo-cancelacion"
            rows={3}
            autoFocus
            value={motivo}
            onChange={(evento) => setMotivo(evento.target.value)}
            placeholder="Por ejemplo: el cliente no aprobó el presupuesto y retiró el equipo sin reparar."
            invalid={motivo.length > 0 && !motivoValido}
          />
          <p className="text-xs text-muted-foreground">
            Queda en el registro de auditoría y en el historial del equipo. Mínimo 10
            caracteres.
          </p>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => cambiarApertura(false)}>
            Volver
          </Button>
          <Button
            variant="destructive"
            disabled={!motivoValido}
            loading={cancelar.isPending}
            onClick={() => cancelar.mutate()}
          >
            Cancelar la orden
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
