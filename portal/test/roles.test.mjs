import { test } from "node:test";
import assert from "node:assert/strict";
import { approvalBlocker, cleanRoles, leavesAnAdmin } from "../src/roles.mjs";

const p = (email, ...roles) => ({ email, roles });

test("a reviewer approves a linked builder's work", () => {
  assert.equal(approvalBlocker(p("r@x", "reviewer"), p("b@x", "builder")), null);
});

test("approval is refused without the roles or the link", () => {
  assert.match(approvalBlocker(p("b@x", "builder"), p("c@x", "builder")), /reviewer role/);
  assert.match(approvalBlocker(p("r@x", "reviewer"), null), /not linked/);
  assert.match(approvalBlocker(p("r@x", "reviewer"), p("v@x")), /builder role/);
});

test("only an admin approves their own work", () => {
  assert.match(approvalBlocker(p("r@x", "reviewer", "builder"), p("r@x", "reviewer", "builder")), /Someone else/);
  assert.equal(approvalBlocker(p("a@x", "admin", "builder"), p("a@x", "admin", "builder")), null);
});

test("roles are cleaned and the last admin stays", () => {
  assert.deepEqual(cleanRoles(["builder", "root", "admin", "builder"]), ["admin", "builder"]);
  const people = [p("a@x", "admin"), p("b@x", "builder")];
  assert.equal(leavesAnAdmin(people, "a@x", ["builder"]), false);
  assert.equal(leavesAnAdmin(people, "b@x", ["admin"]), true);
});
