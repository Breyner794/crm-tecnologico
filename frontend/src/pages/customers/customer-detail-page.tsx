import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Archive,
  ArchiveRestore,
  ArrowLeft,
  ClipboardList,
  Eye,
  Laptop,
  Mail,
  MapPin,
  Pencil,
  Phone,
  Plus,
  RotateCcw,
  ShieldCheck,
  ShoppingCart,
  Trash2,
  Users,
} from 'lucide-react';
import { toast } from 'sonner';

import { customersApi, documentsApi, equipmentApi } from '@/api';
import { queryKeys } from '@/lib/query-client';
import { formatDate, formatMoney, MONEDA } from '@/lib/utils';
import {
  etiquetaSegunEstadoOrden,
  mensajeSegunEstadoOrden,
  mensajeSeguimientoGeneral,
} from '@/lib/whatsapp';
import { SectionLoader } from '@/components/shared/full-page-loader';
import { EmptyState } from '@/components/shared/empty-state';
import { StatCard } from '@/components/shared/stat-card';
import {
  ConditionBadge,
  ETIQUETAS_NIVEL_PRECIO,
  ETIQUETAS_TIPO_CLIENTE,
  ETIQUETAS_TIPO_EQUIPO,
  OrderStatusBadge,
  SaleStatusBadge,
  WarrantyStatusBadge,
} from '@/components/shared/status-badge';
import { EditCustomerDialog } from '@/components/customers/edit-customer-dialog';
import { EquipmentDialog } from '@/components/customers/equipment-dialog';
import { EquipmentDetailDialog } from '@/components/customers/equipment-detail-dialog';
import { EquipmentSpecs } from '@/components/customers/equipment-specs';
import { ConfirmDialog } from '@/components/shared/confirm-dialog';
import { WhatsAppButton, useDatosTaller } from '@/components/shared/whatsapp-button';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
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
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import type { Equipment, EquipmentType } from '@/types';

/**
 * Ficha del cliente.
 *
 * Es la vista que responde la pregunta de fondo del sistema: qué le hemos
 * hecho a este cliente, con qué equipos, qué le vendimos y qué tiene
 * todavía en garantía.
 */
