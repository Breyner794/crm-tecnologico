import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, UserRole } from '@prisma/client';

import { PrismaService } from '../../prisma/prisma.service';
import { CryptoService } from '../../common/services/crypto.service';
import { PaginatedResult } from '../../common/dto/pagination.dto';
import { AuditService } from '../audit/audit.service';
import { MailService } from '../mail/mail.service';
import { AuthService } from '../auth/auth.service';
import { TokenService } from '../auth/token.service';
import {
  AdminResetPasswordDto,
  CreateUserDto,
  QueryUsersDto,
  UpdateUserDto,
} from './dto/user.dto';

/** Campos que se devuelven de un usuario. Nunca se expone passwordHash. */
const SELECT_USUARIO = {
  id: true,
  email: true,
  fullName: true,
  phone: true,
  role: true,
  isActive: true,
  avatarUrl: true,
  emailVerifiedAt: true,
  lastLoginAt: true,
  lastLoginIp: true,
  lockedUntil: true,
  createdAt: true,
  updatedAt: true,
  deletedAt: true,
} satisfies Prisma.UserSelect;

/**
 * Gestión del personal interno. Solo el administrador crea cuentas: no
 * hay registro público porque los clientes no entran a la plataforma,
 * consultan por enlace de seguimiento.
 */
