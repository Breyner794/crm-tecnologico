import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { Eye, Lock, MessageSquarePlus, Trash2 } from 'lucide-react';
import { toast } from 'sonner';

import { ordersApi } from '@/api';
import { useAuthStore } from '@/stores/auth-store';
import { cn, formatDateTime, formatRelative, initials } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { NumberInput, Textarea } from '@/components/ui/input';
import { Avatar, AvatarFallback, Label, Switch } from '@/components/ui/primitives';
import { EmptyState } from '@/components/shared/empty-state';
import { ConfirmDialog } from '@/components/shared/confirm-dialog';
import type { ServiceOrder } from '@/types';

interface OrderNotesSectionProps {
  order: ServiceOrder;
  onDone: () => void;
}

/**
 * Notas de la orden.
 *
 * Hay dos clases y la diferencia importa: las internas son para el
 * equipo del taller, y las visibles al cliente aparecen en su enlace de
 * seguimiento. El cambio entre una y otra está a la vista al escribir,
 * para que nadie publique por error una nota interna.
 */
export function OrderNotesSection({ order, onDone }: OrderNotesSectionProps) {
  const user = useAuthStore((estado) => estado.user);
  const esAdmin = user?.role === 'ADMIN';
  const cerrada = order.status === 'DELIVERED' || order.status === 'CANCELLED';

  const [cuerpo, setCuerpo] = useState('');
  const [visibleAlCliente, setVisibleAlCliente] = useState(false);
  const [minutos, setMinutos] = useState<string>('');

  const agregar = useMutation({
    mutationFn: () =>
      ordersApi.addNote(order.id, {
        body: cuerpo.trim(),
        visibility: visibleAlCliente ? 'CUSTOMER' : 'INTERNAL',
        minutesSpent: minutos ? Number(minutos) : undefined,
      }),
    onSuccess: () => {
      toast.success(
        visibleAlCliente ? 'Nota publicada para el cliente' : 'Nota interna guardada',
      );
      setCuerpo('');
      setMinutos('');
      setVisibleAlCliente(false);
      onDone();
    },
  });

  const quitar = useMutation({
    mutationFn: (noteId: string) => ordersApi.removeNote(order.id, noteId),
    onSuccess: () => {
      toast.success('Nota eliminada');
      onDone();
    },
  });

  const puedeEnviar = cuerpo.trim().length >= 2;

  return (
    <div className="space-y-4">
      {/* ---------------- Nueva nota ---------------- */}

      {!cerrada && (
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-sm">Agregar una nota</CardTitle>
          </CardHeader>

          <CardContent className="space-y-3">
            <Textarea
              rows={3}
              value={cuerpo}
              onChange={(evento) => setCuerpo(evento.target.value)}
              placeholder={
                visibleAlCliente
                  ? 'Lo que el cliente leerá en su enlace de seguimiento…'
                  : 'Lo que el equipo del taller debe saber de esta orden…'
              }
            />

            <div
              className={cn(
                'flex flex-col gap-3 rounded-md border p-3 sm:flex-row sm:items-center sm:justify-between',
                visibleAlCliente && 'border-sky-500/40 bg-sky-500/[0.05]',
              )}
            >
              <div className="flex items-start gap-2.5">
                {visibleAlCliente ? (
                  <Eye className="mt-0.5 size-4 shrink-0 text-sky-600 dark:text-sky-400" />
                ) : (
                  <Lock className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
                )}

                <div className="space-y-0.5">
                  <Label htmlFor="visibilidad-nota">
                    {visibleAlCliente ? 'Visible para el cliente' : 'Nota interna'}
                  </Label>
                  <p className="text-xs leading-relaxed text-muted-foreground">
                    {visibleAlCliente
                      ? 'Aparecerá en el enlace de seguimiento del cliente.'
                      : 'Solo la ve el personal del taller.'}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-3">
                <div className="flex items-center gap-2">
                  <Label
                    htmlFor="minutos"
                    className="whitespace-nowrap text-xs font-normal"
                  >
                    Minutos
                  </Label>
                  <NumberInput
                    id="minutos"
                    min="0"
                    value={minutos}
                    onChange={(evento) => setMinutos(evento.target.value)}
                    placeholder="—"
                    containerClassName="h-8 w-20"
                    className="text-sm"
                    suffix="min"
                  />
                </div>

                <Switch
                  id="visibilidad-nota"
                  checked={visibleAlCliente}
                  onCheckedChange={setVisibleAlCliente}
                />
              </div>
            </div>

            <div className="flex justify-end">
              <Button
                size="sm"
                disabled={!puedeEnviar}
                loading={agregar.isPending}
                onClick={() => agregar.mutate()}
              >
                <MessageSquarePlus />
                {visibleAlCliente ? 'Publicar para el cliente' : 'Guardar nota interna'}
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      {/* ---------------- Notas existentes ---------------- */}

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-sm">
            Notas de la orden
            {order.notes.length > 0 && (
              <span className="ml-1.5 font-normal text-muted-foreground">
                ({order.notes.length})
              </span>
            )}
          </CardTitle>
        </CardHeader>

        <CardContent>
          {order.notes.length === 0 ? (
            <EmptyState
              title="No hay notas todavía"
              description="Las notas sirven para dejar constancia de lo que se habló con el cliente y de lo que el siguiente turno necesita saber."
            />
          ) : (
            <ul className="space-y-4">
              {order.notes.map((nota) => {
                const esPropia = nota.author?.id === user?.id;
                const esPublica = nota.visibility === 'CUSTOMER';

                return (
                  <li key={nota.id} className="flex gap-3">
                    <Avatar className="size-8 shrink-0">
                      <AvatarFallback className="bg-muted text-2xs">
                        {initials(nota.author?.fullName)}
                      </AvatarFallback>
                    </Avatar>

                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-medium">
                          {nota.author?.fullName ?? 'Sistema'}
                        </span>

                        {nota.author?.role === 'ADMIN' && (
                          <Badge variant="muted">Administrador</Badge>
                        )}

                        {esPublica ? (
                          <Badge variant="info">
                            <Eye className="size-2.5" />
                            Visible al cliente
                          </Badge>
                        ) : (
                          <Badge variant="secondary">
                            <Lock className="size-2.5" />
                            Interna
                          </Badge>
                        )}

                        {nota.minutesSpent ? (
                          <span className="text-2xs text-muted-foreground">
                            {nota.minutesSpent} min
                          </span>
                        ) : null}
                      </div>

                      <p
                        className={cn(
                          'whitespace-pre-wrap rounded-md px-3 py-2 text-sm leading-relaxed',
                          esPublica ? 'bg-sky-500/[0.06]' : 'bg-muted/60',
                        )}
                      >
                        {nota.body}
                      </p>

                      <p className="text-2xs text-muted-foreground">
                        {formatRelative(nota.createdAt)} ·{' '}
                        {formatDateTime(nota.createdAt)}
                      </p>
                    </div>

                    {(esAdmin || esPropia) && !cerrada && (
                      <ConfirmDialog
                        trigger={
                          <Button
                            variant="ghost"
                            size="icon-sm"
                            className="shrink-0 text-muted-foreground hover:text-destructive"
                            aria-label="Eliminar nota"
                          >
                            <Trash2 />
                          </Button>
                        }
                        title="¿Eliminar esta nota?"
                        description={
                          esPublica
                            ? 'La nota dejará de aparecer en el enlace de seguimiento del cliente.'
                            : 'La nota se quitará de la orden.'
                        }
                        confirmLabel="Eliminar"
                        destructive
                        onConfirm={() =>
                          quitar.mutateAsync(nota.id).then(() => undefined)
                        }
                      />
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
