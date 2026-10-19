import type { LucideIcon } from 'lucide-react';
import { TrendingDown, TrendingUp } from 'lucide-react';

import { Card, CardContent } from '@/components/ui/card';
import { cn } from '@/lib/utils';

interface StatCardProps {
  label: string;
  value: string | number;
  /** Dato secundario: comparativa, desglose o unidad. */
  hint?: string;
  icon?: LucideIcon;
  /** Variación porcentual respecto al período anterior. */
  trend?: number;
  /** Resalta la tarjeta cuando el dato requiere atención. */
  highlight?: 'none' | 'warning' | 'danger' | 'success';
  onClick?: () => void;
}

const RESALTADOS = {
  none: '',
  warning: 'border-amber-500/40 bg-amber-500/[0.04]',
  danger: 'border-destructive/40 bg-destructive/[0.04]',
  success: 'border-emerald-500/40 bg-emerald-500/[0.04]',
} as const;

const ICONOS = {
  none: 'bg-muted text-muted-foreground',
  warning: 'bg-amber-500/10 text-amber-600 dark:text-amber-400',
  danger: 'bg-destructive/10 text-destructive',
  success: 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400',
} as const;

export function StatCard({
  label,
  value,
  hint,
  icon: Icon,
  trend,
  highlight = 'none',
  onClick,
}: StatCardProps) {
  const interactiva = Boolean(onClick);

  return (
    <Card
      className={cn(
        RESALTADOS[highlight],
        interactiva && 'cursor-pointer transition-colors hover:border-primary/40',
      )}
      onClick={onClick}
      role={interactiva ? 'button' : undefined}
      tabIndex={interactiva ? 0 : undefined}
      onKeyDown={
        interactiva
          ? (evento) => {
              if (evento.key === 'Enter' || evento.key === ' ') {
                evento.preventDefault();
                onClick?.();
              }
            }
          : undefined
      }
    >
      <CardContent className="flex items-start justify-between gap-3 p-4">
        <div className="min-w-0 space-y-1">
          <p className="truncate text-xs font-medium uppercase tracking-wide text-muted-foreground">
            {label}
          </p>

          <p className="text-2xl font-semibold tabular-nums tracking-tight">{value}</p>

          <div className="flex items-center gap-2">
            {hint && <p className="truncate text-xs text-muted-foreground">{hint}</p>}

            {trend !== undefined && Number.isFinite(trend) && (
              <span
                className={cn(
                  'inline-flex items-center gap-0.5 text-xs font-medium',
                  trend >= 0
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-destructive',
                )}
              >
                {trend >= 0 ? (
                  <TrendingUp className="size-3" />
                ) : (
                  <TrendingDown className="size-3" />
                )}
                {Math.abs(trend).toFixed(1)} %
              </span>
            )}
          </div>
        </div>

        {Icon && (
          <div
            className={cn(
              'flex size-9 shrink-0 items-center justify-center rounded-lg',
              ICONOS[highlight],
            )}
          >
            <Icon className="size-[18px]" />
          </div>
        )}
      </CardContent>
    </Card>
  );
}
