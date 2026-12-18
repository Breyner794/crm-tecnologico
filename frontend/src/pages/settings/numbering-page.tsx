import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Hash, Info, RotateCcw, Save } from 'lucide-react';
import { toast } from 'sonner';

import { numberingApi } from '@/api';
import { queryKeys } from '@/lib/query-client';
import { PageHeader } from '@/components/shared/page-header';
import { SectionLoader } from '@/components/shared/full-page-loader';
import { TagPrefixesCard } from '@/components/settings/tag-prefixes-card';
import { ConfirmDialog } from '@/components/shared/confirm-dialog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Checkbox, Label, Separator } from '@/components/ui/primitives';
import type { NumberingEntry } from '@/types';

/**
 * Numeración.
 *
 * Cada serie —órdenes, clientes, ventas y garantías— se nombra como el
 * taller quiera. La regla que gobierna la pantalla, y que hay que dejar
 * clara a quien la usa, es que **cambiar el formato no renumera nada**:
 * los números ya emitidos viajan en documentos impresos, correos y
 * enlaces que el cliente ya tiene, así que se quedan como están y el
 * formato nuevo rige a partir del siguiente registro.
 */
export function NumberingPage() {
  const { data: series, isLoading } = useQuery({
    queryKey: queryKeys.numbering,
    queryFn: numberingApi.list,
  });

  return (
    <div className="space-y-5">
      <PageHeader
        title="Numeración"
        description="Cómo se nombran las órdenes, los clientes y las etiquetas de los equipos."
      />

      <Button variant="ghost" size="sm" asChild className="-ml-2">
        <Link to="/configuracion">
          <ArrowLeft />
          Volver a Configuración
        </Link>
      </Button>

      <div className="flex gap-2.5 rounded-md border border-sky-500/30 bg-sky-500/[0.05] p-3">
        <Info className="mt-0.5 size-4 shrink-0 text-sky-600 dark:text-sky-400" />
        <p className="text-xs leading-relaxed text-muted-foreground">
          Cambiar un formato <strong>no renumera lo ya emitido</strong>. Las órdenes,
          clientes y comprobantes que existen conservan su número, porque ese número está
          impreso en documentos y enlaces que el cliente ya tiene. El formato nuevo se
          aplica al siguiente registro que se cree.
        </p>
      </div>

      {isLoading && <SectionLoader message="Cargando los consecutivos…" />}

      {series?.map((entrada) => (
        <SerieCard key={entrada.serie} entrada={entrada} />
      ))}

      <Separator />

      <TagPrefixesCard />
    </div>
  );
}

// =====================================================================

