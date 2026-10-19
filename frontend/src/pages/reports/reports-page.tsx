import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  Boxes,
  Coins,
  Download,
  Package,
  TrendingUp,
  Users,
  Wrench,
} from 'lucide-react';
import { toast } from 'sonner';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip as ChartTooltip,
  XAxis,
  YAxis,
} from 'recharts';

import { reportsApi } from '@/api';
import { queryKeys } from '@/lib/query-client';
import {
  formatDate,
  formatMoney,
  formatNumber,
  formatPercent,
  MONEDA,
} from '@/lib/utils';
import { PageHeader } from '@/components/shared/page-header';
import { StatCard } from '@/components/shared/stat-card';
import { EmptyState } from '@/components/shared/empty-state';
import { SectionLoader } from '@/components/shared/full-page-loader';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { DateField } from '@/components/ui/date-field';
import {
  Label,
  Separator,
  Tabs,
  TabsList,
  TabsTrigger,
} from '@/components/ui/primitives';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';

type Periodo = 'semana' | 'mes' | 'personalizado';

const COLORES_GRAFICA = [
  'hsl(221 83% 53%)',
  'hsl(142 71% 45%)',
  'hsl(32 95% 44%)',
  'hsl(262 83% 58%)',
  'hsl(0 72% 51%)',
];

/**
 * Reportes.
 *
 * Separa deliberadamente dos fuentes de ingreso que el negocio maneja
 * distinto: las reparaciones (mano de obra más componentes) y la venta
 * de mercancía (nueva y de segunda mano, a distribuidor o a cliente
 * final). Y responde cuánto aportó cada persona del equipo.
 */
