import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  AlertCircle,
  Clock,
  Maximize2,
  Minimize2,
  Monitor,
  RefreshCw,
} from 'lucide-react';

import { boardApi, publicApi } from '@/api';
import { useAuthStore } from '@/stores/auth-store';
import { cn } from '@/lib/utils';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { EmptyState } from '@/components/shared/empty-state';
import { SectionLoader } from '@/components/shared/full-page-loader';
import type { BoardOrder, OrderStatus } from '@/types';

const SEGUNDOS_REFRESCO = Number(import.meta.env.VITE_BOARD_REFRESH_SECONDS ?? 30);

/** Color por estado, pensado para leerse de lejos en una pantalla. */
const COLORES: Record<string, string> = {
  PENDING: 'border-l-slate-400 bg-slate-500/[0.04]',
  DIAGNOSING: 'border-l-sky-500 bg-sky-500/[0.05]',
  QUOTING_PARTS: 'border-l-amber-500 bg-amber-500/[0.05]',
  WAITING_APPROVAL: 'border-l-amber-500 bg-amber-500/[0.05]',
  WAITING_PARTS: 'border-l-amber-500 bg-amber-500/[0.05]',
  IN_REPAIR: 'border-l-blue-600 bg-blue-500/[0.05]',
  TESTING: 'border-l-violet-500 bg-violet-500/[0.05]',
  MAINTENANCE: 'border-l-sky-500 bg-sky-500/[0.05]',
  COMPLETED: 'border-l-emerald-500 bg-emerald-500/[0.06]',
};

interface BoardScreenPageProps {
  /** true cuando se muestra dentro del panel del administrador. */
  embedded?: boolean;
}

/**
 * Tablero de órdenes pendientes.
 *
 * Está hecho para proyectarse en una pantalla del local. Muestra número
 * de orden, una descripción del problema y el estado — y nada más: sin
 * nombres, sin teléfonos y sin correos. La idea es que quien espera
 * entienda que hay una cola y se ubique por su número de orden.
 *
 * En modo autenticado usa la ruta interna; sin sesión usa la pública, de
 * forma que la pantalla del local no dependa de que alguien mantenga una
 * sesión abierta.
 */
