import { create } from 'zustand';

import { authApi } from '@/api';
import { ApiError, setAccessToken, setUnauthorizedHandler } from '@/lib/api-client';
import type { AuthUser } from '@/types';

interface AuthState {
  user: AuthUser | null;
  /** true mientras se comprueba si hay una sesión viva al abrir la app. */
  initializing: boolean;
  loggingIn: boolean;

  login: (email: string, password: string) => Promise<AuthUser>;
  logout: () => Promise<void>;
  /** Intenta recuperar la sesión con la cookie de refresco. */
  restore: () => Promise<void>;
  setUser: (user: AuthUser | null) => void;

  isAdmin: () => boolean;
  isTechnician: () => boolean;
}

export const useAuthStore = create<AuthState>((set, get) => ({
  user: null,
  initializing: true,
  loggingIn: false,

  // ------------------------------------------------------------------

  login: async (email, password) => {
    set({ loggingIn: true });

    try {
      const respuesta = await authApi.login(email, password);

      // El token de acceso vive solo en memoria; el de refresco llegó
      // como cookie httpOnly que el navegador guarda por su cuenta.
      setAccessToken(respuesta.accessToken);
      set({ user: respuesta.user });

      return respuesta.user;
    } finally {
      set({ loggingIn: false });
    }
  },

  logout: async () => {
    try {
      await authApi.logout();
    } catch {
      // Si el servidor no responde, la sesión local se cierra igual: el
      // usuario pidió salir y debe salir.
    } finally {
      setAccessToken(null);
      set({ user: null });
    }
  },

  /**
   * Al recargar la página el token de acceso se pierde (vive en
   * memoria), pero la cookie de refresco sigue ahí. Esto canjea esa
   * cookie por un token nuevo para no obligar a iniciar sesión otra vez.
   */
  restore: async () => {
    try {
      const respuesta = await authApi.refresh();
      setAccessToken(respuesta.accessToken);

      // La respuesta de refresco no trae el usuario: se pide el perfil.
      const perfil = await authApi.profile();

      set({
        user: {
          id: perfil.id,
          email: perfil.email,
          fullName: perfil.fullName,
          role: perfil.role,
          isActive: perfil.isActive,
          avatarUrl: perfil.avatarUrl,
          lastLoginAt: perfil.lastLoginAt,
        },
      });
    } catch (error) {
      // Sin sesión previa es lo normal al entrar por primera vez: no se
      // trata como un error que haya que mostrar.
      if (!(error instanceof ApiError) || !error.isAuthError) {
        // Un fallo distinto (red, servidor caído) sí conviene verlo en
        // la consola para diagnosticar.
        console.warn('No se pudo restaurar la sesión:', error);
      }

      setAccessToken(null);
      set({ user: null });
    } finally {
      set({ initializing: false });
    }
  },

  setUser: (user) => set({ user }),

  isAdmin: () => get().user?.role === 'ADMIN',
  isTechnician: () => get().user?.role === 'TECHNICIAN',
}));

/**
 * Cuando el cliente HTTP detecta que la sesión terminó de verdad, limpia
 * el estado. El enrutador se encarga de redirigir al inicio de sesión.
 */
setUnauthorizedHandler(() => {
  setAccessToken(null);
  useAuthStore.setState({ user: null, initializing: false });
});
