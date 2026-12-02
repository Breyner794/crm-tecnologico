import { z } from 'zod';

/**
 * Validación del entorno al arrancar. Si falta un secreto o un valor
 * es inválido, el proceso no levanta: es preferible fallar de inmediato
 * que descubrir en producción que los tokens se firman con un valor vacío.
 */

const boolish = (def: boolean) =>
  z
    .enum(['true', 'false', '1', '0', ''])
    .optional()
    .transform((v) => (v === undefined || v === '' ? def : v === 'true' || v === '1'));

const intish = (def: number, min?: number, max?: number) =>
  z
    .string()
    .optional()
    .transform((v) => (v === undefined || v === '' ? def : Number(v)))
    .pipe(
      z
        .number()
        .int()
        .min(min ?? Number.MIN_SAFE_INTEGER)
        .max(max ?? Number.MAX_SAFE_INTEGER),
    );

/** Rechaza los valores de ejemplo del .env.example. */
const secret = (minLength: number, name: string) =>
  z
    .string({ required_error: `${name} es obligatorio` })
    .min(minLength, `${name} debe tener al menos ${minLength} caracteres`)
    .refine((v) => !v.toLowerCase().startsWith('reemplazar'), {
      message: `${name} sigue con el valor de ejemplo del .env.example. Genera uno real con: openssl rand -base64 48`,
    });

