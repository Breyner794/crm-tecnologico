import { useEffect } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';

import { useAuthStore } from '@/stores/auth-store';
import { RequireAuth, RequireRole } from '@/routes/guards';
import { AppLayout } from '@/layouts/app-layout';
import { AuthLayout } from '@/layouts/auth-layout';
import { FullPageLoader } from '@/components/shared/full-page-loader';

// --- Acceso ---
import { LoginPage } from '@/pages/auth/login-page';
import { VerifyEmailPage } from '@/pages/auth/verify-email-page';
import { ForgotPasswordPage } from '@/pages/auth/forgot-password-page';
import { ResetPasswordPage } from '@/pages/auth/reset-password-page';

// --- Aplicación ---
import { DashboardPage } from '@/pages/dashboard-page';
import { OrdersPage } from '@/pages/orders/orders-page';
import { OrderDetailPage } from '@/pages/orders/order-detail-page';
import { NewOrderPage } from '@/pages/orders/new-order-page';
import { CustomersPage } from '@/pages/customers/customers-page';
import { CustomerDetailPage } from '@/pages/customers/customer-detail-page';
import { InventoryPage } from '@/pages/inventory/inventory-page';
import { SalesPage } from '@/pages/sales/sales-page';
import { NewSalePage } from '@/pages/sales/new-sale-page';
import { WarrantiesPage } from '@/pages/warranties/warranties-page';
import { ReportsPage } from '@/pages/reports/reports-page';
import { UsersPage } from '@/pages/users/users-page';
import { AuditPage } from '@/pages/audit/audit-page';
import { ErrorLogsPage } from '@/pages/errors/error-logs-page';
import { HelpPage } from '@/pages/help/help-page';
import { SettingsPage } from '@/pages/settings/settings-page';
import { ProfilePage } from '@/pages/profile-page';

// --- Público ---
import { BoardScreenPage } from '@/pages/public/board-screen-page';
import { TrackingPage } from '@/pages/public/tracking-page';
import { NotFoundPage } from '@/pages/not-found-page';

export function App() {
  const initializing = useAuthStore((estado) => estado.initializing);
  const restore = useAuthStore((estado) => estado.restore);

  // Al cargar la app se intenta canjear la cookie de refresco por un
  // token nuevo, para que recargar la página no obligue a entrar otra vez.
  useEffect(() => {
    void restore();
  }, [restore]);

  if (initializing) {
    return <FullPageLoader message="Comprobando tu sesión…" />;
  }

  return (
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
          <Route path="/tablero" element={<BoardScreenPage embedded />} />
        </Route>
      </Route>

      <Route path="*" element={<NotFoundPage />} />
    </Routes>
  );
}

/** Lleva a cada rol a la pantalla que de verdad usa. */
function HomeRedirect() {
  const user = useAuthStore((estado) => estado.user);

  return <Navigate to={user?.role === 'ADMIN' ? '/panel' : '/ordenes'} replace />;
}
