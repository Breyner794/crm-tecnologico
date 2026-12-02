import { BadRequestException, Injectable } from '@nestjs/common';
import { Prisma, PriceTier, UserRole } from '@prisma/client';

type Decimal = Prisma.Decimal;
const D = Prisma.Decimal;

/** Lo mínimo que se necesita de un artículo para resolver su precio. */
export interface PriceableItem {
  id?: string;
  name?: string;
  sku?: string | null;
  costPrice: Decimal | number | string;
  priceDistributor: Decimal | number | string;
  priceDistributorMin: Decimal | number | string;
  priceEndUser: Decimal | number | string;
  priceEndUserMin: Decimal | number | string;
  taxRate?: Decimal | number | string;
}

export interface LineTotals {
  unitPrice: Decimal;
  unitCost: Decimal;
  lineTotal: Decimal;
  lineCost: Decimal;
  discount: Decimal;
  profit: Decimal;
}

/**
 * Cálculo de importes y aplicación de la política de precios.
 *
 * Los cuatro niveles (distribuidor, mínimo distribuidor, cliente final,
 * mínimo cliente final) los define manualmente el administrador en cada
 * artículo. Este servicio es el que impide que una venta salga por
 * debajo del mínimo autorizado para el nivel elegido.
 */
@Injectable()
export class MoneyService {
  /** Convierte cualquier entrada numérica a Decimal sin perder centavos. */
  dec(value: Decimal | number | string | null | undefined): Decimal {
    if (value === null || value === undefined || value === '') return new D(0);
    return new D(value as Prisma.Decimal.Value);
  }

  /** Redondea a 2 decimales con el criterio comercial (0.5 hacia arriba). */
  round(value: Decimal): Decimal {
    return value.toDecimalPlaces(2, D.ROUND_HALF_UP);
  }

  // ------------------------------------------------------------------
  //  Resolución de precios por nivel
  // ------------------------------------------------------------------

  /** Precio de lista del nivel pedido. */
  priceForTier(item: PriceableItem, tier: PriceTier): Decimal {
    switch (tier) {
      case PriceTier.DISTRIBUTOR:
        return this.dec(item.priceDistributor);
      case PriceTier.DISTRIBUTOR_MIN:
        return this.dec(item.priceDistributorMin);
      case PriceTier.END_USER:
        return this.dec(item.priceEndUser);
      case PriceTier.END_USER_MIN:
        return this.dec(item.priceEndUserMin);
      case PriceTier.CUSTOM:
        // No tiene precio de lista: lo escribe quien vende y se valida
        // contra el piso absoluto del artículo.
        return this.dec(item.priceEndUser);
      default:
        return this.dec(item.priceEndUser);
    }
  }

  /**
   * Piso autorizado para el nivel. Vender a distribuidor nunca puede
   * bajar del mínimo de distribuidor, y lo mismo para cliente final.
   */
  floorForTier(item: PriceableItem, tier: PriceTier): Decimal {
    switch (tier) {
      case PriceTier.DISTRIBUTOR:
      case PriceTier.DISTRIBUTOR_MIN:
        return this.dec(item.priceDistributorMin);
      case PriceTier.END_USER:
      case PriceTier.END_USER_MIN:
        return this.dec(item.priceEndUserMin);
      case PriceTier.CUSTOM:
        // Un precio manual al menos no puede bajar del mínimo más bajo
        // configurado para el artículo.
        return D.min(this.dec(item.priceDistributorMin), this.dec(item.priceEndUserMin));
      default:
        return this.dec(item.priceEndUserMin);
    }
  }

