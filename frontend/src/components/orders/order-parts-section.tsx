import { useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Info, Loader2, Package, PackagePlus, Search, Trash2 } from 'lucide-react';
import { toast } from 'sonner';

import { inventoryApi, ordersApi } from '@/api';
import { useAuthStore } from '@/stores/auth-store';
import { useDebouncedValue } from '@/hooks/use-debounced-value';
import { cn, formatMoney, PASO_PRECIO } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input, MoneyInput, NumberInput } from '@/components/ui/input';
import { Label, Separator, Switch } from '@/components/ui/primitives';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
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
import { ConditionBadge, ETIQUETAS_NIVEL_PRECIO } from '@/components/shared/status-badge';
import { EmptyState } from '@/components/shared/empty-state';
import { ConfirmDialog } from '@/components/shared/confirm-dialog';
import type { InventoryItem, PriceTier, ServiceOrder } from '@/types';

interface OrderPartsSectionProps {
  order: ServiceOrder;
  onDone: () => void;
}

/**
 * Componentes instalados en la orden.
 *
 * Al agregar un artículo del inventario, el backend descuenta la
 * existencia y deja el movimiento en el kardex dentro de la misma
 * transacción. Por eso aquí no hay que "sincronizar" nada: basta con
 * recargar la orden.
 */
