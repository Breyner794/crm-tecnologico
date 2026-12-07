import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useMutation, useQuery } from '@tanstack/react-query';
import { ArrowLeft, Loader2, Plus, Search, Trash2, UserPlus, X } from 'lucide-react';
import { toast } from 'sonner';

import { customersApi, equipmentApi, ordersApi, usersApi } from '@/api';
import { queryKeys } from '@/lib/query-client';
import { useDebouncedValue } from '@/hooks/use-debounced-value';
import { cn, PASO_PRECIO } from '@/lib/utils';
import { PageHeader } from '@/components/shared/page-header';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input, Textarea } from '@/components/ui/input';
import { DateField } from '@/components/ui/date-field';
import { Label, Separator, Switch } from '@/components/ui/primitives';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  ETIQUETAS_TIPO_CLIENTE,
  ETIQUETAS_TIPO_EQUIPO,
} from '@/components/shared/status-badge';
import { NewCustomerDialog } from '@/components/customers/new-customer-dialog';
import type { Customer, Equipment, OrderPriority, ServiceKind } from '@/types';

interface Accesorio {
  name: string;
  quantity: number;
  note?: string;
}

/**
 * Recepción de un equipo.
 *
 * El formulario sigue el orden real del mostrador: primero quién es el
 * cliente, luego qué equipo trae, después qué le pasa y con qué
 * accesorios lo deja. Los accesorios y el estado físico no son adorno:
 * son lo que evita discusiones al entregar.
 */
