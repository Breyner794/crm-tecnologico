import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Ban,
  CheckCircle2,
  Coins,
  FileText,
  Plus,
  Search,
  ShoppingCart,
  TrendingUp,
} from 'lucide-react';
import { toast } from 'sonner';

import { documentsApi, salesApi, usersApi } from '@/api';
import { queryKeys } from '@/lib/query-client';
import { useDebouncedValue } from '@/hooks/use-debounced-value';
import { cn, formatDate, formatMoney } from '@/lib/utils';
import { PageHeader } from '@/components/shared/page-header';
import { EmptyState } from '@/components/shared/empty-state';
import { SectionLoader } from '@/components/shared/full-page-loader';
import { Pagination } from '@/components/shared/pagination';
import { StatCard } from '@/components/shared/stat-card';
import { ConfirmDialog } from '@/components/shared/confirm-dialog';
import {
  ETIQUETAS_NIVEL_PRECIO,
  SaleStatusBadge,
} from '@/components/shared/status-badge';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import {
  Tabs,
  TabsList,
  TabsTrigger,
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/primitives';
import type { SaleStatus } from '@/types';

type Vista = 'todas' | 'borradores' | 'pendientes-pago' | 'distribuidor' | 'canceladas';

export function SalesPage() {
  const queryClient = useQueryClient();

  const [vista, setVista] = useState<Vista>('todas');
  const [busqueda, setBusqueda] = useState('');
  const [vendedor, setVendedor] = useState('');
  const [pagina, setPagina] = useState(1);
  const [limite, setLimite] = useState(25);

  const busquedaRetrasada = useDebouncedValue(busqueda, 350);

  const { data: personal } = useQuery({
    queryKey: queryKeys.users.assignable,
    queryFn: usersApi.assignable,
    staleTime: 5 * 60_000,
  });

  const estadoPorVista: Partial<Record<Vista, SaleStatus>> = {
    borradores: 'DRAFT',
    'pendientes-pago': 'PARTIALLY_PAID',
    canceladas: 'CANCELLED',
  };

  const filtros = {
    page: pagina,
    limit: limite,
    search: busquedaRetrasada || undefined,
    status: estadoPorVista[vista],
    priceTier: vista === 'distribuidor' ? 'DISTRIBUTOR' : undefined,
    sellerId: vendedor || undefined,
    sortBy: 'soldAt',
    sortOrder: 'desc' as const,
  };

  const { data, isLoading, isFetching } = useQuery({
    queryKey: queryKeys.sales.list(filtros),
    queryFn: () => salesApi.list(filtros),
  });

  const invalidar = () => {
    void queryClient.invalidateQueries({ queryKey: queryKeys.sales.all });
    void queryClient.invalidateQueries({ queryKey: queryKeys.inventory.all });
  };

  const confirmar = useMutation({
    mutationFn: (id: string) => salesApi.confirm(id),
    onSuccess: (venta) => {
      toast.success(`Venta ${venta.saleNumber} confirmada`, {
        description: 'Se descontó el inventario y se emitieron las garantías.',
      });
      invalidar();
    },
  });

  const cancelar = useMutation({
    mutationFn: ({ id, motivo }: { id: string; motivo: string }) =>
      salesApi.cancel(id, motivo, true),
    onSuccess: (venta) => {
      toast.success(`Venta ${venta.saleNumber} cancelada`, {
        description: 'La mercancía volvió al inventario y las garantías quedaron anuladas.',
      });
      invalidar();
    },
  });

  const ventas = data?.data ?? [];

  // Totales de la página en curso: son una referencia rápida, no el
  // reporte del período (eso está en Reportes).
  const totalPagina = ventas
    .filter((venta) => venta.status !== 'CANCELLED')
    .reduce((acc, venta) => acc + venta.total, 0);

  const utilidadPagina = ventas
    .filter((venta) => venta.status !== 'CANCELLED')
    .reduce((acc, venta) => acc + venta.profit, 0);

  return (
    <div className="space-y-5">
      <PageHeader
        title="Ventas"
        description="Mercancía vendida a distribuidor y a cliente final. El vendedor que se elige aquí es el que cuenta para su métrica."
        actions={
          <Button size="sm" asChild>
            <Link to="/ventas/nueva">
              <Plus />
              Nueva venta
            </Link>
          </Button>
        }
      />

      <div className="grid gap-3 sm:grid-cols-3">
        <StatCard
          label="Ventas listadas"
          value={data?.meta.total ?? '—'}
          hint="Según los filtros aplicados"
          icon={ShoppingCart}
        />
        <StatCard
          label="Total en esta página"
          value={formatMoney(totalPagina)}
          hint="Sin contar las canceladas"
          icon={Coins}
        />
        <StatCard
          label="Utilidad en esta página"
          value={formatMoney(utilidadPagina)}
          hint="Ingreso menos costo de la mercancía"
          icon={TrendingUp}
          highlight="success"
        />
      </div>

      <Card>
        <div className="flex flex-col gap-3 border-b p-3 lg:flex-row lg:items-center">
          <Tabs
            value={vista}
            onValueChange={(valor) => {
              setVista(valor as Vista);
              setPagina(1);
            }}
          >
            <TabsList>
              <TabsTrigger value="todas">Todas</TabsTrigger>
              <TabsTrigger value="borradores">Borradores</TabsTrigger>
              <TabsTrigger value="pendientes-pago">Con saldo</TabsTrigger>
              <TabsTrigger value="distribuidor">A distribuidor</TabsTrigger>
              <TabsTrigger value="canceladas">Canceladas</TabsTrigger>
            </TabsList>
          </Tabs>

          <div className="flex flex-1 flex-wrap items-center gap-2 lg:flex-nowrap lg:justify-end">
            <div className="relative min-w-[11rem] flex-1 lg:max-w-xs">
              <Search className="absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={busqueda}
                onChange={(evento) => {
                  setBusqueda(evento.target.value);
                  setPagina(1);
                }}
                placeholder="N.º de venta, cliente, SKU, serie…"
                className="h-8 pl-8 text-sm"
              />
            </div>

            <Select
              value={vendedor || 'TODOS'}
              onValueChange={(valor) => {
                setVendedor(valor === 'TODOS' ? '' : valor);
                setPagina(1);
              }}
            >
              <SelectTrigger className="h-8 w-full text-sm sm:w-[180px]">
                <SelectValue placeholder="Vendedor" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="TODOS">Cualquier vendedor</SelectItem>
                {personal?.map((persona) => (
                  <SelectItem key={persona.id} value={persona.id}>
                    {persona.fullName}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>

        {isLoading ? (
          <SectionLoader message="Cargando ventas…" />
        ) : ventas.length === 0 ? (
          <EmptyState
            icon={ShoppingCart}
            title={
              busquedaRetrasada
                ? `Sin resultados para «${busquedaRetrasada}»`
                : 'No hay ventas en esta vista'
            }
            description={
              vista === 'borradores'
                ? 'No hay ventas en borrador pendientes de confirmar.'
                : vista === 'pendientes-pago'
                  ? 'Ninguna venta tiene saldo pendiente.'
                  : 'Registra la mercancía que se vende para llevar el inventario y las garantías al día.'
            }
            action={
              !busquedaRetrasada ? (
                <Button size="sm" variant="outline" asChild>
                  <Link to="/ventas/nueva">
                    <Plus />
                    Registrar una venta
                  </Link>
                </Button>
              ) : undefined
            }
          />
        ) : (
          <>
            <Table containerClassName={cn(isFetching && 'opacity-60 transition-opacity')}>
              <TableHeader>
                <TableRow>
                  <TableHead>Venta</TableHead>
                  <TableHead>Cliente</TableHead>
                  <TableHead>Artículos</TableHead>
                  <TableHead>Nivel</TableHead>
                  <TableHead>Vendedor</TableHead>
                  <TableHead>Estado</TableHead>
                  <TableHead className="text-right">Total</TableHead>
                  <TableHead className="text-right">Utilidad</TableHead>
                  <TableHead className="w-24" />
                </TableRow>
              </TableHeader>

              <TableBody>
                {ventas.map((venta) => (
                  <TableRow key={venta.id}>
                    <TableCell>
                      <span className="order-number">{venta.saleNumber}</span>
                      <p className="pt-0.5 text-2xs text-muted-foreground">
                        {formatDate(venta.soldAt)}
                      </p>
                    </TableCell>

                    <TableCell>
                      {venta.customer ? (
                        <Link
                          to={`/clientes/${venta.customer.id}`}
                          className="max-w-[160px] truncate text-sm font-medium underline-offset-4 hover:underline"
                        >
                          {venta.customer.companyName ?? venta.customer.fullName}
                        </Link>
                      ) : (
                        <>
                          <p className="text-sm">{venta.walkInName ?? 'Mostrador'}</p>
                          <p className="text-2xs text-muted-foreground">Sin registrar</p>
                        </>
                      )}
                    </TableCell>

                    <TableCell>
                      <span className="text-sm tabular-nums">
                        {venta._count?.items ?? venta.items?.length ?? 0}
                      </span>
                      <span className="pl-1 text-xs text-muted-foreground">línea(s)</span>
                    </TableCell>

                    <TableCell>
                      <Badge
                        variant={
                          venta.priceTier === 'DISTRIBUTOR' ||
                          venta.priceTier === 'DISTRIBUTOR_MIN'
                            ? 'info'
                            : 'secondary'
                        }
                      >
                        {ETIQUETAS_NIVEL_PRECIO[venta.priceTier]}
                      </Badge>
                    </TableCell>

                    <TableCell className="text-sm">
                      {venta.seller?.fullName ?? (
                        <span className="text-muted-foreground">Sin acreditar</span>
                      )}
                    </TableCell>

                    <TableCell>
                      <SaleStatusBadge status={venta.status} label={venta.statusLabel} />
                      {venta.balance > 0 && venta.status !== 'CANCELLED' && (
                        <p className="pt-0.5 text-2xs text-amber-600 dark:text-amber-400">
                          saldo {formatMoney(venta.balance, venta.currency)}
                        </p>
                      )}
                    </TableCell>

                    <TableCell className="money text-sm font-medium">
                      {formatMoney(venta.total, venta.currency)}
                    </TableCell>

                    <TableCell className="money text-sm">
                      <span
                        className={cn(
                          venta.profit > 0 && 'text-emerald-700 dark:text-emerald-400',
                          venta.profit < 0 && 'text-destructive',
                        )}
                      >
                        {formatMoney(venta.profit, venta.currency)}
                      </span>
                    </TableCell>

                    <TableCell>
                      <div className="flex items-center justify-end gap-1">
                        {venta.status === 'DRAFT' && (
                          <Tooltip>
                            <TooltipTrigger asChild>
                              <Button
                                variant="ghost"
                                size="icon-sm"
                                loading={
                                  confirmar.isPending && confirmar.variables === venta.id
                                }
                                onClick={() => confirmar.mutate(venta.id)}
                                aria-label="Confirmar venta"
                              >
                                <CheckCircle2 />
                              </Button>
                            </TooltipTrigger>
                            <TooltipContent>
                              Confirmar: descuenta inventario y emite garantías
                            </TooltipContent>
                          </Tooltip>
                        )}

                        <Tooltip>
                          <TooltipTrigger asChild>
                            <Button
                              variant="ghost"
                              size="icon-sm"
                              onClick={() => void documentsApi.openSale(venta.id)}
                              aria-label="Ver comprobante"
                            >
                              <FileText />
                            </Button>
                          </TooltipTrigger>
                          <TooltipContent>Comprobante para el cliente</TooltipContent>
                        </Tooltip>

                        {venta.status !== 'CANCELLED' && (
                          <CancelarVenta
                            saleNumber={venta.saleNumber}
                            lineas={venta._count?.items ?? 0}
                            onConfirm={(motivo) =>
                              cancelar.mutateAsync({ id: venta.id, motivo }).then(() => undefined)
                            }
                          />
                        )}
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>

            {data && (
              <Pagination
                page={data.meta.page}
                limit={data.meta.limit}
                total={data.meta.total}
                totalPages={data.meta.totalPages}
                onPageChange={setPagina}
                onLimitChange={(valor) => {
                  setLimite(valor);
                  setPagina(1);
                }}
              />
            )}
          </>
        )}
      </Card>
    </div>
  );
}

// ---------------------------------------------------------------------

/**
 * Cancelación de una venta. Pide el motivo porque la operación devuelve
 * mercancía al inventario y anula garantías ya emitidas: no es un
 * borrado silencioso.
 */
function CancelarVenta({
  saleNumber,
  lineas,
  onConfirm,
}: {
  saleNumber: string;
  lineas: number;
  onConfirm: (motivo: string) => Promise<void>;
}) {
  const [motivo, setMotivo] = useState('');

  return (
    <ConfirmDialog
      trigger={
        <Button
          variant="ghost"
          size="icon-sm"
          className="text-muted-foreground hover:text-destructive"
          aria-label="Cancelar venta"
        >
          <Ban />
        </Button>
      }
      title={`¿Cancelar la venta ${saleNumber}?`}
      description={
        `La mercancía de ${lineas} línea(s) volverá al inventario y las garantías ` +
        `emitidas quedarán anuladas. Escribe el motivo: queda en el registro de auditoría.`
      }
      confirmLabel="Cancelar la venta"
      destructive
      onConfirm={async () => {
        const texto = motivo.trim() || 'Cancelada por el administrador';
        await onConfirm(texto);
        setMotivo('');
      }}
    />
  );
}
