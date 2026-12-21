/**
 * Capa de acceso a la API, agrupada por dominio.
 *
 * Cada función corresponde a una ruta del backend. Los componentes nunca
 * llaman a axios directamente: así, si cambia una ruta, hay un solo
 * lugar que tocar.
 */

import {
  api,
  del,
  download,
  get,
  openInNewTab,
  patch,
  post,
  put,
} from '@/lib/api-client';
import type {
  AuditLog,
  ClearDataOptions,
  ClearDataResult,
  Customer,
  DocumentTemplate,
  Equipment,
  EquipmentDetail,
  EquipmentTagCheck,
  EquipmentTagPrefix,
  ErrorLog,
  ErrorSummary,
  GlobalSearchResult,
  HelpCategory,
  HelpResource,
  InventoryCategory,
  InventoryItem,
  InventorySummary,
  LoginResponse,
  MaintenanceSummary,
  OrderCatalogs,
  OrderEvidence,
  OrderNote,
  OrderPart,
  OrdersDashboard,
  PaginatedResponse,
  PendingBoard,
  PeriodReport,
  Profile,
  RestoreResult,
  RevenuePoint,
  Sale,
  ServiceOrder,
  ServiceOrderSummary,
  Session,
  LogoResult,
  LogoSlot,
  NumberingEntry,
  NumberingSeries,
  SettingsResponse,
  StaffPerformance,
  StockMovement,
  TemplateChannel,
  TemplateKind,
  TemplateMarkersResponse,
  TemplatePreview,
  TrackingResult,
  User,
  Warranty,
  WarrantySummary,
} from '@/types';

type Query = Record<string, unknown>;

/** Quita los valores vacíos para no enviar `?status=&page=1`. */
function clean(params?: Query): Query | undefined {
  if (!params) return undefined;

  return Object.fromEntries(
    Object.entries(params).filter(
      ([, valor]) =>
        valor !== undefined &&
        valor !== null &&
        valor !== '' &&
        !(Array.isArray(valor) && valor.length === 0),
    ),
  );
}

// ---------------------------------------------------------------------
//  Autenticación
// ---------------------------------------------------------------------

export const authApi = {
  login: (email: string, password: string) =>
    post<LoginResponse>('/auth/login', { email, password }),

  refresh: () => post<LoginResponse>('/auth/refresh', {}),

  logout: () => post<{ message: string }>('/auth/logout', {}),

  logoutAll: () =>
    post<{ message: string; sessionsClosed: number }>('/auth/logout-todo', {}),

  profile: () => get<Profile>('/auth/perfil'),

  sessions: () => get<Session[]>('/auth/sesiones'),

  requestEmailVerification: (email: string) =>
    post<{ message: string }>('/auth/verificar-correo/solicitar', { email }),

  confirmEmail: (email: string, code: string) =>
    post<{ message: string }>('/auth/verificar-correo/confirmar', { email, code }),

  requestPasswordReset: (email: string) =>
    post<{ message: string }>('/auth/recuperar/solicitar', { email }),

  confirmPasswordReset: (email: string, code: string, newPassword: string) =>
    post<{ message: string }>('/auth/recuperar/confirmar', { email, code, newPassword }),

  changePassword: (currentPassword: string, newPassword: string) =>
    post<{ message: string }>('/auth/cambiar-password', { currentPassword, newPassword }),
};

// ---------------------------------------------------------------------
//  Usuarios
// ---------------------------------------------------------------------

export const usersApi = {
  list: (params?: Query) => get<PaginatedResponse<User>>('/usuarios', clean(params)),

  assignable: () =>
    get<Array<{ id: string; fullName: string; email: string; role: string }>>(
      '/usuarios/asignables',
    ),

  byId: (id: string) => get<User>(`/usuarios/${id}`),

  create: (body: Query) => post<User>('/usuarios', body),

  update: (id: string, body: Query) => patch<User>(`/usuarios/${id}`, body),

  resetPassword: (id: string, newPassword: string, revokeSessions = true) =>
    post<{ message: string }>(`/usuarios/${id}/password`, {
      newPassword,
      revokeSessions,
    }),

  unlock: (id: string) => post<{ message: string }>(`/usuarios/${id}/desbloquear`, {}),

  resendVerification: (id: string) =>
    post<{ message: string }>(`/usuarios/${id}/reenviar-verificacion`, {}),

  remove: (id: string) => del<User>(`/usuarios/${id}`),

  restore: (id: string) => post<User>(`/usuarios/${id}/restaurar`, {}),
};

