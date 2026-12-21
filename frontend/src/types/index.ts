/**
 * Tipos del dominio, en paralelo con el esquema de Prisma del backend.
 *
 * Se escriben a mano en lugar de generarse para no acoplar la compilación
 * del frontend al backend; cuando se añada un campo al esquema hay que
 * reflejarlo aquí.
 */

// ---------------------------------------------------------------------
//  Enumeraciones
// ---------------------------------------------------------------------

export type UserRole = 'ADMIN' | 'TECHNICIAN';

export type OrderStatus =
  | 'PENDING'
  | 'DIAGNOSING'
  | 'QUOTING_PARTS'
  | 'WAITING_APPROVAL'
  | 'WAITING_PARTS'
  | 'IN_REPAIR'
  | 'TESTING'
  | 'MAINTENANCE'
  | 'COMPLETED'
  | 'DELIVERED'
  | 'CANCELLED';

export type OrderPriority = 'LOW' | 'NORMAL' | 'HIGH' | 'URGENT';

export type ServiceKind = 'HARDWARE' | 'SOFTWARE' | 'BOTH' | 'OTHER';

export type CustomerType = 'INDIVIDUAL' | 'BUSINESS' | 'DISTRIBUTOR';

export type EquipmentType =
  | 'LAPTOP'
  | 'DESKTOP'
  | 'ALL_IN_ONE'
  | 'SERVER'
  | 'PRINTER'
  | 'MONITOR'
  | 'PHONE'
  | 'TABLET'
  | 'CONSOLE'
  | 'NETWORK_DEVICE'
  | 'PERIPHERAL'
  | 'OTHER';

export type ItemCondition = 'NEW' | 'USED' | 'REFURBISHED' | 'DAMAGED' | 'FOR_PARTS';

/** Los cuatro niveles de venta que define el administrador, más el manual. */
export type PriceTier =
  'DISTRIBUTOR' | 'DISTRIBUTOR_MIN' | 'END_USER' | 'END_USER_MIN' | 'CUSTOM';

export type StockMovementType =
  | 'PURCHASE_IN'
  | 'SALE_OUT'
  | 'ORDER_OUT'
  | 'RETURN_IN'
  | 'ADJUST_IN'
  | 'ADJUST_OUT'
  | 'TRANSFER_IN'
  | 'TRANSFER_OUT'
  | 'WARRANTY_OUT';

export type SaleStatus =
  'DRAFT' | 'CONFIRMED' | 'PAID' | 'PARTIALLY_PAID' | 'CANCELLED' | 'REFUNDED';

export type PaymentMethod = 'CASH' | 'TRANSFER' | 'CARD' | 'CREDIT' | 'MIXED' | 'OTHER';

export type WarrantyStatus = 'ACTIVE' | 'EXPIRED' | 'VOID' | 'NOT_COVERED' | 'CLAIMED';

export type NoteVisibility = 'INTERNAL' | 'CUSTOMER';

export type EvidenceKind = 'BEFORE' | 'AFTER' | 'INTAKE_PHOTO' | 'DOCUMENT' | 'OTHER';

export type LogLevel = 'DEBUG' | 'INFO' | 'WARN' | 'ERROR' | 'CRITICAL';

export type HelpResourceKind = 'LINK' | 'FILE';

// ---------------------------------------------------------------------
//  Respuestas comunes
// ---------------------------------------------------------------------

export interface PaginatedResponse<T> {
  data: T[];
  meta: {
    total: number;
    page: number;
    limit: number;
    totalPages: number;
    hasNextPage: boolean;
    hasPreviousPage: boolean;
  };
}

export interface ApiErrorBody {
  statusCode: number;
  message: string;
  errors?: string[];
  error: string;
  path: string;
  timestamp: string;
  requestId?: string;
  incidentId?: string;
}

// ---------------------------------------------------------------------
//  Usuarios y sesión
// ---------------------------------------------------------------------

export interface AuthUser {
  id: string;
  email: string;
  fullName: string;
  role: UserRole;
  isActive: boolean;
  avatarUrl?: string | null;
  lastLoginAt?: string | null;
}

