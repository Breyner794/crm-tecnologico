import { Injectable, Logger } from '@nestjs/common';
import { Prisma, UserRole } from '@prisma/client';

import { PrismaService } from '../../prisma/prisma.service';
import { PaginatedResult } from '../../common/dto/pagination.dto';
import { QueryAuditDto } from './dto/query-audit.dto';

export interface AuditEntry {
  action: string;
  entity: string;
  entityId?: string;
  summary?: string;
  before?: unknown;
  after?: unknown;
  actorId?: string;
  actorEmail?: string;
  actorRole?: UserRole | string;
  ipAddress?: string;
  userAgent?: string;
  requestId?: string;
}

/** Campos que nunca se copian a la bitácora, vengan de donde vengan. */
const CAMPOS_SENSIBLES = new Set([
  'password',
  'passwordHash',
  'currentPassword',
  'newPassword',
  'confirmPassword',
  'code',
  'codeHash',
  'token',
  'tokenHash',
  'accessToken',
  'refreshToken',
  'accessCredentials',
  'sharedLogin',
  'signatureUrl',
]);

/**
 * Bitácora de actividad: quién hizo qué, sobre qué registro y con qué
 * valores. La tabla es de solo inserción — no se expone ninguna
 * operación de modificación ni de borrado, ni siquiera al administrador.
 */
@Injectable()
export class AuditService {
  private readonly logger = new Logger(AuditService.name);

  constructor(private readonly prisma: PrismaService) {}

  /**
   * Registra una entrada. Nunca lanza: un fallo al auditar no debe
   * tumbar la operación que el usuario acaba de completar, pero sí
   * queda constancia en el log del proceso.
   */
  async record(entry: AuditEntry): Promise<void> {
    try {
      const before = this.sanitize(entry.before);
      const after = this.sanitize(entry.after);

      await this.prisma.auditLog.create({
        data: {
          action: entry.action,
          entity: entry.entity,
          entityId: entry.entityId,
          summary: entry.summary ?? this.describe(entry),
          before: before as Prisma.InputJsonValue,
          after: after as Prisma.InputJsonValue,
          changedFields: this.diffKeys(before, after),
          actorId: entry.actorId,
          actorEmail: entry.actorEmail,
          actorRole: entry.actorRole ? String(entry.actorRole) : undefined,
          ipAddress: entry.ipAddress,
          userAgent: entry.userAgent?.slice(0, 500),
          requestId: entry.requestId,
        },
      });
    } catch (error) {
      this.logger.error(
        `No se pudo registrar en auditoría (${entry.action} sobre ${entry.entity}): ` +
          `${error instanceof Error ? error.message : error}`,
      );
    }
  }

  // ------------------------------------------------------------------
  //  Consulta
  // ------------------------------------------------------------------

  async findAll(query: QueryAuditDto): Promise<PaginatedResult<unknown>> {
    const where: Prisma.AuditLogWhereInput = {};

    if (query.actorId) where.actorId = query.actorId;
    if (query.entity) where.entity = query.entity;
    if (query.entityId) where.entityId = query.entityId;
    if (query.action) where.action = { contains: query.action, mode: 'insensitive' };

    if (query.from || query.to) {
      where.createdAt = {
        ...(query.from ? { gte: new Date(query.from) } : {}),
        ...(query.to ? { lte: this.endOfDay(query.to) } : {}),
      };
    }

    if (query.search) {
      where.OR = [
        { summary: { contains: query.search, mode: 'insensitive' } },
        { actorEmail: { contains: query.search, mode: 'insensitive' } },
        { action: { contains: query.search, mode: 'insensitive' } },
        { entityId: { contains: query.search, mode: 'insensitive' } },
      ];
    }

    const [data, total] = await this.prisma.$transaction([
      this.prisma.auditLog.findMany({
        where,
        skip: query.skip,
        take: query.take,
        orderBy: query.buildOrderBy(
          ['createdAt', 'action', 'entity'] as const,
          'createdAt',
        ),
        include: {
          actor: { select: { id: true, fullName: true, email: true, role: true } },
        },
      }),
      this.prisma.auditLog.count({ where }),
    ]);

    return new PaginatedResult(data, total, query.page, query.limit);
  }

