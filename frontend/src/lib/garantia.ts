/** Debe coincidir con MIN_CARACTERES_GARANTIA del backend. */
export const MIN_CARACTERES_GARANTIA = 100;

/** Debe coincidir con MIN_CARACTERES_ENTREGA_GARANTIA del backend. */
export const MIN_CARACTERES_ENTREGA_GARANTIA = 15;

/** Largo real del texto: los espacios repetidos cuentan como uno. */
export function contarCaracteres(texto: string): number {
  return texto.replace(/\s+/g, ' ').trim().length;
}

/** Clases del botón de garantía: un color propio, distinto al resto. */
export const CLASES_BOTON_GARANTIA =
  'bg-amber-500 text-white shadow-sm hover:bg-amber-600 dark:bg-amber-500 dark:text-amber-950 dark:hover:bg-amber-400';