// ---------------------------------------------------------------------
//  Clientes y equipos
// ---------------------------------------------------------------------

export const customersApi = {
  list: (params?: Query) => get<PaginatedResponse<Customer>>('/clientes', clean(params)),

  quickSearch: (term: string, limit = 10) =>
    get<Customer[]>('/clientes/buscar', { q: term, limit }),

  byId: (id: string) => get<Customer>(`/clientes/${id}`),

  history: (id: string) =>
    get<{
      customer: Pick<Customer, 'id' | 'code' | 'fullName' | 'type' | 'phone' | 'email'>;
      equipment: Equipment[];
      orders: ServiceOrderSummary[];
      sales: Sale[];
      warranties: Warranty[];
    }>(`/clientes/${id}/historial`),

  create: (body: Query) => post<Customer>('/clientes', body),

  update: (id: string, body: Query) => patch<Customer>(`/clientes/${id}`, body),

  remove: (id: string) => del<Customer>(`/clientes/${id}`),

  restore: (id: string) => post<Customer>(`/clientes/${id}/restaurar`, {}),
};

export const equipmentApi = {
  list: (params?: Query) => get<PaginatedResponse<Equipment>>('/equipos', clean(params)),

  byId: (id: string) => get<EquipmentDetail>(`/equipos/${id}`),

  byCustomer: (customerId: string) => get<Equipment[]>(`/equipos/cliente/${customerId}`),

  bySerial: (serial: string) =>
    get<Equipment>(`/equipos/serie/${encodeURIComponent(serial)}`),

  create: (body: Query) => post<Equipment>('/equipos', body),

  update: (id: string, body: Query) => patch<Equipment>(`/equipos/${id}`, body),

  transfer: (id: string, newCustomerId: string, reason: string) =>
    patch<Equipment>(`/equipos/${id}/trasladar`, { newCustomerId, reason }),

  remove: (id: string) => del<Equipment>(`/equipos/${id}`),

  restore: (id: string) => post<Equipment>(`/equipos/${id}/restaurar`, {}),

  // --- Etiqueta interna ---

  tagPrefixes: () => get<EquipmentTagPrefix[]>('/equipos/etiquetas/prefijos'),

  createTagPrefix: (body: Query) =>
    post<EquipmentTagPrefix>('/equipos/etiquetas/prefijos', body),

  removeTagPrefix: (prefix: string) =>
    del<{ message: string }>(`/equipos/etiquetas/prefijos/${encodeURIComponent(prefix)}`),

  suggestTag: (prefix: string) =>
    get<{ prefix: string; siguiente: string; usados: number; ultima: string | null }>(
      `/equipos/etiquetas/sugerir/${encodeURIComponent(prefix)}`,
    ),

  checkTag: (valor: string, equipoId?: string) =>
    get<EquipmentTagCheck>('/equipos/etiquetas/disponible', clean({ valor, equipoId })),
};

// ---------------------------------------------------------------------
//  Órdenes de servicio
// ---------------------------------------------------------------------

