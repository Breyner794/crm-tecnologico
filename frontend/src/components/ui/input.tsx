import * as React from 'react';

import { cn, simboloMoneda } from '@/lib/utils';

export interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  /** Marca visualmente el campo cuando la validación falla. */
  invalid?: boolean;
}

const Input = React.forwardRef<HTMLInputElement, InputProps>(
  ({ className, type, invalid, ...props }, ref) => (
    <input
      type={type}
      ref={ref}
      aria-invalid={invalid || undefined}
      className={cn(
        'flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-sm transition-colors',
        'placeholder:text-muted-foreground',
        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:ring-offset-background',
        'disabled:cursor-not-allowed disabled:opacity-50',
        'file:border-0 file:bg-transparent file:text-sm file:font-medium',
        invalid && 'border-destructive focus-visible:ring-destructive',
        className,
      )}
      {...props}
    />
  ),
);
Input.displayName = 'Input';

const Textarea = React.forwardRef<
  HTMLTextAreaElement,
  React.TextareaHTMLAttributes<HTMLTextAreaElement> & { invalid?: boolean }
>(({ className, invalid, ...props }, ref) => (
  <textarea
    ref={ref}
    aria-invalid={invalid || undefined}
    className={cn(
      'flex min-h-[80px] w-full rounded-md border border-input bg-transparent px-3 py-2 text-sm shadow-sm transition-colors',
      'placeholder:text-muted-foreground',
      'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:ring-offset-background',
      'disabled:cursor-not-allowed disabled:opacity-50',
      invalid && 'border-destructive focus-visible:ring-destructive',
      className,
    )}
    {...props}
  />
));
Textarea.displayName = 'Textarea';

/**
 * Campo numérico con una pista fija a un lado: «$» antes del importe,
 * «%» o «meses» después de la cifra.
 *
 * El adorno va dentro del borde, no en el texto de ayuda de abajo, para
 * que se lea al mismo tiempo que lo que se está escribiendo: quien
 * rellena un precio no mira la línea gris de debajo.
 *
 * Las flechas de incrementar están quitadas en toda la aplicación desde
 * los estilos globales; aquí no hace falta nada para eso.
 */
export interface NumberInputProps extends Omit<InputProps, 'type' | 'prefix'> {
  /** Se dibuja antes de la cifra. */
  prefix?: React.ReactNode;
  /** Se dibuja después de la cifra. */
  suffix?: React.ReactNode;
  /** Clases del recuadro, cuando hay que ajustar el ancho. */
  containerClassName?: string;
}

const NumberInput = React.forwardRef<HTMLInputElement, NumberInputProps>(
  (
    { className, containerClassName, prefix, suffix, invalid, disabled, ...props },
    ref,
  ) => {
    const interno = React.useRef<HTMLInputElement>(null);
    React.useImperativeHandle(ref, () => interno.current as HTMLInputElement);

    return (
      <div
        // Al pulsar el adorno se escribe en el campo, que es lo que
        // espera quien apunta al «$» creyendo que es parte de la caja.
        onMouseDown={(evento) => {
          if (evento.target === interno.current || disabled) return;
          evento.preventDefault();
          interno.current?.focus();
        }}
        className={cn(
          'flex h-9 w-full items-center rounded-md border border-input bg-transparent shadow-sm transition-colors',
          'focus-within:outline-none focus-within:ring-2 focus-within:ring-ring focus-within:ring-offset-1 focus-within:ring-offset-background',
          invalid && 'border-destructive focus-within:ring-destructive',
          disabled && 'cursor-not-allowed opacity-50',
          containerClassName,
        )}
      >
        {prefix !== undefined && (
          <span className="shrink-0 select-none pl-3 text-sm text-muted-foreground">
            {prefix}
          </span>
        )}

        <input
          type="number"
          ref={interno}
          disabled={disabled}
          aria-invalid={invalid || undefined}
          className={cn(
            'h-full w-full min-w-0 flex-1 bg-transparent py-1 text-sm tabular-nums outline-none',
            'placeholder:text-muted-foreground disabled:cursor-not-allowed',
            // El anillo de foco lo dibuja el recuadro de fuera. Sin
            // esto, la regla global de `:focus-visible` le pone otro al
            // input, que empieza después del «$» y lo tapa.
            'focus-visible:ring-0 focus-visible:ring-offset-0',
            prefix !== undefined ? 'pl-2' : 'pl-3',
            suffix !== undefined ? 'pr-2' : 'pr-3',
            className,
          )}
          {...props}
        />

        {suffix !== undefined && (
          <span className="shrink-0 select-none pr-3 text-sm text-muted-foreground">
            {suffix}
          </span>
        )}
      </div>
    );
  },
);
NumberInput.displayName = 'NumberInput';

/**
 * Campo de importe. Es el `NumberInput` con el símbolo de la moneda ya
 * puesto, que es el caso más repetido del sistema.
 */
const MoneyInput = React.forwardRef<
  HTMLInputElement,
  Omit<NumberInputProps, 'prefix'> & { currency?: string }
>(({ currency, ...props }, ref) => (
  <NumberInput ref={ref} prefix={simboloMoneda(currency)} {...props} />
));
MoneyInput.displayName = 'MoneyInput';

export { Input, Textarea, NumberInput, MoneyInput };
