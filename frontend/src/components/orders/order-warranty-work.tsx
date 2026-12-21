import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { ChevronDown, Lock, Save, ShieldAlert } from 'lucide-react';
import { toast } from 'sonner';

import { ordersApi } from '@/api';
import { cn, formatDateTime, formatMoney } from '@/lib/utils';
import { ETIQUETAS_FORMA_PAGO } from '@/components/shared/status-badge';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Textarea } from '@/components/ui/input';
import { Label } from '@/components/ui/primitives';
import type { OrderWarrantyCase, ServiceOrder } from '@/types';

interface Props {
  order: ServiceOrder;
  onDone: () => void;
}

/** Insignia ámbar que identifica todo lo que pertenece a una garantía. */
export function WarrantyCaseBadge({
  sequence,
  open,
  className,
}: {
  sequence: number;
  open?: boolean;
  className?: string;
}) {
  return (
    <Badge
      className={cn(
        'gap-1 border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300',
        className,
      )}
    >
      <ShieldAlert className="size-3" />
      Garantía #{sequence}
      {open && ' · en curso'}
    </Badge>
  );
}

/**
 * Trabajo técnico de cada garantía, en la pestaña Trabajo.
 *
 * La garantía en curso se puede editar; las ya entregadas quedan de solo
 * lectura, igual que el trabajo original de la orden.
 */
export function OrderWarrantyWork({ order, onDone }: Props) {
  if (order.warrantyCases.length === 0) return null;

  // La más reciente arriba: es la que se está trabajando.
  const casos = [...order.warrantyCases].sort((a, b) => b.sequence - a.sequence);

  return (
    <>
      {casos.map((caso) => (
        <WarrantyCaseCard key={caso.id} order={order} caso={caso} onDone={onDone} />
      ))}
    </>
  );
}