export const ordersApi = {
  catalogs: () => get<OrderCatalogs>('/ordenes/catalogos'),

  dashboard: () => get<OrdersDashboard>('/ordenes/panel'),

  list: (params?: Query) =>
    get<PaginatedResponse<ServiceOrderSummary>>('/ordenes', clean(params)),

  byId: (id: string) => get<ServiceOrder>(`/ordenes/${id}`),

  byNumber: (orderNumber: string) =>
    get<ServiceOrder>(`/ordenes/numero/${encodeURIComponent(orderNumber)}`),

  create: (body: Query) => post<ServiceOrder>('/ordenes', body),

  updateTechnical: (id: string, body: Query) =>
    patch<ServiceOrder>(`/ordenes/${id}/tecnico`, body),

  updateAdmin: (id: string, body: Query) => patch<ServiceOrder>(`/ordenes/${id}`, body),

  changeStatus: (id: string, status: string, note?: string) =>
    patch<ServiceOrder>(`/ordenes/${id}/estado`, { status, note }),

  assign: (id: string, assignedToId?: string) =>
    patch<ServiceOrder>(`/ordenes/${id}/asignar`, { assignedToId }),

  claim: (id: string) => post<ServiceOrder>(`/ordenes/${id}/tomar`, {}),

  deliver: (id: string, body: Query) =>
    post<ServiceOrder>(`/ordenes/${id}/entregar`, body),

  /** Reabre una orden entregada por garantía. */
  reopenForWarranty: (id: string, reason: string) =>
    post<ServiceOrder>(`/ordenes/${id}/garantia`, { reason }),

  updateWarrantyCase: (id: string, caseId: string, body: Query) =>
    patch<ServiceOrder>(`/ordenes/${id}/garantia/${caseId}`, body),

  cancel: (id: string, reason: string) =>
    post<ServiceOrder>(`/ordenes/${id}/cancelar`, { reason }),

  remove: (id: string) => del<{ message: string }>(`/ordenes/${id}`),

  // --- Notas ---
  addNote: (id: string, body: Query) => post<OrderNote>(`/ordenes/${id}/notas`, body),

  removeNote: (id: string, noteId: string) =>
    del<{ message: string }>(`/ordenes/${id}/notas/${noteId}`),

  // --- Evidencias ---
  addEvidence: (id: string, body: Query) =>
    post<OrderEvidence>(`/ordenes/${id}/evidencias`, body),

  removeEvidence: (id: string, evidenceId: string) =>
    del<{ message: string }>(`/ordenes/${id}/evidencias/${evidenceId}`),

  // --- Componentes instalados ---
  addPart: (id: string, body: Query) =>
    post<OrderPart>(`/ordenes/${id}/componentes`, body),

  removePart: (id: string, partId: string) =>
    del<{ message: string }>(`/ordenes/${id}/componentes/${partId}`),
};

// ---------------------------------------------------------------------
//  Inventario
// ---------------------------------------------------------------------

export const inventoryApi = {
  lookup: (term: string, limit = 15) =>
    get<InventoryItem[]>('/inventario/buscar', { q: term, limit }),

  list: (params?: Query) =>
    get<PaginatedResponse<InventoryItem>>('/inventario', clean(params)),

  byId: (id: string) => get<InventoryItem>(`/inventario/${id}`),

  summary: () => get<InventorySummary>('/inventario/resumen'),

  create: (body: Query) => post<InventoryItem>('/inventario', body),

  update: (id: string, body: Query) => patch<InventoryItem>(`/inventario/${id}`, body),

  remove: (id: string) => del<InventoryItem>(`/inventario/${id}`),

  bulkPrices: (itemIds: string[], percentage: number, reason: string) =>
    post<{ message: string; updated: number }>('/inventario/precios/masivo', {
      itemIds,
      percentage,
      reason,
    }),

  // --- Movimientos ---
  movements: (params?: Query) =>
    get<PaginatedResponse<StockMovement>>('/inventario/movimientos', clean(params)),

  createMovement: (itemId: string, body: Query) =>
    post<StockMovement>(`/inventario/${itemId}/movimientos`, body),

  // --- Categorías ---
  categories: () => get<InventoryCategory[]>('/inventario/categorias'),

  createCategory: (body: Query) =>
    post<InventoryCategory>('/inventario/categorias', body),

  updateCategory: (id: string, body: Query) =>
    patch<InventoryCategory>(`/inventario/categorias/${id}`, body),

  removeCategory: (id: string) =>
    del<{ message: string }>(`/inventario/categorias/${id}`),
};

// ---------------------------------------------------------------------
//  Ventas
// ---------------------------------------------------------------------

