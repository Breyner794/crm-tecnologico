import { useEffect, useState, type ReactNode } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertCircle, Check, Loader2, Plus, Tag, Trash2, X } from 'lucide-react';
import { toast } from 'sonner';

import { equipmentApi } from '@/api';
import { ApiError } from '@/lib/api-client';
import { queryKeys } from '@/lib/query-client';
import { useDebouncedValue } from '@/hooks/use-debounced-value';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { Input, Textarea } from '@/components/ui/input';
import {
  Label,
  Separator,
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
import { ETIQUETAS_TIPO_EQUIPO } from '@/components/shared/status-badge';
import type { Equipment, EquipmentType } from '@/types';

interface EquipmentDialogProps {
  customerId: string;
  trigger: ReactNode;
  /** Equipo a editar. Sin él, el diálogo registra uno nuevo. */
  equipment?: Equipment;
  onSaved?: () => void;
  /**
   * Recibe el equipo recién creado. Lo usa el diálogo de enlace para
   * seleccionarlo automáticamente: quien acaba de registrar un equipo
   * en mitad de una orden es porque quiere enlazar ese mismo.
   */
  onCreated?: (equipo: Equipment) => void;
}

// ---------------------------------------------------------------------
//  Catálogos de la ficha técnica
//
//  Son las opciones que se ven a diario en el mostrador. Todas admiten
//  «Otro» con campo libre, porque siempre entra un equipo raro.
// ---------------------------------------------------------------------

const OPCIONES_RAM = [
  '2 GB',
  '4 GB',
  '8 GB',
  '12 GB',
  '16 GB',
  '24 GB',
  '32 GB',
  '64 GB',
];

const OPCIONES_RAM_TIPO = ['DDR3', 'DDR4', 'DDR5', 'LPDDR4', 'LPDDR5'];

const OPCIONES_ALMACENAMIENTO = [
  'HDD mecánico',
  'SSD SATA 2.5"',
  'SSD M.2 NVMe',
  'SSD M.2 SATA',
  'eMMC',
];

const OPCIONES_SO = [
  'Windows 11 Pro',
  'Windows 11 Home',
  'Windows 10 Pro',
  'Windows 10 Home',
  'macOS',
  'Ubuntu / Linux',
  'Android',
  'iOS',
  'Chrome OS',
  'Sin sistema operativo',
];

/** Tipos a los que se les pide la ficha de cómputo completa. */
const TIPOS_CON_FICHA: EquipmentType[] = [
  'LAPTOP',
  'DESKTOP',
  'ALL_IN_ONE',
  'SERVER',
  'PHONE',
  'TABLET',
  'CONSOLE',
];

// Radix no acepta cadena vacía como valor de opción, así que los dos
// casos especiales de los selects viajan con un valor centinela.
const SIN_DATO = '__sin_dato__';
const OTRO = '__otro__';

/** Claves que el formulario gestiona con campo propio. */
const CLAVES_PROPIAS = [
  'cpu',
  'ram',
  'ramTipo',
  'ramAmpliable',
  'almacenamiento',
  'sistemaOperativo',
  'pantalla',
];

/**
 * Nombres con los que pueden venir las claves de `specs`.
 *
 * Las fichas antiguas se escribieron a mano (`disco`, `so`, `procesador`),
 * y al editar un equipo hay que reconocerlas para no perder el dato ni
 * duplicarlo en «Otros datos».
 */
const ALIAS_CLAVES: Record<string, string> = {
  cpu: 'cpu',
  procesador: 'cpu',
  processor: 'cpu',
  ram: 'ram',
  memoria: 'ram',
  memoriaram: 'ram',
  ramtipo: 'ramTipo',
  tiporam: 'ramTipo',
  tipoderam: 'ramTipo',
  tipodememoria: 'ramTipo',
  ramampliable: 'ramAmpliable',
  ampliable: 'ramAmpliable',
  memoriaampliable: 'ramAmpliable',
  almacenamiento: 'almacenamiento',
  disco: 'almacenamiento',
  discos: 'almacenamiento',
  discoduro: 'almacenamiento',
  storage: 'almacenamiento',
  sistemaoperativo: 'sistemaOperativo',
  so: 'sistemaOperativo',
  os: 'sistemaOperativo',
  sistema: 'sistemaOperativo',
  pantalla: 'pantalla',
  display: 'pantalla',
  screen: 'pantalla',
};

interface FilaAlmacenamiento {
  id: string;
  tipo: string;
  capacidad: string;
}

interface FilaLibre {
  id: string;
  clave: string;
  valor: string;
}

interface Formulario {
  tipo: EquipmentType;
  marca: string;
  modelo: string;
  serie: string;
  etiqueta: string;
  notas: string;
  cpu: string;
  ram: string;
  ramLibre: boolean;
  ramTipo: string;
  ramAmpliable: string;
  almacenamiento: FilaAlmacenamiento[];
  sistemaOperativo: string;
  soLibre: boolean;
  pantalla: string;
  otros: FilaLibre[];
  accesorios: string[];
}

const VACIO: Formulario = {
  tipo: 'LAPTOP',
  marca: '',
  modelo: '',
  serie: '',
  etiqueta: '',
  notas: '',
  cpu: '',
  ram: '',
  ramLibre: false,
  ramTipo: '',
  ramAmpliable: '',
  almacenamiento: [],
  sistemaOperativo: '',
  soLibre: false,
  pantalla: '',
  otros: [],
  accesorios: [],
};

let secuencia = 0;

/** Identificador solo para la lista de React: nunca se guarda. */
function nuevaId(): string {
  secuencia += 1;
  return `fila-${secuencia}`;
}

/** Deja la clave comparable: sin acentos, sin separadores y en minúsculas. */
function normalizarClave(clave: string): string {
  return clave
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-zA-Z0-9]/g, '')
    .toLowerCase();
}

