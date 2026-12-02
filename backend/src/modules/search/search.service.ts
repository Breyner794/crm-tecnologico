import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { MeiliSearch, Index } from 'meilisearch';

import { PrismaService } from '../../prisma/prisma.service';

export const INDICES = {
  customers: 'customers',
  orders: 'orders',
  inventory: 'inventory',
} as const;

/**
 * Búsqueda global con Meilisearch.
 *
 * Está pensado para degradar bien: si el servicio no está levantado o
 * SEARCH_ENABLED=false, la aplicación sigue funcionando y las consultas
 * caen al buscador de PostgreSQL. Por eso ningún método lanza — un
 * fallo de indexado no debe impedir guardar un cliente o una orden.
 */
@Injectable()
export class SearchService implements OnModuleInit {
  private readonly logger = new Logger(SearchService.name);
  private client?: MeiliSearch;
  private enabled = false;
  /** Se apaga solo si el servicio deja de responder, y se reintenta luego. */
  private available = false;

  constructor(
    private readonly config: ConfigService,
    private readonly prisma: PrismaService,
  ) {}

  async onModuleInit(): Promise<void> {
    this.enabled = this.config.get<boolean>('search.enabled', false);

    if (!this.enabled) {
      this.logger.log(
        'Búsqueda global desactivada (SEARCH_ENABLED=false). Se usará el ' +
          'buscador de PostgreSQL.',
      );
      return;
    }

    this.client = new MeiliSearch({
      host: this.config.getOrThrow<string>('search.host'),
      apiKey: this.config.get<string>('search.apiKey'),
    });

    try {
      await this.client.health();
      this.available = true;
      await this.configureIndexes();
      this.logger.log('Meilisearch conectado y los índices están configurados');
    } catch (error) {
      this.available = false;
      this.logger.warn(
        `Meilisearch no responde (${
          error instanceof Error ? error.message : error
        }). La API sigue operativa; las búsquedas usarán PostgreSQL.`,
      );
    }
  }

  isAvailable(): boolean {
    return this.enabled && this.available;
  }

  // ==================================================================
  //  Configuración de índices
  // ==================================================================

  private async configureIndexes(): Promise<void> {
    if (!this.client) return;

    await this.ensureIndex(INDICES.customers, {
      searchableAttributes: [
        'fullName',
        'companyName',
        'code',
        'documentId',
        'phone',
        'email',
      ],
      filterableAttributes: ['type', 'city', 'defaultPriceTier'],
      sortableAttributes: ['createdAt', 'fullName'],
    });

    await this.ensureIndex(INDICES.orders, {
      searchableAttributes: [
        'orderNumber',
        'reportedProblem',
        'diagnosis',
        'solution',
        'customerName',
        'equipmentLabel',
        'serialNumber',
      ],
      filterableAttributes: [
        'status',
        'priority',
        'serviceKind',
        'assignedToId',
        'customerId',
      ],
      sortableAttributes: ['receivedAt', 'promisedAt'],
    });

    await this.ensureIndex(INDICES.inventory, {
      searchableAttributes: ['name', 'sku', 'barcode', 'brand', 'model', 'description'],
      filterableAttributes: ['condition', 'categoryId', 'isActive', 'brand'],
      sortableAttributes: ['name', 'stockQty', 'priceEndUser'],
    });
  }

  private async ensureIndex(
    uid: string,
    settings: {
      searchableAttributes: string[];
      filterableAttributes: string[];
      sortableAttributes: string[];
    },
  ): Promise<void> {
    if (!this.client) return;

    try {
      await this.client.createIndex(uid, { primaryKey: 'id' });
    } catch {
      // Ya existía: es el caso normal en cada arranque posterior.
    }

    const index = this.client.index(uid);
    await index.updateSettings({
      ...settings,
      // Tolerancia a errores de escritura: "portatil" debe encontrar
      // "portátil", y "lenvo" debe encontrar "Lenovo".
      typoTolerance: { enabled: true, minWordSizeForTypos: { oneTypo: 4, twoTypos: 8 } },
    });
  }

  // ==================================================================
  //  Indexado
  // ==================================================================