export function ReportsPage() {
  const [periodo, setPeriodo] = useState<Periodo>('semana');
  const [desde, setDesde] = useState('');
  const [hasta, setHasta] = useState('');

  const rangoPersonalizado = periodo === 'personalizado' && desde && hasta;

  const { data, isLoading } = useQuery({
    queryKey:
      periodo === 'semana'
        ? queryKeys.reports.weekly(0)
        : periodo === 'mes'
          ? queryKeys.reports.monthly(0)
          : queryKeys.reports.period(desde, hasta),
    queryFn: () =>
      periodo === 'semana'
        ? reportsApi.weekly(0)
        : periodo === 'mes'
          ? reportsApi.monthly(0)
          : reportsApi.period(desde, hasta),
    enabled: periodo !== 'personalizado' || Boolean(rangoPersonalizado),
  });

  const exportar = async () => {
    const inicio = data?.period.from.slice(0, 10) ?? desde;
    const fin = data?.period.to.slice(0, 10) ?? hasta;

    try {
      await reportsApi.exportExcel(inicio, fin);
      toast.success('Reporte descargado');
    } catch {
      toast.error('No se pudo generar el archivo');
    }
  };

  const moneda = MONEDA;

  return (
    <div className="space-y-5">
      <PageHeader
        title="Reportes"
        description="Cuánto entró por reparaciones y cuánto por ventas, con el detalle por nivel de precio, por condición de la mercancía y por persona del equipo."
        actions={
          <Button size="sm" variant="outline" onClick={() => void exportar()} disabled={!data}>
            <Download />
            Descargar en Excel
          </Button>
        }
      />

      {/* ================= Período ================= */}

      <Card>
        <CardContent className="flex flex-col gap-3 p-3 lg:flex-row lg:items-center">
          <Tabs value={periodo} onValueChange={(valor) => setPeriodo(valor as Periodo)}>
            <TabsList>
              <TabsTrigger value="semana">Esta semana</TabsTrigger>
              <TabsTrigger value="mes">Este mes</TabsTrigger>
              <TabsTrigger value="personalizado">Rango a medida</TabsTrigger>
            </TabsList>
          </Tabs>

          {periodo === 'personalizado' && (
            <div className="flex flex-1 flex-wrap items-end gap-3 lg:justify-end">
              <div className="space-y-1">
                <Label htmlFor="desde" className="text-xs">
                  Desde
                </Label>
                <DateField
                  id="desde"
                  value={desde}
                  max={hasta || undefined}
                  onChange={(evento) => setDesde(evento.target.value)}
                  className="h-8 w-[170px] text-sm"
                />
              </div>

              <div className="space-y-1">
                <Label htmlFor="hasta" className="text-xs">
                  Hasta
                </Label>
                <DateField
                  id="hasta"
                  value={hasta}
                  // El fin no puede ser anterior al inicio: el navegador
                  // lo impide antes de que la consulta llegue al servidor.
                  min={desde || undefined}
                  onChange={(evento) => setHasta(evento.target.value)}
                  className="h-8 w-[170px] text-sm"
                />
              </div>
            </div>
          )}

          {data && (
            <p className="text-xs text-muted-foreground lg:ml-auto">
              {data.label ??
                `${formatDate(data.period.from)} — ${formatDate(data.period.to)}`}{' '}
              · {data.period.days} día(s)
            </p>
          )}
        </CardContent>
      </Card>

      {periodo === 'personalizado' && !rangoPersonalizado ? (
        <Card>
          <EmptyState
            title="Elige el rango de fechas"
            description="Indica el día inicial y el final para generar el reporte."
          />
        </Card>
      ) : isLoading ? (
        <SectionLoader message="Calculando el reporte…" />
      ) : !data ? (
        <Card>
          <EmptyState
            title="No se pudo generar el reporte"
            description="Revisa la conexión con el servidor e intenta de nuevo."
          />
        </Card>
      ) : (
        <>
          {/* ================= Totales ================= */}

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <StatCard
              label="Ingreso total"
              value={formatMoney(data.totals.grandRevenue, moneda)}
              hint="Reparaciones más ventas"
              icon={Coins}
            />
            <StatCard
              label="Utilidad total"
              value={formatMoney(data.totals.grandProfit, moneda)}
              hint="Descontando costos de piezas y mercancía"
              icon={TrendingUp}
              highlight="success"
            />
            <StatCard
              label="Reparaciones"
              value={formatMoney(data.totals.repairRevenue, moneda)}
              hint={`${data.orders.delivered} entregadas · utilidad ${formatMoney(data.totals.repairProfit, moneda)}`}
              icon={Wrench}
            />
            <StatCard
              label="Ventas"
              value={formatMoney(data.totals.salesRevenue, moneda)}
              hint={`${data.sales.count} venta(s) · utilidad ${formatMoney(data.totals.salesProfit, moneda)}`}
              icon={Boxes}
            />
          </div>

          <div className="grid gap-5 lg:grid-cols-2">
            {/* ================= Nuevo vs. segunda mano ================= */}

            <Card>
              <CardHeader className="pb-3">
                <CardTitle>Nuevo y segunda mano</CardTitle>
                <p className="text-xs text-muted-foreground">
                  Qué parte del negocio viene de cada tipo de mercancía.
                </p>
              </CardHeader>

              <CardContent>
                {data.sales.byCondition.length === 0 ? (
                  <EmptyState
                    icon={Package}
                    title="No hubo ventas en el período"
                    description="Cuando se registren ventas aparecerá el desglose."
                  />
                ) : (
                  <>
                    <div className="h-52">
                      <ResponsiveContainer width="100%" height="100%">
                        <PieChart>
                          <Pie
                            data={data.sales.byCondition}
                            dataKey="revenue"
                            nameKey="label"
                            cx="50%"
                            cy="50%"
                            innerRadius={48}
                            outerRadius={80}
                            paddingAngle={2}
                          >
                            {data.sales.byCondition.map((_, indice) => (
                              <Cell
                                key={indice}
                                fill={COLORES_GRAFICA[indice % COLORES_GRAFICA.length]}
                              />
                            ))}
                          </Pie>

                          <ChartTooltip
                            contentStyle={{
                              background: 'hsl(var(--popover))',
                              border: '1px solid hsl(var(--border))',
                              borderRadius: 8,
                              fontSize: 12,
                            }}
                            formatter={(valor: number) => formatMoney(valor, moneda)}
                          />

                          <Legend
                            verticalAlign="bottom"
                            height={24}
                            formatter={(valor) => (
                              <span style={{ fontSize: 12 }}>{valor}</span>
                            )}
                          />
                        </PieChart>
                      </ResponsiveContainer>
                    </div>

                    <Separator className="my-3" />

                    <div className="space-y-2">
                      {data.sales.byCondition.map((item) => (
                        <div
                          key={item.condition}
                          className="flex items-center justify-between gap-3 text-sm"
                        >
                          <div className="min-w-0">
                            <p className="truncate font-medium">{item.label}</p>
                            <p className="text-xs text-muted-foreground">
                              {formatNumber(item.units)} unidades en {item.lines} línea(s)
                            </p>
                          </div>

                          <div className="text-right">
                            <p className="font-mono text-sm tabular-nums">
                              {formatMoney(item.revenue, moneda)}
                            </p>
                            <p className="text-xs text-emerald-600 dark:text-emerald-400">
                              +{formatMoney(item.profit, moneda)}
                            </p>
                          </div>
                        </div>
                      ))}
                    </div>
                  </>
                )}
              </CardContent>
            </Card>

            {/* ================= Por nivel de precio ================= */}

            <Card>
              <CardHeader className="pb-3">
                <CardTitle>Distribuidor y cliente final</CardTitle>
                <p className="text-xs text-muted-foreground">
                  Ingreso y utilidad según el nivel de precio aplicado.
                </p>
              </CardHeader>

              <CardContent>
                {data.sales.byPriceTier.length === 0 ? (
                  <EmptyState
                    title="Sin ventas en el período"
                    description="El desglose por nivel de precio aparecerá cuando haya ventas."
                  />
                ) : (
                  <>
                    <div className="h-52">
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart
                          data={data.sales.byPriceTier}
                          margin={{ top: 5, right: 5, left: -20, bottom: 0 }}
                        >
                          <CartesianGrid
                            strokeDasharray="3 3"
                            stroke="hsl(var(--border))"
                            vertical={false}
                          />
                          <XAxis
                            dataKey="label"
                            tick={{ fontSize: 10, fill: 'hsl(var(--muted-foreground))' }}
                            axisLine={false}
                            tickLine={false}
                            interval={0}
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
                            formatter={(valor: number, nombre) => [
                              formatMoney(valor, moneda),
                              nombre === 'revenue' ? 'Ingreso' : 'Utilidad',
                            ]}
                          />
                          <Bar dataKey="revenue" fill="hsl(221 83% 53%)" radius={[4, 4, 0, 0]} />
                          <Bar dataKey="profit" fill="hsl(142 71% 45%)" radius={[4, 4, 0, 0]} />
                        </BarChart>
                      </ResponsiveContainer>
                    </div>

                    <Separator className="my-3" />

                    <div className="space-y-2">
                      {data.sales.byPriceTier.map((item) => (
                        <div
                          key={item.priceTier}
                          className="flex items-center justify-between gap-3 text-sm"
                        >
                          <div className="min-w-0">
                            <p className="truncate font-medium">{item.label}</p>
                            <p className="text-xs text-muted-foreground">
                              {item.count} venta(s)
                            </p>
                          </div>

                          <div className="text-right">
                            <p className="font-mono text-sm tabular-nums">
                              {formatMoney(item.revenue, moneda)}
                            </p>
                            <p className="text-xs text-muted-foreground">
                              costo {formatMoney(item.cost, moneda)}
                            </p>
                          </div>
                        </div>
                      ))}
                    </div>

                    <div className="mt-3 flex items-center justify-between rounded-md bg-muted/60 px-3 py-2 text-sm">
                      <span className="text-muted-foreground">Margen de ventas</span>
                      <span className="font-mono font-semibold tabular-nums">
                        {formatPercent(data.sales.revenue.marginPercent)}
                      </span>
                    </div>
                  </>
                )}
              </CardContent>
            </Card>
          </div>

          {/* ================= Rendimiento del equipo ================= */}

          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="flex items-center gap-2">
                <Users className="size-4" />
                Rendimiento del equipo
              </CardTitle>
              <p className="text-xs leading-relaxed text-muted-foreground">
                Las reparaciones se acreditan al técnico responsable de la orden; las
                ventas, a quien se eligió como vendedor al registrarlas.
              </p>
            </CardHeader>

            <CardContent className="p-0">
              {data.staff.length === 0 ? (
                <EmptyState
                  title="Sin actividad registrada en el período"
                  description="Aquí aparecerán las reparaciones cerradas y la mercancía vendida por cada persona."
                />
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Persona</TableHead>
                      <TableHead className="text-center">Reparaciones</TableHead>
                      <TableHead className="text-right">Ingreso reparaciones</TableHead>
                      <TableHead className="text-center">Unidades nuevas</TableHead>
                      <TableHead className="text-right">Ingreso nuevo</TableHead>
                      <TableHead className="text-center">Unidades usadas</TableHead>
                      <TableHead className="text-right">Ingreso usado</TableHead>
                      <TableHead className="text-center">Abiertas</TableHead>
                      <TableHead className="text-right">Total</TableHead>
                    </TableRow>
                  </TableHeader>

                  <TableBody>
                    {data.staff.map((persona) => (
                      <TableRow key={persona.user.id}>
                        <TableCell>
                          <p className="text-sm font-medium">{persona.user.fullName}</p>
                          <div className="flex items-center gap-1.5 pt-0.5">
                            <Badge
                              variant={
                                persona.user.role === 'ADMIN' ? 'default' : 'secondary'
                              }
                            >
                              {persona.user.role === 'ADMIN' ? 'Administrador' : 'Técnico'}
                            </Badge>
                            {!persona.user.isActive && (
                              <Badge variant="muted">Inactiva</Badge>
                            )}
                          </div>
                        </TableCell>

                        <TableCell className="text-center tabular-nums">
                          {persona.repairs.completed}
                        </TableCell>

                        <TableCell className="money text-sm">
                          {formatMoney(persona.repairs.revenue, moneda)}
                        </TableCell>

                        <TableCell className="text-center tabular-nums">
                          {formatNumber(persona.sales.newUnits)}
                        </TableCell>

                        <TableCell className="money text-sm">
                          {formatMoney(persona.sales.newRevenue, moneda)}
                        </TableCell>

                        <TableCell className="text-center tabular-nums">
                          {formatNumber(persona.sales.usedUnits)}
                        </TableCell>

                        <TableCell className="money text-sm">
                          {formatMoney(persona.sales.usedRevenue, moneda)}
                        </TableCell>

                        <TableCell className="text-center">
                          {persona.openOrders > 0 ? (
                            <Badge variant={persona.openOrders > 8 ? 'warning' : 'muted'}>
                              {persona.openOrders}
                            </Badge>
                          ) : (
                            <span className="text-xs text-muted-foreground">—</span>
                          )}
                        </TableCell>

                        <TableCell className="money text-sm font-semibold">
                          {formatMoney(persona.totalRevenue, moneda)}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </CardContent>
          </Card>

          <div className="grid gap-5 lg:grid-cols-2">
            {/* ================= Órdenes y tiempos ================= */}

            <Card>
              <CardHeader className="pb-3">
                <CardTitle>Órdenes del período</CardTitle>
              </CardHeader>

              <CardContent className="space-y-4">
                <div className="grid grid-cols-2 gap-3">
                  <Metrica label="Recibidas" valor={String(data.orders.received)} />
                  <Metrica label="Entregadas" valor={String(data.orders.delivered)} />
                  <Metrica
                    label="Tiempo medio de entrega"
                    valor={
                      data.orders.turnaround.averageHours
                        ? `${data.orders.turnaround.averageHours} h`
                        : 'sin datos'
                    }
                  />
                  <Metrica
                    label="Mediana"
                    valor={
                      data.orders.turnaround.medianHours
                        ? `${data.orders.turnaround.medianHours} h`
                        : 'sin datos'
                    }
                  />
                </div>

                <Separator />

                <div className="space-y-2">
                  <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                    Desglose del ingreso por reparaciones
                  </p>

                  <Fila
                    label="Mano de obra"
                    valor={formatMoney(data.orders.revenue.labor, moneda)}
                  />
                  <Fila
                    label="Componentes facturados"
                    valor={formatMoney(data.orders.revenue.parts, moneda)}
                  />
                  <Fila
                    label="Costo real de componentes"
                    valor={`−${formatMoney(data.orders.revenue.partsCost, moneda)}`}
                  />
                  {data.orders.revenue.discounts > 0 && (
                    <Fila
                      label="Descuentos"
                      valor={`−${formatMoney(data.orders.revenue.discounts, moneda)}`}
                    />
                  )}

                  <Separator />

                  <Fila
                    label="Utilidad en reparaciones"
                    valor={formatMoney(data.totals.repairProfit, moneda)}
                    destacado
                  />
                </div>
              </CardContent>
            </Card>

            {/* ================= Artículos más vendidos ================= */}

            <Card>
              <CardHeader className="pb-3">
                <CardTitle>Más vendidos</CardTitle>
                <p className="text-xs text-muted-foreground">
                  Lo que más rota, para decidir qué reponer primero.
                </p>
              </CardHeader>

              <CardContent className="p-0">
                {data.sales.topItems.length === 0 ? (
                  <EmptyState
                    title="Sin ventas en el período"
                    description="Cuando se registren ventas aparecerá el ranking."
                  />
                ) : (
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Artículo</TableHead>
                        <TableHead className="text-center">Unidades</TableHead>
                        <TableHead className="text-right">Ingreso</TableHead>
                      </TableRow>
                    </TableHeader>

                    <TableBody>
                      {data.sales.topItems.slice(0, 12).map((item, indice) => (
                        <TableRow key={`${item.sku}-${indice}`}>
                          <TableCell>
                            <p className="max-w-[240px] truncate text-sm">
                              {item.description}
                            </p>
                            <p className="font-mono text-2xs text-muted-foreground">
                              {item.sku ?? 'sin SKU'}
                            </p>
                          </TableCell>

                          <TableCell className="text-center tabular-nums">
                            {formatNumber(item.units)}
                          </TableCell>

                          <TableCell className="money text-sm">
                            {formatMoney(item.revenue, moneda)}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                )}
              </CardContent>
            </Card>
          </div>
        </>
      )}
    </div>
  );
}

function Metrica({ label, valor }: { label: string; valor: string }) {
  return (
    <div className="space-y-0.5 rounded-md border p-3">
      <p className="text-xs uppercase tracking-wide text-muted-foreground">{label}</p>
      <p className="font-mono text-lg font-semibold tabular-nums">{valor}</p>
    </div>
  );
}

function Fila({
  label,
  valor,
  destacado,
}: {
  label: string;
  valor: string;
  destacado?: boolean;
}) {
  return (
    <div className="flex items-center justify-between gap-2 text-sm">
      <span className={destacado ? 'font-medium' : 'text-muted-foreground'}>{label}</span>
      <span
        className={
          destacado
            ? 'font-mono font-semibold tabular-nums text-emerald-700 dark:text-emerald-400'
            : 'font-mono tabular-nums'
        }
      >
        {valor}
      </span>
    </div>
  );
}