export interface LoginResponse {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
  user: AuthUser;
}

/** Lo que devuelve `/auth/perfil` para la sesión en curso. */
export interface Profile extends AuthUser {
  phone?: string | null;
  emailVerifiedAt?: string | null;
  createdAt: string;
}

export interface User extends AuthUser {
  phone?: string | null;
  emailVerifiedAt?: string | null;
  lastLoginIp?: string | null;
  lockedUntil?: string | null;
  createdAt: string;
  updatedAt: string;
  deletedAt?: string | null;
  _count?: {
    ordersAssigned: number;
    salesAsSeller: number;
    orderNotes: number;
  };
}

export interface Session {
  id: string;
  userAgent?: string | null;
  ipAddress?: string | null;
  createdAt: string;
  expiresAt: string;
}

// ---------------------------------------------------------------------
//  Clientes y equipos
// ---------------------------------------------------------------------

export interface Customer {
  id: string;
  code: string;
  type: CustomerType;
  fullName: string;
  companyName?: string | null;
  documentId?: string | null;
  email?: string | null;
  phone: string;
  altPhone?: string | null;
  address?: string | null;
  city?: string | null;
  state?: string | null;
  country?: string | null;
  notes?: string | null;
  defaultPriceTier: PriceTier;
  metadata?: Record<string, unknown> | null;
  createdAt: string;
  updatedAt: string;
  deletedAt?: string | null;
  equipment?: Equipment[];
  createdBy?: { id: string; fullName: string; email: string } | null;
  _count?: {
    equipment?: number;
    serviceOrders?: number;
    sales?: number;
    warranties?: number;
  };
}

/**
 * Consecutivo de etiqueta interna configurado por el taller.
 *
 * `siguiente` lo calcula el servidor mirando las etiquetas ya puestas,
 * de modo que nunca propone una repetida.
 */
export interface EquipmentTagPrefix {
  prefix: string;
  padding: number;
  startAt: number;
  createdAt: string;
  siguiente: string;
  usados: number;
  ultima: string | null;
}

/** Respuesta de la comprobación de etiqueta repetida. */
export interface EquipmentTagCheck {
  etiqueta: string;
  disponible: boolean;
  motivo?: string;
  equipo?: {
    id: string;
    internalTag: string | null;
    brand: string | null;
    model: string | null;
    customer: { id: string; code: string; fullName: string };
  };
}

export interface Equipment {
  id: string;
  customerId: string;
  type: EquipmentType;
  brand?: string | null;
  model?: string | null;
  serialNumber?: string | null;
  internalTag?: string | null;
  specs?: Record<string, unknown> | null;
  accessories?: unknown;
  notes?: string | null;
  isActive: boolean;
  createdAt: string;
  customer?: Pick<Customer, 'id' | 'code' | 'fullName' | 'phone' | 'email'>;
  deletedAt?: string | null;
  serviceOrders?: ServiceOrderSummary[];
  _count?: { serviceOrders: number };
}

/**
 * Una orden del historial del equipo.
 *
 * No es `ServiceOrderSummary`: el servidor no manda aquí los campos
 * derivados del listado (`statusLabel`, `priority`, `isOverdue`) porque
 * esta vista solo necesita saber qué se le hizo al equipo y cuándo.
 */
export interface EquipmentOrderHistory {
  id: string;
  orderNumber: string;
  status: OrderStatus;
  serviceKind: ServiceKind;
  reportedProblem: string;
  diagnosis?: string | null;
  solution?: string | null;
  recommendations?: string | null;
  totalCost: number;
  currency: string;
  receivedAt: string;
  deliveredAt?: string | null;
  assignedTo?: { id: string; fullName: string } | null;
  parts?: Array<{
    description: string;
    sku?: string | null;
    serialNumber?: string | null;
    condition: ItemCondition;
    quantity: number;
    hasWarranty: boolean;
    warrantyMonths: number;
  }>;
}