  /**
   * Valida y devuelve el precio unitario definitivo de una línea.
   *
   * - Sin precio manual se usa el de lista del nivel.
   * - Con precio manual se comprueba contra el piso del nivel.
   * - Solo un administrador puede bajar del piso, y queda en auditoría.
   */
  resolveUnitPrice(params: {
    item: PriceableItem;
    tier: PriceTier;
    manualPrice?: Decimal | number | string | null;
    actorRole: UserRole;
  }): { unitPrice: Decimal; belowFloor: boolean } {
    const { item, tier, manualPrice, actorRole } = params;
    const etiqueta = item.name ?? item.sku ?? 'el artículo';

    if (manualPrice === undefined || manualPrice === null || manualPrice === '') {
      return { unitPrice: this.round(this.priceForTier(item, tier)), belowFloor: false };
    }

    const precio = this.dec(manualPrice);

    if (precio.isNegative()) {
      throw new BadRequestException(`El precio de ${etiqueta} no puede ser negativo`);
    }

    const piso = this.floorForTier(item, tier);
    const bajoElPiso = piso.greaterThan(0) && precio.lessThan(piso);

    if (bajoElPiso && actorRole !== UserRole.ADMIN) {
      throw new BadRequestException(
        `El precio ${precio.toFixed(2)} para ${etiqueta} está por debajo del mínimo ` +
          `autorizado (${piso.toFixed(2)}) para el nivel ${this.tierLabel(tier)}. ` +
          `Solo un administrador puede autorizar un precio menor.`,
      );
    }

    return { unitPrice: this.round(precio), belowFloor: bajoElPiso };
  }

  tierLabel(tier: PriceTier): string {
    const etiquetas: Record<PriceTier, string> = {
      [PriceTier.DISTRIBUTOR]: 'venta a distribuidor',
      [PriceTier.DISTRIBUTOR_MIN]: 'mínimo distribuidor',
      [PriceTier.END_USER]: 'venta a cliente final',
      [PriceTier.END_USER_MIN]: 'mínimo cliente final',
      [PriceTier.CUSTOM]: 'precio manual',
    };
    return etiquetas[tier] ?? tier;
  }

  // ------------------------------------------------------------------
  //  Totales
  // ------------------------------------------------------------------

  /** Totales de una línea de venta o de un componente instalado. */
  lineTotals(params: {
    unitPrice: Decimal | number | string;
    unitCost?: Decimal | number | string;
    quantity: number;
    discount?: Decimal | number | string;
  }): LineTotals {
    const unitPrice = this.round(this.dec(params.unitPrice));
    const unitCost = this.round(this.dec(params.unitCost));
    const cantidad = new D(params.quantity);
    const discount = this.round(this.dec(params.discount));

    const bruto = unitPrice.mul(cantidad);
    const lineTotal = this.round(D.max(bruto.sub(discount), new D(0)));
    const lineCost = this.round(unitCost.mul(cantidad));

    return {
      unitPrice,
      unitCost,
      lineTotal,
      lineCost,
      discount,
      profit: this.round(lineTotal.sub(lineCost)),
    };
  }

  /** Totales del documento a partir de sus líneas. */
  documentTotals(params: {
    lines: Array<{
      lineTotal: Decimal | number | string;
      lineCost?: Decimal | number | string;
    }>;
    globalDiscount?: Decimal | number | string;
    taxRate?: Decimal | number | string;
  }): {
    subtotal: Decimal;
    discount: Decimal;
    tax: Decimal;
    total: Decimal;
    totalCost: Decimal;
    profit: Decimal;
    marginPercent: Decimal;
  } {
    const subtotal = this.round(
      params.lines.reduce((acc, l) => acc.add(this.dec(l.lineTotal)), new D(0)),
    );
    const totalCost = this.round(
      params.lines.reduce((acc, l) => acc.add(this.dec(l.lineCost)), new D(0)),
    );

    const discount = this.round(D.min(this.dec(params.globalDiscount), subtotal));
    const baseImponible = subtotal.sub(discount);
    const taxRate = this.dec(params.taxRate);
    const tax = this.round(baseImponible.mul(taxRate).div(100));
    const total = this.round(baseImponible.add(tax));
    const profit = this.round(baseImponible.sub(totalCost));

    return {
      subtotal,
      discount,
      tax,
      total,
      totalCost,
      profit,
      marginPercent: this.marginPercent(baseImponible, totalCost),
    };
  }

  /** Margen sobre la venta, en porcentaje. */
  marginPercent(
    revenue: Decimal | number | string,
    cost: Decimal | number | string,
  ): Decimal {
    const ingreso = this.dec(revenue);
    if (ingreso.isZero()) return new D(0);
    return ingreso
      .sub(this.dec(cost))
      .div(ingreso)
      .mul(100)
      .toDecimalPlaces(2, D.ROUND_HALF_UP);
  }

  /** Serializa Decimal a número para las respuestas JSON. */
  toNumber(value: Decimal | number | string | null | undefined): number {
    return this.dec(value).toNumber();
  }
}