/** Clave que se guardará para un dato libre: `Tarjeta gráfica` → `tarjetaGrafica`. */
function claveGuardable(texto: string): string {
  const partes = texto
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .split(/[^a-zA-Z0-9]+/)
    .filter(Boolean);

  if (partes.length === 0) return '';

  return partes
    .map((parte, indice) =>
      indice === 0
        ? parte.toLowerCase()
        : parte.charAt(0).toUpperCase() + parte.slice(1).toLowerCase(),
    )
    .join('');
}

function aTexto(valor: unknown): string {
  if (valor === null || valor === undefined) return '';
  if (typeof valor === 'object') return JSON.stringify(valor);
  return String(valor);
}

/** Lo que haya en `ramAmpliable`: texto, booleano o nada. */
function leerAmpliable(valor: unknown): string | null {
  const texto = normalizarClave(aTexto(valor));
  if (['si', 'sí', 'true', '1', 'yes'].includes(texto)) return 'si';
  if (['no', 'false', '0'].includes(texto)) return 'no';
  return null;
}

/** Reparte las claves de `specs` entre los campos propios y «Otros datos». */
function leerFicha(specs: Equipment['specs']): Pick<
  Formulario,
  | 'cpu'
  | 'ram'
  | 'ramLibre'
  | 'ramTipo'
  | 'ramAmpliable'
  | 'almacenamiento'
  | 'sistemaOperativo'
  | 'soLibre'
  | 'pantalla'
  | 'otros'
> {
  const simples: Record<string, string> = {};
  const almacenamiento: FilaAlmacenamiento[] = [];
  const otros: FilaLibre[] = [];

  for (const [clave, valor] of Object.entries(specs ?? {})) {
    const destino = ALIAS_CLAVES[normalizarClave(clave)];

    if (destino === 'almacenamiento') {
      const unidades = Array.isArray(valor) ? valor : [valor];

      for (const unidad of unidades) {
        if (unidad && typeof unidad === 'object') {
          const fila = unidad as Record<string, unknown>;
          almacenamiento.push({
            id: nuevaId(),
            tipo: aTexto(fila.tipo).trim(),
            capacidad: aTexto(fila.capacidad ?? fila.tamano ?? fila.size).trim(),
          });
          continue;
        }

        const texto = aTexto(unidad).trim();
        // Formato antiguo (`disco: "SSD 240 GB"`): se conserva íntegro en
        // la capacidad en vez de adivinar el tipo.
        if (texto) almacenamiento.push({ id: nuevaId(), tipo: '', capacidad: texto });
      }

      continue;
    }

    if (destino === 'ramAmpliable') {
      const ampliable = leerAmpliable(valor);
      if (ampliable && !simples.ramAmpliable) {
        simples.ramAmpliable = ampliable;
        continue;
      }
    } else if (destino && !simples[destino]) {
      const texto = aTexto(valor).trim();
      if (texto) {
        simples[destino] = texto;
        continue;
      }
      continue;
    }

    const texto = aTexto(valor).trim();
    if (texto) otros.push({ id: nuevaId(), clave, valor: texto });
  }

  const ram = simples.ram ?? '';
  const sistemaOperativo = simples.sistemaOperativo ?? '';

  return {
    cpu: simples.cpu ?? '',
    ram,
    ramLibre: Boolean(ram) && !OPCIONES_RAM.includes(ram),
    ramTipo: simples.ramTipo ?? '',
    ramAmpliable: simples.ramAmpliable ?? '',
    almacenamiento,
    sistemaOperativo,
    soLibre: Boolean(sistemaOperativo) && !OPCIONES_SO.includes(sistemaOperativo),
    pantalla: simples.pantalla ?? '',
    otros,
  };
}