export const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    PORT: intish(4000, 1, 65535),
    API_PREFIX: z.string().default('api'),
    TZ: z.string().default('America/Bogota'),

    // --- Datos ---
    DATABASE_URL: z.string().url('DATABASE_URL debe ser una URL de conexión válida'),

    REDIS_HOST: z.string().default('localhost'),
    REDIS_PORT: intish(6379, 1, 65535),
    REDIS_PASSWORD: z.string().optional(),
    REDIS_DB: intish(0, 0, 15),

    MEILI_HOST: z.string().url().default('http://localhost:7700'),
    MEILI_MASTER_KEY: z.string().optional(),
    SEARCH_ENABLED: boolish(false),

    // --- Firma de tokens ---
    JWT_ACCESS_SECRET: secret(32, 'JWT_ACCESS_SECRET'),
    JWT_ACCESS_TTL: z.string().default('15m'),
    JWT_REFRESH_SECRET: secret(32, 'JWT_REFRESH_SECRET'),
    JWT_REFRESH_TTL: z.string().default('7d'),
    JWT_ISSUER: z.string().default('crm-tecnologico'),
    JWT_AUDIENCE: z.string().default('crm-tecnologico-web'),

    PUBLIC_LINK_SECRET: secret(24, 'PUBLIC_LINK_SECRET'),
    PUBLIC_LINK_TTL_DAYS: intish(180, 1, 3650),

    ENCRYPTION_KEY: z
      .string({ required_error: 'ENCRYPTION_KEY es obligatorio' })
      .regex(
        /^[0-9a-fA-F]{64}$/,
        'ENCRYPTION_KEY debe ser 64 caracteres hexadecimales (32 bytes). Genera uno con: openssl rand -hex 32',
      ),

    // --- Políticas de acceso ---
    MAX_LOGIN_ATTEMPTS: intish(5, 1, 100),
    LOCKOUT_MINUTES: intish(15, 1, 1440),
    VERIFICATION_CODE_TTL_MINUTES: intish(30, 1, 1440),
    VERIFICATION_CODE_LENGTH: intish(6, 4, 12),
    PASSWORD_MIN_LENGTH: intish(10, 8, 128),
    THROTTLE_TTL_SECONDS: intish(60, 1, 3600),
    THROTTLE_LIMIT: intish(120, 1, 100000),

    // --- Red ---
    CORS_ORIGINS: z.string().default('http://localhost:5173'),
    FRONTEND_URL: z.string().url().default('http://localhost:5173'),
    PUBLIC_TRACKING_URL: z.string().url().default('http://localhost:5173/seguimiento'),

    // --- Correo (Brevo) ---
    BREVO_API_KEY: z.string().optional(),
    BREVO_SENDER_EMAIL: z.string().email().optional(),
    BREVO_SENDER_NAME: z.string().default('CRM Tecnológico'),
    ADMIN_NOTIFICATION_EMAIL: z.string().email().optional(),
    MAIL_ENABLED: boolish(false),

    // --- Archivos ---
    STORAGE_DRIVER: z.enum(['local', 's3']).default('local'),
    STORAGE_LOCAL_PATH: z.string().default('./storage'),
    MAX_UPLOAD_MB: intish(15, 1, 500),
    // Con el prefijo y la versión reales de la API: las rutas de
    // archivos viven en /api/v1/files, y sin la versión el valor por
    // defecto generaba enlaces que devolvían 404.
    PUBLIC_FILES_BASE_URL: z.string().default('http://localhost:4000/api/v1/files'),

    // --- Empresa ---
    COMPANY_NAME: z.string().default('Mi Taller Tecnológico'),
    COMPANY_DOCUMENT_ID: z.string().default(''),
    COMPANY_ADDRESS: z.string().default(''),
    COMPANY_PHONE: z.string().default(''),
    COMPANY_EMAIL: z.string().default(''),
    COMPANY_LOGO_PATH: z.string().optional(),
    DEFAULT_CURRENCY: z.string().length(3).default('USD'),
    DEFAULT_TAX_RATE: z
      .string()
      .optional()
      .transform((v) => (v === undefined || v === '' ? 0 : Number(v)))
      .pipe(z.number().min(0).max(100)),

    // --- Semilla ---
    SEED_ADMIN_EMAIL: z.string().email().optional(),
    SEED_ADMIN_PASSWORD: z.string().optional(),
    SEED_ADMIN_NAME: z.string().optional(),
    SEED_DEMO_DATA: boolish(false),
  })
  // Los secretos de acceso y refresco deben ser distintos: si se comparten,
  // un access token robado podría usarse para renovar sesión indefinidamente.
  .refine((env) => env.JWT_ACCESS_SECRET !== env.JWT_REFRESH_SECRET, {
    message: 'JWT_ACCESS_SECRET y JWT_REFRESH_SECRET deben ser valores distintos',
    path: ['JWT_REFRESH_SECRET'],
  })
  .refine((env) => env.PUBLIC_LINK_SECRET !== env.JWT_ACCESS_SECRET, {
    message: 'PUBLIC_LINK_SECRET debe ser distinto de JWT_ACCESS_SECRET',
    path: ['PUBLIC_LINK_SECRET'],
  })
  // Si el correo está activo, Brevo necesita credenciales completas.
  .refine(
    (env) => !env.MAIL_ENABLED || (!!env.BREVO_API_KEY && !!env.BREVO_SENDER_EMAIL),
    {
      message: 'Con MAIL_ENABLED=true debes definir BREVO_API_KEY y BREVO_SENDER_EMAIL',
      path: ['BREVO_API_KEY'],
    },
  )
  .refine((env) => !env.SEARCH_ENABLED || !!env.MEILI_MASTER_KEY, {
    message: 'Con SEARCH_ENABLED=true debes definir MEILI_MASTER_KEY',
    path: ['MEILI_MASTER_KEY'],
  });

export type Env = z.infer<typeof envSchema>;

export function validateEnv(raw: Record<string, unknown>): Env {
  const result = envSchema.safeParse(raw);

  if (!result.success) {
    const detalle = result.error.issues
      .map((i) => `  • ${i.path.join('.') || '(raíz)'}: ${i.message}`)
      .join('\n');
    throw new Error(
      `\n╭─ Configuración inválida ────────────────────────────────────╮\n` +
        `No se puede iniciar la API con el entorno actual:\n\n${detalle}\n\n` +
        `Revisa tu archivo backend/.env (parte de backend/.env.example).\n` +
        `╰─────────────────────────────────────────────────────────────╯\n`,
    );
  }

  return result.data;
}
