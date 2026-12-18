import { Suspense, lazy, useEffect } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';

import { useAuthStore } from '@/stores/auth-store';
import { RequireAuth, RequireRole } from '@/routes/guards';
import { AppLayout } from '@/layouts/app-layout';
import { AuthLayout } from '@/layouts/auth-layout';
import { FullPageLoader } from '@/components/shared/full-page-loader';
import { useBranding, useFavicon } from '@/hooks/use-branding';

import { LoginPage } from '@/pages/auth/login-page';

/**
 * Cada pantalla viaja en su propio archivo.
 *
 * El paquete único pasaba de 700 kB y el personal entra desde
 * teléfonos con datos móviles: con esto, abrir la aplicación solo
 * descarga el acceso y la pantalla que se está pidiendo. Los informes,
 * que arrastran la librería de gráficas, ya no pesan para quien nunca
 * los abre. Las páginas se declaran con `then` porque el repositorio
 * exporta componentes con nombre, no por omisión.
 */
const VerifyEmailPage = lazy(() =>
  import('@/pages/auth/verify-email-page').then((m) => ({ default: m.VerifyEmailPage })),
);
const ForgotPasswordPage = lazy(() =>
  import('@/pages/auth/forgot-password-page').then((m) => ({
    default: m.ForgotPasswordPage,
  })),
);
const ResetPasswordPage = lazy(() =>
  import('@/pages/auth/reset-password-page').then((m) => ({
    default: m.ResetPasswordPage,
  })),
);
const DashboardPage = lazy(() =>
  import('@/pages/dashboard-page').then((m) => ({ default: m.DashboardPage })),
);
const OrdersPage = lazy(() =>
  import('@/pages/orders/orders-page').then((m) => ({ default: m.OrdersPage })),
);
const OrderDetailPage = lazy(() =>
  import('@/pages/orders/order-detail-page').then((m) => ({
    default: m.OrderDetailPage,
  })),
);
const NewOrderPage = lazy(() =>
  import('@/pages/orders/new-order-page').then((m) => ({ default: m.NewOrderPage })),
);
const CustomersPage = lazy(() =>
  import('@/pages/customers/customers-page').then((m) => ({ default: m.CustomersPage })),
);
const CustomerDetailPage = lazy(() =>
  import('@/pages/customers/customer-detail-page').then((m) => ({
    default: m.CustomerDetailPage,
  })),
);
const InventoryPage = lazy(() =>
  import('@/pages/inventory/inventory-page').then((m) => ({ default: m.InventoryPage })),
);
const SalesPage = lazy(() =>
  import('@/pages/sales/sales-page').then((m) => ({ default: m.SalesPage })),
);
const NewSalePage = lazy(() =>
  import('@/pages/sales/new-sale-page').then((m) => ({ default: m.NewSalePage })),
);
const WarrantiesPage = lazy(() =>
  import('@/pages/warranties/warranties-page').then((m) => ({
    default: m.WarrantiesPage,
  })),
);
const ReportsPage = lazy(() =>
  import('@/pages/reports/reports-page').then((m) => ({ default: m.ReportsPage })),
);
const UsersPage = lazy(() =>
  import('@/pages/users/users-page').then((m) => ({ default: m.UsersPage })),
);
const AuditPage = lazy(() =>
  import('@/pages/audit/audit-page').then((m) => ({ default: m.AuditPage })),
);
const ErrorLogsPage = lazy(() =>
  import('@/pages/errors/error-logs-page').then((m) => ({ default: m.ErrorLogsPage })),
);
const HelpPage = lazy(() =>
  import('@/pages/help/help-page').then((m) => ({ default: m.HelpPage })),
);
const SettingsPage = lazy(() =>
  import('@/pages/settings/settings-page').then((m) => ({ default: m.SettingsPage })),
);
const NumberingPage = lazy(() =>
  import('@/pages/settings/numbering-page').then((m) => ({ default: m.NumberingPage })),
);
const TemplatesPage = lazy(() =>
  import('@/pages/settings/templates-page').then((m) => ({ default: m.TemplatesPage })),
);
const BackupPage = lazy(() =>
  import('@/pages/settings/backup-page').then((m) => ({ default: m.BackupPage })),
);
const ProfilePage = lazy(() =>
  import('@/pages/profile-page').then((m) => ({ default: m.ProfilePage })),
);
const BoardScreenPage = lazy(() =>
  import('@/pages/public/board-screen-page').then((m) => ({
    default: m.BoardScreenPage,
  })),
);
const TrackingPage = lazy(() =>
  import('@/pages/public/tracking-page').then((m) => ({ default: m.TrackingPage })),
);
const NotFoundPage = lazy(() =>
  import('@/pages/not-found-page').then((m) => ({ default: m.NotFoundPage })),
);

