import { test } from "node:test";
import assert from "node:assert/strict";
import { rulesFor } from "../src/armor.mjs";

test("ranges are split into rules of ten in the chosen block", () => {
  const cidrs = Array.from({ length: 23 }, (_, i) => `10.0.${i}.0/24`);
  const rules = rulesFor(cidrs, 1050);
  assert.deepEqual(rules.map((r) => r.priority), [1050, 1051, 1052]);
  assert.deepEqual(rules.map((r) => r.match.config.srcIpRanges.length), [10, 10, 3]);
  assert.ok(rules.every((r) => r.action === "allow"));
});
