import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Observable } from 'rxjs';
import { tap } from 'rxjs/operators';

import { AUDIT_KEY, AuditMetadata, RequestWithUser } from '../decorators';
import { AuditService } from '../../modules/audit/audit.service';

/**
 * Escribe la bitácora de actividad cuando el método decorado con
 * `@Audit(...)` termina correctamente.
 *
 * Solo registra lo que realmente cambió: la comparación antes/después
 * la hacen los servicios de dominio, que adjuntan el estado previo en
 * `request.auditBefore`. Si no lo hacen, queda constancia de la acción
 * con los datos de entrada saneados.
 */
@Injectable()
export class AuditInterceptor implements NestInterceptor {
  constructor(
    private readonly reflector: Reflector,
    private readonly audit: AuditService,
  ) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const metadata = this.reflector.getAllAndOverride<AuditMetadata>(AUDIT_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    if (!metadata) return next.handle();

    const request = context
      .switchToHttp()
      .getRequest<RequestWithUser & { auditBefore?: unknown }>();

    return next.handle().pipe(
      tap((result) => {
        // La bitácora nunca debe bloquear ni romper la respuesta: se
        // dispara sin esperar y los fallos se registran aparte.
        void this.audit.record({
          action: metadata.action,
          entity: metadata.entity,
          entityId: this.resolveEntityId(metadata, request, result),
          summary: metadata.summary,
          before: request.auditBefore,
          after: result,
          actorId: request.user?.id,
          actorEmail: request.user?.email,
          actorRole: request.user?.role,
          ipAddress: request.ip,
          userAgent: request.headers?.['user-agent'] as string | undefined,
          requestId: request.headers?.['x-request-id'] as string | undefined,
        });
      }),
    );
  }

  private resolveEntityId(
    metadata: AuditMetadata,
    request: RequestWithUser,
    result: unknown,
  ): string | undefined {
    const campo = metadata.entityIdField ?? 'id';
    const origen = metadata.entityIdFrom ?? 'params';

    const extraer = (fuente: unknown): string | undefined => {
      if (!fuente || typeof fuente !== 'object') return undefined;
      const valor = (fuente as Record<string, unknown>)[campo];
      return valor === undefined || valor === null ? undefined : String(valor);
    };

    switch (origen) {
      case 'params':
        return extraer(request.params) ?? extraer(result);
      case 'body':
        return extraer(request.body) ?? extraer(result);
      case 'result':
        return extraer(result) ?? extraer(request.params);
      default:
        return undefined;
    }
  }
}
