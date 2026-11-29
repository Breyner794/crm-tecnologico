import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { ValidationPipe, VersioningType } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { Logger } from 'nestjs-pino';
import helmet from 'helmet';
import compression from 'compression';
import cookieParser from 'cookie-parser';

import { AppModule } from './app.module';

async function bootstrap() {
  const app = await NestFactory.create(AppModule, {
    bufferLogs: true,
    // Necesario para que el filtro de errores pueda registrar fallos
    // ocurridos durante el arranque de los módulos.
    abortOnError: false,
  });

  app.useLogger(app.get(Logger));

  const config = app.get(ConfigService);
  const prefix = config.get<string>('app.apiPrefix', 'api');
  const port = config.get<number>('app.port', 4000);
  const corsOrigins = config.get<string[]>('app.corsOrigins', []);
  const isProduction = config.get<boolean>('app.isProduction', false);

  // --- Cabeceras de seguridad ---
  app.use(
    helmet({
      // La API sirve JSON y archivos; no renderiza HTML propio.
      contentSecurityPolicy: isProduction ? undefined : false,
      crossOriginResourcePolicy: { policy: 'cross-origin' },
    }),
  );
  app.use(compression());
  app.use(cookieParser());

  app.setGlobalPrefix(prefix, {
    // El tablero público y el seguimiento del cliente viven fuera de /api
    // para que las URLs que se entregan sean cortas y legibles.
    exclude: ['health', 'health/ready'],
  });

  app.enableVersioning({ type: VersioningType.URI, defaultVersion: '1' });

  app.enableCors({
    origin: (origin, callback) => {
      // Permite herramientas sin origen (curl, Postman) y los orígenes listados.
      if (!origin || corsOrigins.includes(origin)) return callback(null, true);
      return callback(new Error(`Origen no permitido por CORS: ${origin}`), false);
    },
    credentials: true,
    methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-Request-Id', 'X-Signature'],
    exposedHeaders: ['X-Request-Id', 'Content-Disposition'],
    maxAge: 86400,
  });

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      // Rechaza explícitamente campos no declarados en el DTO: si alguien
      // inyecta `role` desde fuera de la webapp, la petición falla.
      forbidNonWhitelisted: true,
      transform: true,
      transformOptions: { enableImplicitConversion: true },
      validationError: { target: false, value: false },
    }),
  );

  app.enableShutdownHooks();

  // --- Documentación interactiva (solo fuera de producción) ---
  if (!isProduction) {
    const swaggerConfig = new DocumentBuilder()
      .setTitle('CRM Tecnológico — API')
      .setDescription(
        'Gestión de órdenes de servicio, inventario multipropósito, ventas, ' +
          'garantías, auditoría y seguimiento público de tickets.',
      )
      .setVersion('1.0')
      .addBearerAuth(
        { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' },
        'access-token',
      )
      .addTag('auth', 'Autenticación, verificación de correo y recuperación')
      .addTag('usuarios', 'Personal interno y roles')
      .addTag('clientes', 'Clientes y sus equipos')
      .addTag('ordenes', 'Órdenes de servicio / tickets')
      .addTag('inventario', 'Catálogo nuevo y de segunda mano')
      .addTag('ventas', 'Ventas a distribuidor y cliente final')
      .addTag('garantias', 'Control de garantías')
      .addTag('reportes', 'Reportes semanales, mensuales y métricas')
      .addTag('auditoria', 'Registro de actividad')
      .addTag('errores', 'Registro de errores críticos')
      .addTag('ayuda', 'Enlaces y documentación técnica')
      .addTag('plantillas', 'Plantillas de correos y documentos')
      .addTag('publico', 'Seguimiento del cliente y tablero de pendientes')
      .build();

    const document = SwaggerModule.createDocument(app, swaggerConfig);
    SwaggerModule.setup(`${prefix}/docs`, app, document, {
      swaggerOptions: { persistAuthorization: true },
    });
  }

  await app.listen(port, '0.0.0.0');

  const logger = app.get(Logger);
  logger.log(`API escuchando en http://localhost:${port}/${prefix}`);
  if (!isProduction) {
    logger.log(`Documentación en http://localhost:${port}/${prefix}/docs`);
  }
}

bootstrap().catch((error) => {
  // Si el fallo es de configuración el mensaje ya viene formateado.
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
