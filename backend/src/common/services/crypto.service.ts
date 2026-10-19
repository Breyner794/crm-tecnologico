import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as argon2 from 'argon2';
import {
  createCipheriv,
  createDecipheriv,
  createHmac,
  randomBytes,
  randomInt,
  timingSafeEqual,
} from 'node:crypto';

/**
 * Todo lo criptográfico en un solo lugar: hash de contraseñas, cifrado
 * en reposo de datos sensibles (claves de desbloqueo de equipos),
 * códigos de verificación y firmas HMAC de los enlaces públicos.
 */
@Injectable()
export class CryptoService {
  private readonly encryptionKey: Buffer;
  private readonly publicLinkSecret: string;
  private readonly codeLength: number;

  constructor(private readonly config: ConfigService) {
    this.encryptionKey = Buffer.from(
      this.config.getOrThrow<string>('auth.encryptionKey'),
      'hex',
    );
    this.publicLinkSecret = this.config.getOrThrow<string>('auth.publicLinkSecret');
    this.codeLength = this.config.get<number>('auth.verificationCodeLength', 6);
  }

  // ------------------------------------------------------------------
  //  Contraseñas — Argon2id
  // ------------------------------------------------------------------

  async hashPassword(plain: string): Promise<string> {
    return argon2.hash(plain, {
      type: argon2.argon2id,
      memoryCost: 19456, // 19 MiB — recomendación OWASP
      timeCost: 2,
      parallelism: 1,
    });
  }

  async verifyPassword(hash: string, plain: string): Promise<boolean> {
    try {
      return await argon2.verify(hash, plain);
    } catch {
      // Un hash corrupto o de otro algoritmo no debe tumbar el login.
      return false;
    }
  }

  /**
   * Comparación de tiempo constante para códigos y tokens, de modo que
   * el tiempo de respuesta no revele cuántos caracteres coincidían.
   */
  safeEquals(a: string, b: string): boolean {
    const bufA = Buffer.from(a, 'utf8');
    const bufB = Buffer.from(b, 'utf8');
    if (bufA.length !== bufB.length) return false;
    return timingSafeEqual(bufA, bufB);
  }

  // ------------------------------------------------------------------
  //  Códigos y tokens opacos
  // ------------------------------------------------------------------

  /** Código numérico para confirmar correo o recuperar contraseña. */
  generateVerificationCode(): string {
    let code = '';
    for (let i = 0; i < this.codeLength; i += 1) {
      code += randomInt(0, 10).toString();
    }
    return code;
  }

  /** Token opaco e imposible de enumerar para los enlaces de seguimiento. */
  generateOpaqueToken(bytes = 32): string {
    return randomBytes(bytes).toString('base64url');
  }

  /**
   * Hash determinista (SHA-256 con clave) para guardar códigos y refresh
   * tokens. No se usa Argon2 aquí porque hay que poder buscar por valor.
   */
  hashToken(value: string): string {
    return createHmac('sha256', this.publicLinkSecret).update(value).digest('hex');
  }

  // ------------------------------------------------------------------
  //  Firma de enlaces públicos
  //  El cliente recibe `<token>.<firma>`: aunque adivinara un token,
  //  sin la firma la petición se rechaza antes de tocar la base de datos.
  // ------------------------------------------------------------------

  signPublicLink(token: string): string {
    const signature = createHmac('sha256', this.publicLinkSecret)
      .update(token)
      .digest('base64url');
    return `${token}.${signature}`;
  }

  verifyPublicLink(signed: string): string | null {
    const separator = signed.lastIndexOf('.');
    if (separator <= 0) return null;

    const token = signed.slice(0, separator);
    const signature = signed.slice(separator + 1);

    const expected = createHmac('sha256', this.publicLinkSecret)
      .update(token)
      .digest('base64url');

    return this.safeEquals(signature, expected) ? token : null;
  }

  // ------------------------------------------------------------------
  //  Cifrado reversible en reposo — AES-256-GCM
  //  Para datos que hay que poder leer de vuelta: PIN de desbloqueo
  //  del equipo, credenciales compartidas de portales de fabricante.
  // ------------------------------------------------------------------

  encrypt(plain: string): string {
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', this.encryptionKey, iv);
    const encrypted = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
    const authTag = cipher.getAuthTag();

    // Formato: v1.<iv>.<authTag>.<contenido> — el prefijo permite rotar
    // el algoritmo más adelante sin romper los datos existentes.
    return [
      'v1',
      iv.toString('base64url'),
      authTag.toString('base64url'),
      encrypted.toString('base64url'),
    ].join('.');
  }

  decrypt(payload: string): string | null {
    try {
      const [version, ivPart, tagPart, dataPart] = payload.split('.');
      if (version !== 'v1' || !ivPart || !tagPart || !dataPart) return null;

      const decipher = createDecipheriv(
        'aes-256-gcm',
        this.encryptionKey,
        Buffer.from(ivPart, 'base64url'),
      );
      decipher.setAuthTag(Buffer.from(tagPart, 'base64url'));

      return Buffer.concat([
        decipher.update(Buffer.from(dataPart, 'base64url')),
        decipher.final(),
      ]).toString('utf8');
    } catch {
      // Dato alterado o cifrado con otra clave: se trata como ausente.
      return null;
    }
  }
}