/** El equipo con todo lo que hace falta para leerlo de un tirón. */
export interface EquipmentDetail extends Omit<Equipment, 'serviceOrders'> {
  updatedAt?: string;
  createdBy?: { id: string; fullName: string } | null;
  serviceOrders?: EquipmentOrderHistory[];
}

// ---------------------------------------------------------------------
//  Órdenes de servicio
// ---------------------------------------------------------------------

export interface IntakeAccessory {
  name: string;
  quantity?: number;
  note?: string;
}

export interface OrderNote {
  id: string;
  body: string;
  visibility: NoteVisibility;
  minutesSpent?: number | null;
  createdAt: string;
  author?: { id: string; fullName: string; role: UserRole } | null;
}

export interface OrderEvidence {
  id: string;
  kind: EvidenceKind;
  fileUrl: string;
  thumbnailUrl?: string | null;
  fileName?: string | null;
  mimeType?: string | null;
  sizeBytes?: number | null;
  caption?: string | null;
  isPublic: boolean;
  createdAt: string;
  uploadedBy?: { id: string; fullName: string } | null;
  /** Subida durante una garantía. Null = antes de cualquier garantía. */
  warrantyCaseId?: string | null;
}

export interface OrderPart {
  id: string;
  description: string;
  sku?: string | null;
  serialNumber?: string | null;
  condition: ItemCondition;
  quantity: number;
  priceTier: PriceTier;
  unitPrice: number;
  /** Solo lo recibe el administrador. */
  unitCost?: number;
  lineTotal: number;
  hasWarranty: boolean;
  warrantyMonths: number;
  warrantyNote?: string | null;
  createdAt: string;
  addedBy?: { id: string; fullName: string } | null;
  inventoryItem?: { id: string; sku: string; name: string; stockQty: number } | null;
  /** Pieza puesta en una garantía. Null = instalación original. */
  warrantyCaseId?: string | null;
  /** Componente instalado que esta pieza sustituye. */
  replacesPartId?: string | null;
}

export interface OrderStatusHistoryEntry {
  id: string;
  fromStatus?: OrderStatus | null;
  toStatus: OrderStatus;
  fromLabel?: string | null;
  toLabel: string;
  note?: string | null;
  createdAt: string;
  changedBy?: { id: string; fullName: string } | null;
  /** Rama de garantía del movimiento. Null = trabajo original. */
  warrantyCaseId?: string | null;
}

export type WarrantyCaseStatus = 'OPEN' | 'RESOLVED';

/** Reapertura de una orden entregada para atender una garantía. */
export interface OrderWarrantyCase {
  id: string;
  sequence: number;
  status: WarrantyCaseStatus;
  reason: string;
  diagnosis?: string | null;
  solution?: string | null;
  recommendations?: string | null;
  openedBy?: { id: string; fullName: string } | null;
  openedAt: string;
  completedAt?: string | null;
  resolvedAt?: string | null;
  deliveredToName?: string | null;
  /** Observación obligatoria de la entrega de la garantía. */
  deliveryNote?: string | null;
  /** Solo si hubo excedente: si se pagó y cómo. */
  surchargePaid?: boolean | null;
  surchargePaymentMethod?: PaymentMethod | null;
  /** Lo que paga el cliente de más por elegir piezas más costosas. */
  surchargeTotal: number;
}

export interface ServiceOrderSummary {
  id: string;
  orderNumber: string;
  status: OrderStatus;
  statusLabel: string;
  priority: OrderPriority;
  serviceKind: ServiceKind;
  reportedProblem: string;
  /** El historial del cliente los incluye para poder leer qué se hizo. */
  diagnosis?: string | null;
  solution?: string | null;
  totalCost: number;
  currency: string;
  receivedAt: string;
  promisedAt?: string | null;
  deliveredAt?: string | null;
  isOverdue: boolean;
  customer?: Pick<Customer, 'id' | 'code' | 'fullName' | 'type'> & {
    phone?: string | null;
  };
  equipment?: Pick<Equipment, 'id' | 'type' | 'brand' | 'model' | 'serialNumber'> | null;
  assignedTo?: { id: string; fullName: string } | null;
  _count?: { parts: number; notes: number; evidences: number };
}

