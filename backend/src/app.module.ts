import { Module } from '@nestjs/common';
import { APP_FILTER, APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { ScheduleModule } from '@nestjs/schedule';
import { BullModule } from '@nestjs/bullmq';
import { LoggerModule } from 'nestjs-pino';
import { randomUUID } from 'node:crypto';

import { allConfigs } from './config/configuration';
import { validateEnv } from './config/env.validation';

import { PrismaModule } from './prisma/prisma.module';
import { CommonModule } from './common/common.module';
import { AllExceptionsFilter } from './common/filters/all-exceptions.filter';
import { AuditInterceptor } from './common/interceptors/audit.interceptor';
import { JwtAuthGuard } from './modules/auth/guards/jwt-auth.guard';
import { RolesGuard } from './common/guards/roles.guard';

import { AuthModule } from './modules/auth/auth.module';
import { UsersModule } from './modules/users/users.module';
import { CustomersModule } from './modules/customers/customers.module';
import { EquipmentModule } from './modules/equipment/equipment.module';
import { OrdersModule } from './modules/orders/orders.module';
import { InventoryModule } from './modules/inventory/inventory.module';
import { SalesModule } from './modules/sales/sales.module';
import { WarrantiesModule } from './modules/warranties/warranties.module';
import { ReportsModule } from './modules/reports/reports.module';
import { AuditModule } from './modules/audit/audit.module';
import { ErrorLogsModule } from './modules/error-logs/error-logs.module';
import { HelpModule } from './modules/help/help.module';
import { PublicModule } from './modules/public/public.module';
import { MailModule } from './modules/mail/mail.module';
import { SearchModule } from './modules/search/search.module';
import { DocumentsModule } from './modules/documents/documents.module';
import { FilesModule } from './modules/files/files.module';
import { SettingsModule } from './modules/settings/settings.module';
import { NumberingModule } from './modules/numbering/numbering.module';
import { TemplatesModule } from './modules/templates/templates.module';
import { HealthModule } from './modules/health/health.module';
import { MaintenanceModule } from './modules/maintenance/maintenance.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      cache: true,
      load: allConfigs,
      validate: validateEnv,
      envFilePath: ['.env'],
    }),

    // --- Registro estructurado ---
    LoggerModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        pinoHttp: {
          level: config.get('app.isProduction') ? 'info' : 'debug',
          transport: config.get('app.isProduction')
            ? undefined
            : {
                target: 'pino-pretty',
                options: { singleLine: true, translateTime: 'HH:MM:ss' },
              },
          // Cada petición lleva un identificador que viaja hasta el
          // registro de auditoría y de errores.
          genReqId: (req, res) => {
            const existing = (req.headers['x-request-id'] as string) || randomUUID();
            res.setHeader('X-Request-Id', existing);
            return existing;
          },
          // Nunca registrar credenciales ni tokens en los logs.
          redact: {
            paths: [
              'req.headers.authorization',
              'req.headers.cookie',
              'req.body.password',
              'req.body.currentPassword',
              'req.body.newPassword',
              'req.body.confirmPassword',
              'req.body.code',
              'req.body.token',
              'req.body.refreshToken',
              'req.body.accessCredentials',
              'res.headers["set-cookie"]',
            ],
            censor: '[oculto]',
          },
          autoLogging: {
            ignore: (req) => req.url === '/health' || req.url === '/health/ready',
          },
        },
      }),
    }),

    // --- Límite de peticiones por IP ---
    ThrottlerModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        throttlers: [
          {
            ttl: config.get<number>('app.throttle.ttl', 60) * 1000,
            limit: config.get<number>('app.throttle.limit', 120),
          },
        ],
      }),
    }),

    // --- Colas para correos, reindexado y reportes pesados ---
    BullModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        connection: {
          host: config.get<string>('redis.host'),
          port: config.get<number>('redis.port'),
          password: config.get<string>('redis.password'),
          db: config.get<number>('redis.db'),
          maxRetriesPerRequest: null,
        },
        defaultJobOptions: {
          attempts: 3,
          backoff: { type: 'exponential', delay: 5000 },
          removeOnComplete: { age: 86400, count: 1000 },
          removeOnFail: { age: 604800 },
        },
      }),
    }),

    ScheduleModule.forRoot(),

    PrismaModule,
    CommonModule,

    // --- Infraestructura compartida ---
    MailModule,
    SearchModule,
    FilesModule,
    DocumentsModule,
    SettingsModule,
    NumberingModule,
    TemplatesModule,
    AuditModule,
    ErrorLogsModule,

    // --- Dominio ---
    AuthModule,
    UsersModule,
    CustomersModule,
    EquipmentModule,
    OrdersModule,
    InventoryModule,
    SalesModule,
    WarrantiesModule,
    ReportsModule,
    HelpModule,
    PublicModule,
    MaintenanceModule,

    HealthModule,
  ],
  providers: [
    // El orden importa: primero se identifica al usuario (JwtAuthGuard),
    // después se valida su rol (RolesGuard).
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_GUARD, useClass: RolesGuard },

    { provide: APP_FILTER, useClass: AllExceptionsFilter },
    { provide: APP_INTERCEPTOR, useClass: AuditInterceptor },
  ],
})
export class AppModule {}
