import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { UserRole } from '@prisma/client';

import { IS_PUBLIC_KEY, ROLES_KEY, RequestWithUser } from '../decorators';

/**
 * Valida el rol después de que JwtAuthGuard haya identificado al usuario.
 *
 * Regla del proyecto: el técnico solo llega a órdenes y a documentación.
 * Cualquier otra ruta debe declarar `@AdminOnly()`; si no lo declara, se
 * asume accesible para todo el personal autenticado, por lo que las
 * secciones administrativas lo marcan explícitamente.
 */
@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;

    const required = this.reflector.getAllAndOverride<UserRole[]>(ROLES_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!required || required.length === 0) return true;

    const request = context.switchToHttp().getRequest<RequestWithUser>();
    const user = request.user;

    if (!user) {
      throw new ForbiddenException('No hay una sesión válida para esta operación');
    }

    if (!required.includes(user.role)) {
      throw new ForbiddenException(
        'Tu rol no tiene permiso para esta sección. Si crees que es un error, ' +
          'pídele a un administrador que revise tus accesos.',
      );
    }

    return true;
  }
}