function SerieCard({ entrada }: { entrada: NumberingEntry }) {
  const queryClient = useQueryClient();

  const [prefijo, setPrefijo] = useState(entrada.formato.prefix);
  const [conAnio, setConAnio] = useState(entrada.formato.includeYear);
  const [digitos, setDigitos] = useState(String(entrada.formato.padding));
  const [inicio, setInicio] = useState(String(entrada.formato.startAt));
  const [reiniciar, setReiniciar] = useState(false);

  // Si el servidor devuelve otro formato —porque se guardó desde otra
  // pestaña o se restableció— el formulario sigue al dato, no al revés.
  useEffect(() => {
    setPrefijo(entrada.formato.prefix);
    setConAnio(entrada.formato.includeYear);
    setDigitos(String(entrada.formato.padding));
    setInicio(String(entrada.formato.startAt));
    setReiniciar(false);
  }, [entrada.formato]);

  const refrescar = () =>
    queryClient.invalidateQueries({ queryKey: queryKeys.numbering });

  const guardar = useMutation({
    mutationFn: () =>
      numberingApi.update(entrada.serie, {
        prefix: prefijo.trim(),
        includeYear: conAnio,
        padding: Number(digitos) || entrada.porDefecto.padding,
        startAt: Number(inicio) || entrada.porDefecto.startAt,
        resetCounter: reiniciar,
      }),
    onSuccess: (actualizada) => {
      toast.success(`Numeración de ${actualizada.nombre.toLowerCase()} guardada`, {
        description: `El siguiente número será ${actualizada.siguiente}.`,
      });
      void refrescar();
    },
  });

  const restablecer = useMutation({
    mutationFn: () => numberingApi.reset(entrada.serie),
    onSuccess: () => {
      toast.success('Se volvió al formato por defecto');
      void refrescar();
    },
  });

  const digitosValidos = Math.min(Math.max(Number(digitos) || 1, 1), 12);
  const inicioValido = Math.max(Number(inicio) || 1, 1);

  const ejemplo = `${prefijo.trim()}${conAnio ? `${entrada.year}-` : ''}${String(
    inicioValido,
  ).padStart(digitosValidos, '0')}`;

  const sinCambios =
    prefijo.trim() === entrada.formato.prefix &&
    conAnio === entrada.formato.includeYear &&
    digitosValidos === entrada.formato.padding &&
    inicioValido === entrada.formato.startAt &&
    !reiniciar;

  return (
    <Card>
      <CardHeader className="pb-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle className="flex items-center gap-2">
            <Hash className="size-4" />
            {entrada.nombre}
          </CardTitle>

          {entrada.personalizado ? (
            <Badge variant="info">Personalizado</Badge>
          ) : (
            <Badge variant="secondary">Por defecto</Badge>
          )}
        </div>

        <p className="text-xs leading-relaxed text-muted-foreground">
          Siguiente número: <span className="font-mono">{entrada.siguiente}</span> ·{' '}
          {entrada.emitidos} emitido(s)
          {entrada.ultimo && (
            <>
              {' '}
              · último: <span className="font-mono">{entrada.ultimo}</span>
            </>
          )}
        </p>
      </CardHeader>

      <CardContent className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-[1fr_auto_auto]">
          <div className="space-y-1.5">
            <Label htmlFor={`prefijo-${entrada.serie}`}>Prefijo</Label>
            <Input
              id={`prefijo-${entrada.serie}`}
              value={prefijo}
              onChange={(evento) => setPrefijo(evento.target.value)}
              placeholder={entrada.porDefecto.prefix}
              className="font-mono"
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor={`digitos-${entrada.serie}`}>Dígitos</Label>
            <Input
              id={`digitos-${entrada.serie}`}
              type="number"
              min={1}
              max={12}
              value={digitos}
              onChange={(evento) => setDigitos(evento.target.value)}
              className="w-24"
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor={`inicio-${entrada.serie}`}>Empieza en</Label>
            <Input
              id={`inicio-${entrada.serie}`}
              type="number"
              min={1}
              value={inicio}
              onChange={(evento) => setInicio(evento.target.value)}
              className="w-28"
            />
          </div>
        </div>

        <label className="flex cursor-pointer items-center gap-2.5">
          <Checkbox
            checked={conAnio}
            onCheckedChange={(valor) => setConAnio(valor === true)}
          />
          <span className="text-sm">
            Incluir el año ({entrada.year}) entre el prefijo y el número
          </span>
        </label>

        <p className="text-xs text-muted-foreground">
          Así quedaría el primer número de la serie:{' '}
          <code className="font-mono text-foreground">{ejemplo}</code>. El prefijo admite
          letras, números, punto, guion, guion bajo y barra.
        </p>

        <Separator />

        <label className="flex cursor-pointer items-start gap-2.5">
          <Checkbox
            className="mt-0.5"
            checked={reiniciar}
            onCheckedChange={(valor) => setReiniciar(valor === true)}
          />
          <span className="space-y-0.5">
            <span className="block text-sm">Reiniciar el contador de {entrada.year}</span>
            <span className="block text-xs leading-relaxed text-muted-foreground">
              La serie vuelve a empezar en el número de inicio. Lo ya emitido se conserva:
              si el número nuevo chocara con uno antiguo, se salta al siguiente libre.
            </span>
          </span>
        </label>

        <div className="flex flex-wrap items-center justify-between gap-2">
          {entrada.personalizado ? (
            <ConfirmDialog
              trigger={
                <Button variant="ghost" size="sm" loading={restablecer.isPending}>
                  <RotateCcw />
                  Restablecer
                </Button>
              }
              title="Volver al formato por defecto"
              description={`La serie volverá al formato ${entrada.porDefecto.prefix}${
                entrada.porDefecto.includeYear ? `${entrada.year}-` : ''
              }${String(entrada.porDefecto.startAt).padStart(
                entrada.porDefecto.padding,
                '0',
              )}, con ${entrada.porDefecto.padding} dígitos. Lo ya emitido no cambia.`}
              confirmLabel="Restablecer"
              onConfirm={() => restablecer.mutate()}
            />
          ) : (
            <span />
          )}

          <Button
            size="sm"
            disabled={sinCambios || !prefijo.trim()}
            loading={guardar.isPending}
            onClick={() => guardar.mutate()}
          >
            <Save />
            Guardar
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
