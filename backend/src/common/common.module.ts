import { Global, Module } from '@nestjs/common';

import { CryptoService } from './services/crypto.service';
import { CounterService } from './services/counter.service';
import { MoneyService } from './services/money.service';

/**
 * Utilidades transversales. Es global porque la criptografía, los
 * contadores y el cálculo de importes los usan casi todos los módulos.
 */
@Global()
@Module({
  providers: [CryptoService, CounterService, MoneyService],
  exports: [CryptoService, CounterService, MoneyService],
})
export class CommonModule {}
