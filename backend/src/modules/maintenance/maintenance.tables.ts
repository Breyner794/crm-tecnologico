/**
 * Catálogo de tablas para el respaldo y la limpieza.
 *
 * Está aparte del servicio a propósito: lo usan tanto el módulo de
 * Nest (panel web) como el script de consola `db:reset-data`, y así la
 * lista de qué se borra y en qué orden se restaura vive en un solo
 * sitio. Si se añade un modelo al esquema, hay que añadirlo aquí.
 */

/** Grupos en los que se reparten las tablas. */
export type GrupoTabla =
  'usuarios' | 'operativo' | 'registros' | 'sesiones' | 'configuracion';

export interface TablaDefinicion {
  /** Nombre de la tabla en PostgreSQL. */
  tabla: string;
  /** Clave del delegado de Prisma (`prisma[modelo]`). */
  modelo: string;
  grupo: GrupoTabla;
  /** Etiqueta para el panel. */
  etiqueta: string;
}

/**
 * Orden de restauración: de padres a hijos. Insertar en este orden
 * respeta todas las claves foráneas del esquema.
 */
export const TABLAS: TablaDefinicion[] = [
  { tabla: 'users', modelo: 'user', grupo: 'usuarios', etiqueta: 'Usuarios' },

  { tabla: 'settings', modelo: 'setting', grupo: 'configuracion', etiqueta: 'Ajustes' },
  {
    tabla: 'document_templates',
    modelo: 'documentTemplate',
    grupo: 'configuracion',
    etiqueta: 'Plantillas de documentos',
  },
  {
    tabla: 'help_categories',
    modelo: 'helpCategory',
    grupo: 'configuracion',
    etiqueta: 'Categorías de ayuda',
  },
  {
    tabla: 'help_resources',
    modelo: 'helpResource',
    grupo: 'configuracion',
    etiqueta: 'Recursos de ayuda',
  },
  {
    tabla: 'inventory_categories',
    modelo: 'inventoryCategory',
    grupo: 'configuracion',
    etiqueta: 'Categorías de inventario',
  },

  {
    tabla: 'inventory_items',
    modelo: 'inventoryItem',
    grupo: 'operativo',
    etiqueta: 'Artículos de inventario',
  },
  { tabla: 'customers', modelo: 'customer', grupo: 'operativo', etiqueta: 'Clientes' },
  { tabla: 'equipment', modelo: 'equipment', grupo: 'operativo', etiqueta: 'Equipos' },
  {
    tabla: 'service_orders',
    modelo: 'serviceOrder',
    grupo: 'operativo',
    etiqueta: 'Órdenes de servicio',
  },
  {
    tabla: 'order_status_history',
    modelo: 'orderStatusHistory',
    grupo: 'operativo',
    etiqueta: 'Historial de estados',
  },
  {
    tabla: 'order_notes',
    modelo: 'orderNote',
    grupo: 'operativo',
    etiqueta: 'Notas de órdenes',
  },
  {
    tabla: 'order_evidences',
    modelo: 'orderEvidence',
    grupo: 'operativo',
    etiqueta: 'Evidencias de órdenes',
  },
  {
    tabla: 'order_parts',
    modelo: 'orderPart',
    grupo: 'operativo',
    etiqueta: 'Repuestos de órdenes',
  },
  { tabla: 'sales', modelo: 'sale', grupo: 'operativo', etiqueta: 'Ventas' },
  {
    tabla: 'sale_items',
    modelo: 'saleItem',
    grupo: 'operativo',
    etiqueta: 'Renglones de venta',
  },
  {
    tabla: 'stock_movements',
    modelo: 'stockMovement',
    grupo: 'operativo',
    etiqueta: 'Movimientos de stock',
  },
  { tabla: 'warranties', modelo: 'warranty', grupo: 'operativo', etiqueta: 'Garantías' },
  { tabla: 'counters', modelo: 'counter', grupo: 'operativo', etiqueta: 'Consecutivos' },

  { tabla: 'audit_logs', modelo: 'auditLog', grupo: 'registros', etiqueta: 'Auditoría' },
  {
    tabla: 'error_logs',
    modelo: 'errorLog',
    grupo: 'registros',
    etiqueta: 'Registro de errores',
  },

  {
    tabla: 'refresh_tokens',
    modelo: 'refreshToken',
    grupo: 'sesiones',
    etiqueta: 'Sesiones abiertas',
  },
  {
    tabla: 'verification_codes',
    modelo: 'verificationCode',
    grupo: 'sesiones',
    etiqueta: 'Códigos de verificación',
  },
];

/** Tablas que ninguna operación puede vaciar, pase lo que pase. */
export const TABLAS_INTOCABLES = new Set(['users', '_prisma_migrations']);

/**
 * Tablas con auto-relación: al restaurar se insertan primero con el
 * padre en nulo y luego se vuelve a enlazar, porque un hijo puede venir
 * antes que su padre en el archivo.
 */
export const AUTORRELACIONES: Record<string, string> = {
  inventory_categories: 'parentId',
};

export interface OpcionesLimpieza {
  /** Borra también ajustes, plantillas, categorías y centro de ayuda. */
  incluirConfiguracion?: boolean;
  /** Mantiene la auditoría y el registro de errores. */
  conservarAuditoria?: boolean;
  /** Borra los refresh tokens: obliga a volver a iniciar sesión. */
  cerrarSesiones?: boolean;
}

/**
 * Tablas que se vacían con las opciones dadas. Los usuarios nunca
 * entran; los códigos de verificación siempre se van (son de un solo
 * uso y quedan huérfanos).
 */
export function tablasALimpiar(opciones: OpcionesLimpieza = {}): string[] {
  const seleccionadas = TABLAS.filter((t) => {
    switch (t.grupo) {
      case 'usuarios':
        return false;
      case 'operativo':
        return true;
      case 'registros':
        return !opciones.conservarAuditoria;
      case 'configuracion':
        return Boolean(opciones.incluirConfiguracion);
      case 'sesiones':
        return t.tabla === 'verification_codes' || Boolean(opciones.cerrarSesiones);
    }
  });

  return seleccionadas
    .map((t) => t.tabla)
    .filter((tabla) => !TABLAS_INTOCABLES.has(tabla));
}

/**
 * Tablas que entran en el respaldo. Las sesiones y los códigos quedan
 * fuera: no tiene sentido restaurar un token caducado, y su ausencia
 * solo obliga a volver a iniciar sesión.
 */
export const TABLAS_RESPALDO = TABLAS.filter((t) => t.grupo !== 'sesiones');

export const FORMATO_RESPALDO = 'crm-tecnologico/respaldo';
export const VERSION_RESPALDO = 1;

export interface Respaldo {
  formato: string;
  version: number;
  generadoEn: string;
  generadoPor?: string;
  /** Filas por nombre de tabla, en el orden de `TABLAS_RESPALDO`. */
  tablas: Record<string, Array<Record<string, unknown>>>;
}
