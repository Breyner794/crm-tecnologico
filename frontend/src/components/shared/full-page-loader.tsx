import { Loader2, Wrench } from 'lucide-react';

/** Pantalla de carga inicial, mientras se comprueba la sesión. */
export function FullPageLoader({ message = 'Cargando…' }: { message?: string }) {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-5 bg-background">
      <div className="flex size-14 items-center justify-center rounded-xl bg-primary/10">
        <Wrench className="size-7 text-primary" />
      </div>

      <div className="flex items-center gap-2.5 text-sm text-muted-foreground">
        <Loader2 className="size-4 animate-spin" />
        <span>{message}</span>
      </div>
    </div>
  );
}

/** Carga dentro de una sección ya renderizada. */
export function SectionLoader({ message }: { message?: string }) {
  return (
    <div className="flex items-center justify-center gap-2.5 py-16 text-sm text-muted-foreground">
      <Loader2 className="size-4 animate-spin" />
      <span>{message ?? 'Cargando…'}</span>
    </div>
  );
}
