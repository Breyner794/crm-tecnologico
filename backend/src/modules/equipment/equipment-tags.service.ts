import { BadRequestException, ConflictException, Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';

import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { CreateTagPrefixDto } from './dto/equipment-tag.dto';

/** Clave del ajuste donde viven los consecutivos de etiqueta. */
const CLAVE_AJUSTE = 'equipos.prefijosEtiqueta';

/** Forma de cada consecutivo guardado. */
export interface PrefijoEtiqueta {
  /** Lo que se escribe antes del número: «PC-», «TALLER», «LAB/». */
  prefix: string;
  /** Dígitos del número: con 4, el 7 se escribe 0007. */
  padding: number;
  /** Primer número de la serie. */
  startAt: number;
  createdAt: string;
}

/**
 * Consecutivos de la etiqueta interna que se pega al equipo.
 *
 * El taller define sus propias series desde el panel («PC-», «IMP-»…) y
 * el sistema propone el siguiente número libre de cada una. El número
 * no se reserva en ninguna secuencia: se calcula mirando las etiquetas
 * que ya existen. Así, borrar un consecutivo del panel no toca los
 * equipos ya rotulados, y si alguien escribe la etiqueta a mano la
 * propuesta siguiente la tiene en cuenta igual.
 */
@Injectable()
export class EquipmentTagsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  // ------------------------------------------------------------------
  //  Consecutivos configurados
  // ------------------------------------------------------------------

  /** Los consecutivos con su siguiente número libre y cuántos van usados. */
  async listarPrefijos() {
    const prefijos = await this.leerPrefijos();

    return Promise.all(
      prefijos.map(async (prefijo) => {
        const { siguiente, usados, ultima } = await this.calcularSiguiente(prefijo);
        return { ...prefijo, siguiente, usados, ultima };
      }),
    );
  }

  async crearPrefijo(dto: CreateTagPrefixDto, actor: { id: string; email: string }) {
    const prefijos = await this.leerPrefijos();
    const prefix = dto.prefix.trim();

    if (prefijos.some((p) => p.prefix.toLowerCase() === prefix.toLowerCase())) {
      throw new ConflictException(`Ya existe el consecutivo «${prefix}»`);
    }

    const nuevo: PrefijoEtiqueta = {
      prefix,
      padding: dto.padding ?? 4,
      startAt: dto.startAt ?? 1,
      createdAt: new Date().toISOString(),
    };

    await this.guardarPrefijos([...prefijos, nuevo]);

    await this.audit.record({
      action: 'equipment.tag_prefix_created',
      entity: 'Setting',
      entityId: CLAVE_AJUSTE,
      summary: `Se creó el consecutivo de etiqueta «${prefix}»`,
      after: nuevo,
      actorId: actor.id,
      actorEmail: actor.email,
    });

    const { siguiente, usados, ultima } = await this.calcularSiguiente(nuevo);
    return { ...nuevo, siguiente, usados, ultima };
  }

  /**
   * Quita el consecutivo del panel. Las etiquetas ya puestas en equipos
   * se conservan: esto solo deja de ofrecer la serie al rotular.
   */
  async eliminarPrefijo(prefix: string, actor: { id: string; email: string }) {
    const prefijos = await this.leerPrefijos();
    const objetivo = prefijos.find(
      (p) => p.prefix.toLowerCase() === prefix.toLowerCase(),
    );

    if (!objetivo) {
      throw new BadRequestException('Ese consecutivo no está configurado');
    }

    await this.guardarPrefijos(prefijos.filter((p) => p !== objetivo));

    const { usados } = await this.calcularSiguiente(objetivo);

    await this.audit.record({
      action: 'equipment.tag_prefix_deleted',
      entity: 'Setting',
      entityId: CLAVE_AJUSTE,
      summary:
        `Se eliminó el consecutivo de etiqueta «${objetivo.prefix}». ` +
        `Los ${usados} equipo(s) ya rotulados conservan su etiqueta.`,
      before: objetivo,
      actorId: actor.id,
      actorEmail: actor.email,
    });

    return {
      message:
        usados > 0
          ? `Consecutivo eliminado. Los ${usados} equipo(s) ya rotulados con «${objetivo.prefix}» conservan su etiqueta.`
          : 'Consecutivo eliminado.',
    };
  }

  // ------------------------------------------------------------------
  //  Propuesta y validación
  // ------------------------------------------------------------------

  /** Siguiente etiqueta libre de un consecutivo configurado. */
  async sugerir(prefix: string) {
    const prefijos = await this.leerPrefijos();
    const prefijo =
      prefijos.find((p) => p.prefix.toLowerCase() === prefix.trim().toLowerCase()) ??
      ({
        prefix: prefix.trim(),
        padding: 4,
        startAt: 1,
        createdAt: '',
      } as PrefijoEtiqueta);

    const { siguiente, usados, ultima } = await this.calcularSiguiente(prefijo);
    return { prefix: prefijo.prefix, siguiente, usados, ultima };
  }

  /**
   * ¿Está libre esa etiqueta? La respuesta dice a qué equipo pertenece si
   * ya está en uso, que es lo que necesita ver quien está rotulando.
   */
  async verificarDisponible(valor: string, excluirEquipoId?: string) {
    const etiqueta = valor.trim();

    if (!etiqueta) {
      return { etiqueta, disponible: false, motivo: 'Escribe una etiqueta.' };
    }

    const enUso = await this.prisma.equipment.findFirst({
      where: {
        internalTag: { equals: etiqueta, mode: 'insensitive' },
        deletedAt: null,
        ...(excluirEquipoId ? { id: { not: excluirEquipoId } } : {}),
      },
      select: {
        id: true,
        internalTag: true,
        brand: true,
        model: true,
        customer: { select: { id: true, code: true, fullName: true } },
      },
    });

    if (!enUso) return { etiqueta, disponible: true };

    const equipo = [enUso.brand, enUso.model].filter(Boolean).join(' ') || 'un equipo';

    return {
      etiqueta,
      disponible: false,
      motivo:
        `La etiqueta ${enUso.internalTag} ya está asignada a ${equipo} de ` +
        `${enUso.customer.fullName} (${enUso.customer.code}).`,
      equipo: enUso,
    };
  }

  /**
   * Comprobación que usan `create` y `update` del equipo. Lanza si la
   * etiqueta ya está puesta en otro equipo activo.
   */
  async asegurarEtiquetaLibre(valor: string | undefined, excluirEquipoId?: string) {
    if (!valor || !valor.trim()) return;

    const resultado = await this.verificarDisponible(valor, excluirEquipoId);

    if (!resultado.disponible) {
      throw new ConflictException(resultado.motivo ?? 'Esa etiqueta ya está en uso');
    }
  }

  // ------------------------------------------------------------------
  //  Interno
  // ------------------------------------------------------------------

  private async leerPrefijos(): Promise<PrefijoEtiqueta[]> {
    const ajuste = await this.prisma.setting.findUnique({ where: { key: CLAVE_AJUSTE } });

    if (!ajuste || !Array.isArray(ajuste.value)) return [];

    return (ajuste.value as unknown[])
      .filter((v): v is Record<string, unknown> => typeof v === 'object' && v !== null)
      .map((v) => ({
        prefix: String(v.prefix ?? '').trim(),
        padding: this.enteroEntre(v.padding, 1, 10, 4),
        startAt: this.enteroEntre(v.startAt, 0, 1_000_000, 1),
        createdAt: typeof v.createdAt === 'string' ? v.createdAt : '',
      }))
      .filter((p) => p.prefix !== '');
  }

  private async guardarPrefijos(prefijos: PrefijoEtiqueta[]): Promise<void> {
    await this.prisma.setting.upsert({
      where: { key: CLAVE_AJUSTE },
      create: {
        key: CLAVE_AJUSTE,
        value: prefijos as unknown as Prisma.InputJsonValue,
        description: 'Consecutivos de la etiqueta interna que se pega al equipo',
        isPublic: false,
      },
      update: { value: prefijos as unknown as Prisma.InputJsonValue },
    });
  }

  /**
   * Siguiente número libre de la serie.
   *
   * Se buscan las etiquetas que empiezan por el prefijo, se les quita el
   * prefijo y se toma la parte numérica. El siguiente es el mayor más
   * uno, nunca por debajo del inicio configurado. Si ese número ya está
   * ocupado por una etiqueta escrita a mano, se avanza hasta uno libre.
   */
  private async calcularSiguiente(prefijo: PrefijoEtiqueta) {
    const existentes = await this.prisma.equipment.findMany({
      where: {
        deletedAt: null,
        internalTag: { startsWith: prefijo.prefix, mode: 'insensitive' },
      },
      select: { internalTag: true },
      orderBy: { createdAt: 'desc' },
    });

    const numeros = new Set<number>();
    let mayor = prefijo.startAt - 1;

    for (const { internalTag } of existentes) {
      if (!internalTag) continue;
      const resto = internalTag.slice(prefijo.prefix.length).trim();
      if (!/^\d+$/.test(resto)) continue;

      const numero = Number(resto);
      numeros.add(numero);
      if (numero > mayor) mayor = numero;
    }

    let candidato = Math.max(mayor + 1, prefijo.startAt);
    while (numeros.has(candidato)) candidato += 1;

    return {
      siguiente: this.formatear(prefijo, candidato),
      usados: existentes.length,
      ultima: existentes[0]?.internalTag ?? null,
    };
  }

  private formatear(prefijo: PrefijoEtiqueta, numero: number): string {
    return `${prefijo.prefix}${String(numero).padStart(prefijo.padding, '0')}`;
  }

  private enteroEntre(
    valor: unknown,
    min: number,
    max: number,
    porDefecto: number,
  ): number {
    const n = Number(valor);
    if (!Number.isFinite(n)) return porDefecto;
    return Math.min(Math.max(Math.trunc(n), min), max);
  }
}