  /** Historial completo de un registro concreto, para la ficha de detalle. */
  async findByEntity(entity: string, entityId: string) {
    return this.prisma.auditLog.findMany({
      where: { entity, entityId },
      orderBy: { createdAt: 'desc' },
      include: {
        actor: { select: { id: true, fullName: true, email: true, role: true } },
      },
      take: 200,
    });
  }

  /** Entidades y acciones existentes, para poblar los filtros de la interfaz. */
  async getFilterOptions() {
    // `Promise.all` en lugar de `$transaction`: son lecturas para poblar
    // filtros, no necesitan una instantánea atómica — y la forma de tupla
    // de `$transaction` degrada los tipos de los agregados de Prisma.
    const [entidades, acciones] = await Promise.all([
      // `orderBy` es obligatorio en los agrupados de Prisma, aunque el
      // orden definitivo se calcule después por número de ocurrencias.
      this.prisma.auditLog.groupBy({
        by: ['entity'],
        _count: { entity: true },
        orderBy: { entity: 'asc' },
      }),
      this.prisma.auditLog.groupBy({
        by: ['action'],
        _count: { action: true },
        orderBy: { action: 'asc' },
      }),
    ]);

    return {
      entities: entidades
        .map((e) => ({ value: e.entity, count: e._count.entity }))
        .sort((a, b) => b.count - a.count),
      actions: acciones
        .map((a) => ({ value: a.action, count: a._count.action }))
        .sort((a, b) => b.count - a.count),
    };
  }

  // ------------------------------------------------------------------
  //  Internos
  // ------------------------------------------------------------------

  /** Copia el objeto reemplazando los campos sensibles por una marca. */
  private sanitize(value: unknown, depth = 0): unknown {
    if (value === null || value === undefined) return undefined;
    // Cota de profundidad: evita que una relación anidada infle la fila.
    if (depth > 4) return '[omitido: demasiado anidado]';

    if (Array.isArray(value)) {
      return value.slice(0, 50).map((v) => this.sanitize(v, depth + 1));
    }

    if (value instanceof Date) return value.toISOString();

    if (typeof value === 'object') {
      // Los Decimal de Prisma se guardan como texto para no perder precisión.
      if (value instanceof Prisma.Decimal) return value.toFixed(2);

      const limpio: Record<string, unknown> = {};
      for (const [clave, v] of Object.entries(value as Record<string, unknown>)) {
        limpio[clave] = CAMPOS_SENSIBLES.has(clave)
          ? '[oculto]'
          : this.sanitize(v, depth + 1);
      }
      return limpio;
    }

    return value;
  }

  /** Claves cuyo valor cambió entre el antes y el después. */
  private diffKeys(before: unknown, after: unknown): string[] {
    if (!before || !after || typeof before !== 'object' || typeof after !== 'object') {
      return [];
    }

    const a = before as Record<string, unknown>;
    const b = after as Record<string, unknown>;

    return Object.keys(b).filter((clave) => {
      if (!(clave in a)) return true;
      return JSON.stringify(a[clave]) !== JSON.stringify(b[clave]);
    });
  }

  /** Resumen legible por defecto cuando el decorador no aporta uno. */
  private describe(entry: AuditEntry): string {
    const quien = entry.actorEmail ?? 'el sistema';
    const que = entry.entityId ? `${entry.entity} ${entry.entityId}` : entry.entity;
    return `${quien} ejecutó ${entry.action} sobre ${que}`;
  }

  private endOfDay(value: string): Date {
    const fecha = new Date(value);
    // Si llega solo la fecha (sin hora), se incluye el día completo.
    if (/^\d{4}-\d{2}-\d{2}$/.test(value)) fecha.setHours(23, 59, 59, 999);
    return fecha;
  }
}
