import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Ban, CheckCheck, Clock, Search, ShieldCheck, ShieldX } from 'lucide-react';
import { toast } from 'sonner';

import { warrantiesApi } from '@/api';
import { queryKeys } from '@/lib/query-client';
import { useDebouncedValue } from '@/hooks/use-debounced-value';
import { cn, formatDate } from '@/lib/utils';
import { PageHeader } from '@/components/shared/page-header';
import { EmptyState } from '@/components/shared/empty-state';
import { SectionLoader } from '@/components/shared/full-page-loader';
import { Pagination } from '@/components/shared/pagination';
import { StatCard } from '@/components/shared/stat-card';
import { ConditionBadge, WarrantyStatusBadge } from '@/components/shared/status-badge';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input, Textarea } from '@/components/ui/input';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { Label, Tabs, TabsList, TabsTrigger } from '@/components/ui/primitives';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import type { Warranty, WarrantyStatus } from '@/types';

type Vista = 'vigentes' | 'por-vencer' | 'todas' | 'reclamadas' | 'sin-cobertura';

/**
 * Control de garantías.
 *
 * Los registros se emiten solos al completar una orden o confirmar una
 * venta, así que esta pantalla es sobre todo de consulta: responde si
 * una pieza concreta está cubierta cuando el cliente vuelve al
 * mostrador.
 */