/** Los accesorios se guardan como JSON libre; pueden venir en varias formas. */
function leerAccesorios(valor: unknown): string[] {
  if (!Array.isArray(valor)) return [];

  return valor
    .map((item) => {
      if (item && typeof item === 'object') {
        return aTexto((item as Record<string, unknown>).name ?? '').trim();
      }
      return aTexto(item).trim();
    })
    .filter(Boolean);
}

/**
 * Registro y edición de un equipo del cliente.
 *
 * La ficha técnica está guiada campo por campo: en el mostrador se
 * transcribe lo que dice la etiqueta del equipo, y un desplegable con las
 * opciones habituales se llena más rápido y más parejo que un cuadro de
 * texto libre. Lo que no encaje sigue cabiendo en «Otros datos», para que
 * `specs` no pierda la flexibilidad que tenía.
 */
export function EquipmentDialog({
  customerId,
  trigger,
  equipment,
  onSaved,
  onCreated,
}: EquipmentDialogProps) {
  const queryClient = useQueryClient();
  const esEdicion = Boolean(equipment);
  const [abierto, setAbierto] = useState(false);
  const [datos, setDatos] = useState<Formulario>(VACIO);
  const [nuevoAccesorio, setNuevoAccesorio] = useState('');
  const [prefijoElegido, setPrefijoElegido] = useState('');

  // Al abrir se parte de cero o de lo que ya tenga el equipo.
  useEffect(() => {
    if (!abierto) return;

    if (equipment) {
      setDatos({
        ...VACIO,
        tipo: equipment.type,
        marca: equipment.brand ?? '',
        modelo: equipment.model ?? '',
        serie: equipment.serialNumber ?? '',
        etiqueta: equipment.internalTag ?? '',
        notas: equipment.notes ?? '',
        accesorios: leerAccesorios(equipment.accessories),
        ...leerFicha(equipment.specs),
      });
    } else {
      setDatos(VACIO);
    }

    setNuevoAccesorio('');
    setPrefijoElegido('');
  }, [abierto, equipment]);

  const actualizar = <K extends keyof Formulario>(clave: K, valor: Formulario[K]) =>
    setDatos((actual) => ({ ...actual, [clave]: valor }));

  // --- Etiqueta interna ---

  const prefijos = useQuery({
    queryKey: ['equipment', 'tag-prefixes'],
    queryFn: () => equipmentApi.tagPrefixes(),
    enabled: abierto,
    staleTime: 60_000,
  });

  const etiquetaLimpia = datos.etiqueta.trim();
  const etiquetaConsultada = useDebouncedValue(etiquetaLimpia, 400);

  const comprobacion = useQuery({
    queryKey: ['equipment', 'tag-check', etiquetaConsultada, equipment?.id ?? null],
    queryFn: () => equipmentApi.checkTag(etiquetaConsultada, equipment?.id),
    enabled: abierto && etiquetaConsultada.length > 0,
    staleTime: 10_000,
    retry: false,
  });

  const comprobando =
    etiquetaLimpia.length > 0 &&
    (etiquetaConsultada !== etiquetaLimpia || comprobacion.isFetching);

  const estadoEtiqueta =
    !comprobando && etiquetaConsultada === etiquetaLimpia ? comprobacion.data : undefined;

  const etiquetaOcupada = estadoEtiqueta?.disponible === false;

  const sugerir = useMutation({
    mutationFn: (prefijo: string) => equipmentApi.suggestTag(prefijo),
    onSuccess: (sugerencia) => actualizar('etiqueta', sugerencia.siguiente),
  });

  // --- Guardado ---

  const guardar = useMutation({
    mutationFn: () => {
      const ficha: Record<string, unknown> = {};

      if (datos.cpu.trim()) ficha.cpu = datos.cpu.trim();
      if (datos.ram.trim()) ficha.ram = datos.ram.trim();
      if (datos.ramTipo) ficha.ramTipo = datos.ramTipo;
      if (datos.ramAmpliable) ficha.ramAmpliable = datos.ramAmpliable;
      if (datos.sistemaOperativo.trim())
        ficha.sistemaOperativo = datos.sistemaOperativo.trim();
      if (datos.pantalla.trim()) ficha.pantalla = datos.pantalla.trim();

      const unidades = datos.almacenamiento
        .map((fila) => ({ tipo: fila.tipo.trim(), capacidad: fila.capacidad.trim() }))
        .filter((fila) => fila.tipo || fila.capacidad);

      if (unidades.length > 0) ficha.almacenamiento = unidades;

      for (const fila of datos.otros) {
        const clave = claveGuardable(fila.clave);
        const valor = fila.valor.trim();
        // Una clave libre no debe pisar un campo propio del formulario.
        if (!clave || !valor || CLAVES_PROPIAS.includes(clave) || clave in ficha) continue;
        ficha[clave] = valor;
      }

      const cuerpo = {
        type: datos.tipo,
        brand: datos.marca.trim() || undefined,
        model: datos.modelo.trim() || undefined,
        serialNumber: datos.serie.trim() || undefined,
        internalTag: etiquetaLimpia || undefined,
        notes: datos.notas.trim() || undefined,
        // En edición se envía el objeto vacío para que un dato borrado
        // a mano desaparezca de verdad de la ficha.
        specs: Object.keys(ficha).length > 0 ? ficha : esEdicion ? {} : undefined,
        accessories:
          datos.accesorios.length > 0 ? datos.accesorios : esEdicion ? [] : undefined,
      };

      return esEdicion
        ? equipmentApi.update(equipment!.id, cuerpo)
        : equipmentApi.create({ ...cuerpo, customerId });
    },
    onSuccess: (equipo) => {
      toast.success(esEdicion ? 'Equipo actualizado' : 'Equipo registrado');
      void queryClient.invalidateQueries({
        queryKey: queryKeys.customers.history(equipment?.customerId ?? customerId),
      });
      void queryClient.invalidateQueries({ queryKey: queryKeys.equipment.all });
      setAbierto(false);
      if (!esEdicion) onCreated?.(equipo);
      onSaved?.();
    },
  });

  // El backend rechaza la etiqueta repetida con un 409; conviene verlo
  // junto al campo y no solo en el aviso que se va.
  const conflicto =
    guardar.error instanceof ApiError && guardar.error.isConflict
      ? guardar.error.message
      : null;

  const agregarAccesorio = () => {
    const limpio = nuevoAccesorio.trim();
    if (!limpio || datos.accesorios.includes(limpio)) return;

    actualizar('accesorios', [...datos.accesorios, limpio]);
    setNuevoAccesorio('');
  };

  const cambiarUnidad = (id: string, campo: 'tipo' | 'capacidad', valor: string) =>
    actualizar(
      'almacenamiento',
      datos.almacenamiento.map((fila) =>
        fila.id === id ? { ...fila, [campo]: valor } : fila,
      ),
    );

  const cambiarOtro = (id: string, campo: 'clave' | 'valor', valor: string) =>
    actualizar(
      'otros',
      datos.otros.map((fila) => (fila.id === id ? { ...fila, [campo]: valor } : fila)),
    );

  // Para un monitor o una impresora no se pide CPU ni RAM, pero si la
  // ficha guardada ya los trae se muestran igual para no borrarlos.
  const hayDatosDeComputo = Boolean(
    datos.cpu ||
      datos.ram ||
      datos.ramTipo ||
      datos.ramAmpliable ||
      datos.sistemaOperativo ||
      datos.almacenamiento.length > 0,
  );

  const mostrarComputo = TIPOS_CON_FICHA.includes(datos.tipo) || hayDatosDeComputo;

  const puedeGuardar =
    Boolean(datos.marca.trim() || datos.modelo.trim() || datos.serie.trim()) &&
    !etiquetaOcupada;

  return (
    <Dialog open={abierto} onOpenChange={setAbierto}>
      <DialogTrigger asChild>{trigger}</DialogTrigger>

      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>{esEdicion ? 'Editar equipo' : 'Registrar un equipo'}</DialogTitle>
          <DialogDescription>
            Con el equipo registrado, cada orden queda enlazada a él y se puede consultar
            todo su historial de reparaciones.
          </DialogDescription>
        </DialogHeader>

        <Tabs defaultValue="identificacion">
          <TabsList className="h-auto w-full flex-wrap justify-start">
            <TabsTrigger value="identificacion">Equipo</TabsTrigger>
            <TabsTrigger value="ficha">Ficha técnica</TabsTrigger>
            <TabsTrigger value="entrega">Accesorios y notas</TabsTrigger>
          </TabsList>

          {/* ================= Identificación ================= */}
          <TabsContent value="identificacion" className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-3">
              <div className="space-y-1.5">
                <Label htmlFor="tipo-equipo">Tipo</Label>
                <Select
                  value={datos.tipo}
                  onValueChange={(valor) => actualizar('tipo', valor as EquipmentType)}
                >
                  <SelectTrigger id="tipo-equipo">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {Object.entries(ETIQUETAS_TIPO_EQUIPO).map(([valor, nombre]) => (
                      <SelectItem key={valor} value={valor}>
                        {nombre}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="marca-equipo">Marca</Label>
                <Input
                  id="marca-equipo"
                  value={datos.marca}
                  onChange={(evento) => actualizar('marca', evento.target.value)}
                  placeholder="Lenovo, HP, Dell…"
                  autoFocus
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="modelo-equipo">Modelo</Label>
                <Input
                  id="modelo-equipo"
                  value={datos.modelo}
                  onChange={(evento) => actualizar('modelo', evento.target.value)}
                  placeholder="ThinkPad T480"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="serie-equipo">Número de serie</Label>
              <Input
                id="serie-equipo"
                value={datos.serie}
                onChange={(evento) => actualizar('serie', evento.target.value.toUpperCase())}
                placeholder="PF1A2B3C"
                className="font-mono"
              />
              <p className="text-xs leading-relaxed text-muted-foreground">
                Permite encontrar el equipo en el mostrador sin buscar al cliente.
              </p>
            </div>

            <Separator />

            {/* --- Etiqueta interna con consecutivo --- */}
            <div className="space-y-2">
              <Label htmlFor="etiqueta-equipo">Etiqueta interna</Label>

              <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
                <Select
                  value={prefijoElegido || undefined}
                  onValueChange={(prefijo) => {
                    setPrefijoElegido(prefijo);
                    sugerir.mutate(prefijo);
                  }}
                  disabled={!prefijos.data?.length}
                >
                  <SelectTrigger aria-label="Usar un consecutivo configurado">
                    <SelectValue placeholder="Usar un consecutivo…" />
                  </SelectTrigger>
                  <SelectContent>
                    {(prefijos.data ?? []).map((consecutivo) => (
                      <SelectItem key={consecutivo.prefix} value={consecutivo.prefix}>
                        {consecutivo.prefix} · siguiente {consecutivo.siguiente}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>

                <Input
                  id="etiqueta-equipo"
                  value={datos.etiqueta}
                  onChange={(evento) => actualizar('etiqueta', evento.target.value)}
                  placeholder="PC-0007 o la que se pega al equipo"
                  className="font-mono"
                  invalid={etiquetaOcupada}
                />
              </div>

              {/* Estado de la comprobación, siempre junto al campo. */}
              {etiquetaLimpia.length > 0 && (
                <div className="flex items-start gap-1.5 text-xs leading-relaxed">
                  {comprobando && (
                    <>
                      <Loader2 className="mt-0.5 size-3.5 shrink-0 animate-spin text-muted-foreground" />
                      <span className="text-muted-foreground">Comprobando la etiqueta…</span>
                    </>
                  )}

                  {!comprobando && estadoEtiqueta?.disponible && (
                    <>
                      <Check className="mt-0.5 size-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                      <span className="text-emerald-600 dark:text-emerald-400">
                        Etiqueta libre: se puede usar.
                      </span>
                    </>
                  )}

                  {!comprobando && etiquetaOcupada && (
                    <>
                      <AlertCircle className="mt-0.5 size-3.5 shrink-0 text-destructive" />
                      <span className="text-destructive">
                        {estadoEtiqueta?.motivo ?? 'Esa etiqueta ya está en uso.'}
                      </span>
                    </>
                  )}
                </div>
              )}

              {conflicto && !etiquetaOcupada && (
                <div className="flex items-start gap-1.5 text-xs leading-relaxed text-destructive">
                  <AlertCircle className="mt-0.5 size-3.5 shrink-0" />
                  <span>{conflicto}</span>
                </div>
              )}

              {prefijos.isSuccess && prefijos.data.length === 0 && (
                <p className="flex items-start gap-1.5 text-xs leading-relaxed text-muted-foreground">
                  <Tag className="mt-0.5 size-3.5 shrink-0" />
                  <span>
                    No hay consecutivos configurados. Se crean desde Configuración, en
                    etiquetas de equipos.
                  </span>
                </p>
              )}
            </div>
          </TabsContent>

          {/* ================= Ficha técnica ================= */}
          <TabsContent value="ficha" className="space-y-4">
            {mostrarComputo && (
              <>
                <div className="space-y-1.5">
                  <Label htmlFor="ficha-cpu">CPU / Procesador</Label>
                  <Input
                    id="ficha-cpu"
                    value={datos.cpu}
                    onChange={(evento) => actualizar('cpu', evento.target.value)}
                    placeholder="Intel Core i5-8350U o Ryzen 5 5500U"
                  />
                  <p className="text-xs leading-relaxed text-muted-foreground">
                    Marca, familia y modelo tal como aparece en la etiqueta del equipo.
                  </p>
                </div>

                {/* --- Memoria --- */}
                <div className="space-y-2 rounded-md border p-3">
                  <p className="text-sm font-medium">RAM / Memoria</p>

                  <div className="grid gap-3 sm:grid-cols-3">
                    <div className="space-y-1.5">
                      <Label htmlFor="ficha-ram">Cantidad</Label>
                      {datos.ramLibre ? (
                        <Input
                          id="ficha-ram"
                          value={datos.ram}
                          onChange={(evento) => actualizar('ram', evento.target.value)}
                          placeholder="8 GB"
                        />
                      ) : (
                        <Select
                          value={datos.ram || SIN_DATO}
                          onValueChange={(valor) => {
                            if (valor === OTRO) {
                              actualizar('ramLibre', true);
                              actualizar('ram', '');
                              return;
                            }
                            actualizar('ram', valor === SIN_DATO ? '' : valor);
                          }}
                        >
                          <SelectTrigger id="ficha-ram">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value={SIN_DATO}>Sin dato</SelectItem>
                            {OPCIONES_RAM.map((opcion) => (
                              <SelectItem key={opcion} value={opcion}>
                                {opcion}
                              </SelectItem>
                            ))}
                            <SelectItem value={OTRO}>Otro…</SelectItem>
                          </SelectContent>
                        </Select>
                      )}
                      {datos.ramLibre && (
                        <button
                          type="button"
                          onClick={() => {
                            actualizar('ramLibre', false);
                            actualizar('ram', '');
                          }}
                          className="text-xs text-muted-foreground underline-offset-2 hover:underline"
                        >
                          Volver a la lista
                        </button>
                      )}
                    </div>

                    <div className="space-y-1.5">
                      <Label htmlFor="ficha-ram-tipo">Tipo</Label>
                      <Select
                        value={datos.ramTipo || SIN_DATO}
                        onValueChange={(valor) =>
                          actualizar('ramTipo', valor === SIN_DATO ? '' : valor)
                        }
                      >
                        <SelectTrigger id="ficha-ram-tipo">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value={SIN_DATO}>Sin dato</SelectItem>
                          {OPCIONES_RAM_TIPO.map((opcion) => (
                            <SelectItem key={opcion} value={opcion}>
                              {opcion}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>

                    <div className="space-y-1.5">
                      <Label htmlFor="ficha-ram-ampliable">¿Ampliable?</Label>
                      <Select
                        value={datos.ramAmpliable || SIN_DATO}
                        onValueChange={(valor) =>
                          actualizar('ramAmpliable', valor === SIN_DATO ? '' : valor)
                        }
                      >
                        <SelectTrigger id="ficha-ram-ampliable">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value={SIN_DATO}>Sin dato</SelectItem>
                          <SelectItem value="si">Sí, tiene ranura libre</SelectItem>
                          <SelectItem value="no">No, va soldada</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                  </div>
                </div>

                {/* --- Almacenamiento: puede haber más de una unidad --- */}
                <div className="space-y-2 rounded-md border p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-sm font-medium">Almacenamiento</p>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() =>
                        actualizar('almacenamiento', [
                          ...datos.almacenamiento,
                          { id: nuevaId(), tipo: '', capacidad: '' },
                        ])
                      }
                    >
                      <Plus />
                      Agregar unidad
                    </Button>
                  </div>

                  {datos.almacenamiento.length === 0 ? (
                    <p className="text-xs leading-relaxed text-muted-foreground">
                      Agrega una unidad por cada disco del equipo: por ejemplo SSD M.2 NVMe
                      de 256 GB más HDD mecánico de 1 TB.
                    </p>
                  ) : (
                    <div className="space-y-2">
                      {datos.almacenamiento.map((fila, indice) => {
                        // Si la ficha venía con un tipo que no está en el
                        // catálogo, se ofrece igual para no perderlo.
                        const opciones = OPCIONES_ALMACENAMIENTO.includes(fila.tipo)
                          ? OPCIONES_ALMACENAMIENTO
                          : [...OPCIONES_ALMACENAMIENTO, fila.tipo].filter(Boolean);

                        return (
                          <div
                            key={fila.id}
                            className="grid gap-2 sm:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)_auto]"
                          >
                            <div className="space-y-1">
                              <Label
                                htmlFor={`almacenamiento-tipo-${fila.id}`}
                                className="text-xs font-normal text-muted-foreground"
                              >
                                Tipo
                              </Label>
                              <Select
                                value={fila.tipo || SIN_DATO}
                                onValueChange={(valor) =>
                                  cambiarUnidad(
                                    fila.id,
                                    'tipo',
                                    valor === SIN_DATO ? '' : valor,
                                  )
                                }
                              >
                                <SelectTrigger id={`almacenamiento-tipo-${fila.id}`}>
                                  <SelectValue />
                                </SelectTrigger>
                                <SelectContent>
                                  <SelectItem value={SIN_DATO}>Sin dato</SelectItem>
                                  {opciones.map((opcion) => (
                                    <SelectItem key={opcion} value={opcion}>
                                      {opcion}
                                    </SelectItem>
                                  ))}
                                </SelectContent>
                              </Select>
                            </div>

                            <div className="space-y-1">
                              <Label
                                htmlFor={`almacenamiento-capacidad-${fila.id}`}
                                className="text-xs font-normal text-muted-foreground"
                              >
                                Capacidad
                              </Label>
                              <Input
                                id={`almacenamiento-capacidad-${fila.id}`}
                                value={fila.capacidad}
                                onChange={(evento) =>
                                  cambiarUnidad(fila.id, 'capacidad', evento.target.value)
                                }
                                placeholder="480 GB o 1 TB"
                              />
                            </div>

                            <div className="flex items-end">
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon"
                                onClick={() =>
                                  actualizar(
                                    'almacenamiento',
                                    datos.almacenamiento.filter(
                                      (item) => item.id !== fila.id,
                                    ),
                                  )
                                }
                                aria-label={`Quitar la unidad ${indice + 1}`}
                              >
                                <Trash2 />
                              </Button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* --- Sistema operativo --- */}
                <div className="space-y-1.5">
                  <Label htmlFor="ficha-so">Sistema operativo</Label>
                  {datos.soLibre ? (
                    <Input
                      id="ficha-so"
                      value={datos.sistemaOperativo}
                      onChange={(evento) =>
                        actualizar('sistemaOperativo', evento.target.value)
                      }
                      placeholder="Windows 8.1 Pro, Fedora 40…"
                    />
                  ) : (
                    <Select
                      value={datos.sistemaOperativo || SIN_DATO}
                      onValueChange={(valor) => {
                        if (valor === OTRO) {
                          actualizar('soLibre', true);
                          actualizar('sistemaOperativo', '');
                          return;
                        }
                        actualizar('sistemaOperativo', valor === SIN_DATO ? '' : valor);
                      }}
                    >
                      <SelectTrigger id="ficha-so">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value={SIN_DATO}>Sin dato</SelectItem>
                        {OPCIONES_SO.map((opcion) => (
                          <SelectItem key={opcion} value={opcion}>
                            {opcion}
                          </SelectItem>
                        ))}
                        <SelectItem value={OTRO}>Otro…</SelectItem>
                      </SelectContent>
                    </Select>
                  )}
                  {datos.soLibre && (
                    <button
                      type="button"
                      onClick={() => {
                        actualizar('soLibre', false);
                        actualizar('sistemaOperativo', '');
                      }}
                      className="text-xs text-muted-foreground underline-offset-2 hover:underline"
                    >
                      Volver a la lista
                    </button>
                  )}
                </div>
              </>
            )}

            <div className="space-y-1.5">
              <Label htmlFor="ficha-pantalla">Pantalla</Label>
              <Input
                id="ficha-pantalla"
                value={datos.pantalla}
                onChange={(evento) => actualizar('pantalla', evento.target.value)}
                placeholder='15.6" FHD 1920x1080'
              />
            </div>

            <Separator />

            {/* --- Datos libres: la ficha sigue aceptando cualquier clave --- */}
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <Label>Otros datos</Label>
                  <p className="text-xs leading-relaxed text-muted-foreground">
                    Tarjeta gráfica, batería, IMEI, contador de páginas… lo que convenga
                    anotar de este equipo.
                  </p>
                </div>

                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() =>
                    actualizar('otros', [
                      ...datos.otros,
                      { id: nuevaId(), clave: '', valor: '' },
                    ])
                  }
                >
                  <Plus />
                  Agregar dato
                </Button>
              </div>

              {datos.otros.map((fila) => (
                <div
                  key={fila.id}
                  className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)_auto]"
                >
                  <Input
                    value={fila.clave}
                    onChange={(evento) => cambiarOtro(fila.id, 'clave', evento.target.value)}
                    placeholder="Tarjeta gráfica"
                    aria-label="Nombre del dato"
                  />
                  <Input
                    value={fila.valor}
                    onChange={(evento) => cambiarOtro(fila.id, 'valor', evento.target.value)}
                    placeholder="NVIDIA MX150 2 GB"
                    aria-label="Valor del dato"
                  />
                  <div className="flex items-center">
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      onClick={() =>
                        actualizar(
                          'otros',
                          datos.otros.filter((item) => item.id !== fila.id),
                        )
                      }
                      aria-label={`Quitar ${fila.clave || 'el dato'}`}
                    >
                      <Trash2 />
                    </Button>
                  </div>
                </div>
              ))}
            </div>

            <p className="text-xs leading-relaxed text-muted-foreground">
              Déjalo vacío si no lo sabes. Se puede completar en la primera revisión.
            </p>
          </TabsContent>

          {/* ================= Accesorios y notas ================= */}
          <TabsContent value="entrega" className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="nuevo-accesorio">Accesorios que suele traer</Label>

              <div className="flex gap-2">
                <Input
                  id="nuevo-accesorio"
                  value={nuevoAccesorio}
                  onChange={(evento) => setNuevoAccesorio(evento.target.value)}
                  onKeyDown={(evento) => {
                    if (evento.key === 'Enter') {
                      evento.preventDefault();
                      agregarAccesorio();
                    }
                  }}
                  placeholder="cargador original, maletín…"
                />
                <Button
                  type="button"
                  variant="outline"
                  onClick={agregarAccesorio}
                  disabled={!nuevoAccesorio.trim()}
                >
                  <Plus />
                </Button>
              </div>

              {datos.accesorios.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {datos.accesorios.map((accesorio) => (
                    <Badge key={accesorio} variant="muted" className="gap-1 pr-1">
                      {accesorio}
                      <button
                        type="button"
                        onClick={() =>
                          actualizar(
                            'accesorios',
                            datos.accesorios.filter((item) => item !== accesorio),
                          )
                        }
                        className="rounded-sm transition-colors hover:text-destructive"
                        aria-label={`Quitar ${accesorio}`}
                      >
                        <X className="size-3" />
                      </button>
                    </Badge>
                  ))}
                </div>
              )}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="notas-equipo">Observaciones</Label>
              <Textarea
                id="notas-equipo"
                rows={3}
                value={datos.notas}
                onChange={(evento) => actualizar('notas', evento.target.value)}
                placeholder="Particularidades que conviene recordar de este equipo."
              />
            </div>
          </TabsContent>
        </Tabs>

        <DialogFooter>
          <Button variant="outline" onClick={() => setAbierto(false)}>
            Cancelar
          </Button>
          <Button
            disabled={!puedeGuardar}
            loading={guardar.isPending}
            onClick={() => guardar.mutate()}
          >
            {esEdicion ? 'Guardar cambios' : 'Registrar equipo'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
