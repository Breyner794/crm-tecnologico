import { useEffect } from 'react';
import { useQuery } from '@tanstack/react-query';

import { publicApi } from '@/api';
import { queryKeys } from '@/lib/query-client';

/**
 * Logotipos del taller.
 *
 * Se leen de la ruta pública porque la pantalla de acceso y el icono de
 * la pestaña tienen que mostrarse antes de que exista sesión. Se
 * cachean con holgura: cambian una vez al año, y pedirlos en cada
 * navegación no aporta nada.
 */
export function useBranding() {
  const { data } = useQuery({
    queryKey: queryKeys.branding,
    queryFn: publicApi.info,
    staleTime: 10 * 60 * 1000,
    // Un fallo aquí no debe llenar la consola ni reintentar: sin
    // logotipo propio la aplicación se ve con el icono por defecto.
    retry: false,
  });

  const texto = (clave: string): string | undefined => {
    const valor = data?.settings?.[clave];
    return typeof valor === 'string' && valor ? valor : undefined;
  };

  return {
    logoSidebar: texto('marca.logoSidebar'),
    favicon: texto('marca.favicon'),
  };
}

/** El icono que trae la aplicación, para volver a él al quitar el propio. */
const FAVICON_POR_DEFECTO =
  document.querySelector<HTMLLinkElement>('link[rel="icon"]')?.getAttribute('href') ??
  '/favicon.svg';

/**
 * Aplica el icono de la pestaña. Se cambia el `href` del `<link>` que ya
 * existe en el documento en lugar de añadir otro: los navegadores se
 * quedan con el último y duplicarlo deja un icono fantasma.
 */
export function useFavicon(url?: string) {
  useEffect(() => {
    const enlace = document.querySelector<HTMLLinkElement>('link[rel="icon"]');
    if (!enlace) return;

    // Sin icono propio se vuelve al de la aplicación en el momento, sin
    // esperar a que se recargue la página.
    enlace.setAttribute('href', url ?? FAVICON_POR_DEFECTO);
    // El tipo declarado en el HTML es SVG; el subido puede ser PNG.
    if (url) enlace.removeAttribute('type');
  }, [url]);
}
