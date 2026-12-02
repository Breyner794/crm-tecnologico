import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';

import { AdminOnly, Audit, CurrentUser } from '../../common/decorators';
import type { AuthenticatedUser } from '../../common/decorators';
import { UsersService } from './users.service';
import {
  AdminResetPasswordDto,
  CreateUserDto,
  QueryUsersDto,
  UpdateUserDto,
} from './dto/user.dto';

/**
 * Administración del personal. Toda la sección es exclusiva del
 * administrador: crear técnicos, crear otros administradores, activar,
 * desactivar y reasignar contraseñas.
 */
@ApiTags('usuarios')
@ApiBearerAuth('access-token')
@AdminOnly()
@Controller({ path: 'usuarios', version: '1' })
export class UsersController {
  constructor(private readonly users: UsersService) {}

  @Post()
  @ApiOperation({ summary: 'Crear un usuario técnico o administrador' })
  @Audit({ action: 'user.created', entity: 'User', entityIdFrom: 'result' })
  create(@Body() dto: CreateUserDto, @CurrentUser() actor: AuthenticatedUser) {
    return this.users.create(dto, actor);
  }

  @Get()
  @ApiOperation({ summary: 'Listar el personal con filtros' })
  findAll(@Query() query: QueryUsersDto) {
    return this.users.findAll(query);
  }

  @Get('asignables')
  @ApiOperation({
    summary: 'Personal activo para los selectores de responsable y vendedor',
  })
  assignable() {
    return this.users.findAssignableStaff();
  }

  @Get(':id')
  @ApiOperation({ summary: 'Detalle de un usuario' })
  findOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.users.findOne(id);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Actualizar datos, rol o estado de un usuario' })
  @Audit({ action: 'user.updated', entity: 'User', entityIdFrom: 'params' })
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateUserDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.users.update(id, dto, actor);
  }

  @Post(':id/password')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Asignar una contraseña nueva a un usuario' })
  @Audit({
    action: 'user.password_reset_by_admin',
    entity: 'User',
    entityIdFrom: 'params',
  })
  resetPassword(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AdminResetPasswordDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.users.adminResetPassword(id, dto, actor);
  }

  @Post(':id/desbloquear')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Quitar el bloqueo por intentos fallidos' })
  @Audit({ action: 'user.unlocked', entity: 'User', entityIdFrom: 'params' })
  unlock(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.users.unlock(id, actor);
  }

  @Post(':id/reenviar-verificacion')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Reenviar el código de confirmación de correo' })
  resendVerification(@Param('id', ParseUUIDPipe) id: string) {
    return this.users.resendVerification(id);
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Dar de baja un usuario (baja lógica)' })
  @Audit({ action: 'user.deleted', entity: 'User', entityIdFrom: 'params' })
  remove(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.users.remove(id, actor);
  }

  @Post(':id/restaurar')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Restaurar un usuario dado de baja' })
  @Audit({ action: 'user.restored', entity: 'User', entityIdFrom: 'params' })
  restore(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.users.restore(id, actor);
  }
}