/**
 * Detalle de la orden.
 *
 * El cliente y el equipo llegan completos, no recortados como en el
 * listado: la pantalla de detalle necesita el teléfono para llamar y la
 * ficha técnica para trabajar. Qué campos del cliente se entregan de
 * verdad depende del rol — el servidor recorta la respuesta para los
 * técnicos — y por eso los campos sensibles son opcionales.
 */
export interface ServiceOrder extends Omit<
  ServiceOrderSummary,
  'customer' | 'equipment'
> {
  customer: Pick<Customer, 'id' | 'code' | 'fullName' | 'type'> & {
    phone?: string | null;
    email?: string | null;
    documentId?: string | null;
    address?: string | null;
    city?: string | null;
  };
  equipment?: Equipment | null;
  publicDescription?: string | null;
  intakeAccessories?: IntakeAccessory[] | null;
  intakeCondition?: string | null;
  customerNotes?: string | null;
  accessCredentials?: string | null;
  hasBackup: boolean;
  diagnosis?: string | null;
  solution?: string | null;
  recommendations?: string | null;
  laborCost: number;
  partsCost: number;
  discount: number;
  /** Solo lo recibe el administrador. */
  partsInternalCost?: number;
  isPaid: boolean;
  paymentMethod?: PaymentMethod | null;
  serviceWarrantyDays: number;
  startedAt?: string | null;
  completedAt?: string | null;
  cancelledAt?: string | null;
  cancelReason?: string | null;
  deliveredToName?: string | null;
  assignedAt?: string | null;
  createdBy?: { id: string; fullName: string } | null;
  notes: OrderNote[];
  evidences: OrderEvidence[];
  parts: OrderPart[];
  statusHistory: OrderStatusHistoryEntry[];
  warranties: Warranty[];
  warrantyCases: OrderWarrantyCase[];
  /** Garantía en curso; null si la orden no está reabierta. */
  activeWarrantyCaseId: string | null;
  /** Solo lo recibe el administrador. */
  trackingUrl?: string;
  updatedAt: string;
}

export interface OrdersDashboard {
  byStatus: Array<{ status: OrderStatus; label: string; count: number }>;
  unassigned: number;
  assignedToMe: number;
  overdue: number;
  readyForPickup: number;
  totalOpen: number;
}

export interface OrderCatalogs {
  statuses: Array<{ value: OrderStatus; label: string }>;
  priorities: Array<{ value: OrderPriority; label: string }>;
  serviceKinds: Array<{ value: ServiceKind; label: string }>;
  transitions: Record<OrderStatus, OrderStatus[]>;
}

// ---------------------------------------------------------------------
//  Inventario
// ---------------------------------------------------------------------

export interface InventoryCategory {
  id: string;
  name: string;
  slug: string;
  description?: string | null;
  parentId?: string | null;
  parent?: { id: string; name: string } | null;
  _count?: { items: number; children: number };
}

export interface InventoryItem {
  id: string;
  sku: string;
  barcode?: string | null;
  name: string;
  description?: string | null;
  condition: ItemCondition;
  conditionLabel: string;
  conditionNote?: string | null;
  brand?: string | null;
  model?: string | null;
  unit: string;
  trackSerial: boolean;
  currency: string;
  priceDistributor: number;
  priceEndUser: number;
  taxRate: number;
  stockQty: number;
  reservedQty: number;
  availableQty: number;
  location?: string | null;
  warrantyMonths: number;
  hasWarranty: boolean;
  imageUrl?: string | null;
  attributes?: Record<string, unknown> | null;
  isActive: boolean;
  categoryId?: string | null;
  category?: { id: string; name: string } | null;
  createdAt: string;
  updatedAt: string;

  // --- Solo para el administrador ---
  costPrice?: number;
  priceDistributorMin?: number;
  priceEndUserMin?: number;
  reorderLevel?: number;
  supplier?: string | null;
  marginEndUser?: number;
  marginDistributor?: number;
  movements?: StockMovement[];
}

