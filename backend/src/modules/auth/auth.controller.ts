import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  Req,
  Res,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Throttle } from '@nestjs/throttler';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';

import { CurrentUser, Public, RequestWithUser } from '../../common/decorators';
import { AuthService } from './auth.service';
import {
  ChangePasswordDto,
  ConfirmEmailDto,
  ConfirmPasswordResetDto,
  LoginDto,
  LoginResponse,
  RefreshTokenDto,
  RequestEmailVerificationDto,
  RequestPasswordResetDto,
} from './dto/auth.dto';

const COOKIE_REFRESH = 'refresh_token';

@ApiTags('auth')
@Controller({ path: 'auth', version: '1' })
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly config: ConfigService,
  ) {}

  // ------------------------------------------------------------------
  //  Acceso
  // ------------------------------------------------------------------

  @Public()
  // Límite estricto: el login es el blanco natural de la fuerza bruta.
  @Throttle({ default: { limit: 8, ttl: 60_000 } })
  @Post('login')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Iniciar sesión (solo personal interno)' })
  @ApiResponse({ status: 200, type: LoginResponse })
  async login(
    @Body() dto: LoginDto,
    @Req() request: RequestWithUser,
    @Res({ passthrough: true }) response: Response,
  ) {
    const resultado = await this.auth.login(dto, this.context(request));
    this.setRefreshCookie(response, resultado.refreshToken);
    return resultado;
  }

  @Public()
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Renovar el token de acceso' })
  async refresh(
    @Body() dto: RefreshTokenDto,
    @Req() request: RequestWithUser,
    @Res({ passthrough: true }) response: Response,
  ) {
    const token = dto.refreshToken ?? this.readRefreshCookie(request);
    const par = await this.auth.refresh(token ?? '', this.context(request));
    this.setRefreshCookie(response, par.refreshToken);
    return par;
  }

  @ApiBearerAuth('access-token')
  @Post('logout')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Cerrar la sesión actual' })
  async logout(
    @Body() dto: RefreshTokenDto,
    @Req() request: RequestWithUser,
    @Res({ passthrough: true }) response: Response,
    @CurrentUser('id') userId: string,
  ) {
    const token = dto.refreshToken ?? this.readRefreshCookie(request);
    const resultado = await this.auth.logout(token, userId);
    this.clearRefreshCookie(response);
    return resultado;
  }

  @ApiBearerAuth('access-token')
  @Post('logout-todo')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Cerrar la sesión en todos los dispositivos' })
  async logoutAll(
    @CurrentUser('id') userId: string,
    @Res({ passthrough: true }) response: Response,
  ) {
    const resultado = await this.auth.logoutAll(userId);
    this.clearRefreshCookie(response);
    return resultado;
  }

  @ApiBearerAuth('access-token')
  @Get('sesiones')
  @ApiOperation({ summary: 'Sesiones activas de la cuenta' })
  sessions(@CurrentUser('id') userId: string) {
    return this.auth.listSessions(userId);
  }

  // ------------------------------------------------------------------
  //  Confirmación de correo
  // ------------------------------------------------------------------

  @Public()
  @Throttle({ default: { limit: 5, ttl: 300_000 } })
  @Post('verificar-correo/solicitar')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Reenviar el código de confirmación de correo' })
  requestVerification(@Body() dto: RequestEmailVerificationDto) {
    return this.auth.requestEmailVerification(dto.email);
  }

  @Public()
  @Throttle({ default: { limit: 10, ttl: 300_000 } })
  @Post('verificar-correo/confirmar')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Confirmar el correo con el código recibido' })
  confirmEmail(@Body() dto: ConfirmEmailDto, @Req() request: RequestWithUser) {
    return this.auth.confirmEmail(dto, this.context(request));
  }

  // ------------------------------------------------------------------
  //  Recuperación de contraseña
  // ------------------------------------------------------------------

  @Public()
  @Throttle({ default: { limit: 5, ttl: 300_000 } })
  @Post('recuperar/solicitar')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Pedir el código para restablecer la contraseña' })
  requestReset(@Body() dto: RequestPasswordResetDto, @Req() request: RequestWithUser) {
    return this.auth.requestPasswordReset(dto.email, this.context(request));
  }

  @Public()
  @Throttle({ default: { limit: 10, ttl: 300_000 } })
  @Post('recuperar/confirmar')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Establecer la contraseña nueva con el código' })
  async confirmReset(
    @Body() dto: ConfirmPasswordResetDto,
    @Req() request: RequestWithUser,
    @Res({ passthrough: true }) response: Response,
  ) {
    const resultado = await this.auth.confirmPasswordReset(dto, this.context(request));
    this.clearRefreshCookie(response);
    return resultado;
  }

  // ------------------------------------------------------------------
  //  Cuenta
  // ------------------------------------------------------------------

  @ApiBearerAuth('access-token')
  @Get('perfil')
  @ApiOperation({ summary: 'Datos de la sesión actual' })
  profile(@CurrentUser('id') userId: string) {
    return this.auth.getProfile(userId);
  }

  @ApiBearerAuth('access-token')
  @Post('cambiar-password')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Cambiar la contraseña con la sesión abierta' })
  async changePassword(
    @Body() dto: ChangePasswordDto,
    @CurrentUser('id') userId: string,
    @Req() request: RequestWithUser,
    @Res({ passthrough: true }) response: Response,
  ) {
    const resultado = await this.auth.changePassword(userId, dto, this.context(request));
    this.clearRefreshCookie(response);
    return resultado;
  }

  @ApiBearerAuth('access-token')
  @Delete('sesiones')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Revocar todas las sesiones de la cuenta' })
  revokeSessions(
    @CurrentUser('id') userId: string,
    @Res({ passthrough: true }) response: Response,
  ) {
    this.clearRefreshCookie(response);
    return this.auth.logoutAll(userId);
  }

  // ------------------------------------------------------------------
  //  Cookie de renovación
  //  Se guarda en una cookie httpOnly para que el JavaScript de la
  //  página no pueda leerla; el token de acceso vive solo en memoria.
  // ------------------------------------------------------------------

  private setRefreshCookie(response: Response, token: string): void {
    const esProduccion = this.config.get<boolean>('app.isProduction', false);

    response.cookie(COOKIE_REFRESH, token, {
      httpOnly: true,
      secure: esProduccion,
      sameSite: esProduccion ? 'strict' : 'lax',
      path: '/',
      maxAge: 7 * 24 * 60 * 60 * 1000,
    });
  }

  private clearRefreshCookie(response: Response): void {
    response.clearCookie(COOKIE_REFRESH, { path: '/' });
  }

  private readRefreshCookie(request: RequestWithUser): string | undefined {
    const cookies = (request as unknown as { cookies?: Record<string, string> }).cookies;
    return cookies?.[COOKIE_REFRESH];
  }

  private context(request: RequestWithUser) {
    return {
      ipAddress: request.ip,
      userAgent: request.headers?.['user-agent'] as string | undefined,
    };
  }
}