export function NewOrderPage() {
  const navigate = useNavigate();

  // --- Cliente ---
  const [busquedaCliente, setBusquedaCliente] = useState('');
  const [cliente, setCliente] = useState<Customer | null>(null);
  const busquedaRetrasada = useDebouncedValue(busquedaCliente, 300);

  // --- Equipo ---
  const [equipoId, setEquipoId] = useState<string>('');

  // --- Falla ---
  const [problema, setProblema] = useState('');
  const [descripcionPublica, setDescripcionPublica] = useState('');
  const [tipoServicio, setTipoServicio] = useState<ServiceKind>('HARDWARE');
  const [prioridad, setPrioridad] = useState<OrderPriority>('NORMAL');

  // --- Recepción ---
  const [accesorios, setAccesorios] = useState<Accesorio[]>([]);
  const [nuevoAccesorio, setNuevoAccesorio] = useState('');
  const [estadoFisico, setEstadoFisico] = useState('');
  const [notaCliente, setNotaCliente] = useState('');
  const [claveDesbloqueo, setClaveDesbloqueo] = useState('');
  const [tieneRespaldo, setTieneRespaldo] = useState(false);

  // --- Compromiso y asignación ---
  const [fechaPrometida, setFechaPrometida] = useState('');
  const [manoDeObra, setManoDeObra] = useState('');
  const [responsable, setResponsable] = useState('');
  const [enviarEnlace, setEnviarEnlace] = useState(true);

  const { data: clientes, isFetching: buscandoClientes } = useQuery({
    queryKey: ['customer-search', busquedaRetrasada],
    queryFn: () => customersApi.quickSearch(busquedaRetrasada, 8),
    enabled: busquedaRetrasada.trim().length >= 2 && !cliente,
  });

  const { data: equipos } = useQuery({
    queryKey: queryKeys.equipment.byCustomer(cliente?.id ?? ''),
    queryFn: () => equipmentApi.byCustomer(cliente!.id),
    enabled: Boolean(cliente),
  });

  const { data: personal } = useQuery({
    queryKey: queryKeys.users.assignable,
    queryFn: usersApi.assignable,
    staleTime: 5 * 60_000,
  });

  const crear = useMutation({
    mutationFn: () =>
      ordersApi.create({
        customerId: cliente!.id,
        equipmentId: equipoId || undefined,
        reportedProblem: problema.trim(),
        publicDescription: descripcionPublica.trim() || undefined,
        serviceKind: tipoServicio,
        priority: prioridad,
        assignedToId: responsable || undefined,
        intakeAccessories: accesorios.length > 0 ? accesorios : undefined,
        intakeCondition: estadoFisico.trim() || undefined,
        customerNotes: notaCliente.trim() || undefined,
        accessCredentials: claveDesbloqueo.trim() || undefined,
        hasBackup: tieneRespaldo,
        // Se fija al mediodía local: con la medianoche, el paso a UTC
        // adelanta o atrasa la fecha un día según la zona horaria.
        promisedAt: fechaPrometida
          ? new Date(`${fechaPrometida}T12:00:00`).toISOString()
          : undefined,
        laborCost: manoDeObra ? Number(manoDeObra) : undefined,
        sendTrackingEmail: enviarEnlace && Boolean(cliente?.email),
      }),
    onSuccess: (orden) => {
      toast.success(`Orden ${orden.orderNumber} creada`, {
        description: 'Imprime el comprobante de recepción para que el cliente lo firme.',
      });
      navigate(`/ordenes/${orden.id}`);
    },
  });

  const agregarAccesorio = () => {
    const nombre = nuevoAccesorio.trim();
    if (!nombre) return;

    setAccesorios((actuales) => [...actuales, { name: nombre, quantity: 1 }]);
    setNuevoAccesorio('');
  };

  const problemaValido = problema.trim().length >= 10;
  const puedeCrear = Boolean(cliente) && problemaValido;

  return (
    <div className="space-y-5">
      <div className="space-y-4">
        <Button variant="ghost" size="sm" className="-ml-2 gap-1.5" asChild>
          <Link to="/ordenes">
            <ArrowLeft className="size-3.5" />
            Órdenes
          </Link>
        </Button>

        <PageHeader
          title="Recibir un equipo"
          description="Registra quién trae el equipo, en qué estado llega y qué falla reporta. El número de orden se genera automáticamente."
        />
      </div>

      <div className="grid gap-5 lg:grid-cols-[1fr_320px]">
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
                      <Badge variant="muted">
                        {ETIQUETAS_TIPO_CLIENTE[cliente.type] ?? cliente.type}
                      </Badge>
                    </div>

                    <p className="text-xs text-muted-foreground">
                      {[cliente.code, cliente.phone, cliente.documentId]
                        .filter(Boolean)
                        .join(' · ')}
                    </p>

                    {!cliente.email && (
                      <p className="text-xs text-amber-600 dark:text-amber-400">
                        Sin correo registrado: no se podrá enviarle el enlace de
                        seguimiento.
                      </p>
                    )}
                  </div>

                  <Button
                    variant="ghost"
                    size="icon-sm"
                    onClick={() => {
                      setCliente(null);
                      setEquipoId('');
                    }}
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
                      placeholder="Buscar por nombre, documento, teléfono o código…"
                      className="pl-8 pr-9"
                      autoFocus
                    />
                    {buscandoClientes && (
                      <Loader2 className="absolute right-3 top-1/2 size-3.5 -translate-y-1/2 animate-spin text-muted-foreground" />
                    )}
                  </div>

                  {clientes && clientes.length > 0 && (
                    <div className="max-h-56 space-y-1 overflow-y-auto rounded-md border p-1">
                      {clientes.map((candidato) => (
                        <button
                          key={candidato.id}
                          type="button"
                          onClick={() => setCliente(candidato)}
                          className="flex w-full items-center justify-between gap-3 rounded-md p-2 text-left transition-colors hover:bg-accent"
                        >
                          <div className="min-w-0">
                            <p className="truncate text-sm font-medium">
                              {candidato.companyName ?? candidato.fullName}
                            </p>
                            <p className="text-xs text-muted-foreground">
                              {[candidato.code, candidato.phone]
                                .filter(Boolean)
                                .join(' · ')}
                            </p>
                          </div>

                          <Badge variant="muted" className="shrink-0">
                            {ETIQUETAS_TIPO_CLIENTE[candidato.type] ?? candidato.type}
                          </Badge>
                        </button>
                      ))}
                    </div>
                  )}

                  {busquedaRetrasada.length >= 2 && clientes?.length === 0 && (
                    <div className="flex flex-col items-start gap-2.5 rounded-md bg-muted/60 p-3">
                      <p className="text-sm text-muted-foreground">
                        No hay clientes que coincidan con «{busquedaRetrasada}».
                      </p>

                      <NewCustomerDialog
                        trigger={
                          <Button size="sm" variant="outline">
                            <UserPlus />
                            Registrar este cliente
                          </Button>
                        }
                        defaultName={busquedaRetrasada}
                        onCreated={(nuevo) => setCliente(nuevo)}
                      />
                    </div>
                  )}

                  {busquedaCliente.length < 2 && (
                    <div className="flex items-center justify-between gap-3 rounded-md bg-muted/40 p-3">
                      <p className="text-xs text-muted-foreground">
                        ¿Es un cliente nuevo? Regístralo antes de abrir la orden.
                      </p>

                      <NewCustomerDialog
                        trigger={
                          <Button size="sm" variant="outline">
                            <UserPlus />
                            Cliente nuevo
                          </Button>
                        }
                        onCreated={(nuevo) => setCliente(nuevo)}
                      />
                    </div>
                  )}
                </>
              )}
            </CardContent>
          </Card>

          {/* ================= Equipo ================= */}

          {cliente && (
            <Card>
              <CardHeader className="pb-3">
                <CardTitle>2. Equipo que se recibe</CardTitle>
                <p className="text-xs leading-relaxed text-muted-foreground">
                  Enlazar el equipo permite ver todo su historial de reparaciones más
                  adelante.
                </p>
              </CardHeader>

              <CardContent className="space-y-3">
                {equipos && equipos.length > 0 ? (
                  <div className="space-y-2">
                    {equipos.map((equipo: Equipment) => (
                      <button
                        key={equipo.id}
                        type="button"
                        onClick={() => setEquipoId(equipo.id)}
                        className={cn(
                          'flex w-full items-start justify-between gap-3 rounded-md border p-3 text-left transition-colors',
                          equipoId === equipo.id
                            ? 'border-primary bg-primary/5'
                            : 'hover:border-primary/40',
                        )}
                      >
                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium">
                            {[equipo.brand, equipo.model].filter(Boolean).join(' ') ||
                              ETIQUETAS_TIPO_EQUIPO[equipo.type]}
                          </p>
                          <p className="text-xs text-muted-foreground">
                            {ETIQUETAS_TIPO_EQUIPO[equipo.type]}
                            {equipo.serialNumber && ` · serie ${equipo.serialNumber}`}
                          </p>
                        </div>

                        {equipo._count?.serviceOrders ? (
                          <Badge variant="muted" className="shrink-0">
                            {equipo._count.serviceOrders} orden(es)
                          </Badge>
                        ) : (
                          <Badge variant="secondary" className="shrink-0">
                            Primera vez
                          </Badge>
                        )}
                      </button>
                    ))}

                    <button
                      type="button"
                      onClick={() => setEquipoId('')}
                      className={cn(
                        'w-full rounded-md border border-dashed p-2.5 text-xs transition-colors',
                        equipoId === ''
                          ? 'border-primary/60 bg-primary/5 text-foreground'
                          : 'text-muted-foreground hover:border-primary/40',
                      )}
                    >
                      Abrir la orden sin enlazar equipo
                    </button>
                  </div>
                ) : (
                  <div className="rounded-md bg-muted/60 p-3">
                    <p className="text-sm text-muted-foreground">
                      Este cliente no tiene equipos registrados. Puedes abrir la orden sin
                      enlazar equipo y registrarlo después desde la ficha del cliente.
                    </p>
                  </div>
                )}
              </CardContent>
            </Card>
          )}

          {/* ================= Falla ================= */}

          <Card>
            <CardHeader className="pb-3">
              <CardTitle>3. Falla reportada</CardTitle>
            </CardHeader>

            <CardContent className="space-y-4">
              <div className="space-y-1.5">
                <Label htmlFor="problema" required>
                  Qué dice el cliente que pasa
                </Label>
                <Textarea
                  id="problema"
                  rows={4}
                  value={problema}
                  onChange={(evento) => setProblema(evento.target.value)}
                  placeholder="Describe la falla con las palabras del cliente y lo que observes al revisar el equipo en el mostrador."
                  invalid={problema.length > 0 && !problemaValido}
                />
                <p className="text-xs text-muted-foreground">
                  Mínimo 10 caracteres. Se imprime en el comprobante de recepción.
                </p>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="descripcion-publica">
                  Resumen para el tablero del local (opcional)
                </Label>
                <Input
                  id="descripcion-publica"
                  value={descripcionPublica}
                  onChange={(evento) => setDescripcionPublica(evento.target.value)}
                  placeholder="Por ejemplo: equipo con arranque lento y ruido en el disco"
                  maxLength={220}
                />
                <p className="text-xs leading-relaxed text-muted-foreground">
                  Es lo único que se muestra en la pantalla pública, junto al número de
                  orden. Sin nombres ni teléfonos. Si lo dejas vacío, se genera a partir
                  de la falla reportada.
                </p>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="tipo-servicio">Tipo de servicio</Label>
                  <Select
                    value={tipoServicio}
                    onValueChange={(valor) => setTipoServicio(valor as ServiceKind)}
                  >
                    <SelectTrigger id="tipo-servicio">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="HARDWARE">Hardware</SelectItem>
                      <SelectItem value="SOFTWARE">Software</SelectItem>
                      <SelectItem value="BOTH">Hardware y software</SelectItem>
                      <SelectItem value="OTHER">Otro</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="prioridad">Prioridad</Label>
                  <Select
                    value={prioridad}
                    onValueChange={(valor) => setPrioridad(valor as OrderPriority)}
                  >
                    <SelectTrigger id="prioridad">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="LOW">Baja</SelectItem>
                      <SelectItem value="NORMAL">Normal</SelectItem>
                      <SelectItem value="HIGH">Alta</SelectItem>
                      <SelectItem value="URGENT">Urgente</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>
            </CardContent>
          </Card>

          {/* ================= Estado al recibir ================= */}

          <Card>
            <CardHeader className="pb-3">
              <CardTitle>4. Cómo llega el equipo</CardTitle>
              <p className="text-xs leading-relaxed text-muted-foreground">
                Este bloque es el respaldo de ambas partes: deja constancia de los golpes
                que ya traía y de los accesorios que entregó el cliente.
              </p>
            </CardHeader>

            <CardContent className="space-y-4">
              <div className="space-y-1.5">
                <Label htmlFor="estado-fisico">Estado físico y cosmético</Label>
                <Textarea
                  id="estado-fisico"
                  rows={3}
                  value={estadoFisico}
                  onChange={(evento) => setEstadoFisico(evento.target.value)}
                  placeholder="Golpes, rayones, bisagras flojas, teclas faltantes, tornillos ausentes…"
                />
              </div>

              {/* --- Accesorios --- */}
              <div className="space-y-2">
                <Label>Accesorios que entrega</Label>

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

                {accesorios.length === 0 ? (
                  <p className="text-xs text-muted-foreground">
                    Si el cliente no deja accesorios, déjalo vacío: quedará registrado así
                    en el comprobante.
                  </p>
                ) : (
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
                          value={accesorio.quantity}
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

              <Separator />

              <div className="space-y-1.5">
                <Label htmlFor="nota-cliente">Observaciones del cliente</Label>
                <Textarea
                  id="nota-cliente"
                  rows={2}
                  value={notaCliente}
                  onChange={(evento) => setNotaCliente(evento.target.value)}
                  placeholder="Lo que pide expresamente: no formatear, respaldar una carpeta, avisar antes de cambiar piezas…"
                />
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="clave">Clave o PIN de desbloqueo</Label>
                  <Input
                    id="clave"
                    value={claveDesbloqueo}
                    onChange={(evento) => setClaveDesbloqueo(evento.target.value)}
                    placeholder="Solo si el cliente la facilita"
                  />
                  <p className="text-xs leading-relaxed text-muted-foreground">
                    Se guarda cifrada y solo la ve quien trabaja la orden.
                  </p>
                </div>

                <div className="flex items-start justify-between gap-3 rounded-md border p-3">
                  <div className="space-y-0.5">
                    <Label htmlFor="respaldo">El cliente tiene respaldo</Label>
                    <p className="text-xs leading-relaxed text-muted-foreground">
                      Queda por escrito en el comprobante que firma.
                    </p>
                  </div>

                  <Switch
                    id="respaldo"
                    checked={tieneRespaldo}
                    onCheckedChange={setTieneRespaldo}
                  />
                </div>
              </div>
            </CardContent>
          </Card>
        </div>

        {/* ================= Columna lateral ================= */}

        <div className="space-y-4">
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-sm">Compromiso y asignación</CardTitle>
            </CardHeader>

            <CardContent className="space-y-4">
              <div className="space-y-1.5">
                <Label htmlFor="fecha-prometida">Entrega estimada</Label>
                <DateField
                  id="fecha-prometida"
                  clearable
                  // No tiene sentido prometer una entrega en el pasado.
                  min={new Date().toISOString().slice(0, 10)}
                  value={fechaPrometida}
                  onChange={(evento) => setFechaPrometida(evento.target.value)}
                />
                <p className="text-xs text-muted-foreground">
                  Si se pasa esta fecha, la orden aparece como atrasada.
                </p>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="mano-obra">Mano de obra estimada</Label>
                <Input
                  id="mano-obra"
                  type="number"
                  step={PASO_PRECIO}
                  min="0"
                  value={manoDeObra}
                  onChange={(evento) => setManoDeObra(evento.target.value)}
                  placeholder="0.00"
                />
                <p className="text-xs text-muted-foreground">
                  Se puede ajustar después del diagnóstico.
                </p>
              </div>

              <Separator />

              <div className="space-y-1.5">
                <Label htmlFor="responsable">Técnico responsable</Label>
                <Select
                  value={responsable || undefined}
                  onValueChange={(valor) => setResponsable(valor)}
                >
                  <SelectTrigger id="responsable">
                    <SelectValue placeholder="Dejar sin asignar" />
                  </SelectTrigger>
                  <SelectContent>
                    {personal?.map((persona) => (
                      <SelectItem key={persona.id} value={persona.id}>
                        {persona.fullName}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <p className="text-xs leading-relaxed text-muted-foreground">
                  Puedes dejarla sin asignar: los técnicos la verán en la bandeja y podrán
                  tomarla ellos mismos.
                </p>
              </div>

              {cliente?.email && (
                <>
                  <Separator />

                  <div className="flex items-start justify-between gap-3">
                    <div className="space-y-0.5">
                      <Label htmlFor="enviar-enlace">Enviar enlace al cliente</Label>
                      <p className="text-xs leading-relaxed text-muted-foreground">
                        Se le manda a {cliente.email} un enlace para seguir el avance.
                      </p>
                    </div>

                    <Switch
                      id="enviar-enlace"
                      checked={enviarEnlace}
                      onCheckedChange={setEnviarEnlace}
                    />
                  </div>
                </>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardContent className="space-y-3 p-4">
              <Button
                className="w-full"
                disabled={!puedeCrear}
                loading={crear.isPending}
                onClick={() => crear.mutate()}
              >
                Abrir la orden
              </Button>

              {!cliente && (
                <p className="text-xs text-muted-foreground">Falta elegir el cliente.</p>
              )}

              {cliente && !problemaValido && (
                <p className="text-xs text-muted-foreground">
                  Falta describir la falla con al menos 10 caracteres.
                </p>
              )}

              {puedeCrear && (
                <p className="text-xs leading-relaxed text-muted-foreground">
                  Al guardar se genera el número de orden y podrás imprimir el comprobante
                  de recepción para que el cliente lo firme.
                </p>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
