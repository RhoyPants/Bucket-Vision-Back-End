import assert from "node:assert/strict";
import test from "node:test";
import { defaultKeys, resolveConfig, SCOPE_ALL, SCOPE_BUSINESS_UNIT, scopeWhere } from "./access.rules";

const unit = { entity: "GVHI", name: "Construction" };
const clauses = (keys: string[], own: typeof unit | null = unit) => (scopeWhere(resolveConfig(keys), "u1", own).OR ?? []).length;

test("a role that was never saved sees every BOM and status", () => {
  const config = resolveConfig(defaultKeys());
  assert.equal(config.scopeAll, true);
  assert.equal(config.listStatuses.length, 5);
  assert.deepEqual(scopeWhere(config, "u1", null), {});
});

test("scope narrows to own BOMs, plus the business unit when ticked", () => {
  assert.equal(clauses([]), 2);
  assert.equal(clauses([SCOPE_BUSINESS_UNIT]), 3);
  assert.equal(clauses([SCOPE_BUSINESS_UNIT], null), 2);
  assert.equal(resolveConfig([SCOPE_ALL]).scopeBusinessUnit, true);
});
