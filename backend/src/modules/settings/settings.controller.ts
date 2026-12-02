import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Post,
  Put,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  ApiBearerAuth,
  ApiBody,
  ApiConsumes,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { IsDefined } from 'class-validator';
import { Prisma } from '@prisma/client';

import { AdminOnly, Audit, CurrentUser } from '../../common/decorators';
import type { AuthenticatedUser } from '../../common/decorators';
import { SettingsService } from './settings.service';
import type { LogoSlot } from './settings.service';

class SetSettingDto {
  @IsDefined({ message: 'Debes enviar el valor del ajuste' })
  value: Prisma.InputJsonValue;
}

@ApiTags('configuracion')
@ApiBearerAuth('access-token')
@AdminOnly()
@Controller({ path: 'configuracion', version: '1' })
export class SettingsController {
  constructor(private readonly settings: SettingsService) {}

  @Get()
  @ApiOperation({ summary: 'Datos de la empresa y ajustes editables' })
  findAll() {
    return this.settings.findAll();
  }

  // ------------------------------------------------------------------
  //  Logotipos
  // ------------------------------------------------------------------

  @Post('marca/:slot')
  @UseInterceptors(FileInterceptor('file'))
  @ApiConsumes('multipart/form-data')
  @ApiOperation({ summary: 'Cambiar el logotipo de la barra lateral o el favicon' })
  @ApiBody({
    schema: {
      type: 'object',
      properties: { file: { type: 'string', format: 'binary' } },
    },
  })
  @Audit({ action: 'settings.updated', entity: 'Setting', entityIdFrom: 'params' })
  setLogo(
    @Param('slot') slot: LogoSlot,
    @UploadedFile() file: Express.Multer.File,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.settings.setLogo(slot, file, actor);
  }

  @Delete('marca/:slot')
  @ApiOperation({ summary: 'Volver al logotipo que trae la aplicación' })
  @Audit({ action: 'settings.updated', entity: 'Setting', entityIdFrom: 'params' })
  clearLogo(@Param('slot') slot: LogoSlot, @CurrentUser() actor: AuthenticatedUser) {
    return this.settings.clearLogo(slot, actor);
  }

  @Put(':key')
  @ApiOperation({ summary: 'Cambiar el valor de un ajuste' })
  @Audit({ action: 'settings.updated', entity: 'Setting', entityIdFrom: 'params' })
  set(
    @Param('key') key: string,
    @Body() dto: SetSettingDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.settings.set(key, dto.value, actor);
  }
}