export function CustomerDetailPage() {
  const { id = '' } = useParams();
  const navigate = useNavigate();

  const { data, isLoading } = useQuery({
    queryKey: queryKeys.customers.history(id),
    queryFn: () => customersApi.history(id),
    enabled: Boolean(id),
  });

  const { data: cliente } = useQuery({
    queryKey: queryKeys.customers.byId(id),
    queryFn: () => customersApi.byId(id),
    enabled: Boolean(id),
  });

  const taller = useDatosTaller();
  const queryClient = useQueryClient();

  // Los equipos dados de baja no vienen en el historial del cliente, que
  // filtra por `deletedAt`. Se piden aparte solo cuando hacen falta: es
  // la única forma de deshacer una baja equivocada.
  const [verBajas, setVerBajas] = useState(false);

  const { data: equiposConBajas, isLoading: cargandoBajas } = useQuery({
    queryKey: ['equipment', 'customer', id, 'con-bajas'],
    queryFn: () => equipmentApi.list({ customerId: id, includeDeleted: true, limit: 200 }),
    enabled: verBajas && Boolean(id),
  });

  const invalidarEquipos = () => {
    void queryClient.invalidateQueries({ queryKey: queryKeys.customers.history(id) });
    void queryClient.invalidateQueries({ queryKey: ['equipment'] });
  };

  const archivar = useMutation({
    mutationFn: (equipo: Equipment) =>
      equipmentApi.update(equipo.id, { isActive: !equipo.isActive }),
    onSuccess: (equipo) => {
      toast.success(
        equipo.isActive
          ? 'Equipo reactivado: vuelve a aparecer al abrir órdenes.'
          : 'Equipo archivado: deja de ofrecerse al abrir órdenes, y su historial se conserva.',
      );
      invalidarEquipos();
    },
  });

  const darDeBaja = useMutation({
    mutationFn: (equipoId: string) => equipmentApi.remove(equipoId),
    onSuccess: () => {
      toast.success('Equipo dado de baja. Puedes recuperarlo desde «Ver los dados de baja».');
      invalidarEquipos();
    },
  });

  const restaurar = useMutation({
    mutationFn: (equipoId: string) => equipmentApi.restore(equipoId),
    onSuccess: () => {
      toast.success('Equipo restaurado.');
      invalidarEquipos();
    },
  });


  if (isLoading) return <SectionLoader message="Cargando la ficha del cliente…" />;

  if (!data || !cliente) {
    return (
      <EmptyState
        icon={Users}
        title="No encontramos este cliente"
        description="Puede que se haya dado de baja o que el enlace esté mal."
        action={
          <Button variant="outline" size="sm" onClick={() => navigate('/clientes')}>
            Volver a clientes
          </Button>
        }
      />
    );
  }

  const moneda = MONEDA;

  // Con el interruptor encendido la lista viene del endpoint de equipos,
  // que sí entrega los dados de baja.
  const equipos: Equipment[] = verBajas
    ? (equiposConBajas?.data ?? [])
    : (data.equipment as Equipment[]);

  const gastoEnReparaciones = data.orders
    .filter((orden) => orden.deliveredAt)
    .reduce((acc, orden) => acc + orden.totalCost, 0);

  const gastoEnCompras = data.sales
    .filter((venta) => venta.status !== 'CANCELLED')
    .reduce((acc, venta) => acc + venta.total, 0);

  const garantiasVigentes = data.warranties.filter(
    (garantia) =>
      garantia.status === 'ACTIVE' &&
      (!garantia.endsAt || new Date(garantia.endsAt) >= new Date()),
  ).length;

  return (
    <div className="space-y-5">
      {/* ================= Encabezado ================= */}

      <div className="space-y-4">
        <Button variant="ghost" size="sm" className="-ml-2 gap-1.5" asChild>
          <Link to="/clientes">
            <ArrowLeft className="size-3.5" />
            Clientes
          </Link>
        </Button>

        <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
          <div className="min-w-0 space-y-2">
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="text-xl font-semibold tracking-tight">
                {cliente.companyName ?? cliente.fullName}
              </h1>
              <Badge variant={cliente.type === 'DISTRIBUTOR' ? 'info' : 'secondary'}>
                {ETIQUETAS_TIPO_CLIENTE[cliente.type] ?? cliente.type}
              </Badge>
              <Badge variant="muted">
                {ETIQUETAS_NIVEL_PRECIO[cliente.defaultPriceTier]}
              </Badge>
            </div>

            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted-foreground">
              <span className="font-mono">{cliente.code}</span>

              <a
                href={`tel:${cliente.phone}`}
                className="inline-flex items-center gap-1.5 underline-offset-4 hover:text-foreground hover:underline"
              >
                <Phone className="size-3.5" />
                {cliente.phone}
              </a>

              {cliente.email && (
                <a
                  href={`mailto:${cliente.email}`}
                  className="inline-flex items-center gap-1.5 underline-offset-4 hover:text-foreground hover:underline"
                >
                  <Mail className="size-3.5" />
                  {cliente.email}
                </a>
              )}

              {cliente.city && (
                <span className="inline-flex items-center gap-1.5">
                  <MapPin className="size-3.5" />
                  {cliente.city}
                </span>
              )}
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            <WhatsAppButton
              telefono={cliente.phone}
              mensaje={mensajeSeguimientoGeneral({
                cliente: cliente.fullName,
                taller,
              })}
              label="Enviar seguimiento por WhatsApp"
              titulo="Seguimiento por WhatsApp"
            />

            <EditCustomerDialog
              customer={cliente}
              trigger={
                <Button variant="outline" size="sm">
                  <Pencil />
                  Editar cliente
                </Button>
              }
            />

            <EquipmentDialog
              customerId={cliente.id}
              trigger={
                <Button variant="outline" size="sm">
                  <Laptop />
                  Registrar equipo
                </Button>
              }
            />

            <Button size="sm" asChild>
              <Link to="/ordenes-nueva">
                <Plus />
                Abrir orden
              </Link>
            </Button>
          </div>
        </div>
      </div>

      {/* ================= Resumen ================= */}

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label="Equipos registrados"
          value={data.equipment.length}
          hint="Con historial de servicio"
          icon={Laptop}
        />
        <StatCard
          label="Órdenes de servicio"
          value={data.orders.length}
          hint={`${formatMoney(gastoEnReparaciones, moneda)} en reparaciones`}
          icon={ClipboardList}
        />
        <StatCard
          label="Compras"
          value={data.sales.length}
          hint={formatMoney(gastoEnCompras, moneda)}
          icon={ShoppingCart}
        />
        <StatCard
          label="Garantías vigentes"
          value={garantiasVigentes}
          hint={`${data.warranties.length} registro(s) en total`}
          icon={ShieldCheck}
          highlight={garantiasVigentes > 0 ? 'success' : 'none'}
        />
      </div>

      {/* ================= Detalle ================= */}

      <Tabs defaultValue="equipos">
        <TabsList className="w-full justify-start overflow-x-auto no-scrollbar">
          <TabsTrigger value="equipos">
            Equipos
            <Badge variant="muted" className="ml-1">
              {data.equipment.length}
            </Badge>
          </TabsTrigger>
          <TabsTrigger value="ordenes">
            Órdenes
            <Badge variant="muted" className="ml-1">
              {data.orders.length}
            </Badge>
          </TabsTrigger>
          <TabsTrigger value="compras">
            Compras
            <Badge variant="muted" className="ml-1">
              {data.sales.length}
            </Badge>
          </TabsTrigger>
          <TabsTrigger value="garantias">
            Garantías
            <Badge variant="muted" className="ml-1">
              {data.warranties.length}
            </Badge>
          </TabsTrigger>
          <TabsTrigger value="datos">Datos</TabsTrigger>
        </TabsList>

        {/* ---------- Equipos ---------- */}
        <TabsContent value="equipos">
          <Card>
            <CardContent className="p-0">
              {/*
                El interruptor abre la única puerta de vuelta: una baja no
                borra nada, pero el equipo desaparece de esta lista y sin
                esto no habría forma de recuperarlo desde la aplicación.
              */}
              <div className="flex flex-wrap items-center justify-between gap-2 border-b px-4 py-2.5">
                <p className="text-xs text-muted-foreground">
                  {equipos.length} equipo{equipos.length === 1 ? '' : 's'}
                  {verBajas && ' (incluidos los dados de baja)'}
                </p>

                <div className="flex items-center gap-2">
                  <Switch
                    id="ver-equipos-de-baja"
                    checked={verBajas}
                    onCheckedChange={setVerBajas}
                  />
                  <Label htmlFor="ver-equipos-de-baja" className="text-xs font-normal">
                    Ver los dados de baja
                  </Label>
                </div>
              </div>

              {verBajas && cargandoBajas ? (
                <SectionLoader message="Cargando los equipos…" />
              ) : equipos.length === 0 ? (
                <EmptyState
                  icon={Laptop}
                  title="Sin equipos registrados"
                  description="Registra los equipos del cliente para poder enlazarlos a las órdenes y llevar su historial."
                  action={
                    <EquipmentDialog
                      customerId={cliente.id}
                      onSaved={invalidarEquipos}
                      trigger={
                        <Button size="sm" variant="outline">
                          <Laptop />
                          Registrar equipo
                        </Button>
                      }
                    />
                  }
                />
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Equipo</TableHead>
                      <TableHead>Tipo</TableHead>
                      <TableHead>Serie</TableHead>
                      <TableHead>Ficha técnica</TableHead>
                      <TableHead className="text-center">Órdenes</TableHead>
                      <TableHead>Registrado</TableHead>
                      <TableHead className="text-right">Acciones</TableHead>
                    </TableRow>
                  </TableHeader>

                  <TableBody>
                    {equipos.map((equipo) => {
                      const dadoDeBaja = Boolean(equipo.deletedAt);
                      const ordenes = equipo._count?.serviceOrders ?? 0;
                      const nombre =
                        [equipo.brand, equipo.model].filter(Boolean).join(' ') ||
                        ETIQUETAS_TIPO_EQUIPO[equipo.type];

                      return (
                        <TableRow key={equipo.id} className={dadoDeBaja ? 'opacity-60' : undefined}>
                          <TableCell>
                            <div className="flex flex-wrap items-center gap-1.5">
                              <p className="text-sm font-medium">{nombre}</p>
                              {dadoDeBaja ? (
                                <Badge variant="destructive" className="text-2xs">
                                  Dado de baja
                                </Badge>
                              ) : (
                                !equipo.isActive && (
                                  <Badge variant="muted" className="text-2xs">
                                    Archivado
                                  </Badge>
                                )
                              )}
                            </div>

                            {equipo.internalTag && (
                              <p className="text-2xs text-muted-foreground">
                                etiqueta {equipo.internalTag}
                              </p>
                            )}
                          </TableCell>

                          <TableCell className="text-sm">
                            {ETIQUETAS_TIPO_EQUIPO[equipo.type] ?? equipo.type}
                          </TableCell>

                          <TableCell className="font-mono text-xs">
                            {equipo.serialNumber ?? '—'}
                          </TableCell>

                          <TableCell className="max-w-[260px]">
                            <EquipmentSpecs
                              specs={equipo.specs}
                              variante="etiquetas"
                              limite={3}
                            />
                          </TableCell>

                          <TableCell className="text-center tabular-nums">{ordenes}</TableCell>

                          <TableCell className="text-sm text-muted-foreground">
                            {formatDate(equipo.createdAt)}
                          </TableCell>

                          <TableCell>
                            <div className="flex items-center justify-end gap-1">
                              <EquipmentDetailDialog
                                equipment={equipo}
                                trigger={
                                  <Button
                                    variant="ghost"
                                    size="icon-sm"
                                    aria-label={`Ver ${nombre}`}
                                  >
                                    <Eye />
                                  </Button>
                                }
                              />

                              {dadoDeBaja ? (
                                <ConfirmDialog
                                  trigger={
                                    <Button
                                      variant="ghost"
                                      size="icon-sm"
                                      aria-label={`Restaurar ${nombre}`}
                                    >
                                      <RotateCcw />
                                    </Button>
                                  }
                                  title={`¿Restaurar ${nombre}?`}
                                  description="El equipo vuelve a la lista y queda activo. Si su etiqueta interna ya se asignó a otro equipo, se devuelve sin etiqueta para no duplicarla."
                                  confirmLabel="Restaurar"
                                  onConfirm={async () => {
                                    await restaurar.mutateAsync(equipo.id);
                                  }}
                                />
                              ) : (
                                <>
                                  <EquipmentDialog
                                    customerId={cliente.id}
                                    equipment={equipo}
                                    onSaved={invalidarEquipos}
                                    trigger={
                                      <Button
                                        variant="ghost"
                                        size="icon-sm"
                                        aria-label={`Editar ${nombre}`}
                                      >
                                        <Pencil />
                                      </Button>
                                    }
                                  />

                                  <Button
                                    variant="ghost"
                                    size="icon-sm"
                                    loading={
                                      archivar.isPending &&
                                      archivar.variables?.id === equipo.id
                                    }
                                    onClick={() => archivar.mutate(equipo)}
                                    aria-label={
                                      equipo.isActive
                                        ? `Archivar ${nombre}`
                                        : `Reactivar ${nombre}`
                                    }
                                  >
                                    {equipo.isActive ? <Archive /> : <ArchiveRestore />}
                                  </Button>

                                  <ConfirmDialog
                                    trigger={
                                      <Button
                                        variant="ghost"
                                        size="icon-sm"
                                        className="text-muted-foreground hover:text-destructive"
                                        aria-label={`Dar de baja ${nombre}`}
                                      >
                                        <Trash2 />
                                      </Button>
                                    }
                                    title={`¿Dar de baja ${nombre}?`}
                                    description={
                                      ordenes > 0
                                        ? `El equipo sale de la lista pero sus ${ordenes} orden(es) y sus garantías se conservan. Si tiene alguna orden en curso, el sistema no lo permitirá hasta cerrarla. Se puede recuperar desde «Ver los dados de baja».`
                                        : 'El equipo sale de la lista y deja de ofrecerse al abrir órdenes. No se borra nada: se puede recuperar desde «Ver los dados de baja».'
                                    }
                                    confirmLabel="Dar de baja"
                                    destructive
                                    onConfirm={async () => {
                                      await darDeBaja.mutateAsync(equipo.id);
                                    }}
                                  />
                                </>
                              )}
                            </div>
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* ---------- Órdenes ---------- */}
        <TabsContent value="ordenes">
          <Card>
            <CardContent className="p-0">
              {data.orders.length === 0 ? (
                <EmptyState
                  icon={ClipboardList}
                  title="Sin órdenes de servicio"
                  description="Cuando el cliente traiga un equipo, la orden aparecerá aquí con todo su detalle."
                />
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Orden</TableHead>
                      <TableHead>Equipo</TableHead>
                      <TableHead>Problema y solución</TableHead>
                      <TableHead>Estado</TableHead>
                      <TableHead>Responsable</TableHead>
                      <TableHead className="text-right">Total</TableHead>
                      <TableHead>Fecha</TableHead>
                      <TableHead className="w-10" />
                    </TableRow>
                  </TableHeader>

                  <TableBody>
                    {data.orders.map((orden) => (
                      <TableRow
                        key={orden.id}
                        clickable
                        onClick={() => navigate(`/ordenes/${orden.id}`)}
                      >
                        <TableCell>
                          <span className="order-number">{orden.orderNumber}</span>
                          {orden._count && (
                            <p className="pt-0.5 text-2xs text-muted-foreground">
                              {orden._count.parts} componente(s)
                            </p>
                          )}
                        </TableCell>

                        <TableCell className="text-sm">
                          {orden.equipment
                            ? [orden.equipment.brand, orden.equipment.model]
                                .filter(Boolean)
                                .join(' ') || ETIQUETAS_TIPO_EQUIPO[orden.equipment.type]
                            : '—'}
                        </TableCell>

                        <TableCell>
                          <p className="max-w-[280px] truncate text-sm">
                            {orden.reportedProblem}
                          </p>
                          {orden.solution && (
                            <p className="max-w-[280px] truncate text-xs text-emerald-700 dark:text-emerald-400">
                              {orden.solution}
                            </p>
                          )}
                        </TableCell>

                        <TableCell>
                          <OrderStatusBadge
                            status={orden.status}
                            label={orden.statusLabel}
                          />
                        </TableCell>

                        <TableCell className="text-sm">
                          {orden.assignedTo?.fullName ?? (
                            <span className="text-muted-foreground">Sin asignar</span>
                          )}
                        </TableCell>

                        <TableCell className="money text-sm">
                          {formatMoney(orden.totalCost, orden.currency)}
                        </TableCell>

                        <TableCell className="text-sm text-muted-foreground">
                          {formatDate(orden.receivedAt)}
                        </TableCell>

                        {/* La fila navega al detalle: el botón no debe arrastrar
                            ese clic. */}
                        <TableCell onClick={(evento) => evento.stopPropagation()}>
                          <WhatsAppButton
                            soloIcono
                            telefono={cliente.phone}
                            label={etiquetaSegunEstadoOrden(orden.status)}
                            titulo={`Mensaje de la orden ${orden.orderNumber}`}
                            variant="ghost"
                            mensaje={mensajeSegunEstadoOrden({
                              cliente: cliente.fullName,
                              taller,
                              status: orden.status,
                              estadoLabel: orden.statusLabel,
                              orderNumber: orden.orderNumber,
                              equipo: nombreEquipo(orden.equipment),
                              problema: orden.reportedProblem,
                              promisedAt: orden.promisedAt,
                              diagnosis: orden.diagnosis,
                              solution: orden.solution,
                              total: orden.totalCost,
                              moneda: orden.currency,
                            })}
                          />
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* ---------- Compras ---------- */}
        <TabsContent value="compras">
          <Card>
            <CardContent className="p-0">
              {data.sales.length === 0 ? (
                <EmptyState
                  icon={ShoppingCart}
                  title="Sin compras registradas"
                  description="Aquí aparecerá la mercancía que se le haya vendido, con su garantía."
                />
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Venta</TableHead>
                      <TableHead>Artículos</TableHead>
                      <TableHead>Nivel</TableHead>
                      <TableHead>Vendedor</TableHead>
                      <TableHead>Estado</TableHead>
                      <TableHead className="text-right">Total</TableHead>
                      <TableHead>Fecha</TableHead>
                      <TableHead className="w-10" />
                    </TableRow>
                  </TableHeader>

                  <TableBody>
                    {data.sales.map((venta) => (
                      <TableRow key={venta.id}>
                        <TableCell className="order-number">{venta.saleNumber}</TableCell>

                        <TableCell>
                          <div className="space-y-0.5">
                            {venta.items.slice(0, 3).map((item, indice) => (
                              <div
                                key={indice}
                                className="flex items-center gap-1.5 text-xs"
                              >
                                <span className="max-w-[200px] truncate">
                                  {item.quantity} × {item.description}
                                </span>
                                {item.condition !== 'NEW' && (
                                  <ConditionBadge condition={item.condition} />
                                )}
                              </div>
                            ))}
                            {venta.items.length > 3 && (
                              <p className="text-2xs text-muted-foreground">
                                y {venta.items.length - 3} más
                              </p>
                            )}
                          </div>
                        </TableCell>

                        <TableCell>
                          <Badge variant="muted">
                            {ETIQUETAS_NIVEL_PRECIO[venta.priceTier]}
                          </Badge>
                        </TableCell>

                        <TableCell className="text-sm">
                          {venta.seller?.fullName ?? '—'}
                        </TableCell>

                        <TableCell>
                          <SaleStatusBadge status={venta.status} />
                        </TableCell>

                        <TableCell className="money text-sm">
                          {formatMoney(venta.total, venta.currency)}
                        </TableCell>

                        <TableCell className="text-sm text-muted-foreground">
                          {formatDate(venta.soldAt)}
                        </TableCell>

                        <TableCell>
                          <Button
                            variant="ghost"
                            size="icon-sm"
                            onClick={() => void documentsApi.openSale(venta.id)}
                            aria-label="Ver comprobante"
                          >
                            <ShoppingCart className="size-3.5" />
                          </Button>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* ---------- Garantías ---------- */}
        <TabsContent value="garantias">
          <Card>
            <CardContent className="p-0">
              {data.warranties.length === 0 ? (
                <EmptyState
                  icon={ShieldCheck}
                  title="Sin garantías registradas"
                  description="Las garantías se emiten automáticamente al completar una orden o confirmar una venta."
                />
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Código</TableHead>
                      <TableHead>Cubre</TableHead>
                      <TableHead>Serie</TableHead>
                      <TableHead>Estado</TableHead>
                      <TableHead>Desde</TableHead>
                      <TableHead>Vence</TableHead>
                    </TableRow>
                  </TableHeader>

                  <TableBody>
                    {data.warranties.map((garantia) => (
                      <TableRow key={garantia.id}>
                        <TableCell className="font-mono text-xs">{garantia.code}</TableCell>

                        <TableCell>
                          <p className="max-w-[260px] truncate text-sm">
                            {garantia.itemName}
                          </p>
                          {garantia.months > 0 && (
                            <p className="text-2xs text-muted-foreground">
                              {garantia.months} {garantia.months === 1 ? 'mes' : 'meses'}
                            </p>
                          )}
                        </TableCell>

                        <TableCell className="font-mono text-xs">
                          {garantia.serialNumber ?? '—'}
                        </TableCell>

                        <TableCell>
                          <WarrantyStatusBadge status={garantia.status} />
                          {garantia.voidReason && (
                            <p className="max-w-[200px] truncate pt-0.5 text-2xs text-muted-foreground">
                              {garantia.voidReason}
                            </p>
                          )}
                        </TableCell>

                        <TableCell className="text-sm text-muted-foreground">
                          {formatDate(garantia.startsAt)}
                        </TableCell>

                        <TableCell className="text-sm text-muted-foreground">
                          {garantia.endsAt ? formatDate(garantia.endsAt) : 'sin cobertura'}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* ---------- Datos del cliente ---------- */}
        <TabsContent value="datos">
          <Card>
            <CardHeader className="flex-row items-center justify-between gap-3 pb-3">
              <CardTitle>Datos registrados</CardTitle>

              <EditCustomerDialog
                customer={cliente}
                trigger={
                  <Button variant="outline" size="sm">
                    <Pencil />
                    Corregir datos
                  </Button>
                }
              />
            </CardHeader>

            <CardContent className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <Dato label="Nombre de contacto">{cliente.fullName}</Dato>
                {cliente.companyName && (
                  <Dato label="Razón social">{cliente.companyName}</Dato>
                )}
                <Dato label="Documento / NIT">{cliente.documentId ?? '—'}</Dato>
                <Dato label="Teléfono">{cliente.phone}</Dato>
                {cliente.altPhone && (
                  <Dato label="Teléfono alterno">{cliente.altPhone}</Dato>
                )}
                <Dato label="Correo">{cliente.email ?? '—'}</Dato>
                <Dato label="Dirección">{cliente.address ?? '—'}</Dato>
                <Dato label="Ciudad">{cliente.city ?? '—'}</Dato>
                <Dato label="Departamento">{cliente.state ?? '—'}</Dato>
                <Dato label="País">{cliente.country ?? '—'}</Dato>
                <Dato label="Nivel de precio por defecto">
                  {ETIQUETAS_NIVEL_PRECIO[cliente.defaultPriceTier]}
                </Dato>
                <Dato label="Registrado">{formatDate(cliente.createdAt)}</Dato>
              </div>

              {cliente.notes && (
                <>
                  <Separator />
                  <Dato label="Observaciones internas">{cliente.notes}</Dato>
                </>
              )}

              {cliente.createdBy && (
                <p className="text-xs text-muted-foreground">
                  Registrado por {cliente.createdBy.fullName}
                </p>
              )}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}

/** Marca y modelo, o el tipo de equipo si no se registraron. */
function nombreEquipo(
  equipo: { type: EquipmentType; brand?: string | null; model?: string | null } | null | undefined,
): string | null {
  if (!equipo) return null;

  return (
    [equipo.brand, equipo.model].filter(Boolean).join(' ') ||
    ETIQUETAS_TIPO_EQUIPO[equipo.type] ||
    null
  );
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
