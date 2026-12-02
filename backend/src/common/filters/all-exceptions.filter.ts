import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Injectable,
  Logger,
} from '@nestjs/common';
import { HttpAdapterHost } from '@nestjs/core';
import { LogLevel, Prisma } from '@prisma/client';
import type { Response } from 'express';

import { ErrorLogsService } from '../../modules/error-logs/error-logs.service';
import { RequestWithUser } from '../decorators';

interface ErrorResponse {
  statusCode: number;
  message: string;
  /** Detalle por campo cuando falla la validación del DTO. */
  errors?: string[];
  error: string;
  path: string;
  timestamp: string;
  requestId?: string;
  /** Solo se entrega en producción para que el usuario pueda reportarlo. */
  incidentId?: string;
}

/**
 * Único punto de salida de errores de la API.
 *
 * Traduce los códigos de Prisma a mensajes que una persona entiende,
 * oculta los detalles internos en producción y guarda en la tabla de
 * errores todo lo que sea 5xx, dejando constancia del módulo donde
 * ocurrió y a qué usuario le pasó.
 */
@Injectable()
@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger(AllExceptionsFilter.name);

  constructor(
    private readonly httpAdapterHost: HttpAdapterHost,
    private readonly errorLogs: ErrorLogsService,
  ) {}

  async catch(exception: unknown, host: ArgumentsHost): Promise<void> {
    const ctx = host.switchToHttp();
    const request = ctx.getRequest<RequestWithUser>();
    const response = ctx.getResponse<Response>();
    const isProduction = process.env.NODE_ENV === 'production';

    const { status, message, errors, errorName, isExpected } = this.translate(exception);

    const body: ErrorResponse = {
      statusCode: status,
      message,
      error: errorName,
      path: request?.url ?? 'desconocida',
      timestamp: new Date().toISOString(),
      requestId: (request?.headers?.['x-request-id'] as string) || undefined,
    };

    if (errors?.length) body.errors = errors;

    // Los 5xx y los fallos de infraestructura se persisten para la
    // pantalla de registro de errores.
    if (status >= HttpStatus.INTERNAL_SERVER_ERROR || !isExpected) {
      const incidentId = await this.persist(exception, request, status, message);
      if (incidentId) body.incidentId = incidentId;

      this.logger.error(
        `${request?.method ?? '?'} ${request?.url ?? '?'} → ${status}: ${message}`,
        exception instanceof Error ? exception.stack : undefined,
      );

      if (isProduction) {
        // No filtrar nombres de tablas, columnas ni rutas internas.
        body.message =
          'Ocurrió un error interno. El equipo técnico ya fue notificado. ' +
          (incidentId ? `Referencia del incidente: ${incidentId}` : '');
        delete body.errors;
      }
    }

    this.httpAdapterHost.httpAdapter.reply(response, body, status);
  }

  // ------------------------------------------------------------------

  private translate(exception: unknown): {
    status: number;
    message: string;
    errors?: string[];
    errorName: string;
    /** false cuando el error no estaba previsto y conviene guardarlo. */
    isExpected: boolean;
  } {
    // --- Excepciones propias de Nest (incluye las de validación) ---
    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      const payload = exception.getResponse();

      if (typeof payload === 'object' && payload !== null) {
        const obj = payload as Record<string, unknown>;
        const raw = obj.message;
        const lista = Array.isArray(raw) ? raw.map(String) : undefined;

        return {
          status,
          message: lista
            ? 'Hay datos inválidos en la solicitud'
            : String(raw ?? exception.message),
          errors: lista,
          errorName: String(obj.error ?? exception.name),
          isExpected: true,
        };
      }

      return {
        status,
        message: String(payload),
        errorName: exception.name,
        isExpected: true,
      };
    }

    // --- Errores conocidos de Prisma ---
    if (exception instanceof Prisma.PrismaClientKnownRequestError) {
      return { ...this.translatePrisma(exception), isExpected: true };
    }

    if (exception instanceof Prisma.PrismaClientValidationError) {
      return {
        status: HttpStatus.BAD_REQUEST,
        message: 'La consulta a la base de datos recibió datos con un formato inválido',
        errorName: 'PrismaValidationError',
        isExpected: true,
      };
    }

    // --- La base de datos no responde: esto es crítico ---
    if (exception instanceof Prisma.PrismaClientInitializationError) {
      return {
        status: HttpStatus.SERVICE_UNAVAILABLE,
        message:
          'No hay conexión con la base de datos. Reintenta en unos momentos; ' +
          'si persiste, avisa al administrador.',
        errorName: 'DatabaseUnavailable',
        isExpected: false,
      };
    }

    if (exception instanceof Prisma.PrismaClientRustPanicError) {
      return {
        status: HttpStatus.INTERNAL_SERVER_ERROR,
        message: 'El motor de base de datos falló de forma inesperada',
        errorName: 'DatabaseEnginePanic',
        isExpected: false,
      };
    }

    // --- Cualquier otra cosa ---
    return {
      status: HttpStatus.INTERNAL_SERVER_ERROR,
      message:
        exception instanceof Error ? exception.message : 'Error interno no identificado',
      errorName: exception instanceof Error ? exception.name : 'UnknownError',
      isExpected: false,
    };
  }

  /** Códigos de Prisma a lenguaje del negocio. */
  private translatePrisma(e: Prisma.PrismaClientKnownRequestError): {
    status: number;
    message: string;
    errors?: string[];
    errorName: string;
  } {
    const campos = (e.meta?.target as string[] | undefined) ?? [];
    const listaCampos = campos.length ? campos.join(', ') : 'uno de los campos';

    switch (e.code) {
      case 'P2002':
        return {
          status: HttpStatus.CONFLICT,
          message: `Ya existe un registro con el mismo valor en ${listaCampos}`,
          errors: campos,
          errorName: 'DuplicateRecord',
        };

      case 'P2003':
      case 'P2014':
        return {
          status: HttpStatus.CONFLICT,
          message:
            'La operación rompe una relación existente. Revisa que el registro ' +
            'no esté siendo usado por órdenes, ventas o movimientos de inventario.',
          errorName: 'RelationConflict',
        };

      case 'P2025':
        return {
          status: HttpStatus.NOT_FOUND,
          message: 'El registro solicitado no existe o fue eliminado',
          errorName: 'RecordNotFound',
        };

      case 'P2000':
        return {
          status: HttpStatus.BAD_REQUEST,
          message: `El valor enviado en ${listaCampos} excede la longitud permitida`,
          errorName: 'ValueTooLong',
        };

      case 'P2011':
        return {
          status: HttpStatus.BAD_REQUEST,
          message: `El campo ${listaCampos} es obligatorio`,
          errorName: 'NullConstraint',
        };

      case 'P2034':
        return {
          status: HttpStatus.CONFLICT,
          message:
            'Otra operación modificó los mismos datos al mismo tiempo. Vuelve a intentarlo.',
          errorName: 'TransactionConflict',
        };

      default:
        return {
          status: HttpStatus.INTERNAL_SERVER_ERROR,
          message: `Error de base de datos (${e.code})`,
          errorName: 'DatabaseError',
        };
    }
  }

  /** Guarda el incidente y devuelve su identificador corto. */
  private async persist(
    exception: unknown,
    request: RequestWithUser | undefined,
    status: number,
    message: string,
  ): Promise<string | undefined> {
    try {
      const esCritico =
        exception instanceof Prisma.PrismaClientInitializationError ||
        exception instanceof Prisma.PrismaClientRustPanicError ||
        status === HttpStatus.SERVICE_UNAVAILABLE;

      const registro = await this.errorLogs.record({
        level: esCritico ? LogLevel.CRITICAL : LogLevel.ERROR,
        module: this.inferModule(request?.url),
        message,
        stack: exception instanceof Error ? exception.stack : undefined,
        code: this.extractCode(exception),
        userId: request?.user?.id,
        userEmail: request?.user?.email,
        path: request?.url,
        method: request?.method,
        statusCode: status,
        requestId: (request?.headers?.['x-request-id'] as string) || undefined,
        ipAddress: request?.ip,
        context: {
          params: request?.params,
          query: request?.query,
          body: this.sanitize(request?.body),
        },
      });

      return registro?.id?.slice(0, 8);
    } catch (persistError) {
      // Si no se puede escribir el error (base caída), al menos queda en
      // el log del proceso. Nunca enmascarar el error original.
      this.logger.error(
        `No se pudo guardar el registro de error: ${
          persistError instanceof Error ? persistError.message : persistError
        }`,
      );
      return undefined;
    }
  }

  /** Deduce el módulo a partir de la ruta: /api/v1/ordenes/... → ordenes */
  private inferModule(url?: string): string {
    if (!url) return 'desconocido';
    const partes = url.split('?')[0].split('/').filter(Boolean);
    // Salta el prefijo de la API y la versión.
    const sinPrefijo = partes.filter((p) => p !== 'api' && !/^v\d+$/.test(p));
    return sinPrefijo[0] ?? 'raiz';
  }

  private extractCode(exception: unknown): string | undefined {
    if (exception instanceof Prisma.PrismaClientKnownRequestError) return exception.code;
    if (exception instanceof Prisma.PrismaClientInitializationError) {
      return exception.errorCode ?? 'DB_INIT';
    }
    if (exception && typeof exception === 'object' && 'code' in exception) {
      return String((exception as { code: unknown }).code);
    }
    return undefined;
  }

  /** Nunca guardar credenciales ni códigos en el contexto del error. */
  private sanitize(body: unknown): unknown {
    if (!body || typeof body !== 'object') return body;

    const ocultar = new Set([
      'password',
      'currentPassword',
      'newPassword',
      'confirmPassword',
      'passwordHash',
      'code',
      'token',
      'refreshToken',
      'accessToken',
      'accessCredentials',
      'sharedLogin',
      'authorization',
    ]);

    const limpio: Record<string, unknown> = {};
    for (const [clave, valor] of Object.entries(body as Record<string, unknown>)) {
      limpio[clave] = ocultar.has(clave) ? '[oculto]' : valor;
    }
    return limpio;
  }
}