export interface StockMovement {
  id: string;
  type: StockMovementType;
  quantity: number;
  balanceAfter: number;
  unitCost?: number | null;
  reference?: string | null;
  note?: string | null;
  serialNumbers?: string[] | null;
  createdAt: string;
  item?: {
    id: string;
    sku: string;
    name: string;
    condition: ItemCondition;
    unit: string;
  };
  user?: { id: string; fullName: string } | null;
  order?: { id: string; orderNumber: string } | null;
  sale?: { id: string; saleNumber: string } | null;
}

export interface InventorySummary {
  totalItems: number;
  totalUnits: number;
  outOfStock: number;
  byCondition: Array<{
    condition: ItemCondition;
    label: string;
    items: number;
    units: number;
    costValue: number;
    retailValue: number;
  }>;
  inventoryCostValue: number;
  inventoryRetailValue: number;
  lowStockAlerts: Array<{
    id: string;
    sku: string;
    name: string;
    stockQty: number;
    reorderLevel: number;
  }>;
}

// ---------------------------------------------------------------------
//  Ventas
// ---------------------------------------------------------------------

export interface SaleItem {
  id: string;
  description: string;
  sku?: string | null;
  serialNumber?: string | null;
  condition: ItemCondition;
  quantity: number;
  priceTier: PriceTier;
  tierLabel: string;
  unitPrice: number;
  unitCost: number;
  discount: number;
  lineTotal: number;
  hasWarranty: boolean;
  warrantyMonths: number;
  warrantyNote?: string | null;
  inventoryItem?: { id: string; sku: string; name: string; stockQty: number } | null;
}

export interface Sale {
  id: string;
  saleNumber: string;
  status: SaleStatus;
  statusLabel: string;
  priceTier: PriceTier;
  tierLabel: string;
  paymentMethod?: PaymentMethod | null;
  currency: string;
  subtotal: number;
  discount: number;
  tax: number;
  total: number;
  totalCost: number;
  profit: number;
  marginPercent?: number;
  amountPaid: number;
  balance: number;
  walkInName?: string | null;
  notes?: string | null;
  soldAt: string;
  cancelledAt?: string | null;
  customer?: Customer | null;
  seller?: { id: string; fullName: string; email?: string; role: UserRole } | null;
  createdBy?: { id: string; fullName: string } | null;
  items: SaleItem[];
  warranties?: Warranty[];
  _count?: { items: number };
}

// ---------------------------------------------------------------------
//  Garantías
// ---------------------------------------------------------------------

export interface Warranty {
  id: string;
  code: string;
  itemName: string;
  serialNumber?: string | null;
  condition?: ItemCondition | null;
  status: WarrantyStatus;
  statusLabel?: string;
  months: number;
  startsAt: string;
  endsAt?: string | null;
  voidReason?: string | null;
  claimedAt?: string | null;
  claimNote?: string | null;
  isValid?: boolean;
  daysRemaining?: number;
  customer?: Pick<Customer, 'id' | 'code' | 'fullName' | 'phone'> | null;
  order?: { id: string; orderNumber: string } | null;
  sale?: { id: string; saleNumber: string } | null;
}

export interface WarrantySummary {
  byStatus: Array<{ status: WarrantyStatus; label: string; count: number }>;
  expiringSoon: Array<{
    id: string;
    code: string;
    itemName: string;
    endsAt: string | null;
    customer?: { fullName: string; phone: string } | null;
  }>;
}

// ---------------------------------------------------------------------
//  Reportes
// ---------------------------------------------------------------------

