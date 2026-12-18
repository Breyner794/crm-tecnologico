import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useMutation, useQuery } from '@tanstack/react-query';
import {
  AlertCircle,
  ArrowLeft,
  Loader2,
  Plus,
  Search,
  ShoppingCart,
  Trash2,
  UserPlus,
  X,
} from 'lucide-react';
import { toast } from 'sonner';

import { customersApi, inventoryApi, salesApi, usersApi } from '@/api';
import { queryKeys } from '@/lib/query-client';
import { useAuthStore } from '@/stores/auth-store';
import { useDebouncedValue } from '@/hooks/use-debounced-value';
import { cn, formatMoney, PASO_PRECIO } from '@/lib/utils';
import { PageHeader } from '@/components/shared/page-header';
import { EmptyState } from '@/components/shared/empty-state';
import { NewCustomerDialog } from '@/components/customers/new-customer-dialog';
import {
  ConditionBadge,
  ETIQUETAS_FORMA_PAGO,
  ETIQUETAS_NIVEL_PRECIO,
  ETIQUETAS_TIPO_CLIENTE,
} from '@/components/shared/status-badge';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input, MoneyInput, NumberInput, Textarea } from '@/components/ui/input';
import { Label, Separator, Switch } from '@/components/ui/primitives';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import type { Customer, InventoryItem, PaymentMethod, PriceTier } from '@/types';

interface Linea {
  key: string;
  item: InventoryItem;
  quantity: number;
  /** Vacío = usar el precio de lista del nivel elegido. */
  manualPrice: string;
  serialNumber: string;
  hasWarranty: boolean;
  warrantyMonths: number;
}

/**
 * Registro de una venta.
 *
 * El nivel de precio se elige una vez para toda la venta y se precarga
 * del cliente: a un distribuidor se le factura con su lista. Cada línea
 * puede llevar un precio manual, que se valida contra el mínimo
 * autorizado de ese nivel — y solo un administrador puede bajar de ahí.
 */
