import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { User, UserRole } from '@prisma/client';
import { randomUUID } from 'node:crypto';

import { PrismaService } from '../../prisma/prisma.service';
import { CryptoService } from '../../common/services/crypto.service';

/** Contenido del token de acceso. */
export interface AccessTokenPayload {
  sub: string;
  email: string;
  name: string;
  role: UserRole;
  /** Versión de token del usuario: invalida sesiones viejas de golpe. */
  tv: number;
  /** Tipo, para que un refresh token no sirva como token de acceso. */
  typ: 'access';
}

export interface RefreshTokenPayload {
  sub: string;
  jti: string;
  tv: number;
  typ: 'refresh';
}

export interface TokenPair {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
}

/**
 * Emisión y rotación de tokens firmados.
 *
 * Decisiones deliberadas:
 * - Dos secretos distintos para acceso y refresco: un access token
 *   filtrado no permite renovar sesión.
 * - El claim `typ` impide intercambiar un tipo de token por el otro.
 * - Del refresh token solo se guarda el hash; la base de datos no
 *   contiene nada reutilizable si alguien la lee.
 * - Cada renovación rota el token y marca el anterior como reemplazado:
 *   si un token ya usado vuelve a aparecer, se revoca toda la sesión.
 */
@Injectable()
export class TokenService {
  private readonly accessSecret: string;
  private readonly refreshSecret: string;
  private readonly accessTtl: string;
  private readonly refreshTtl: string;
  private readonly issuer: string;
  private readonly audience: string;

  constructor(
    private readonly jwt: JwtService,
    private readonly config: ConfigService,
    private readonly prisma: PrismaService,
    private readonly crypto: CryptoService,
  ) {
    this.accessSecret = this.config.getOrThrow<string>('auth.accessSecret');
    this.refreshSecret = this.config.getOrThrow<string>('auth.refreshSecret');
    this.accessTtl = this.config.get<string>('auth.accessTtl', '15m');
    this.refreshTtl = this.config.get<string>('auth.refreshTtl', '7d');
    this.issuer = this.config.get<string>('auth.issuer', 'crm-tecnologico');
    this.audience = this.config.get<string>('auth.audience', 'crm-tecnologico-web');
  }

  // ------------------------------------------------------------------
  //  Emisión
  // ------------------------------------------------------------------

  async issuePair(
    user: Pick<User, 'id' | 'email' | 'fullName' | 'role' | 'tokenVersion'>,
    context?: { userAgent?: string; ipAddress?: string },
  ): Promise<TokenPair> {
    const jti = randomUUID();

    const accessPayload: AccessTokenPayload = {
      sub: user.id,
      email: user.email,
      name: user.fullName,
      role: user.role,
      tv: user.tokenVersion,
      typ: 'access',
    };

    const refreshPayload: RefreshTokenPayload = {
      sub: user.id,
      jti,
      tv: user.tokenVersion,
      typ: 'refresh',
    };

    const [accessToken, refreshToken] = await Promise.all([
      this.jwt.signAsync(accessPayload, {
        secret: this.accessSecret,
        expiresIn: this.accessTtl,
        issuer: this.issuer,
        audience: this.audience,
      }),
      this.jwt.signAsync(refreshPayload, {
        secret: this.refreshSecret,
        expiresIn: this.refreshTtl,
        issuer: this.issuer,
        audience: this.audience,
      }),
    ]);

    await this.prisma.refreshToken.create({
      data: {
        tokenHash: this.crypto.hashToken(refreshToken),
        userId: user.id,
        expiresAt: this.expiryFromTtl(this.refreshTtl),
        userAgent: context?.userAgent?.slice(0, 500),
        ipAddress: context?.ipAddress,
      },
    });

    return {
      accessToken,
      refreshToken,
      expiresIn: this.ttlToSeconds(this.accessTtl),
    };
  }

  // ------------------------------------------------------------------
  //  Verificación y rotación
  // ------------------------------------------------------------------

  async verifyAccessToken(token: string): Promise<AccessTokenPayload> {
    try {
      const payload = await this.jwt.verifyAsync<AccessTokenPayload>(token, {
        secret: this.accessSecret,
        issuer: this.issuer,
        audience: this.audience,
      });

      if (payload.typ !== 'access') {
        throw new UnauthorizedException('El token recibido no es de acceso');
      }

      return payload;
    } catch (error) {
      throw this.translateJwtError(error);
    }
  }

