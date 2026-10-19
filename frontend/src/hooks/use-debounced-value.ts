import { useEffect, useState } from 'react';

/**
 * Retrasa la propagación de un valor. Se usa en los campos de búsqueda
 * para no lanzar una consulta por cada tecla pulsada.
 */
export function useDebouncedValue<T>(value: T, delay = 350): T {
  const [retrasado, setRetrasado] = useState(value);

  useEffect(() => {
    const temporizador = setTimeout(() => setRetrasado(value), delay);
    return () => clearTimeout(temporizador);
  }, [value, delay]);

  return retrasado;
}
