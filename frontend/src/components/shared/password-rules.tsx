import { Check, Circle } from 'lucide-react';

import { cn } from '@/lib/utils';

/** Misma regla que valida el backend, para no dar falsas esperanzas. */
export const REGLA_PASSWORD = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9]).{10,}$/;

const REGLAS: Array<{ label: string; test: (valor: string) => boolean }> = [
  { label: 'Al menos 10 caracteres', test: (v) => v.length >= 10 },
  { label: 'Una letra mayúscula', test: (v) => /[A-Z]/.test(v) },
  { label: 'Una letra minúscula', test: (v) => /[a-z]/.test(v) },
  { label: 'Un número', test: (v) => /\d/.test(v) },
  { label: 'Un símbolo (!, @, #, …)', test: (v) => /[^A-Za-z0-9]/.test(v) },
];

/**
 * Lista de requisitos que se marcan a medida que se escriben.
 *
 * Mostrarlos en vivo evita el ciclo de enviar, recibir el error y
 * adivinar qué faltaba.
 */
export function PasswordRules({ value = '' }: { value?: string }) {
  if (!value) {
    return (
      <p className="text-xs leading-relaxed text-muted-foreground">
        Mínimo 10 caracteres, con mayúscula, minúscula, número y un símbolo.
      </p>
    );
  }

  return (
    <ul className="grid gap-1 pt-0.5 sm:grid-cols-2">
      {REGLAS.map((regla) => {
        const cumple = regla.test(value);

        return (
          <li
            key={regla.label}
            className={cn(
              'flex items-center gap-1.5 text-2xs transition-colors',
              cumple ? 'text-emerald-600 dark:text-emerald-400' : 'text-muted-foreground',
            )}
          >
            {cumple ? (
              <Check className="size-3 shrink-0" strokeWidth={3} />
            ) : (
              <Circle className="size-3 shrink-0" />
            )}
            {regla.label}
          </li>
        );
      })}
    </ul>
  );
}
