import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  AlertCircle,
  Check,
  FolderPlus,
  Info,
  Pencil,
  Settings2,
  Trash2,
  X,
} from 'lucide-react';
import { toast } from 'sonner';

import { inventoryApi } from '@/api';
import { ApiError } from '@/lib/api-client';
import { queryKeys } from '@/lib/query-client';
import { cn, formatMoney, PASO_PRECIO } from '@/lib/utils';
import { useAuthStore } from '@/stores/auth-store';
import { ConfirmDialog } from '@/components/shared/confirm-dialog';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { Input, MoneyInput, NumberInput, Textarea } from '@/components/ui/input';
import {
  Label,
  Separator,
  Switch,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from '@/components/ui/primitives';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import type { InventoryCategory, InventoryItem, ItemCondition } from '@/types';

interface InventoryItemDialogProps {
  trigger?: ReactNode;
  item?: InventoryItem;
  categories: InventoryCategory[];
  onSaved: () => void;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}

interface Formulario {
  sku: string;
  name: string;
  description: string;
  condition: ItemCondition;
  conditionNote: string;
  categoryId: string;
  brand: string;
  model: string;
  barcode: string;
  unit: string;
  trackSerial: boolean;
  costPrice: string;
  priceDistributor: string;
  priceDistributorMin: string;
  priceEndUser: string;
  priceEndUserMin: string;
  taxRate: string;
  stockQty: string;
  reorderLevel: string;
  location: string;
  supplier: string;
  warrantyMonths: string;
  hasWarranty: boolean;
  isActive: boolean;
}

/**
 * Radix no admite un `SelectItem` con valor vacío (lo reserva para
 * limpiar el campo), así que «Sin categoría» viaja con este centinela y
 * se traduce a `null` justo antes de enviarlo al backend.
 */
const SIN_CATEGORIA = '__sin_categoria__';

const VACIO: Formulario = {
  sku: '',
  name: '',
  description: '',
  condition: 'NEW',
  conditionNote: '',
  categoryId: '',
  brand: '',
  model: '',
  barcode: '',
  unit: 'unidad',
  trackSerial: false,
  costPrice: '',
  priceDistributor: '',
  priceDistributorMin: '',
  priceEndUser: '',
  priceEndUserMin: '',
  taxRate: '0',
  stockQty: '0',
  reorderLevel: '0',
  location: '',
  supplier: '',
  warrantyMonths: '0',
  hasWarranty: true,
  isActive: true,
};

/**
 * Alta y edición de artículos.
 *
 * Los cuatro precios están juntos y a la vista a propósito: la relación
 * entre ellos es la política comercial del taller, y conviene revisarla
 * de una sola mirada. El formulario avisa antes de guardar si los
 * precios no son coherentes entre sí —un mínimo por encima del precio de
 * lista, por ejemplo— porque el backend lo rechazaría igual.
 */
export function InventoryItemDialog({
  trigger,
  item,
  categories,
  onSaved,
  open,
  onOpenChange,
}: InventoryItemDialogProps) {
  const esEdicion = Boolean(item);
  const [abiertoInterno, setAbiertoInterno] = useState(false);
  const abierto = open ?? abiertoInterno;
  const cambiarAbierto = onOpenChange ?? setAbiertoInterno;

  const [datos, setDatos] = useState<Formulario>(VACIO);

  // --- Categorías administrables desde el propio formulario ---
  const queryClient = useQueryClient();
  const esAdmin = useAuthStore((estado) => estado.user?.role === 'ADMIN');

  const [creandoCategoria, setCreandoCategoria] = useState(false);
  const [gestionandoCategorias, setGestionandoCategorias] = useState(false);
  const [nombreCategoria, setNombreCategoria] = useState('');
  const [avisoCategorias, setAvisoCategorias] = useState<string | null>(null);
  const [categoriasLocales, setCategoriasLocales] = useState<InventoryCategory[]>([]);
  const [categoriasBorradas, setCategoriasBorradas] = useState<string[]>([]);
  const [categoriaEditando, setCategoriaEditando] = useState<string | null>(null);
  const [nombreEditado, setNombreEditado] = useState('');

  // Al abrir en modo edición se precargan los valores existentes.
  useEffect(() => {
    if (!abierto) return;

    // El panel de categorías vuelve a su estado neutro en cada apertura.
    setCreandoCategoria(false);
    setGestionandoCategorias(false);
    setNombreCategoria('');
    setAvisoCategorias(null);
    setCategoriasLocales([]);
    setCategoriasBorradas([]);
    setCategoriaEditando(null);
    setNombreEditado('');

    if (item) {
      setDatos({
        sku: item.sku,
        name: item.name,
        description: item.description ?? '',
        condition: item.condition,
        conditionNote: item.conditionNote ?? '',
        categoryId: item.categoryId ?? '',
        brand: item.brand ?? '',
        model: item.model ?? '',
        barcode: item.barcode ?? '',
        unit: item.unit,
        trackSerial: item.trackSerial,
        costPrice: String(item.costPrice ?? ''),
        priceDistributor: String(item.priceDistributor ?? ''),
        priceDistributorMin: String(item.priceDistributorMin ?? ''),
        priceEndUser: String(item.priceEndUser ?? ''),
        priceEndUserMin: String(item.priceEndUserMin ?? ''),
        taxRate: String(item.taxRate ?? 0),
        stockQty: String(item.stockQty),
        reorderLevel: String(item.reorderLevel ?? 0),
        location: item.location ?? '',
        supplier: item.supplier ?? '',
        warrantyMonths: String(item.warrantyMonths),
        hasWarranty: item.hasWarranty,
        isActive: item.isActive,
      });
    } else {
      setDatos(VACIO);
    }
  }, [abierto, item]);

  const actualizar = <K extends keyof Formulario>(clave: K, valor: Formulario[K]) =>
    setDatos((actual) => ({ ...actual, [clave]: valor }));

  /**
   * El listado que llega por props tarda un instante en refrescarse tras
   * crear, renombrar o borrar; mezclarlo con lo hecho aquí evita que el
   * selector parpadee o muestre una categoría que ya no existe.
   */
  const listaCategorias = useMemo(() => {
    const porId = new Map(categories.map((categoria) => [categoria.id, categoria]));
    categoriasLocales.forEach((categoria) => porId.set(categoria.id, categoria));
    categoriasBorradas.forEach((id) => porId.delete(id));

    return [...porId.values()].sort((a, b) => a.name.localeCompare(b.name, 'es'));
  }, [categories, categoriasLocales, categoriasBorradas]);

  // Las rutas de categorías son solo para administradores: el 403 se
  // explica aquí mismo, junto al selector, no solo como aviso flotante.
  const explicarFallo = (error: unknown) => {
    if (error instanceof ApiError && error.isForbidden) {
      setAvisoCategorias(
        'Solo un administrador puede crear, renombrar o eliminar categorías.',
      );
    }
  };

  const crearCategoria = useMutation({
    mutationFn: () => inventoryApi.createCategory({ name: nombreCategoria.trim() }),
    onSuccess: (categoria) => {
      setCategoriasLocales((actual) => [...actual, categoria]);
      actualizar('categoryId', categoria.id);
      setNombreCategoria('');
      setCreandoCategoria(false);
      setAvisoCategorias(null);
      toast.success(`Categoría «${categoria.name}» creada`);
      void queryClient.invalidateQueries({ queryKey: queryKeys.inventory.categories });
    },
    onError: explicarFallo,
  });

  const renombrarCategoria = useMutation({
    mutationFn: (categoria: InventoryCategory) =>
      inventoryApi.updateCategory(categoria.id, { name: nombreEditado.trim() }),
    onSuccess: (categoria) => {
      setCategoriasLocales((actual) => [...actual, categoria]);
      setCategoriaEditando(null);
      setNombreEditado('');
      setAvisoCategorias(null);
      toast.success(`Categoría renombrada a «${categoria.name}»`);
      void queryClient.invalidateQueries({ queryKey: queryKeys.inventory.categories });
    },
    onError: explicarFallo,
  });

  const eliminarCategoria = useMutation({
    mutationFn: (categoria: InventoryCategory) =>
      inventoryApi.removeCategory(categoria.id),
    onSuccess: (respuesta, categoria) => {
      setCategoriasBorradas((actual) => [...actual, categoria.id]);
      if (datos.categoryId === categoria.id) actualizar('categoryId', '');
      if (categoriaEditando === categoria.id) setCategoriaEditando(null);
      setAvisoCategorias(null);
      toast.success(respuesta.message || `Categoría «${categoria.name}» eliminada`);
      void queryClient.invalidateQueries({ queryKey: queryKeys.inventory.categories });
    },
    onError: explicarFallo,
  });

  const nombreCategoriaValido = nombreCategoria.trim().length >= 2;
  const nombreEditadoValido = nombreEditado.trim().length >= 2;

  const guardar = useMutation({
    mutationFn: () => {
      const cuerpo = {
        name: datos.name.trim(),
        description: datos.description.trim() || undefined,
        condition: datos.condition,
        conditionNote: datos.conditionNote.trim() || undefined,
        // Sin categoría viaja como null: así el backend la desasigna de
        // verdad, en vez de dejar la que ya tenía.
        categoryId: datos.categoryId || null,
        brand: datos.brand.trim() || undefined,
        model: datos.model.trim() || undefined,
        barcode: datos.barcode.trim() || undefined,
        unit: datos.unit.trim() || 'unidad',
        trackSerial: datos.trackSerial,
        costPrice: Number(datos.costPrice || 0),
        priceDistributor: Number(datos.priceDistributor || 0),
        priceDistributorMin: Number(datos.priceDistributorMin || 0),
        priceEndUser: Number(datos.priceEndUser || 0),
        priceEndUserMin: Number(datos.priceEndUserMin || 0),
        taxRate: Number(datos.taxRate || 0),
        reorderLevel: Number(datos.reorderLevel || 0),
        location: datos.location.trim() || undefined,
        supplier: datos.supplier.trim() || undefined,
        warrantyMonths: Number(datos.warrantyMonths || 0),
        hasWarranty: datos.hasWarranty,
      };

      return esEdicion
        ? inventoryApi.update(item!.id, { ...cuerpo, isActive: datos.isActive })
        : inventoryApi.create({
            ...cuerpo,
            sku: datos.sku.trim(),
            stockQty: Number(datos.stockQty || 0),
          });
    },
    onSuccess: (guardado) => {
      toast.success(
        esEdicion
          ? `${guardado.name} actualizado`
          : `${guardado.name} agregado al catálogo`,
      );
      cambiarAbierto(false);
      onSaved();
    },
  });

  // --- Coherencia de los cuatro precios ---
  const costo = Number(datos.costPrice || 0);
  const distribuidor = Number(datos.priceDistributor || 0);
  const minDistribuidor = Number(datos.priceDistributorMin || 0);
  const clienteFinal = Number(datos.priceEndUser || 0);
  const minClienteFinal = Number(datos.priceEndUserMin || 0);

  const problemas: string[] = [];

  if (minDistribuidor > distribuidor && distribuidor > 0) {
    problemas.push(
      'El mínimo de distribuidor no puede ser mayor que su precio de venta.',
    );
  }

  if (minClienteFinal > clienteFinal && clienteFinal > 0) {
    problemas.push(
      'El mínimo de cliente final no puede ser mayor que su precio de venta.',
    );
  }

  if (distribuidor > clienteFinal && clienteFinal > 0) {
    problemas.push(
      'El precio a distribuidor es mayor que el de cliente final: revisa si se invirtieron las columnas.',
    );
  }

  // Vender por debajo del costo es una decisión válida (liquidación),
  // pero conviene decirlo en voz alta.
  const avisos: string[] = [];

  if (minDistribuidor > 0 && minDistribuidor < costo) {
    avisos.push(
      'El mínimo de distribuidor está por debajo del costo: se vendería con pérdida.',
    );
  }

  if (minClienteFinal > 0 && minClienteFinal < costo) {
    avisos.push('El mínimo de cliente final está por debajo del costo.');
  }

  const margenDistribuidor =
    distribuidor > 0 ? ((distribuidor - costo) / distribuidor) * 100 : 0;
  const margenClienteFinal =
    clienteFinal > 0 ? ((clienteFinal - costo) / clienteFinal) * 100 : 0;

  const puedeGuardar =
    datos.name.trim().length >= 3 &&
    (esEdicion || datos.sku.trim().length >= 2) &&
    datos.costPrice !== '' &&
    datos.priceEndUser !== '' &&
    problemas.length === 0;

  return (
    <Dialog open={abierto} onOpenChange={cambiarAbierto}>
      {trigger && <DialogTrigger asChild>{trigger}</DialogTrigger>}

      <DialogContent className="max-w-3xl">
        <DialogHeader>
          <DialogTitle>
            {esEdicion ? `Editar ${item?.name}` : 'Nuevo artículo de inventario'}
          </DialogTitle>
          <DialogDescription>
            El mismo catálogo sirve para mercancía nueva y de segunda mano. Lo que las
            distingue es la condición y, si aplica, la nota sobre su estado real.
          </DialogDescription>
        </DialogHeader>

        <Tabs defaultValue="datos">
          <TabsList>
            <TabsTrigger value="datos">Identificación</TabsTrigger>
            <TabsTrigger value="precios">Precios</TabsTrigger>
            <TabsTrigger value="existencias">Existencias y garantía</TabsTrigger>
          </TabsList>

          {/* ================= Identificación ================= */}
          <TabsContent value="datos" className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-[200px_1fr]">
              <div className="space-y-1.5">
                <Label htmlFor="sku" required={!esEdicion}>
                  SKU
                </Label>
                <Input
                  id="sku"
                  value={datos.sku}
                  onChange={(evento) =>
                    actualizar(
                      'sku',
                      evento.target.value.toUpperCase().replace(/\s+/g, '-'),
                    )
                  }
                  disabled={esEdicion}
                  placeholder="RAM-DDR4-8GB"
                  className="font-mono"
                />
                {esEdicion && (
                  <p className="text-xs text-muted-foreground">
                    El SKU no se cambia: es la referencia en órdenes y ventas ya
                    registradas.
                  </p>
                )}
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="nombre-articulo" required>
                  Nombre
                </Label>
                <Input
                  id="nombre-articulo"
                  value={datos.name}
                  onChange={(evento) => actualizar('name', evento.target.value)}
                  placeholder="Memoria RAM DDR4 8 GB 2666 MHz SODIMM"
                />
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="condicion">Condición</Label>
                <Select
                  value={datos.condition}
                  onValueChange={(valor) =>
                    actualizar('condition', valor as ItemCondition)
                  }
                >
                  <SelectTrigger id="condicion">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="NEW">Nuevo</SelectItem>
                    <SelectItem value="USED">Usado</SelectItem>
                    <SelectItem value="REFURBISHED">Reacondicionado</SelectItem>
                    <SelectItem value="DAMAGED">Averiado</SelectItem>
                    <SelectItem value="FOR_PARTS">Para repuestos</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="categoria-articulo">Categoría</Label>

                <div className="flex items-center gap-2">
                  <Select
                    value={datos.categoryId || SIN_CATEGORIA}
                    onValueChange={(valor) =>
                      actualizar('categoryId', valor === SIN_CATEGORIA ? '' : valor)
                    }
                  >
                    <SelectTrigger id="categoria-articulo" className="min-w-0 flex-1">
                      <SelectValue placeholder="Sin categoría" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value={SIN_CATEGORIA}>Sin categoría</SelectItem>

                      {listaCategorias.map((categoria) => (
                        <SelectItem key={categoria.id} value={categoria.id}>
                          {categoria.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>

                  {/* Crear, renombrar y borrar son rutas de administrador:
                      para los demás roles ni se muestran. */}
                  {esAdmin && (
                    <>
                      <Button
                        type="button"
                        variant="outline"
                        size="icon"
                        title="Crear categoría"
                        onClick={() => {
                          setCreandoCategoria((actual) => !actual);
                          setGestionandoCategorias(false);
                        }}
                      >
                        <FolderPlus />
                        <span className="sr-only">Crear categoría</span>
                      </Button>

                      <Button
                        type="button"
                        variant={gestionandoCategorias ? 'secondary' : 'outline'}
                        size="icon"
                        title="Gestionar categorías"
                        onClick={() => {
                          setGestionandoCategorias((actual) => !actual);
                          setCreandoCategoria(false);
                        }}
                      >
                        <Settings2 />
                        <span className="sr-only">Gestionar categorías</span>
                      </Button>
                    </>
                  )}
                </div>

                {/* Campo en línea: se escribe el nombre y queda seleccionada. */}
                {esAdmin && creandoCategoria && (
                  <div className="flex flex-wrap items-center gap-2">
                    <Input
                      autoFocus
                      aria-label="Nombre de la categoría nueva"
                      value={nombreCategoria}
                      onChange={(evento) => setNombreCategoria(evento.target.value)}
                      onKeyDown={(evento) => {
                        if (evento.key === 'Enter') {
                          // Enter guarda sin enviar el formulario completo.
                          evento.preventDefault();
                          if (nombreCategoriaValido) crearCategoria.mutate();
                        }

                        if (evento.key === 'Escape') {
                          // Escape cancela el campo, no cierra el diálogo.
                          evento.preventDefault();
                          evento.stopPropagation();
                          setCreandoCategoria(false);
                          setNombreCategoria('');
                        }
                      }}
                      placeholder="Memorias RAM"
                      className="min-w-[150px] flex-1"
                    />

                    <Button
                      type="button"
                      size="sm"
                      disabled={!nombreCategoriaValido}
                      loading={crearCategoria.isPending}
                      onClick={() => crearCategoria.mutate()}
                    >
                      Guardar
                    </Button>

                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      onClick={() => {
                        setCreandoCategoria(false);
                        setNombreCategoria('');
                      }}
                    >
                      Cancelar
                    </Button>
                  </div>
                )}

                {/* Lista para borrar: una papelera por categoría. */}
                {esAdmin && gestionandoCategorias && (
                  <div className="space-y-1 rounded-md border p-2">
                    {listaCategorias.length === 0 ? (
                      <p className="px-1 text-xs text-muted-foreground">
                        Todavía no hay categorías que eliminar.
                      </p>
                    ) : (
                      listaCategorias.map((categoria) => (
                        <div
                          key={categoria.id}
                          className="flex items-center justify-between gap-2"
                        >
                          {categoriaEditando === categoria.id ? (
                            <>
                              <Input
                                autoFocus
                                aria-label={`Nuevo nombre de ${categoria.name}`}
                                value={nombreEditado}
                                onChange={(evento) =>
                                  setNombreEditado(evento.target.value)
                                }
                                onKeyDown={(evento) => {
                                  if (evento.key === 'Enter') {
                                    evento.preventDefault();
                                    if (nombreEditadoValido) {
                                      renombrarCategoria.mutate(categoria);
                                    }
                                  }

                                  if (evento.key === 'Escape') {
                                    // Escape deja el nombre como estaba y no
                                    // cierra el diálogo del artículo.
                                    evento.preventDefault();
                                    evento.stopPropagation();
                                    setCategoriaEditando(null);
                                    setNombreEditado('');
                                  }
                                }}
                                className="h-8 min-w-0 flex-1 text-sm"
                              />

                              <Button
                                type="button"
                                size="icon-sm"
                                title="Guardar nombre"
                                disabled={
                                  !nombreEditadoValido || renombrarCategoria.isPending
                                }
                                onClick={() => renombrarCategoria.mutate(categoria)}
                              >
                                <Check />
                                <span className="sr-only">Guardar nombre</span>
                              </Button>

                              <Button
                                type="button"
                                variant="ghost"
                                size="icon-sm"
                                title="Cancelar"
                                onClick={() => {
                                  setCategoriaEditando(null);
                                  setNombreEditado('');
                                }}
                              >
                                <X />
                                <span className="sr-only">Cancelar</span>
                              </Button>
                            </>
                          ) : (
                            <>
                              <span className="min-w-0 flex-1 truncate text-sm">
                                {categoria.name}
                              </span>

                              <Button
                                type="button"
                                variant="ghost"
                                size="icon-sm"
                                title={`Renombrar ${categoria.name}`}
                                onClick={() => {
                                  setCategoriaEditando(categoria.id);
                                  setNombreEditado(categoria.name);
                                }}
                              >
                                <Pencil />
                                <span className="sr-only">
                                  Renombrar {categoria.name}
                                </span>
                              </Button>

                              <ConfirmDialog
                                trigger={
                                  <Button
                                    type="button"
                                    variant="ghost"
                                    size="icon-sm"
                                    title={`Eliminar ${categoria.name}`}
                                  >
                                    <Trash2 className="text-destructive" />
                                    <span className="sr-only">
                                      Eliminar {categoria.name}
                                    </span>
                                  </Button>
                                }
                                title={`¿Eliminar la categoría «${categoria.name}»?`}
                                description="Solo se pueden eliminar categorías vacías: si tiene artículos o subcategorías, el servidor lo rechazará y nada se pierde."
                                confirmLabel="Eliminar"
                                destructive
                                onConfirm={async () => {
                                  // El error ya se muestra con sonner; aquí solo
                                  // se evita que la promesa quede sin atender.
                                  await eliminarCategoria
                                    .mutateAsync(categoria)
                                    .catch(() => undefined);
                                }}
                              />
                            </>
                          )}
                        </div>
                      ))
                    )}

                    <p className="px-1 pt-1 text-xs leading-relaxed text-muted-foreground">
                      Una categoría con artículos o subcategorías no se puede eliminar:
                      primero hay que moverlos.
                    </p>
                  </div>
                )}

                {avisoCategorias && (
                  <p className="text-xs leading-relaxed text-destructive">
                    {avisoCategorias}
                  </p>
                )}
              </div>
            </div>

            {/* La nota de condición solo tiene sentido si no es nuevo. */}
            {datos.condition !== 'NEW' && (
              <div className="space-y-1.5">
                <Label htmlFor="nota-condicion">Estado real del artículo</Label>
                <Textarea
                  id="nota-condicion"
                  rows={2}
                  value={datos.conditionNote}
                  onChange={(evento) => actualizar('conditionNote', evento.target.value)}
                  placeholder="Horas de uso, salud de la batería, sectores reasignados, detalles cosméticos…"
                />
                <p className="text-xs leading-relaxed text-muted-foreground">
                  Se usa al vender segunda mano: deja claro qué se está entregando y evita
                  reclamos.
                </p>
              </div>
            )}

            <div className="grid gap-3 sm:grid-cols-3">
              <div className="space-y-1.5">
                <Label htmlFor="marca">Marca</Label>
                <Input
                  id="marca"
                  value={datos.brand}
                  onChange={(evento) => actualizar('brand', evento.target.value)}
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="modelo">Modelo</Label>
                <Input
                  id="modelo"
                  value={datos.model}
                  onChange={(evento) => actualizar('model', evento.target.value)}
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="codigo-barras">Código de barras</Label>
                <Input
                  id="codigo-barras"
                  value={datos.barcode}
                  onChange={(evento) => actualizar('barcode', evento.target.value)}
                  className="font-mono"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="descripcion-articulo">Descripción</Label>
              <Textarea
                id="descripcion-articulo"
                rows={2}
                value={datos.description}
                onChange={(evento) => actualizar('description', evento.target.value)}
              />
            </div>
          </TabsContent>

          {/* ================= Precios ================= */}
          <TabsContent value="precios" className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="costo" required>
                Costo de adquisición
              </Label>
              <MoneyInput
                id="costo"
                step={PASO_PRECIO}
                min="0"
                value={datos.costPrice}
                onChange={(evento) => actualizar('costPrice', evento.target.value)}
                containerClassName="max-w-[200px]"
              />
              <p className="text-xs text-muted-foreground">
                Es la base del margen. No se muestra a los técnicos.
              </p>
            </div>

            <Separator />

            {/* --- Los cuatro niveles de venta --- */}
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-3 rounded-md border p-3">
                <p className="text-sm font-medium">Distribuidor</p>

                <div className="space-y-1.5">
                  <Label htmlFor="precio-distribuidor">Precio de venta</Label>
                  <MoneyInput
                    id="precio-distribuidor"
                    step={PASO_PRECIO}
                    min="0"
                    value={datos.priceDistributor}
                    onChange={(evento) =>
                      actualizar('priceDistributor', evento.target.value)
                    }
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="min-distribuidor">Mínimo autorizado</Label>
                  <MoneyInput
                    id="min-distribuidor"
                    step={PASO_PRECIO}
                    min="0"
                    value={datos.priceDistributorMin}
                    onChange={(evento) =>
                      actualizar('priceDistributorMin', evento.target.value)
                    }
                    invalid={minDistribuidor > distribuidor && distribuidor > 0}
                  />
                  <p className="text-xs leading-relaxed text-muted-foreground">
                    Por debajo de este valor solo puede vender un administrador.
                  </p>
                </div>

                {distribuidor > 0 && costo > 0 && (
                  <p className="text-xs text-muted-foreground">
                    Margen: {margenDistribuidor.toFixed(1)} %
                  </p>
                )}
              </div>

              <div className="space-y-3 rounded-md border p-3">
                <p className="text-sm font-medium">Cliente final</p>

                <div className="space-y-1.5">
                  <Label htmlFor="precio-cliente" required>
                    Precio de venta
                  </Label>
                  <MoneyInput
                    id="precio-cliente"
                    step={PASO_PRECIO}
                    min="0"
                    value={datos.priceEndUser}
                    onChange={(evento) => actualizar('priceEndUser', evento.target.value)}
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="min-cliente">Mínimo autorizado</Label>
                  <MoneyInput
                    id="min-cliente"
                    step={PASO_PRECIO}
                    min="0"
                    value={datos.priceEndUserMin}
                    onChange={(evento) =>
                      actualizar('priceEndUserMin', evento.target.value)
                    }
                    invalid={minClienteFinal > clienteFinal && clienteFinal > 0}
                  />
                  <p className="text-xs leading-relaxed text-muted-foreground">
                    El margen que queda para negociar en el mostrador.
                  </p>
                </div>

                {clienteFinal > 0 && costo > 0 && (
                  <p className="text-xs text-muted-foreground">
                    Margen: {margenClienteFinal.toFixed(1)} %
                  </p>
                )}
              </div>
            </div>

            {/* --- Problemas que bloquean el guardado --- */}
            {problemas.length > 0 && (
              <div className="flex gap-2.5 rounded-md border border-destructive/30 bg-destructive/5 p-3">
                <AlertCircle className="mt-0.5 size-4 shrink-0 text-destructive" />
                <ul className="space-y-1 text-sm leading-relaxed text-destructive">
                  {problemas.map((problema) => (
                    <li key={problema}>{problema}</li>
                  ))}
                </ul>
              </div>
            )}

            {/* --- Avisos que no bloquean --- */}
            {avisos.length > 0 && problemas.length === 0 && (
              <div className="flex gap-2.5 rounded-md border border-amber-500/40 bg-amber-500/[0.06] p-3">
                <Info className="mt-0.5 size-4 shrink-0 text-amber-600 dark:text-amber-400" />
                <ul className="space-y-1 text-sm leading-relaxed text-muted-foreground">
                  {avisos.map((aviso) => (
                    <li key={aviso}>{aviso}</li>
                  ))}
                </ul>
              </div>
            )}

            <div className="space-y-1.5">
              <Label htmlFor="impuesto">Impuesto aplicable</Label>
              <NumberInput
                id="impuesto"
                step={PASO_PRECIO}
                min="0"
                max="100"
                value={datos.taxRate}
                onChange={(evento) => actualizar('taxRate', evento.target.value)}
                containerClassName="max-w-[140px]"
                suffix="%"
              />
            </div>
          </TabsContent>

          {/* ================= Existencias ================= */}
          <TabsContent value="existencias" className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              {!esEdicion && (
                <div className="space-y-1.5">
                  <Label htmlFor="existencia-inicial">Existencia inicial</Label>
                  <NumberInput
                    id="existencia-inicial"
                    min="0"
                    value={datos.stockQty}
                    onChange={(evento) => actualizar('stockQty', evento.target.value)}
                    suffix="unidades"
                  />
                  <p className="text-xs leading-relaxed text-muted-foreground">
                    Entra como movimiento de compra, para que el kardex cuadre desde el
                    primer día.
                  </p>
                </div>
              )}

              <div className="space-y-1.5">
                <Label htmlFor="minimo">Mínimo para avisar de reposición</Label>
                <NumberInput
                  id="minimo"
                  min="0"
                  value={datos.reorderLevel}
                  onChange={(evento) => actualizar('reorderLevel', evento.target.value)}
                  suffix="unidades"
                />
                <p className="text-xs text-muted-foreground">
                  Con 0 no se avisa de este artículo.
                </p>
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-3">
              <div className="space-y-1.5">
                <Label htmlFor="unidad">Unidad</Label>
                <Input
                  id="unidad"
                  value={datos.unit}
                  onChange={(evento) => actualizar('unit', evento.target.value)}
                  placeholder="unidad, metro, caja…"
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="ubicacion">Ubicación en bodega</Label>
                <Input
                  id="ubicacion"
                  value={datos.location}
                  onChange={(evento) => actualizar('location', evento.target.value)}
                  placeholder="Estante A-3"
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="proveedor">Proveedor</Label>
                <Input
                  id="proveedor"
                  value={datos.supplier}
                  onChange={(evento) => actualizar('supplier', evento.target.value)}
                />
              </div>
            </div>

            <Separator />

            <div className="flex items-start justify-between gap-4 rounded-md border p-3">
              <div className="space-y-0.5">
                <Label htmlFor="tiene-garantia">Se vende con garantía</Label>
                <p className="text-xs leading-relaxed text-muted-foreground">
                  Al venderlo o instalarlo se emitirá el registro de garantía
                  correspondiente.
                </p>
              </div>

              <Switch
                id="tiene-garantia"
                checked={datos.hasWarranty}
                onCheckedChange={(valor) => {
                  actualizar('hasWarranty', valor);
                  if (!valor) actualizar('warrantyMonths', '0');
                }}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="meses-garantia-articulo">Garantía del artículo</Label>
              <NumberInput
                id="meses-garantia-articulo"
                min="0"
                max="240"
                value={datos.warrantyMonths}
                onChange={(evento) => actualizar('warrantyMonths', evento.target.value)}
                disabled={!datos.hasWarranty}
                containerClassName="max-w-[140px]"
                suffix="meses"
              />
              {datos.condition !== 'NEW' && datos.hasWarranty && (
                <p className="text-xs leading-relaxed text-muted-foreground">
                  En segunda mano suele ofrecerse una garantía corta (1 a 3 meses) que
                  cubra solo el funcionamiento.
                </p>
              )}
            </div>

            <div className="flex items-start justify-between gap-4 rounded-md border p-3">
              <div className="space-y-0.5">
                <Label htmlFor="control-serie">Se controla por número de serie</Label>
                <p className="text-xs leading-relaxed text-muted-foreground">
                  Para equipos y discos, donde interesa saber qué unidad concreta se
                  vendio.
                </p>
              </div>

              <Switch
                id="control-serie"
                checked={datos.trackSerial}
                onCheckedChange={(valor) => actualizar('trackSerial', valor)}
              />
            </div>

            {esEdicion && (
              <div className="flex items-start justify-between gap-4 rounded-md border p-3">
                <div className="space-y-0.5">
                  <Label htmlFor="activo">Artículo activo</Label>
                  <p className="text-xs leading-relaxed text-muted-foreground">
                    Al desactivarlo deja de aparecer en las búsquedas de ordenes y ventas,
                    pero su historial se conserva.
                  </p>
                </div>

                <Switch
                  id="activo"
                  checked={datos.isActive}
                  onCheckedChange={(valor) => actualizar('isActive', valor)}
                />
              </div>
            )}
          </TabsContent>
        </Tabs>

        {/* Resumen de precios siempre visible al pie */}
        {clienteFinal > 0 && (
          <div
            className={cn(
              'flex flex-wrap items-center justify-between gap-3 rounded-md px-3 py-2.5 text-sm',
              problemas.length > 0 ? 'bg-destructive/5' : 'bg-muted/60',
            )}
          >
            <span className="text-muted-foreground">
              Costo {formatMoney(costo)} · Distribuidor {formatMoney(distribuidor)} ·
              Cliente final {formatMoney(clienteFinal)}
            </span>
            <span className="font-mono tabular-nums">
              Margen {margenClienteFinal.toFixed(1)} %
            </span>
          </div>
        )}

        <DialogFooter>
          <Button variant="outline" onClick={() => cambiarAbierto(false)}>
            Cancelar
          </Button>
          <Button
            disabled={!puedeGuardar}
            loading={guardar.isPending}
            onClick={() => guardar.mutate()}
          >
            {esEdicion ? 'Guardar cambios' : 'Crear artículo'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