export function BoardScreenPage({ embedded = false }: BoardScreenPageProps) {
  const user = useAuthStore((estado) => estado.user);
  const usarRutaInterna = Boolean(user) && embedded;

  const [pantallaCompleta, setPantallaCompleta] = useState(false);
  const [filtro, setFiltro] = useState<OrderStatus | 'TODAS'>('TODAS');

  const { data, isLoading, isError, refetch, isFetching, dataUpdatedAt } = useQuery({
    queryKey: ['board', usarRutaInterna],
    queryFn: () => (usarRutaInterna ? boardApi.get(120) : publicApi.board(120)),
    // La pantalla se actualiza sola: nadie va a estar refrescándola.
    refetchInterval: SEGUNDOS_REFRESCO * 1000,
    refetchIntervalInBackground: true,
    staleTime: 0,
  });

  // Pantalla completa para el televisor del local.
  const alternarPantallaCompleta = async () => {
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
        setPantallaCompleta(false);
      } else {
        await document.documentElement.requestFullscreen();
        setPantallaCompleta(true);
      }
    } catch {
      // Algunos navegadores lo bloquean si no viene de un gesto directo;
      // no es crítico, el tablero funciona igual.
      setPantallaCompleta(Boolean(document.fullscreenElement));
    }
  };

  useEffect(() => {
    const sincronizar = () => setPantallaCompleta(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', sincronizar);
    return () => document.removeEventListener('fullscreenchange', sincronizar);
  }, []);

  if (isLoading) return <SectionLoader message="Cargando el tablero…" />;

  if (isError || !data) {
    return (
      <div className="flex min-h-screen items-center justify-center p-6">
        <EmptyState
          icon={AlertCircle}
          title="No se pudo cargar el tablero"
          description="Revisa la conexión con el servidor. El tablero vuelve a intentarlo automáticamente."
          action={
            <Button variant="outline" size="sm" onClick={() => void refetch()}>
              <RefreshCw />
              Reintentar ahora
            </Button>
          }
        />
      </div>
    );
  }

  const ordenes =
    filtro === 'TODAS'
      ? data.orders
      : data.orders.filter((orden) => orden.status === filtro);

  const contenido = (
    <div className={cn('space-y-5', !embedded && 'board-screen min-h-screen p-6 sm:p-8')}>
      {/* ================= Encabezado ================= */}

      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div className="space-y-1">
          <div className="flex items-center gap-2.5">
            <Monitor className="size-5 text-primary" />
            <h1
              className={cn(
                'font-semibold tracking-tight',
                embedded ? 'text-xl' : 'text-2xl sm:text-3xl',
              )}
            >
              Órdenes en proceso
            </h1>
          </div>

          <p className="text-sm text-muted-foreground">
            {data.companyName} · {data.total} orden{data.total === 1 ? '' : 'es'} en el
            taller
          </p>
        </div>

        <div className="flex items-center gap-2">
          <span className="text-xs text-muted-foreground">
            Actualizado {new Date(dataUpdatedAt).toLocaleTimeString('es')}
            {isFetching && ' · actualizando…'}
          </span>

          <Button
            variant="outline"
            size="icon-sm"
            onClick={() => void refetch()}
            aria-label="Actualizar ahora"
            className="no-print"
          >
            <RefreshCw className={cn(isFetching && 'animate-spin')} />
          </Button>

          <Button
            variant="outline"
            size="icon-sm"
            onClick={() => void alternarPantallaCompleta()}
            aria-label="Pantalla completa"
            className="no-print"
          >
            {pantallaCompleta ? <Minimize2 /> : <Maximize2 />}
          </Button>
        </div>
      </div>

      {/* ================= Contadores por estado ================= */}

      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => setFiltro('TODAS')}
          className={cn(
            'rounded-md border px-3 py-1.5 text-sm transition-colors',
            filtro === 'TODAS'
              ? 'border-primary bg-primary/10 font-medium text-primary'
              : 'hover:border-primary/40',
          )}
        >
          Todas <span className="tabular-nums">({data.total})</span>
        </button>

        {data.counts
          .filter((item) => item.count > 0)
          .map((item) => (
            <button
              key={item.status}
              type="button"
              onClick={() => setFiltro(item.status)}
              className={cn(
                'rounded-md border px-3 py-1.5 text-sm transition-colors',
                filtro === item.status
                  ? 'border-primary bg-primary/10 font-medium text-primary'
                  : 'hover:border-primary/40',
              )}
            >
              {item.publicLabel} <span className="tabular-nums">({item.count})</span>
            </button>
          ))}
      </div>

      {/* ================= Listado ================= */}

      {ordenes.length === 0 ? (
        <EmptyState
          icon={Clock}
          title="No hay órdenes en este estado"
          description="Cuando entre trabajo nuevo aparecerá aquí automáticamente."
        />
      ) : (
        <div
          className={cn(
            'grid gap-3',
            embedded
              ? 'sm:grid-cols-2 xl:grid-cols-3'
              : 'sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4',
          )}
        >
          {ordenes.map((orden) => (
            <TarjetaOrden key={orden.orderNumber} orden={orden} grande={!embedded} />
          ))}
        </div>
      )}

      {/* ================= Pie informativo ================= */}

      {!embedded && (
        <div className="border-t pt-5">
          <p className="text-center text-sm leading-relaxed text-muted-foreground">
            Si tu orden aparece en espera, es porque estamos cotizando o aguardando un
            componente. Consulta el avance con tu número de orden en el mostrador.
          </p>
          <p className="pt-1 text-center text-xs text-muted-foreground">
            Por privacidad, en esta pantalla no se muestran nombres ni datos de contacto.
          </p>
        </div>
      )}
    </div>
  );

  // Sin sesión se renderiza a pantalla completa, sin el marco de la app.
  return embedded ? contenido : <div className="min-h-screen bg-background">{contenido}</div>;
}

// ---------------------------------------------------------------------

function TarjetaOrden({ orden, grande }: { orden: BoardOrder; grande: boolean }) {
  const esUrgente = orden.priority === 'URGENT' || orden.priority === 'HIGH';

  return (
    <Card
      className={cn(
        'border-l-4 transition-colors',
        COLORES[orden.status] ?? 'border-l-border',
      )}
    >
      <div className={cn('space-y-2', grande ? 'p-5' : 'p-4')}>
        <div className="flex items-start justify-between gap-2">
          <span
            className={cn(
              'font-mono font-bold tracking-tight',
              grande ? 'text-xl' : 'text-base',
            )}
          >
            {orden.orderNumber}
          </span>

          {esUrgente && (
            <Badge variant={orden.priority === 'URGENT' ? 'destructive' : 'warning'}>
              {orden.priority === 'URGENT' ? 'Urgente' : 'Prioritaria'}
            </Badge>
          )}
        </div>

        <p
          className={cn(
            'leading-relaxed text-muted-foreground',
            grande ? 'text-base' : 'text-sm',
          )}
        >
          {orden.description}
        </p>

        <div className="flex items-center justify-between gap-2 pt-1">
          <Badge
            variant={
              orden.status === 'COMPLETED'
                ? 'success'
                : orden.status === 'IN_REPAIR'
                  ? 'default'
                  : orden.status.startsWith('WAITING') || orden.status === 'QUOTING_PARTS'
                    ? 'warning'
                    : 'secondary'
            }
          >
            {orden.statusLabel}
          </Badge>

          <span className="whitespace-nowrap text-xs text-muted-foreground">
            {orden.daysInShop === 0
              ? 'Hoy'
              : `${orden.daysInShop} ${orden.daysInShop === 1 ? 'día' : 'días'}`}
          </span>
        </div>
      </div>
    </Card>
  );
}
