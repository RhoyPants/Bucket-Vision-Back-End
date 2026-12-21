import { BomError } from "../shared/bom.error";

// Server-side copy of the builder rules. The client is never trusted for the column tree.
const ROLES = ["plain", "quantity", "uom", "rate", "fluctuation", "total", "itemCode"] as const;
const DATA_TYPES = ["text", "number", "currency", "percentage", "date", "dropdown", "checkbox"] as const;
const SOURCES = ["input", "itemMaster", "qtyTimesRate", "ratePlusFluctuation"] as const;
const MAX_GROUP_DEPTH = 2;
const MAX_LEVELS = 4;
const MAX_NODES = 100;

export interface TemplateColumn {
  kind: "column";
  id: string;
  name: string;
  role: (typeof ROLES)[number];
  dataType: (typeof DATA_TYPES)[number];
  source: (typeof SOURCES)[number];
  options: string[];
  required: boolean;
  showToClient: boolean;
  quantityColumnId?: string;
  rateColumnId?: string;
}

export interface ColumnGroup {
  kind: "group";
  id: string;
  name: string;
  showToClient: boolean;
  children: ColumnNode[];
}

export type ColumnNode = ColumnGroup | TemplateColumn;

export interface TemplateInput {
  name: string;
  description: string;
  columns: ColumnNode[];
  levelNames: string[];
  showSubtotals: boolean;
  pickLowestOnly: boolean;
}

const text = (value: unknown, label: string, max: number) => {
  if (typeof value !== "string" || value.length > max) throw new BomError(`${label} must be text of at most ${max} characters.`);
  return value.trim();
};

const flag = (value: unknown, label: string) => {
  if (typeof value !== "boolean") throw new BomError(`${label} must be true or false.`);
  return value;
};

const oneOf = <T extends string>(value: unknown, allowed: readonly T[], label: string) => {
  if (!allowed.includes(value as T)) throw new BomError(`${label} is not a valid value.`);
  return value as T;
};

/** Rebuilds the tree from known fields only, so nothing unexpected is stored. */
function parseNodes(value: unknown, depth: number, seen: Set<string>): ColumnNode[] {
  if (!Array.isArray(value)) throw new BomError("Columns must be a list.");
  return value.map((raw): ColumnNode => {
    const id = text(raw?.id, "Column id", 64);
    if (!id || seen.has(id)) throw new BomError("Every column and group needs its own id.");
    seen.add(id);
    if (seen.size > MAX_NODES) throw new BomError(`A template can have at most ${MAX_NODES} columns and groups.`);
    const name = text(raw.name, "Column name", 100);
    const showToClient = flag(raw.showToClient, "Show to client");

    if (raw.kind === "group") {
      if (depth >= MAX_GROUP_DEPTH) throw new BomError(`Groups can be nested up to ${MAX_GROUP_DEPTH} deep.`);
      return { kind: "group", id, name, showToClient, children: parseNodes(raw.children, depth + 1, seen) };
    }
    if (raw.kind !== "column") throw new BomError("Unknown column type.");
    if (!Array.isArray(raw.options) || raw.options.length > 100) throw new BomError("Dropdown options must be a list of at most 100.");
    return {
      kind: "column",
      id,
      name,
      showToClient,
      role: oneOf(raw.role, ROLES, "Column role"),
      dataType: oneOf(raw.dataType, DATA_TYPES, "Data type"),
      source: oneOf(raw.source, SOURCES, "Value source"),
      options: raw.options.map((option: unknown) => text(option, "Option", 100)),
      required: flag(raw.required, "Required"),
      quantityColumnId: raw.quantityColumnId ? text(raw.quantityColumnId, "Quantity column", 64) : undefined,
      rateColumnId: raw.rateColumnId ? text(raw.rateColumnId, "Rate column", 64) : undefined,
    };
  });
}

export function parseTemplate(body: any): TemplateInput {
  const levelNames = body?.levelNames;
  if (!Array.isArray(levelNames) || levelNames.length < 1 || levelNames.length > MAX_LEVELS) {
    throw new BomError(`A template needs 1 to ${MAX_LEVELS} row levels.`);
  }
  return {
    name: text(body.name, "Template name", 150),
    description: text(body.description, "Description", 1000),
    columns: parseNodes(body.columns, 0, new Set()),
    levelNames: levelNames.map((name: unknown) => text(name, "Level name", 50)),
    showSubtotals: flag(body.showSubtotals, "Show subtotals"),
    pickLowestOnly: flag(body.pickLowestOnly, "Pick lowest level only"),
  };
}

/** Drafts may be incomplete; publishing may not. */
export function publishProblems(template: TemplateInput): string[] {
  const problems: string[] = [];
  const columns: TemplateColumn[] = [];
  const walk = (nodes: ColumnNode[]) =>
    nodes.forEach((node) => {
      if (!node.name) problems.push(`A ${node.kind} has no name.`);
      if (node.kind === "column") columns.push(node);
      else {
        if (!node.children.length) problems.push(`Group "${node.name}" has no columns.`);
        walk(node.children);
      }
    });
  walk(template.columns);

  const byId = new Map(columns.map((column) => [column.id, column]));
  const has = (id: string | undefined, role: TemplateColumn["role"]) => Boolean(id && byId.get(id)?.role === role);

  if (!template.name) problems.push("Give the template a name.");
  if (!columns.length) problems.push("Add at least one column.");
  if (template.levelNames.some((name) => !name)) problems.push("Every row level needs a name.");
  columns.forEach((column) => {
    if (column.dataType === "dropdown" && !column.options.some(Boolean)) problems.push(`"${column.name}" is a dropdown with no options.`);
    if (column.source === "qtyTimesRate" && !(has(column.quantityColumnId, "quantity") && has(column.rateColumnId, "rate"))) {
      problems.push(`"${column.name}" needs a quantity column and a rate column to compute.`);
    }
    if (column.source === "ratePlusFluctuation" && !has(column.rateColumnId, "rate")) {
      problems.push(`"${column.name}" needs an internal rate column to compute.`);
    }
  });
  return problems;
}
