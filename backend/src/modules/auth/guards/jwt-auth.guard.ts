import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';

import { IS_PUBLIC_KEY, RequestWithUser } from '../../../common/decorators';
import { PrismaService } from '../../../prisma/prisma.service';
import { TokenService } from '../token.service';

/**
 * Guard global de autenticación.
 *
 * Toda ruta exige token salvo las marcadas con `@Public()`. Además de
 * verificar la firma, comprueba contra la base de datos que la cuenta
 * siga activa y que la versión de token coincida: así, desactivar un
 * usuario o cambiarle la contraseña invalida sus tokens al instante en
 * lugar de esperar a que expiren.
 */
@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly tokens: TokenService,
    private readonly prisma: PrismaService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;

    const request = context.switchToHttp().getRequest<RequestWithUser>();
    const token = this.extractToken(request);

    if (!token) {
      throw new UnauthorizedException(
        'Esta operación requiere iniciar sesión',
      );
    }

    const payload = await this.tokens.verifyAccessToken(token);

    const user = await this.prisma.user.findUnique({
      where: { id: payload.sub },
      select: {
        id: true,
        email: true,
        fullName: true,
        role: true,
        isActive: true,
        deletedAt: true,
        tokenVersion: true,
        emailVerifiedAt: true,
      },
    });

    if (!user || user.deletedAt) {
      throw new UnauthorizedException('La cuenta asociada a la sesión no existe');
    }

    if (!user.isActive) {
      throw new UnauthorizedException('Tu cuenta fue desactivada');
    }

    if (!user.emailVerifiedAt) {
      throw new UnauthorizedException('Debes confirmar tu correo para continuar');
    }

    // El token se emitió antes de un cambio de contraseña o de un cierre
    // forzado de sesiones.
    if (user.tokenVersion !== payload.tv) {
      throw new UnauthorizedException(
        'Tus credenciales cambiaron. Inicia sesión de nuevo.',
      );
    }

    request.user = {
      id: user.id,
      email: user.email,
      fullName: user.fullName,
      role: user.role,
      tokenVersion: user.tokenVersion,
    };

    return true;
  }

  /** Acepta `Authorization: Bearer <token>` y, si no, la cookie de sesión. */
  private extractToken(request: RequestWithUser): string | undefined {
    const header = request.headers?.authorization;

    if (header) {
      const [esquema, valor] = header.split(' ');
      if (esquema?.toLowerCase() === 'bearer' && valor) return valor.trim();
    }

    const cookies = (request as unknown as { cookies?: Record<string, string> }).cookies;
    return cookies?.access_token;
  }
}
