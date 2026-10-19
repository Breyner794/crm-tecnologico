import { Global, Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';

import { AuthService } from './auth.service';
import { AuthController } from './auth.controller';
import { TokenService } from './token.service';
import { JwtAuthGuard } from './guards/jwt-auth.guard';

/**
 * Global porque el guard de autenticación se registra a nivel de
 * aplicación y necesita TokenService disponible en todo el árbol.
 *
 * JwtModule se registra sin secreto: cada firma indica el suyo de forma
 * explícita (acceso o refresco), para que no se pueda firmar un token de
 * un tipo con el secreto del otro por descuido.
 */
@Global()
@Module({
  imports: [JwtModule.register({})],
  controllers: [AuthController],
  providers: [AuthService, TokenService, JwtAuthGuard],
  exports: [AuthService, TokenService, JwtAuthGuard],
})
export class AuthModule {}