export interface PeriodReport {
  label?: string;
  period: { from: string; to: string; days: number };
  totals: {
    repairRevenue: number;
    repairPartsCost: number;
    repairProfit: number;
    salesRevenue: number;
    salesCost: number;
    salesProfit: number;
    grandRevenue: number;
    grandProfit: number;
  };
  orders: {
    received: number;
    delivered: number;
    byStatus: Array<{ status: OrderStatus; label: string; count: number }>;
    byServiceKind: Array<{ serviceKind: ServiceKind; count: number }>;
    byPriority: Array<{ priority: OrderPriority; count: number }>;
    revenue: {
      total: number;
      labor: number;
      parts: number;
      discounts: number;
      partsCost: number;
    };
    turnaround: {
      averageHours: number | null;
      medianHours: number | null;
      maxHours: number | null;
    };
  };
  sales: {
    count: number;
    revenue: {
      gross: number;
      tax: number;
      net: number;
      cost: number;
      profit: number;
      discounts: number;
      marginPercent: number;
    };
    byPriceTier: Array<{
      priceTier: PriceTier;
      label: string;
      count: number;
      revenue: number;
      cost: number;
      profit: number;
    }>;
    byCondition: Array<{
      condition: ItemCondition;
      label: string;
      lines: number;
      units: number;
      revenue: number;
      cost: number;
      profit: number;
    }>;
    byPaymentMethod: Array<{ paymentMethod: string; count: number; revenue: number }>;
    topItems: Array<{
      sku: string | null;
      description: string;
      condition: string;
      units: number;
      revenue: number;
    }>;
  };
  inventory: {
    byType: Array<{ type: StockMovementType; movements: number; units: number }>;
    topMoved: Array<{ sku: string; name: string; condition: string; unitsOut: number }>;
  };
  staff: StaffPerformance[];
}

export interface StaffPerformance {
  user: {
    id: string;
    fullName: string;
    email: string;
    role: UserRole;
    isActive: boolean;
  };
  repairs: {
    completed: number;
    revenue: number;
    labor: number;
    partsBilled: number;
  };
  sales: {
    count: number;
    newUnits: number;
    newRevenue: number;
    usedUnits: number;
    usedRevenue: number;
    revenue: number;
    cost: number;
    profit: number;
  };
  openOrders: number;
  totalRevenue: number;
}

export interface RevenuePoint {
  date: string;
  repairRevenue: number;
  salesRevenue: number;
  total: number;
}

// ---------------------------------------------------------------------
//  Auditoría y errores
// ---------------------------------------------------------------------

export interface AuditLog {
  id: string;
  action: string;
  entity: string;
  entityId?: string | null;
  summary?: string | null;
  before?: unknown;
  after?: unknown;
  changedFields: string[];
  actorEmail?: string | null;
  actorRole?: string | null;
  ipAddress?: string | null;
  userAgent?: string | null;
  requestId?: string | null;
  createdAt: string;
  actor?: { id: string; fullName: string; email: string; role: UserRole } | null;
}

export interface ErrorLog {
  id: string;
  level: LogLevel;
  module: string;
  message: string;
  stack?: string | null;
  code?: string | null;
  userEmail?: string | null;
  path?: string | null;
  method?: string | null;
  statusCode?: number | null;
  requestId?: string | null;
  ipAddress?: string | null;
  context?: Record<string, unknown> | null;
  fingerprint?: string | null;
  occurrences: number;
  lastSeenAt: string;
  resolvedAt?: string | null;
  resolvedBy?: string | null;
  resolution?: string | null;
  createdAt: string;
  user?: { id: string; fullName: string; email: string } | null;
}

export interface ErrorSummary {
  periodDays: number;
  unresolvedTotal: number;
  byLevel: Array<{ level: LogLevel; distinct: number; occurrences: number }>;
  byModule: Array<{ module: string; distinct: number; occurrences: number }>;
  recentCritical: Array<{
    id: string;
    module: string;
    message: string;
    occurrences: number;
    lastSeenAt: string;
    userEmail?: string | null;
  }>;
}

// ---------------------------------------------------------------------
//  Centro de ayuda
// ---------------------------------------------------------------------

export interface HelpCategory {
  id: string;
  name: string;
  slug: string;
  description?: string | null;
  icon?: string | null;
  sortOrder: number;
  _count?: { resources: number };
}

