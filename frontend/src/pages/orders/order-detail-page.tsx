import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeft,
  ClipboardList,
  Copy,
  GitBranch,
  HandMetal,
  Link2,
  Lock,
  PackageCheck,
  Save,
  ShieldCheck,
  User,
} from 'lucide-react';
import { toast } from 'sonner';

import { ordersApi, usersApi } from '@/api';
import { queryKeys } from '@/lib/query-client';
import { useAuthStore } from '@/stores/auth-store';
import { cn, daysSince, formatDate, formatDateTime, formatMoney } from '@/lib/utils';
import { etiquetaSegunEstadoOrden, mensajeSegunEstadoOrden } from '@/lib/whatsapp';
import { SectionLoader } from '@/components/shared/full-page-loader';
import { EmptyState } from '@/components/shared/empty-state';
import {
  ETIQUETAS_FORMA_PAGO,
  ETIQUETAS_TIPO_EQUIPO,
  ETIQUETAS_TIPO_SERVICIO,
  OrderStatusBadge,
  PriorityBadge,
  WarrantyStatusBadge,
} from '@/components/shared/status-badge';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Textarea } from '@/components/ui/input';
import {
  Label,
  Separator,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/primitives';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { StatusChangeDialog } from '@/components/orders/status-change-dialog';
import { DeliverOrderDialog } from '@/components/orders/deliver-order-dialog';
import { CancelOrderDialog } from '@/components/orders/cancel-order-dialog';
import { LinkEquipmentDialog } from '@/components/orders/link-equipment-dialog';
import { EditOrderDialog } from '@/components/orders/edit-order-dialog';
import { EquipmentSpecs } from '@/components/customers/equipment-specs';
import { OrderPartsSection } from '@/components/orders/order-parts-section';
import { OrderDocumentsTab } from '@/components/orders/order-documents-tab';
import { OrderEvidenceSection } from '@/components/orders/order-evidence-section';
import { OrderNotesSection } from '@/components/orders/order-notes-section';
import { WarrantyReopenDialog } from '@/components/orders/warranty-reopen-dialog';
import {
  OrderWarrantyWork,
  WarrantyCaseBadge,
} from '@/components/orders/order-warranty-work';
import { HistoryBranches, type Hito } from '@/components/orders/history-branches';
import { WhatsAppButton, useDatosTaller } from '@/components/shared/whatsapp-button';
import type { IntakeAccessory, OrderStatusHistoryEntry } from '@/types';

export function OrderDetailPage() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const user = useAuthStore((estado) => estado.user);
  const esAdmin = user?.role === 'ADMIN';

  const { data: orden, isLoading } = useQuery({
    queryKey: queryKeys.orders.byId(id),
    queryFn: () => ordersApi.byId(id),
    enabled: Boolean(id),
  });

  const taller = useDatosTaller();

  const { data: personal } = useQuery({
    queryKey: queryKeys.users.assignable,
    queryFn: usersApi.assignable,
    enabled: esAdmin,
    staleTime: 5 * 60_000,
  });

  const invalidar = () => {
    void queryClient.invalidateQueries({ queryKey: queryKeys.orders.byId(id) });
    void queryClient.invalidateQueries({ queryKey: queryKeys.orders.dashboard });
    void queryClient.invalidateQueries({ queryKey: queryKeys.orders.list(undefined) });
  };

  // --- Trabajo técnico ---
  const [diagnostico, setDiagnostico] = useState<string | null>(null);
  const [solucion, setSolucion] = useState<string | null>(null);
  const [recomendaciones, setRecomendaciones] = useState<string | null>(null);

  const guardarTrabajo = useMutation({
    mutationFn: () =>
      ordersApi.updateTechnical(id, {
        diagnosis: diagnostico ?? undefined,
        solution: solucion ?? undefined,
        recommendations: recomendaciones ?? undefined,
      }),
    onSuccess: () => {
      toast.success('Trabajo técnico guardado');
      setDiagnostico(null);
      setSolucion(null);
      setRecomendaciones(null);
      invalidar();
    },
  });

  const tomar = useMutation({
    mutationFn: () => ordersApi.claim(id),
    onSuccess: () => {
      toast.success('Quedaste como responsable de esta orden');
      invalidar();
    },
  });

  const asignar = useMutation({
    mutationFn: (assignedToId: string) => ordersApi.assign(id, assignedToId),
    onSuccess: (resultado) => {
      toast.success(`Orden asignada a ${resultado.assignedTo?.fullName}`);
      invalidar();
    },
  });

  if (isLoading) return <SectionLoader message="Cargando la orden…" />;

  if (!orden) {
    return (
      <EmptyState
        icon={ClipboardList}
        title="No encontramos esta orden"
        description="Puede que se haya archivado o que el enlace esté mal."
        action={
          <Button variant="outline" size="sm" onClick={() => navigate('/ordenes')}>
            Volver a las órdenes
          </Button>
        }
      />
    );
  }

  const cerrada = orden.status === 'DELIVERED' || orden.status === 'CANCELLED';
  // Una orden que pasó por garantía conserva lo entregado tal cual: el
  // trabajo nuevo se registra en la garantía, no encima del original.
  const conGarantias = orden.warrantyCases.length > 0;
  const garantiaActiva =
    orden.warrantyCases.find((caso) => caso.id === orden.activeWarrantyCaseId) ?? null;
  const trabajoOriginalFijo = cerrada || conGarantias;
  const historialOriginal = orden.statusHistory.filter((h) => !h.warrantyCaseId);
  const haysCambiosSinGuardar =
    diagnostico !== null || solucion !== null || recomendaciones !== null;
  const accesorios = (orden.intakeAccessories ?? []) as IntakeAccessory[];

  const copiarEnlace = async () => {
    if (!orden.trackingUrl) return;

    try {
      await navigator.clipboard.writeText(orden.trackingUrl);
      toast.success('Enlace de seguimiento copiado', {
        description: 'Ya puedes enviárselo al cliente.',
      });
    } catch {
      // En contextos sin permiso de portapapeles se muestra el enlace
      // para copiarlo a mano.
      toast.info('Copia el enlace manualmente', { description: orden.trackingUrl });
    }
  };

  return (
    <div className="space-y-5">
      {/* ================= Encabezado ================= */}

      <div className="space-y-4">
        <Button variant="ghost" size="sm" className="-ml-2 gap-1.5" asChild>
          <Link to="/ordenes">
            <ArrowLeft className="size-3.5" />
            Órdenes
          </Link>
        </Button>

        <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
          <div className="min-w-0 space-y-2">
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="font-mono text-xl font-semibold tracking-tight">
                {orden.orderNumber}
              </h1>
              <OrderStatusBadge status={orden.status} label={orden.statusLabel} />
              <PriorityBadge priority={orden.priority} />
              {garantiaActiva && (
                <WarrantyCaseBadge sequence={garantiaActiva.sequence} open />
              )}
              {orden.isOverdue && <Badge variant="destructive">Atrasada</Badge>}
            </div>

            <p className="text-sm text-muted-foreground">
              Recibida el {formatDateTime(orden.receivedAt)} ·{' '}
              {daysSince(orden.receivedAt)} días en el taller
              {orden.promisedAt && ` · prometida para el ${formatDate(orden.promisedAt)}`}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Seguimiento manual: el mensaje se redacta aquí y se envía
                desde WhatsApp. */}
            <WhatsAppButton
              destacado
              telefono={orden.customer?.phone}
              label={etiquetaSegunEstadoOrden(orden.status)}
              titulo={`Mensaje de la orden ${orden.orderNumber}`}
              variant="default"
              mensaje={mensajeSegunEstadoOrden({
                cliente: orden.customer?.fullName ?? 'cliente',
                taller,
                status: orden.status,
                estadoLabel: orden.statusLabel,
                orderNumber: orden.orderNumber,
                equipo: orden.equipment
                  ? [orden.equipment.brand, orden.equipment.model]
                      .filter(Boolean)
                      .join(' ') || ETIQUETAS_TIPO_EQUIPO[orden.equipment.type]
                  : null,
                problema: orden.reportedProblem,
                promisedAt: orden.promisedAt,
                diagnosis: orden.diagnosis,
                solution: orden.solution,
                total: orden.totalCost,
                moneda: orden.currency,
                isPaid: orden.isPaid,
                enlaceSeguimiento: orden.trackingUrl,
              })}
            />

            {esAdmin && orden.trackingUrl && (
              <Tooltip>
                <TooltipTrigger asChild>
                  <Button variant="outline" size="sm" onClick={copiarEnlace}>
                    <Link2 />
                    Enlace del cliente
                  </Button>
                </TooltipTrigger>
                <TooltipContent>
                  Copiar el enlace de seguimiento para enviárselo al cliente
                </TooltipContent>
              </Tooltip>
            )}

            {/* Entregada: la única vía para volver a trabajarla es la garantía. */}
            {esAdmin && orden.status === 'DELIVERED' && (
              <WarrantyReopenDialog order={orden} onDone={invalidar} />
            )}

            {!cerrada && (
              <>
                {esAdmin && !conGarantias && (
                  <EditOrderDialog order={orden} onDone={invalidar} />
                )}

                <StatusChangeDialog order={orden} onDone={invalidar} />

                {esAdmin && orden.status === 'COMPLETED' && (
                  <DeliverOrderDialog order={orden} onDone={invalidar} />
                )}

                {/* Una garantía no se cancela: se completa y se entrega. */}
                {esAdmin && !garantiaActiva && (
                  <CancelOrderDialog order={orden} onDone={invalidar} />
                )}
              </>
            )}
          </div>
        </div>
      </div>

      {/* ================= Aviso: falta responsable ================= */}

      {!orden.assignedTo && !cerrada && (
        <Card className="border-amber-500/40 bg-amber-500/[0.04]">
          <CardContent className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex gap-3">
              <User className="mt-0.5 size-4 shrink-0 text-amber-600 dark:text-amber-400" />
              <div className="space-y-0.5">
                <p className="text-sm font-medium">Esta orden no tiene responsable</p>
                <p className="text-xs leading-relaxed text-muted-foreground">
                  Sin un técnico a cargo la orden no se puede completar ni entregar.
                </p>
              </div>
            </div>

            <div className="flex shrink-0 flex-wrap gap-2">
              <Button size="sm" loading={tomar.isPending} onClick={() => tomar.mutate()}>
                <HandMetal />
                Tomarla yo
              </Button>

              {esAdmin && personal && (
                <Select onValueChange={(valor) => asignar.mutate(valor)}>
                  <SelectTrigger className="h-8 w-full text-sm sm:w-[190px]">
                    <SelectValue placeholder="Asignar a…" />
                  </SelectTrigger>
                  <SelectContent>
                    {personal.map((persona) => (
                      <SelectItem key={persona.id} value={persona.id}>
                        {persona.fullName}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            </div>
          </CardContent>
        </Card>
      )}

      {/* ================= Contenido ================= */}

      <div className="grid gap-5 lg:grid-cols-[1fr_320px]">
        {/* ---------------- Columna principal ---------------- */}
        <div className="min-w-0 space-y-5">
          <Tabs defaultValue="trabajo">
            <TabsList className="w-full justify-start overflow-x-auto no-scrollbar">
              <TabsTrigger value="trabajo">Trabajo</TabsTrigger>
              <TabsTrigger value="componentes">
                Componentes
                {orden.parts.length > 0 && (
                  <Badge variant="muted" className="ml-1">
                    {orden.parts.length}
                  </Badge>
                )}
              </TabsTrigger>
              <TabsTrigger value="evidencias">
                Evidencias
                {orden.evidences.length > 0 && (
                  <Badge variant="muted" className="ml-1">
                    {orden.evidences.length}
                  </Badge>
                )}
              </TabsTrigger>
              <TabsTrigger value="notas">
                Notas
                {orden.notes.length > 0 && (
                  <Badge variant="muted" className="ml-1">
                    {orden.notes.length}
                  </Badge>
                )}
              </TabsTrigger>
              <TabsTrigger value="recepcion">Recepción</TabsTrigger>
              <TabsTrigger value="historial">Historial</TabsTrigger>
              <TabsTrigger value="documentos">Documentos</TabsTrigger>
            </TabsList>

            {/* ---------- Trabajo técnico ---------- */}
            <TabsContent value="trabajo" className="space-y-4">
              <Card>
                <CardHeader className="pb-3">
                  <CardTitle>Falla reportada por el cliente</CardTitle>
                </CardHeader>
                <CardContent>
                  <p className="whitespace-pre-wrap text-sm leading-relaxed">
                    {orden.reportedProblem}
                  </p>
                </CardContent>
              </Card>

              <OrderWarrantyWork order={orden} onDone={invalidar} />

              <Card>
                <CardHeader className="pb-3">
                  <CardTitle className="flex items-center gap-2">
                    {conGarantias && <Lock className="size-4 text-muted-foreground" />}
                    Diagnóstico, solución y recomendaciones
                    {conGarantias && (
                      <Badge variant="muted" className="font-normal">
                        Entrega original
                      </Badge>
                    )}
                  </CardTitle>
                  <p className="text-xs leading-relaxed text-muted-foreground">
                    {conGarantias
                      ? 'Es lo que se entregó la primera vez. Queda fijo: el trabajo de la garantía se registra en su propia tarjeta.'
                      : 'Para completar la orden hace falta registrar el diagnóstico y la solución. Es lo que queda como historial del equipo.'}
                  </p>
                </CardHeader>

                <CardContent className="space-y-4">
                  <div className="space-y-1.5">
                    <Label htmlFor="diagnostico">Diagnóstico — qué se encontró</Label>
                    <Textarea
                      id="diagnostico"
                      rows={4}
                      disabled={trabajoOriginalFijo}
                      placeholder="Qué falla tenía realmente el equipo, qué pruebas se hicieron y qué resultado dieron."
                      value={diagnostico ?? orden.diagnosis ?? ''}
                      onChange={(evento) => setDiagnostico(evento.target.value)}
                    />
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="solucion">Solución — qué se hizo</Label>
                    <Textarea
                      id="solucion"
                      rows={4}
                      disabled={trabajoOriginalFijo}
                      placeholder="Qué se reparó, reemplazó o configuró, y cómo se verificó que quedó bien."
                      value={solucion ?? orden.solution ?? ''}
                      onChange={(evento) => setSolucion(evento.target.value)}
                    />
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="recomendaciones">
                      Recomendaciones para el cliente
                    </Label>
                    <Textarea
                      id="recomendaciones"
                      rows={3}
                      disabled={trabajoOriginalFijo}
                      placeholder="Qué debería hacer el cliente para que no se repita: respaldos, UPS, limpieza periódica…"
                      value={recomendaciones ?? orden.recommendations ?? ''}
                      onChange={(evento) => setRecomendaciones(evento.target.value)}
                    />
                    <p className="text-xs text-muted-foreground">
                      Las recomendaciones se imprimen en el documento que recibe el
                      cliente.
                    </p>
                  </div>

                  {!trabajoOriginalFijo && (
                    <div className="flex items-center justify-between gap-3 border-t pt-4">
                      <p className="text-xs text-muted-foreground">
                        {haysCambiosSinGuardar
                          ? 'Tienes cambios sin guardar.'
                          : 'Todo guardado.'}
                      </p>

                      <Button
                        size="sm"
                        disabled={!haysCambiosSinGuardar}
                        loading={guardarTrabajo.isPending}
                        onClick={() => guardarTrabajo.mutate()}
                      >
                        <Save />
                        Guardar
                      </Button>
                    </div>
                  )}
                </CardContent>
              </Card>
            </TabsContent>

            <TabsContent value="componentes">
              <OrderPartsSection order={orden} onDone={invalidar} />
            </TabsContent>

            <TabsContent value="evidencias">
              <OrderEvidenceSection order={orden} onDone={invalidar} />
            </TabsContent>

            <TabsContent value="notas">
              <OrderNotesSection order={orden} onDone={invalidar} />
            </TabsContent>

            {/* ---------- Datos de recepción ---------- */}
            <TabsContent value="recepcion" className="space-y-4">
              <Card>
                <CardHeader className="pb-3">
                  <CardTitle>Cómo se recibió el equipo</CardTitle>
                  <p className="text-xs text-muted-foreground">
                    Es el respaldo de ambas partes si hay una discusión al entregar.
                  </p>
                </CardHeader>

                <CardContent className="space-y-4">
                  <Dato label="Estado físico al recibir">
                    {orden.intakeCondition || (
                      <span className="text-muted-foreground">
                        No se registró el estado físico.
                      </span>
                    )}
                  </Dato>

                  <Separator />

                  <div className="space-y-2">
                    <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                      Accesorios entregados
                    </p>

                    {accesorios.length === 0 ? (
                      <p className="text-sm text-muted-foreground">
                        El cliente no entregó accesorios.
                      </p>
                    ) : (
                      <ul className="space-y-1.5">
                        {accesorios.map((accesorio, indice) => (
                          <li
                            key={`${accesorio.name}-${indice}`}
                            className="flex items-center gap-2 text-sm"
                          >
                            <PackageCheck className="size-3.5 shrink-0 text-muted-foreground" />
                            <span className="font-medium">{accesorio.name}</span>
                            {accesorio.quantity && accesorio.quantity > 1 && (
                              <Badge variant="muted">×{accesorio.quantity}</Badge>
                            )}
                            {accesorio.note && (
                              <span className="text-xs text-muted-foreground">
                                {accesorio.note}
                              </span>
                            )}
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>

                  {orden.customerNotes && (
                    <>
                      <Separator />
                      <Dato label="Lo que dijo el cliente">{orden.customerNotes}</Dato>
                    </>
                  )}

                  <Separator />

                  <div className="grid gap-4 sm:grid-cols-2">
                    <Dato label="Respaldo de datos">
                      {orden.hasBackup ? (
                        <Badge variant="success">El cliente declara tener respaldo</Badge>
                      ) : (
                        <Badge variant="warning">Sin respaldo declarado</Badge>
                      )}
                    </Dato>

                    <Dato label="Tipo de servicio">
                      {ETIQUETAS_TIPO_SERVICIO[orden.serviceKind] ?? orden.serviceKind}
                    </Dato>
                  </div>

                  {orden.accessCredentials && (
                    <>
                      <Separator />
                      <Dato label="Clave de desbloqueo facilitada por el cliente">
                        <code className="rounded bg-muted px-2 py-1 font-mono text-sm">
                          {orden.accessCredentials}
                        </code>
                        <p className="mt-1.5 text-xs text-muted-foreground">
                          Se guarda cifrada y solo se muestra al personal que trabaja la
                          orden.
                        </p>
                      </Dato>
                    </>
                  )}
                </CardContent>
              </Card>
            </TabsContent>

            {/* ---------- Historial de estados ---------- */}
            <TabsContent value="documentos">
              <OrderDocumentsTab order={orden} />
            </TabsContent>

            <TabsContent value="historial" className="space-y-4">
              {conGarantias && (
                <Card className="overflow-hidden border-amber-500/30">
                  <CardHeader className="pb-3">
                    <CardTitle className="flex items-center gap-2">
                      <GitBranch className="size-4 text-amber-600 dark:text-amber-400" />
                      Línea de tiempo de garantías
                    </CardTitle>
                    <p className="text-xs leading-relaxed text-muted-foreground">
                      El tronco es la orden hasta su primera entrega. Cada vez que el
                      equipo volvió por garantía se abre una rama con su propio recorrido.
                    </p>
                  </CardHeader>

                  <CardContent>
                    <HistoryBranches
                      tronco={[...historialOriginal].reverse().map(hitoDesdeEntrada)}
                      ramas={orden.warrantyCases.map((caso) => ({
                        key: caso.id,
                        sequence: caso.sequence,
                        abierta: caso.status === 'OPEN',
                        subtitulo:
                          caso.status === 'OPEN'
                            ? `Reabierta el ${formatDateTime(caso.openedAt)}`
                            : `Del ${formatDate(caso.openedAt)} al ${formatDate(caso.resolvedAt!)}`,
                        hitos: orden.statusHistory
                          .filter((h) => h.warrantyCaseId === caso.id)
                          .reverse()
                          .map(hitoDesdeEntrada),
                      }))}
                    />
                  </CardContent>
                </Card>
              )}

              <Card>
                <CardHeader className="pb-3">
                  <CardTitle>Quién movió la orden y cuándo</CardTitle>
                  {conGarantias && (
                    <p className="text-xs text-muted-foreground">
                      Solo el trabajo original. Los movimientos de cada garantía están en
                      su rama.
                    </p>
                  )}
                </CardHeader>

                <CardContent>
                  <ol className="space-y-4">
                    {historialOriginal.map((entrada, indice) => (
                      <li key={entrada.id} className="flex gap-3">
                        <div className="flex flex-col items-center">
                          <div
                            className={cn(
                              'mt-1 size-2 shrink-0 rounded-full',
                              indice === 0 ? 'bg-primary' : 'bg-border',
                            )}
                          />
                          {indice < historialOriginal.length - 1 && (
                            <div className="mt-1 w-px flex-1 bg-border" />
                          )}
                        </div>

                        <div className="min-w-0 flex-1 pb-1">
                          <div className="flex flex-wrap items-center gap-2">
                            {entrada.fromLabel && (
                              <>
                                <span className="text-xs text-muted-foreground">
                                  {entrada.fromLabel}
                                </span>
                                <span className="text-xs text-muted-foreground">→</span>
                              </>
                            )}
                            <span className="text-sm font-medium">{entrada.toLabel}</span>
                          </div>

                          <p className="mt-0.5 text-xs text-muted-foreground">
                            {formatDateTime(entrada.createdAt)}
                            {entrada.changedBy && ` · ${entrada.changedBy.fullName}`}
                          </p>

                          {entrada.note && (
                            <p className="mt-1.5 rounded-md bg-muted/60 px-2.5 py-1.5 text-xs leading-relaxed">
                              {entrada.note}
                            </p>
                          )}
                        </div>
                      </li>
                    ))}
                  </ol>
                </CardContent>
              </Card>
            </TabsContent>
          </Tabs>
        </div>

        {/* ---------------- Columna lateral ---------------- */}
        <div className="space-y-4">
          {/* Cliente */}
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-sm">Cliente</CardTitle>
            </CardHeader>

            <CardContent className="space-y-3 text-sm">
              <div>
                {esAdmin ? (
                  <Link
                    to={`/clientes/${orden.customer?.id}`}
                    className="font-medium underline-offset-4 hover:underline"
                  >
                    {orden.customer?.fullName}
                  </Link>
                ) : (
                  <p className="font-medium">{orden.customer?.fullName}</p>
                )}
                <p className="text-xs text-muted-foreground">{orden.customer?.code}</p>
              </div>

              {orden.customer?.phone && (
                <Dato label="Teléfono">
                  <a
                    href={`tel:${orden.customer.phone}`}
                    className="underline-offset-4 hover:underline"
                  >
                    {orden.customer.phone}
                  </a>
                </Dato>
              )}

              {esAdmin && orden.customer?.email && (
                <Dato label="Correo">{orden.customer.email}</Dato>
              )}

              {esAdmin && orden.customer?.documentId && (
                <Dato label="Documento">{orden.customer.documentId}</Dato>
              )}
            </CardContent>
          </Card>

          {/* Equipo */}
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-sm">Equipo</CardTitle>
            </CardHeader>

            <CardContent className="space-y-3 text-sm">
              {orden.equipment ? (
                <>
                  <div>
                    <p className="font-medium">
                      {[orden.equipment.brand, orden.equipment.model]
                        .filter(Boolean)
                        .join(' ') || ETIQUETAS_TIPO_EQUIPO[orden.equipment.type]}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {ETIQUETAS_TIPO_EQUIPO[orden.equipment.type]}
                    </p>
                  </div>

                  {orden.equipment.serialNumber && (
                    <Dato label="Número de serie">
                      <span className="inline-flex items-center gap-1.5">
                        <code className="font-mono text-xs">
                          {orden.equipment.serialNumber}
                        </code>
                        <button
                          type="button"
                          onClick={() => {
                            void navigator.clipboard.writeText(
                              orden.equipment!.serialNumber!,
                            );
                            toast.success('Serie copiada');
                          }}
                          className="text-muted-foreground transition-colors hover:text-foreground"
                          aria-label="Copiar la serie"
                        >
                          <Copy className="size-3" />
                        </button>
                      </span>
                    </Dato>
                  )}

                  {orden.equipment.specs && (
                    <div className="border-t pt-3">
                      <EquipmentSpecs specs={orden.equipment.specs} vacio="" />
                    </div>
                  )}
                </>
              ) : (
                <div className="space-y-1">
                  <p className="text-sm text-muted-foreground">
                    Esta orden no tiene equipo enlazado.
                  </p>
                  <p className="text-xs leading-relaxed text-muted-foreground">
                    Sin enlazarlo, el trabajo no queda en el historial de la máquina.
                  </p>
                </div>
              )}

              {/*
                El enlace se puede hacer en cualquier momento, no solo al
                recibir: muchas veces el equipo no estaba registrado
                todavía cuando se abrió la orden.
              */}
              {esAdmin && !cerrada && !conGarantias && (
                <div className="border-t pt-3">
                  <LinkEquipmentDialog order={orden} onDone={invalidar} />
                </div>
              )}
            </CardContent>
          </Card>

          {/* Responsable */}
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-sm">Responsable</CardTitle>
            </CardHeader>

            <CardContent className="space-y-3">
              {orden.assignedTo ? (
                <div>
                  <p className="text-sm font-medium">{orden.assignedTo.fullName}</p>
                  {orden.assignedAt && (
                    <p className="text-xs text-muted-foreground">
                      Desde {formatDate(orden.assignedAt)}
                    </p>
                  )}
                </div>
              ) : (
                <Badge variant="warning">Sin asignar</Badge>
              )}

              {esAdmin && personal && !cerrada && (
                <Select
                  value={orden.assignedTo?.id}
                  onValueChange={(valor) => asignar.mutate(valor)}
                >
                  <SelectTrigger className="h-8 text-sm">
                    <SelectValue placeholder="Cambiar responsable" />
                  </SelectTrigger>
                  <SelectContent>
                    {personal.map((persona) => (
                      <SelectItem key={persona.id} value={persona.id}>
                        {persona.fullName}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            </CardContent>
          </Card>

          {/* Importes */}
          <Card>
            <CardHeader className="flex-row items-center justify-between space-y-0 pb-3">
              <CardTitle className="text-sm">Importes</CardTitle>

              {esAdmin && !cerrada && !conGarantias && (
                <EditOrderDialog
                  order={orden}
                  onDone={invalidar}
                  variant="icon"
                  defaultTab="importes"
                />
              )}
            </CardHeader>

            <CardContent className="space-y-2 text-sm">
              <Fila
                label="Mano de obra"
                valor={formatMoney(orden.laborCost, orden.currency)}
              />
              <Fila
                label="Componentes"
                valor={formatMoney(orden.partsCost, orden.currency)}
              />

              {orden.discount > 0 && (
                <Fila
                  label="Descuento"
                  valor={`−${formatMoney(orden.discount, orden.currency)}`}
                />
              )}

              <Separator />

              <div className="flex items-center justify-between">
                <span className="font-medium">Total</span>
                <span className="font-mono text-base font-semibold tabular-nums">
                  {formatMoney(orden.totalCost, orden.currency)}
                </span>
              </div>

              {/* El margen solo lo ve el administrador. */}
              {esAdmin && orden.partsInternalCost !== undefined && (
                <div className="space-y-2 border-t pt-2">
                  <Fila
                    label="Costo real de componentes"
                    valor={formatMoney(orden.partsInternalCost, orden.currency)}
                  />
                  <Fila
                    label="Utilidad"
                    valor={formatMoney(
                      orden.totalCost - orden.partsInternalCost,
                      orden.currency,
                    )}
                    destacado
                  />
                </div>
              )}

              <div className="flex items-center justify-between border-t pt-2">
                <span className="text-xs text-muted-foreground">Estado del pago</span>
                {orden.isPaid ? (
                  <Badge variant="success">Pagado</Badge>
                ) : (
                  <Badge variant="warning">Pendiente</Badge>
                )}
              </div>

              {orden.paymentMethod && (
                <Fila
                  label="Forma de pago"
                  valor={ETIQUETAS_FORMA_PAGO[orden.paymentMethod] ?? orden.paymentMethod}
                />
              )}

              {/* Excedentes de garantía: aparte del total ya facturado. */}
              {orden.warrantyCases
                .filter((caso) => caso.surchargeTotal > 0)
                .map((caso) => (
                  <div
                    key={caso.id}
                    className="flex items-center justify-between gap-2 rounded-md bg-amber-500/10 px-2.5 py-2"
                  >
                    <span className="text-xs font-medium text-amber-700 dark:text-amber-300">
                      Excedente garantía #{caso.sequence}
                    </span>
                    <span className="font-mono text-sm font-semibold tabular-nums text-amber-700 dark:text-amber-300">
                      {formatMoney(caso.surchargeTotal, orden.currency)}
                    </span>
                  </div>
                ))}
            </CardContent>
          </Card>

          {/* Garantías emitidas */}
          {orden.warranties.length > 0 && (
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="flex items-center gap-2 text-sm">
                  <ShieldCheck className="size-4" />
                  Garantías
                </CardTitle>
              </CardHeader>

              <CardContent className="space-y-3">
                {orden.warranties.map((garantia) => (
                  <div key={garantia.id} className="space-y-1 text-sm">
                    <div className="flex items-start justify-between gap-2">
                      <p className="min-w-0 flex-1 truncate font-medium">
                        {garantia.itemName}
                      </p>
                      <WarrantyStatusBadge status={garantia.status} />
                    </div>

                    <p className="font-mono text-2xs text-muted-foreground">
                      {garantia.code}
                    </p>

                    {garantia.endsAt && (
                      <p className="text-xs text-muted-foreground">
                        Vence el {formatDate(garantia.endsAt)}
                      </p>
                    )}
                  </div>
                ))}
              </CardContent>
            </Card>
          )}

          {/* Entrega */}
          {orden.deliveredAt && (
            <Card className="border-emerald-500/40 bg-emerald-500/[0.04]">
              <CardHeader className="pb-3">
                <CardTitle className="text-sm">Entregada</CardTitle>
              </CardHeader>

              <CardContent className="space-y-2 text-sm">
                <Dato label="Fecha">{formatDateTime(orden.deliveredAt)}</Dato>
                {orden.deliveredToName && (
                  <Dato label="Retirado por">{orden.deliveredToName}</Dato>
                )}
              </CardContent>
            </Card>
          )}

          {orden.cancelledAt && (
            <Card className="border-destructive/40 bg-destructive/[0.04]">
              <CardHeader className="pb-3">
                <CardTitle className="text-sm">Cancelada</CardTitle>
              </CardHeader>

              <CardContent className="space-y-2 text-sm">
                <Dato label="Fecha">{formatDateTime(orden.cancelledAt)}</Dato>
                {orden.cancelReason && <Dato label="Motivo">{orden.cancelReason}</Dato>}
              </CardContent>
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------

/** Convierte un movimiento del historial en un hito de la línea de ramas. */
function hitoDesdeEntrada(entrada: OrderStatusHistoryEntry): Hito {
  const reasignacion = entrada.fromStatus === entrada.toStatus;

  return {
    key: entrada.id,
    titulo: reasignacion ? (entrada.note ?? entrada.toLabel) : entrada.toLabel,
    meta: (
      <>
        {formatDateTime(entrada.createdAt)}
        {entrada.changedBy && ` · ${entrada.changedBy.fullName}`}
      </>
    ),
    detalle:
      entrada.note && !reasignacion ? (
        <p className="mt-1.5 rounded-md bg-muted/60 px-2.5 py-1.5 text-xs leading-relaxed">
          {entrada.note}
        </p>
      ) : undefined,
  };
}

function Dato({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="space-y-0.5">
      <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
        {label}
      </p>
      <div className="whitespace-pre-wrap text-sm leading-relaxed">{children}</div>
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
        className={cn('text-xs', destacado ? 'font-medium' : 'text-muted-foreground')}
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
