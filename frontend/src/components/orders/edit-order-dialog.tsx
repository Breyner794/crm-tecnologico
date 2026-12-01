import { useEffect, useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import { toast } from 'sonner';

import { ordersApi } from '@/api';
import { queryKeys } from '@/lib/query-client';
import { formatMoney } from '@/lib/utils';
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
import { Input, Textarea } from '@/components/ui/input';
import { DateField } from '@/components/ui/date-field';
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
import { ETIQUETAS_FORMA_PAGO } from '@/components/shared/status-badge';
import type {
  IntakeAccessory,
  OrderPriority,
  PaymentMethod,
  ServiceKind,
  ServiceOrder,
} from '@/types';

interface EditOrderDialogProps {
  order: ServiceOrder;
  onDone: () => void;
  /** Para lanzarlo como icono desde la tarjeta de importes o una fila. */
  variant?: 'button' | 'icon' | 'menu-item';
  /** Pestaña en la que abre. La tarjeta de importes abre directo en "importes". */
  defaultTab?: 'recepcion' | 'servicio' | 'importes';
  /** Control externo (para un menú desplegable, que cierra su propio popover). */
  open?: boolean;
  onOpenChange?: (abierto: boolean) => void;
}

/** Campo numérico de dinero: '' cuando se vacía, para poder distinguirlo de 0. */
type Monto = number | '';

const aMonto = (valor: string): Monto => (valor === '' ? '' : Math.max(0, Number(valor)));

/** Solo se envían los campos que de verdad cambiaron. */
function soloCambios<T extends Record<string, unknown>>(antes: T, ahora: T) {
  const parche: Record<string, unknown> = {};

  for (const clave of Object.keys(ahora)) {
    if (JSON.stringify(ahora[clave]) !== JSON.stringify(antes[clave])) {
      parche[clave] = ahora[clave];
    }
  }

  return parche;
}

/**
 * Edición de una orden abierta por el administrador.
 *
 * Existe porque los datos de recepción se toman con el cliente delante y el
 * equipo sobre el mostrador: se escriben rápido y con errores. Los importes
 * iniciales son lo que más cambia — la mano de obra se estima antes de abrir
 * el equipo y casi nunca sobrevive al diagnóstico.
 *
 * Manda solo los campos modificados: así dos personas editando pestañas
 * distintas no se sobreescriben entre sí.
 */
export function EditOrderDialog({
  order,
  onDone,
  variant = 'button',
  defaultTab = 'recepcion',
  open,
  onOpenChange,
}: EditOrderDialogProps) {
  const [abiertoInterno, setAbiertoInterno] = useState(false);
  const controlado = open !== undefined;
  const abierto = controlado ? open : abiertoInterno;

  const cambiarApertura = (valor: boolean) => {
    if (!controlado) setAbiertoInterno(valor);
    onOpenChange?.(valor);
  };

  const { data: catalogos } = useQuery({
    queryKey: queryKeys.orders.catalogs,
    queryFn: ordersApi.catalogs,
    staleTime: 10 * 60_000,
    enabled: abierto,
  });

  // --- Recepción ---
  const [problema, setProblema] = useState('');
  const [descripcionPublica, setDescripcionPublica] = useState('');
  const [estadoFisico, setEstadoFisico] = useState('');
  const [notasCliente, setNotasCliente] = useState('');
  const [clave, setClave] = useState('');
  const [respaldo, setRespaldo] = useState(false);
  const [accesorios, setAccesorios] = useState<IntakeAccessory[]>([]);
  const [nuevoAccesorio, setNuevoAccesorio] = useState('');
  const [fechaPrometida, setFechaPrometida] = useState('');

  // --- Servicio ---
  const [tipoServicio, setTipoServicio] = useState<ServiceKind>('HARDWARE');
  const [prioridad, setPrioridad] = useState<OrderPriority>('NORMAL');
  const [garantiaDias, setGarantiaDias] = useState<Monto>(0);

  // --- Importes ---
  const [manoObra, setManoObra] = useState<Monto>(0);
  const [descuento, setDescuento] = useState<Monto>(0);
  const [pagado, setPagado] = useState(false);
  const [formaPago, setFormaPago] = useState<PaymentMethod | ''>('');

  /**
   * Al abrir se recarga desde la orden. Si se hiciera solo al montar, reabrir
   * después de guardar mostraría los valores viejos.
   */
  useEffect(() => {
    if (!abierto) return;

    setProblema(order.reportedProblem ?? '');
    setDescripcionPublica(order.publicDescription ?? '');
    setEstadoFisico(order.intakeCondition ?? '');
    setNotasCliente(order.customerNotes ?? '');
    setClave(order.accessCredentials ?? '');
    setRespaldo(order.hasBackup);
    setAccesorios(order.intakeAccessories ?? []);
    setNuevoAccesorio('');
    setFechaPrometida(order.promisedAt ? order.promisedAt.slice(0, 10) : '');

    setTipoServicio(order.serviceKind);
    setPrioridad(order.priority);
    setGarantiaDias(order.serviceWarrantyDays);

    setManoObra(order.laborCost);
    setDescuento(order.discount);
    setPagado(order.isPaid);
    setFormaPago(order.paymentMethod ?? '');
  }, [abierto, order]);

  const agregarAccesorio = () => {
    const nombre = nuevoAccesorio.trim();
    if (!nombre) return;

    setAccesorios((actuales) => [...actuales, { name: nombre, quantity: 1 }]);
    setNuevoAccesorio('');
  };

  const problemaValido = problema.trim().length >= 10;

  const guardar = useMutation({
    mutationFn: () => {
      const antes = {
        reportedProblem: order.reportedProblem ?? '',
        publicDescription: order.publicDescription ?? '',
        intakeCondition: order.intakeCondition ?? '',
        customerNotes: order.customerNotes ?? '',
        accessCredentials: order.accessCredentials ?? '',
        hasBackup: order.hasBackup,
        intakeAccessories: order.intakeAccessories ?? [],
        promisedAt: order.promisedAt ? order.promisedAt.slice(0, 10) : '',
        serviceKind: order.serviceKind,
        priority: order.priority,
        serviceWarrantyDays: order.serviceWarrantyDays,
        laborCost: order.laborCost,
        discount: order.discount,
        isPaid: order.isPaid,
        paymentMethod: order.paymentMethod ?? '',
      };

      const ahora = {
        reportedProblem: problema.trim(),
        publicDescription: descripcionPublica.trim(),
        intakeCondition: estadoFisico.trim(),
        customerNotes: notasCliente.trim(),
        accessCredentials: clave,
        hasBackup: respaldo,
        intakeAccessories: accesorios,
        promisedAt: fechaPrometida,
        serviceKind: tipoServicio,
        priority: prioridad,
        serviceWarrantyDays: garantiaDias === '' ? 0 : garantiaDias,
        laborCost: manoObra === '' ? 0 : manoObra,
        discount: descuento === '' ? 0 : descuento,
        isPaid: pagado,
        paymentMethod: formaPago,
      };

      const parche = soloCambios(antes, ahora);

      // La fecha va como ISO; vaciarla es `null` para que el backend la borre.
      if ('promisedAt' in parche) {
        parche.promisedAt = fechaPrometida
          ? new Date(`${fechaPrometida}T12:00:00`).toISOString()
          : null;
      }

      return ordersApi.updateAdmin(order.id, parche);
    },
    onSuccess: () => {
      toast.success(`Orden ${order.orderNumber} actualizada`);
      cambiarApertura(false);
      onDone();
    },
  });

  const totalEstimado =
    (manoObra === '' ? 0 : manoObra) + order.partsCost - (descuento === '' ? 0 : descuento);

  return (
    <Dialog open={abierto} onOpenChange={cambiarApertura}>
      {!controlado && (
        <DialogTrigger asChild>
          {variant === 'icon' ? (
            <Button variant="ghost" size="icon-sm" aria-label="Editar la orden">
              <Pencil />
            </Button>
          ) : (
            <Button variant="outline" size="sm">
              <Pencil />
              Editar
            </Button>
          )}
        </DialogTrigger>
      )}

      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>Editar la orden {order.orderNumber}</DialogTitle>
          <DialogDescription>
            Cambia lo que se tomó al recibir el equipo y los importes estimados. El
            estado, el responsable y los componentes instalados se cambian desde sus
            propias acciones.
          </DialogDescription>
        </DialogHeader>

        <Tabs defaultValue={defaultTab}>
          <TabsList className="w-full">
            <TabsTrigger value="recepcion" className="flex-1">
              Recepción
            </TabsTrigger>
            <TabsTrigger value="servicio" className="flex-1">
              Servicio
            </TabsTrigger>
            <TabsTrigger value="importes" className="flex-1">
              Importes
            </TabsTrigger>
          </TabsList>

          {/* ================= Recepción ================= */}

          <TabsContent
            value="recepcion"
            className="max-h-[55vh] space-y-4 overflow-y-auto px-0.5 py-3"
          >
            <div className="space-y-1.5">
              <Label htmlFor="editar-problema" required>
                Falla que reporta el cliente
              </Label>
              <Textarea
                id="editar-problema"
                rows={3}
                value={problema}
                onChange={(evento) => setProblema(evento.target.value)}
                invalid={problema.length > 0 && !problemaValido}
              />
              {!problemaValido && problema.length > 0 && (
                <p className="text-xs text-destructive">
                  Describe el problema con al menos 10 caracteres.
                </p>
              )}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="editar-publica">Descripción para el cliente</Label>
              <Input
                id="editar-publica"
                maxLength={220}
                value={descripcionPublica}
                onChange={(evento) => setDescripcionPublica(evento.target.value)}
                placeholder="Resumen sin datos personales"
              />
              <p className="text-xs text-muted-foreground">
                Es lo único que se ve en el tablero público y en el enlace de
                seguimiento.
              </p>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="editar-estado-fisico">Estado físico al recibir</Label>
              <Textarea
                id="editar-estado-fisico"
                rows={2}
                maxLength={2000}
                value={estadoFisico}
                onChange={(evento) => setEstadoFisico(evento.target.value)}
                placeholder="Golpes, rayones, piezas faltantes…"
              />
            </div>

            {/* --- Accesorios --- */}
            <div className="space-y-2">
              <Label>Accesorios que entregó el cliente</Label>

              <div className="flex gap-2">
                <Input
                  value={nuevoAccesorio}
                  onChange={(evento) => setNuevoAccesorio(evento.target.value)}
                  onKeyDown={(evento) => {
                    if (evento.key === 'Enter') {
                      evento.preventDefault();
                      agregarAccesorio();
                    }
                  }}
                  placeholder="Cargador, maletín, batería suelta…"
                />
                <Button
                  type="button"
                  variant="outline"
                  onClick={agregarAccesorio}
                  disabled={!nuevoAccesorio.trim()}
                >
                  <Plus />
                  Añadir
                </Button>
              </div>

              {accesorios.length > 0 && (
                <ul className="space-y-1.5">
                  {accesorios.map((accesorio, indice) => (
                    <li
                      key={`${accesorio.name}-${indice}`}
                      className="flex items-center gap-2 rounded-md border px-2.5 py-1.5"
                    >
                      <span className="flex-1 text-sm">{accesorio.name}</span>

                      <Input
                        type="number"
                        min="1"
                        value={accesorio.quantity ?? 1}
                        onChange={(evento) =>
                          setAccesorios((actuales) =>
                            actuales.map((item, i) =>
                              i === indice
                                ? {
                                    ...item,
                                    quantity: Math.max(1, Number(evento.target.value)),
                                  }
                                : item,
                            ),
                          )
                        }
                        className="h-7 w-16 text-center text-sm"
                      />

                      <Button
                        variant="ghost"
                        size="icon-sm"
                        onClick={() =>
                          setAccesorios((actuales) =>
                            actuales.filter((_, i) => i !== indice),
                          )
                        }
                        aria-label={`Quitar ${accesorio.name}`}
                      >
                        <Trash2 />
                      </Button>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="editar-notas-cliente">Lo que pidió el cliente</Label>
              <Textarea
                id="editar-notas-cliente"
                rows={2}
                maxLength={2000}
                value={notasCliente}
                onChange={(evento) => setNotasCliente(evento.target.value)}
                placeholder="No formatear, conservar los archivos del escritorio…"
              />
            </div>

            <Separator />

            <div className="space-y-1.5">
              <Label htmlFor="editar-clave">Clave o PIN de desbloqueo</Label>
              <Input
                id="editar-clave"
                maxLength={200}
                value={clave}
                onChange={(evento) => setClave(evento.target.value)}
                placeholder="Se guarda cifrada"
              />
              <p className="text-xs text-muted-foreground">
                Déjalo vacío para borrar la que estaba guardada.
              </p>
            </div>

            <div className="flex items-start justify-between gap-4 rounded-md border p-3">
              <div className="space-y-0.5">
                <Label htmlFor="editar-respaldo">El cliente tiene respaldo</Label>
                <p className="text-xs text-muted-foreground">
                  {respaldo
                    ? 'Confirmó que sus datos están respaldados.'
                    : 'Sin respaldo confirmado: queda advertido en el comprobante.'}
                </p>
              </div>

              <Switch
                id="editar-respaldo"
                checked={respaldo}
                onCheckedChange={setRespaldo}
              />
            </div>
          </TabsContent>

          {/* ================= Servicio ================= */}

          <TabsContent
            value="servicio"
            className="max-h-[55vh] space-y-4 overflow-y-auto px-0.5 py-3"
          >
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="editar-tipo">Tipo de servicio</Label>
                <Select
                  value={tipoServicio}
                  onValueChange={(valor) => setTipoServicio(valor as ServiceKind)}
                >
                  <SelectTrigger id="editar-tipo">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {catalogos?.serviceKinds.map((opcion) => (
                      <SelectItem key={opcion.value} value={opcion.value}>
                        {opcion.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="editar-prioridad">Prioridad</Label>
                <Select
                  value={prioridad}
                  onValueChange={(valor) => setPrioridad(valor as OrderPriority)}
                >
                  <SelectTrigger id="editar-prioridad">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {catalogos?.priorities.map((opcion) => (
                      <SelectItem key={opcion.value} value={opcion.value}>
                        {opcion.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="editar-fecha">Entrega estimada</Label>
              <DateField
                id="editar-fecha"
                clearable
                value={fechaPrometida}
                onChange={(evento) => setFechaPrometida(evento.target.value)}
              />
              <p className="text-xs text-muted-foreground">
                Si se pasa esta fecha, la orden aparece como atrasada.
              </p>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="editar-garantia">Garantía de la mano de obra (días)</Label>
              <Input
                id="editar-garantia"
                type="number"
                min="0"
                max="3650"
                value={garantiaDias}
                onChange={(evento) => setGarantiaDias(aMonto(evento.target.value))}
                className="max-w-[140px]"
              />
            </div>
          </TabsContent>

          {/* ================= Importes ================= */}

          <TabsContent
            value="importes"
            className="max-h-[55vh] space-y-4 overflow-y-auto px-0.5 py-3"
          >
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="editar-mano-obra">Mano de obra</Label>
                <Input
                  id="editar-mano-obra"
                  type="number"
                  min="0"
                  step="0.01"
                  value={manoObra}
                  onChange={(evento) => setManoObra(aMonto(evento.target.value))}
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="editar-descuento">Descuento</Label>
                <Input
                  id="editar-descuento"
                  type="number"
                  min="0"
                  step="0.01"
                  value={descuento}
                  onChange={(evento) => setDescuento(aMonto(evento.target.value))}
                />
              </div>
            </div>

            <div className="space-y-2 rounded-md border p-3 text-sm">
              <div className="flex items-center justify-between text-muted-foreground">
                <span className="text-xs">Componentes instalados</span>
                <span className="font-mono text-xs tabular-nums">
                  {formatMoney(order.partsCost, order.currency)}
                </span>
              </div>
              <p className="text-xs text-muted-foreground">
                Los componentes se agregan y quitan en su propia sección; aquí solo se
                suman.
              </p>

              <Separator />

              <div className="flex items-center justify-between">
                <span className="font-medium">Nuevo total</span>
                <span className="font-mono text-base font-semibold tabular-nums">
                  {formatMoney(Math.max(0, totalEstimado), order.currency)}
                </span>
              </div>
            </div>

            <div className="flex items-start justify-between gap-4 rounded-md border p-3">
              <div className="space-y-0.5">
                <Label htmlFor="editar-pagado">El cliente ya pagó</Label>
                <p className="text-xs text-muted-foreground">
                  {pagado
                    ? 'Se cuenta como cobrada en el reporte.'
                    : 'Queda pendiente de cobro.'}
                </p>
              </div>

              <Switch id="editar-pagado" checked={pagado} onCheckedChange={setPagado} />
            </div>

            {pagado && (
              <div className="space-y-1.5">
                <Label htmlFor="editar-forma-pago">Forma de pago</Label>
                <Select
                  value={formaPago || undefined}
                  onValueChange={(valor) => setFormaPago(valor as PaymentMethod)}
                >
                  <SelectTrigger id="editar-forma-pago">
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
            )}
          </TabsContent>
        </Tabs>

        <DialogFooter>
          <Button variant="outline" onClick={() => cambiarApertura(false)}>
            Cancelar
          </Button>
          <Button
            disabled={!problemaValido}
            loading={guardar.isPending}
            onClick={() => guardar.mutate()}
          >
            Guardar cambios
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
