import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  ArrowDownUp,
  Boxes,
  Coins,
  Package,
  PackagePlus,
  Pencil,
  Search,
  Trash2,
} from 'lucide-react';
import { toast } from 'sonner';

import { inventoryApi } from '@/api';
import { queryKeys } from '@/lib/query-client';
import { useDebouncedValue } from '@/hooks/use-debounced-value';
import { cn, formatMoney, formatNumber } from '@/lib/utils';
import { PageHeader } from '@/components/shared/page-header';
import { EmptyState } from '@/components/shared/empty-state';
import { SectionLoader } from '@/components/shared/full-page-loader';
import { Pagination } from '@/components/shared/pagination';
import { StatCard } from '@/components/shared/stat-card';
import { ConfirmDialog } from '@/components/shared/confirm-dialog';
import { ConditionBadge } from '@/components/shared/status-badge';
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
import { InventoryItemDialog } from '@/components/inventory/inventory-item-dialog';
import { StockMovementDialog } from '@/components/inventory/stock-movement-dialog';
import type { InventoryItem, ItemCondition } from '@/types';

type Vista = 'todos' | 'nuevo' | 'usado' | 'bajo-minimo' | 'sin-existencia';

/**
 * Inventario multipropósito.
 *
 * Un solo catálogo para mercancía nueva y de segunda mano. Lo que
 * distingue a cada artículo es su condición, y cada uno lleva los cuatro
 * precios de venta que define el administrador: distribuidor, mínimo de
 * distribuidor, cliente final y mínimo de cliente final.
 */