  async indexCustomer(cliente: {
    id: string;
    code: string;
    fullName: string;
    companyName?: string | null;
    documentId?: string | null;
    phone: string;
    email?: string | null;
    type: string;
    city?: string | null;
    defaultPriceTier: string;
    createdAt: Date;
  }): Promise<void> {
    await this.addDocument(INDICES.customers, {
      id: cliente.id,
      code: cliente.code,
      fullName: cliente.fullName,
      companyName: cliente.companyName,
      documentId: cliente.documentId,
      phone: cliente.phone,
      email: cliente.email,
      type: cliente.type,
      city: cliente.city,
      defaultPriceTier: cliente.defaultPriceTier,
      createdAt: cliente.createdAt.getTime(),
    });
  }

  async indexOrder(orden: Record<string, unknown>): Promise<void> {
    const equipo = orden.equipment as
      | { brand?: string | null; model?: string | null; serialNumber?: string | null }
      | null
      | undefined;
    const cliente = orden.customer as
      { fullName?: string; id?: string } | null | undefined;

    await this.addDocument(INDICES.orders, {
      id: orden.id,
      orderNumber: orden.orderNumber,
      reportedProblem: orden.reportedProblem,
      diagnosis: orden.diagnosis,
      solution: orden.solution,
      status: orden.status,
      priority: orden.priority,
      serviceKind: orden.serviceKind,
      assignedToId: (orden.assignedTo as { id?: string } | null)?.id ?? null,
      customerId: cliente?.id ?? null,
      customerName: cliente?.fullName ?? null,
      equipmentLabel: equipo
        ? [equipo.brand, equipo.model].filter(Boolean).join(' ')
        : null,
      serialNumber: equipo?.serialNumber ?? null,
      receivedAt:
        orden.receivedAt instanceof Date ? orden.receivedAt.getTime() : undefined,
    });
  }

  async indexInventoryItem(articulo: {
    id: string;
    sku: string;
    name: string;
    barcode?: string | null;
    brand?: string | null;
    model?: string | null;
    description?: string | null;
    condition: string;
    categoryId?: string | null;
    isActive: boolean;
    stockQty: number;
  }): Promise<void> {
    await this.addDocument(INDICES.inventory, {
      id: articulo.id,
      sku: articulo.sku,
      name: articulo.name,
      barcode: articulo.barcode,
      brand: articulo.brand,
      model: articulo.model,
      description: articulo.description,
      condition: articulo.condition,
      categoryId: articulo.categoryId,
      isActive: articulo.isActive,
      stockQty: articulo.stockQty,
    });
  }

  async removeCustomer(id: string): Promise<void> {
    await this.deleteDocument(INDICES.customers, id);
  }

  async removeOrder(id: string): Promise<void> {
    await this.deleteDocument(INDICES.orders, id);
  }

  async removeInventoryItem(id: string): Promise<void> {
    await this.deleteDocument(INDICES.inventory, id);
  }

  /**
   * Vacía los tres índices. Se usa tras una limpieza de datos: si no,
   * el buscador seguiría ofreciendo clientes y órdenes que ya no
   * existen. Como el resto, no lanza.
   */
  async clearAll(): Promise<void> {
    if (!this.isAvailable() || !this.client) return;

    for (const indice of Object.values(INDICES)) {
      try {
        await this.client.index(indice).deleteAllDocuments();
      } catch (error) {
        this.logger.warn(
          `No se pudo vaciar el índice "${indice}": ${
            error instanceof Error ? error.message : error
          }`,
        );
      }
    }
  }

  // ==================================================================
  //  Consulta
  // ==================================================================

  /**
   * Búsqueda global en clientes, órdenes e inventario. Si Meilisearch no
   * está disponible, responde con una búsqueda equivalente sobre
   * PostgreSQL para que la función siga existiendo.
   */
  async searchGlobal(term: string, limit = 5) {
    if (!term || term.trim().length < 2) {
      return { customers: [], orders: [], inventory: [], engine: 'none' as const };
    }

    const texto = term.trim();

    if (this.isAvailable() && this.client) {
      try {
        const [clientes, ordenes, articulos] = await Promise.all([
          this.client.index(INDICES.customers).search(texto, { limit }),
          this.client.index(INDICES.orders).search(texto, { limit }),
          this.client.index(INDICES.inventory).search(texto, { limit }),
        ]);

        return {
          customers: clientes.hits,
          orders: ordenes.hits,
          inventory: articulos.hits,
          engine: 'meilisearch' as const,
        };
      } catch (error) {
        this.available = false;
        this.logger.warn(
          `Meilisearch falló durante la búsqueda; se usa PostgreSQL. ` +
            `Detalle: ${error instanceof Error ? error.message : error}`,
        );
      }
    }

    return {
      ...(await this.searchWithPostgres(texto, limit)),
      engine: 'postgres' as const,
    };
  }

