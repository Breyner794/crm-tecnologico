import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  ClipboardList,
  Clock,
  HandMetal,
  Inbox,
  Plus,
  Search,
  UserCheck,
} from 'lucide-react';
import { toast } from 'sonner';

import { ordersApi } from '@/api';
import { queryKeys } from '@/lib/query-client';
import { useAuthStore } from '@/stores/auth-store';
import { useDebouncedValue } from '@/hooks/use-debounced-value';
import { cn, daysSince, formatDate, formatMoney } from '@/lib/utils';
import { PageHeader } from '@/components/shared/page-header';
import { EmptyState } from '@/components/shared/empty-state';
import { SectionLoader } from '@/components/shared/full-page-loader';
import { Pagination } from '@/components/shared/pagination';
import { StatCard } from '@/components/shared/stat-card';
import {
  ETIQUETAS_TIPO_EQUIPO,
  OrderStatusBadge,
  PriorityBadge,
} from '@/components/shared/status-badge';
import { OrderRowActions } from '@/components/orders/order-row-actions';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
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
import { Tabs, TabsList, TabsTrigger, Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/primitives';
import type { OrderStatus } from '@/types';

/** Vistas rápidas: cada una responde a una pregunta del día a día. */
type Vista = 'todas' | 'mias' | 'sin-asignar' | 'abiertas' | 'vencidas';

const VISTAS: Array<{ value: Vista; label: string; hint: string }> = [
  { value: 'abiertas', label: 'En curso', hint: 'Todo lo que está sin entregar' },
  { value: 'mias', label: 'Mis órdenes', hint: 'Las que tengo asignadas' },
  {
    value: 'sin-asignar',
    label: 'Sin responsable',
    hint: 'Trabajo nuevo que nadie ha tomado',
  },
  { value: 'vencidas', label: 'Atrasadas', hint: 'Pasaron la fecha prometida' },
  { value: 'todas', label: 'Todas', hint: 'Incluye entregadas y canceladas' },
];

export function OrdersPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const user = useAuthStore((estado) => estado.user);
  const esAdmin = user?.role === 'ADMIN';

  const [searchParams, setSearchParams] = useSearchParams();

  const [vista, setVista] = useState<Vista>('abiertas');
  const [busqueda, setBusqueda] = useState(searchParams.get('q') ?? '');
  const [estado, setEstado] = useState<string>('');
  const [pagina, setPagina] = useState(1);
  const [limite, setLimite] = useState(25);

  const busquedaRetrasada = useDebouncedValue(busqueda, 350);

  const { data: panel } = useQuery({
    queryKey: queryKeys.orders.dashboard,
    queryFn: ordersApi.dashboard,
    staleTime: 20_000,
  });

  const { data: catalogos } = useQuery({
    queryKey: queryKeys.orders.catalogs,
    queryFn: ordersApi.catalogs,
    staleTime: 10 * 60_000,
  });

  const filtros = {
    page: pagina,
    limit: limite,
    search: busquedaRetrasada || undefined,
    status: estado ? [estado] : undefined,
    mine: vista === 'mias' || undefined,
    unassigned: vista === 'sin-asignar' || undefined,
    onlyOpen: vista === 'abiertas' || undefined,
    overdue: vista === 'vencidas' || undefined,
    sortBy: 'receivedAt',
    sortOrder: 'desc' as const,
  };

  const { data, isLoading, isFetching } = useQuery({
    queryKey: queryKeys.orders.list(filtros),
    queryFn: () => ordersApi.list(filtros),
  });

  /** Tomar una orden: es como el técnico se reparte el trabajo nuevo. */
  const tomar = useMutation({
    mutationFn: (id: string) => ordersApi.claim(id),
    onSuccess: (orden) => {
      toast.success(`Tomaste la orden ${orden.orderNumber}`, {
        description: 'Quedaste como responsable del trabajo.',
      });
      void queryClient.invalidateQueries({ queryKey: queryKeys.orders.all });
    },
  });

  const cambiarVista = (nueva: Vista) => {
    setVista(nueva);
    setPagina(1);
  };

  const cambiarBusqueda = (valor: string) => {
    setBusqueda(valor);
    setPagina(1);

    // El término queda en la URL: así se puede compartir el enlace de
    // una búsqueda concreta con un compañero.
    const parametros = new URLSearchParams(searchParams);
    if (valor) parametros.set('q', valor);
    else parametros.delete('q');
    setSearchParams(parametros, { replace: true });
  };

  const ordenes = data?.data ?? [];

  return (
    <div className="space-y-5">
      <PageHeader
        title="Órdenes de servicio"
        description={
          esAdmin
            ? 'Todo el trabajo del taller: qué entró, en qué estado está y quién lo tiene.'
            : 'Todas las órdenes del taller. Puedes tomar las que no tengan responsable.'
        }
        actions={
          esAdmin && (
            <Button asChild size="sm">
              <Link to="/ordenes-nueva">
                <Plus />
                Recibir equipo
              </Link>
            </Button>
          )
        }
      />

      {/* ---------------- Contadores ---------------- */}

      {panel && (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <StatCard
            label="En curso"
            value={panel.totalOpen}
            hint="Órdenes sin entregar"
            icon={ClipboardList}
            onClick={() => cambiarVista('abiertas')}
          />
          <StatCard
            label="Sin responsable"
            value={panel.unassigned}
            hint={
              panel.unassigned > 0
                ? 'Alguien debe tomarlas para poder cerrarlas'
                : 'Todo el trabajo tiene dueño'
            }
            icon={Inbox}
            highlight={panel.unassigned > 0 ? 'warning' : 'none'}
            onClick={() => cambiarVista('sin-asignar')}
          />
          <StatCard
            label="Asignadas a mí"
            value={panel.assignedToMe}
            hint="Mi trabajo pendiente"
            icon={UserCheck}
            onClick={() => cambiarVista('mias')}
          />
          <StatCard
            label="Atrasadas"
            value={panel.overdue}
            hint="Pasaron la fecha prometida"
            icon={AlertTriangle}
            highlight={panel.overdue > 0 ? 'danger' : 'none'}
            onClick={() => cambiarVista('vencidas')}
          />
        </div>
      )}

      {/* ---------------- Filtros ---------------- */}

      <Card>
        <div className="flex flex-col gap-3 border-b p-3 lg:flex-row lg:items-center">
          <Tabs value={vista} onValueChange={(valor) => cambiarVista(valor as Vista)}>
            {/*
              La ayuda va en `title` y no en un tooltip de Radix: envolver
              los disparadores de las pestañas rompe la navegación con las
              flechas del teclado, que aquí se usa constantemente.
            */}
            <TabsList>
              {VISTAS.map((item) => (
                <TabsTrigger key={item.value} value={item.value} title={item.hint}>
                  {item.label}
                </TabsTrigger>
              ))}
            </TabsList>
          </Tabs>

          <div className="flex flex-1 flex-wrap items-center gap-2 lg:flex-nowrap lg:justify-end">
            <div className="relative min-w-[11rem] flex-1 lg:max-w-xs">
              <Search className="absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={busqueda}
                onChange={(evento) => cambiarBusqueda(evento.target.value)}
                placeholder="N.º de orden, cliente, serie, falla…"
                className="h-8 pl-8 text-sm"
              />
            </div>

            <Select
              value={estado || 'TODOS'}
              onValueChange={(valor) => {
                setEstado(valor === 'TODOS' ? '' : valor);
                setPagina(1);
              }}
            >
              <SelectTrigger className="h-8 w-full text-sm sm:w-[180px]">
                <SelectValue placeholder="Estado" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="TODOS">Cualquier estado</SelectItem>
                {catalogos?.statuses.map((opcion) => (
                  <SelectItem key={opcion.value} value={opcion.value}>
                    {opcion.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>

        {/* ---------------- Listado ---------------- */}

        {isLoading ? (
          <SectionLoader message="Cargando órdenes…" />
        ) : ordenes.length === 0 ? (
          <EmptyState
            icon={ClipboardList}
            title={
              busquedaRetrasada
                ? `Sin resultados para «${busquedaRetrasada}»`
                : 'No hay órdenes en esta vista'
            }
            description={
              busquedaRetrasada
                ? 'Prueba con el número de orden, el nombre del cliente o la serie del equipo.'
                : vista === 'sin-asignar'
                  ? 'Todas las órdenes tienen un técnico responsable.'
                  : vista === 'vencidas'
                    ? 'Ninguna orden pasó su fecha prometida. Buen ritmo.'
                    : 'Cuando se reciba un equipo aparecerá aquí.'
            }
            action={
              esAdmin && !busquedaRetrasada ? (
                <Button asChild size="sm" variant="outline">
                  <Link to="/ordenes-nueva">
                    <Plus />
                    Recibir un equipo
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
                  <TableHead>Orden</TableHead>
                  {esAdmin && <TableHead>Cliente</TableHead>}
                  <TableHead>Equipo</TableHead>
                  <TableHead>Falla</TableHead>
                  <TableHead>Estado</TableHead>
                  <TableHead>Responsable</TableHead>
                  <TableHead>Recibido</TableHead>
                  {esAdmin && <TableHead className="text-right">Total</TableHead>}
                  <TableHead className="w-20 text-right">Acciones</TableHead>
                </TableRow>
              </TableHeader>

              <TableBody>
                {ordenes.map((orden) => {
                  const dias = daysSince(orden.receivedAt);

                  return (
                    <TableRow
                      key={orden.id}
                      clickable
                      onClick={() => navigate(`/ordenes/${orden.id}`)}
                    >
                      <TableCell>
                        <div className="flex flex-col gap-1">
                          <span className="order-number">{orden.orderNumber}</span>
                          <PriorityBadge priority={orden.priority} />
                        </div>
                      </TableCell>

                      {esAdmin && (
                        <TableCell>
                          <p className="max-w-[180px] truncate text-sm font-medium">
                            {orden.customer?.fullName ?? '—'}
                          </p>
                          <p className="text-xs text-muted-foreground">
                            {orden.customer?.code}
                          </p>
                        </TableCell>
                      )}

                      <TableCell>
                        {orden.equipment ? (
                          <>
                            <p className="max-w-[160px] truncate text-sm">
                              {[orden.equipment.brand, orden.equipment.model]
                                .filter(Boolean)
                                .join(' ') ||
                                ETIQUETAS_TIPO_EQUIPO[orden.equipment.type]}
                            </p>
                            {orden.equipment.serialNumber && (
                              <p className="font-mono text-2xs text-muted-foreground">
                                {orden.equipment.serialNumber}
                              </p>
                            )}
                          </>
                        ) : (
                          <span className="text-xs text-muted-foreground">
                            Sin equipo enlazado
                          </span>
                        )}
                      </TableCell>

                      <TableCell>
                        <p className="max-w-[240px] truncate text-sm text-muted-foreground">
                          {orden.reportedProblem}
                        </p>
                      </TableCell>

                      <TableCell>
                        <OrderStatusBadge status={orden.status} label={orden.statusLabel} />
                      </TableCell>

                      <TableCell>
                        {orden.assignedTo ? (
                          <span className="text-sm">{orden.assignedTo.fullName}</span>
                        ) : (
                          <Badge variant="warning">Sin asignar</Badge>
                        )}
                      </TableCell>

                      <TableCell>
                        <p className="text-sm">{formatDate(orden.receivedAt)}</p>
                        <p
                          className={cn(
                            'text-xs',
                            orden.isOverdue
                              ? 'font-medium text-destructive'
                              : 'text-muted-foreground',
                          )}
                        >
                          {orden.isOverdue ? (
                            <span className="inline-flex items-center gap-1">
                              <Clock className="size-3" />
                              Atrasada
                            </span>
                          ) : (
                            `${dias} ${dias === 1 ? 'día' : 'días'} en taller`
                          )}
                        </p>
                      </TableCell>

                      {esAdmin && (
                        <TableCell className="money text-sm">
                          {formatMoney(orden.totalCost, orden.currency)}
                        </TableCell>
                      )}

                      <TableCell>
                        <div className="flex items-center justify-end gap-1">
                        {/* Tomar la orden: visible solo si no tiene dueño. */}
                        {!orden.assignedTo && (
                          <Tooltip>
                            <TooltipTrigger asChild>
                              <Button
                                variant="outline"
                                size="icon-sm"
                                loading={tomar.isPending && tomar.variables === orden.id}
                                onClick={(evento) => {
                                  evento.stopPropagation();
                                  tomar.mutate(orden.id);
                                }}
                                aria-label="Tomar esta orden"
                              >
                                <HandMetal />
                              </Button>
                            </TooltipTrigger>
                            <TooltipContent>
                              Tomar la orden y quedar como responsable
                            </TooltipContent>
                          </Tooltip>
                        )}

                          <OrderRowActions
                            order={orden}
                            isAdmin={esAdmin}
                            onDone={() =>
                              void queryClient.invalidateQueries({
                                queryKey: queryKeys.orders.all,
                              })
                            }
                          />
                        </div>
                      </TableCell>
                    </TableRow>
                  );
                })}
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

      {/* Resumen por estado: ayuda a ver dónde se acumula el trabajo. */}
      {panel && panel.byStatus.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {panel.byStatus
            .filter((item) => item.count > 0)
            .map((item) => (
              <button
                key={item.status}
                type="button"
                onClick={() => {
                  setEstado(item.status);
                  setVista('todas');
                  setPagina(1);
                }}
                className="inline-flex items-center gap-2 rounded-md border bg-card px-2.5 py-1.5 text-xs transition-colors hover:border-primary/40"
              >
                <OrderStatusBadge status={item.status as OrderStatus} label={item.label} />
                <span className="font-medium tabular-nums">{item.count}</span>
              </button>
            ))}
        </div>
      )}
    </div>
  );
}