export const salesApi = {
  list: (params?: Query) => get<PaginatedResponse<Sale>>('/ventas', clean(params)),

  byId: (id: string) => get<Sale>(`/ventas/${id}`),

  create: (body: Query) => post<Sale>('/ventas', body),

  confirm: (id: string) => post<Sale>(`/ventas/${id}/confirmar`, {}),

  update: (id: string, body: Query) => patch<Sale>(`/ventas/${id}`, body),

  cancel: (id: string, reason: string, restoreStock = true) =>
    post<Sale>(`/ventas/${id}/cancelar`, { reason, restoreStock }),
};

// ---------------------------------------------------------------------
//  Garantías
// ---------------------------------------------------------------------

export const warrantiesApi = {
  list: (params?: Query) => get<PaginatedResponse<Warranty>>('/garantias', clean(params)),

  byId: (id: string) => get<Warranty>(`/garantias/${id}`),

  summary: () => get<WarrantySummary>('/garantias/resumen'),

  check: (term: string) => get<Warranty[]>('/garantias/verificar', { q: term }),

  claim: (id: string, note: string) =>
    post<Warranty>(`/garantias/${id}/reclamar`, { note }),

  void: (id: string, reason: string) =>
    post<Warranty>(`/garantias/${id}/anular`, { reason }),
};

// ---------------------------------------------------------------------
//  Reportes
// ---------------------------------------------------------------------

export const reportsApi = {
  weekly: (offset = 0) => get<PeriodReport>('/reportes/semanal', { offset }),

  monthly: (offset = 0) => get<PeriodReport>('/reportes/mensual', { offset }),

  period: (from: string, to: string) =>
    get<PeriodReport>('/reportes/periodo', { from, to }),

  staff: (from: string, to: string) =>
    get<StaffPerformance[]>('/reportes/personal', { from, to }),

  sales: (from: string, to: string) =>
    get<PeriodReport['sales']>('/reportes/ventas', { from, to }),

  orders: (from: string, to: string) =>
    get<PeriodReport['orders']>('/reportes/ordenes', { from, to }),

  revenueSeries: (from: string, to: string) =>
    get<RevenuePoint[]>('/reportes/ingresos/serie', { from, to }),

  exportExcel: (from: string, to: string) =>
    download('/reportes/exportar/excel', `reporte_${from}_${to}.xlsx`, { from, to }),
};

// ---------------------------------------------------------------------
//  Documentos imprimibles
// ---------------------------------------------------------------------

const conGarantia = (garantia?: number) => (garantia ? `?garantia=${garantia}` : '');

export const documentsApi = {
  /**
   * Formato de ingreso. Con `garantia`, el reingreso de esa garantía.
   */
  openIntake: (orderId: string, garantia?: number) =>
    openInNewTab(`/documentos/ordenes/${orderId}/recepcion${conGarantia(garantia)}`),

  downloadIntake: (orderId: string, orderNumber: string, garantia?: number) =>
    download(
      `/documentos/ordenes/${orderId}/recepcion${conGarantia(garantia)}`,
      `ingreso_${orderNumber}${garantia ? `_garantia-${garantia}` : ''}.pdf`,
    ),

  /** Formato de salida. Con `garantia`, la salida de esa garantía. */
  openOrder: (orderId: string, garantia?: number) =>
    openInNewTab(`/documentos/ordenes/${orderId}${conGarantia(garantia)}`),

  downloadOrder: (orderId: string, orderNumber: string, garantia?: number) =>
    download(
      `/documentos/ordenes/${orderId}${conGarantia(garantia)}`,
      `salida_${orderNumber}${garantia ? `_garantia-${garantia}` : ''}.pdf`,
    ),

  openSale: (saleId: string) => openInNewTab(`/documentos/ventas/${saleId}`),

  downloadSale: (saleId: string, saleNumber: string) =>
    download(`/documentos/ventas/${saleId}`, `venta_${saleNumber}.pdf`),
};

// ---------------------------------------------------------------------
//  Auditoría y errores
// ---------------------------------------------------------------------

export const auditApi = {
  list: (params?: Query) => get<PaginatedResponse<AuditLog>>('/auditoria', clean(params)),

  options: () =>
    get<{
      entities: Array<{ value: string; count: number }>;
      actions: Array<{ value: string; count: number }>;
    }>('/auditoria/opciones'),

  byEntity: (entity: string, entityId: string) =>
    get<AuditLog[]>(`/auditoria/${entity}/${entityId}`),
};

