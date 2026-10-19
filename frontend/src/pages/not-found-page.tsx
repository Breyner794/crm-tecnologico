import { Link } from 'react-router-dom';
import { FileQuestion } from 'lucide-react';

import { useAuthStore } from '@/stores/auth-store';
import { Button } from '@/components/ui/button';

export function NotFoundPage() {
  const usuario = useAuthStore((estado) => estado.user);

  const destino = !usuario ? '/entrar' : usuario.role === 'ADMIN' ? '/panel' : '/ordenes';

  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-5 px-6 text-center">
      <div className="flex size-14 items-center justify-center rounded-full bg-muted">
        <FileQuestion className="size-7 text-muted-foreground" />
      </div>

      <div className="space-y-1.5">
        <h1 className="text-lg font-semibold">Esta página no existe</h1>
        <p className="max-w-md text-sm leading-relaxed text-muted-foreground">
          El enlace puede estar mal escrito o apuntar a algo que se movió. Si llegaste
          aquí desde el sistema, avísale al administrador.
        </p>
      </div>

      <div className="flex flex-wrap items-center justify-center gap-2">
        <Button asChild size="sm">
          <Link to={destino}>{usuario ? 'Volver a mi trabajo' : 'Ir al acceso'}</Link>
        </Button>

        {/* Atajo útil: quien busca su orden suele caer en una URL mal copiada. */}
        <Button asChild variant="outline" size="sm">
          <Link to="/seguimiento">Consultar una orden como cliente</Link>
        </Button>
      </div>
    </div>
  );
}
