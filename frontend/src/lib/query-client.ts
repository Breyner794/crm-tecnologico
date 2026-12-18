import { QueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';

import { ApiError } from './api-client';

/**
 * Configuración de React Query pensada para datos de taller: se
 * consultan mucho y cambian a menudo, pero no cada segundo.
 */
export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      gcTime: 5 * 60_000,
      // Reconsultar al volver a la pestaña mantiene el tablero y los
      // listados al día sin tener que refrescar a mano.
      refetchOnWindowFocus: true,
      refetchOnReconnect: true,
      retry: (intentos, error) => {
        // Reintentar un 403 o un 404 no va a cambiar el resultado.
        if (error instanceof ApiError && !error.isServerError && error.statusCode !== 0) {
          return false;
        }
        return intentos < 2;
      },
      retryDelay: (intento) => Math.min(1000 * 2 ** intento, 8000),
    },
    mutations: {
      // Los errores de escritura siempre se muestran: el usuario tiene
      // que saber si su acción no se guardó.
      onError: (error) => {
        if (error instanceof ApiError) {
          toast.error(error.message, {
            description: error.fieldErrors.length
              ? error.fieldErrors.join(' · ')
              : error.incidentId
                ? `Referencia del incidente: ${error.incidentId}`
                : undefined,
          });
          return;
        }

        toast.error('No se pudo completar la operación', {
          description: error instanceof Error ? error.message : undefined,
        });
      },
    },
  },
});

/** Claves de consulta centralizadas, para invalidar sin adivinar. */
export const queryKeys = {
  auth: {
    profile: ['auth', 'profile'] as const,
    sessions: ['auth', 'sessions'] as const,
  },
  users: {
    all: ['users'] as const,
    list: (params?: unknown) => ['users', 'list', params] as const,
    byId: (id: string) => ['users', id] as const,
    assignable: ['users', 'assignable'] as const,
  },
  customers: {
    all: ['customers'] as const,
    list: (params?: unknown) => ['customers', 'list', params] as const,
    byId: (id: string) => ['customers', id] as const,
    history: (id: string) => ['customers', id, 'history'] as const,
  },
  equipment: {
    all: ['equipment'] as const,
    list: (params?: unknown) => ['equipment', 'list', params] as const,
    byId: (id: string) => ['equipment', id] as const,
    byCustomer: (customerId: string) => ['equipment', 'customer', customerId] as const,
  },
  orders: {
    all: ['orders'] as const,
    list: (params?: unknown) => ['orders', 'list', params] as const,
    byId: (id: string) => ['orders', id] as const,
    dashboard: ['orders', 'dashboard'] as const,
    catalogs: ['orders', 'catalogs'] as const,
  },
  inventory: {
    all: ['inventory'] as const,
    list: (params?: unknown) => ['inventory', 'list', params] as const,
    byId: (id: string) => ['inventory', id] as const,
    summary: ['inventory', 'summary'] as const,
    categories: ['inventory', 'categories'] as const,
    movements: (params?: unknown) => ['inventory', 'movements', params] as const,
  },
  sales: {
    all: ['sales'] as const,
    list: (params?: unknown) => ['sales', 'list', params] as const,
    byId: (id: string) => ['sales', id] as const,
  },
  warranties: {
    all: ['warranties'] as const,
    list: (params?: unknown) => ['warranties', 'list', params] as const,
    byId: (id: string) => ['warranties', id] as const,
    summary: ['warranties', 'summary'] as const,
  },
  reports: {
    weekly: (offset: number) => ['reports', 'weekly', offset] as const,
    monthly: (offset: number) => ['reports', 'monthly', offset] as const,
    period: (from: string, to: string) => ['reports', 'period', from, to] as const,
    staff: (from: string, to: string) => ['reports', 'staff', from, to] as const,
    revenue: (from: string, to: string) => ['reports', 'revenue', from, to] as const,
  },
  audit: {
    list: (params?: unknown) => ['audit', 'list', params] as const,
    options: ['audit', 'options'] as const,
    byEntity: (entity: string, id: string) => ['audit', entity, id] as const,
  },
  errors: {
    all: ['errors'] as const,
    list: (params?: unknown) => ['errors', 'list', params] as const,
    byId: (id: string) => ['errors', id] as const,
    summary: (days: number) => ['errors', 'summary', days] as const,
  },
  help: {
    all: ['help'] as const,
    list: (params?: unknown) => ['help', 'list', params] as const,
    categories: ['help', 'categories'] as const,
  },
  board: ['board'] as const,
  settings: ['settings'] as const,
  numbering: ['numbering'] as const,
  branding: ['branding'] as const,
  maintenance: ['maintenance', 'summary'] as const,
};
