import { Suspense, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  ChevronDown,
  LogOut,
  Menu,
  Moon,
  Search,
  Sun,
  User as UserIcon,
  Wrench,
  X,
} from 'lucide-react';

import { useAuthStore } from '@/stores/auth-store';
import { navigationFor, type NavItem } from '@/routes/navigation';
import { useTheme } from '@/hooks/use-theme';
import { useBranding } from '@/hooks/use-branding';
import { cn, initials } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import {
  Avatar,
  AvatarFallback,
  Separator,
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/primitives';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { GlobalSearch } from '@/components/shared/global-search';
import { SectionLoader } from '@/components/shared/full-page-loader';

const NOMBRE_APP = import.meta.env.VITE_APP_NAME ?? '4Tech';

export function AppLayout() {
  const user = useAuthStore((estado) => estado.user);
  const logout = useAuthStore((estado) => estado.logout);
  const navigate = useNavigate();
  const location = useLocation();
  const { resolvedTheme, toggle } = useTheme();
  const { logoSidebar } = useBranding();

  const [menuAbierto, setMenuAbierto] = useState(false);
  const [buscadorAbierto, setBuscadorAbierto] = useState(false);

  if (!user) return null;

  const secciones = navigationFor(user.role);
  const esAdmin = user.role === 'ADMIN';

  const cerrarSesion = async () => {
    await logout();
    navigate('/entrar', { replace: true });
  };

  return (
    <div className="flex min-h-screen bg-muted/30">
      {/* ================= Menú lateral ================= */}

      <aside
        className={cn(
          'fixed inset-y-0 left-0 z-40 flex w-60 flex-col border-r bg-background transition-transform lg:static lg:translate-x-0',
          // Cerrado en teléfono queda invisible, no solo fuera de la
          // pantalla: si no, sus enlaces siguen recibiendo el foco con el
          // tabulador y el lector de pantalla los anuncia.
          menuAbierto ? 'translate-x-0' : '-translate-x-full invisible lg:visible',
        )}
      >
        <div className="flex h-14 items-center justify-between gap-2 border-b px-4">
          <Link to="/" className="flex min-w-0 items-center gap-2.5">
            {logoSidebar ? (
              <img
                src={logoSidebar}
                alt={NOMBRE_APP}
                className="h-8 max-w-[10rem] shrink-0 object-contain"
              />
            ) : (
              <>
                <div className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary">
                  <Wrench className="size-4 text-primary-foreground" />
                </div>
                <span className="truncate text-sm font-semibold">{NOMBRE_APP}</span>
              </>
            )}
          </Link>

          <Button
            variant="ghost"
            size="icon-sm"
            className="lg:hidden"
            onClick={() => setMenuAbierto(false)}
            aria-label="Cerrar menú"
          >
            <X />
          </Button>
        </div>

        <nav className="flex-1 space-y-5 overflow-y-auto px-3 py-4">
          {secciones.map((seccion) => (
            <div key={seccion.label} className="space-y-1">
              <p className="px-2 text-2xs font-semibold uppercase tracking-wider text-muted-foreground">
                {seccion.label}
              </p>

              {seccion.items.map((item) => (
                <EntradaMenu
                  key={item.to}
                  item={item}
                  rutaActual={location.pathname}
                  onNavegar={() => setMenuAbierto(false)}
                />
              ))}
            </div>
          ))}
        </nav>

        {/*
          Nota para el técnico: deja claro por qué ve un menú corto, en
          lugar de dar la impresión de que la aplicación está incompleta.
        */}
        {!esAdmin && (
          <div className="border-t p-3">
            <p className="rounded-md bg-muted/60 p-2.5 text-2xs leading-relaxed text-muted-foreground">
              Tu rol de técnico da acceso a las órdenes y a la documentación. El resto de
              secciones las administra el encargado.
            </p>
          </div>
        )}
      </aside>

      {/* Fondo oscuro del menú en pantallas pequeñas */}
      {menuAbierto && (
        <div
          className="fixed inset-0 z-30 bg-black/50 lg:hidden"
          onClick={() => setMenuAbierto(false)}
          aria-hidden="true"
        />
      )}

      {/* ================= Contenido ================= */}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 flex h-14 items-center gap-2 border-b bg-background/95 px-4 backdrop-blur">
          <Button
            variant="ghost"
            size="icon-sm"
            className="lg:hidden"
            onClick={() => setMenuAbierto(true)}
            aria-label="Abrir menú"
          >
            <Menu />
          </Button>

          {/* La búsqueda global es del administrador: recorre clientes,
              órdenes e inventario, y el técnico no entra a esas secciones. */}
          {esAdmin && (
            <Button
              variant="outline"
              size="sm"
              onClick={() => setBuscadorAbierto(true)}
              className="h-8 gap-2 text-muted-foreground sm:w-64 sm:justify-start"
            >
              <Search className="size-3.5" />
              <span className="hidden sm:inline">Buscar…</span>
              <kbd className="ml-auto hidden rounded border bg-muted px-1.5 text-2xs font-medium sm:inline">
                Ctrl K
              </kbd>
            </Button>
          )}

          <div className="ml-auto flex items-center gap-1">
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  onClick={toggle}
                  aria-label="Cambiar tema"
                >
                  {resolvedTheme === 'dark' ? <Sun /> : <Moon />}
                </Button>
              </TooltipTrigger>
              <TooltipContent>
                Cambiar a tema {resolvedTheme === 'dark' ? 'claro' : 'oscuro'}
              </TooltipContent>
            </Tooltip>

            <Separator orientation="vertical" className="mx-1 h-6" />

            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" size="sm" className="gap-2 px-2">
                  <Avatar className="size-7">
                    <AvatarFallback className="bg-primary/10 text-primary">
                      {initials(user.fullName)}
                    </AvatarFallback>
                  </Avatar>

                  <div className="hidden text-left sm:block">
                    <p className="max-w-[150px] truncate text-xs font-medium leading-tight">
                      {user.fullName}
                    </p>
                    <p className="text-2xs text-muted-foreground">
                      {esAdmin ? 'Administrador' : 'Técnico'}
                    </p>
                  </div>

                  <ChevronDown className="hidden size-3.5 text-muted-foreground sm:block" />
                </Button>
              </DropdownMenuTrigger>

              <DropdownMenuContent align="end" className="w-56">
                <DropdownMenuLabel className="font-normal">
                  <p className="truncate text-sm font-medium text-foreground">
                    {user.fullName}
                  </p>
                  <p className="truncate text-xs text-muted-foreground">{user.email}</p>
                </DropdownMenuLabel>

                <DropdownMenuSeparator />

                <DropdownMenuItem onSelect={() => navigate('/perfil')}>
                  <UserIcon />
                  Mi perfil y seguridad
                </DropdownMenuItem>

                <DropdownMenuSeparator />

                <DropdownMenuItem destructive onSelect={cerrarSesion}>
                  <LogOut />
                  Cerrar sesión
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </header>

        <main className="flex-1 px-4 py-6 sm:px-6" key={location.pathname}>
          <div className="mx-auto w-full max-w-[1400px] animate-fade-in">
            {/*
              El límite de suspensión va aquí y no en las rutas: mientras
              llega el archivo de la pantalla, el menú y la cabecera siguen
              en pie en vez de parpadear toda la página.
            */}
            <Suspense fallback={<SectionLoader message="Cargando la pantalla…" />}>
              <Outlet />
            </Suspense>
          </div>
        </main>
      </div>

      {esAdmin && (
        <GlobalSearch open={buscadorAbierto} onOpenChange={setBuscadorAbierto} />
      )}
    </div>
  );
}

// =====================================================================

/**
 * Entrada del menú lateral.
 *
 * Las que tienen subentradas —hoy solo Configuración— se despliegan al
 * estar dentro de su sección. Mantenerlas cerradas el resto del tiempo
 * deja el menú legible: la configuración son cuatro pantallas y no
 * compiten con el trabajo diario.
 */
function EntradaMenu({
  item,
  rutaActual,
  onNavegar,
}: {
  item: NavItem;
  rutaActual: string;
  onNavegar: () => void;
}) {
  const hijos = item.children ?? [];
  const dentro = rutaActual === item.to || rutaActual.startsWith(`${item.to}/`);

  if (hijos.length === 0) {
    return (
      <NavLink
        to={item.to}
        onClick={onNavegar}
        className={({ isActive }) =>
          cn(
            'flex items-center gap-2.5 rounded-md px-2 py-2 text-sm font-medium transition-colors',
            isActive
              ? 'bg-primary/10 text-primary'
              : 'text-muted-foreground hover:bg-accent hover:text-foreground',
          )
        }
      >
        <item.icon className="size-4 shrink-0" />
        <span className="truncate">{item.label}</span>
      </NavLink>
    );
  }

  return (
    <div>
      <Link
        to={item.to}
        onClick={onNavegar}
        className={cn(
          'flex items-center gap-2.5 rounded-md px-2 py-2 text-sm font-medium transition-colors',
          dentro
            ? 'text-foreground'
            : 'text-muted-foreground hover:bg-accent hover:text-foreground',
        )}
      >
        <item.icon className="size-4 shrink-0" />
        <span className="flex-1 truncate">{item.label}</span>
        <ChevronDown
          className={cn(
            'size-3.5 shrink-0 transition-transform',
            dentro ? 'rotate-0' : '-rotate-90',
          )}
        />
      </Link>

      {dentro && (
        <div className="ml-4 mt-1 space-y-0.5 border-l pl-3">
          {hijos.map((hijo) => (
            <NavLink
              key={hijo.to}
              to={hijo.to}
              end={hijo.to === item.to}
              onClick={onNavegar}
              className={({ isActive }) =>
                cn(
                  'block truncate rounded-md px-2 py-1.5 text-sm transition-colors',
                  isActive
                    ? 'bg-primary/10 font-medium text-primary'
                    : 'text-muted-foreground hover:bg-accent hover:text-foreground',
                )
              }
            >
              {hijo.label}
            </NavLink>
          ))}
        </div>
      )}
    </div>
  );
}