export function InventoryPage() {
  const queryClient = useQueryClient();
  const [searchParams] = useSearchParams();

  const [vista, setVista] = useState<Vista>('todos');
  const [busqueda, setBusqueda] = useState(searchParams.get('q') ?? '');
  const [categoria, setCategoria] = useState('');
  const [pagina, setPagina] = useState(1);
  const [limite, setLimite] = useState(25);
  const [editando, setEditando] = useState<InventoryItem | null>(null);

  const busquedaRetrasada = useDebouncedValue(busqueda, 350);

  const { data: resumen } = useQuery({
    queryKey: queryKeys.inventory.summary,
    queryFn: inventoryApi.summary,
  });

  const { data: categorias } = useQuery({
    queryKey: queryKeys.inventory.categories,
    queryFn: inventoryApi.categories,
    staleTime: 5 * 60_000,
  });

  const condicionPorVista: Partial<Record<Vista, ItemCondition>> = {
    nuevo: 'NEW',
    usado: 'USED',
  };

  const filtros = {
    page: pagina,
    limit: limite,
    search: busquedaRetrasada || undefined,
    condition: condicionPorVista[vista],
    categoryId: categoria || undefined,
    lowStock: vista === 'bajo-minimo' || undefined,
    sortBy: 'name',
    sortOrder: 'asc' as const,
  };

  const { data, isLoading, isFetching } = useQuery({
    queryKey: queryKeys.inventory.list(filtros),
    queryFn: () => inventoryApi.list(filtros),
  });

  const eliminar = useMutation({
    mutationFn: (id: string) => inventoryApi.remove(id),
    onSuccess: () => {
      toast.success('Artículo eliminado del catálogo');
      void queryClient.invalidateQueries({ queryKey: queryKeys.inventory.all });
    },
  });

  const invalidar = () => {
    void queryClient.invalidateQueries({ queryKey: queryKeys.inventory.all });
  };

  // El filtro de "sin existencia" se aplica sobre la página cargada: el
  // backend ya devuelve la existencia en cada fila.
  const articulos = (data?.data ?? []).filter((articulo) =>
    vista === 'sin-existencia' ? articulo.stockQty === 0 : true,
  );

  const nuevos = resumen?.byCondition.find((item) => item.condition === 'NEW');
  const usados = resumen?.byCondition.filter((item) => item.condition !== 'NEW') ?? [];
  const unidadesUsadas = usados.reduce((acc, item) => acc + item.units, 0);
  const valorUsados = usados.reduce((acc, item) => acc + item.costValue, 0);

  return (
    <div className="space-y-5">
      <PageHeader
        title="Inventario"
        description="Mercancía nueva y de segunda mano en un solo catálogo, con los cuatro niveles de precio de venta."
        actions={
          <InventoryItemDialog
            trigger={
              <Button size="sm">
                <PackagePlus />
                Nuevo artículo
              </Button>
            }
            categories={categorias ?? []}
            onSaved={invalidar}
          />
        }
      />

      {/* ================= Resumen ================= */}

      {resumen && (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <StatCard
            label="Valor al costo"
            value={formatMoney(resumen.inventoryCostValue)}
            hint={`${formatNumber(resumen.totalUnits)} unidades en ${resumen.totalItems} artículos`}
            icon={Coins}
          />
          <StatCard
            label="Mercancía nueva"
            value={formatNumber(nuevos?.units ?? 0)}
            hint={`${formatMoney(nuevos?.costValue ?? 0)} al costo`}
            icon={Package}
          />
          <StatCard
            label="Segunda mano"
            value={formatNumber(unidadesUsadas)}
            hint={`${formatMoney(valorUsados)} al costo`}
            icon={Boxes}
          />
          <StatCard
            label="Por reponer"
            value={resumen.lowStockAlerts.length}
            hint={
              resumen.outOfStock > 0
                ? `${resumen.outOfStock} sin existencia`
                : 'Todo por encima del mínimo'
            }
            icon={AlertTriangle}
            highlight={resumen.lowStockAlerts.length > 0 ? 'warning' : 'none'}
            onClick={() => setVista('bajo-minimo')}
          />
        </div>
      )}

      {/* ================= Listado ================= */}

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
              <TabsTrigger value="todos">Todos</TabsTrigger>
              <TabsTrigger value="nuevo">Nuevo</TabsTrigger>
              <TabsTrigger value="usado">Usado</TabsTrigger>
              <TabsTrigger value="bajo-minimo">Por reponer</TabsTrigger>
              <TabsTrigger value="sin-existencia">Agotados</TabsTrigger>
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
                placeholder="SKU, nombre, marca…"
                className="h-8 pl-8 text-sm"
              />
            </div>

            <Select
              value={categoria || 'TODAS'}
              onValueChange={(valor) => {
                setCategoria(valor === 'TODAS' ? '' : valor);
                setPagina(1);
              }}
            >
              <SelectTrigger className="h-8 w-full text-sm sm:w-[180px]">
                <SelectValue placeholder="Categoría" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="TODAS">Todas las categorías</SelectItem>
                {categorias?.map((item) => (
                  <SelectItem key={item.id} value={item.id}>
                    {item.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>

        {isLoading ? (
          <SectionLoader message="Cargando el catálogo…" />
        ) : articulos.length === 0 ? (
          <EmptyState
            icon={Package}
            title={
              busquedaRetrasada
                ? `Sin resultados para «${busquedaRetrasada}»`
                : 'No hay artículos en esta vista'
            }
            description={
              vista === 'bajo-minimo'
                ? 'Ningún artículo está por debajo de su mínimo de reposición.'
                : vista === 'sin-existencia'
                  ? 'Todos los artículos tienen existencia.'
                  : 'Registra los componentes y equipos que manejas para poder asignarlos a órdenes y ventas.'
            }
            action={
              !busquedaRetrasada ? (
                <InventoryItemDialog
                  trigger={
                    <Button size="sm" variant="outline">
                      <PackagePlus />
                      Registrar artículo
                    </Button>
                  }
                  categories={categorias ?? []}
                  onSaved={invalidar}
                />
              ) : undefined
            }
          />
        ) : (
          <>
            <Table containerClassName={cn(isFetching && 'opacity-60 transition-opacity')}>
              <TableHeader>
                <TableRow>
                  <TableHead>Artículo</TableHead>
                  <TableHead>Condición</TableHead>
                  <TableHead className="text-right">Existencia</TableHead>
                  <TableHead className="text-right">Costo</TableHead>
                  <TableHead className="text-right">Distribuidor</TableHead>
                  <TableHead className="text-right">Cliente final</TableHead>
                  <TableHead className="text-right">Margen</TableHead>
                  <TableHead className="w-24" />
                </TableRow>
              </TableHeader>

              <TableBody>
                {articulos.map((articulo) => {
                  const bajoMinimo =
                    articulo.reorderLevel !== undefined &&
                    articulo.reorderLevel > 0 &&
                    articulo.stockQty <= articulo.reorderLevel;

                  return (
                    <TableRow key={articulo.id}>
                      <TableCell>
                        <p className="max-w-[260px] truncate text-sm font-medium">
                          {articulo.name}
                        </p>
                        <div className="flex flex-wrap items-center gap-2 pt-0.5">
                          <span className="font-mono text-2xs text-muted-foreground">
                            {articulo.sku}
                          </span>
                          {articulo.category && (
                            <span className="text-2xs text-muted-foreground">
                              {articulo.category.name}
                            </span>
                          )}
                          {!articulo.isActive && (
                            <Badge variant="secondary">Desactivado</Badge>
                          )}
                        </div>
                      </TableCell>

                      <TableCell>
                        <ConditionBadge
                          condition={articulo.condition}
                          label={articulo.conditionLabel}
                        />
                        {articulo.conditionNote && (
                          <Tooltip>
                            <TooltipTrigger asChild>
                              <p className="max-w-[160px] cursor-help truncate pt-1 text-2xs text-muted-foreground">
                                {articulo.conditionNote}
                              </p>
                            </TooltipTrigger>
                            <TooltipContent>{articulo.conditionNote}</TooltipContent>
                          </Tooltip>
                        )}
                      </TableCell>

                      <TableCell className="text-right">
                        <span
                          className={cn(
                            'font-mono text-sm tabular-nums',
                            articulo.stockQty === 0 && 'text-destructive',
                            bajoMinimo && articulo.stockQty > 0 && 'text-amber-600 dark:text-amber-400',
                          )}
                        >
                          {articulo.stockQty}
                        </span>

                        {articulo.reorderLevel ? (
                          <p className="text-2xs text-muted-foreground">
                            mín. {articulo.reorderLevel}
                          </p>
                        ) : null}
                      </TableCell>

                      <TableCell className="money text-sm text-muted-foreground">
                        {formatMoney(articulo.costPrice, articulo.currency)}
                      </TableCell>

                      {/* Las dos columnas muestran el precio de lista y, debajo,
                          el mínimo autorizado: el piso que no se puede cruzar. */}
                      <TableCell className="money text-sm">
                        {formatMoney(articulo.priceDistributor, articulo.currency)}
                        {articulo.priceDistributorMin !== undefined && (
                          <p className="text-2xs font-normal text-muted-foreground">
                            mín. {formatMoney(articulo.priceDistributorMin, articulo.currency)}
                          </p>
                        )}
                      </TableCell>

                      <TableCell className="money text-sm font-medium">
                        {formatMoney(articulo.priceEndUser, articulo.currency)}
                        {articulo.priceEndUserMin !== undefined && (
                          <p className="text-2xs font-normal text-muted-foreground">
                            mín. {formatMoney(articulo.priceEndUserMin, articulo.currency)}
                          </p>
                        )}
                      </TableCell>

                      <TableCell className="money text-sm">
                        {articulo.marginEndUser !== undefined ? (
                          <span
                            className={cn(
                              articulo.marginEndUser < 15 &&
                                'text-amber-600 dark:text-amber-400',
                              articulo.marginEndUser < 0 && 'text-destructive',
                            )}
                          >
                            {articulo.marginEndUser.toFixed(1)} %
                          </span>
                        ) : (
                          '—'
                        )}
                      </TableCell>

                      <TableCell>
                        <div className="flex items-center justify-end gap-1">
                          <StockMovementDialog
                            item={articulo}
                            trigger={
                              <Button
                                variant="ghost"
                                size="icon-sm"
                                aria-label="Registrar movimiento"
                              >
                                <ArrowDownUp />
                              </Button>
                            }
                            onSaved={invalidar}
                          />

                          <Button
                            variant="ghost"
                            size="icon-sm"
                            onClick={() => setEditando(articulo)}
                            aria-label="Editar artículo"
                          >
                            <Pencil />
                          </Button>

                          <ConfirmDialog
                            trigger={
                              <Button
                                variant="ghost"
                                size="icon-sm"
                                className="text-muted-foreground hover:text-destructive"
                                aria-label="Eliminar artículo"
                              >
                                <Trash2 />
                              </Button>
                            }
                            title={`¿Eliminar ${articulo.name}?`}
                            description={
                              articulo.stockQty > 0
                                ? `Este artículo tiene ${articulo.stockQty} unidad(es) en existencia. Registra primero la salida: el sistema no permite eliminarlo con inventario pendiente.`
                                : 'El artículo se quitará del catálogo. Su historial en órdenes y ventas se conserva.'
                            }
                            confirmLabel="Eliminar"
                            destructive
                            onConfirm={() =>
                              eliminar.mutateAsync(articulo.id).then(() => undefined)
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

      {/* Edición: el diálogo se controla desde fuera para reutilizarlo. */}
      {editando && (
        <InventoryItemDialog
          item={editando}
          open
          onOpenChange={(abierto) => {
            if (!abierto) setEditando(null);
          }}
          categories={categorias ?? []}
          onSaved={() => {
            invalidar();
            setEditando(null);
          }}
        />
      )}
    </div>
  );
}
