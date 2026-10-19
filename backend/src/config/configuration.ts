import { registerAs } from '@nestjs/config';
import type { Env } from './env.validation';

/**
 * Configuración tipada agrupada por dominio. Los servicios la consumen
 * con `ConfigService.get('auth.accessTtl')` en lugar de leer `process.env`
 * suelto, así un renombre de variable se detecta al compilar.
 */

const env = () => process.env as unknown as Env;

export const appConfig = registerAs('app', () => ({
  env: env().NODE_ENV,
  isProduction: env().NODE_ENV === 'production',
  port: Number(env().PORT),
  apiPrefix: env().API_PREFIX,
  timezone: env().TZ,
  frontendUrl: env().FRONTEND_URL,
  publicTrackingUrl: env().PUBLIC_TRACKING_URL,
  corsOrigins: String(env().CORS_ORIGINS)
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean),
  throttle: {
    ttl: Number(env().THROTTLE_TTL_SECONDS),
    limit: Number(env().THROTTLE_LIMIT),
  },
}));

export const authConfig = registerAs('auth', () => ({
  accessSecret: env().JWT_ACCESS_SECRET,
  accessTtl: env().JWT_ACCESS_TTL,
  refreshSecret: env().JWT_REFRESH_SECRET,
  refreshTtl: env().JWT_REFRESH_TTL,
  issuer: env().JWT_ISSUER,
  audience: env().JWT_AUDIENCE,
  publicLinkSecret: env().PUBLIC_LINK_SECRET,
  publicLinkTtlDays: Number(env().PUBLIC_LINK_TTL_DAYS),
  encryptionKey: env().ENCRYPTION_KEY,
  maxLoginAttempts: Number(env().MAX_LOGIN_ATTEMPTS),
  lockoutMinutes: Number(env().LOCKOUT_MINUTES),
  verificationCodeTtlMinutes: Number(env().VERIFICATION_CODE_TTL_MINUTES),
  verificationCodeLength: Number(env().VERIFICATION_CODE_LENGTH),
  passwordMinLength: Number(env().PASSWORD_MIN_LENGTH),
}));

export const redisConfig = registerAs('redis', () => ({
  host: env().REDIS_HOST,
  port: Number(env().REDIS_PORT),
  password: env().REDIS_PASSWORD || undefined,
  db: Number(env().REDIS_DB),
}));

export const searchConfig = registerAs('search', () => ({
  enabled: String(env().SEARCH_ENABLED) === 'true',
  host: env().MEILI_HOST,
  apiKey: env().MEILI_MASTER_KEY,
}));

export const mailConfig = registerAs('mail', () => ({
  enabled: String(env().MAIL_ENABLED) === 'true',
  brevoApiKey: env().BREVO_API_KEY,
  senderEmail: env().BREVO_SENDER_EMAIL,
  senderName: env().BREVO_SENDER_NAME,
  adminEmail: env().ADMIN_NOTIFICATION_EMAIL,
}));

export const storageConfig = registerAs('storage', () => ({
  driver: env().STORAGE_DRIVER,
  localPath: env().STORAGE_LOCAL_PATH,
  maxUploadBytes: Number(env().MAX_UPLOAD_MB) * 1024 * 1024,
  // Se quita la barra final si viene: las rutas se construyen con
  // `${base}/${ruta}` y una barra doble rompe el servidor de archivos.
  publicBaseUrl: String(env().PUBLIC_FILES_BASE_URL).replace(/\/+$/, ''),
}));

export const companyConfig = registerAs('company', () => ({
  name: env().COMPANY_NAME,
  documentId: env().COMPANY_DOCUMENT_ID,
  address: env().COMPANY_ADDRESS,
  phone: env().COMPANY_PHONE,
  email: env().COMPANY_EMAIL,
  logoPath: env().COMPANY_LOGO_PATH || undefined,
  currency: env().DEFAULT_CURRENCY,
  taxRate: Number(env().DEFAULT_TAX_RATE),
}));

export const allConfigs = [
  appConfig,
  authConfig,
  redisConfig,
  searchConfig,
  mailConfig,
  storageConfig,
  companyConfig,
];
