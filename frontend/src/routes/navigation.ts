import {
  AlertTriangle,
  BarChart3,
  BookOpen,
  ClipboardList,
  DatabaseBackup,
  Hash,
  SlidersHorizontal,
  LayoutDashboard,
  Monitor,
  Package,
  ScrollText,
  Settings,
  FileText,
  ShieldCheck,
  ShoppingCart,
  Users,
  UserCog,
  type LucideIcon,
} from 'lucide-react';

import type { UserRole } from '@/types';

export interface NavItem {
  label: string;
  to: string;
  icon: LucideIcon;
  /** Roles que ven la entrada en el menú. */
  roles: UserRole[];
  /** Texto de ayuda para quien entra por primera vez. */
  hint?: string;
  /**
   * Subentradas. La configuración creció lo bastante como para que
   * meterlo todo en una sola pantalla estorbara: se despliega al entrar
   * en la sección, en lugar de ocupar sitio permanentemente.
   */
  children?: NavItem[];
}

export interface NavSection {
  label: string;
  items: NavItem[];
}

/**
 * Menú lateral.
 *
 * El técnico solo ve dos entradas —órdenes y documentación—, que es
 * exactamente su alcance en el sistema. Las demás secciones existen
 * únicamente para el administrador, y el guard de rol las protege
 * también del lado del servidor.
 */
export const NAVEGACION: NavSection[] = [
  {
    label: 'Trabajo',
    items: [
      {
        label: 'Panel',
        to: '/panel',
        icon: LayoutDashboard,
        roles: ['ADMIN'],
      },
      {
        label: 'Órdenes',
        to: '/ordenes',
        icon: ClipboardList,
        roles: ['ADMIN', 'TECHNICIAN'],
        hint: 'Todas las órdenes del taller; puedes asignártelas tú mismo',
      },
      {
        label: 'Documentación',
        to: '/documentacion',
        icon: BookOpen,
        roles: ['ADMIN', 'TECHNICIAN'],
        hint: 'Controladores, manuales y herramientas',
      },
    ],
  },
  {
    label: 'Operación',
    items: [
      { label: 'Clientes', to: '/clientes', icon: Users, roles: ['ADMIN'] },
      { label: 'Inventario', to: '/inventario', icon: Package, roles: ['ADMIN'] },
      { label: 'Ventas', to: '/ventas', icon: ShoppingCart, roles: ['ADMIN'] },
      { label: 'Garantías', to: '/garantias', icon: ShieldCheck, roles: ['ADMIN'] },
    ],
  },
  {
    label: 'Control',
    items: [
      { label: 'Reportes', to: '/reportes', icon: BarChart3, roles: ['ADMIN'] },
      {
        label: 'Tablero del local',
        to: '/tablero',
        icon: Monitor,
        roles: ['ADMIN'],
        hint: 'Vista para proyectar en pantalla, sin datos del cliente',
      },
      { label: 'Usuarios', to: '/usuarios', icon: UserCog, roles: ['ADMIN'] },
      { label: 'Auditoría', to: '/auditoria', icon: ScrollText, roles: ['ADMIN'] },
      { label: 'Errores', to: '/errores', icon: AlertTriangle, roles: ['ADMIN'] },
      {
        label: 'Configuración',
        to: '/configuracion',
        icon: Settings,
        roles: ['ADMIN'],
        children: [
          {
            label: 'General',
            to: '/configuracion',
            icon: SlidersHorizontal,
            roles: ['ADMIN'],
          },
          {
            label: 'Numeración',
            to: '/configuracion/numeracion',
            icon: Hash,
            roles: ['ADMIN'],
            hint: 'Cómo se nombran las órdenes, los clientes y las etiquetas',
          },
          {
            label: 'Plantillas',
            to: '/configuracion/plantillas',
            icon: FileText,
            roles: ['ADMIN'],
            hint: 'Textos de los correos al cliente y de los documentos',
          },
          {
            label: 'Respaldo',
            to: '/configuracion/respaldo',
            icon: DatabaseBackup,
            roles: ['ADMIN'],
          },
        ],
      },
    ],
  },
];

/** Secciones visibles para un rol, descartando las que queden vacías. */
export function navigationFor(role: UserRole): NavSection[] {
  const permitido = (item: NavItem): NavItem => ({
    ...item,
    children: item.children?.filter((hijo) => hijo.roles.includes(role)),
  });

  return NAVEGACION.map((seccion) => ({
    ...seccion,
    items: seccion.items.filter((item) => item.roles.includes(role)).map(permitido),
  })).filter((seccion) => seccion.items.length > 0);
}