export function OrderPartsSection({ order, onDone }: OrderPartsSectionProps) {
  const esAdmin = useAuthStore((estado) => estado.user?.role === 'ADMIN');
  const cerrada = order.status === 'DELIVERED' || order.status === 'CANCELLED';

  // Completada no es lo mismo que cerrada: la orden sigue viva hasta
  // que se entregue, pero sus garantías ya se emitieron y tocar los
  // componentes ahora las dejaría describiendo algo que el equipo no
  // lleva. El servidor lo rechaza igual; esto solo evita el viaje.
  const completada = order.status === 'COMPLETED';
  const bloqueada = cerrada || completada;

  const quitar = useMutation({
    mutationFn: (partId: string) => ordersApi.removePart(order.id, partId),
    onSuccess: () => {
      toast.success('Componente retirado', {
        description: 'La existencia volvió al inventario.',
      });
      onDone();
    },
  });

  const totalComponentes = order.parts.reduce((acc, parte) => acc + parte.lineTotal, 0);

  return (
    <Card>
      <CardHeader className="flex-row items-start justify-between gap-3 pb-3">
        <div className="space-y-1">
          <CardTitle>Componentes instalados</CardTitle>
          <p className="text-xs leading-relaxed text-muted-foreground">
            Lo que se le puso al equipo. Cada componente lleva su propia garantía y se
            descuenta del inventario al registrarlo.
          </p>
        </div>

        {/*
          El botón se queda a la vista, apagado, en vez de desaparecer:
          si no está, quien venía a agregar una pieza no sabe si le
          falta un permiso, si la orden no admite piezas o si la
          pantalla falló. El motivo va en la franja de abajo.
        */}
        {bloqueada ? (
          <Button size="sm" disabled className="shrink-0">
            <PackagePlus />
            Agregar componente
          </Button>
        ) : (
          <AddPartDialog order={order} onDone={onDone} />
        )}
      </CardHeader>

      {bloqueada && (
        <div className="mx-6 mb-4 flex items-start gap-2 rounded-md border border-dashed bg-muted/40 px-3 py-2">
          <Info className="mt-px size-3.5 shrink-0 text-muted-foreground" />
          <p className="text-xs leading-snug text-muted-foreground">
            {completada
              ? 'Las garantías de esta orden ya se emitieron, así que los componentes quedaron fijos. Para agregar o quitar alguno, devuelve la orden a reparación con «Cambiar estado».'
              : 'La orden está cerrada. El trabajo que venga después se registra en una orden nueva, para no alterar lo ya facturado.'}
          </p>
        </div>
      )}

      <CardContent className="p-0">
        {order.parts.length === 0 ? (
          <EmptyState
            icon={Package}
            title="No se ha instalado ningún componente"
            description={
              bloqueada
                ? 'Esta orden se cerró sin componentes: fue solo mano de obra.'
                : 'Si el trabajo requiere piezas, agrégalas aquí para que se descuenten del inventario y queden con su garantía.'
            }
          />
        ) : (
          <>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Componente</TableHead>
                  <TableHead>Condición</TableHead>
                  <TableHead className="text-center">Cant.</TableHead>
                  <TableHead>Garantía</TableHead>
                  <TableHead className="text-right">Precio</TableHead>
                  <TableHead className="text-right">Importe</TableHead>
                  {!bloqueada && <TableHead className="w-10" />}
                </TableRow>
              </TableHeader>

              <TableBody>
                {order.parts.map((parte) => (
                  <TableRow key={parte.id}>
                    <TableCell>
                      <p className="text-sm font-medium">{parte.description}</p>
                      <div className="flex flex-wrap items-center gap-2 pt-0.5">
                        {parte.sku && (
                          <span className="font-mono text-2xs text-muted-foreground">
                            {parte.sku}
                          </span>
                        )}
                        {parte.serialNumber && (
                          <span className="font-mono text-2xs text-muted-foreground">
                            Serie {parte.serialNumber}
                          </span>
                        )}
                        <Badge variant="muted">
                          {ETIQUETAS_NIVEL_PRECIO[parte.priceTier]}
                        </Badge>
                      </div>
                    </TableCell>

                    <TableCell>
                      <ConditionBadge condition={parte.condition} />
                    </TableCell>

                    <TableCell className="text-center tabular-nums">
                      {parte.quantity}
                    </TableCell>

                    <TableCell>
                      {parte.hasWarranty && parte.warrantyMonths > 0 ? (
                        <Badge variant="success">
                          {parte.warrantyMonths}{' '}
                          {parte.warrantyMonths === 1 ? 'mes' : 'meses'}
                        </Badge>
                      ) : (
                        <Badge variant="secondary">Sin garantía</Badge>
                      )}
                      {parte.warrantyNote && (
                        <p className="pt-1 text-2xs text-muted-foreground">
                          {parte.warrantyNote}
                        </p>
                      )}
                    </TableCell>

                    <TableCell className="money text-sm">
                      {formatMoney(parte.unitPrice, order.currency)}
                      {/* El costo interno solo lo ve el administrador. */}
                      {esAdmin && parte.unitCost !== undefined && (
                        <p className="text-2xs font-normal text-muted-foreground">
                          costo {formatMoney(parte.unitCost, order.currency)}
                        </p>
                      )}
                    </TableCell>

                    <TableCell className="money text-sm font-medium">
                      {formatMoney(parte.lineTotal, order.currency)}
                    </TableCell>

                    {!bloqueada && (
                      <TableCell>
                        <ConfirmDialog
                          trigger={
                            <Button
                              variant="ghost"
                              size="icon-sm"
                              className="text-muted-foreground hover:text-destructive"
                              aria-label="Retirar componente"
                            >
                              <Trash2 />
                            </Button>
                          }
                          title="¿Retirar este componente?"
                          description={`Se quitará "${parte.description}" de la orden y las ${parte.quantity} unidad(es) volverán al inventario.`}
                          confirmLabel="Retirar"
                          destructive
                          onConfirm={() =>
                            quitar.mutateAsync(parte.id).then(() => undefined)
                          }
                        />
                      </TableCell>
                    )}
                  </TableRow>
                ))}
              </TableBody>
            </Table>

            <div className="flex items-center justify-between border-t px-4 py-3">
              <span className="text-sm text-muted-foreground">
                {order.parts.length} componente(s)
              </span>
              <span className="font-mono text-sm font-semibold tabular-nums">
                {formatMoney(totalComponentes, order.currency)}
              </span>
            </div>
          </>
        )}
      </CardContent>
    </Card>
  );
}

// =====================================================================
//  Diálogo para agregar un componente
// =====================================================================

