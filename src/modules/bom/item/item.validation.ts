import { text } from "../shared/bom.parse";

export function parseItem(body: any) {
  return {
    itemCode: text(body?.itemCode, "Item code", 50),
    name: text(body?.name, "Item name", 250),
    description: text(body?.description, "Description", 500, false),
    itemClass: text(body?.itemClass, "Item class", 100, false),
    itemGroup: text(body?.itemGroup, "Item group", 100, false),
    unit: text(body?.unit, "Unit", 20),
    isActive: body?.isActive !== false,
  };
}