  /** Alternativa sobre PostgreSQL cuando Meilisearch no está. */
  private async searchWithPostgres(texto: string, limit: number) {
    const contiene = { contains: texto, mode: 'insensitive' as const };

    const [clientes, ordenes, articulos] = await this.prisma.$transaction([
      this.prisma.customer.findMany({
        where: {
          deletedAt: null,
          OR: [
            { fullName: contiene },
            { companyName: contiene },
            { code: contiene },
            { documentId: contiene },
            { phone: { contains: texto } },
          ],
        },
        select: { id: true, code: true, fullName: true, phone: true, type: true },
        take: limit,
      }),
      this.prisma.serviceOrder.findMany({
        where: {
          deletedAt: null,
          OR: [
            { orderNumber: contiene },
            { reportedProblem: contiene },
            { diagnosis: contiene },
            { solution: contiene },
            { customer: { fullName: contiene } },
          ],
        },
        select: {
          id: true,
          orderNumber: true,
          status: true,
          reportedProblem: true,
          customer: { select: { fullName: true } },
        },
        take: limit,
      }),
      this.prisma.inventoryItem.findMany({
        where: {
          deletedAt: null,
          OR: [
            { name: contiene },
            { sku: contiene },
            { barcode: contiene },
            { brand: contiene },
          ],
        },
        select: {
          id: true,
          sku: true,
          name: true,
          condition: true,
          stockQty: true,
        },
        take: limit,
      }),
    ]);

    return { customers: clientes, orders: ordenes, inventory: articulos };
  }

  // ==================================================================
  //  Reindexado completo
  // ==================================================================

  /** Vuelve a indexar todo. Útil tras una importación o un cambio de esquema. */
  async reindexAll(): Promise<{ customers: number; orders: number; inventory: number }> {
    if (!this.isAvailable()) {
      this.logger.warn('No se puede reindexar: Meilisearch no está disponible');
      return { customers: 0, orders: 0, inventory: 0 };
    }

    const clientes = await this.prisma.customer.findMany({ where: { deletedAt: null } });
    for (const c of clientes) await this.indexCustomer(c);

    const articulos = await this.prisma.inventoryItem.findMany({
      where: { deletedAt: null },
    });
    for (const a of articulos) await this.indexInventoryItem(a);

    const ordenes = await this.prisma.serviceOrder.findMany({
      where: { deletedAt: null },
      include: {
        customer: { select: { id: true, fullName: true } },
        equipment: { select: { brand: true, model: true, serialNumber: true } },
        assignedTo: { select: { id: true } },
      },
    });
    for (const o of ordenes)
      await this.indexOrder(o as unknown as Record<string, unknown>);

    this.logger.log(
      `Reindexado completo: ${clientes.length} clientes, ${ordenes.length} órdenes, ` +
        `${articulos.length} artículos`,
    );

    return {
      customers: clientes.length,
      orders: ordenes.length,
      inventory: articulos.length,
    };
  }

  // ==================================================================
  //  Internos
  // ==================================================================

  private async addDocument(
    indice: string,
    documento: Record<string, unknown>,
  ): Promise<void> {
    if (!this.isAvailable() || !this.client) return;

    try {
      await (this.client.index(indice) as Index).addDocuments([documento]);
    } catch (error) {
      // Nunca propagar: el dato ya está guardado en PostgreSQL, que es la
      // fuente de verdad. El índice se puede reconstruir después.
      this.logger.warn(
        `No se pudo indexar en "${indice}": ${
          error instanceof Error ? error.message : error
        }`,
      );
    }
  }

  private async deleteDocument(indice: string, id: string): Promise<void> {
    if (!this.isAvailable() || !this.client) return;

    try {
      await this.client.index(indice).deleteDocument(id);
    } catch (error) {
      this.logger.warn(
        `No se pudo quitar del índice "${indice}": ${
          error instanceof Error ? error.message : error
        }`,
      );
    }
  }
}
