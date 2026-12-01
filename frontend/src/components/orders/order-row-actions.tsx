import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Ban, Eye, Loader2, MoreVertical, Pencil, RefreshCw } from 'lucide-react';

import { ordersApi } from '@/api';
import { queryKeys } from '@/lib/query-client';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { EditOrderDialog } from '@/components/orders/edit-order-dialog';
import { StatusChangeDialog } from '@/components/orders/status-change-dialog';
import { CancelOrderDialog } from '@/components/orders/cancel-order-dialog';
import type { ServiceOrderSummary } from '@/types';

type Accion = 'editar' | 'estado' | 'cancelar';

interface OrderRowActionsProps {
  order: ServiceOrderSummary;
  /** Solo el administrador ve editar y cancelar. */
  isAdmin: boolean;
  onDone: () => void;
}

/**
 * Menú de acciones de cada fila del listado.
 *
 * El listado trae órdenes resumidas, pero los diálogos necesitan la orden
 * completa (componentes instalados, diagnóstico, importes). Así que la carga
 * se dispara solo al elegir una acción: pedir el detalle de 25 órdenes al
 * pintar la tabla sería absurdo.
 */
export function OrderRowActions({ order, isAdmin, onDone }: OrderRowActionsProps) {
  const navigate = useNavigate();
  const [accion, setAccion] = useState<Accion | null>(null);

  const cerrada = order.status === 'DELIVERED' || order.status === 'CANCELLED';

  const { data: completa, isLoading } = useQuery({
    queryKey: queryKeys.orders.byId(order.id),
    queryFn: () => ordersApi.byId(order.id),
    enabled: accion !== null,
  });

  const cerrar = (abierto: boolean) => {
    if (!abierto) setAccion(null);
  };

  return (
    // Las filas navegan al hacer clic: el menú no debe arrastrar ese clic.
    <div onClick={(evento) => evento.stopPropagation()}>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="icon-sm" aria-label="Acciones de la orden">
            {isLoading ? <Loader2 className="animate-spin" /> : <MoreVertical />}
          </Button>
        </DropdownMenuTrigger>

        <DropdownMenuContent align="end">
          <DropdownMenuItem onClick={() => navigate(`/ordenes/${order.id}`)}>
            <Eye />
            Ver la orden
          </DropdownMenuItem>

          {!cerrada && (
            <>
              <DropdownMenuSeparator />

              {isAdmin && (
                <DropdownMenuItem onClick={() => setAccion('editar')}>
                  <Pencil />
                  Editar
                </DropdownMenuItem>
              )}

              <DropdownMenuItem onClick={() => setAccion('estado')}>
                <RefreshCw />
                Cambiar estado
              </DropdownMenuItem>

              {isAdmin && (
                <DropdownMenuItem destructive onClick={() => setAccion('cancelar')}>
                  <Ban />
                  Cancelar
                </DropdownMenuItem>
              )}
            </>
          )}
        </DropdownMenuContent>
      </DropdownMenu>

      {/* Los diálogos se montan con la orden ya cargada, controlados desde aquí. */}
      {completa && accion === 'editar' && (
        <EditOrderDialog order={completa} onDone={onDone} open onOpenChange={cerrar} />
      )}

      {completa && accion === 'estado' && (
        <StatusChangeDialog order={completa} onDone={onDone} open onOpenChange={cerrar} />
      )}

      {completa && accion === 'cancelar' && (
        <CancelOrderDialog order={completa} onDone={onDone} open onOpenChange={cerrar} />
      )}
    </div>
  );
}
