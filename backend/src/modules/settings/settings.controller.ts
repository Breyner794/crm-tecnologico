import { Body, Controller, Get, Param, Put } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { IsDefined } from 'class-validator';
import { Prisma } from '@prisma/client';

import { AdminOnly, Audit, CurrentUser } from '../../common/decorators';
import type { AuthenticatedUser } from '../../common/decorators';
import { SettingsService } from './settings.service';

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
