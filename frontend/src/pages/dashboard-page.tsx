import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  AlertTriangle,
  ArrowRight,
  Boxes,
  ClipboardList,
  Coins,
  Inbox,
  PackageCheck,
  ShieldAlert,
  TrendingUp,
  Wrench,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip as ChartTooltip,
  XAxis,
  YAxis,
} from 'recharts';

import { errorLogsApi, inventoryApi, ordersApi, reportsApi, warrantiesApi } from '@/api';
import { queryKeys } from '@/lib/query-client';
import { formatDate, formatMoney, formatNumber, MONEDA } from '@/lib/utils';
import { PageHeader } from '@/components/shared/page-header';
import { StatCard } from '@/components/shared/stat-card';
import { EmptyState } from '@/components/shared/empty-state';
import { OrderStatusBadge } from '@/components/shared/status-badge';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/primitives';

/**
 * Panel del administrador.
 *
 * Responde de un vistazo las preguntas de la mañana: cuánto trabajo hay,
 * qué está atrasado, cuánto se ganó esta semana y si falta reponer algo.
 */
export function DashboardPage() {
  const mes = (() => {
    const hoy = new Date();
    const desde = new Date(hoy.getFullYear(), hoy.getMonth(), 1);
    return {
      from: desde.toISOString().slice(0, 10),
      to: hoy.toISOString().slice(0, 10),
    };
  })();

  const { data: panelOrdenes } = useQuery({
    queryKey: queryKeys.orders.dashboard,
    queryFn: ordersApi.dashboard,
  });

  const { data: semana, isLoading: cargandoSemana } = useQuery({
    queryKey: queryKeys.reports.weekly(0),
    queryFn: () => reportsApi.weekly(0),
  });

  const { data: serie } = useQuery({
    queryKey: queryKeys.reports.revenue(mes.from, mes.to),
    queryFn: () => reportsApi.revenueSeries(mes.from, mes.to),
  });

  const { data: inventario } = useQuery({
    queryKey: queryKeys.inventory.summary,
    queryFn: inventoryApi.summary,
  });

  const { data: garantias } = useQuery({
    queryKey: queryKeys.warranties.summary,
    queryFn: warrantiesApi.summary,
  });

  const { data: errores } = useQuery({
    queryKey: queryKeys.errors.summary(7),
    queryFn: () => errorLogsApi.summary(7),
  });

  const moneda = MONEDA;

  return (
    <div className="space-y-5">
      <PageHeader
        title="Panel del taller"
        description="Estado del trabajo, ingresos de la semana y lo que necesita atención."
        actions={
          <Button asChild size="sm">
            <Link to="/ordenes-nueva">
              <Wrench />
              Recibir equipo
            </Link>
          </Button>
        }
      />

      {/* ================= Trabajo ================= */}

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label="Órdenes en curso"
          value={panelOrdenes?.totalOpen ?? '—'}
          hint="Sin entregar"
          icon={ClipboardList}
        />
        <StatCard
          label="Sin responsable"
          value={panelOrdenes?.unassigned ?? '—'}
          hint={
            panelOrdenes?.unassigned
              ? 'Nadie las ha tomado todavía'
              : 'Todo el trabajo tiene dueño'
          }
          icon={Inbox}
          highlight={panelOrdenes?.unassigned ? 'warning' : 'none'}
        />
        <StatCard
          label="Listas para retirar"
          value={panelOrdenes?.readyForPickup ?? '—'}
          hint="Completadas, pendientes de entrega"
          icon={PackageCheck}
          highlight={panelOrdenes?.readyForPickup ? 'success' : 'none'}
        />
        <StatCard
          label="Atrasadas"
          value={panelOrdenes?.overdue ?? '—'}
          hint="Pasaron la fecha prometida"
          icon={AlertTriangle}
          highlight={panelOrdenes?.overdue ? 'danger' : 'none'}
        />
      </div>

      {/* ================= Dinero de la semana ================= */}

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {cargandoSemana ? (
          Array.from({ length: 4 }).map((_, indice) => (
            <Skeleton key={indice} className="h-[106px]" />
          ))
        ) : (
          <>
            <StatCard
              label="Ingreso de la semana"
              value={formatMoney(semana?.totals.grandRevenue, moneda)}
              hint="Reparaciones y ventas"
              icon={Coins}
            />
            <StatCard
              label="Utilidad de la semana"
              value={formatMoney(semana?.totals.grandProfit, moneda)}
              hint="Descontando costos de piezas y mercancía"
              icon={TrendingUp}
              highlight="success"
            />
            <StatCard
              label="Por reparaciones"
              value={formatMoney(semana?.totals.repairRevenue, moneda)}
              hint={`${semana?.orders.delivered ?? 0} orden(es) entregadas`}
              icon={Wrench}
            />
            <StatCard
              label="Por ventas"
              value={formatMoney(semana?.totals.salesRevenue, moneda)}
              hint={`${semana?.sales.count ?? 0} venta(s)`}
              icon={Boxes}
            />
          </>
        )}
      </div>

      <div className="grid gap-5 lg:grid-cols-[1fr_340px]">
        {/* ================= Gráfica de ingresos ================= */}

        <Card className="min-w-0">
          <CardHeader className="pb-3">
            <CardTitle>Ingresos del mes</CardTitle>
            <p className="text-xs text-muted-foreground">
              Reparaciones contadas por fecha de entrega; ventas, por fecha de venta.
            </p>
          </CardHeader>

          <CardContent>
            {!serie || serie.length === 0 ? (
              <EmptyState
                title="Todavía no hay movimiento este mes"
                description="Cuando se entreguen órdenes o se registren ventas, la gráfica se llenará."
              />
            ) : (
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={serie} margin={{ top: 5, right: 5, left: -20, bottom: 0 }}>
                    <defs>
                      <linearGradient id="gradReparaciones" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="hsl(221 83% 53%)" stopOpacity={0.3} />
                        <stop offset="100%" stopColor="hsl(221 83% 53%)" stopOpacity={0.02} />
                      </linearGradient>
                      <linearGradient id="gradVentas" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="hsl(142 71% 45%)" stopOpacity={0.3} />
                        <stop offset="100%" stopColor="hsl(142 71% 45%)" stopOpacity={0.02} />
                      </linearGradient>
                    </defs>

                    <CartesianGrid
                      strokeDasharray="3 3"
                      stroke="hsl(var(--border))"
                      vertical={false}
                    />

                    <XAxis
                      dataKey="date"
                      tickFormatter={(valor: string) =>
                        new Date(valor).toLocaleDateString('es-CO', { day: '2-digit' })
                      }
                      tick={{ fontSize: 11, fill: 'hsl(var(--muted-foreground))' }}
                      axisLine={false}
                      tickLine={false}
                    />

                    <YAxis
                      tick={{ fontSize: 11, fill: 'hsl(var(--muted-foreground))' }}
                      axisLine={false}
                      tickLine={false}
                      width={70}
                    />

                    <ChartTooltip
                      contentStyle={{
                        background: 'hsl(var(--popover))',
                        border: '1px solid hsl(var(--border))',
                        borderRadius: 8,
                        fontSize: 12,
                      }}
                      labelFormatter={(valor) => formatDate(String(valor))}
                      formatter={(valor: number, nombre) => [
                        formatMoney(valor, moneda),
                        nombre === 'repairRevenue' ? 'Reparaciones' : 'Ventas',
                      ]}
                    />

                    <Area
                      type="monotone"
                      dataKey="repairRevenue"
                      stroke="hsl(221 83% 53%)"
                      strokeWidth={2}
                      fill="url(#gradReparaciones)"
                    />
                    <Area
                      type="monotone"
                      dataKey="salesRevenue"
                      stroke="hsl(142 71% 45%)"
                      strokeWidth={2}
                      fill="url(#gradVentas)"
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            )}

            <div className="flex items-center gap-4 pt-3 text-xs text-muted-foreground">
              <span className="flex items-center gap-1.5">
                <span className="size-2 rounded-full bg-[hsl(221_83%_53%)]" />
                Reparaciones
              </span>
              <span className="flex items-center gap-1.5">
                <span className="size-2 rounded-full bg-[hsl(142_71%_45%)]" />
                Ventas
              </span>
            </div>
          </CardContent>
        </Card>

        {/* ================= Avisos ================= */}

        <div className="space-y-4">
          {/* Reposición de inventario */}
          <Card>
            <CardHeader className="flex-row items-center justify-between pb-3">
              <CardTitle className="text-sm">Reposición</CardTitle>
              <Button variant="ghost" size="sm" asChild className="h-7 text-xs">
                <Link to="/inventario">
                  Inventario
                  <ArrowRight className="size-3" />
                </Link>
              </Button>
            </CardHeader>

            <CardContent className="space-y-2.5">
              {!inventario || inventario.lowStockAlerts.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  No hay artículos por debajo del mínimo.
                </p>
              ) : (
                inventario.lowStockAlerts.slice(0, 6).map((articulo) => (
                  <div
                    key={articulo.id}
                    className="flex items-start justify-between gap-2 border-b pb-2 last:border-0 last:pb-0"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm">{articulo.name}</p>
                      <p className="font-mono text-2xs text-muted-foreground">
                        {articulo.sku}
                      </p>
                    </div>

                    <Badge
                      variant={articulo.stockQty === 0 ? 'destructive' : 'warning'}
                      className="shrink-0"
                    >
                      {articulo.stockQty} / {articulo.reorderLevel}
                    </Badge>
                  </div>
                ))
              )}

              {inventario && (
                <div className="border-t pt-2.5 text-xs text-muted-foreground">
                  Valor del inventario:{' '}
                  <span className="font-medium text-foreground">
                    {formatMoney(inventario.inventoryCostValue, moneda)}
                  </span>{' '}
                  al costo · {formatNumber(inventario.totalUnits)} unidades
                </div>
              )}
            </CardContent>
          </Card>

          {/* Garantías por vencer */}
          <Card>
            <CardHeader className="flex-row items-center justify-between pb-3">
              <CardTitle className="text-sm">Garantías por vencer</CardTitle>
              <Button variant="ghost" size="sm" asChild className="h-7 text-xs">
                <Link to="/garantias">
                  Ver todas
                  <ArrowRight className="size-3" />
                </Link>
              </Button>
            </CardHeader>

            <CardContent className="space-y-2.5">
              {!garantias || garantias.expiringSoon.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  Ninguna garantía vence en los próximos 30 días.
                </p>
              ) : (
                garantias.expiringSoon.slice(0, 5).map((garantia) => (
                  <div
                    key={garantia.id}
                    className="space-y-0.5 border-b pb-2 last:border-0 last:pb-0"
                  >
                    <p className="truncate text-sm">{garantia.itemName}</p>
                    <p className="text-xs text-muted-foreground">
                      {garantia.customer?.fullName}
                      {garantia.endsAt && ` · vence ${formatDate(garantia.endsAt)}`}
                    </p>
                  </div>
                ))
              )}
            </CardContent>
          </Card>

          {/* Errores críticos */}
          {errores && errores.unresolvedTotal > 0 && (
            <Card className="border-destructive/40 bg-destructive/[0.03]">
              <CardHeader className="flex-row items-center justify-between pb-3">
                <CardTitle className="flex items-center gap-2 text-sm">
                  <ShieldAlert className="size-4 text-destructive" />
                  Errores sin atender
                </CardTitle>
                <Button variant="ghost" size="sm" asChild className="h-7 text-xs">
                  <Link to="/errores">
                    Revisar
                    <ArrowRight className="size-3" />
                  </Link>
                </Button>
              </CardHeader>

              <CardContent className="space-y-2">
                <p className="text-sm">
                  <span className="font-semibold">{errores.unresolvedTotal}</span> error(es)
                  pendientes de revisar.
                </p>

                {errores.recentCritical.slice(0, 3).map((error) => (
                  <div key={error.id} className="space-y-0.5 border-t pt-2">
                    <p className="line-clamp-2 text-xs leading-relaxed">{error.message}</p>
                    <p className="text-2xs text-muted-foreground">
                      módulo {error.module} · {error.occurrences} vez/veces
                    </p>
                  </div>
                ))}
              </CardContent>
            </Card>
          )}
        </div>
      </div>

      {/* ================= Trabajo por estado ================= */}

      {panelOrdenes && panelOrdenes.byStatus.length > 0 && (
        <Card>
          <CardHeader className="pb-3">
            <CardTitle>Dónde está el trabajo</CardTitle>
          </CardHeader>

          <CardContent>
            <div className="grid gap-2 sm:grid-cols-3 lg:grid-cols-5">
              {panelOrdenes.byStatus
                .filter((item) => item.count > 0)
                .map((item) => (
                  <Link
                    key={item.status}
                    to={`/ordenes?estado=${item.status}`}
                    className="flex items-center justify-between gap-2 rounded-md border p-3 transition-colors hover:border-primary/40"
                  >
                    <OrderStatusBadge status={item.status} label={item.label} />
                    <span className="text-lg font-semibold tabular-nums">{item.count}</span>
                  </Link>
                ))}
            </div>
          </CardContent>
        </Card>
      )}

      {/* ================= Rendimiento del equipo ================= */}

      {semana && semana.staff.length > 0 && (
        <Card>
          <CardHeader className="flex-row items-center justify-between pb-3">
            <div className="space-y-1">
              <CardTitle>Equipo esta semana</CardTitle>
              <p className="text-xs text-muted-foreground">
                Reparaciones cerradas y mercancía vendida, por persona.
              </p>
            </div>

            <Button variant="outline" size="sm" asChild>
              <Link to="/reportes">
                Reportes
                <ArrowRight className="size-3.5" />
              </Link>
            </Button>
          </CardHeader>

          <CardContent className="space-y-3">
            {semana.staff.slice(0, 6).map((persona) => (
              <div
                key={persona.user.id}
                className="flex flex-col gap-2 border-b pb-3 last:border-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium">{persona.user.fullName}</p>
                  <p className="text-xs text-muted-foreground">
                    {persona.user.role === 'ADMIN' ? 'Administrador' : 'Técnico'}
                    {persona.openOrders > 0 &&
                      ` · ${persona.openOrders} orden(es) abiertas`}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-xs">
                  <Metrica
                    label="Reparaciones"
                    valor={String(persona.repairs.completed)}
                  />
                  <Metrica
                    label="Nuevo"
                    valor={formatMoney(persona.sales.newRevenue, moneda)}
                  />
                  <Metrica
                    label="Usado"
                    valor={formatMoney(persona.sales.usedRevenue, moneda)}
                  />
                  <Metrica
                    label="Total"
                    valor={formatMoney(persona.totalRevenue, moneda)}
                    destacado
                  />
                </div>
              </div>
            ))}
          </CardContent>
        </Card>
      )}
    </div>
  );
}

function Metrica({
  label,
  valor,
  destacado,
}: {
  label: string;
  valor: string;
  destacado?: boolean;
}) {
  return (
    <div className="space-y-0.5">
      <p className="text-2xs uppercase tracking-wide text-muted-foreground">{label}</p>
      <p
        className={
          destacado
            ? 'font-mono text-sm font-semibold tabular-nums'
            : 'font-mono text-sm tabular-nums'
        }
      >
        {valor}
      </p>
    </div>
  );
}