export const errorLogsApi = {
  list: (params?: Query) => get<PaginatedResponse<ErrorLog>>('/errores', clean(params)),

  byId: (id: string) => get<ErrorLog>(`/errores/${id}`),

  summary: (days = 7) => get<ErrorSummary>('/errores/resumen', { days }),

  resolve: (id: string, resolution: string) =>
    patch<ErrorLog>(`/errores/${id}/resolver`, { resolution }),
};

// ---------------------------------------------------------------------
//  Centro de ayuda
// ---------------------------------------------------------------------

export const helpApi = {
  list: (params?: Query) => get<PaginatedResponse<HelpResource>>('/ayuda', clean(params)),

  byId: (id: string) => get<HelpResource>(`/ayuda/${id}`),

  create: (body: Query) => post<HelpResource>('/ayuda', body),

  update: (id: string, body: Query) => patch<HelpResource>(`/ayuda/${id}`, body),

  remove: (id: string) => del<{ message: string }>(`/ayuda/${id}`),

  /** Cuenta la visita y devuelve el destino, para ordenar por uso real. */
  open: (id: string) =>
    post<{ target: string | null; kind: string }>(`/ayuda/${id}/abrir`, {}),

  categories: () => get<HelpCategory[]>('/ayuda/categorias'),

  createCategory: (body: Query) => post<HelpCategory>('/ayuda/categorias', body),

  removeCategory: (id: string) => del<{ message: string }>(`/ayuda/categorias/${id}`),
};

// ---------------------------------------------------------------------
//  Mantenimiento: respaldo, limpieza y restauración
// ---------------------------------------------------------------------

/**
 * Operaciones de administrador sobre los datos completos. Las tres
 * quedan registradas en la auditoría del servidor.
 */
export const maintenanceApi = {
  /** Cuántos registros hay en cada tabla, para decidir antes de borrar. */
  summary: () => get<MaintenanceSummary>('/mantenimiento/resumen'),

  /** Descarga el respaldo; el nombre real lo decide el servidor. */
  downloadBackup: () => download('/mantenimiento/respaldo', 'crm-respaldo.json'),

  clear: (options: ClearDataOptions) =>
    post<ClearDataResult>('/mantenimiento/limpiar', {
      confirmacion: 'LIMPIAR',
      ...options,
    }),

  /** Sube el archivo de respaldo y reemplaza el contenido de la base. */
  restore: async (file: File): Promise<RestoreResult> => {
    const formulario = new FormData();
    formulario.append('file', file);
    formulario.append('confirmacion', 'RESTAURAR');

    const { data } = await api.post<RestoreResult>(
      '/mantenimiento/restaurar',
      formulario,
      {
        headers: { 'Content-Type': 'multipart/form-data' },
        // Restaurar reinserta todas las tablas: puede tardar.
        timeout: 300_000,
      },
    );

    return data;
  },
};

// ---------------------------------------------------------------------
//  Configuración y búsqueda global
// ---------------------------------------------------------------------

export const settingsApi = {
  get: () => get<SettingsResponse>('/configuracion'),

  set: (key: string, value: unknown) => put(`/configuracion/${key}`, { value }),

  /** Sube el logotipo de la barra lateral o el icono de la pestaña. */
  setLogo: async (slot: LogoSlot, file: File): Promise<LogoResult> => {
    const formulario = new FormData();
    formulario.append('file', file);

    const { data } = await api.post<LogoResult>(
      `/configuracion/marca/${slot}`,
      formulario,
      { headers: { 'Content-Type': 'multipart/form-data' } },
    );

    return data;
  },

  /** Vuelve al logotipo que trae la aplicación. */
  clearLogo: (slot: LogoSlot) => del<LogoResult>(`/configuracion/marca/${slot}`),
};

/**
 * Consecutivos del taller. Cambiar un formato no renumera lo ya
 * emitido: rige a partir del siguiente registro.
 */
export const numberingApi = {
  list: () => get<NumberingEntry[]>('/numeracion'),

  update: (serie: NumberingSeries, body: Query) =>
    put<NumberingEntry>(`/numeracion/${serie}`, body),

  reset: (serie: NumberingSeries) => del<NumberingEntry[]>(`/numeracion/${serie}`),
};

