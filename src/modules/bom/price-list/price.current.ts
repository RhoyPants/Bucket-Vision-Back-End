interface PriceLike {
  unit: string;
  effectiveFrom: Date;
  effectiveTo: Date | null;
  isActive: boolean;
  createdAt: Date;
}

const inEffect = (price: PriceLike, at: Date) => price.isActive && price.effectiveFrom <= at && (!price.effectiveTo || price.effectiveTo > at);

/** The price in effect: the item's own unit first, then the latest start date, then the latest entry. */
export function currentPrice<T extends PriceLike>(prices: T[], itemUnit: string, at = new Date()): T | undefined {
  const unit = itemUnit.toLowerCase();
  const rank = (price: T) => (price.unit.toLowerCase() === unit ? 1 : 0);
  return prices
    .filter((price) => inEffect(price, at))
    .sort((a, b) => rank(b) - rank(a) || b.effectiveFrom.getTime() - a.effectiveFrom.getTime() || b.createdAt.getTime() - a.createdAt.getTime())[0];
}
