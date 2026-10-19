import { SetMetadata, createParamDecorator, ExecutionContext } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import type { Request } from 'express';

// ---------------------------------------------------------------------
//  Identidad del solicitante
// ---------------------------------------------------------------------

export interface AuthenticatedUser {
  id: string;
  email: string;
  fullName: string;
  role: UserRole;
  tokenVersion: number;
}

export interface RequestWithUser extends Request {
  user?: AuthenticatedUser;
  requestId?: string;
}

/** Inyecta el usuario autenticado, o una de sus propiedades. */
export const CurrentUser = createParamDecorator(
  (data: keyof AuthenticatedUser | undefined, ctx: ExecutionContext) => {
    const request = ctx.switchToHttp().getRequest<RequestWithUser>();
    const user = request.user;
    if (!user) return undefined;
    return data ? user[data] : user;
  },
);

// ---------------------------------------------------------------------
//  Control de acceso
// ---------------------------------------------------------------------

export const IS_PUBLIC_KEY = 'isPublic';
/**
 * Marca una ruta accesible sin token. Se usa solo en login, recuperación
 * de contraseña, salud del servicio y el seguimiento público del cliente.
 */
export const Public = () => SetMetadata(IS_PUBLIC_KEY, true);

export const ROLES_KEY = 'roles';
/**
 * Restringe la ruta a los roles indicados. Sin este decorador, cualquier
 * usuario autenticado (técnico incluido) puede entrar, así que las rutas
 * administrativas deben declararlo siempre.
 */
export const Roles = (...roles: UserRole[]) => SetMetadata(ROLES_KEY, roles);

/** Atajo legible para rutas exclusivas del administrador. */
export const AdminOnly = () => SetMetadata(ROLES_KEY, [UserRole.ADMIN]);

// ---------------------------------------------------------------------
//  Auditoría
// ---------------------------------------------------------------------

export const AUDIT_KEY = 'audit';

export interface AuditMetadata {
  /** Verbo del dominio: `order.status_changed`, `inventory.price_updated`. */
  action: string;
  /** Entidad afectada tal como se guarda en el registro. */
  entity: string;
  /** De dónde sacar el id de la entidad en la petición. */
  entityIdFrom?: 'params' | 'body' | 'result';
  /** Nombre del campo que contiene el id. Por defecto `id`. */
  entityIdField?: string;
  /** Texto corto para la pantalla de auditoría. */
  summary?: string;
}

/**
 * Registra automáticamente la acción en la bitácora cuando el método
 * termina sin error. Lo sensible (contraseñas, códigos) se enmascara
 * en el interceptor antes de guardarse.
 */
export const Audit = (metadata: AuditMetadata) => SetMetadata(AUDIT_KEY, metadata);