/**
 * Plantillas de los textos que el taller envía o imprime. Se
 * identifican por su clave legible (`orden.recepcion`), no por el id.
 */
export const templatesApi = {
  list: (params?: { channel?: TemplateChannel; kind?: TemplateKind }) =>
    get<DocumentTemplate[]>('/plantillas', clean(params)),

  markers: (kind?: TemplateKind) =>
    get<TemplateMarkersResponse>('/plantillas/marcadores', clean({ kind })),

  byKey: (key: string) => get<DocumentTemplate>(`/plantillas/${encodeURIComponent(key)}`),

  create: (body: Query) => post<DocumentTemplate>('/plantillas', body),

  update: (key: string, body: Query) =>
    patch<DocumentTemplate>(`/plantillas/${encodeURIComponent(key)}`, body),

  remove: (key: string) =>
    del<{ message: string }>(`/plantillas/${encodeURIComponent(key)}`),

  /** Renderiza con datos de ejemplo, o con una orden o venta real. */
  preview: (key: string, body: { orderId?: string; saleId?: string } = {}) =>
    post<TemplatePreview>(`/plantillas/${encodeURIComponent(key)}/vista-previa`, body),

  restore: (key: string) =>
    post<DocumentTemplate>(`/plantillas/${encodeURIComponent(key)}/restaurar`, {}),

  sendEmail: (key: string, body: Query) =>
    post<{ message: string; missingMarkers: string[] }>(
      `/plantillas/${encodeURIComponent(key)}/enviar-correo`,
      body,
    ),
};

export const searchApi = {
  global: (term: string, limit = 5) =>
    get<GlobalSearchResult>('/busqueda', { q: term, limit }),

  reindex: () =>
    post<{ customers: number; orders: number; inventory: number }>(
      '/busqueda/reindexar',
      {},
    ),
};

// ---------------------------------------------------------------------
//  Tablero interno
// ---------------------------------------------------------------------

export const boardApi = {
  /** Versión autenticada del tablero, para el panel del administrador. */
  get: (limit = 100) => get<PendingBoard>('/tablero', { limit }),
};

// ---------------------------------------------------------------------
//  Rutas públicas (sin sesión)
//
//  Usan `fetch` en lugar de la instancia de axios para no arrastrar el
//  interceptor de renovación: una consulta pública nunca debe intentar
//  refrescar una sesión que no existe.
// ---------------------------------------------------------------------

const API_URL = import.meta.env.VITE_API_URL ?? '/api/v1';

async function publicGet<T>(path: string, params?: Record<string, string>): Promise<T> {
  const url = new URL(`${API_URL}${path}`, window.location.origin);

  for (const [clave, valor] of Object.entries(params ?? {})) {
    if (valor) url.searchParams.set(clave, valor);
  }

  const respuesta = await fetch(url.toString(), {
    headers: { Accept: 'application/json' },
  });

  const cuerpo = await respuesta.json().catch(() => null);

  if (!respuesta.ok) {
    throw new Error(
      cuerpo?.message ??
        'No se pudo completar la consulta. Revisa los datos e intenta de nuevo.',
    );
  }

  return cuerpo as T;
}

export const publicApi = {
  info: () =>
    publicGet<{
      companyName: string;
      phone: string;
      email: string;
      address: string;
      settings: Record<string, unknown>;
    }>('/publico/info'),

  /** Tablero para la pantalla del local: sin datos personales. */
  board: (limit = 100) =>
    publicGet<PendingBoard>('/publico/tablero', { limit: String(limit) }),

  /** Seguimiento con el enlace firmado que recibe el cliente. */
  trackByToken: (token: string) =>
    publicGet<TrackingResult>(`/publico/seguimiento/${encodeURIComponent(token)}`),

  /** Seguimiento con número de orden más teléfono o documento. */
  trackByNumber: (orderNumber: string, verification: string) =>
    publicGet<TrackingResult>('/publico/seguimiento/consultar', {
      orden: orderNumber,
      dato: verification,
    }),
};