export function WarrantiesPage() {
  const queryClient = useQueryClient();

  const [vista, setVista] = useState<Vista>('vigentes');
  const [busqueda, setBusqueda] = useState('');
  const [pagina, setPagina] = useState(1);
  const [limite, setLimite] = useState(25);

  const busquedaRetrasada = useDebouncedValue(busqueda, 350);

  const { data: resumen } = useQuery({
    queryKey: queryKeys.warranties.summary,
    queryFn: warrantiesApi.summary,
  });

  const estadoPorVista: Partial<Record<Vista, WarrantyStatus>> = {
    reclamadas: 'CLAIMED',
    'sin-cobertura': 'NOT_COVERED',
  };

  const filtros = {
    page: pagina,
    limit: limite,
    search: busquedaRetrasada || undefined,
    status: estadoPorVista[vista],
    onlyActive: vista === 'vigentes' || undefined,
    expiringInDays: vista === 'por-vencer' ? 30 : undefined,
    sortBy: vista === 'por-vencer' ? 'endsAt' : 'startsAt',
    sortOrder: vista === 'por-vencer' ? ('asc' as const) : ('desc' as const),
  };

  const { data, isLoading, isFetching } = useQuery({
    queryKey: queryKeys.warranties.list(filtros),
    queryFn: () => warrantiesApi.list(filtros),
  });

  const invalidar = () => {
    void queryClient.invalidateQueries({ queryKey: queryKeys.warranties.all });
  };

  const garantias = data?.data ?? [];

  const porEstado = (estado: WarrantyStatus) =>
    resumen?.byStatus.find((item) => item.status === estado)?.count ?? 0;

  return (
    <div className="space-y-5">
      <PageHeader
        title="Garantías"
        description="Qué está cubierto y qué no, de todo lo vendido e instalado. Los registros se emiten automáticamente al cerrar órdenes y ventas."
      />

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label="Vigentes"
          value={porEstado('ACTIVE')}
          hint="Con cobertura activa hoy"
          icon={ShieldCheck}
          highlight="success"
          onClick={() => setVista('vigentes')}
        />
        <StatCard
          label="Por vencer"
          value={resumen?.expiringSoon.length ?? 0}
          hint="En los próximos 30 días"
          icon={Clock}
          highlight={resumen?.expiringSoon.length ? 'warning' : 'none'}
          onClick={() => setVista('por-vencer')}
        />
        <StatCard
          label="Reclamadas"
          value={porEstado('CLAIMED')}
          hint="El cliente hizo valer la garantía"
          icon={CheckCheck}
          onClick={() => setVista('reclamadas')}
        />
        <StatCard
          label="Sin cobertura"
          value={porEstado('NOT_COVERED') + porEstado('VOID')}
          hint="Vendidas sin garantía o anuladas"
          icon={ShieldX}
          onClick={() => setVista('sin-cobertura')}
        />
      </div>

      {/* ================= Consulta rápida ================= */}

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-sm">Comprobar una garantía</CardTitle>
          <p className="text-xs text-muted-foreground">
            Busca por código de garantía, número de serie, número de orden o de venta.
          </p>
        </CardHeader>

        <CardContent>
          <div className="relative max-w-md">
            <Search className="absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={busqueda}
              onChange={(evento) => {
                setBusqueda(evento.target.value);
                setPagina(1);
                if (evento.target.value) setVista('todas');
              }}
              placeholder="GAR-2026-000012, serie, ORD-2026-000045…"
              className="pl-8 font-mono"
            />
          </div>
        </CardContent>
      </Card>

      {/* ================= Listado ================= */}

      <Card>
        <div className="border-b p-3">
          <Tabs
            value={vista}
            onValueChange={(valor) => {
              setVista(valor as Vista);
              setPagina(1);
            }}
          >
            <TabsList>
              <TabsTrigger value="vigentes">Vigentes</TabsTrigger>
              <TabsTrigger value="por-vencer">Por vencer</TabsTrigger>
              <TabsTrigger value="reclamadas">Reclamadas</TabsTrigger>
              <TabsTrigger value="sin-cobertura">Sin cobertura</TabsTrigger>
              <TabsTrigger value="todas">Todas</TabsTrigger>
            </TabsList>
          </Tabs>
        </div>

        {isLoading ? (
          <SectionLoader message="Cargando garantías…" />
        ) : garantias.length === 0 ? (
          <EmptyState
            icon={ShieldCheck}
            title={
              busquedaRetrasada
                ? `Sin resultados para «${busquedaRetrasada}»`
                : 'No hay garantías en esta vista'
            }
            description={
              busquedaRetrasada
                ? 'Verifica el código, la serie o el número de orden.'
                : 'Las garantías se emiten al completar una orden con componentes o al confirmar una venta.'
            }
          />
        ) : (
          <>
            <Table containerClassName={cn(isFetching && 'opacity-60 transition-opacity')}>
              <TableHeader>
                <TableRow>
                  <TableHead>Código</TableHead>
                  <TableHead>Cubre</TableHead>
                  <TableHead>Cliente</TableHead>
                  <TableHead>Origen</TableHead>
                  <TableHead>Estado</TableHead>
                  <TableHead>Vigencia</TableHead>
                  <TableHead className="w-20" />
                </TableRow>
              </TableHeader>

              <TableBody>
                {garantias.map((garantia) => {
                  const dias = garantia.daysRemaining ?? 0;
                  const porVencer = garantia.isValid && dias <= 30 && dias > 0;

                  return (
                    <TableRow key={garantia.id}>
                      <TableCell className="font-mono text-xs">{garantia.code}</TableCell>

                      <TableCell>
                        <p className="max-w-[220px] truncate text-sm font-medium">
                          {garantia.itemName}
                        </p>
                        <div className="flex flex-wrap items-center gap-2 pt-0.5">
                          {garantia.serialNumber && (
                            <span className="font-mono text-2xs text-muted-foreground">
                              {garantia.serialNumber}
                            </span>
                          )}
                          {garantia.condition && garantia.condition !== 'NEW' && (
                            <ConditionBadge condition={garantia.condition} />
                          )}
                        </div>
                      </TableCell>

                      <TableCell>
                        {garantia.customer ? (
                          <Link
                            to={`/clientes/${garantia.customer.id}`}
                            className="max-w-[160px] truncate text-sm underline-offset-4 hover:underline"
                          >
                            {garantia.customer.fullName}
                          </Link>
                        ) : (
                          <span className="text-xs text-muted-foreground">
                            Sin cliente registrado
                          </span>
                        )}
                      </TableCell>

                      <TableCell className="text-xs">
                        {garantia.order ? (
                          <Link
                            to={`/ordenes/${garantia.order.id}`}
                            className="font-mono underline-offset-4 hover:underline"
                          >
                            {garantia.order.orderNumber}
                          </Link>
                        ) : garantia.sale ? (
                          <span className="font-mono">{garantia.sale.saleNumber}</span>
                        ) : (
                          '—'
                        )}
                      </TableCell>

                      <TableCell>
                        <WarrantyStatusBadge
                          status={garantia.status}
                          label={garantia.statusLabel}
                        />
                        {garantia.voidReason && (
                          <p className="max-w-[180px] truncate pt-0.5 text-2xs text-muted-foreground">
                            {garantia.voidReason}
                          </p>
                        )}
                      </TableCell>

                      <TableCell>
                        {garantia.endsAt ? (
                          <>
                            <p className="text-sm">{formatDate(garantia.endsAt)}</p>
                            <p
                              className={cn(
                                'text-2xs',
                                porVencer
                                  ? 'font-medium text-amber-600 dark:text-amber-400'
                                  : 'text-muted-foreground',
                              )}
                            >
                              {garantia.isValid
                                ? `quedan ${dias} día(s)`
                                : `${garantia.months} ${garantia.months === 1 ? 'mes' : 'meses'}`}
                            </p>
                          </>
                        ) : (
                          <Badge variant="secondary">Sin cobertura</Badge>
                        )}
                      </TableCell>

                      <TableCell>
                        <div className="flex items-center justify-end gap-1">
                          {garantia.isValid && (
                            <ClaimDialog warranty={garantia} onDone={invalidar} />
                          )}

                          {garantia.status === 'ACTIVE' && (
                            <VoidDialog warranty={garantia} onDone={invalidar} />
                          )}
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
    </div>
  );
}

// =====================================================================

function ClaimDialog({ warranty, onDone }: { warranty: Warranty; onDone: () => void }) {
  const [abierto, setAbierto] = useState(false);
  const [nota, setNota] = useState('');

  const reclamar = useMutation({
    mutationFn: () => warrantiesApi.claim(warranty.id, nota.trim()),
    onSuccess: () => {
      toast.success('Reclamo registrado');
      setAbierto(false);
      setNota('');
      onDone();
    },
  });

  const valida = nota.trim().length >= 10;

  return (
    <Dialog open={abierto} onOpenChange={setAbierto}>
      <DialogTrigger asChild>
        <Button variant="ghost" size="icon-sm" aria-label="Registrar reclamo">
          <CheckCheck />
        </Button>
      </DialogTrigger>

      <DialogContent>
        <DialogHeader>
          <DialogTitle>Registrar un reclamo de garantía</DialogTitle>
          <DialogDescription>
            {warranty.itemName} · {warranty.code}
            {warranty.endsAt && ` · vigente hasta el ${formatDate(warranty.endsAt)}`}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-1.5">
          <Label htmlFor="nota-reclamo" required>
            Qué reclama el cliente y cómo se atendió
          </Label>
          <Textarea
            id="nota-reclamo"
            rows={3}
            autoFocus
            value={nota}
            onChange={(evento) => setNota(evento.target.value)}
            placeholder="Por ejemplo: la memoria presentó los mismos errores; se reemplazó por una unidad nueva."
            invalid={nota.length > 0 && !valida}
          />
          <p className="text-xs text-muted-foreground">
            Mínimo 10 caracteres. Queda en el registro de la garantía.
          </p>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => setAbierto(false)}>
            Cancelar
          </Button>
          <Button
            disabled={!valida}
            loading={reclamar.isPending}
            onClick={() => reclamar.mutate()}
          >
            Registrar reclamo
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function VoidDialog({ warranty, onDone }: { warranty: Warranty; onDone: () => void }) {
  const [abierto, setAbierto] = useState(false);
  const [motivo, setMotivo] = useState('');

  const anular = useMutation({
    mutationFn: () => warrantiesApi.void(warranty.id, motivo.trim()),
    onSuccess: () => {
      toast.success('Garantía anulada');
      setAbierto(false);
      setMotivo('');
      onDone();
    },
  });

  const valida = motivo.trim().length >= 10;

  return (
    <Dialog open={abierto} onOpenChange={setAbierto}>
      <DialogTrigger asChild>
        <Button
          variant="ghost"
          size="icon-sm"
          className="text-muted-foreground hover:text-destructive"
          aria-label="Anular garantía"
        >
          <Ban />
        </Button>
      </DialogTrigger>

      <DialogContent>
        <DialogHeader>
          <DialogTitle>Anular la garantía</DialogTitle>
          <DialogDescription>
            {warranty.itemName} · {warranty.code}. Al anularla, el cliente ya no podrá
            hacerla valer.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-1.5">
          <Label htmlFor="motivo-anulacion" required>
            Motivo de la anulación
          </Label>
          <Textarea
            id="motivo-anulacion"
            rows={3}
            autoFocus
            value={motivo}
            onChange={(evento) => setMotivo(evento.target.value)}
            placeholder="Por ejemplo: sello de garantía violado y señales de intervención por terceros."
            invalid={motivo.length > 0 && !valida}
          />
          <p className="text-xs leading-relaxed text-muted-foreground">
            El motivo se muestra cuando alguien consulte esta garantía, así que debe
            poder sostenerse ante el cliente.
          </p>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => setAbierto(false)}>
            Cancelar
          </Button>
          <Button
            variant="destructive"
            disabled={!valida}
            loading={anular.isPending}
            onClick={() => anular.mutate()}
          >
            Anular garantía
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
