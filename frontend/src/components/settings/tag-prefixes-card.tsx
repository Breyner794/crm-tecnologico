import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Tag, Trash2 } from 'lucide-react';
import { toast } from 'sonner';

import { equipmentApi } from '@/api';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input, NumberInput } from '@/components/ui/input';
import { Label } from '@/components/ui/primitives';
import { ConfirmDialog } from '@/components/shared/confirm-dialog';

/** Clave de caché local: el consecutivo solo se consulta desde aquí y desde el alta de equipos. */
const CLAVE_PREFIJOS = ['equipment', 'tag-prefixes'] as const;

/**
 * Consecutivos de la etiqueta interna que se pega al equipo.
 *
 * El taller define sus propias series («PC-», «IMP-») y el servidor
 * propone el siguiente número libre de cada una mirando las etiquetas ya
 * puestas. Eso importa: borrar un consecutivo aquí no renumera ni
 * desetiqueta nada, y una etiqueta escrita a mano también cuenta, así
 * que la propuesta nunca repite un número que ya exista.
 */
export function TagPrefixesCard() {
  const queryClient = useQueryClient();
  const [prefijo, setPrefijo] = useState('');
  const [digitos, setDigitos] = useState('4');
  const [inicio, setInicio] = useState('1');

  const { data: prefijos = [], isLoading } = useQuery({
    queryKey: CLAVE_PREFIJOS,
    queryFn: equipmentApi.tagPrefixes,
  });

  const refrescar = () => queryClient.invalidateQueries({ queryKey: CLAVE_PREFIJOS });

  const crear = useMutation({
    mutationFn: () =>
      equipmentApi.createTagPrefix({
        prefix: prefijo.trim(),
        padding: Number(digitos) || 4,
        startAt: Number(inicio) || 1,
      }),
    onSuccess: (creado) => {
      toast.success(`Consecutivo «${creado.prefix}» creado`, {
        description: `La siguiente etiqueta será ${creado.siguiente}.`,
      });
      setPrefijo('');
      void refrescar();
    },
  });

  const eliminar = useMutation({
    mutationFn: (valor: string) => equipmentApi.removeTagPrefix(valor),
    onSuccess: (resultado) => {
      toast.success(resultado.message);
      void refrescar();
    },
  });

  const ejemplo = `${prefijo.trim() || 'PC-'}${String(Number(inicio) || 1).padStart(
    Math.min(Math.max(Number(digitos) || 4, 1), 10),
    '0',
  )}`;

  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="flex items-center gap-2">
          <Tag className="size-4" />
          Etiqueta interna de los equipos
        </CardTitle>
        <p className="text-xs leading-relaxed text-muted-foreground">
          Las series que se ofrecen al rotular un equipo. Al registrarlo se elige la serie
          y el sistema propone el siguiente número libre; también se puede escribir la
          etiqueta a mano, y en los dos casos avisa si ya está asignada a otro equipo.
        </p>
      </CardHeader>

      <CardContent className="space-y-4">
        {/* ---------- Alta ---------- */}

        <form
          className="grid gap-3 rounded-md border p-3 sm:grid-cols-[1fr_auto_auto_auto] sm:items-end"
          onSubmit={(evento) => {
            evento.preventDefault();
            if (prefijo.trim()) crear.mutate();
          }}
        >
          <div className="space-y-1.5">
            <Label htmlFor="prefijo-etiqueta">Prefijo</Label>
            <Input
              id="prefijo-etiqueta"
              value={prefijo}
              maxLength={20}
              placeholder="PC-"
              onChange={(evento) => setPrefijo(evento.target.value)}
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="digitos-etiqueta">Dígitos</Label>
            <NumberInput
              id="digitos-etiqueta"
              min={1}
              max={10}
              value={digitos}
              onChange={(evento) => setDigitos(evento.target.value)}
              containerClassName="sm:w-24"
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="inicio-etiqueta">Empieza en</Label>
            <NumberInput
              id="inicio-etiqueta"
              min={0}
              value={inicio}
              onChange={(evento) => setInicio(evento.target.value)}
              containerClassName="sm:w-28"
            />
          </div>

          <Button type="submit" loading={crear.isPending} disabled={!prefijo.trim()}>
            <Plus />
            Crear
          </Button>

          <p className="text-2xs text-muted-foreground sm:col-span-4">
            Así quedaría la primera etiqueta: <span className="font-mono">{ejemplo}</span>
            . El prefijo admite letras, números, punto, guion, guion bajo y barra.
          </p>
        </form>

        {/* ---------- Series configuradas ---------- */}

        {isLoading ? (
          <p className="text-xs text-muted-foreground">Cargando los consecutivos…</p>
        ) : prefijos.length === 0 ? (
          <p className="rounded-md border border-dashed p-3 text-xs leading-relaxed text-muted-foreground">
            Todavía no hay consecutivos. Crea uno para que al registrar un equipo se pueda
            elegir la serie y el número salga solo.
          </p>
        ) : (
          <ul className="divide-y rounded-md border">
            {prefijos.map((serie) => (
              <li
                key={serie.prefix}
                className="flex flex-col gap-2 p-3 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-sm font-medium">{serie.prefix}</span>
                    <Badge variant="info">Siguiente: {serie.siguiente}</Badge>
                  </div>

                  <p className="text-2xs text-muted-foreground">
                    {serie.padding} dígito{serie.padding === 1 ? '' : 's'} · empieza en{' '}
                    {serie.startAt} · {serie.usados} equipo
                    {serie.usados === 1 ? '' : 's'} rotulado
                    {serie.usados === 1 ? '' : 's'}
                    {serie.ultima && ` · última: ${serie.ultima}`}
                  </p>
                </div>

                <ConfirmDialog
                  trigger={
                    <Button
                      variant="ghost"
                      size="sm"
                      className="shrink-0 text-destructive"
                    >
                      <Trash2 />
                      Quitar
                    </Button>
                  }
                  title={`¿Quitar el consecutivo «${serie.prefix}»?`}
                  description={
                    `Deja de ofrecerse al registrar equipos. Los ${serie.usados} equipo(s) ` +
                    'ya rotulados conservan su etiqueta y siguen apareciendo en las ' +
                    'búsquedas; si vuelves a crear la serie, la numeración continúa donde ' +
                    'quedó.'
                  }
                  confirmLabel="Quitar"
                  destructive
                  onConfirm={async () => {
                    await eliminar.mutateAsync(serie.prefix);
                  }}
                />
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
