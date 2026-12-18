import * as React from 'react';
import { CalendarDays, X } from 'lucide-react';

import { cn, formatDate } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Calendar } from '@/components/ui/calendar';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';

export interface DatePickerProps {
  /** Fecha en formato `YYYY-MM-DD`, o cadena vacía si no hay ninguna. */
  value: string;
  onChange: (valor: string) => void;
  id?: string;
  /** Primer día que puede elegirse, también como `YYYY-MM-DD`. */
  min?: string;
  /** Último día que puede elegirse. */
  max?: string;
  placeholder?: string;
  /** Muestra una X para dejar la fecha vacía. */
  clearable?: boolean;
  disabled?: boolean;
  invalid?: boolean;
  className?: string;
}

/**
 * Selector de fecha.
 *
 * Trabaja con `YYYY-MM-DD` y nada más: ni `Date` ni ISO con hora. Esa
 * decisión es deliberada, porque el día civil que elige quien atiende y
 * el instante que acaba en la base de datos son cosas distintas, y
 * mezclarlas es justo lo que hacía que la fecha prometida apareciera un
 * día antes. Quien guarda decide a qué hora del día fijar ese día.
 *
 * Las conversiones se hacen con los componentes locales de la fecha
 * —nunca con `toISOString()`, que pasa por UTC y corre el día— y el
 * valor se parsea a mano por la misma razón: `new Date('2026-12-21')`
 * es medianoche UTC, no medianoche aquí.
 */
export function DatePicker({
  value,
  onChange,
  id,
  min,
  max,
  placeholder = 'Elegir fecha',
  clearable,
  disabled,
  invalid,
  className,
}: DatePickerProps) {
  const [abierto, setAbierto] = React.useState(false);

  const seleccionada = aFecha(value);
  const desde = aFecha(min);
  const hasta = aFecha(max);

  return (
    <div className={cn('relative', className)}>
      <Popover open={abierto} onOpenChange={setAbierto}>
        <PopoverTrigger asChild>
          <Button
            id={id}
            type="button"
            variant="outline"
            disabled={disabled}
            aria-invalid={invalid || undefined}
            className={cn(
              'h-9 w-full justify-start gap-2 px-3 font-normal',
              !seleccionada && 'text-muted-foreground',
              invalid && 'border-destructive',
              // Sitio para la X, que se dibuja por encima.
              clearable && seleccionada && 'pr-14',
            )}
          >
            <CalendarDays className="size-4 shrink-0 opacity-70" />
            <span className="truncate">
              {seleccionada ? formatDate(seleccionada) : placeholder}
            </span>
          </Button>
        </PopoverTrigger>

        <PopoverContent>
          <Calendar
            mode="single"
            autoFocus
            selected={seleccionada}
            defaultMonth={seleccionada ?? desde}
            startMonth={desde}
            endMonth={hasta}
            disabled={[
              ...(desde ? [{ before: desde }] : []),
              ...(hasta ? [{ after: hasta }] : []),
            ]}
            onSelect={(fecha) => {
              onChange(fecha ? aTexto(fecha) : '');
              setAbierto(false);
            }}
          />
        </PopoverContent>
      </Popover>

      {clearable && seleccionada && !disabled && (
        <button
          type="button"
          onClick={() => onChange('')}
          aria-label="Quitar la fecha"
          className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-muted-foreground transition-colors hover:text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
        >
          <X className="size-3.5" />
        </button>
      )}
    </div>
  );
}

/**
 * Hoy en `YYYY-MM-DD`, según el reloj de quien está delante.
 *
 * Existe porque `new Date().toISOString().slice(0, 10)` da el día en
 * UTC: en Colombia, a partir de las siete de la tarde ya devuelve
 * mañana, y usarlo como mínimo del calendario impedía prometer una
 * entrega para hoy mismo.
 */
export function fechaDeHoy(): string {
  return aTexto(new Date());
}

/** `YYYY-MM-DD` a `Date` local, sin pasar por UTC. */
function aFecha(valor: string | undefined): Date | undefined {
  if (!valor) return undefined;

  const partes = /^(\d{4})-(\d{2})-(\d{2})$/.exec(valor);
  if (!partes) return undefined;

  const fecha = new Date(Number(partes[1]), Number(partes[2]) - 1, Number(partes[3]));

  return Number.isNaN(fecha.getTime()) ? undefined : fecha;
}

/** `Date` local a `YYYY-MM-DD`, tomando el día tal como se ve aquí. */
function aTexto(fecha: Date): string {
  const mes = String(fecha.getMonth() + 1).padStart(2, '0');
  const dia = String(fecha.getDate()).padStart(2, '0');

  return `${fecha.getFullYear()}-${mes}-${dia}`;
}
