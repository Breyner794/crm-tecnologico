import * as React from 'react';
import { CalendarDays, X } from 'lucide-react';

import { cn } from '@/lib/utils';

export interface DateFieldProps
  extends Omit<React.InputHTMLAttributes<HTMLInputElement>, 'type'> {
  invalid?: boolean;
  /** Muestra una X para dejar la fecha vacía. */
  clearable?: boolean;
}

/**
 * Campo de fecha con un icono de calendario visible.
 *
 * El indicador nativo de `<input type="date">` se dibuja con el color del
 * sistema y en tema oscuro queda negro sobre negro: está ahí, pero no se
 * ve, y nadie adivina que el campo se puede abrir. Aquí se oculta ese
 * indicador y se pone uno propio que hereda los colores de la interfaz.
 *
 * El campo sigue siendo un `input type="date"` nativo, así que conserva
 * el teclado numérico en el móvil, el formato local y la validación del
 * navegador; lo único que cambia es qué se ve.
 */
const DateField = React.forwardRef<HTMLInputElement, DateFieldProps>(
  ({ className, invalid, clearable, value, onChange, disabled, ...props }, ref) => {
    const interno = React.useRef<HTMLInputElement>(null);

    // Se expone la referencia hacia fuera sin perder la interna, que es
    // la que necesita `showPicker`.
    React.useImperativeHandle(ref, () => interno.current as HTMLInputElement);

    const abrirCalendario = () => {
      const campo = interno.current;
      if (!campo || disabled) return;

      campo.focus();

      // `showPicker` abre el calendario del navegador. No está en todos
      // (Safari, sobre todo), y ahí el foco ya deja el campo editable.
      try {
        campo.showPicker?.();
      } catch {
        // Algunos navegadores lo rechazan si no viene de un gesto
        // directo del usuario. El campo queda igualmente enfocado.
      }
    };

    const limpiar = () => {
      const campo = interno.current;
      if (!campo) return;

      // Se dispara un evento real para que React y react-hook-form se
      // enteren del cambio: asignar `.value` a secas no notifica a nadie.
      const setter = Object.getOwnPropertyDescriptor(
        window.HTMLInputElement.prototype,
        'value',
      )?.set;

      setter?.call(campo, '');
      campo.dispatchEvent(new Event('input', { bubbles: true }));
    };

    const tieneValor = Boolean(value ?? interno.current?.value);
    const mostrarLimpiar = clearable && tieneValor && !disabled;

    return (
      <div className="relative">
        <input
          ref={interno}
          type="date"
          value={value}
          onChange={onChange}
          disabled={disabled}
          aria-invalid={invalid || undefined}
          className={cn(
            'flex h-9 w-full rounded-md border border-input bg-transparent py-1 pl-3 text-sm shadow-sm transition-colors',
            mostrarLimpiar ? 'pr-16' : 'pr-9',
            'placeholder:text-muted-foreground',
            'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:ring-offset-background',
            'disabled:cursor-not-allowed disabled:opacity-50',
            // Se oculta el indicador nativo: lo sustituye el icono de
            // abajo, que sí se adapta al tema.
            '[&::-webkit-calendar-picker-indicator]:hidden',
            '[&::-webkit-inner-spin-button]:hidden',
            // Sin valor, Firefox y Chrome muestran "dd/mm/aaaa" con el
            // color del texto normal, como si ya hubiera un dato.
            !tieneValor && 'text-muted-foreground',
            invalid && 'border-destructive focus-visible:ring-destructive',
            className,
          )}
          {...props}
        />

        <div className="absolute right-1 top-0 flex h-9 items-center gap-0.5">
          {mostrarLimpiar && (
            <button
              type="button"
              onClick={limpiar}
              className="flex size-7 items-center justify-center rounded-sm text-muted-foreground transition-colors hover:text-foreground"
              aria-label="Quitar la fecha"
              tabIndex={-1}
            >
              <X className="size-3.5" />
            </button>
          )}

          <button
            type="button"
            onClick={abrirCalendario}
            disabled={disabled}
            className="flex size-7 items-center justify-center rounded-sm text-muted-foreground transition-colors hover:text-foreground disabled:cursor-not-allowed disabled:opacity-50"
            aria-label="Abrir el calendario"
            // Fuera del recorrido con tabulador: el campo ya es
            // accesible desde el teclado por sí mismo.
            tabIndex={-1}
          >
            <CalendarDays className="size-4" />
          </button>
        </div>
      </div>
    );
  },
);
DateField.displayName = 'DateField';

export { DateField };