@Injectable()
export class UsersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly crypto: CryptoService,
    private readonly audit: AuditService,
    private readonly mail: MailService,
    private readonly auth: AuthService,
    private readonly tokens: TokenService,
  ) {}

  // ------------------------------------------------------------------
  //  Creación
  // ------------------------------------------------------------------

  async create(dto: CreateUserDto, actor: { id: string; email: string }) {
    const existente = await this.prisma.user.findUnique({
      where: { email: dto.email },
      select: { id: true, deletedAt: true },
    });

    if (existente) {
      throw new ConflictException(
        existente.deletedAt
          ? 'Ese correo pertenece a una cuenta eliminada. Restáurala en lugar de crear una nueva.'
          : 'Ya existe un usuario con ese correo',
      );
    }

    const usuario = await this.prisma.user.create({
      data: {
        email: dto.email,
        fullName: dto.fullName,
        phone: dto.phone,
        role: dto.role,
        passwordHash: await this.crypto.hashPassword(dto.password),
        // emailVerifiedAt queda nulo a propósito: el usuario confirma su
        // correo con el código antes de poder entrar.
      },
      select: SELECT_USUARIO,
    });

    // Envío del código de confirmación y aviso al administrador.
    const completo = await this.prisma.user.findUniqueOrThrow({
      where: { id: usuario.id },
    });
    await this.auth.sendVerificationCode(completo);

    await this.mail.sendUserCreatedNotice({
      newUserName: usuario.fullName,
      newUserEmail: usuario.email,
      role: this.roleLabel(usuario.role),
      createdBy: actor.email,
    });

    await this.audit.record({
      action: 'user.created',
      entity: 'User',
      entityId: usuario.id,
      summary: `Se creó el usuario ${usuario.email} con rol ${this.roleLabel(usuario.role)}`,
      after: usuario,
      actorId: actor.id,
      actorEmail: actor.email,
    });

    return usuario;
  }

  // ------------------------------------------------------------------
  //  Consulta
  // ------------------------------------------------------------------

  async findAll(query: QueryUsersDto): Promise<PaginatedResult<unknown>> {
    const where: Prisma.UserWhereInput = {};

    if (!query.includeDeleted) where.deletedAt = null;
    if (query.role) where.role = query.role;
    if (query.onlyActive !== undefined) where.isActive = query.onlyActive;

    if (query.search) {
      where.OR = [
        { fullName: { contains: query.search, mode: 'insensitive' } },
        { email: { contains: query.search, mode: 'insensitive' } },
        { phone: { contains: query.search, mode: 'insensitive' } },
      ];
    }

    const [data, total] = await this.prisma.$transaction([
      this.prisma.user.findMany({
        where,
        select: SELECT_USUARIO,
        skip: query.skip,
        take: query.take,
        orderBy: query.buildOrderBy(
          ['createdAt', 'fullName', 'email', 'lastLoginAt', 'role'] as const,
          'createdAt',
        ),
      }),
      this.prisma.user.count({ where }),
    ]);

    return new PaginatedResult(data, total, query.page, query.limit);
  }

  async findOne(id: string) {
    const usuario = await this.prisma.user.findUnique({
      where: { id },
      select: {
        ...SELECT_USUARIO,
        _count: {
          select: {
            ordersAssigned: true,
            salesAsSeller: true,
            orderNotes: true,
          },
        },
      },
    });

    if (!usuario) throw new NotFoundException('El usuario no existe');
    return usuario;
  }

  /**
   * Lista reducida de técnicos para los selectores de la interfaz
   * (asignar responsable de una orden, elegir el vendedor de una venta).
   */
  async findAssignableStaff() {
    return this.prisma.user.findMany({
      where: { deletedAt: null, isActive: true, emailVerifiedAt: { not: null } },
      select: { id: true, fullName: true, email: true, role: true },
      orderBy: { fullName: 'asc' },
    });
  }

  // ------------------------------------------------------------------
  //  Modificación
  // ------------------------------------------------------------------

  async update(id: string, dto: UpdateUserDto, actor: { id: string; email: string }) {
    const anterior = await this.prisma.user.findUnique({
      where: { id },
      select: SELECT_USUARIO,
    });
    if (!anterior || anterior.deletedAt)
      throw new NotFoundException('El usuario no existe');

    // Un administrador no puede quitarse a sí mismo el rol ni
    // desactivarse: dejaría el sistema sin quien administre.
    if (id === actor.id) {
      if (dto.role && dto.role !== anterior.role) {
        throw new BadRequestException(
          'No puedes cambiar tu propio rol. Pídeselo a otro administrador.',
        );
      }
      if (dto.isActive === false) {
        throw new BadRequestException('No puedes desactivar tu propia cuenta');
      }
    }

    // Degradar o desactivar al último administrador activo dejaría la
    // plataforma sin acceso administrativo.
    const pierdeAdmin =
      anterior.role === UserRole.ADMIN &&
      ((dto.role && dto.role !== UserRole.ADMIN) || dto.isActive === false);

    if (pierdeAdmin) await this.assertNotLastAdmin(id);

    const actualizado = await this.prisma.user.update({
      where: { id },
      data: {
        fullName: dto.fullName,
        phone: dto.phone,
        role: dto.role,
        isActive: dto.isActive,
        avatarUrl: dto.avatarUrl,
        // Cambiar el rol o desactivar debe surtir efecto de inmediato,
        // no cuando expire el token que ya tenía emitido.
        ...(dto.role !== undefined || dto.isActive !== undefined
          ? { tokenVersion: { increment: 1 } }
          : {}),
      },
      select: SELECT_USUARIO,
    });

    if (dto.role !== undefined || dto.isActive === false) {
      await this.tokens.revokeAllForUser(id);
    }

    await this.audit.record({
      action: 'user.updated',
      entity: 'User',
      entityId: id,
      summary: this.describeUpdate(anterior, actualizado),
      before: anterior,
      after: actualizado,
      actorId: actor.id,
      actorEmail: actor.email,
    });

    return actualizado;
  }

  /** Un administrador asigna una contraseña nueva a otra cuenta. */
  async adminResetPassword(
    id: string,
    dto: AdminResetPasswordDto,
    actor: { id: string; email: string },
  ) {
    const usuario = await this.prisma.user.findUnique({
      where: { id },
      select: { id: true, email: true, fullName: true, deletedAt: true },
    });

    if (!usuario || usuario.deletedAt)
      throw new NotFoundException('El usuario no existe');

    await this.prisma.user.update({
      where: { id },
      data: {
        passwordHash: await this.crypto.hashPassword(dto.newPassword),
        tokenVersion: { increment: 1 },
        failedLoginAttempts: 0,
        lockedUntil: null,
      },
    });

    if (dto.revokeSessions !== false) {
      await this.tokens.revokeAllForUser(id);
    }

    await this.audit.record({
      action: 'user.password_reset_by_admin',
      entity: 'User',
      entityId: id,
      summary: `${actor.email} asignó una contraseña nueva a ${usuario.email}`,
      actorId: actor.id,
      actorEmail: actor.email,
    });

    return {
      message:
        `Contraseña actualizada para ${usuario.email}. ` +
        `Comunícasela por un medio seguro y pídele que la cambie al entrar.`,
    };
  }

  /** Quita el bloqueo por intentos fallidos sin esperar el tiempo. */
  async unlock(id: string, actor: { id: string; email: string }) {
    const usuario = await this.prisma.user.findUnique({
      where: { id },
      select: { id: true, email: true, lockedUntil: true },
    });

    if (!usuario) throw new NotFoundException('El usuario no existe');

    await this.prisma.user.update({
      where: { id },
      data: { lockedUntil: null, failedLoginAttempts: 0 },
    });

    await this.audit.record({
      action: 'user.unlocked',
      entity: 'User',
      entityId: id,
      summary: `${actor.email} desbloqueó la cuenta de ${usuario.email}`,
      actorId: actor.id,
      actorEmail: actor.email,
    });

    return { message: `La cuenta de ${usuario.email} quedó desbloqueada` };
  }

  /** Reenvía el código de confirmación a un usuario pendiente. */
  async resendVerification(id: string) {
    const usuario = await this.prisma.user.findUnique({ where: { id } });
    if (!usuario || usuario.deletedAt)
      throw new NotFoundException('El usuario no existe');

    if (usuario.emailVerifiedAt) {
      throw new BadRequestException('Este usuario ya confirmó su correo');
    }

    await this.auth.sendVerificationCode(usuario);
    return { message: `Se envió un código nuevo a ${usuario.email}` };
  }

  // ------------------------------------------------------------------
  //  Baja
  // ------------------------------------------------------------------

  /**
   * Baja lógica. No se borra físicamente porque el usuario queda
   * referenciado en órdenes, ventas y en la bitácora de auditoría: su
   * historial debe seguir siendo consultable.
   */
  async remove(id: string, actor: { id: string; email: string }) {
    const usuario = await this.prisma.user.findUnique({
      where: { id },
      select: {
        id: true,
        email: true,
        role: true,
        deletedAt: true,
        _count: { select: { ordersAssigned: true } },
      },
    });

    if (!usuario || usuario.deletedAt)
      throw new NotFoundException('El usuario no existe');

    if (id === actor.id) {
      throw new BadRequestException('No puedes eliminar tu propia cuenta');
    }

    if (usuario.role === UserRole.ADMIN) await this.assertNotLastAdmin(id);

    // Órdenes abiertas a su nombre: hay que reasignarlas antes, porque
    // una orden sin responsable no se puede cerrar.
    const abiertas = await this.prisma.serviceOrder.count({
      where: {
        assignedToId: id,
        deletedAt: null,
        status: { notIn: ['DELIVERED', 'CANCELLED'] },
      },
    });

    if (abiertas > 0) {
      throw new ConflictException(
        `${usuario.email} tiene ${abiertas} orden${abiertas === 1 ? '' : 'es'} sin cerrar. ` +
          `Reasigna esas órdenes a otro técnico antes de eliminar la cuenta.`,
      );
    }

    const eliminado = await this.prisma.user.update({
      where: { id },
      data: {
        deletedAt: new Date(),
        isActive: false,
        tokenVersion: { increment: 1 },
      },
      select: SELECT_USUARIO,
    });

    await this.tokens.revokeAllForUser(id);

    await this.audit.record({
      action: 'user.deleted',
      entity: 'User',
      entityId: id,
      summary: `${actor.email} eliminó la cuenta de ${usuario.email}`,
      before: usuario,
      actorId: actor.id,
      actorEmail: actor.email,
    });

    return eliminado;
  }

  async restore(id: string, actor: { id: string; email: string }) {
    const usuario = await this.prisma.user.findUnique({
      where: { id },
      select: SELECT_USUARIO,
    });

    if (!usuario) throw new NotFoundException('El usuario no existe');
    if (!usuario.deletedAt)
      throw new BadRequestException('Esta cuenta no está eliminada');

    const restaurado = await this.prisma.user.update({
      where: { id },
      data: { deletedAt: null, isActive: true },
      select: SELECT_USUARIO,
    });

    await this.audit.record({
      action: 'user.restored',
      entity: 'User',
      entityId: id,
      summary: `${actor.email} restauró la cuenta de ${usuario.email}`,
      actorId: actor.id,
      actorEmail: actor.email,
    });

    return restaurado;
  }

  // ------------------------------------------------------------------
  //  Internos
  // ------------------------------------------------------------------

  private async assertNotLastAdmin(excludeId: string): Promise<void> {
    const otrosAdmins = await this.prisma.user.count({
      where: {
        id: { not: excludeId },
        role: UserRole.ADMIN,
        isActive: true,
        deletedAt: null,
        emailVerifiedAt: { not: null },
      },
    });

    if (otrosAdmins === 0) {
      throw new ForbiddenException(
        'Esta es la única cuenta de administrador activa. Crea o habilita otro ' +
          'administrador antes de modificarla, o el sistema quedaría sin acceso.',
      );
    }
  }

  private roleLabel(role: UserRole): string {
    return role === UserRole.ADMIN ? 'Administrador' : 'Técnico';
  }

  private describeUpdate(
    antes: { role: UserRole; isActive: boolean; fullName: string },
    despues: { role: UserRole; isActive: boolean; fullName: string },
  ): string {
    const cambios: string[] = [];

    if (antes.role !== despues.role) {
      cambios.push(`rol ${this.roleLabel(antes.role)} → ${this.roleLabel(despues.role)}`);
    }
    if (antes.isActive !== despues.isActive) {
      cambios.push(despues.isActive ? 'cuenta activada' : 'cuenta desactivada');
    }
    if (antes.fullName !== despues.fullName) {
      cambios.push(`nombre "${antes.fullName}" → "${despues.fullName}"`);
    }

    return cambios.length
      ? `Se actualizó el usuario: ${cambios.join(', ')}`
      : 'Se actualizaron datos del usuario';
  }
}
