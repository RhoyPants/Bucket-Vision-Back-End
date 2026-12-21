import { BomError } from "../shared/bom.error";
import { amount, text } from "../shared/bom.parse";

const date = (value: unknown, label: string) => {
  const result = new Date(String(value ?? ""));
  if (Number.isNaN(result.getTime())) throw new BomError(`${label} is not a valid date.`);
  return result;
};

export function parsePrice(body: any) {
  const effectiveFrom = date(body?.effectiveFrom, "Effective from");
  const effectiveTo = body?.effectiveTo ? date(body.effectiveTo, "Effective to") : null;
  if (effectiveTo && effectiveTo <= effectiveFrom) throw new BomError("Effective to must be after effective from.");
  return {
    itemId: text(body?.itemId, "Item", 64),
    unit: text(body?.unit, "Unit", 20),
    price: amount(body?.price, "Price", 1_000_000_000),
    fluctuationRate: amount(body?.fluctuationRate, "Fluctuation rate", 1000),
    effectiveFrom,
    effectiveTo,
    isActive: body?.isActive !== false,
  };
}
