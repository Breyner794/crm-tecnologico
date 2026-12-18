import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
  type OnModuleInit,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Prisma } from '@prisma/client';

import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { FilesService } from '../files/files.service';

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
    key: 'marca.logoSidebar',
    value: '',
    description: 'Logotipo que se muestra en la barra lateral y en el acceso',
    isPublic: true,
  },
  {
    key: 'marca.favicon',
    value: '',
    description: 'Icono de la pestaña del navegador',
    isPublic: true,
  },
  {
    key: 'taller.whatsapp',
    value: '',
    description:
      'Número de WhatsApp del taller que se ofrece al cliente en el seguimiento',
    isPublic: true,
  },
  {
    key: 'taller.horarios',
    value: '',
    description: 'Horario de atención que se muestra al cliente en el seguimiento',
    isPublic: true,
  },
  {
    key: 'ordenes.diasPromesaPorDefecto',
    value: 3,
    description: 'Días que se suman por defecto a la fecha prometida de entrega',
    isPublic: false,
  },
];

/** Logotipos que se pueden reemplazar desde la interfaz. */
export const CLAVES_LOGO = {
  sidebar: 'marca.logoSidebar',
  favicon: 'marca.favicon',
} as const;

export type LogoSlot = keyof typeof CLAVES_LOGO;

/**
 * Ajustes editables desde la interfaz, para no tener que redesplegar por
 * cambiar un texto. Los marcados como públicos se pueden leer sin
 * sesión, porque alimentan el tablero y la página de seguimiento.
 */
@Injectable()
export class SettingsService implements OnModuleInit {
  private readonly logger = new Logger(SettingsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly config: ConfigService,
    private readonly files: FilesService,
  ) {}

  /**
   * Los ajustes de fábrica se aseguran al arrancar: una instalación que
   * ya existía gana los que se hayan añadido después sin volver a
   * ejecutar la semilla. Un fallo aquí no debe impedir el arranque.
   */
  async onModuleInit(): Promise<void> {
    try {
      const creados = await this.ensureDefaults();
      if (creados > 0) {
        this.logger.log(`${creados} ajuste(s) de fábrica creado(s)`);
      }
    } catch (error) {
      this.logger.warn(
        `No se pudieron asegurar los ajustes de fábrica: ${
          error instanceof Error ? error.message : error
        }`,
      );
    }
  }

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

  // ------------------------------------------------------------------
  //  Logotipos
  // ------------------------------------------------------------------

  /**
   * Sube un logotipo y lo deja guardado en el ajuste correspondiente.
   *
   * El valor del ajuste es la URL pública del archivo: tanto la barra
   * lateral como el icono de la pestaña los pide el navegador con una
   * etiqueta que no envía la autorización, y la pantalla de acceso
   * tiene que mostrar el logotipo antes de que exista sesión. Por eso
   * los dos ajustes son públicos.
   *
   * El archivo anterior se borra: de lo contrario cada cambio de
   * logotipo dejaría una copia huérfana en el almacenamiento.
   */
  async setLogo(
    slot: LogoSlot,
    archivo: Express.Multer.File | undefined,
    actor: { id: string; email: string },
  ) {
    const clave = CLAVES_LOGO[slot];

    if (!clave) {
      throw new BadRequestException('El logotipo que intentas cambiar no existe');
    }

    if (!archivo) {
      throw new BadRequestException('Debes elegir una imagen');
    }

    const anterior = await this.get<string>(clave, '');
    const guardado = await this.files.save(archivo, 'marca', slot);

    await this.asegurarAjusteDeMarca(clave);
    await this.set(clave, guardado.url, actor);
    await this.borrarArchivoDeLogo(anterior);

    return { key: clave, url: guardado.url };
  }

  /** Quita el logotipo y vuelve al icono que trae la aplicación. */
  async clearLogo(slot: LogoSlot, actor: { id: string; email: string }) {
    const clave = CLAVES_LOGO[slot];

    if (!clave) {
      throw new BadRequestException('El logotipo que intentas quitar no existe');
    }

    const anterior = await this.get<string>(clave, '');

    await this.asegurarAjusteDeMarca(clave);
    await this.set(clave, '', actor);
    await this.borrarArchivoDeLogo(anterior);

    return { key: clave, url: '' };
  }

  /**
   * Crea la fila del ajuste con su marca de público antes de escribir el
   * valor.
   *
   * `set` hace un alta genérica que deja `isPublic` en falso, y un
   * logotipo que no sea público no llega a la pantalla de acceso ni al
   * icono de la pestaña, que se piden sin sesión.
   */
  private async asegurarAjusteDeMarca(clave: string): Promise<void> {
    const porDefecto = AJUSTES_POR_DEFECTO.find((ajuste) => ajuste.key === clave);

    if (!porDefecto) return;

    await this.prisma.setting.upsert({
      where: { key: clave },
      create: porDefecto,
      update: { isPublic: porDefecto.isPublic, description: porDefecto.description },
    });
  }

  /**
   * Borra el archivo a partir de su URL pública. Solo actúa sobre
   * rutas de la carpeta de la marca: así un valor escrito a mano en el
   * ajuste no puede provocar el borrado de una evidencia o una firma.
   */
  private async borrarArchivoDeLogo(url: string): Promise<void> {
    if (!url) return;

    const indice = url.indexOf('/marca/');
    if (indice === -1) return;

    await this.files.remove(url.slice(indice + 1));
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
