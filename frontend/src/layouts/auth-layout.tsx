import { Navigate, Outlet } from 'react-router-dom';
import { Wrench } from 'lucide-react';

import { useAuthStore } from '@/stores/auth-store';
import { useBranding } from '@/hooks/use-branding';

const NOMBRE_APP = import.meta.env.VITE_APP_NAME ?? 'CRM Tecnológico';

/**
 * Marco de las pantallas de acceso.
 *
 * La columna de la izquierda explica para qué sirve el sistema: la
 * mayoría de quienes entran por primera vez son técnicos a los que el
 * administrador acaba de crear la cuenta.
 */
export function AuthLayout() {
  const user = useAuthStore((estado) => estado.user);
  const { logoSidebar } = useBranding();

  // Con sesión abierta no tiene sentido volver a la pantalla de acceso.
  if (user) {
    return <Navigate to={user.role === 'ADMIN' ? '/panel' : '/ordenes'} replace />;
  }

  return (
    <div className="grid min-h-screen lg:grid-cols-2">
      {/* --- Panel informativo --- */}
      <div className="relative hidden flex-col justify-between bg-slate-950 p-10 text-slate-100 lg:flex">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top_left,theme(colors.blue.600/0.25),transparent_55%)]"
        />

        <div className="relative flex items-center gap-2.5">
          {logoSidebar ? (
            <img
              src={logoSidebar}
              alt={NOMBRE_APP}
              className="h-9 max-w-[12rem] object-contain"
            />
          ) : (
            <>
              <div className="flex size-9 items-center justify-center rounded-lg bg-blue-600">
                <Wrench className="size-5" />
              </div>
              <span className="text-sm font-semibold">{NOMBRE_APP}</span>
            </>
          )}
        </div>

        <div className="relative max-w-md space-y-5">
          <h2 className="text-2xl font-semibold leading-snug tracking-tight">
            Todo lo que pasa con cada equipo, registrado.
          </h2>

          <ul className="space-y-3 text-sm leading-relaxed text-slate-300">
            <li className="flex gap-3">
              <span aria-hidden="true" className="mt-2 size-1 shrink-0 rounded-full bg-blue-400" />
              Qué problema tenía, cómo se resolvió y qué componentes se instalaron.
            </li>
            <li className="flex gap-3">
              <span aria-hidden="true" className="mt-2 size-1 shrink-0 rounded-full bg-blue-400" />
              Inventario nuevo y de segunda mano con cuatro niveles de precio.
            </li>
            <li className="flex gap-3">
              <span aria-hidden="true" className="mt-2 size-1 shrink-0 rounded-full bg-blue-400" />
              Garantías por componente, y el cliente consultando su orden por enlace.
            </li>
          </ul>
        </div>

        <p className="relative text-xs text-slate-400">
          Acceso restringido al personal del taller.
        </p>
      </div>

      {/* --- Formulario --- */}
      <div className="flex items-center justify-center px-6 py-12">
        <div className="w-full max-w-sm">
          <div className="mb-8 flex items-center gap-2.5 lg:hidden">
            {logoSidebar ? (
              <img
                src={logoSidebar}
                alt={NOMBRE_APP}
                className="h-9 max-w-[12rem] object-contain"
              />
            ) : (
              <>
                <div className="flex size-9 items-center justify-center rounded-lg bg-primary">
                  <Wrench className="size-5 text-primary-foreground" />
                </div>
                <span className="text-sm font-semibold">{NOMBRE_APP}</span>
              </>
            )}
          </div>

          <Outlet />
        </div>
      </div>
    </div>
  );
}
