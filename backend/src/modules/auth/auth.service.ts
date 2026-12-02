import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { User, VerificationPurpose } from '@prisma/client';

import { PrismaService } from '../../prisma/prisma.service';
import { CryptoService } from '../../common/services/crypto.service';
import { AuditService } from '../audit/audit.service';
import { MailService } from '../mail/mail.service';
import { TokenService, TokenPair } from './token.service';
import {
  ChangePasswordDto,
  ConfirmEmailDto,
  ConfirmPasswordResetDto,
  LoginDto,
  REGLA_PASSWORD,
  MENSAJE_PASSWORD,
} from './dto/auth.dto';

interface RequestContext {
  ipAddress?: string;
  userAgent?: string;
}

/** Máximo de intentos fallidos al escribir un código antes de anularlo. */
const MAX_INTENTOS_CODIGO = 5;

/** Códigos del mismo propósito que pueden convivir vigentes. */
const MAX_CODIGOS_VIGENTES = 3;

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);
  private readonly maxLoginAttempts: number;
  private readonly lockoutMinutes: number;
  private readonly codeTtlMinutes: number;

  constructor(
    private readonly prisma: PrismaService,
    private readonly crypto: CryptoService,
    private readonly tokens: TokenService,
    private readonly mail: MailService,
    private readonly audit: AuditService,
    private readonly config: ConfigService,
  ) {
    this.maxLoginAttempts = this.config.get<number>('auth.maxLoginAttempts', 5);
    this.lockoutMinutes = this.config.get<number>('auth.lockoutMinutes', 15);
    this.codeTtlMinutes = this.config.get<number>('auth.verificationCodeTtlMinutes', 30);
  }

  // ==================================================================
  //  Inicio de sesión
  // ==================================================================

  async login(
    dto: LoginDto,
    ctx: RequestContext,
  ): Promise<TokenPair & { user: unknown }> {
    const user = await this.prisma.user.findUnique({ where: { email: dto.email } });

    // Mismo mensaje y coste aproximado exista o no la cuenta: así no se
    // puede averiguar qué correos están registrados.
    if (!user) {
      await this.crypto.hashPassword(dto.password);
      throw new UnauthorizedException('Correo o contraseña incorrectos');
    }

    if (user.deletedAt) {
      throw new UnauthorizedException('Correo o contraseña incorrectos');
    }

    // --- Bloqueo por intentos fallidos ---
    if (user.lockedUntil && user.lockedUntil > new Date()) {
      const minutos = Math.ceil((user.lockedUntil.getTime() - Date.now()) / 60000);
      throw new ForbiddenException(
        `La cuenta está bloqueada temporalmente por intentos fallidos. ` +
          `Intenta de nuevo en ${minutos} minuto${minutos === 1 ? '' : 's'}, ` +
          `o restablece tu contraseña.`,
      );
    }

    const passwordOk = await this.crypto.verifyPassword(user.passwordHash, dto.password);

    if (!passwordOk) {
      await this.registerFailedLogin(user, ctx);
      throw new UnauthorizedException('Correo o contraseña incorrectos');
    }

    // --- La cuenta debe estar activa y el correo confirmado ---
    if (!user.isActive) {
      throw new ForbiddenException(
        'Tu cuenta está desactivada. Pide a un administrador que la habilite.',
      );
    }

    if (!user.emailVerifiedAt) {
      // Solo se envía un código nuevo si no queda ninguno vigente. Antes
      // se reenviaba en cada intento, y como cada emisión anulaba la
      // anterior, el código que la persona tenía delante dejaba de
      // servir justo por haber intentado entrar.
      const yaTieneCodigo = await this.tieneCodigoVigente(
        user.id,
        VerificationPurpose.EMAIL_VERIFICATION,
      );

      if (!yaTieneCodigo) {
        await this.sendVerificationCode(user);
      }

      throw new ForbiddenException(
        yaTieneCodigo
          ? 'Debes confirmar tu correo antes de iniciar sesión. Usa el código ' +
              'que te enviamos; si no lo encuentras, pide uno nuevo desde la ' +
              'pantalla de confirmación.'
          : 'Debes confirmar tu correo antes de iniciar sesión. Te enviamos un ' +
              'código nuevo a tu bandeja de entrada.',
      );
    }

    // --- Acceso concedido ---
    const actualizado = await this.prisma.user.update({
      where: { id: user.id },
      data: {
        failedLoginAttempts: 0,
        lockedUntil: null,
        lastLoginAt: new Date(),
        lastLoginIp: ctx.ipAddress,
      },
    });

    const par = await this.tokens.issuePair(actualizado, ctx);

    await this.audit.record({
      action: 'auth.login',
      entity: 'User',
      entityId: user.id,
      summary: `${user.email} inició sesión`,
      actorId: user.id,
      actorEmail: user.email,
      actorRole: user.role,
      ipAddress: ctx.ipAddress,
      userAgent: ctx.userAgent,
    });

    return { ...par, user: this.toPublicUser(actualizado) };
  }

  /** Suma el intento fallido y bloquea al alcanzar el límite. */
  private async registerFailedLogin(user: User, ctx: RequestContext): Promise<void> {
    const intentos = user.failedLoginAttempts + 1;
    const debeBloquear = intentos >= this.maxLoginAttempts;

    await this.prisma.user.update({
      where: { id: user.id },
      data: {
        failedLoginAttempts: debeBloquear ? 0 : intentos,
        lockedUntil: debeBloquear
          ? new Date(Date.now() + this.lockoutMinutes * 60000)
          : null,
      },
    });

    if (debeBloquear) {
      this.logger.warn(
        `Cuenta ${user.email} bloqueada ${this.lockoutMinutes} min tras ` +
          `${this.maxLoginAttempts} intentos fallidos desde ${ctx.ipAddress ?? 'IP desconocida'}`,
      );

      await this.audit.record({
        action: 'auth.account_locked',
        entity: 'User',
        entityId: user.id,
        summary: `Cuenta bloqueada por ${this.maxLoginAttempts} intentos fallidos`,
        actorId: user.id,
        actorEmail: user.email,
        ipAddress: ctx.ipAddress,
        userAgent: ctx.userAgent,
      });
    }
  }

  // ==================================================================
  //  Renovación y cierre de sesión
  // ==================================================================

  async refresh(refreshToken: string, ctx: RequestContext): Promise<TokenPair> {
    if (!refreshToken) {
      throw new UnauthorizedException('No se recibió el token de renovación');
    }
    return this.tokens.rotate(refreshToken, ctx);
  }

  async logout(
    refreshToken: string | undefined,
    userId?: string,
  ): Promise<{ message: string }> {
    if (refreshToken) await this.tokens.revoke(refreshToken);

    if (userId) {
      await this.audit.record({
        action: 'auth.logout',
        entity: 'User',
        entityId: userId,
        summary: 'Cierre de sesión',
        actorId: userId,
      });
    }

    return { message: 'Sesión cerrada' };
  }

  async logoutAll(userId: string): Promise<{ message: string; sessionsClosed: number }> {
    const cerradas = await this.tokens.revokeAllForUser(userId);

    await this.audit.record({
      action: 'auth.logout_all',
      entity: 'User',
      entityId: userId,
      summary: `Se cerraron ${cerradas} sesiones`,
      actorId: userId,
    });

    return { message: 'Se cerraron todas tus sesiones', sessionsClosed: cerradas };
  }

  listSessions(userId: string) {
    return this.tokens.listActiveSessions(userId);
  }

  // ==================================================================
  //  Confirmación de correo
  // ==================================================================

  /** Genera y envía un código de confirmación. */
  async sendVerificationCode(user: User): Promise<void> {
    const code = await this.issueCode(user.id, VerificationPurpose.EMAIL_VERIFICATION);
    await this.mail.sendEmailVerification(
      { email: user.email, name: user.fullName },
      code,
    );
  }

  /**
   * Reenvío solicitado desde la pantalla de acceso. Responde igual
   * exista o no la cuenta, para no revelar correos registrados.
   */
  async requestEmailVerification(email: string): Promise<{ message: string }> {
    const user = await this.prisma.user.findUnique({ where: { email } });
    const respuesta = {
      message:
        'Si el correo corresponde a una cuenta pendiente de confirmar, ' +
        'te enviamos un código nuevo.',
    };

    if (!user || user.deletedAt || user.emailVerifiedAt) return respuesta;

    await this.sendVerificationCode(user);
    return respuesta;
  }

  async confirmEmail(
    dto: ConfirmEmailDto,
    ctx: RequestContext,
  ): Promise<{ message: string }> {
    const user = await this.prisma.user.findUnique({ where: { email: dto.email } });

    if (!user || user.deletedAt) {
      throw new BadRequestException('El código no es válido o ya venció');
    }

    if (user.emailVerifiedAt) {
      return { message: 'Tu correo ya estaba confirmado. Puedes iniciar sesión.' };
    }

    await this.consumeCode(user.id, VerificationPurpose.EMAIL_VERIFICATION, dto.code);

    await this.prisma.user.update({
      where: { id: user.id },
      data: { emailVerifiedAt: new Date(), failedLoginAttempts: 0, lockedUntil: null },
    });

    await this.audit.record({
      action: 'auth.email_verified',
      entity: 'User',
      entityId: user.id,
      summary: `${user.email} confirmó su correo`,
      actorId: user.id,
      actorEmail: user.email,
      ipAddress: ctx.ipAddress,
      userAgent: ctx.userAgent,
    });

    return { message: 'Correo confirmado. Ya puedes iniciar sesión.' };
  }

  // ==================================================================
  //  Recuperación de contraseña
  // ==================================================================

  async requestPasswordReset(
    email: string,
    ctx: RequestContext,
  ): Promise<{ message: string }> {
    const user = await this.prisma.user.findUnique({ where: { email } });

    // Respuesta uniforme: no se confirma si el correo existe.
    const respuesta = {
      message:
        'Si el correo corresponde a una cuenta, te enviamos un código para ' +
        'restablecer la contraseña.',
    };

    if (!user || user.deletedAt || !user.isActive) return respuesta;

    const code = await this.issueCode(user.id, VerificationPurpose.PASSWORD_RESET);
    await this.mail.sendPasswordReset({ email: user.email, name: user.fullName }, code);

    await this.audit.record({
      action: 'auth.password_reset_requested',
      entity: 'User',
      entityId: user.id,
      summary: `${user.email} solicitó restablecer su contraseña`,
      actorId: user.id,
      actorEmail: user.email,
      ipAddress: ctx.ipAddress,
      userAgent: ctx.userAgent,
    });

    return respuesta;
  }

  async confirmPasswordReset(
    dto: ConfirmPasswordResetDto,
    ctx: RequestContext,
  ): Promise<{ message: string }> {
    const user = await this.prisma.user.findUnique({ where: { email: dto.email } });

    if (!user || user.deletedAt) {
      throw new BadRequestException('El código no es válido o ya venció');
    }

    await this.consumeCode(user.id, VerificationPurpose.PASSWORD_RESET, dto.code);
    this.assertPasswordPolicy(dto.newPassword);

    // Reutilizar la contraseña anterior deja la cuenta igual de expuesta
    // que antes del restablecimiento.
    if (await this.crypto.verifyPassword(user.passwordHash, dto.newPassword)) {
      throw new BadRequestException(
        'La contraseña nueva debe ser distinta de la anterior',
      );
    }

    await this.prisma.user.update({
      where: { id: user.id },
      data: {
        passwordHash: await this.crypto.hashPassword(dto.newPassword),
        // Invalida todos los tokens emitidos antes del cambio.
        tokenVersion: { increment: 1 },
        failedLoginAttempts: 0,
        lockedUntil: null,
        // Si alguien restableció con el código del correo, el correo
        // quedó demostrado.
        emailVerifiedAt: user.emailVerifiedAt ?? new Date(),
      },
    });

    await this.tokens.revokeAllForUser(user.id);

    await this.audit.record({
      action: 'auth.password_reset_completed',
      entity: 'User',
      entityId: user.id,
      summary: `${user.email} restableció su contraseña; se cerraron sus sesiones`,
      actorId: user.id,
      actorEmail: user.email,
      ipAddress: ctx.ipAddress,
      userAgent: ctx.userAgent,
    });

    return {
      message:
        'Contraseña actualizada. Por seguridad se cerraron todas tus sesiones; ' +
        'inicia sesión con la contraseña nueva.',
    };
  }

  // ==================================================================
  //  Cambio de contraseña con sesión activa
  // ==================================================================

  async changePassword(
    userId: string,
    dto: ChangePasswordDto,
    ctx: RequestContext,
  ): Promise<{ message: string }> {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new NotFoundException('El usuario no existe');

    if (!(await this.crypto.verifyPassword(user.passwordHash, dto.currentPassword))) {
      throw new BadRequestException('La contraseña actual no es correcta');
    }

    this.assertPasswordPolicy(dto.newPassword);

    if (await this.crypto.verifyPassword(user.passwordHash, dto.newPassword)) {
      throw new BadRequestException('La contraseña nueva debe ser distinta de la actual');
    }

    await this.prisma.user.update({
      where: { id: userId },
      data: {
        passwordHash: await this.crypto.hashPassword(dto.newPassword),
        tokenVersion: { increment: 1 },
      },
    });

    await this.tokens.revokeAllForUser(userId);

    await this.audit.record({
      action: 'auth.password_changed',
      entity: 'User',
      entityId: userId,
      summary: `${user.email} cambió su contraseña`,
      actorId: userId,
      actorEmail: user.email,
      ipAddress: ctx.ipAddress,
      userAgent: ctx.userAgent,
    });

    return {
      message: 'Contraseña actualizada. Vuelve a iniciar sesión en tus dispositivos.',
    };
  }

  // ==================================================================
  //  Perfil
  // ==================================================================

  async getProfile(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        email: true,
        fullName: true,
        phone: true,
        role: true,
        isActive: true,
        avatarUrl: true,
        emailVerifiedAt: true,
        lastLoginAt: true,
        createdAt: true,
      },
    });

    if (!user) throw new NotFoundException('El usuario no existe');
    return user;
  }

  // ==================================================================
  //  Códigos de un solo uso
  // ==================================================================

  /**
   * Emite un código nuevo.
   *
   * Los códigos anteriores que todavía no hayan vencido siguen siendo
   * válidos a propósito. Antes se anulaban en el acto, y eso producía el
   * caso que más desconcierta a quien acaba de recibir su cuenta: el
   * administrador la crea (llega el código A), la persona intenta entrar
   * antes de confirmar —el inicio de sesión reenvía un código nuevo—, y
   * al escribir el código A que tiene a la vista el sistema respondía
   * «el código no es válido o ya venció». Se conservan los
   * `MAX_CODIGOS_VIGENTES` más recientes para que un reenvío no abra una
   * ventana indefinida de códigos probables.
   */
  private async issueCode(userId: string, purpose: VerificationPurpose): Promise<string> {
    const code = this.crypto.generateVerificationCode();
    const ahora = new Date();

    await this.prisma.verificationCode.create({
      data: {
        userId,
        purpose,
        codeHash: this.crypto.hashToken(code),
        expiresAt: new Date(ahora.getTime() + this.codeTtlMinutes * 60000),
      },
    });

    await this.descartarCodigosSobrantes(userId, purpose);

    return code;
  }

  /**
   * ¿Hay un código vigente que la persona ya recibió por correo? Se usa
   * para no inundar la bandeja con un código nuevo en cada intento de
   * inicio de sesión de una cuenta sin confirmar.
   */
  private async tieneCodigoVigente(
    userId: string,
    purpose: VerificationPurpose,
  ): Promise<boolean> {
    const vigente = await this.prisma.verificationCode.findFirst({
      where: {
        userId,
        purpose,
        consumedAt: null,
        expiresAt: { gt: new Date() },
        attempts: { lt: MAX_INTENTOS_CODIGO },
      },
      select: { id: true },
    });

    return vigente !== null;
  }

  /** Cierra los códigos vencidos y deja solo los más recientes. */
  private async descartarCodigosSobrantes(
    userId: string,
    purpose: VerificationPurpose,
  ): Promise<void> {
    const ahora = new Date();

    await this.prisma.verificationCode.updateMany({
      where: { userId, purpose, consumedAt: null, expiresAt: { lte: ahora } },
      data: { consumedAt: ahora },
    });

    const vigentes = await this.prisma.verificationCode.findMany({
      where: { userId, purpose, consumedAt: null },
      orderBy: { createdAt: 'desc' },
      select: { id: true },
      skip: MAX_CODIGOS_VIGENTES,
    });

    if (vigentes.length === 0) return;

    await this.prisma.verificationCode.updateMany({
      where: { id: { in: vigentes.map((c) => c.id) } },
      data: { consumedAt: ahora },
    });
  }

  /**
   * Valida y consume el código. Cuenta los intentos fallidos para que no
   * se pueda probar un código de 6 dígitos por fuerza bruta.
   *
   * Se comparan todos los códigos vigentes del mismo propósito, no solo
   * el último emitido: si hubo un reenvío, el código del primer correo
   * sigue sirviendo mientras no venza.
   */
  private async consumeCode(
    userId: string,
    purpose: VerificationPurpose,
    code: string,
  ): Promise<void> {
    const limpio = code.replace(/[^0-9]/g, '');
    const hash = this.crypto.hashToken(limpio);
    const ahora = new Date();

    const pendientes = await this.prisma.verificationCode.findMany({
      where: { userId, purpose, consumedAt: null },
      orderBy: { createdAt: 'desc' },
      take: MAX_CODIGOS_VIGENTES,
    });

    const coincidencia = pendientes.find((registro) =>
      this.crypto.safeEquals(hash, registro.codeHash),
    );

    // --- El código escrito no corresponde a ninguno emitido ---
    if (!coincidencia) {
      const masReciente = pendientes[0];

      if (!masReciente) {
        throw new BadRequestException(
          'No hay ningún código pendiente para esta cuenta. Solicita uno nuevo.',
        );
      }

      await this.prisma.verificationCode.update({
        where: { id: masReciente.id },
        data: { attempts: { increment: 1 } },
      });

      const restantes = MAX_INTENTOS_CODIGO - (masReciente.attempts + 1);
      throw new BadRequestException(
        restantes > 0
          ? `El código no coincide. Te quedan ${restantes} intento${restantes === 1 ? '' : 's'}.`
          : 'Se agotaron los intentos para este código. Solicita uno nuevo.',
      );
    }

    // --- Coincide, pero ya no sirve ---
    if (coincidencia.expiresAt < ahora) {
      await this.prisma.verificationCode.update({
        where: { id: coincidencia.id },
        data: { consumedAt: ahora },
      });
      throw new BadRequestException(
        `Ese código venció (duraba ${this.codeTtlMinutes} minutos). Solicita uno nuevo.`,
      );
    }

    if (coincidencia.attempts >= MAX_INTENTOS_CODIGO) {
      await this.prisma.verificationCode.update({
        where: { id: coincidencia.id },
        data: { consumedAt: ahora },
      });
      throw new BadRequestException(
        'Se agotaron los intentos para este código. Solicita uno nuevo.',
      );
    }

    // --- Correcto: se consume este y se cierran los demás pendientes ---
    await this.prisma.verificationCode.updateMany({
      where: { userId, purpose, consumedAt: null },
      data: { consumedAt: ahora },
    });
  }

  // ==================================================================
  //  Utilidades
  // ==================================================================

  private assertPasswordPolicy(password: string): void {
    if (!REGLA_PASSWORD.test(password)) {
      throw new BadRequestException(MENSAJE_PASSWORD);
    }
  }

  private toPublicUser(user: User) {
    return {
      id: user.id,
      email: user.email,
      fullName: user.fullName,
      role: user.role,
      isActive: user.isActive,
      avatarUrl: user.avatarUrl,
      lastLoginAt: user.lastLoginAt,
    };
  }
}