export function NewSalePage() {
  const navigate = useNavigate();
  const usuario = useAuthStore((estado) => estado.user);
  const esAdmin = usuario?.role === 'ADMIN';

  // --- Cliente ---
  const [busquedaCliente, setBusquedaCliente] = useState('');
  const [cliente, setCliente] = useState<Customer | null>(null);
  const [nombreMostrador, setNombreMostrador] = useState('');
  const clienteRetrasado = useDebouncedValue(busquedaCliente, 300);

  // --- Venta ---
  const [nivel, setNivel] = useState<PriceTier>('END_USER');
  const [vendedor, setVendedor] = useState(usuario?.id ?? '');
  const [lineas, setLineas] = useState<Linea[]>([]);
  const [descuento, setDescuento] = useState('');
  const [impuesto, setImpuesto] = useState('0');
  const [formaPago, setFormaPago] = useState<PaymentMethod | ''>('CASH');
  const [pagado, setPagado] = useState('');
  const [notas, setNotas] = useState('');
  const [confirmar, setConfirmar] = useState(true);

  // --- Búsqueda de artículos ---
  const [busquedaArticulo, setBusquedaArticulo] = useState('');
  const articuloRetrasado = useDebouncedValue(busquedaArticulo, 300);

  const { data: clientes, isFetching: buscandoClientes } = useQuery({
    queryKey: ['customer-search', clienteRetrasado],
    queryFn: () => customersApi.quickSearch(clienteRetrasado, 8),
    enabled: clienteRetrasado.trim().length >= 2 && !cliente,
  });

  const { data: articulos, isFetching: buscandoArticulos } = useQuery({
    queryKey: ['inventory-lookup', articuloRetrasado],
    queryFn: () => inventoryApi.lookup(articuloRetrasado, 10),
    enabled: articuloRetrasado.trim().length >= 2,
  });

  const { data: personal } = useQuery({
    queryKey: queryKeys.users.assignable,
    queryFn: usersApi.assignable,
    staleTime: 5 * 60_000,
  });

  const crear = useMutation({
    mutationFn: () =>
      salesApi.create({
        customerId: cliente?.id,
        walkInName: cliente ? undefined : nombreMostrador.trim() || undefined,
        sellerId: vendedor,
        priceTier: nivel,
        items: lineas.map((linea) => ({
          inventoryItemId: linea.item.id,
          quantity: linea.quantity,
          unitPrice: linea.manualPrice ? Number(linea.manualPrice) : undefined,
          serialNumber: linea.serialNumber || undefined,
          hasWarranty: linea.hasWarranty,
          warrantyMonths: linea.warrantyMonths,
        })),
        discount: descuento ? Number(descuento) : undefined,
        taxRate: impuesto ? Number(impuesto) : undefined,
        paymentMethod: formaPago || undefined,
        amountPaid: pagado ? Number(pagado) : undefined,
        notes: notas.trim() || undefined,
        confirm: confirmar,
      }),
    onSuccess: (venta) => {
      toast.success(`Venta ${venta.saleNumber} registrada`, {
        description: confirmar
          ? 'Se descontó el inventario y se emitieron las garantías.'
          : 'Queda como borrador: confírmala para descontar el inventario.',
      });
      navigate('/ventas');
    },
  });

  // ------------------------------------------------------------------
  //  Cálculo de precios
  // ------------------------------------------------------------------

  const precioLista = (item: InventoryItem): number => {
    switch (nivel) {
      case 'DISTRIBUTOR':
        return item.priceDistributor;
      case 'DISTRIBUTOR_MIN':
        return item.priceDistributorMin ?? item.priceDistributor;
      case 'END_USER_MIN':
        return item.priceEndUserMin ?? item.priceEndUser;
      default:
        return item.priceEndUser;
    }
  };

  const pisoDelNivel = (item: InventoryItem): number | undefined =>
    nivel === 'DISTRIBUTOR' || nivel === 'DISTRIBUTOR_MIN'
      ? item.priceDistributorMin
      : item.priceEndUserMin;

  const precioEfectivo = (linea: Linea): number =>
    linea.manualPrice ? Number(linea.manualPrice) : precioLista(linea.item);

  const agregarArticulo = (item: InventoryItem) => {
    // Si ya está en la venta se suma una unidad en lugar de duplicar la línea.
    const existente = lineas.find((linea) => linea.item.id === item.id);

    if (existente) {
      setLineas((actuales) =>
        actuales.map((linea) =>
          linea.key === existente.key
            ? { ...linea, quantity: linea.quantity + 1 }
            : linea,
        ),
      );
    } else {
      setLineas((actuales) => [
        ...actuales,
        {
          key: `${item.id}-${Date.now()}`,
          item,
          quantity: 1,
          manualPrice: '',
          serialNumber: '',
          hasWarranty: item.hasWarranty,
          warrantyMonths: item.warrantyMonths,
        },
      ]);
    }

    setBusquedaArticulo('');
  };

  const actualizarLinea = (key: string, cambios: Partial<Linea>) =>
    setLineas((actuales) =>
      actuales.map((linea) => (linea.key === key ? { ...linea, ...cambios } : linea)),
    );

  const subtotal = lineas.reduce(
    (acc, linea) => acc + precioEfectivo(linea) * linea.quantity,
    0,
  );
  const descuentoNumero = Math.min(Number(descuento || 0), subtotal);
  const baseImponible = subtotal - descuentoNumero;
  const impuestoNumero = (baseImponible * Number(impuesto || 0)) / 100;
  const total = baseImponible + impuestoNumero;

  const costoTotal = lineas.reduce(
    (acc, linea) => acc + (linea.item.costPrice ?? 0) * linea.quantity,
    0,
  );
  const utilidad = baseImponible - costoTotal;

  // --- Validaciones antes de enviar ---
  const problemas: string[] = [];

  for (const linea of lineas) {
    if (linea.quantity > linea.item.availableQty) {
      problemas.push(
        `${linea.item.name}: solo hay ${linea.item.availableQty} disponibles y pides ${linea.quantity}.`,
      );
    }

    const piso = pisoDelNivel(linea.item);
    if (
      !esAdmin &&
      piso !== undefined &&
      linea.manualPrice &&
      Number(linea.manualPrice) < piso
    ) {
      problemas.push(
        `${linea.item.name}: el precio está por debajo del mínimo autorizado (${formatMoney(piso)}).`,
      );
    }
  }

  const puedeCrear =
    lineas.length > 0 &&
    Boolean(vendedor) &&
    (Boolean(cliente) || nombreMostrador.trim().length >= 3) &&
    problemas.length === 0;

  return (
    <div className="space-y-5">
      <div className="space-y-4">
        <Button variant="ghost" size="sm" className="-ml-2 gap-1.5" asChild>
          <Link to="/ventas">
            <ArrowLeft className="size-3.5" />
            Ventas
          </Link>
        </Button>

        <PageHeader
          title="Nueva venta"
          description="Elige el cliente, el nivel de precio y los artículos. Al confirmar se descuenta el inventario y se emiten las garantías."
        />
      </div>

      <div className="grid gap-5 lg:grid-cols-[1fr_340px]">
        <div className="min-w-0 space-y-5">
          {/* ================= Cliente ================= */}

          <Card>
            <CardHeader className="pb-3">
              <CardTitle>1. Cliente</CardTitle>
            </CardHeader>

            <CardContent className="space-y-3">
              {cliente ? (
                <div className="flex items-start justify-between gap-3 rounded-md border bg-muted/40 p-3">
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="font-medium">
                        {cliente.companyName ?? cliente.fullName}
                      </p>
                      <Badge variant={cliente.type === 'DISTRIBUTOR' ? 'info' : 'muted'}>
                        {ETIQUETAS_TIPO_CLIENTE[cliente.type]}
                      </Badge>
                    </div>

                    <p className="text-xs text-muted-foreground">
                      {[cliente.code, cliente.phone].filter(Boolean).join(' · ')}
                    </p>

                    <p className="text-xs text-muted-foreground">
                      Nivel sugerido: {ETIQUETAS_NIVEL_PRECIO[cliente.defaultPriceTier]}
                    </p>
                  </div>

                  <Button
                    variant="ghost"
                    size="icon-sm"
                    onClick={() => setCliente(null)}
                    aria-label="Cambiar de cliente"
                  >
                    <X />
                  </Button>
                </div>
              ) : (
                <>
                  <div className="relative">
                    <Search className="absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
                    <Input
                      value={busquedaCliente}
                      onChange={(evento) => setBusquedaCliente(evento.target.value)}
                      placeholder="Buscar cliente registrado…"
                      className="pl-8 pr-9"
                    />
                    {buscandoClientes && (
                      <Loader2 className="absolute right-3 top-1/2 size-3.5 -translate-y-1/2 animate-spin text-muted-foreground" />
                    )}
                  </div>

                  {clientes && clientes.length > 0 && (
                    <div className="max-h-48 space-y-1 overflow-y-auto rounded-md border p-1">
                      {clientes.map((candidato) => (
                        <button
                          key={candidato.id}
                          type="button"
                          onClick={() => {
                            setCliente(candidato);
                            // El nivel se precarga del cliente: a un
                            // distribuidor se le vende con su lista.
                            setNivel(candidato.defaultPriceTier);
                          }}
                          className="flex w-full items-center justify-between gap-3 rounded-md p-2 text-left transition-colors hover:bg-accent"
                        >
                          <div className="min-w-0">
                            <p className="truncate text-sm font-medium">
                              {candidato.companyName ?? candidato.fullName}
                            </p>
                            <p className="text-xs text-muted-foreground">
                              {candidato.code} · {candidato.phone}
                            </p>
                          </div>

                          <Badge
                            variant={candidato.type === 'DISTRIBUTOR' ? 'info' : 'muted'}
                            className="shrink-0"
                          >
                            {ETIQUETAS_TIPO_CLIENTE[candidato.type]}
                          </Badge>
                        </button>
                      ))}
                    </div>
                  )}

                  <Separator />

                  <div className="space-y-1.5">
                    <Label htmlFor="nombre-mostrador">
                      O venta de mostrador, sin registrar al cliente
                    </Label>
                    <div className="flex gap-2">
                      <Input
                        id="nombre-mostrador"
                        value={nombreMostrador}
                        onChange={(evento) => setNombreMostrador(evento.target.value)}
                        placeholder="Nombre del comprador"
                      />

                      <NewCustomerDialog
                        trigger={
                          <Button variant="outline" className="shrink-0">
                            <UserPlus />
                            Registrar
                          </Button>
                        }
                        defaultName={nombreMostrador}
                        onCreated={(nuevo) => {
                          setCliente(nuevo);
                          setNivel(nuevo.defaultPriceTier);
                          setNombreMostrador('');
                        }}
                      />
                    </div>
                    <p className="text-xs leading-relaxed text-muted-foreground">
                      Si lo registras como cliente, la venta queda en su historial y podrá
                      reclamar la garantía sin problemas.
                    </p>
                  </div>
                </>
              )}
            </CardContent>
          </Card>

          {/* ================= Artículos ================= */}

          <Card>
            <CardHeader className="pb-3">
              <CardTitle>2. Artículos</CardTitle>
              <p className="text-xs text-muted-foreground">
                Busca por SKU o nombre. El precio se toma del nivel elegido.
              </p>
            </CardHeader>

            <CardContent className="space-y-3">
              <div className="relative">
                <Search className="absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
                <Input
                  value={busquedaArticulo}
                  onChange={(evento) => setBusquedaArticulo(evento.target.value)}
                  placeholder="SKU, nombre, marca…"
                  className="pl-8 pr-9"
                />
                {buscandoArticulos && (
                  <Loader2 className="absolute right-3 top-1/2 size-3.5 -translate-y-1/2 animate-spin text-muted-foreground" />
                )}
              </div>

              {articulos && articulos.length > 0 && (
                <div className="max-h-56 space-y-1 overflow-y-auto rounded-md border p-1">
                  {articulos.map((articulo) => (
                    <button
                      key={articulo.id}
                      type="button"
                      onClick={() => agregarArticulo(articulo)}
                      disabled={articulo.availableQty <= 0}
                      className="flex w-full items-center gap-3 rounded-md p-2 text-left transition-colors hover:bg-accent disabled:cursor-not-allowed disabled:opacity-50"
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

                      <span className="shrink-0 font-mono text-sm tabular-nums">
                        {formatMoney(precioLista(articulo), articulo.currency)}
                      </span>

                      <Badge
                        variant={articulo.availableQty > 0 ? 'muted' : 'destructive'}
                        className="shrink-0"
                      >
                        {articulo.availableQty}
                      </Badge>
                    </button>
                  ))}
                </div>
              )}

              {/* --- Líneas agregadas --- */}
              {lineas.length === 0 ? (
                <EmptyState
                  icon={ShoppingCart}
                  title="La venta está vacía"
                  description="Busca los artículos arriba y añádelos a la venta."
                />
              ) : (
                <div className="space-y-2">
                  {lineas.map((linea) => {
                    const piso = pisoDelNivel(linea.item);
                    const precio = precioEfectivo(linea);
                    const bajoElPiso =
                      piso !== undefined && linea.manualPrice !== '' && precio < piso;
                    const sinExistencia = linea.quantity > linea.item.availableQty;

                    return (
                      <div
                        key={linea.key}
                        className={cn(
                          'space-y-3 rounded-md border p-3',
                          (sinExistencia || (bajoElPiso && !esAdmin)) &&
                            'border-destructive/40 bg-destructive/[0.03]',
                        )}
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <p className="truncate text-sm font-medium">
                              {linea.item.name}
                            </p>
                            <div className="flex flex-wrap items-center gap-2 pt-0.5">
                              <span className="font-mono text-2xs text-muted-foreground">
                                {linea.item.sku}
                              </span>
                              <ConditionBadge
                                condition={linea.item.condition}
                                label={linea.item.conditionLabel}
                              />
                              <span className="text-2xs text-muted-foreground">
                                {linea.item.availableQty} disponibles
                              </span>
                            </div>
                          </div>

                          <Button
                            variant="ghost"
                            size="icon-sm"
                            onClick={() =>
                              setLineas((actuales) =>
                                actuales.filter((item) => item.key !== linea.key),
                              )
                            }
                            aria-label="Quitar de la venta"
                          >
                            <Trash2 />
                          </Button>
                        </div>

                        <div className="grid gap-2 sm:grid-cols-4">
                          <div className="space-y-1">
                            <Label className="text-xs font-normal">Cantidad</Label>
                            <NumberInput
                              min="1"
                              value={linea.quantity}
                              onChange={(evento) =>
                                actualizarLinea(linea.key, {
                                  quantity: Math.max(1, Number(evento.target.value)),
                                })
                              }
                              containerClassName="h-8"
                              className="text-sm"
                              invalid={sinExistencia}
                            />
                          </div>

                          <div className="space-y-1">
                            <Label className="text-xs font-normal">Precio</Label>
                            <MoneyInput
                              // La moneda del artículo, no la del taller:
                              // junto al campo se imprime el precio de
                              // lista con esa misma moneda y verlos
                              // distintos hace dudar de la cifra.
                              currency={linea.item.currency}
                              step={PASO_PRECIO}
                              min="0"
                              value={linea.manualPrice}
                              onChange={(evento) =>
                                actualizarLinea(linea.key, {
                                  manualPrice: evento.target.value,
                                })
                              }
                              placeholder={precioLista(linea.item).toFixed(2)}
                              containerClassName="h-8"
                              className="text-sm"
                              invalid={bajoElPiso && !esAdmin}
                            />
                          </div>

                          {linea.item.trackSerial && (
                            <div className="space-y-1">
                              <Label className="text-xs font-normal">Serie</Label>
                              <Input
                                value={linea.serialNumber}
                                onChange={(evento) =>
                                  actualizarLinea(linea.key, {
                                    serialNumber: evento.target.value.toUpperCase(),
                                  })
                                }
                                className="h-8 font-mono text-sm"
                              />
                            </div>
                          )}

                          <div className="space-y-1">
                            <Label className="text-xs font-normal">Garantía</Label>
                            <NumberInput
                              min="0"
                              value={linea.warrantyMonths}
                              onChange={(evento) =>
                                actualizarLinea(linea.key, {
                                  warrantyMonths: Number(evento.target.value),
                                  hasWarranty: Number(evento.target.value) > 0,
                                })
                              }
                              containerClassName="h-8"
                              className="text-sm"
                              suffix="meses"
                            />
                          </div>
                        </div>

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
                              ? `Por debajo del mínimo autorizado (${formatMoney(piso)}). Como administrador puedes autorizarlo; quedará en la auditoría.`
                              : `El mínimo para este nivel es ${formatMoney(piso)}. Un administrador debe autorizar un precio menor.`}
                          </p>
                        )}

                        <div className="flex items-center justify-between border-t pt-2 text-sm">
                          <span className="text-muted-foreground">
                            {linea.quantity} × {formatMoney(precio, linea.item.currency)}
                            {linea.warrantyMonths === 0 && ' · sin garantía'}
                          </span>
                          <span className="font-mono font-medium tabular-nums">
                            {formatMoney(precio * linea.quantity, linea.item.currency)}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </CardContent>
          </Card>
        </div>

        {/* ================= Resumen ================= */}

        <div className="space-y-4">
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-sm">Condiciones de la venta</CardTitle>
            </CardHeader>

            <CardContent className="space-y-4">
              <div className="space-y-1.5">
                <Label htmlFor="nivel-venta" required>
                  Nivel de precio
                </Label>
                <Select
                  value={nivel}
                  onValueChange={(valor) => setNivel(valor as PriceTier)}
                >
                  <SelectTrigger id="nivel-venta">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="END_USER">Venta a cliente final</SelectItem>
                    <SelectItem value="DISTRIBUTOR">Venta a distribuidor</SelectItem>
                    {/* Los mínimos son el piso autorizado: solo el
                        administrador vende directamente en ese nivel. */}
                    {esAdmin && (
                      <>
                        <SelectItem value="END_USER_MIN">Mínimo cliente final</SelectItem>
                        <SelectItem value="DISTRIBUTOR_MIN">
                          Mínimo distribuidor
                        </SelectItem>
                      </>
                    )}
                  </SelectContent>
                </Select>
                <p className="text-xs leading-relaxed text-muted-foreground">
                  Cambia el precio de todas las líneas que no tengan precio manual.
                </p>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="vendedor-venta" required>
                  Vendedor acreditado
                </Label>
                <Select value={vendedor} onValueChange={setVendedor}>
                  <SelectTrigger id="vendedor-venta">
                    <SelectValue placeholder="Elige quién vendió" />
                  </SelectTrigger>
                  <SelectContent>
                    {personal?.map((persona) => (
                      <SelectItem key={persona.id} value={persona.id}>
                        {persona.fullName}
                        {persona.id === usuario?.id && ' (tú)'}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <p className="text-xs leading-relaxed text-muted-foreground">
                  Es lo que cuenta para la métrica de ventas de cada persona. Puede ser un
                  técnico o un vendedor.
                </p>
              </div>

              <Separator />

              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="descuento-venta">Descuento</Label>
                  <MoneyInput
                    id="descuento-venta"
                    step={PASO_PRECIO}
                    min="0"
                    value={descuento}
                    onChange={(evento) => setDescuento(evento.target.value)}
                    placeholder="0.00"
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="impuesto-venta">Impuesto</Label>
                  <NumberInput
                    id="impuesto-venta"
                    step={PASO_PRECIO}
                    min="0"
                    max="100"
                    value={impuesto}
                    onChange={(evento) => setImpuesto(evento.target.value)}
                    suffix="%"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="forma-pago-venta">Forma de pago</Label>
                <Select
                  value={formaPago || undefined}
                  onValueChange={(valor) => setFormaPago(valor as PaymentMethod)}
                >
                  <SelectTrigger id="forma-pago-venta">
                    <SelectValue placeholder="Elige la forma de pago" />
                  </SelectTrigger>
                  <SelectContent>
                    {Object.entries(ETIQUETAS_FORMA_PAGO).map(([valor, etiqueta]) => (
                      <SelectItem key={valor} value={valor}>
                        {etiqueta}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="pagado-venta">Monto recibido</Label>
                <MoneyInput
                  id="pagado-venta"
                  step={PASO_PRECIO}
                  min="0"
                  value={pagado}
                  onChange={(evento) => setPagado(evento.target.value)}
                  placeholder={total.toFixed(2)}
                />
                <p className="text-xs leading-relaxed text-muted-foreground">
                  Si recibes menos del total, la venta queda con saldo pendiente.
                </p>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="notas-venta">Observaciones</Label>
                <Textarea
                  id="notas-venta"
                  rows={2}
                  value={notas}
                  onChange={(evento) => setNotas(evento.target.value)}
                />
              </div>
            </CardContent>
          </Card>

          {/* --- Totales --- */}
          <Card>
            <CardContent className="space-y-3 p-4">
              <div className="space-y-2 text-sm">
                <Fila label="Subtotal" valor={formatMoney(subtotal)} />
                {descuentoNumero > 0 && (
                  <Fila label="Descuento" valor={`−${formatMoney(descuentoNumero)}`} />
                )}
                {impuestoNumero > 0 && (
                  <Fila label="Impuesto" valor={formatMoney(impuestoNumero)} />
                )}

                <Separator />

                <div className="flex items-center justify-between">
                  <span className="font-medium">Total</span>
                  <span className="font-mono text-lg font-semibold tabular-nums">
                    {formatMoney(total)}
                  </span>
                </div>

                {esAdmin && lineas.length > 0 && (
                  <div className="space-y-2 border-t pt-2">
                    <Fila label="Costo de la mercancía" valor={formatMoney(costoTotal)} />
                    <Fila label="Utilidad" valor={formatMoney(utilidad)} destacado />
                  </div>
                )}
              </div>

              <Separator />

              <div className="flex items-start justify-between gap-3">
                <div className="space-y-0.5">
                  <Label htmlFor="confirmar-venta">Confirmar al guardar</Label>
                  <p className="text-xs leading-relaxed text-muted-foreground">
                    {confirmar
                      ? 'Descuenta el inventario y emite las garantías.'
                      : 'Queda como borrador: el inventario no se mueve todavía.'}
                  </p>
                </div>

                <Switch
                  id="confirmar-venta"
                  checked={confirmar}
                  onCheckedChange={setConfirmar}
                />
              </div>

              {problemas.length > 0 && (
                <div className="flex gap-2.5 rounded-md border border-destructive/30 bg-destructive/5 p-3">
                  <AlertCircle className="mt-0.5 size-4 shrink-0 text-destructive" />
                  <ul className="space-y-1 text-xs leading-relaxed text-destructive">
                    {problemas.map((problema) => (
                      <li key={problema}>{problema}</li>
                    ))}
                  </ul>
                </div>
              )}

              <Button
                className="w-full"
                disabled={!puedeCrear}
                loading={crear.isPending}
                onClick={() => crear.mutate()}
              >
                <Plus />
                {confirmar ? 'Registrar y confirmar' : 'Guardar como borrador'}
              </Button>

              {lineas.length === 0 && (
                <p className="text-xs text-muted-foreground">
                  Añade al menos un artículo.
                </p>
              )}

              {lineas.length > 0 && !cliente && nombreMostrador.trim().length < 3 && (
                <p className="text-xs text-muted-foreground">
                  Falta el cliente o el nombre del comprador.
                </p>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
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
    <div className="flex items-center justify-between gap-2">
      <span
        className={destacado ? 'text-xs font-medium' : 'text-xs text-muted-foreground'}
      >
        {label}
      </span>
      <span
        className={cn(
          'font-mono text-sm tabular-nums',
          destacado && 'font-semibold text-emerald-700 dark:text-emerald-400',
        )}
      >
        {valor}
      </span>
    </div>
  );
}
