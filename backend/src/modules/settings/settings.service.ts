import { Injectable, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Prisma } from '@prisma/client';

import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';

/** Ajustes que la aplicación espera encontrar, con su valor inicial. */
export const AJUSTES_POR_DEFECTO: Array<{
  key: string;
  value: Prisma.InputJsonValue;
  description: string;
  isPublic: boolean;
}> = [
  {
    key: 'documentos.textoGarantia',
    value:
      'La garantía cubre exclusivamente la falla reparada y los componentes ' +
      'instalados. Queda sin efecto por golpes, humedad, variaciones de ' +
      'voltaje, sellos violados o intervención de terceros.',
    description: 'Texto de garantía que se imprime al pie de los documentos',
    isPublic: false,
  },
  {
    key: 'documentos.textoRecepcion',
    value:
      'El cliente declara haber entregado el equipo en las condiciones aquí ' +
      'descritas y autoriza su revisión. El taller no responde por la pérdida ' +
      'de información: es responsabilidad del cliente contar con respaldo.',
    description: 'Aviso legal del comprobante de recepción',
    isPublic: false,
  },
  {
    key: 'documentos.diasRetiroEquipo',
    value: 30,
    description: 'Días tras el aviso para retirar el equipo antes de aplicar bodegaje',
    isPublic: true,
  },
  {
    key: 'tablero.segundosRefresco',
    value: 30,
    description: 'Cada cuántos segundos se actualiza el tablero de pendientes',
    isPublic: true,
  },
  {
    key: 'tablero.mensaje',
    value: 'Consulta el avance de tu equipo por tu número de orden.',
    description: 'Mensaje que se muestra en la pantalla del local',
    isPublic: true,
  },
  {
    key: 'ordenes.diasPromesaPorDefecto',
    value: 3,
    description: 'Días que se suman por defecto a la fecha prometida de entrega',
    isPublic: false,
  },
];

/**
 * Ajustes editables desde la interfaz, para no tener que redespleg­ar por
 * cambiar un texto. Los marcados como públicos se pueden leer sin
 * sesión, porque alimentan el tablero y la página de seguimiento.
 */
@Injectable()
export class SettingsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly config: ConfigService,
  ) {}

  async findAll() {
    const ajustes = await this.prisma.setting.findMany({ orderBy: { key: 'asc' } });

    return {
      company: {
        name: this.config.get<string>('company.name'),
        documentId: this.config.get<string>('company.documentId'),
        address: this.config.get<string>('company.address'),
        phone: this.config.get<string>('company.phone'),
        email: this.config.get<string>('company.email'),
        currency: this.config.get<string>('company.currency'),
        taxRate: this.config.get<number>('company.taxRate'),
      },
      settings: ajustes,
    };
  }

  async get<T = unknown>(key: string, fallback?: T): Promise<T> {
    const ajuste = await this.prisma.setting.findUnique({ where: { key } });

    if (!ajuste) {
      if (fallback !== undefined) return fallback;
      throw new NotFoundException(`El ajuste "${key}" no existe`);
    }

    return ajuste.value as T;
  }

  async set(
    key: string,
    value: Prisma.InputJsonValue,
    actor: { id: string; email: string },
  ) {
    const anterior = await this.prisma.setting.findUnique({ where: { key } });

    const ajuste = await this.prisma.setting.upsert({
      where: { key },
      create: { key, value },
      update: { value },
    });

    await this.audit.record({
      action: 'settings.updated',
      entity: 'Setting',
      entityId: key,
      summary: `Se cambió el ajuste "${key}"`,
      before: anterior ? { value: anterior.value } : undefined,
      after: { value: ajuste.value },
      actorId: actor.id,
      actorEmail: actor.email,
    });

    return ajuste;
  }

  /** Crea los ajustes que falten sin tocar los ya personalizados. */
  async ensureDefaults(): Promise<number> {
    let creados = 0;

    for (const ajuste of AJUSTES_POR_DEFECTO) {
      const existente = await this.prisma.setting.findUnique({
        where: { key: ajuste.key },
        select: { key: true },
      });

      if (existente) continue;

      await this.prisma.setting.create({ data: ajuste });
      creados += 1;
    }

    return creados;
  }
}
