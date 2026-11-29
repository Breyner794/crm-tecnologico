import { useQuery } from '@tanstack/react-query';

import { templatesApi } from '@/api';
import { Skeleton, Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/primitives';
import type { TemplateKind } from '@/types';

interface MarkerPaletteProps {
  kind: TemplateKind;
  /** Recibe la clave del marcador, sin las llaves. */
  onInsert: (marker: string) => void;
}

/**
 * Marcadores disponibles para el tipo de plantilla que se está
 * editando. Se insertan con un clic porque escribirlos a mano es la
 * forma más fácil de equivocarse en una llave o en un acento.
 */
export function MarkerPalette({ kind, onInsert }: MarkerPaletteProps) {
  const { data, isLoading } = useQuery({
    queryKey: ['templates', 'markers', kind],
    queryFn: () => templatesApi.markers(kind),
    staleTime: 30 * 60_000,
  });

  if (isLoading) {
    return (
      <div className="space-y-2">
        <Skeleton className="h-4 w-24" />
        <Skeleton className="h-16 w-full" />
      </div>
    );
  }

  const grupos = data?.groups ?? [];

  if (grupos.length === 0) {
    return (
      <p className="text-xs text-muted-foreground">
        No hay marcadores disponibles para este tipo de plantilla.
      </p>
    );
  }

  return (
    <div className="space-y-3">
      {grupos.map((grupo) => (
        <div key={grupo.group} className="space-y-1.5">
          <p className="text-2xs font-medium uppercase tracking-wide text-muted-foreground">
            {grupo.group}
          </p>

          <div className="flex flex-wrap gap-1.5">
            {grupo.markers.map((marcador) => (
              <Tooltip key={marcador.key}>
                <TooltipTrigger asChild>
                  <button
                    type="button"
                    onClick={() => onInsert(marcador.key)}
                    className="rounded border border-input bg-muted/40 px-1.5 py-0.5 font-mono text-2xs transition-colors hover:bg-accent hover:text-accent-foreground"
                  >
                    {marcador.key}
                  </button>
                </TooltipTrigger>

                <TooltipContent className="max-w-56">
                  <p>{marcador.description}</p>
                  <p className="text-muted-foreground">Ejemplo: {marcador.example}</p>
                </TooltipContent>
              </Tooltip>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}
