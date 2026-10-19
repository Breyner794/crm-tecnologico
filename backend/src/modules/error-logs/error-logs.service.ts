import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { ErrorLog, LogLevel, Prisma } from '@prisma/client';
import { createHash } from 'node:crypto';

import { PrismaService } from '../../prisma/prisma.service';
import { PaginatedResult } from '../../common/dto/pagination.dto';
import { MailService } from '../mail/mail.service';
import { QueryErrorLogsDto } from './dto/query-error-logs.dto';
import { ResolveErrorDto } from './dto/resolve-error.dto';

export interface RecordErrorInput {
  level?: LogLevel;
  /** Módulo donde ocurrió: orders, inventory, auth, database… */
  module: string;
  message: string;
  stack?: string;
  code?: string;
  userId?: string;
  userEmail?: string;
  path?: string;
  method?: string;
  statusCode?: number;
  requestId?: string;
  ipAddress?: string;
  context?: unknown;
}

/**
 * Captura de errores críticos: caídas de base de datos, fallos del
 * servidor y excepciones desconocidas, con el módulo donde ocurrió y
 * a qué usuario le pasó.
 *
 * Las ocurrencias idénticas se agrupan por huella en lugar de llenar la
 * tabla con miles de filas iguales, y los errores críticos disparan un
 * correo al administrador (como máximo uno por huella cada 15 minutos,
 * para no convertir una caída en una tormenta de notificaciones).
 */
@Injectable()
export class ErrorLogsService {
  private readonly logger = new Logger(ErrorLogsService.name);

  /** Última notificación enviada por huella, para no repetir avisos. */
  private readonly ultimoAviso = new Map<string, number>();
  private static readonly MINUTOS_ENTRE_AVISOS = 15;

  constructor(
    private readonly prisma: PrismaService,
    private readonly mail: MailService,
  ) {}

  // ------------------------------------------------------------------
  //  Escritura
  // ------------------------------------------------------------------

  async record(input: RecordErrorInput): Promise<ErrorLog | null> {
    const level = input.level ?? LogLevel.ERROR;
    const fingerprint = this.fingerprint(input);

    try {
      // ¿Ya se vio este mismo error sin resolver? Entonces se cuenta.
      const existente = await this.prisma.errorLog.findFirst({
        where: { fingerprint, resolvedAt: null },
        orderBy: { createdAt: 'desc' },
      });

      let registro: ErrorLog;

      if (existente) {
        registro = await this.prisma.errorLog.update({
          where: { id: existente.id },
          data: {
            occurrences: { increment: 1 },
            lastSeenAt: new Date(),
            // Se conserva el primer stack, pero se refresca el contexto
            // con la ocurrencia más reciente.
            context: this.toJson(input.context),
            userId: input.userId ?? existente.userId,
            userEmail: input.userEmail ?? existente.userEmail,
          },
        });
      } else {
        registro = await this.prisma.errorLog.create({
          data: {
            level,
            module: input.module,
            message: input.message.slice(0, 2000),
            stack: input.stack?.slice(0, 10000),
            code: input.code,
            userId: input.userId,
            userEmail: input.userEmail,
            path: input.path,
            method: input.method,
            statusCode: input.statusCode,
            requestId: input.requestId,
            ipAddress: input.ipAddress,
            context: this.toJson(input.context),
            fingerprint,
          },
        });
      }

      if (level === LogLevel.CRITICAL) {
        void this.notifyAdmin(registro, fingerprint);
      }

      return registro;
    } catch (error) {
      // Caso límite: la propia base de datos está caída, así que no se
      // puede guardar el error de que la base está caída. Queda en el
      // log del proceso, que es lo único disponible en ese momento.
      this.logger.error(
        `No se pudo persistir el error [${input.module}] "${input.message}". ` +
          `Causa: ${error instanceof Error ? error.message : error}`,
      );
      return null;
    }
  }

  /** Atajo para que los servicios de dominio reporten fallos propios. */
  async recordCritical(
    module: string,
    message: string,
    error?: unknown,
    extra?: Partial<RecordErrorInput>,
  ): Promise<void> {
    await this.record({
      ...extra,
      level: LogLevel.CRITICAL,
      module,
      message,
      stack: error instanceof Error ? error.stack : undefined,
      code: error && typeof error === 'object' && 'code' in error
        ? String((error as { code: unknown }).code)
        : undefined,
    });
  }

  // ------------------------------------------------------------------
  //  Consulta
  // ------------------------------------------------------------------

  async findAll(query: QueryErrorLogsDto): Promise<PaginatedResult<unknown>> {
    const where: Prisma.ErrorLogWhereInput = {};

    if (query.level) where.level = query.level;
    if (query.module) where.module = query.module;
    if (query.userId) where.userId = query.userId;

    if (query.onlyUnresolved) where.resolvedAt = null;
    else if (query.onlyResolved) where.resolvedAt = { not: null };

    if (query.from || query.to) {
      where.createdAt = {
        ...(query.from ? { gte: new Date(query.from) } : {}),
        ...(query.to ? { lte: this.endOfDay(query.to) } : {}),
      };
    }

    if (query.search) {
      where.OR = [
        { message: { contains: query.search, mode: 'insensitive' } },
        { code: { contains: query.search, mode: 'insensitive' } },
        { path: { contains: query.search, mode: 'insensitive' } },
        { userEmail: { contains: query.search, mode: 'insensitive' } },
      ];
    }

    const [data, total] = await this.prisma.$transaction([
      this.prisma.errorLog.findMany({
        where,
        skip: query.skip,
        take: query.take,
        orderBy: query.buildOrderBy(
          ['createdAt', 'lastSeenAt', 'occurrences', 'level'] as const,
          'lastSeenAt',
        ),
        include: { user: { select: { id: true, fullName: true, email: true } } },
      }),
      this.prisma.errorLog.count({ where }),
    ]);

    return new PaginatedResult(data, total, query.page, query.limit);
  }

