import assert from "node:assert/strict";
import test from "node:test";
import { missingRequired, parseFields, parseStructure } from "./structure-template.validation";

const ITEM = ["ITEM"];
const fields = parseFields([
  { id: "f-brand", name: "Brand", type: "text", required: true, levels: ITEM },
  { id: "f-size", name: "Size", type: "number", levels: ITEM },
  { id: "f-grade", name: "Grade", type: "dropdown", options: ["A", "B", " B ", ""], levels: ITEM },
  { id: "f-due", name: "Needed by", type: "date", levels: ITEM },
  { id: "f-hazard", name: "Hazardous", type: "checkbox", required: true, levels: ITEM },
  { id: "f-owner", name: "Owner", type: "text", levels: ["SCOPE", "SUBTASK"] },
]);

const item = (extra: object = {}) => ({ kind: "ITEM", name: "Pipe", itemId: "i1", quantity: 2, notes: "", children: [], ...extra });
const tree = (leaf: object) => [{ kind: "SCOPE", name: "S", category: "BOM", quantity: 0, notes: "", children: [{ kind: "TASK", name: "T", quantity: 0, notes: "", children: [{ kind: "SUBTASK", name: "ST", quantity: 0, notes: "", children: [leaf] }] }] }];
const leafOf = (nodes: ReturnType<typeof parseStructure>) => nodes[0].children[0].children[0].children[0];

test("field definitions are cleaned and checked", () => {
  assert.deepEqual(fields[2].options, ["A", "B"]);
  assert.equal(fields[4].required, false, "a checkbox is never required");
  assert.throws(() => parseFields([{ id: "a", name: "X", type: "dropdown", options: [], levels: ITEM }]), /options/);
  assert.throws(() => parseFields([{ id: "a", name: "X", type: "text", levels: ITEM }, { id: "b", name: "x", type: "text", levels: ITEM }]), /named/);
  assert.throws(() => parseFields([{ id: "a", name: "X", type: "text", levels: ITEM }, { id: "a", name: "Y", type: "text", levels: ITEM }]), /id/);
  assert.throws(() => parseFields([{ id: "a", name: "X", type: "blob", levels: ITEM }]), /type/);
  assert.throws(() => parseFields([{ id: "a", name: "X", type: "text" }]), /applies to/);
  assert.throws(() => parseFields([{ id: "a", name: "X", type: "text", levels: ["NOPE"] }]), /applies to/);
  assert.deepEqual(fields[5].levels, ["SCOPE", "SUBTASK"]);
  assert.deepEqual(parseFields(undefined), []);
});

test("values are kept by type, and unknown or invalid ones are dropped", () => {
  const leaf = leafOf(parseStructure(tree(item({
    processType: " Supply ",
    fields: { "f-brand": " Acme ", "f-size": "12.5", "f-grade": "C", "f-due": "2027-01-31", "f-hazard": true, unknown: "x" },
  })), { fields }));
  assert.equal(leaf.processType, "Supply");
  assert.deepEqual(leaf.fields, { "f-brand": "Acme", "f-size": 12.5, "f-due": "2027-01-31", "f-hazard": true });
});

test("without field definitions no value is stored", () => {
  assert.equal(leafOf(parseStructure(tree(item({ fields: { "f-brand": "Acme" } })))).fields, undefined);
  assert.equal(leafOf(parseStructure(tree(item({ fields: { "f-due": "31/01/2027", "f-size": "abc" } })), { fields })).fields, undefined);
});

test("a field is kept only on the levels it is checked for", () => {
  const nodes = parseStructure([{ kind: "SCOPE", name: "S", category: "BOM", quantity: 0, notes: "", processType: "X", fields: { "f-brand": "Y", "f-owner": " Ana " }, children: [{ kind: "TASK", name: "T", quantity: 0, notes: "", fields: { "f-owner": "Ben" }, children: [] }] }], { fields });
  assert.equal(nodes[0].processType, undefined, "process type is for items");
  assert.deepEqual(nodes[0].fields, { "f-owner": "Ana" }, "owner is on scopes, brand is not");
  assert.equal(nodes[0].children[0].fields, undefined, "owner is not on tasks");
});

test("a required field has to be filled on every item row", () => {
  const empty = parseStructure(tree(item()), { fields });
  assert.match(missingRequired(empty, fields) ?? "", /Brand/);
  const filled = parseStructure(tree(item({ fields: { "f-brand": "Acme" } })), { fields });
  assert.equal(missingRequired(filled, fields), null);
  const onScope = parseFields([{ id: "r", name: "Region lead", type: "text", required: true, levels: ["SCOPE"] }]);
  assert.match(missingRequired(parseStructure(tree(item()), { fields: onScope }), onScope) ?? "", /Region lead/);
});
