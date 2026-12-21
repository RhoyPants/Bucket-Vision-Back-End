import { BomError } from "../shared/bom.error";

const KINDS = ["SCOPE", "TASK", "SUBTASK", "ITEM"] as const;
const MAX_NODES = 10_000;
/** Tag of an item that is not in the Item Master yet. */
export const TAG = /^TBT-\d{6,}$/;

export const FIELD_TYPES = ["text", "number", "dropdown", "date", "checkbox"] as const;
export type FieldValue = string | number | boolean;

/** A field the client's BOM adds to the rows of the levels it is checked for, beside the built-in columns. */
export interface CustomField {
  id: string;
  name: string;
  type: (typeof FIELD_TYPES)[number];
  /** Dropdown only. */
  options: string[];
  required: boolean;
  /** The row levels that carry this field. At least one. */
  levels: Array<(typeof KINDS)[number]>;
}

const MAX_FIELDS = 30;
const MAX_OPTIONS = 50;
const FIELD_ID = /^[A-Za-z0-9_-]{1,40}$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

/** The field definitions a template or a BOM may carry. */
export function parseFields(value: unknown): CustomField[] {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value)) throw new BomError("Custom fields must be a list.");
  if (value.length > MAX_FIELDS) throw new BomError(`At most ${MAX_FIELDS} custom fields are allowed.`);
  const ids = new Set<string>();
  const names = new Set<string>();
  return value.map((raw: any) => {
    const id = typeof raw?.id === "string" ? raw.id : "";
    if (!FIELD_ID.test(id) || ids.has(id)) throw new BomError("A custom field has a missing or repeated id.");
    ids.add(id);
    const name = typeof raw.name === "string" ? raw.name.trim().slice(0, 60) : "";
    if (!name) throw new BomError("Every custom field needs a name.");
    if (names.has(name.toLowerCase())) throw new BomError(`Two custom fields are named "${name}".`);
    names.add(name.toLowerCase());
    const type = FIELD_TYPES.find((entry) => entry === raw.type);
    if (!type) throw new BomError(`Choose a type for "${name}".`);
    let options: string[] = [];
    if (type === "dropdown") {
      if (!Array.isArray(raw.options)) throw new BomError(`Add options to the dropdown "${name}".`);
      options = [...new Set(raw.options.map((option: unknown) => (typeof option === "string" ? option.trim().slice(0, 60) : "")).filter(Boolean))] as string[];
      if (!options.length) throw new BomError(`Add options to the dropdown "${name}".`);
      if (options.length > MAX_OPTIONS) throw new BomError(`"${name}" can have at most ${MAX_OPTIONS} options.`);
    }
    const levels = KINDS.filter((kind) => Array.isArray(raw.levels) && raw.levels.includes(kind));
    if (!levels.length) throw new BomError(`Choose which rows "${name}" applies to.`);
    return { id, name, type, options, required: raw.required === true && type !== "checkbox", levels };
  });
}

/** Keeps only the values of known fields, in the right type. An empty value is not stored. */
function parseFieldValues(raw: unknown, fields: CustomField[]): Record<string, FieldValue> | undefined {
  if (!raw || typeof raw !== "object" || !fields.length) return undefined;
  const out: Record<string, FieldValue> = {};
  for (const field of fields) {
    const value = (raw as Record<string, unknown>)[field.id];
    if (field.type === "checkbox") {
      if (value === true) out[field.id] = true;
    } else if (field.type === "number") {
      const number = typeof value === "number" ? value : typeof value === "string" && value.trim() ? Number(value) : NaN;
      if (Number.isFinite(number) && Math.abs(number) <= 1_000_000_000_000) out[field.id] = number;
    } else if (typeof value === "string") {
      const text = value.trim();
      if (field.type === "date" ? DATE.test(text) : field.type === "dropdown" ? field.options.includes(text) : text) out[field.id] = field.type === "text" ? text.slice(0, 500) : text;
    }
  }
  return Object.keys(out).length ? out : undefined;
}