function AddPartDialog({ order, onDone }: OrderPartsSectionProps) {
  const esAdmin = useAuthStore((estado) => estado.user?.role === 'ADMIN');

  const [abierto, setAbierto] = useState(false);
  const [busqueda, setBusqueda] = useState('');
  const [seleccionado, setSeleccionado] = useState<InventoryItem | null>(null);
  const [cantidad, setCantidad] = useState(1);
  const [nivel, setNivel] = useState<PriceTier>('END_USER');
  const [precioManual, setPrecioManual] = useState('');
  const [serie, setSerie] = useState('');
  const [conGarantia, setConGarantia] = useState(true);
  const [meses, setMeses] = useState<number | ''>('');
  /** Componente que no está en el catálogo: se describe a mano. */
  const [manual, setManual] = useState(false);
  const [descripcionManual, setDescripcionManual] = useState('');

  const busquedaRetrasada = useDebouncedValue(busqueda, 300);

  const { data: resultados, isFetching } = useQuery({
    queryKey: ['inventory-lookup', busquedaRetrasada],
    queryFn: () => inventoryApi.lookup(busquedaRetrasada, 10),
    enabled: abierto && !manual && busquedaRetrasada.trim().length >= 2,
  });

  const agregar = useMutation({
    mutationFn: () =>
      ordersApi.addPart(order.id, {
        inventoryItemId: manual ? undefined : seleccionado?.id,
        description: manual ? descripcionManual : undefined,
        quantity: cantidad,
        priceTier: manual ? undefined : nivel,
        unitPrice: precioManual ? Number(precioManual) : undefined,
        serialNumber: serie || undefined,
        hasWarranty: conGarantia,
        warrantyMonths: meses === '' ? undefined : Number(meses),
      }),
    onSuccess: (parte) => {
      toast.success(`Se registró ${parte.description}`, {
        description: 'La existencia se descontó del inventario.',
      });
      reiniciar();
      setAbierto(false);
      onDone();
    },
  });

  const reiniciar = () => {
    setBusqueda('');
    setSeleccionado(null);
    setCantidad(1);
    setNivel('END_USER');
    setPrecioManual('');
    setSerie('');
    setConGarantia(true);
    setMeses('');
    setManual(false);
    setDescripcionManual('');
  };

  const elegir = (articulo: InventoryItem) => {
    setSeleccionado(articulo);
    // Se precargan los valores del catálogo: lo habitual es aceptarlos.
    setMeses(articulo.warrantyMonths);
    setConGarantia(articulo.hasWarranty);
    setPrecioManual('');
  };

  const precioLista = seleccionado
    ? nivel === 'DISTRIBUTOR'
      ? seleccionado.priceDistributor
      : nivel === 'DISTRIBUTOR_MIN'
        ? (seleccionado.priceDistributorMin ?? seleccionado.priceDistributor)
        : nivel === 'END_USER_MIN'
          ? (seleccionado.priceEndUserMin ?? seleccionado.priceEndUser)
          : seleccionado.priceEndUser
    : 0;

  const precioEfectivo = precioManual ? Number(precioManual) : precioLista;

  // El piso solo se conoce si el backend lo envió, lo que ocurre únicamente
  // para el administrador. Para el técnico, la validación la hace el servidor.
  const piso =
    nivel === 'DISTRIBUTOR' || nivel === 'DISTRIBUTOR_MIN'
      ? seleccionado?.priceDistributorMin
      : seleccionado?.priceEndUserMin;

  const bajoElPiso =
    piso !== undefined && precioManual !== '' && Number(precioManual) < piso;

  const sinExistencia =
    !manual && seleccionado ? seleccionado.availableQty < cantidad : false;

  const puedeAgregar = manual
    ? descripcionManual.trim().length >= 3 && precioManual !== ''
    : Boolean(seleccionado) && !sinExistencia && (!bajoElPiso || esAdmin);

  return (
    <Dialog
      open={abierto}
      onOpenChange={(valor) => {
        setAbierto(valor);
        if (!valor) reiniciar();
      }}
    >
      <DialogTrigger asChild>
        <Button size="sm">
          <PackagePlus />
          Agregar componente
        </Button>
      </DialogTrigger>

      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>Registrar un componente instalado</DialogTitle>
          <DialogDescription>
            Busca el artículo por SKU o nombre. Al guardarlo se descuenta del inventario y
            queda con su garantía en la orden.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          {/* --- Selector de origen --- */}
          <div className="flex items-center justify-between rounded-md border p-3">
            <div className="space-y-0.5">
              <Label htmlFor="manual">Componente fuera del inventario</Label>
              <p className="text-xs text-muted-foreground">
                Para piezas que no se manejan en catálogo. No afecta las existencias.
              </p>
            </div>
            <Switch
              id="manual"
              checked={manual}
              onCheckedChange={(valor) => {
                setManual(valor);
                setSeleccionado(null);
              }}
            />
          </div>

          {manual ? (
            <div className="space-y-1.5">
              <Label htmlFor="descripcion-manual" required>
                Descripción del componente
              </Label>
              <Input
                id="descripcion-manual"
                value={descripcionManual}
                onChange={(evento) => setDescripcionManual(evento.target.value)}
                placeholder="Por ejemplo: flex de pantalla genérico 40 pines"
              />
            </div>
          ) : (
            <>
              {/* --- Búsqueda en el catálogo --- */}
              <div className="space-y-1.5">
                <Label htmlFor="buscar-componente">Buscar en el inventario</Label>

                <div className="relative">
                  <Search className="absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
                  <Input
                    id="buscar-componente"
                    value={busqueda}
                    onChange={(evento) => setBusqueda(evento.target.value)}
                    placeholder="SKU, nombre, marca…"
                    className="pl-8 pr-9"
                    autoFocus
                  />
                  {isFetching && (
                    <Loader2 className="absolute right-3 top-1/2 size-3.5 -translate-y-1/2 animate-spin text-muted-foreground" />
                  )}
                </div>
              </div>

              {resultados && resultados.length > 0 && !seleccionado && (
                <div className="max-h-56 space-y-1 overflow-y-auto rounded-md border p-1">
                  {resultados.map((articulo) => (
                    <button
                      key={articulo.id}
                      type="button"
                      onClick={() => elegir(articulo)}
                      className="flex w-full items-center gap-3 rounded-md p-2 text-left transition-colors hover:bg-accent"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium">{articulo.name}</p>
                        <p className="font-mono text-2xs text-muted-foreground">
                          {articulo.sku}
                        </p>
                      </div>

                      <ConditionBadge
                        condition={articulo.condition}
                        label={articulo.conditionLabel}
                      />

                      <Badge
                        variant={articulo.availableQty > 0 ? 'muted' : 'destructive'}
                        className="shrink-0"
                      >
                        {articulo.availableQty} disp.
                      </Badge>
                    </button>
                  ))}
                </div>
              )}

              {busquedaRetrasada.length >= 2 &&
                resultados?.length === 0 &&
                !seleccionado && (
                  <p className="rounded-md bg-muted/60 p-3 text-sm text-muted-foreground">
                    No hay artículos que coincidan con «{busquedaRetrasada}». Si la pieza
                    no está en el catálogo, activa la opción de componente fuera del
                    inventario.
                  </p>
                )}

              {/* --- Artículo elegido --- */}
              {seleccionado && (
                <div className="space-y-3 rounded-md border bg-muted/40 p-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium">{seleccionado.name}</p>
                      <p className="font-mono text-2xs text-muted-foreground">
                        {seleccionado.sku} · {seleccionado.availableQty} disponibles
                      </p>
                    </div>

                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => setSeleccionado(null)}
                      className="shrink-0 text-xs"
                    >
                      Cambiar
                    </Button>
                  </div>

                  <Separator />

                  <div className="grid gap-3 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <Label htmlFor="nivel-precio">Nivel de precio</Label>
                      <Select
                        value={nivel}
                        onValueChange={(valor) => setNivel(valor as PriceTier)}
                      >
                        <SelectTrigger id="nivel-precio">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="END_USER">Venta a cliente final</SelectItem>
                          <SelectItem value="DISTRIBUTOR">
                            Venta a distribuidor
                          </SelectItem>
                          {/* Los niveles mínimos son del administrador: son
                              el piso autorizado, no una lista de venta. */}
                          {esAdmin && (
                            <>
                              <SelectItem value="END_USER_MIN">
                                Mínimo cliente final
                              </SelectItem>
                              <SelectItem value="DISTRIBUTOR_MIN">
                                Mínimo distribuidor
                              </SelectItem>
                            </>
                          )}
                        </SelectContent>
                      </Select>
                      <p className="text-xs text-muted-foreground">
                        Precio de lista: {formatMoney(precioLista, seleccionado.currency)}
                      </p>
                    </div>

                    <div className="space-y-1.5">
                      <Label htmlFor="precio-manual">Precio a cobrar (opcional)</Label>
                      <MoneyInput
                        id="precio-manual"
                        step={PASO_PRECIO}
                        min="0"
                        value={precioManual}
                        onChange={(evento) => setPrecioManual(evento.target.value)}
                        placeholder={precioLista.toFixed(2)}
                        invalid={bajoElPiso && !esAdmin}
                      />

                      {bajoElPiso && piso !== undefined && (
                        <p
                          className={cn(
                            'text-xs leading-relaxed',
                            esAdmin
                              ? 'text-amber-600 dark:text-amber-400'
                              : 'text-destructive',
                          )}
                        >
                          {esAdmin
                            ? `Está por debajo del mínimo autorizado (${formatMoney(piso, seleccionado.currency)}). Como administrador puedes autorizarlo; quedará en la auditoría.`
                            : `El mínimo autorizado para este nivel es ${formatMoney(piso, seleccionado.currency)}. Un administrador debe autorizar un precio menor.`}
                        </p>
                      )}
                    </div>
                  </div>
                </div>
              )}
            </>
          )}

          {/* --- Datos comunes --- */}
          {(seleccionado || manual) && (
            <div className="grid gap-3 sm:grid-cols-3">
              <div className="space-y-1.5">
                <Label htmlFor="cantidad" required>
                  Cantidad
                </Label>
                <NumberInput
                  id="cantidad"
                  min="1"
                  value={cantidad}
                  onChange={(evento) =>
                    setCantidad(Math.max(1, Number(evento.target.value)))
                  }
                  invalid={sinExistencia}
                  suffix="unidades"
                />
                {sinExistencia && seleccionado && (
                  <p className="text-xs text-destructive">
                    Solo hay {seleccionado.availableQty} disponibles.
                  </p>
                )}
              </div>

              {manual && (
                <div className="space-y-1.5">
                  <Label htmlFor="precio-libre" required>
                    Precio unitario
                  </Label>
                  <MoneyInput
                    id="precio-libre"
                    step={PASO_PRECIO}
                    min="0"
                    value={precioManual}
                    onChange={(evento) => setPrecioManual(evento.target.value)}
                  />
                </div>
              )}

              <div className="space-y-1.5">
                <Label htmlFor="serie-componente">Serie instalada (opcional)</Label>
                <Input
                  id="serie-componente"
                  value={serie}
                  onChange={(evento) => setSerie(evento.target.value.toUpperCase())}
                  placeholder="Si la pieza tiene serie"
                  className="font-mono"
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="meses-garantia">Garantía del componente</Label>
                <NumberInput
                  id="meses-garantia"
                  min="0"
                  max="240"
                  value={meses}
                  onChange={(evento) =>
                    setMeses(
                      evento.target.value === '' ? '' : Number(evento.target.value),
                    )
                  }
                  disabled={!conGarantia}
                  suffix="meses"
                />
              </div>
            </div>
          )}

          {(seleccionado || manual) && (
            <div className="flex items-start justify-between gap-4 rounded-md border p-3">
              <div className="space-y-0.5">
                <Label htmlFor="con-garantia">Este componente tiene garantía</Label>
                <p className="text-xs leading-relaxed text-muted-foreground">
                  {conGarantia
                    ? 'Se emitirá un registro de garantía al completar la orden.'
                    : 'Queda constancia de que se entregó sin garantía. Útil en piezas de segunda mano.'}
                </p>
              </div>

              <Switch
                id="con-garantia"
                checked={conGarantia}
                onCheckedChange={(valor) => {
                  setConGarantia(valor);
                  if (!valor) setMeses(0);
                }}
              />
            </div>
          )}

          {/* --- Importe resultante --- */}
          {(seleccionado || manual) && precioEfectivo > 0 && (
            <div className="flex items-center justify-between rounded-md bg-primary/5 px-3 py-2.5">
              <span className="text-sm text-muted-foreground">
                {cantidad} × {formatMoney(precioEfectivo, order.currency)}
              </span>
              <span className="font-mono text-base font-semibold tabular-nums">
                {formatMoney(precioEfectivo * cantidad, order.currency)}
              </span>
            </div>
          )}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => setAbierto(false)}>
            Cancelar
          </Button>
          <Button
            disabled={!puedeAgregar}
            loading={agregar.isPending}
            onClick={() => agregar.mutate()}
          >
            Registrar componente
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
