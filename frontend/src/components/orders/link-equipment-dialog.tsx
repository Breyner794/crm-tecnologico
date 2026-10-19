import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Laptop, Link2, Loader2, Search } from 'lucide-react';
import { toast } from 'sonner';

import { equipmentApi, ordersApi } from '@/api';
import { queryKeys } from '@/lib/query-client';
import { cn, formatDate } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Separator } from '@/components/ui/primitives';
import { EmptyState } from '@/components/shared/empty-state';
import { ETIQUETAS_TIPO_EQUIPO } from '@/components/shared/status-badge';
import { EquipmentDialog } from '@/components/customers/equipment-dialog';
import type { Equipment, ServiceOrder } from '@/types';

interface LinkEquipmentDialogProps {
  order: ServiceOrder;
  onDone: () => void;
}

/**
 * Enlaza un equipo a una orden ya abierta.
 *
 * Al recibir en el mostrador no siempre se sabe qué equipo es —puede que
 * ni siquiera estuviera registrado—, así que el enlace tiene que poder
 * hacerse después. Sin equipo enlazado, el trabajo no entra en el
 * historial de esa máquina, que es justo lo que este sistema existe para
 * conservar.
 *
 * Solo lista los equipos del cliente de la orden: enlazar el equipo de
 * otra persona mezclaría dos historiales.
 */
export function LinkEquipmentDialog({ order, onDone }: LinkEquipmentDialogProps) {
  const queryClient = useQueryClient();
  const [abierto, setAbierto] = useState(false);
  const [busqueda, setBusqueda] = useState('');
  const [seleccionado, setSeleccionado] = useState<string | null>(null);

  const clienteId = order.customer?.id ?? '';

  const { data: equipos, isLoading } = useQuery({
    queryKey: queryKeys.equipment.byCustomer(clienteId),
    queryFn: () => equipmentApi.byCustomer(clienteId),
    enabled: abierto && Boolean(clienteId),
  });

  // Al abrir, se parte del equipo que ya tiene la orden.
  useEffect(() => {
    if (abierto) {
      setSeleccionado(order.equipment?.id ?? null);
      setBusqueda('');
    }
  }, [abierto, order.equipment?.id]);

  const enlazar = useMutation({
    mutationFn: () => ordersApi.updateAdmin(order.id, { equipmentId: seleccionado }),
    onSuccess: () => {
      toast.success('Equipo enlazado a la orden', {
        description: 'El trabajo quedará en el historial de este equipo.',
      });
      void queryClient.invalidateQueries({ queryKey: queryKeys.equipment.all });
      setAbierto(false);
      onDone();
    },
  });

  const filtrados = (equipos ?? []).filter((equipo) => {
    if (!busqueda.trim()) return true;

    const texto = busqueda.trim().toLowerCase();
    return [equipo.brand, equipo.model, equipo.serialNumber, equipo.internalTag]
      .filter(Boolean)
      .some((campo) => String(campo).toLowerCase().includes(texto));
  });

  const yaEnlazado = seleccionado === (order.equipment?.id ?? null);
  const esCambio = Boolean(order.equipment);

  return (
    <Dialog open={abierto} onOpenChange={setAbierto}>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm" className="w-full gap-1.5">
          <Link2 className="size-3.5" />
          {esCambio ? 'Cambiar equipo' : 'Enlazar equipo'}
        </Button>
      </DialogTrigger>

      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>
            {esCambio ? 'Cambiar el equipo de la orden' : 'Enlazar un equipo'}
          </DialogTitle>
          <DialogDescription>
            Equipos registrados a nombre de {order.customer?.fullName}. Al enlazarlo,
            esta orden pasa a formar parte del historial de ese equipo.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3">
          {/* El buscador solo aparece cuando hay suficientes equipos
              para que haga falta. */}
          {(equipos?.length ?? 0) > 4 && (
            <div className="relative">
              <Search className="absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={busqueda}
                onChange={(evento) => setBusqueda(evento.target.value)}
                placeholder="Marca, modelo, serie o etiqueta…"
                className="pl-8"
              />
            </div>
          )}

          {isLoading ? (
            <div className="flex items-center justify-center gap-2 py-10 text-sm text-muted-foreground">
              <Loader2 className="size-4 animate-spin" />
              Cargando equipos…
            </div>
          ) : filtrados.length === 0 ? (
            <EmptyState
              icon={Laptop}
              title={
                busqueda
                  ? `Ningún equipo coincide con «${busqueda}»`
                  : 'Este cliente no tiene equipos registrados'
              }
              description={
                busqueda
                  ? 'Prueba con la serie o la marca.'
                  : 'Regístralo ahora y queda enlazado a esta orden.'
              }
            />
          ) : (
            <div className="max-h-72 space-y-2 overflow-y-auto">
              {filtrados.map((equipo: Equipment) => {
                const elegido = seleccionado === equipo.id;
                const actual = order.equipment?.id === equipo.id;

                return (
                  <button
                    key={equipo.id}
                    type="button"
                    onClick={() => setSeleccionado(equipo.id)}
                    className={cn(
                      'flex w-full items-start justify-between gap-3 rounded-md border p-3 text-left transition-colors',
                      elegido ? 'border-primary bg-primary/5' : 'hover:border-primary/40',
                    )}
                  >
                    <div className="min-w-0 space-y-0.5">
                      <p className="truncate text-sm font-medium">
                        {[equipo.brand, equipo.model].filter(Boolean).join(' ') ||
                          ETIQUETAS_TIPO_EQUIPO[equipo.type]}
                      </p>

                      <p className="text-xs text-muted-foreground">
                        {ETIQUETAS_TIPO_EQUIPO[equipo.type]}
                        {equipo.serialNumber && ` · serie ${equipo.serialNumber}`}
                      </p>

                      <p className="text-2xs text-muted-foreground">
                        Registrado el {formatDate(equipo.createdAt)}
                      </p>
                    </div>

                    <div className="flex shrink-0 flex-col items-end gap-1">
                      {actual && <Badge variant="info">Enlazado ahora</Badge>}

                      {equipo._count?.serviceOrders ? (
                        <Badge variant="muted">
                          {equipo._count.serviceOrders} orden(es)
                        </Badge>
                      ) : (
                        <Badge variant="secondary">Primera vez</Badge>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          )}

          <Separator />

          <div className="flex items-center justify-between gap-3">
            <p className="text-xs leading-relaxed text-muted-foreground">
              ¿El equipo no está en la lista?
            </p>

            <EquipmentDialog
              customerId={clienteId}
              trigger={
                <Button variant="outline" size="sm" className="shrink-0">
                  <Laptop className="size-3.5" />
                  Registrar equipo
                </Button>
              }
              onCreated={(equipo) => {
                // Se selecciona solo: registrar un equipo desde aquí
                // siempre es para enlazar ese mismo.
                setSeleccionado(equipo.id);
                void queryClient.invalidateQueries({
                  queryKey: queryKeys.equipment.byCustomer(clienteId),
                });
              }}
            />
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => setAbierto(false)}>
            Cancelar
          </Button>
          <Button
            disabled={!seleccionado || yaEnlazado}
            loading={enlazar.isPending}
            onClick={() => enlazar.mutate()}
          >
            {yaEnlazado ? 'Ya está enlazado' : 'Enlazar a la orden'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