export function App() {
  const initializing = useAuthStore((estado) => estado.initializing);
  const restore = useAuthStore((estado) => estado.restore);

  // El icono de la pestaña se aplica aquí, por encima de las rutas:
  // también tiene que valer en el tablero del local y en el
  // seguimiento del cliente, que no pasan por el menú.
  const { favicon } = useBranding();
  useFavicon(favicon);

  // Al cargar la app se intenta canjear la cookie de refresco por un
  // token nuevo, para que recargar la página no obligue a entrar otra vez.
  useEffect(() => {
    void restore();
  }, [restore]);

  if (initializing) {
    return <FullPageLoader message="Comprobando tu sesión…" />;
  }

  return (
    <Suspense fallback={<FullPageLoader message="Cargando la pantalla…" />}>
      <Routes>
        {/* ---------------- Rutas públicas ---------------- */}

        {/* Pantalla para proyectar en el local. Sin datos personales. */}
        <Route path="/tablero-publico" element={<BoardScreenPage />} />

        {/* Seguimiento del cliente: con enlace firmado o por consulta. */}
        <Route path="/seguimiento" element={<TrackingPage />} />
        <Route path="/seguimiento/:token" element={<TrackingPage />} />

        {/* ---------------- Acceso ---------------- */}

        <Route element={<AuthLayout />}>
          <Route path="/entrar" element={<LoginPage />} />
          <Route path="/verificar-correo" element={<VerifyEmailPage />} />
          <Route path="/recuperar" element={<ForgotPasswordPage />} />
          <Route path="/recuperar/nueva-clave" element={<ResetPasswordPage />} />
        </Route>

        {/* ---------------- Aplicación ---------------- */}

        <Route
          element={
            <RequireAuth>
              <AppLayout />
            </RequireAuth>
          }
        >
          {/*
          El punto de entrada depende del rol: el técnico va directo a
          las órdenes, que es su pantalla de trabajo.
        */}
          <Route index element={<HomeRedirect />} />

          {/* --- Órdenes: accesible a los dos roles --- */}
          <Route path="/ordenes" element={<OrdersPage />} />
          <Route path="/ordenes/:id" element={<OrderDetailPage />} />

          {/* --- Documentación: accesible a los dos roles --- */}
          <Route path="/documentacion" element={<HelpPage />} />

          <Route path="/perfil" element={<ProfilePage />} />

          {/* --- Secciones exclusivas del administrador --- */}
          <Route element={<RequireRole role="ADMIN" />}>
            <Route path="/panel" element={<DashboardPage />} />
            <Route path="/ordenes-nueva" element={<NewOrderPage />} />
            <Route path="/clientes" element={<CustomersPage />} />
            <Route path="/clientes/:id" element={<CustomerDetailPage />} />
            <Route path="/inventario" element={<InventoryPage />} />
            <Route path="/ventas" element={<SalesPage />} />
            <Route path="/ventas/nueva" element={<NewSalePage />} />
            <Route path="/garantias" element={<WarrantiesPage />} />
            <Route path="/reportes" element={<ReportsPage />} />
            <Route path="/usuarios" element={<UsersPage />} />
            <Route path="/auditoria" element={<AuditPage />} />
            <Route path="/errores" element={<ErrorLogsPage />} />
            <Route path="/configuracion" element={<SettingsPage />} />
            <Route path="/configuracion/numeracion" element={<NumberingPage />} />
            <Route path="/configuracion/plantillas" element={<TemplatesPage />} />
            <Route path="/configuracion/respaldo" element={<BackupPage />} />
            <Route path="/tablero" element={<BoardScreenPage embedded />} />
          </Route>
        </Route>

        <Route path="*" element={<NotFoundPage />} />
      </Routes>
    </Suspense>
  );
}

/** Lleva a cada rol a la pantalla que de verdad usa. */
function HomeRedirect() {
  const user = useAuthStore((estado) => estado.user);

  return <Navigate to={user?.role === 'ADMIN' ? '/panel' : '/ordenes'} replace />;
}
