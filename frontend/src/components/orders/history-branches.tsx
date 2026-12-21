import type { ReactNode } from 'react';
import { ShieldAlert } from 'lucide-react';

import { cn } from '@/lib/utils';

/** Un movimiento de la línea de tiempo. */
export interface Hito {
  key: string;
  titulo: ReactNode;
  meta?: ReactNode;
  detalle?: ReactNode;
}

/** Una garantía: se desprende del tronco y lleva sus propios hitos. */
export interface Rama {
  key: string;
  sequence: number;
  abierta: boolean;
  subtitulo?: ReactNode;
  hitos: Hito[];
}

interface HistoryBranchesProps {
  tronco: Hito[];
  ramas: Rama[];
  /** Rótulo del tronco: el trabajo original de la orden. */
  etiquetaTronco?: string;
}

/*
 * Geometría: el tronco corre por x = 11px. Cada rama se desprende con
 * un codo redondeado y corre por x = 47px (36px más a la derecha). Los
 * números están en las clases para que Tailwind los genere.
 */

/**
 * Historial en ramas, al estilo de un grafo de git.
 *
 * El tronco es el trabajo original hasta la primera entrega; cada
 * garantía nace del tronco como una rama ámbar con su propio recorrido.
 * Si hay varias garantías, el tronco sigue punteado entre una y otra.
 */
export function HistoryBranches({
  tronco,
  ramas,
  etiquetaTronco = 'Orden original',
}: HistoryBranchesProps) {
  const hayRamaAbierta = ramas.some((r) => r.abierta);

  return (
    <div className="relative">
      <p className="mb-3 ml-8 text-xs font-medium uppercase tracking-wide text-muted-foreground">
        {etiquetaTronco}
      </p>

      {/* ---------- Tronco ---------- */}
      <ol>
        {tronco.map((hito, indice) => {
          const ultimo = indice === tronco.length - 1;
          const actual = ultimo && !hayRamaAbierta && ramas.length === 0;

          return (
            <li key={hito.key} className="relative flex gap-3 pb-5">
              {/* El tronco sigue hacia abajo si hay más hitos o ramas. */}
              {(!ultimo || ramas.length > 0) && (
                <span className="absolute bottom-0 left-[11px] top-3 w-0.5 -translate-x-1/2 bg-border" />
              )}

              <div className="relative z-10 flex w-[22px] shrink-0 justify-center">
                <span
                  className={cn(
                    'mt-1 size-2.5 rounded-full',
                    actual
                      ? 'bg-primary ring-4 ring-primary/20'
                      : ultimo
                        ? 'bg-foreground/60'
                        : 'bg-border',
                  )}
                />
              </div>

              <HitoCuerpo hito={hito} atenuado={!actual} />
            </li>
          );
        })}
      </ol>

      {/* ---------- Ramas de garantía ---------- */}
      {ramas.map((rama, indiceRama) => {
        const masRamas = indiceRama < ramas.length - 1;

        return (
          <div key={rama.key} className="relative pb-2">
            {/* El tronco continúa punteado hacia la siguiente garantía. */}
            {masRamas && (
              <span className="absolute bottom-0 left-[11px] top-0 -translate-x-[1px] border-l-2 border-dashed border-border" />
            )}

            {/* Codo: sale del tronco y gira hacia la rama. */}
            <span
              aria-hidden
              className={cn(
                'absolute left-[10px] top-0 h-[22px] w-[30px] rounded-bl-[14px] border-b-2 border-l-2',
                rama.abierta ? 'border-amber-500' : 'border-amber-500/50',
              )}
            />

            {/* Cabecera de la rama */}
            <div className="relative ml-10 flex flex-wrap items-center gap-x-2 gap-y-1 pt-2.5">
              <span
                className={cn(
                  'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold',
                  rama.abierta
                    ? 'border-amber-500 bg-amber-500 text-white dark:text-amber-950'
                    : 'border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300',
                )}
              >
                <ShieldAlert className="size-3.5" />
                Garantía #{rama.sequence}
                {rama.abierta && (
                  <span className="font-normal opacity-90">· en curso</span>
                )}
              </span>
              {rama.subtitulo && (
                <span className="text-xs text-muted-foreground">{rama.subtitulo}</span>
              )}
            </div>

            {/* Hitos de la rama */}
            <ol className="ml-9 pt-3">
              {rama.hitos.map((hito, indice) => {
                const ultimo = indice === rama.hitos.length - 1;
                const actual = ultimo && rama.abierta;

                return (
                  <li key={hito.key} className="relative flex gap-3 pb-5">
                    {/* Tramo que une la cabecera con el primer hito. */}
                    {indice === 0 && (
                      <span
                        className={cn(
                          'absolute -top-3 left-[11px] h-4 w-0.5 -translate-x-1/2',
                          rama.abierta ? 'bg-amber-500/60' : 'bg-amber-500/30',
                        )}
                      />
                    )}
                    {!ultimo && (
                      <span
                        className={cn(
                          'absolute bottom-0 left-[11px] top-3 w-0.5 -translate-x-1/2',
                          rama.abierta ? 'bg-amber-500/60' : 'bg-amber-500/30',
                        )}
                      />
                    )}

                    <div className="relative z-10 flex w-[22px] shrink-0 justify-center">
                      <span
                        className={cn(
                          'mt-1 size-2.5 rounded-full',
                          actual
                            ? 'bg-amber-500 ring-4 ring-amber-500/25'
                            : 'bg-amber-500/50',
                        )}
                      />
                    </div>

                    <HitoCuerpo hito={hito} atenuado={!actual} />
                  </li>
                );
              })}
            </ol>
          </div>
        );
      })}
    </div>
  );
}

function HitoCuerpo({ hito, atenuado }: { hito: Hito; atenuado: boolean }) {
  return (
    <div className="min-w-0 flex-1">
      <div className={cn('text-sm', atenuado ? 'text-muted-foreground' : 'font-medium')}>
        {hito.titulo}
      </div>
      {hito.meta && <p className="mt-0.5 text-xs text-muted-foreground">{hito.meta}</p>}
      {hito.detalle}
    </div>
  );
}