function WarrantyCaseCard({ order, caso, onDone }: Props & { caso: OrderWarrantyCase }) {
  const abierta = caso.status === 'OPEN';

  const [diagnostico, setDiagnostico] = useState<string | null>(null);
  const [solucion, setSolucion] = useState<string | null>(null);
  const [recomendaciones, setRecomendaciones] = useState<string | null>(null);
  const [motivoCompleto, setMotivoCompleto] = useState(false);

  const hayCambios =
    diagnostico !== null || solucion !== null || recomendaciones !== null;

  const guardar = useMutation({
    mutationFn: () =>
      ordersApi.updateWarrantyCase(order.id, caso.id, {
        diagnosis: diagnostico ?? undefined,
        solution: solucion ?? undefined,
        recommendations: recomendaciones ?? undefined,
      }),
    onSuccess: () => {
      toast.success(`Trabajo de la garantía #${caso.sequence} guardado`);
      setDiagnostico(null);
      setSolucion(null);
      setRecomendaciones(null);
      onDone();
    },
  });

  return (
    <Card
      className={cn(
        'overflow-hidden',
        abierta ? 'border-amber-500/50' : 'border-amber-500/25',
      )}
    >
      {/* Franja superior: distingue la garantía del trabajo original. */}

      <CardHeader className="space-y-2 pb-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle className="flex items-center gap-2">
            <ShieldAlert className="size-4 text-amber-600 dark:text-amber-400" />
            Garantía #{caso.sequence} — diagnóstico y solución
          </CardTitle>

          {abierta ? (
            <Badge className="border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300">
              En curso
            </Badge>
          ) : (
            <Badge variant="success">
              Entregada{caso.resolvedAt && ` el ${formatDateTime(caso.resolvedAt)}`}
            </Badge>
          )}
        </div>

        <p className="text-xs text-muted-foreground">
          Reabierta el {formatDateTime(caso.openedAt)}
          {caso.openedBy && ` por ${caso.openedBy.fullName}`}
          {caso.deliveredToName && ` · retirada por ${caso.deliveredToName}`}
        </p>
      </CardHeader>

      <CardContent className="space-y-4">
        {/* Motivo: obligatorio al reabrir, nunca editable. */}
        <div className="rounded-md border border-amber-500/30 bg-amber-500/[0.05] p-3">
          <p className="mb-1.5 flex items-center gap-1.5 text-xs font-medium uppercase tracking-wide text-amber-700 dark:text-amber-300">
            <Lock className="size-3" />
            Motivo del reingreso
          </p>
          <p
            className={cn(
              'whitespace-pre-wrap text-sm leading-relaxed',
              !motivoCompleto && 'line-clamp-4',
            )}
          >
            {caso.reason}
          </p>
          <button
            type="button"
            onClick={() => setMotivoCompleto((valor) => !valor)}
            className="mt-1.5 inline-flex items-center gap-1 text-xs font-medium text-amber-700 hover:underline dark:text-amber-300"
          >
            {motivoCompleto ? 'Ver menos' : 'Leer completo'}
            <ChevronDown
              className={cn(
                'size-3 transition-transform',
                motivoCompleto && 'rotate-180',
              )}
            />
          </button>
        </div>

        {abierta ? (
          <>
            <div className="space-y-1.5">
              <Label htmlFor={`g-diag-${caso.id}`}>Diagnóstico de la garantía</Label>
              <Textarea
                id={`g-diag-${caso.id}`}
                rows={4}
                placeholder="Qué falla se confirmó y si está relacionada con el trabajo entregado."
                value={diagnostico ?? caso.diagnosis ?? ''}
                onChange={(evento) => setDiagnostico(evento.target.value)}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor={`g-sol-${caso.id}`}>Solución dada en la garantía</Label>
              <Textarea
                id={`g-sol-${caso.id}`}
                rows={4}
                placeholder="Qué se reparó o reemplazó y cómo se verificó."
                value={solucion ?? caso.solution ?? ''}
                onChange={(evento) => setSolucion(evento.target.value)}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor={`g-rec-${caso.id}`}>Recomendaciones para el cliente</Label>
              <Textarea
                id={`g-rec-${caso.id}`}
                rows={3}
                placeholder="Qué debe cuidar el cliente para que no se repita."
                value={recomendaciones ?? caso.recommendations ?? ''}
                onChange={(evento) => setRecomendaciones(evento.target.value)}
              />
            </div>

            <div className="flex items-center justify-between gap-3 border-t pt-4">
              <p className="text-xs text-muted-foreground">
                {hayCambios
                  ? 'Tienes cambios sin guardar.'
                  : 'Para completar la garantía hacen falta el diagnóstico y la solución.'}
              </p>
              <Button
                size="sm"
                disabled={!hayCambios}
                loading={guardar.isPending}
                onClick={() => guardar.mutate()}
              >
                <Save />
                Guardar
              </Button>
            </div>
          </>
        ) : (
          <div className="space-y-3">
            <Texto label="Diagnóstico" valor={caso.diagnosis} />
            <Texto label="Solución" valor={caso.solution} />
            <Texto label="Recomendaciones" valor={caso.recommendations} />

            {caso.deliveryNote && (
              <div className="space-y-1 rounded-md border bg-muted/40 p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                    Observación de la entrega
                  </p>
                  {caso.surchargeTotal > 0 && (
                    <Badge variant={caso.surchargePaid ? 'success' : 'secondary'}>
                      Excedente {formatMoney(caso.surchargeTotal, order.currency)} ·{' '}
                      {caso.surchargePaid
                        ? `pagado${
                            caso.surchargePaymentMethod
                              ? ` (${ETIQUETAS_FORMA_PAGO[caso.surchargePaymentMethod]})`
                              : ''
                          }`
                        : 'pendiente'}
                    </Badge>
                  )}
                </div>
                <p className="whitespace-pre-wrap text-sm leading-relaxed">
                  {caso.deliveryNote}
                </p>
              </div>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function Texto({ label, valor }: { label: string; valor?: string | null }) {
  return (
    <div className="space-y-0.5">
      <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
        {label}
      </p>
      <p className="whitespace-pre-wrap text-sm leading-relaxed">
        {valor || <span className="text-muted-foreground">No se registró.</span>}
      </p>
    </div>
  );
}