  async findOne(id: string) {
    const registro = await this.prisma.errorLog.findUnique({
      where: { id },
      include: { user: { select: { id: true, fullName: true, email: true, role: true } } },
    });

    if (!registro) throw new NotFoundException('El registro de error no existe');
    return registro;
  }

  /** Marca el error como atendido y guarda qué se hizo. */
  async resolve(id: string, dto: ResolveErrorDto, resolvedBy: string) {
    await this.findOne(id);

    return this.prisma.errorLog.update({
      where: { id },
      data: {
        resolvedAt: new Date(),
        resolvedBy,
        resolution: dto.resolution,
      },
    });
  }

  /** Resumen para el panel: qué módulos están fallando y cuánto. */
  async getSummary(days = 7) {
    const desde = new Date();
    desde.setDate(desde.getDate() - days);

    // Lecturas independientes para el panel: en paralelo, sin transacción.
    const [porNivel, porModulo, sinResolver, criticosRecientes] =
      await Promise.all([
        this.prisma.errorLog.groupBy({
          by: ['level'],
          where: { createdAt: { gte: desde } },
          _count: { _all: true },
          _sum: { occurrences: true },
          orderBy: { level: 'asc' },
        }),
        this.prisma.errorLog.groupBy({
          by: ['module'],
          where: { createdAt: { gte: desde } },
          _count: { _all: true },
          _sum: { occurrences: true },
          orderBy: { module: 'asc' },
        }),
        this.prisma.errorLog.count({ where: { resolvedAt: null } }),
        this.prisma.errorLog.findMany({
          where: { level: LogLevel.CRITICAL, resolvedAt: null },
          orderBy: { lastSeenAt: 'desc' },
          take: 10,
          select: {
            id: true,
            module: true,
            message: true,
            occurrences: true,
            lastSeenAt: true,
            userEmail: true,
          },
        }),
      ]);

    return {
      periodDays: days,
      unresolvedTotal: sinResolver,
      byLevel: porNivel.map((n) => ({
        level: n.level,
        distinct: n._count._all,
        occurrences: n._sum.occurrences ?? 0,
      })),
      byModule: porModulo
        .map((m) => ({
          module: m.module,
          distinct: m._count._all,
          occurrences: m._sum.occurrences ?? 0,
        }))
        .sort((a, b) => b.occurrences - a.occurrences),
      recentCritical: criticosRecientes,
    };
  }

  /** Limpia errores resueltos antiguos para que la tabla no crezca sin fin. */
  async purgeResolvedOlderThan(days = 90): Promise<number> {
    const limite = new Date();
    limite.setDate(limite.getDate() - days);

    const { count } = await this.prisma.errorLog.deleteMany({
      where: { resolvedAt: { not: null, lt: limite } },
    });

    if (count > 0) this.logger.log(`Se depuraron ${count} errores resueltos antiguos`);
    return count;
  }

  // ------------------------------------------------------------------
  //  Internos
  // ------------------------------------------------------------------

  /**
   * Huella estable del error. Se normalizan identificadores y números
   * del mensaje para que "orden abc-123 no existe" y "orden def-456 no
   * existe" se agrupen como el mismo problema.
   */
  private fingerprint(input: RecordErrorInput): string {
    const normalizado = input.message
      .replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, '{uuid}')
      .replace(/\d+/g, '{n}')
      .toLowerCase()
      .slice(0, 300);

    const primeraLinea = input.stack?.split('\n')[1]?.trim() ?? '';

    return createHash('sha256')
      .update([input.module, input.code ?? '', normalizado, primeraLinea].join('|'))
      .digest('hex')
      .slice(0, 32);
  }

  /** Aviso por correo al administrador, con freno antirrepetición. */
  private async notifyAdmin(registro: ErrorLog, fingerprint: string): Promise<void> {
    const ahora = Date.now();
    const anterior = this.ultimoAviso.get(fingerprint) ?? 0;
    const ventana = ErrorLogsService.MINUTOS_ENTRE_AVISOS * 60 * 1000;

    if (ahora - anterior < ventana) return;
    this.ultimoAviso.set(fingerprint, ahora);

    try {
      await this.mail.sendCriticalErrorAlert({
        incidentId: registro.id,
        module: registro.module,
        message: registro.message,
        occurrences: registro.occurrences,
        path: registro.path ?? undefined,
        userEmail: registro.userEmail ?? undefined,
        occurredAt: registro.lastSeenAt,
      });
    } catch (error) {
      this.logger.error(
        `No se pudo avisar al administrador del error crítico ${registro.id}: ` +
          `${error instanceof Error ? error.message : error}`,
      );
    }
  }

  private toJson(value: unknown): Prisma.InputJsonValue | undefined {
    if (value === undefined || value === null) return undefined;
    try {
      // Recorte defensivo: un contexto gigante no debe reventar la fila.
      const texto = JSON.stringify(value);
      return texto.length > 20000
        ? ({ truncado: true, preview: texto.slice(0, 20000) } as Prisma.InputJsonValue)
        : (JSON.parse(texto) as Prisma.InputJsonValue);
    } catch {
      return { noSerializable: true } as Prisma.InputJsonValue;
    }
  }

  private endOfDay(value: string): Date {
    const fecha = new Date(value);
    if (/^\d{4}-\d{2}-\d{2}$/.test(value)) fecha.setHours(23, 59, 59, 999);
    return fecha;
  }
}
