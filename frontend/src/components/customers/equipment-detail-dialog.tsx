import { useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Archive, ClipboardList, Package, Tag } from 'lucide-react';

import { equipmentApi } from '@/api';
import { formatDate, formatMoney } from '@/lib/utils';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { Badge } from '@/components/ui/badge';
import { Separator } from '@/components/ui/primitives';
import { SectionLoader } from '@/components/shared/full-page-loader';
import { EmptyState } from '@/components/shared/empty-state';
import {
  ETIQUETAS_TIPO_EQUIPO,
  ETIQUETAS_TIPO_SERVICIO,
  OrderStatusBadge,
} from '@/components/shared/status-badge';
import { EquipmentSpecs } from '@/components/customers/equipment-specs';
import type { Equipment } from '@/types';

interface EquipmentDetailDialogProps {
  equipment: Pick<Equipment, 'id' | 'type' | 'brand' | 'model'>;
  trigger: ReactNode;
}

/**
 * Todo lo que se sabe de un equipo, en una sola lectura.
 *
 * La ficha técnica se pedía al registrar el equipo y luego no se podía
 * consultar en ninguna pantalla. El historial de servicio ya venía del
 * servidor con los repuestos de cada orden y tampoco se usaba: es lo
 * primero que hace falta cuando el mismo equipo vuelve al mostrador.
 *
 * Se carga solo al abrir: la tabla del cliente puede tener veinte
 * equipos y no tiene sentido pedir el historial de todos.
 */
export function EquipmentDetailDialog({ equipment, trigger }: EquipmentDetailDialogProps) {
  const [abierto, setAbierto] = useState(false);

  const { data, isLoading } = useQuery({
    queryKey: ['equipment', equipment.id, 'detalle'],
    queryFn: () => equipmentApi.byId(equipment.id),
    enabled: abierto,
  });

  const nombre =
    [equipment.brand, equipment.model].filter(Boolean).join(' ') ||
    ETIQUETAS_TIPO_EQUIPO[equipment.type] ||
    'Equipo';

  const ordenes = data?.serviceOrders ?? [];

  return (
    <Dialog open={abierto} onOpenChange={setAbierto}>
      <DialogTrigger asChild>{trigger}</DialogTrigger>

      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle className="flex flex-wrap items-center gap-2">
            {nombre}
            {data && !data.isActive && <Badge variant="muted">Archivado</Badge>}
            {data?.deletedAt && <Badge variant="destructive">Dado de baja</Badge>}
          </DialogTitle>
          <DialogDescription>
            {ETIQUETAS_TIPO_EQUIPO[equipment.type] ?? equipment.type}
            {data?.customer && ` · ${data.customer.fullName} (${data.customer.code})`}
          </DialogDescription>
        </DialogHeader>

        {isLoading || !data ? (
          <SectionLoader message="Cargando el equipo…" />
        ) : (
          <div className="space-y-5">
            {/* ---------- Identificación ---------- */}

            <div className="grid gap-3 sm:grid-cols-2">
              <Dato label="Número de serie">
                <span className="font-mono text-xs">{data.serialNumber || '—'}</span>
              </Dato>

              <Dato label="Etiqueta interna">
                {data.internalTag ? (
                  <span className="inline-flex items-center gap-1.5 font-mono text-xs">
                    <Tag className="size-3 text-muted-foreground" />
                    {data.internalTag}
                  </span>
                ) : (
                  '—'
                )}
              </Dato>

              <Dato label="Registrado">
                {formatDate(data.createdAt)}
                {data.createdBy && ` por ${data.createdBy.fullName}`}
              </Dato>

              <Dato label="Órdenes de servicio">
                {ordenes.length === 0 ? 'Ninguna todavía' : `${ordenes.length}`}
              </Dato>
            </div>

            <Separator />

            {/* ---------- Ficha técnica ---------- */}

            <section className="space-y-2">
              <h3 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                <Package className="size-3.5" />
                Ficha técnica
              </h3>

              <EquipmentSpecs
                specs={data.specs}
                vacio="No se registró la ficha técnica de este equipo."
              />
            </section>

            {/* ---------- Accesorios y notas ---------- */}

            {(Array.isArray(data.accessories) && data.accessories.length > 0) ||
            data.notes ? (
              <section className="space-y-2">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Accesorios y observaciones
                </h3>

                {Array.isArray(data.accessories) && data.accessories.length > 0 && (
                  <div className="flex flex-wrap gap-1">
                    {data.accessories.map((accesorio, indice) => (
                      <Badge key={indice} variant="secondary" className="font-normal">
                        {typeof accesorio === 'string'
                          ? accesorio
                          : String((accesorio as { name?: string })?.name ?? '')}
                      </Badge>
                    ))}
                  </div>
                )}

                {data.notes && (
                  <p className="whitespace-pre-line text-xs leading-relaxed text-muted-foreground">
                    {data.notes}
                  </p>
                )}
              </section>
            ) : null}

            <Separator />

            {/* ---------- Historial ---------- */}

            <section className="space-y-2">
              <h3 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                <ClipboardList className="size-3.5" />
                Historial de servicio
              </h3>

              {ordenes.length === 0 ? (
                <EmptyState
                  icon={Archive}
                  title="Sin órdenes todavía"
                  description="Cuando este equipo entre al taller, cada visita quedará aquí con lo que se le hizo."
                  className="py-8"
                />
              ) : (
                <ul className="space-y-2.5">
                  {ordenes.map((orden) => (
                    <li key={orden.id} className="rounded-md border p-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <Link
                          to={`/ordenes/${orden.id}`}
                          className="font-mono text-xs font-medium hover:underline"
                        >
                          {orden.orderNumber}
                        </Link>

                        <div className="flex flex-wrap items-center gap-1.5">
                          <Badge variant="muted" className="text-2xs font-normal">
                            {ETIQUETAS_TIPO_SERVICIO[orden.serviceKind] ?? orden.serviceKind}
                          </Badge>
                          <OrderStatusBadge status={orden.status} />
                        </div>
                      </div>

                      <p className="mt-2 text-xs leading-relaxed">{orden.reportedProblem}</p>

                      {(orden.solution || orden.diagnosis) && (
                        <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                          {orden.solution || orden.diagnosis}
                        </p>
                      )}

                      {orden.parts && orden.parts.length > 0 && (
                        <div className="mt-2 flex flex-wrap gap-1">
                          {orden.parts.map((repuesto, indice) => (
                            <Badge
                              key={`${orden.id}-${indice}`}
                              variant="secondary"
                              className="text-2xs font-normal"
                            >
                              {repuesto.quantity > 1 && `${repuesto.quantity}× `}
                              {repuesto.description}
                              {repuesto.hasWarranty &&
                                repuesto.warrantyMonths > 0 &&
                                ` · ${repuesto.warrantyMonths} m de garantía`}
                            </Badge>
                          ))}
                        </div>
                      )}

                      <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-2xs text-muted-foreground">
                        <span>Recibido el {formatDate(orden.receivedAt)}</span>
                        {orden.deliveredAt && (
                          <span>Entregado el {formatDate(orden.deliveredAt)}</span>
                        )}
                        {orden.assignedTo && <span>{orden.assignedTo.fullName}</span>}
                        <span className="font-medium text-foreground">
                          {formatMoney(orden.totalCost, orden.currency)}
                        </span>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

function Dato({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="min-w-0 space-y-0.5">
      <p className="text-2xs font-medium uppercase tracking-wide text-muted-foreground">
        {label}
      </p>
      <p className="truncate text-sm">{children}</p>
    </div>
  );
}
