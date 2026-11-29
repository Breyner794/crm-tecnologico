import { cn } from '@/lib/utils';
import { Badge } from '@/components/ui/badge';

/**
 * Lectura de la ficha técnica del equipo.
 *
 * `specs` es un objeto JSON libre, y por eso llega de tres formas
 * distintas según cuándo se registró el equipo: con las claves del
 * formulario actual, con las que alguien escribió a mano hace meses
 * (`disco`, `so`, `procesador`) y con el almacenamiento como lista de
 * unidades. Mostrarlo con `String(valor)` daba «[object Object]» en el
 * caso de la lista y nombres en crudo como «sistemaOperativo», así que
 * la traducción vive aquí y la usan todas las pantallas que enseñan una
 * ficha.
 */

/** Nombre legible de cada clave conocida, en el orden en que se lee. */
const ETIQUETAS: Array<[string, string]> = [
  ['cpu', 'Procesador'],
  ['ram', 'Memoria RAM'],
  ['ramTipo', 'Tipo de memoria'],
  ['ramAmpliable', 'Memoria ampliable'],
  ['almacenamiento', 'Almacenamiento'],
  ['sistemaOperativo', 'Sistema operativo'],
  ['pantalla', 'Pantalla'],
];

/** Las mismas claves con los nombres antiguos que puedan venir. */
const ALIAS: Record<string, string> = {
  cpu: 'cpu',
  procesador: 'cpu',
  processor: 'cpu',
  ram: 'ram',
  memoria: 'ram',
  memoriaram: 'ram',
  ramtipo: 'ramTipo',
  tiporam: 'ramTipo',
  tipodememoria: 'ramTipo',
  ramampliable: 'ramAmpliable',
  almacenamiento: 'almacenamiento',
  disco: 'almacenamiento',
  discos: 'almacenamiento',
  discoduro: 'almacenamiento',
  storage: 'almacenamiento',
  sistemaoperativo: 'sistemaOperativo',
  so: 'sistemaOperativo',
  os: 'sistemaOperativo',
  sistema: 'sistemaOperativo',
  pantalla: 'pantalla',
  display: 'pantalla',
  screen: 'pantalla',
};

export interface DatoFicha {
  clave: string;
  etiqueta: string;
  valor: string;
}

/** «tarjetaGrafica» → «Tarjeta grafica»; para las claves libres. */
function humanizarClave(clave: string): string {
  const conEspacios = clave
    .replace(/[_-]+/g, ' ')
    .replace(/([a-záéíóúñ0-9])([A-ZÁÉÍÓÚÑ])/g, '$1 $2')
    .trim();

  if (!conEspacios) return clave;
  return conEspacios.charAt(0).toUpperCase() + conEspacios.slice(1).toLowerCase();
}

/** Una unidad de almacenamiento: «SSD M.2 NVMe 512 GB». */
function describirUnidad(unidad: unknown): string {
  if (typeof unidad === 'string') return unidad.trim();

  if (typeof unidad === 'object' && unidad !== null) {
    const registro = unidad as Record<string, unknown>;
    return [registro.tipo, registro.capacidad]
      .map((parte) => (typeof parte === 'string' ? parte.trim() : ''))
      .filter(Boolean)
      .join(' ');
  }

  return '';
}

function describirValor(clave: string, valor: unknown): string {
  if (valor === null || valor === undefined) return '';

  if (clave === 'ramAmpliable') {
    const texto = String(valor).toLowerCase();
    if (['si', 'sí', 'true', '1', 'yes'].includes(texto)) return 'Sí, tiene ranura libre';
    if (['no', 'false', '0'].includes(texto)) return 'No, va soldada';
    return String(valor);
  }

  if (Array.isArray(valor)) {
    return valor.map(describirUnidad).filter(Boolean).join(' · ');
  }

  if (typeof valor === 'object') return describirUnidad(valor);
  if (typeof valor === 'boolean') return valor ? 'Sí' : 'No';

  return String(valor).trim();
}

/**
 * Convierte el objeto crudo en una lista ordenada y legible: primero los
 * campos conocidos y después lo que el taller haya añadido a mano.
 */
export function leerFichaTecnica(specs?: Record<string, unknown> | null): DatoFicha[] {
  if (!specs || typeof specs !== 'object') return [];

  // Se normalizan las claves para reconocer las fichas antiguas.
  const porClave = new Map<string, unknown>();
  const libres: DatoFicha[] = [];

  for (const [claveOriginal, valor] of Object.entries(specs)) {
    const normalizada = claveOriginal.toLowerCase().replace(/[^a-z0-9]/g, '');
    const canonica = ALIAS[normalizada];

    if (canonica) {
      // Si la ficha trae `so` y `sistemaOperativo` a la vez, gana el
      // primero que llegue y el otro se muestra como dato libre.
      if (!porClave.has(canonica)) {
        porClave.set(canonica, valor);
        continue;
      }
    }

    const texto = describirValor(canonica ?? claveOriginal, valor);
    if (!texto) continue;

    // Si la clave era un alias de un campo que ya estaba ocupado, se
    // distingue: dos filas con el mismo nombre no dicen cuál es cuál.
    libres.push({
      clave: claveOriginal,
      etiqueta: canonica
        ? `${humanizarClave(claveOriginal)} (dato anterior)`
        : humanizarClave(claveOriginal),
      valor: texto,
    });
  }

  const conocidos: DatoFicha[] = [];

  for (const [clave, etiqueta] of ETIQUETAS) {
    const texto = describirValor(clave, porClave.get(clave));
    if (texto) conocidos.push({ clave, etiqueta, valor: texto });
  }

  return [...conocidos, ...libres];
}

interface EquipmentSpecsProps {
  specs?: Record<string, unknown> | null;
  /**
   * `etiquetas` para una celda de tabla (compacto, con el nombre del
   * campo visible); `lista` para una ficha de lectura.
   */
  variante?: 'etiquetas' | 'lista';
  /** Cuántos datos mostrar como máximo; el resto se resume en «+N». */
  limite?: number;
  vacio?: string;
  className?: string;
}

export function EquipmentSpecs({
  specs,
  variante = 'lista',
  limite,
  vacio = 'Sin ficha técnica',
  className,
}: EquipmentSpecsProps) {
  const datos = leerFichaTecnica(specs);

  if (datos.length === 0) {
    return <span className="text-xs text-muted-foreground">{vacio}</span>;
  }

  const visibles = limite ? datos.slice(0, limite) : datos;
  const ocultos = datos.length - visibles.length;

  if (variante === 'etiquetas') {
    return (
      <div className={cn('flex flex-wrap gap-1', className)}>
        {visibles.map((dato) => (
          <Badge key={dato.clave} variant="muted" className="text-2xs font-normal">
            <span className="text-muted-foreground">{dato.etiqueta}:</span>&nbsp;
            {dato.valor}
          </Badge>
        ))}

        {ocultos > 0 && (
          <Badge variant="muted" className="text-2xs font-normal">
            +{ocultos} más
          </Badge>
        )}
      </div>
    );
  }

  return (
    <dl className={cn('space-y-1', className)}>
      {visibles.map((dato) => (
        <div
          key={dato.clave}
          className="flex flex-col gap-0.5 text-xs sm:flex-row sm:justify-between sm:gap-3"
        >
          <dt className="text-muted-foreground">{dato.etiqueta}</dt>
          <dd className="font-medium sm:text-right">{dato.valor}</dd>
        </div>
      ))}
    </dl>
  );
}
