import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ClipboardList, Loader2, Package, Search, Users } from 'lucide-react';

import { searchApi } from '@/api';
import { useDebouncedValue } from '@/hooks/use-debounced-value';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';

interface GlobalSearchProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

interface ResultadoCliente {
  id: string;
  code: string;
  fullName: string;
  phone?: string;
  type?: string;
}

interface ResultadoOrden {
  id: string;
  orderNumber: string;
  status?: string;
  reportedProblem?: string;
  customerName?: string;
  customer?: { fullName?: string };
}

interface ResultadoArticulo {
  id: string;
  sku: string;
  name: string;
  condition?: string;
  stockQty?: number;
}

/**
 * Búsqueda global sobre clientes, órdenes e inventario.
 *
 * Si Meilisearch está disponible, tolera errores de escritura; si no, el
 * backend responde igual con PostgreSQL y aquí no hay que hacer nada
 * distinto. El motor que respondió se indica al pie, para que se note
 * cuando la búsqueda avanzada está caída.
 */
export function GlobalSearch({ open, onOpenChange }: GlobalSearchProps) {
  const [termino, setTermino] = useState('');
  const terminoRetrasado = useDebouncedValue(termino, 300);
  const navigate = useNavigate();

  // Atajo de teclado: en un mostrador se busca constantemente.
  useEffect(() => {
    const manejar = (evento: KeyboardEvent) => {
      if ((evento.ctrlKey || evento.metaKey) && evento.key.toLowerCase() === 'k') {
        evento.preventDefault();
        onOpenChange(true);
      }
    };

    window.addEventListener('keydown', manejar);
    return () => window.removeEventListener('keydown', manejar);
  }, [onOpenChange]);

  // Al cerrar se limpia: la siguiente búsqueda empieza de cero.
  useEffect(() => {
    if (!open) setTermino('');
  }, [open]);

  const { data, isFetching } = useQuery({
    queryKey: ['global-search', terminoRetrasado],
    queryFn: () => searchApi.global(terminoRetrasado, 6),
    enabled: open && terminoRetrasado.trim().length >= 2,
    staleTime: 15_000,
  });

  const ir = (ruta: string) => {
    onOpenChange(false);
    navigate(ruta);
  };

  const clientes = (data?.customers ?? []) as ResultadoCliente[];
  const ordenes = (data?.orders ?? []) as ResultadoOrden[];
  const articulos = (data?.inventory ?? []) as ResultadoArticulo[];
  const sinResultados =
    data && clientes.length === 0 && ordenes.length === 0 && articulos.length === 0;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="top-[12%] max-w-xl translate-y-0 gap-0 p-0" hideClose>
        <DialogTitle className="sr-only">Búsqueda global</DialogTitle>

        <div className="flex items-center gap-2.5 border-b px-4 py-3">
          <Search className="size-4 shrink-0 text-muted-foreground" />
          <Input
            autoFocus
            value={termino}
            onChange={(evento) => setTermino(evento.target.value)}
            placeholder="Cliente, número de orden, serie, SKU…"
            className="h-auto border-0 p-0 shadow-none focus-visible:ring-0"
          />
          {isFetching && <Loader2 className="size-4 animate-spin text-muted-foreground" />}
        </div>

        <div className="max-h-[55vh] overflow-y-auto p-2">
          {terminoRetrasado.trim().length < 2 && (
            <p className="px-2 py-8 text-center text-sm text-muted-foreground">
              Escribe al menos dos caracteres para buscar.
            </p>
          )}

          {sinResultados && (
            <p className="px-2 py-8 text-center text-sm text-muted-foreground">
              No encontramos nada con «{terminoRetrasado}».
            </p>
          )}

          {clientes.length > 0 && (
            <Grupo icon={Users} label="Clientes">
              {clientes.map((cliente) => (
                <Fila
                  key={cliente.id}
                  onClick={() => ir(`/clientes/${cliente.id}`)}
                  primary={cliente.fullName}
                  secondary={[cliente.code, cliente.phone].filter(Boolean).join(' · ')}
                />
              ))}
            </Grupo>
          )}

          {ordenes.length > 0 && (
            <Grupo icon={ClipboardList} label="Órdenes">
              {ordenes.map((orden) => (
                <Fila
                  key={orden.id}
                  onClick={() => ir(`/ordenes/${orden.id}`)}
                  primary={orden.orderNumber}
                  secondary={
                    orden.customerName ??
                    orden.customer?.fullName ??
                    orden.reportedProblem?.slice(0, 70)
                  }
                  mono
                />
              ))}
            </Grupo>
          )}

          {articulos.length > 0 && (
            <Grupo icon={Package} label="Inventario">
              {articulos.map((articulo) => (
                <Fila
                  key={articulo.id}
                  onClick={() => ir(`/inventario?q=${encodeURIComponent(articulo.sku)}`)}
                  primary={articulo.name}
                  secondary={articulo.sku}
                  badge={
                    articulo.stockQty !== undefined
                      ? `${articulo.stockQty} en existencia`
                      : undefined
                  }
                />
              ))}
            </Grupo>
          )}
        </div>

        {data?.engine === 'postgres' && (
          <p className="border-t px-4 py-2 text-2xs text-muted-foreground">
            Búsqueda básica: el servicio de búsqueda avanzada no está disponible.
          </p>
        )}
      </DialogContent>
    </Dialog>
  );
}

function Grupo({
  icon: Icon,
  label,
  children,
}: {
  icon: typeof Users;
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div className="mb-2">
      <p className="flex items-center gap-1.5 px-2 py-1.5 text-2xs font-semibold uppercase tracking-wider text-muted-foreground">
        <Icon className="size-3" />
        {label}
      </p>
      <div className="space-y-0.5">{children}</div>
    </div>
  );
}

function Fila({
  onClick,
  primary,
  secondary,
  badge,
  mono,
}: {
  onClick: () => void;
  primary: string;
  secondary?: string;
  badge?: string;
  mono?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex w-full items-center gap-3 rounded-md px-2 py-2 text-left transition-colors hover:bg-accent"
    >
      <div className="min-w-0 flex-1">
        <p className={`truncate text-sm font-medium ${mono ? 'font-mono' : ''}`}>{primary}</p>
        {secondary && (
          <p className="truncate text-xs text-muted-foreground">{secondary}</p>
        )}
      </div>

      {badge && (
        <Badge variant="muted" className="shrink-0">
          {badge}
        </Badge>
      )}
    </button>
  );
}
