import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { HelpResourceKind, Prisma, UserRole } from '@prisma/client';

import { PrismaService } from '../../prisma/prisma.service';
import { CryptoService } from '../../common/services/crypto.service';
import { PaginatedResult } from '../../common/dto/pagination.dto';
import type { AuthenticatedUser } from '../../common/decorators';
import { AuditService } from '../audit/audit.service';
import {
  CreateHelpCategoryDto,
  CreateHelpResourceDto,
  QueryHelpDto,
  UpdateHelpResourceDto,
} from './dto/help.dto';

/**
 * Centro de ayuda y documentación.
 *
 * Es la segunda sección a la que accede el rol técnico. Guarda los
 * enlaces y archivos que el taller usa a diario —controladores, BIOS,
 * manuales, herramientas— para no tener que buscarlos cada vez en el
 * navegador. Tanto el técnico como el administrador pueden aportar
 * recursos; el técnico solo puede editar o borrar los suyos.
 */
@Injectable()
export class HelpService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly crypto: CryptoService,
    private readonly audit: AuditService,
  ) {}

  // ==================================================================
  //  Categorías
  // ==================================================================

  async createCategory(dto: CreateHelpCategoryDto, actor: AuthenticatedUser) {
    const slug = this.slugify(dto.name);

    const existente = await this.prisma.helpCategory.findFirst({
      where: { OR: [{ name: dto.name }, { slug }] },
      select: { name: true },
    });

    if (existente) {
      throw new ConflictException(`Ya existe la categoría "${existente.name}"`);
    }

    const categoria = await this.prisma.helpCategory.create({
      data: {
        name: dto.name,
        slug,
        description: dto.description,
        icon: dto.icon,
        sortOrder: dto.sortOrder ?? 0,
      },
    });

    await this.audit.record({
      action: 'help.category_created',
      entity: 'HelpCategory',
      entityId: categoria.id,
      summary: `Se creó la categoría de ayuda "${categoria.name}"`,
      actorId: actor.id,
      actorEmail: actor.email,
      actorRole: actor.role,
    });

    return categoria;
  }

  async findCategories() {
    return this.prisma.helpCategory.findMany({
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
      include: {
        _count: { select: { resources: { where: { isActive: true, deletedAt: null } } } },
      },
    });
  }

  async removeCategory(id: string, actor: AuthenticatedUser) {
    const categoria = await this.prisma.helpCategory.findUnique({
      where: { id },
      include: { _count: { select: { resources: true } } },
    });

    if (!categoria) throw new NotFoundException('La categoría no existe');

    if (categoria._count.resources > 0) {
      throw new ConflictException(
        `La categoría tiene ${categoria._count.resources} recurso(s). Muévelos a otra ` +
          `categoría antes de eliminarla.`,
      );
    }

    await this.prisma.helpCategory.delete({ where: { id } });

    await this.audit.record({
      action: 'help.category_deleted',
      entity: 'HelpCategory',
      entityId: id,
      summary: `Se eliminó la categoría de ayuda "${categoria.name}"`,
      actorId: actor.id,
      actorEmail: actor.email,
      actorRole: actor.role,
    });

    return { message: `Categoría "${categoria.name}" eliminada` };
  }

  // ==================================================================
  //  Recursos
  // ==================================================================

  async createResource(dto: CreateHelpResourceDto, actor: AuthenticatedUser) {
    if (dto.kind === HelpResourceKind.LINK && !dto.url) {
      throw new BadRequestException('Un recurso de tipo enlace necesita su URL');
    }

    if (dto.kind === HelpResourceKind.FILE && !dto.fileUrl) {
      throw new BadRequestException(
        'Un recurso de tipo archivo necesita el archivo subido. Súbelo primero y ' +
          'usa la ruta que devuelve.',
      );
    }

    if (dto.categoryId) {
      const categoria = await this.prisma.helpCategory.findUnique({
        where: { id: dto.categoryId },
        select: { id: true },
      });
      if (!categoria) throw new NotFoundException('La categoría indicada no existe');
    }

    const recurso = await this.prisma.helpResource.create({
      data: {
        kind: dto.kind,
        title: dto.title,
        description: dto.description,
        url: dto.url,
        fileUrl: dto.fileUrl,
        fileName: dto.fileName,
        mimeType: dto.mimeType,
        sizeBytes: dto.sizeBytes,
        categoryId: dto.categoryId,
        tags: dto.tags ?? [],
        // Las credenciales compartidas se cifran: la tabla no debe
        // contener contraseñas de portales en claro.
        sharedLogin: dto.sharedLogin
          ? (this.encryptLogin(dto.sharedLogin) as Prisma.InputJsonValue)
          : undefined,
        isPinned: dto.isPinned ?? false,
        createdById: actor.id,
      },
      include: { category: { select: { id: true, name: true } } },
    });

    await this.audit.record({
      action: 'help.resource_created',
      entity: 'HelpResource',
      entityId: recurso.id,
      summary: `${actor.fullName} agregó "${recurso.title}" a la documentación`,
      after: { title: recurso.title, kind: recurso.kind },
      actorId: actor.id,
      actorEmail: actor.email,
      actorRole: actor.role,
    });

    return this.present(recurso);
  }

  async findResources(query: QueryHelpDto): Promise<PaginatedResult<unknown>> {
    const where: Prisma.HelpResourceWhereInput = { deletedAt: null };

    if (!query.includeInactive) where.isActive = true;
    if (query.kind) where.kind = query.kind;
    if (query.categoryId) where.categoryId = query.categoryId;
    if (query.tag) where.tags = { has: query.tag };

    if (query.search) {
      where.OR = [
        { title: { contains: query.search, mode: 'insensitive' } },
        { description: { contains: query.search, mode: 'insensitive' } },
        { fileName: { contains: query.search, mode: 'insensitive' } },
        { tags: { has: query.search.toLowerCase() } },
      ];
    }

    const [data, total] = await this.prisma.$transaction([
      this.prisma.helpResource.findMany({
        where,
        skip: query.skip,
        take: query.take,
        // Lo fijado arriba, luego lo más usado: la documentación que de
        // verdad se consulta queda a la vista.
        orderBy: [
          { isPinned: 'desc' },
          ...(query.sortBy === 'clicks'
            ? [{ clicks: query.sortOrder }]
            : [{ clicks: 'desc' as const }, { title: 'asc' as const }]),
        ],
        include: {
          category: { select: { id: true, name: true, icon: true } },
          createdBy: { select: { id: true, fullName: true, role: true } },
        },
      }),
      this.prisma.helpResource.count({ where }),
    ]);

    return new PaginatedResult(
      data.map((r) => this.present(r)),
      total,
      query.page,
      query.limit,
    );
  }

  async findResource(id: string) {
    const recurso = await this.prisma.helpResource.findUnique({
      where: { id },
      include: {
        category: { select: { id: true, name: true, icon: true } },
        createdBy: { select: { id: true, fullName: true, role: true } },
      },
    });

    if (!recurso || recurso.deletedAt)
      throw new NotFoundException('El recurso no existe');

    return this.present(recurso);
  }

  /**
   * Suma una visita y devuelve el destino. Permite ordenar la
   * documentación por lo que realmente se usa.
   */
  async registerClick(id: string) {
    const recurso = await this.prisma.helpResource.findUnique({
      where: { id },
      select: { id: true, url: true, fileUrl: true, kind: true, deletedAt: true },
    });

    if (!recurso || recurso.deletedAt)
      throw new NotFoundException('El recurso no existe');

    await this.prisma.helpResource.update({
      where: { id },
      data: { clicks: { increment: 1 } },
    });

    return {
      target: recurso.kind === HelpResourceKind.LINK ? recurso.url : recurso.fileUrl,
      kind: recurso.kind,
    };
  }

  async updateResource(id: string, dto: UpdateHelpResourceDto, actor: AuthenticatedUser) {
    const recurso = await this.prisma.helpResource.findUnique({ where: { id } });

    if (!recurso || recurso.deletedAt)
      throw new NotFoundException('El recurso no existe');

    this.assertCanModify(recurso.createdById, actor);

    const actualizado = await this.prisma.helpResource.update({
      where: { id },
      data: {
        title: dto.title,
        description: dto.description,
        url: dto.url,
        categoryId: dto.categoryId,
        tags: dto.tags,
        sharedLogin: dto.sharedLogin
          ? (this.encryptLogin(dto.sharedLogin) as Prisma.InputJsonValue)
          : undefined,
        isPinned: dto.isPinned,
        isActive: dto.isActive,
      },
      include: {
        category: { select: { id: true, name: true, icon: true } },
        createdBy: { select: { id: true, fullName: true, role: true } },
      },
    });

    await this.audit.record({
      action: 'help.resource_updated',
      entity: 'HelpResource',
      entityId: id,
      summary: `Se actualizó el recurso "${actualizado.title}"`,
      before: { title: recurso.title, isActive: recurso.isActive },
      after: { title: actualizado.title, isActive: actualizado.isActive },
      actorId: actor.id,
      actorEmail: actor.email,
      actorRole: actor.role,
    });

    return this.present(actualizado);
  }

  async removeResource(id: string, actor: AuthenticatedUser) {
    const recurso = await this.prisma.helpResource.findUnique({
      where: { id },
      select: { id: true, title: true, createdById: true, deletedAt: true },
    });

    if (!recurso || recurso.deletedAt)
      throw new NotFoundException('El recurso no existe');

    this.assertCanModify(recurso.createdById, actor);

    await this.prisma.helpResource.update({
      where: { id },
      data: { deletedAt: new Date(), isActive: false },
    });

    await this.audit.record({
      action: 'help.resource_deleted',
      entity: 'HelpResource',
      entityId: id,
      summary: `${actor.fullName} eliminó el recurso "${recurso.title}"`,
      before: recurso,
      actorId: actor.id,
      actorEmail: actor.email,
      actorRole: actor.role,
    });

    return { message: `Recurso "${recurso.title}" eliminado` };
  }

  // ==================================================================
  //  Internos
  // ==================================================================

  /**
   * El técnico administra lo que él aportó; el administrador, todo. Así
   * nadie borra por error la documentación que subió otra persona.
   */
  private assertCanModify(createdById: string | null, actor: AuthenticatedUser): void {
    if (actor.role === UserRole.ADMIN) return;

    if (createdById !== actor.id) {
      throw new ForbiddenException(
        'Solo puedes modificar los recursos que agregaste tú. Si hay que corregir ' +
          'este, pídeselo a un administrador.',
      );
    }
  }

  private encryptLogin(login: {
    username?: string;
    password?: string;
    note?: string;
  }): Record<string, string | undefined> {
    return {
      username: login.username,
      password: login.password ? this.crypto.encrypt(login.password) : undefined,
      note: login.note,
    };
  }

  /** Descifra las credenciales compartidas para el personal autenticado. */
  private present<T extends { sharedLogin: Prisma.JsonValue | null }>(recurso: T) {
    if (!recurso.sharedLogin) return recurso;

    const login = recurso.sharedLogin as {
      username?: string;
      password?: string;
      note?: string;
    };

    return {
      ...recurso,
      sharedLogin: {
        username: login.username,
        password: login.password ? this.crypto.decrypt(login.password) : undefined,
        note: login.note,
      },
    };
  }

  private slugify(texto: string): string {
    return texto
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '');
  }
}