  /**
   * Valida el refresh token y lo rota. Si llega un token ya usado se
   * asume robo y se cierran todas las sesiones del usuario.
   */
  async rotate(
    refreshToken: string,
    context?: { userAgent?: string; ipAddress?: string },
  ): Promise<TokenPair> {
    let payload: RefreshTokenPayload;

    try {
      payload = await this.jwt.verifyAsync<RefreshTokenPayload>(refreshToken, {
        secret: this.refreshSecret,
        issuer: this.issuer,
        audience: this.audience,
      });
    } catch (error) {
      throw this.translateJwtError(error);
    }

    if (payload.typ !== 'refresh') {
      throw new UnauthorizedException('El token recibido no es de renovación');
    }

    const tokenHash = this.crypto.hashToken(refreshToken);
    const almacenado = await this.prisma.refreshToken.findUnique({
      where: { tokenHash },
    });

    if (!almacenado) {
      throw new UnauthorizedException('La sesión no existe. Inicia sesión de nuevo.');
    }

    // Reutilización de un token ya rotado: señal de que alguien tiene
    // una copia. Se corta todo acceso de ese usuario.
    if (almacenado.revokedAt) {
      await this.revokeAllForUser(payload.sub);
      throw new UnauthorizedException(
        'Se detectó un uso irregular de la sesión. Por seguridad se cerraron ' +
          'todas tus sesiones; vuelve a iniciar sesión.',
      );
    }

    if (almacenado.expiresAt < new Date()) {
      throw new UnauthorizedException('La sesión expiró. Inicia sesión de nuevo.');
    }

    const user = await this.prisma.user.findUnique({ where: { id: payload.sub } });

    if (!user || !user.isActive || user.deletedAt) {
      await this.revokeAllForUser(payload.sub);
      throw new UnauthorizedException('La cuenta está inactiva o fue eliminada');
    }

    if (user.tokenVersion !== payload.tv) {
      throw new UnauthorizedException(
        'Tus credenciales cambiaron. Inicia sesión de nuevo.',
      );
    }

    const nuevoPar = await this.issuePair(user, context);

    await this.prisma.refreshToken.update({
      where: { tokenHash },
      data: {
        revokedAt: new Date(),
        replacedById: (
          await this.prisma.refreshToken.findUnique({
            where: { tokenHash: this.crypto.hashToken(nuevoPar.refreshToken) },
            select: { id: true },
          })
        )?.id,
      },
    });

    return nuevoPar;
  }

  // ------------------------------------------------------------------
  //  Revocación
  // ------------------------------------------------------------------

  /** Cierra una sesión concreta (logout del dispositivo actual). */
  async revoke(refreshToken: string): Promise<void> {
    const tokenHash = this.crypto.hashToken(refreshToken);

    await this.prisma.refreshToken.updateMany({
      where: { tokenHash, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }

  /** Cierra todas las sesiones del usuario en todos sus dispositivos. */
  async revokeAllForUser(userId: string): Promise<number> {
    const { count } = await this.prisma.refreshToken.updateMany({
      where: { userId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    return count;
  }

  /** Sesiones activas, para que el usuario vea dónde tiene la cuenta abierta. */
  async listActiveSessions(userId: string) {
    return this.prisma.refreshToken.findMany({
      where: { userId, revokedAt: null, expiresAt: { gt: new Date() } },
      select: {
        id: true,
        userAgent: true,
        ipAddress: true,
        createdAt: true,
        expiresAt: true,
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  /** Limpieza de tokens vencidos o revocados hace tiempo. */
  async purgeExpired(olderThanDays = 30): Promise<number> {
    const limite = new Date();
    limite.setDate(limite.getDate() - olderThanDays);

    const { count } = await this.prisma.refreshToken.deleteMany({
      where: {
        OR: [{ expiresAt: { lt: new Date() } }, { revokedAt: { lt: limite } }],
      },
    });

    return count;
  }

  // ------------------------------------------------------------------
  //  Utilidades
  // ------------------------------------------------------------------

  /** '15m', '7d', '3600' → segundos. */
  ttlToSeconds(ttl: string): number {
    const match = /^(\d+)\s*([smhd])?$/.exec(ttl.trim());
    if (!match) return 900;

    const valor = Number(match[1]);
    const factores: Record<string, number> = { s: 1, m: 60, h: 3600, d: 86400 };
    return valor * (factores[match[2] ?? 's'] ?? 1);
  }

  private expiryFromTtl(ttl: string): Date {
    return new Date(Date.now() + this.ttlToSeconds(ttl) * 1000);
  }

  /** Mensajes de JWT en lenguaje claro para la interfaz. */
  private translateJwtError(error: unknown): UnauthorizedException {
    const nombre = error instanceof Error ? error.name : '';

    if (nombre === 'TokenExpiredError') {
      return new UnauthorizedException('Tu sesión expiró. Vuelve a iniciar sesión.');
    }

    if (nombre === 'JsonWebTokenError') {
      // Firma inválida: o el token fue alterado, o se firmó con otro
      // secreto. En ambos casos no se da más detalle al cliente.
      return new UnauthorizedException('La firma del token no es válida');
    }

    if (nombre === 'NotBeforeError') {
      return new UnauthorizedException('El token todavía no es válido');
    }

    return error instanceof UnauthorizedException
      ? error
      : new UnauthorizedException('No se pudo validar la sesión');
  }
}
