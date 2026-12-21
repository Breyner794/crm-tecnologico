import { useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import {
  Info,
  Loader2,
  Lock,
  Package,
  PackagePlus,
  Replace,
  Search,
  Trash2,
} from 'lucide-react';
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
import type { InventoryItem, OrderPart, PriceTier, ServiceOrder } from '@/types';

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
  const cerrada = order.status === 'DELIVERED' || order.status === 'CANCELLED';

  // Completada no es lo mismo que cerrada: la orden sigue viva hasta
  // que se entregue, pero sus garantías ya se emitieron y tocar los
  // componentes ahora las dejaría describiendo algo que el equipo no
  // lleva. El servidor lo rechaza igual; esto solo evita el viaje.
  const completada = order.status === 'COMPLETED';
  const bloqueada = cerrada || completada;

  // Tras una garantía, lo instalado en la entrega original es historial:
  // no se agrega, quita ni edita. Los cambios van en «reemplazos».
  const conGarantias = order.warrantyCases.length > 0;
  const instalados = order.parts.filter((parte) => !parte.warrantyCaseId);
  const reemplazos = order.parts.filter((parte) => parte.warrantyCaseId);
  const historial = bloqueada || conGarantias;

  const quitar = useQuitarComponente(order, onDone);

  const totalComponentes = instalados.reduce((acc, parte) => acc + parte.lineTotal, 0);

  /** Garantía en la que se reemplazó cada componente instalado. */
  const reemplazadoEn = new Map<string, number>();
  for (const pieza of reemplazos) {
    if (!pieza.replacesPartId) continue;
    const caso = order.warrantyCases.find((c) => c.id === pieza.warrantyCaseId);
    if (caso) reemplazadoEn.set(pieza.replacesPartId, caso.sequence);
  }

  return (
    <div className="space-y-4">
      {conGarantias && <WarrantyPartsCard order={order} onDone={onDone} />}

      <Card>
        <CardHeader className="flex-row items-start justify-between gap-3 pb-3">
          <div className="space-y-1">
            <CardTitle className="flex items-center gap-2">
              {conGarantias && <Lock className="size-4 text-muted-foreground" />}
              Componentes instalados
            </CardTitle>
            <p className="text-xs leading-relaxed text-muted-foreground">
              {conGarantias
                ? 'Lo que llevó el equipo en la entrega original. Es historial: no se agrega, quita ni edita.'
                : 'Lo que se le puso al equipo. Cada componente lleva su propia garantía y se descuenta del inventario al registrarlo.'}
            </p>
          </div>

          {/*
            El botón se queda a la vista, apagado, en vez de desaparecer:
            si no está, quien venía a agregar una pieza no sabe si le
            falta un permiso, si la orden no admite piezas o si la
            pantalla falló. El motivo va en la franja de abajo.
          */}
          {historial ? (
            <Button size="sm" disabled className="shrink-0">
              <PackagePlus />
              Agregar componente
            </Button>
          ) : (
            <AddPartDialog order={order} onDone={onDone} />
          )}
        </CardHeader>

        {historial && (
          <div className="mx-6 mb-4 flex items-start gap-2 rounded-md border border-dashed bg-muted/40 px-3 py-2">
            <Info className="mt-px size-3.5 shrink-0 text-muted-foreground" />
            <p className="text-xs leading-snug text-muted-foreground">
              {conGarantias
                ? 'La orden ya se entregó y se reabrió por garantía. Si hay que cambiar una pieza, regístrala en «Componentes de reemplazo» indicando cuál sustituye.'
                : completada
                  ? 'Las garantías de esta orden ya se emitieron, así que los componentes quedaron fijos. Para agregar o quitar alguno, devuelve la orden a reparación con «Cambiar estado».'
                  : 'La orden está cerrada. Si el equipo vuelve con una falla cubierta, se reabre con el botón «Garantía».'}
            </p>
          </div>
        )}

        <CardContent className="p-0">
          {instalados.length === 0 ? (
            <EmptyState
              icon={Package}
              title="No se ha instalado ningún componente"
              description={
                historial
                  ? 'Esta orden se cerró sin componentes: fue solo mano de obra.'
                  : 'Si el trabajo requiere piezas, agrégalas aquí para que se descuenten del inventario y queden con su garantía.'
              }
            />
          ) : (
            <>
              <PartsTable
                order={order}
                parts={instalados}
                puedeQuitar={() => !historial}
                onQuitar={(id) => quitar.mutateAsync(id).then(() => undefined)}
                extra={(parte) =>
                  reemplazadoEn.has(parte.id) ? (
                    <Badge className="gap-1 border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300">
                      <Replace className="size-3" />
                      Reemplazado en garantía #{reemplazadoEn.get(parte.id)}
                    </Badge>
                  ) : null
                }
              />

              <div className="flex items-center justify-between border-t px-4 py-3">
                <span className="text-sm text-muted-foreground">
                  {instalados.length} componente(s)
                </span>
                <span className="font-mono text-sm font-semibold tabular-nums">
                  {formatMoney(totalComponentes, order.currency)}
                </span>
              </div>
            </>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

function useQuitarComponente(order: ServiceOrder, onDone: () => void) {
  return useMutation({
    mutationFn: (partId: string) => ordersApi.removePart(order.id, partId),
    onSuccess: () => {
      toast.success('Componente retirado', {
        description: 'La existencia volvió al inventario.',
      });
      onDone();
    },
  });
}

// =====================================================================
//  Componentes de reemplazo (garantía)
// =====================================================================

/**
 * Piezas puestas durante las garantías. Cada una puede señalar qué
 * componente instalado sustituye —si se cambió completo— o ninguno, si
 * se agregó algo sin retirar lo que había. No se cobran al cliente.
 */
function WarrantyPartsCard({ order, onDone }: OrderPartsSectionProps) {
  const garantiaActiva =
    order.warrantyCases.find((caso) => caso.id === order.activeWarrantyCaseId) ?? null;
  const reemplazos = order.parts.filter((parte) => parte.warrantyCaseId);
  const totalExcedente = reemplazos.reduce((acc, parte) => acc + parte.lineTotal, 0);

  // En garantía también rige: completada, las piezas quedan fijas.
  const puedeAgregar = Boolean(garantiaActiva) && order.status !== 'COMPLETED';

  const quitar = useQuitarComponente(order, onDone);

  const porId = new Map(order.parts.map((parte) => [parte.id, parte]));
  const numeroDe = new Map(order.warrantyCases.map((caso) => [caso.id, caso.sequence]));

  return (
    <Card className="overflow-hidden border-amber-500/40">

      <CardHeader className="flex-row items-start justify-between gap-3 pb-3">
        <div className="space-y-1">
          <CardTitle className="flex items-center gap-2">
            <Replace className="size-4 text-amber-600 dark:text-amber-400" />
            Componentes de reemplazo
          </CardTitle>
          <p className="text-xs leading-relaxed text-muted-foreground">
            Piezas puestas en la garantía. Indica cuál de los componentes instalados
            sustituyen, si fue un cambio. Se descuentan del inventario; al cliente solo se
            le cobra el excedente si eligió una pieza más costosa.
          </p>
        </div>

        {puedeAgregar && garantiaActiva ? (
          <AddPartDialog
            order={order}
            onDone={onDone}
            garantia={{
              sequence: garantiaActiva.sequence,
              // Lo que se puede sustituir: todo lo que no se puso en esta
              // misma garantía y aún no tiene reemplazo en ella.
              candidatos: order.parts.filter(
                (parte) =>
                  parte.warrantyCaseId !== garantiaActiva.id &&
                  !order.parts.some(
                    (otra) =>
                      otra.replacesPartId === parte.id &&
                      otra.warrantyCaseId === garantiaActiva.id,
                  ),
              ),
            }}
          />
        ) : (
          <Button size="sm" disabled className="shrink-0">
            <PackagePlus />
            Agregar reemplazo
          </Button>
        )}
      </CardHeader>

      {!puedeAgregar && (
        <div className="mx-6 mb-4 flex items-start gap-2 rounded-md border border-dashed bg-muted/40 px-3 py-2">
          <Info className="mt-px size-3.5 shrink-0 text-muted-foreground" />
          <p className="text-xs leading-snug text-muted-foreground">
            {garantiaActiva
              ? 'La garantía ya está completada: sus piezas quedaron fijas. Para cambiarlas, devuélvela a reparación con «Cambiar estado».'
              : 'No hay una garantía en curso. Las piezas de garantías ya entregadas quedan como historial.'}
          </p>
        </div>
      )}

      <CardContent className="p-0">
        {reemplazos.length === 0 ? (
          <EmptyState
            icon={Replace}
            title="Sin reemplazos"
            description={
              garantiaActiva
                ? 'Si la garantía requiere cambiar una pieza, regístrala aquí. Si se reparó sin cambiar nada, déjalo vacío.'
                : 'En la garantía no se cambió ningún componente.'
            }
          />
        ) : (
          <PartsTable
            order={order}
            parts={reemplazos}
            puedeQuitar={(parte) =>
              puedeAgregar && parte.warrantyCaseId === garantiaActiva?.id
            }
            onQuitar={(id) => quitar.mutateAsync(id).then(() => undefined)}
            extra={(parte) => {
              const original = parte.replacesPartId
                ? porId.get(parte.replacesPartId)
                : undefined;
              return (
                <>
                  <Badge className="border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300">
                    Garantía #{numeroDe.get(parte.warrantyCaseId!)}
                  </Badge>
                  <span className="text-2xs text-muted-foreground">
                    {original ? (
                      <>
                        Sustituye a{' '}
                        <span className="font-medium text-foreground line-through decoration-amber-500/70">
                          {original.description}
                        </span>
                      </>
                    ) : (
                      'Pieza adicional, no sustituye a otra'
                    )}
                  </span>
                </>
              );
            }}
          />
        )}

        {totalExcedente > 0 && (
          <div className="flex items-center justify-between border-t px-4 py-3">
            <span className="text-sm text-muted-foreground">
              Excedente a cobrar al cliente
            </span>
            <span className="font-mono text-sm font-semibold tabular-nums text-amber-700 dark:text-amber-300">
              {formatMoney(totalExcedente, order.currency)}
            </span>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

// =====================================================================
//  Tabla de componentes
// =====================================================================

function PartsTable({
  order,
  parts,
  puedeQuitar,
  onQuitar,
  extra,
}: {
  order: ServiceOrder;
  parts: OrderPart[];
  puedeQuitar: (parte: OrderPart) => boolean;
  onQuitar: (partId: string) => Promise<void>;
  extra?: (parte: OrderPart) => React.ReactNode;
}) {
  const esAdmin = useAuthStore((estado) => estado.user?.role === 'ADMIN');
  const columnaQuitar = parts.some(puedeQuitar);

  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>Componente</TableHead>
          <TableHead>Condición</TableHead>
          <TableHead className="text-center">Cant.</TableHead>
          <TableHead>Garantía</TableHead>
          <TableHead className="text-right">Precio</TableHead>
          <TableHead className="text-right">Importe</TableHead>
          {columnaQuitar && <TableHead className="w-10" />}
        </TableRow>
      </TableHeader>

      <TableBody>
        {parts.map((parte) => (
          <TableRow key={parte.id}>
            <TableCell className="min-w-[240px]">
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
                {!parte.warrantyCaseId && (
                  <Badge variant="muted">{ETIQUETAS_NIVEL_PRECIO[parte.priceTier]}</Badge>
                )}
                {extra?.(parte)}
              </div>
            </TableCell>

            <TableCell>
              <ConditionBadge condition={parte.condition} />
            </TableCell>

            <TableCell className="text-center tabular-nums">{parte.quantity}</TableCell>

            <TableCell className="whitespace-nowrap">
              {parte.hasWarranty && parte.warrantyMonths > 0 ? (
                <Badge variant="success">
                  {parte.warrantyMonths} {parte.warrantyMonths === 1 ? 'mes' : 'meses'}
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

            <TableCell className="money whitespace-nowrap text-sm">
              {parte.warrantyCaseId && parte.unitPrice === 0 ? (
                <span className="text-xs text-muted-foreground">Sin cargo</span>
              ) : (
                formatMoney(parte.unitPrice, order.currency)
              )}
              {/* El costo interno solo lo ve el administrador. */}
              {esAdmin && parte.unitCost !== undefined && (
                <p className="text-2xs font-normal text-muted-foreground">
                  costo {formatMoney(parte.unitCost, order.currency)}
                </p>
              )}
            </TableCell>

            <TableCell className="money whitespace-nowrap text-sm font-medium">
              {formatMoney(parte.lineTotal, order.currency)}
            </TableCell>

            {columnaQuitar && (
              <TableCell>
                {puedeQuitar(parte) && (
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
                    onConfirm={() => onQuitar(parte.id)}
                  />
                )}
              </TableCell>
            )}
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

// =====================================================================
//  Diálogo para agregar un componente
// =====================================================================

interface AddPartDialogProps extends OrderPartsSectionProps {
  /** Modo garantía: la pieza es un reemplazo sin cargo para el cliente. */
  garantia?: { sequence: number; candidatos: OrderPart[] };
}

/** Valor del selector cuando la pieza no sustituye a ninguna. */
const SIN_REEMPLAZO = 'ninguno';

function AddPartDialog({ order, onDone, garantia }: AddPartDialogProps) {
  const esAdmin = useAuthStore((estado) => estado.user?.role === 'ADMIN');
  const enGarantia = Boolean(garantia);
  const [reemplazaA, setReemplazaA] = useState<string>(SIN_REEMPLAZO);
  /** En garantía: lo que el cliente paga de más por unidad (vacío = sin cargo). */
  const [excedente, setExcedente] = useState('');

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
        unitPrice: enGarantia
          ? Number(excedente || 0)
          : precioManual
            ? Number(precioManual)
            : undefined,
        serialNumber: serie || undefined,
        hasWarranty: conGarantia,
        warrantyMonths: meses === '' ? undefined : Number(meses),
        replacesPartId:
          enGarantia && reemplazaA !== SIN_REEMPLAZO ? reemplazaA : undefined,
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
    setReemplazaA(SIN_REEMPLAZO);
    setExcedente('');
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

  // Excedente sugerido: si el cliente pasa a una pieza más cara que la que
  // pagó, la diferencia por unidad. Es solo una guía; el valor final se edita.
  const piezaOriginal =
    garantia && reemplazaA !== SIN_REEMPLAZO
      ? garantia.candidatos.find((parte) => parte.id === reemplazaA)
      : undefined;
  const diferenciaSugerida =
    piezaOriginal && seleccionado
      ? Math.max(0, precioLista - piezaOriginal.unitPrice)
      : null;
  const excedenteUnitario = Number(excedente || 0);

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

  // En garantía no hay precio que validar: la pieza no se cobra.
  const puedeAgregar = manual
    ? descripcionManual.trim().length >= 3 && (enGarantia || precioManual !== '')
    : Boolean(seleccionado) && !sinExistencia && (enGarantia || !bajoElPiso || esAdmin);

  return (
    <Dialog
      open={abierto}
      onOpenChange={(valor) => {
        setAbierto(valor);
        if (!valor) reiniciar();
      }}
    >
      <DialogTrigger asChild>
        <Button
          size="sm"
          className={cn(
            'shrink-0',
            enGarantia &&
              'bg-amber-500 text-white hover:bg-amber-600 dark:text-amber-950',
          )}
        >
          <PackagePlus />
          {enGarantia ? 'Agregar reemplazo' : 'Agregar componente'}
        </Button>
      </DialogTrigger>

      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>
            {garantia
              ? `Componente de reemplazo — garantía #${garantia.sequence}`
              : 'Registrar un componente instalado'}
          </DialogTitle>
          <DialogDescription>
            {enGarantia
              ? 'Se descuenta del inventario. La garantía la cubre sin cargo, salvo el excedente si el cliente elige una pieza más costosa. Si sustituye a una pieza instalada, indícala: su garantía quedará como reclamada al completar.'
              : 'Busca el artículo por SKU o nombre. Al guardarlo se descuenta del inventario y queda con su garantía en la orden.'}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          {/* --- Qué componente instalado reemplaza (solo garantía) --- */}
          {garantia && (
            <div className="space-y-1.5 rounded-md border border-amber-500/40 bg-amber-500/[0.05] p-3">
              <Label htmlFor="reemplaza-a">¿Qué componente instalado reemplaza?</Label>
              <Select value={reemplazaA} onValueChange={setReemplazaA}>
                <SelectTrigger id="reemplaza-a">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={SIN_REEMPLAZO}>
                    Ninguno — se agrega sin retirar otra pieza
                  </SelectItem>
                  {garantia.candidatos.map((parte) => (
                    <SelectItem key={parte.id} value={parte.id}>
                      {parte.description}
                      {parte.serialNumber ? ` · serie ${parte.serialNumber}` : ''}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <p className="text-xs leading-relaxed text-muted-foreground">
                Solo si la pieza se cambia completa. Si se reparó sin cambiarla, no
                registres nada aquí y descríbelo en la solución de la garantía.
              </p>
            </div>
          )}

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

                  {!enGarantia && <Separator />}

                  <div
                    className={cn('grid gap-3 sm:grid-cols-2', enGarantia && 'hidden')}
                  >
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

              {manual && !enGarantia && (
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
          {/* --- Excedente (solo garantía) --- */}
          {(seleccionado || manual) && enGarantia && (
            <div className="space-y-3 rounded-md border border-amber-500/40 p-3">
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="excedente">Excedente a cobrar por unidad</Label>
                  <MoneyInput
                    id="excedente"
                    step={PASO_PRECIO}
                    min="0"
                    value={excedente}
                    onChange={(evento) => setExcedente(evento.target.value)}
                    placeholder="0"
                  />
                </div>

                {piezaOriginal && seleccionado && (
                  <div className="space-y-1 text-xs text-muted-foreground">
                    <p className="flex justify-between gap-2">
                      <span>Pieza nueva (lista)</span>
                      <span className="font-mono tabular-nums">
                        {formatMoney(precioLista, order.currency)}
                      </span>
                    </p>
                    <p className="flex justify-between gap-2">
                      <span>Pagó por la original</span>
                      <span className="font-mono tabular-nums">
                        {formatMoney(piezaOriginal.unitPrice, order.currency)}
                      </span>
                    </p>
                    <p className="flex justify-between gap-2 border-t pt-1 font-medium text-foreground">
                      <span>Diferencia</span>
                      <span className="font-mono tabular-nums">
                        {formatMoney(diferenciaSugerida ?? 0, order.currency)}
                      </span>
                    </p>
                    {diferenciaSugerida !== null && diferenciaSugerida > 0 && (
                      <Button
                        type="button"
                        variant="link"
                        size="sm"
                        className="h-auto p-0 text-xs text-amber-700 dark:text-amber-300"
                        onClick={() => setExcedente(diferenciaSugerida.toFixed(2))}
                      >
                        Usar la diferencia como excedente
                      </Button>
                    )}
                  </div>
                )}
              </div>

              <p className="text-xs leading-relaxed text-muted-foreground">
                Déjalo en 0 si la garantía cubre la pieza. Si el cliente prefiere una
                pieza mejor o más costosa, registra aquí lo que paga de más, aunque sea
                poco.
              </p>

              <div className="flex items-center justify-between rounded-md bg-amber-500/10 px-3 py-2.5">
                <span className="text-sm text-muted-foreground">
                  {excedenteUnitario > 0
                    ? `${cantidad} × ${formatMoney(excedenteUnitario, order.currency)}`
                    : `${cantidad} unidad(es) por garantía`}
                </span>
                <span className="text-sm font-semibold text-amber-700 dark:text-amber-300">
                  {excedenteUnitario > 0
                    ? `Excedente: ${formatMoney(excedenteUnitario * cantidad, order.currency)}`
                    : 'Sin cargo para el cliente'}
                </span>
              </div>
            </div>
          )}

          {(seleccionado || manual) && !enGarantia && precioEfectivo > 0 && (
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
            {enGarantia ? 'Registrar reemplazo' : 'Registrar componente'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