export interface HelpResource {
  id: string;
  kind: HelpResourceKind;
  categoryId?: string | null;
  title: string;
  description?: string | null;
  url?: string | null;
  fileUrl?: string | null;
  fileName?: string | null;
  mimeType?: string | null;
  sizeBytes?: number | null;
  tags: string[];
  sharedLogin?: { username?: string; password?: string; note?: string } | null;
  isPinned: boolean;
  isActive: boolean;
  clicks: number;
  createdAt: string;
  category?: { id: string; name: string; icon?: string | null } | null;
  createdBy?: { id: string; fullName: string; role: UserRole } | null;
}

// ---------------------------------------------------------------------
//  Vistas públicas
// ---------------------------------------------------------------------

export interface BoardOrder {
  orderNumber: string;
  description: string;
  status: OrderStatus;
  statusLabel: string;
  priority: OrderPriority;
  serviceKind: ServiceKind;
  receivedAt: string;
  daysInShop: number;
}

export interface PendingBoard {
  generatedAt: string;
  companyName: string;
  counts: Array<{
    status: OrderStatus;
    label: string;
    publicLabel: string;
    count: number;
  }>;
  total: number;
  orders: BoardOrder[];
}

/** Lo que ve el cliente en su enlace de seguimiento. */
export interface TrackingResult {
  orderNumber: string;
  status: OrderStatus;
  statusLabel: string;
  serviceKind: ServiceKind;
  equipment?: {
    type: EquipmentType;
    typeLabel: string;
    brand?: string | null;
    model?: string | null;
    serialNumber?: string | null;
    label: string;
  } | null;
  reportedProblem: string;
  intakeCondition?: string | null;
  intakeAccessories?: IntakeAccessory[] | null;
  customerNotes?: string | null;
  solution?: string | null;
  recommendations?: string | null;
  laborCost: number;
  partsCost: number;
  discount: number;
  total: number;
  currency: string;
  isPaid: boolean;
  serviceWarrantyDays: number;
  receivedAt: string;
  promisedAt?: string | null;
  completedAt?: string | null;
  deliveredAt?: string | null;
  cancelledAt?: string | null;
  updates: Array<{ message: string; at: string }>;
  photos: Array<{
    kind: EvidenceKind;
    fileUrl: string;
    thumbnailUrl?: string | null;
    caption?: string | null;
  }>;
  timeline: Array<{ status: OrderStatus; label: string; at: string }>;
  /** Una rama por cada vez que el equipo volvió por garantía. */
  warrantyBranches?: Array<{
    sequence: number;
    isOpen: boolean;
    openedAt: string;
    resolvedAt?: string | null;
    solution?: string | null;
    recommendations?: string | null;
    /** Excedente que paga el cliente en esta garantía (0 = sin cargo). */
    surchargeTotal?: number;
    surchargePaid?: boolean;
    timeline: Array<{ status: OrderStatus; label: string; at: string }>;
  }>;
  installedParts: Array<{
    description: string;
    quantity: number;
    condition: ItemCondition;
    hasWarranty: boolean;
    warrantyMonths: number;
    /** Precio de una unidad, el que se le cobra al cliente. */
    unitPrice: number;
    /** Lo que suma la línea: precio por cantidad. */
    lineTotal: number;
    /** Posición de la pieza en la lista: así la referencian los reemplazos. */
    ref?: number;
    /** Pieza puesta en una garantía. */
    isWarrantyReplacement?: boolean;
    /** Número de la garantía en que se puso. */
    warrantySequence?: number | null;
    /** `ref` de la pieza instalada que sustituye, si fue un cambio. */
    replacesRef?: number | null;
  }>;
  warranties: Array<{
    code: string;
    itemName: string;
    status: WarrantyStatus;
    months: number;
    startsAt: string;
    endsAt?: string | null;
    isValid: boolean;
  }>;
  companyName: string;
  companyPhone: string;
  companyAddress: string;
  companyWhatsapp: string;
  companySchedule: string;
}

// ---------------------------------------------------------------------
//  Configuración
// ---------------------------------------------------------------------

/** Consecutivos configurables: órdenes, clientes, ventas y garantías. */
export type NumberingSeries = 'ORD' | 'CLI' | 'VTA' | 'GAR';

