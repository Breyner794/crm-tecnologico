import { useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Loader2, Package, PackagePlus, Search, Trash2 } from 'lucide-react';
import { toast } from 'sonner';

import { inventoryApi, ordersApi } from '@/api';
import { useAuthStore } from '@/stores/auth-store';
import { useDebouncedValue } from '@/hooks/use-debounced-value';
import { cn, formatMoney, PASO_PRECIO } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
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
 * Al agregar un artÃ­culo del inventario, el backend descuenta la
 * existencia y deja el movimiento en el kardex dentro de la misma
 * transacciÃ³n. Por eso aquÃ­ no hay que "sincronizar" nada: basta con
 * recargar la orden.
 */
export function OrderPartsSection({ order, onDone }: OrderPartsSectionProps) {
  const esAdmin = useAuthStore((estado) => estado.user?.role === 'ADMIN');
  const cerrada = order.status === 'DELIVERED' || order.status === 'CANCELLED';

  const quitar = useMutation({
    mutationFn: (partId: string) => ordersApi.removePart(order.id, partId),
    onSuccess: () => {
      toast.success('Componente retirado', {
        description: 'La existencia volviÃ³ al inventario.',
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
            Lo que se le puso al equipo. Cada componente lleva su propia garantÃ­a y se
            descuenta del inventario al registrarlo.
          </p>
        </div>

        {!cerrada && <AddPartDialog order={order} onDone={onDone} />}
      </CardHeader>

      <CardContent className="p-0">
        {order.parts.length === 0 ? (
          <EmptyState
            icon={Package}
            title="No se ha instalado ningÃºn componente"
            description={
              cerrada
                ? 'Esta orden se cerrÃ³ sin componentes: fue solo mano de obra.'
                : 'Si el trabajo requiere piezas, agrÃ©galas aquÃ­ para que se descuenten del inventario y queden con su garantÃ­a.'
            }
          />
        ) : (
          <>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Componente</TableHead>
                  <TableHead>CondiciÃ³n</TableHead>
                  <TableHead className="text-center">Cant.</TableHead>
                  <TableHead>GarantÃ­a</TableHead>
                  <TableHead className="text-right">Precio</TableHead>
                  <TableHead className="text-right">Importe</TableHead>
                  {!cerrada && <TableHead className="w-10" />}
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
                          {parte.warrantyMonths} {parte.warrantyMonths === 1 ? 'mes' : 'meses'}
                        </Badge>
                      ) : (
                        <Badge variant="secondary">Sin garantÃ­a</Badge>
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

                    {!cerrada && (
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
                          title="Â¿Retirar este componente?"
                          description={`Se quitarÃ¡ "${parte.description}" de la orden y las ${parte.quantity} unidad(es) volverÃ¡n al inventario.`}
                          confirmLabel="Retirar"
                          destructive
                          onConfirm={() => quitar.mutateAsync(parte.id).then(() => undefined)}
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
//  DiÃ¡logo para agregar un componente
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
  /** Componente que no estÃ¡ en el catÃ¡logo: se describe a mano. */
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
      toast.success(`Se registrÃ³ ${parte.description}`, {
        description: 'La existencia se descontÃ³ del inventario.',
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
    // Se precargan los valores del catÃ¡logo: lo habitual es aceptarlos.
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

  // El piso solo se conoce si el backend lo enviÃ³, lo que ocurre Ãºnicamente
  // para el administrador. Para el tÃ©cnico, la validaciÃ³n la hace el servidor.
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
            Busca el artÃ­culo por SKU o nombre. Al guardarlo se descuenta del inventario y
            queda con su garantÃ­a en la orden.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          {/* --- Selector de origen --- */}
          <div className="flex items-center justify-between rounded-md border p-3">
            <div className="space-y-0.5">
              <Label htmlFor="manual">Componente fuera del inventario</Label>
              <p className="text-xs text-muted-foreground">
                Para piezas que no se manejan en catÃ¡logo. No afecta las existencias.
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
                DescripciÃ³n del componente
              </Label>
              <Input
                id="descripcion-manual"
                value={descripcionManual}
                onChange={(evento) => setDescripcionManual(evento.target.value)}
                placeholder="Por ejemplo: flex de pantalla genÃ©rico 40 pines"
              />
            </div>
          ) : (
            <>
              {/* --- BÃºsqueda en el catÃ¡logo --- */}
              <div className="space-y-1.5">
                <Label htmlFor="buscar-componente">Buscar en el inventario</Label>

                <div className="relative">
                  <Search className="absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
                  <Input
                    id="buscar-componente"
                    value={busqueda}
                    onChange={(evento) => setBusqueda(evento.target.value)}
                    placeholder="SKU, nombre, marcaâ€¦"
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
                    No hay artÃ­culos que coincidan con Â«{busquedaRetrasada}Â». Si la pieza no
                    estÃ¡ en el catÃ¡logo, activa la opciÃ³n de componente fuera del inventario.
                  </p>
                )}

              {/* --- ArtÃ­culo elegido --- */}
              {seleccionado && (
                <div className="space-y-3 rounded-md border bg-muted/40 p-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium">{seleccionado.name}</p>
                      <p className="font-mono text-2xs text-muted-foreground">
                        {seleccionado.sku} Â· {seleccionado.availableQty} disponibles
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
                          <SelectItem value="DISTRIBUTOR">Venta a distribuidor</SelectItem>
                          {/* Los niveles mÃ­nimos son del administrador: son
                              el piso autorizado, no una lista de venta. */}
                          {esAdmin && (
                            <>
                              <SelectItem value="END_USER_MIN">
                                MÃ­nimo cliente final
                              </SelectItem>
                              <SelectItem value="DISTRIBUTOR_MIN">
                                MÃ­nimo distribuidor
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
                      <Input
                        id="precio-manual"
                        type="number"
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
                            ? `EstÃ¡ por debajo del mÃ­nimo autorizado (${formatMoney(piso, seleccionado.currency)}). Como administrador puedes autorizarlo; quedarÃ¡ en la auditorÃ­a.`
                            : `El mÃ­nimo autorizado para este nivel es ${formatMoney(piso, seleccionado.currency)}. Un administrador debe autorizar un precio menor.`}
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
                <Input
                  id="cantidad"
                  type="number"
                  min="1"
                  value={cantidad}
                  onChange={(evento) => setCantidad(Math.max(1, Number(evento.target.value)))}
                  invalid={sinExistencia}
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
                  <Input
                    id="precio-libre"
                    type="number"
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
                <Label htmlFor="meses-garantia">Meses de garantÃ­a</Label>
                <Input
                  id="meses-garantia"
                  type="number"
                  min="0"
                  max="240"
                  value={meses}
                  onChange={(evento) =>
                    setMeses(evento.target.value === '' ? '' : Number(evento.target.value))
                  }
                  disabled={!conGarantia}
                />
              </div>
            </div>
          )}

          {(seleccionado || manual) && (
            <div className="flex items-start justify-between gap-4 rounded-md border p-3">
              <div className="space-y-0.5">
                <Label htmlFor="con-garantia">Este componente tiene garantÃ­a</Label>
                <p className="text-xs leading-relaxed text-muted-foreground">
                  {conGarantia
                    ? 'Se emitirÃ¡ un registro de garantÃ­a al completar la orden.'
                    : 'Queda constancia de que se entregÃ³ sin garantÃ­a. Ãštil en piezas de segunda mano.'}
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
                {cantidad} Ã— {formatMoney(precioEfectivo, order.currency)}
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
