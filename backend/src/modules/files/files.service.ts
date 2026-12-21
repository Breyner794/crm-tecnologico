import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { randomUUID } from 'node:crypto';
import { createReadStream, existsSync } from 'node:fs';
import { mkdir, stat, unlink, writeFile } from 'node:fs/promises';
import { extname, join, normalize, resolve, sep } from 'node:path';

/** Tipos permitidos por carpeta de destino. */
const TIPOS_PERMITIDOS: Record<string, string[]> = {
  // Evidencias del antes y el después: imágenes y vídeos cortos.
  evidencias: [
    'image/jpeg',
    'image/png',
    'image/webp',
    'image/heic',
    'image/gif',
    'video/mp4',
    'video/quicktime',
  ],
  // Documentación técnica: manuales, controladores, utilidades.
  documentacion: [
    'application/pdf',
    'application/zip',
    'application/x-zip-compressed',
    'application/x-7z-compressed',
    'application/vnd.rar',
    'application/octet-stream',
    'text/plain',
    'image/jpeg',
    'image/png',
    'image/webp',
    'application/msword',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.ms-excel',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  ],
  // Firmas de entrega capturadas en pantalla.
  firmas: ['image/png', 'image/jpeg', 'image/webp'],
  // Logotipos de la marca del taller: el de la barra lateral y el icono
  // de la pestaña. Sin SVG a propósito: un SVG es código que el
  // navegador ejecuta y estos archivos se sirven sin sesión.
  marca: [
    'image/png',
    'image/webp',
    'image/jpeg',
    'image/x-icon',
    'image/vnd.microsoft.icon',
  ],
};

/** Extensiones que nunca se aceptan, por mucho que el tipo declarado cuadre. */
const EXTENSIONES_BLOQUEADAS = new Set([
  '.exe',
  '.bat',
  '.cmd',
  '.com',
  '.scr',
  '.msi',
  '.ps1',
  '.sh',
  '.js',
  '.vbs',
  '.jar',
  '.html',
  '.htm',
  '.svg',
  '.php',
]);

export interface ArchivoSubido {
  url: string;
  path: string;
  fileName: string;
  originalName: string;
  mimeType: string;
  sizeBytes: number;
}

/**
 * Almacenamiento de archivos.
 *
 * Por ahora guarda en disco local, que es lo razonable para un taller.
 * La interfaz está pensada para poder cambiar a S3 sin tocar quien la
 * usa: el resto del código solo maneja la ruta que devuelve.
 *
 * Los nombres se generan, nunca se reutiliza el que trae el usuario:
 * así se evitan colisiones y los intentos de salir del directorio con
 * nombres como "../../.env".
 */
@Injectable()
export class FilesService {
  private readonly logger = new Logger(FilesService.name);
  private readonly rutaBase: string;
  private readonly maxBytes: number;
  private readonly urlBase: string;

  constructor(private readonly config: ConfigService) {
    this.rutaBase = resolve(this.config.get<string>('storage.localPath', './storage'));
    this.maxBytes = this.config.get<number>('storage.maxUploadBytes', 15 * 1024 * 1024);
    this.urlBase = this.config.get<string>(
      'storage.publicBaseUrl',
      'http://localhost:4000/api/v1/files',
    );
  }

  // ------------------------------------------------------------------

  async save(
    archivo: { originalname: string; mimetype: string; size: number; buffer: Buffer },
    carpeta: keyof typeof TIPOS_PERMITIDOS,
    subcarpeta?: string,
  ): Promise<ArchivoSubido> {
    this.validar(archivo, carpeta);

    // Se organiza por año y mes: un taller acumula miles de fotos y un
    // solo directorio plano se vuelve inmanejable.
    const ahora = new Date();
    const periodo = `${ahora.getFullYear()}-${String(ahora.getMonth() + 1).padStart(2, '0')}`;

    const extension = this.extensionSegura(archivo.originalname, archivo.mimetype);
    const nombreGenerado = `${randomUUID()}${extension}`;

    const partesRelativas = [carpeta, periodo, this.sanitizarSegmento(subcarpeta)]
      .filter((p): p is string => !!p)
      .join('/');

    const directorio = join(this.rutaBase, partesRelativas);
    await mkdir(directorio, { recursive: true });

    const rutaCompleta = join(directorio, nombreGenerado);
    await writeFile(rutaCompleta, archivo.buffer);

    const rutaRelativa = `${partesRelativas}/${nombreGenerado}`;

    this.logger.log(
      `Archivo guardado: ${rutaRelativa} (${this.formatearTamano(archivo.size)})`,
    );

    return {
      url: `${this.urlBase}/${rutaRelativa}`,
      path: rutaRelativa,
      fileName: nombreGenerado,
      originalName: archivo.originalname,
      mimeType: archivo.mimetype,
      sizeBytes: archivo.size,
    };
  }

  /**
   * Devuelve un flujo de lectura del archivo. La ruta se normaliza y se
   * comprueba que siga dentro del directorio de almacenamiento: sin esa
   * comprobación, una ruta con ".." permitiría leer cualquier archivo
   * del servidor.
   */
  async getReadStream(rutaRelativa: string) {
    const rutaSegura = this.resolverRutaSegura(rutaRelativa);

    if (!existsSync(rutaSegura)) {
      throw new NotFoundException('El archivo solicitado no existe');
    }

    const informacion = await stat(rutaSegura);

    if (!informacion.isFile()) {
      throw new BadRequestException('La ruta solicitada no es un archivo');
    }

    return {
      stream: createReadStream(rutaSegura),
      sizeBytes: informacion.size,
      fileName: rutaRelativa.split('/').pop() ?? 'archivo',
    };
  }

  /**
   * Ruta absoluta de un archivo guardado, o `null` si no existe. Para
   * quien necesita leerlo del disco directamente (el logo en los PDF).
   */
  absolutePath(rutaRelativa: string): string | null {
    try {
      const ruta = this.resolverRutaSegura(rutaRelativa);
      return existsSync(ruta) ? ruta : null;
    } catch {
      return null;
    }
  }

  async remove(rutaRelativa: string): Promise<void> {
    const rutaSegura = this.resolverRutaSegura(rutaRelativa);

    if (!existsSync(rutaSegura)) return;

    try {
      await unlink(rutaSegura);
      this.logger.log(`Archivo eliminado: ${rutaRelativa}`);
    } catch (error) {
      // No se propaga: el registro en base de datos ya se borró y el
      // archivo huérfano no impide seguir operando.
      this.logger.warn(
        `No se pudo eliminar ${rutaRelativa}: ${
          error instanceof Error ? error.message : error
        }`,
      );
    }
  }

  // ------------------------------------------------------------------
  //  Validación
  // ------------------------------------------------------------------

  private validar(
    archivo: { originalname: string; mimetype: string; size: number },
    carpeta: string,
  ): void {
    if (!archivo.size) {
      throw new BadRequestException('El archivo está vacío');
    }

    if (archivo.size > this.maxBytes) {
      throw new BadRequestException(
        `El archivo pesa ${this.formatearTamano(archivo.size)} y el máximo ` +
          `permitido es ${this.formatearTamano(this.maxBytes)}`,
      );
    }

    const extension = extname(archivo.originalname).toLowerCase();

    if (EXTENSIONES_BLOQUEADAS.has(extension)) {
      throw new BadRequestException(
        `Los archivos ${extension} no se aceptan por seguridad. Si necesitas ` +
          `compartir una herramienta, súbela comprimida en .zip.`,
      );
    }

    const permitidos = TIPOS_PERMITIDOS[carpeta];

    if (!permitidos) {
      throw new BadRequestException(`Destino de archivo no válido: ${carpeta}`);
    }

    if (!permitidos.includes(archivo.mimetype)) {
      throw new BadRequestException(
        `El tipo de archivo "${archivo.mimetype}" no se acepta en ${carpeta}. ` +
          `Tipos admitidos: ${permitidos.join(', ')}.`,
      );
    }
  }

  /** Extensión a partir del tipo declarado, con la del nombre como respaldo. */
  private extensionSegura(nombreOriginal: string, mimeType: string): string {
    const porTipo: Record<string, string> = {
      'image/jpeg': '.jpg',
      'image/png': '.png',
      'image/webp': '.webp',
      'image/heic': '.heic',
      'image/gif': '.gif',
      'video/mp4': '.mp4',
      'video/quicktime': '.mov',
      'application/pdf': '.pdf',
      'application/zip': '.zip',
      'image/x-icon': '.ico',
      'image/vnd.microsoft.icon': '.ico',
      'text/plain': '.txt',
    };

    if (porTipo[mimeType]) return porTipo[mimeType];

    const extension = extname(nombreOriginal).toLowerCase();

    // Solo letras y números, de 1 a 8 caracteres: descarta nombres
    // construidos para confundir al servidor de archivos.
    return /^\.[a-z0-9]{1,8}$/.test(extension) ? extension : '.bin';
  }

  /**
   * Comprueba que la ruta pedida no se escape del directorio base.
   * Es la defensa contra las rutas con "../".
   */
  private resolverRutaSegura(rutaRelativa: string): string {
    const limpia = normalize(rutaRelativa).replace(/^(\.\.(\/|\\|$))+/, '');
    const resuelta = resolve(this.rutaBase, limpia);

    if (resuelta !== this.rutaBase && !resuelta.startsWith(this.rutaBase + sep)) {
      throw new BadRequestException('La ruta del archivo no es válida');
    }

    return resuelta;
  }

  private sanitizarSegmento(valor?: string): string | undefined {
    if (!valor) return undefined;

    const limpio = valor.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 60);
    return limpio || undefined;
  }

  private formatearTamano(bytes: number): string {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }
}
