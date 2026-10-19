import { useCallback, useEffect, useState } from 'react';

type Theme = 'light' | 'dark' | 'system';

const CLAVE = 'crm-tema';

function resolver(theme: Theme): 'light' | 'dark' {
  if (theme !== 'system') return theme;

  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

/**
 * Tema claro, oscuro o el del sistema.
 *
 * La preferencia se guarda en el navegador de cada persona: en un taller
 * con equipos compartidos y turnos distintos, no tiene sentido que sea
 * un ajuste global de la cuenta.
 */
export function useTheme() {
  const [theme, setThemeState] = useState<Theme>(() => {
    try {
      const guardado = localStorage.getItem(CLAVE) as Theme | null;
      return guardado ?? 'system';
    } catch {
      // Modo privado o almacenamiento bloqueado: se usa el del sistema.
      return 'system';
    }
  });

  useEffect(() => {
    const raiz = document.documentElement;
    const aplicar = () => {
      raiz.classList.toggle('dark', resolver(theme) === 'dark');
    };

    aplicar();

    if (theme !== 'system') return;

    // Con "system" hay que reaccionar si el sistema operativo cambia de
    // tema mientras la aplicación está abierta.
    const consulta = window.matchMedia('(prefers-color-scheme: dark)');
    consulta.addEventListener('change', aplicar);

    return () => consulta.removeEventListener('change', aplicar);
  }, [theme]);

  const setTheme = useCallback((nuevo: Theme) => {
    setThemeState(nuevo);

    try {
      localStorage.setItem(CLAVE, nuevo);
    } catch {
      // Si no se puede guardar, el tema igual se aplica en esta sesión.
    }
  }, []);

  const toggle = useCallback(() => {
    setTheme(resolver(theme) === 'dark' ? 'light' : 'dark');
  }, [theme, setTheme]);

  return { theme, resolvedTheme: resolver(theme), setTheme, toggle };
}