export interface NumberingFormat {
  prefix: string;
  includeYear: boolean;
  padding: number;
  startAt: number;
}

export interface NumberingEntry {
  serie: NumberingSeries;
  nombre: string;
  formato: NumberingFormat;
  porDefecto: NumberingFormat;
  personalizado: boolean;
  year: number;
  /** Número que saldría ahora mismo, sin consumirlo. */
  siguiente: string;
  emitidos: number;
  ultimo: string | null;
}

/** Logotipos reemplazables desde la configuración. */
export type LogoSlot = 'sidebar' | 'favicon';

export interface LogoResult {
  key: string;
  url: string;
}

export interface SettingsResponse {
  company: {
    name: string;
    documentId: string;
    address: string;
    phone: string;
    email: string;
    currency: string;
    taxRate: number;
  };
  settings: Array<{
    key: string;
    value: unknown;
    description?: string | null;
    isPublic: boolean;
    updatedAt: string;
  }>;
}

// ---------------------------------------------------------------------
//  Plantillas de correos y documentos
// ---------------------------------------------------------------------

export type TemplateChannel = 'EMAIL' | 'DOCUMENT' | 'WHATSAPP';

export type TemplateKind =
  | 'ORDER_INTAKE'
  | 'ORDER_PROGRESS'
  | 'ORDER_DELIVERY'
  | 'SALE_INVOICE'
  | 'WARRANTY'
  | 'GENERIC';

export interface DocumentTemplate {
  id: string;
  key: string;
  name: string;
  channel: TemplateChannel;
  kind: TemplateKind;
  subject?: string | null;
  body: string;
  footerNote?: string | null;
  isActive: boolean;
  /** true en las de fábrica: se restauran, no se eliminan. */
  isDefault: boolean;
  updatedById?: string | null;
  updatedBy?: { fullName: string } | null;
  createdAt: string;
  updatedAt: string;
}

export interface TemplateMarker {
  key: string;
  description: string;
  example: string;
}

export interface TemplateMarkerGroup {
  group: string;
  markers: TemplateMarker[];
}

export interface TemplateMarkersResponse {
  kind: TemplateKind | null;
  groups?: TemplateMarkerGroup[];
  byKind?: Array<{ kind: TemplateKind; groups: TemplateMarkerGroup[] }>;
}

export interface TemplatePreview {
  key: string;
  subject?: string;
  body: string;
  footerNote?: string;
  /** Marcadores que la plantilla pide y los datos no traen. */
  missingMarkers: string[];
  channel: TemplateChannel;
  kind: TemplateKind;
  source: 'example' | 'order' | 'sale';
}

export interface GlobalSearchResult {
  customers: unknown[];
  orders: unknown[];
  inventory: unknown[];
  engine: 'meilisearch' | 'postgres' | 'none';
}

// ---------------------------------------------------------------------
//  Mantenimiento de datos
// ---------------------------------------------------------------------

export type MaintenanceGroup =
  'usuarios' | 'operativo' | 'registros' | 'sesiones' | 'configuracion';

export interface MaintenanceTableSummary {
  tabla: string;
  etiqueta: string;
  grupo: MaintenanceGroup;
  filas: number;
}

export interface MaintenanceSummary {
  tablas: MaintenanceTableSummary[];
  /** Suma de los datos del día a día: lo que se borra siempre. */
  totalOperativo: number;
  usuarios: number;
}

export interface ClearDataResult {
  tablasVaciadas: string[];
  registrosBorrados: number;
  usuariosConservados: number;
}

export interface RestoreResult {
  tablasRestauradas: number;
  registrosInsertados: number;
  /** Fecha en que se generó el respaldo restaurado. */
  generadoEn: string;
  /** La cuenta de quien restauró no venía en el respaldo y se devolvió. */
  cuentaReinsertada: boolean;
}

export interface ClearDataOptions {
  incluirConfiguracion?: boolean;
  conservarAuditoria?: boolean;
  cerrarSesiones?: boolean;
}