export interface StructureNode {
  kind: (typeof KINDS)[number];
  name: string;
  /** WBS maintenance record this row came from (scope, task and subtask). */
  wbsId?: string;
  category?: "BOQ" | "BOM";
  /** Item rows only. Prices are read from the Item Master when the template is used. */
  itemId?: string;
  /**
   * The fields below are for an item that is not in the Item Master yet (no itemId). Its unit and
   * cost are typed by the user; itemCode holds its tag once the project is saved.
   */
  itemCode?: string;
  unit?: string;
  internalUnitCost?: number;
  quantity: number;
  notes: string;
  /** Item rows only. One of the maintained process types. */
  processType?: string;
  /** Values of the custom fields this row's level carries, by field id. */
  fields?: Record<string, FieldValue>;
  children: StructureNode[];
}

/** Rows must nest in order: Scope, Task, Subtask, Item. */
/** Custom field values are kept only for the fields given; without them every value is dropped. */
export function parseStructure(value: unknown, { allowEmpty = false, fields = [] as CustomField[] } = {}): StructureNode[] {
  let count = 0;
  const walk = (list: unknown, level: number): StructureNode[] => {
    if (!Array.isArray(list)) throw new BomError("The structure must be a list.");
    if (list.length && level >= KINDS.length) throw new BomError("Items cannot have rows under them.");
    return list.map((raw: any) => {
      if (++count > MAX_NODES) throw new BomError(`A structure can have at most ${MAX_NODES} rows.`);
      const kind = KINDS[level];
      if (raw?.kind !== kind) throw new BomError("Rows must follow Scope, Task, Subtask, then Item.");
      const name = typeof raw.name === "string" ? raw.name.trim().slice(0, 200) : "";
      if (kind !== "ITEM" && !name) throw new BomError("Every scope, task and subtask needs a name.");
      const itemId = kind === "ITEM" && typeof raw.itemId === "string" ? raw.itemId : undefined;
      const isNew = kind === "ITEM" && !itemId;
      if (isNew && !name) throw new BomError("A new item needs a name.");
      const cost = isNew ? Number(raw.internalUnitCost ?? 0) : 0;
      if (!Number.isFinite(cost) || cost < 0 || cost > 1_000_000_000) throw new BomError(`Unit cost of "${name}" must be between 0 and 1,000,000,000.`);
      const quantity = kind === "ITEM" ? Number(raw.quantity) : 0;
      if (!Number.isFinite(quantity) || quantity < 0) throw new BomError("Quantity must be zero or more.");
      return {
        kind,
        name,
        wbsId: typeof raw.wbsId === "string" ? raw.wbsId.slice(0, 64) : undefined,
        category: raw.category === "BOQ" || raw.category === "BOM" ? raw.category : undefined,
        itemId,
        ...(isNew && {
          itemCode: typeof raw.itemCode === "string" && TAG.test(raw.itemCode) ? raw.itemCode : undefined,
          unit: typeof raw.unit === "string" ? raw.unit.trim().slice(0, 20) : "",
          internalUnitCost: Math.round(cost * 100) / 100,
        }),
        quantity,
        notes: typeof raw.notes === "string" ? raw.notes.slice(0, 2000) : "",
        ...(kind === "ITEM" && { processType: typeof raw.processType === "string" && raw.processType.trim() ? raw.processType.trim().slice(0, 60) : undefined }),
        fields: parseFieldValues(raw.fields, fields.filter((field) => field.levels.includes(kind))),
        children: walk(raw.children, level + 1),
      };
    });
  };
  const nodes = walk(value, 0);
  if (!nodes.length && !allowEmpty) throw new BomError("Add at least one scope.");
  return nodes;
}

export const itemIds = (nodes: StructureNode[]): string[] =>
  nodes.flatMap((node) => [...(node.itemId ? [node.itemId] : []), ...itemIds(node.children)]);

/** Item rows that are not in the Item Master yet. */
export const newItems = (nodes: StructureNode[]): StructureNode[] =>
  nodes.flatMap((node) => [...(node.kind === "ITEM" && !node.itemId ? [node] : []), ...newItems(node.children)]);

/** The first row that lacks a value for a required field, as a message. Null when all are filled. */
export function missingRequired(nodes: StructureNode[], fields: CustomField[]): string | null {
  const required = fields.filter((field) => field.required);
  if (!required.length) return null;
  const walk = (list: StructureNode[]): string | null => {
    for (const node of list) {
      const gap = required.find((field) => field.levels.includes(node.kind) && node.fields?.[field.id] === undefined);
      if (gap) return `Fill in "${gap.name}" for "${node.name}".`;
      const below = walk(node.children);
      if (below) return below;
    }
    return null;
  };
  return walk(nodes);
}
