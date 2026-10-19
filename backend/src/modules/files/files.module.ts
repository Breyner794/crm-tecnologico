import { Global, Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { MulterModule } from '@nestjs/platform-express';
import { memoryStorage } from 'multer';

import { FilesService } from './files.service';
import { FilesController } from './files.controller';

@Global()
@Module({
  imports: [
    MulterModule.registerAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        // En memoria: el servicio valida tipo y tamaño antes de escribir
        // nada en disco, así un archivo rechazado no deja basura.
        storage: memoryStorage(),
        limits: {
          fileSize: config.get<number>('storage.maxUploadBytes', 15 * 1024 * 1024),
          files: 1,
        },
      }),
    }),
  ],
  controllers: [FilesController],
  providers: [FilesService],
  exports: [FilesService],
})
export class FilesModule {}
