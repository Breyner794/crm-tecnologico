import type { ReactNode } from 'react';
import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { ShieldAlert } from 'lucide-react';

import { useAuthStore } from '@/stores/auth-store';
import { Button } from '@/components/ui/button';
import type { UserRole } from '@/types';

/**
 * Exige sesión activa. Guarda la ruta a la que se intentaba entrar para
 * volver ahí después de iniciar sesión, en lugar de aterrizar siempre en
 * el inicio.
 */
export function RequireAuth({ children }: { children?: ReactNode }) {
  const user = useAuthStore((estado) => estado.user);
  const location = useLocation();

  if (!user) {
    return <Navigate to="/entrar" state={{ from: location.pathname }} replace />;
  }

  return <>{children ?? <Outlet />}</>;
}

/**
 * Exige un rol concreto.
 *
 * No redirige en silencio: si un técnico llega a una ruta de
 * administración —por un enlace copiado o un marcador guardado— se le
 * explica qué pasó, en lugar de dejarlo rebotando sin entender nada.
 */
export function RequireRole({
  role,
  children,
}: {
  role: UserRole;
  children?: ReactNode;
}) {
  const user = useAuthStore((estado) => estado.user);

  if (!user) return <Navigate to="/entrar" replace />;

  if (user.role !== role) {
    return <AccessDenied />;
  }

  return <>{children ?? <Outlet />}</>;
}

function AccessDenied() {
  const user = useAuthStore((estado) => estado.user);
  const destino = user?.role === 'ADMIN' ? '/panel' : '/ordenes';

  return (
    <div className="flex min-h-[60vh] flex-col items-center justify-center gap-4 px-6 text-center">
      <div className="flex size-14 items-center justify-center rounded-full bg-amber-500/10">
        <ShieldAlert className="size-7 text-amber-600 dark:text-amber-400" />
      </div>

      <div className="space-y-1.5">
        <h1 className="text-lg font-semibold">Esta sección no está en tus accesos</h1>
        <p className="max-w-md text-sm text-muted-foreground">
          Tu rol de técnico da acceso a las órdenes de servicio y a la documentación.
          Si necesitas entrar aquí, pídele a un administrador que revise tus permisos.
        </p>
      </div>

      <Button asChild variant="outline" size="sm">
        <a href={destino}>Volver a mi trabajo</a>
      </Button>
    </div>
  );
}
