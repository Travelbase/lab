import { test } from "node:test";
import assert from "node:assert/strict";
import { manifestErrors, pullErrors } from "../src/rules.mjs";

const manifest = (id, github = "ann") => ({
  id,
  name: "Hello",
  type: "internal-tool",
  owner: { github },
  runtime: { primary: "cloud-run", gcp_project: "travelbase-lab", cloud_run_service: id, region: "europe-west1" },
  auth: { mode: "google-workspace" },
});
const one = (id, entry) => new Map([[id, { dockerfile: true, remains: true, ...entry }]]);

test("a valid manifest has no errors", () => {
  assert.deepEqual(manifestErrors(manifest("hello"), "hello"), []);
});

test("a manifest cannot leave the sign-in or take a reserved name", () => {
  assert.ok(manifestErrors({ ...manifest("hello"), auth: { mode: "logto" } }, "hello").some((e) => /auth.mode/.test(e)));
  assert.ok(manifestErrors(manifest("lab-gateway"), "lab-gateway").some((e) => /reserved/.test(e)));
  assert.ok(manifestErrors(manifest("other"), "hello").some((e) => /id must be/.test(e)));
});

test("a project name fits its service account and database", () => {
  assert.deepEqual(manifestErrors(manifest("a".repeat(26)), "a".repeat(26)), []);
  for (const id of ["a".repeat(27), "hello-", "hello--world", "ab"]) {
    assert.ok(manifestErrors(manifest(id), id).some((e) => /not a valid project name/.test(e)), id);
  }
});

test("a builder adds and changes only their own project", () => {
  const paths = ["projects/hello/server.mjs"];
  assert.deepEqual(pullErrors({ author: "Ann", authorIsAdmin: false, paths, projects: one("hello", { base: null, head: manifest("hello") }) }), []);
  assert.deepEqual(pullErrors({ author: "ann", authorIsAdmin: false, paths, projects: one("hello", { base: manifest("hello"), head: manifest("hello") }) }), []);
  const theirs = pullErrors({ author: "bob", authorIsAdmin: false, paths, projects: one("hello", { base: manifest("hello"), head: manifest("hello", "bob") }) });
  assert.ok(theirs.some((e) => /belongs to ann/.test(e)));
});

test("files outside projects/ need an admin", () => {
  const paths = [".github/workflows/check.yml"];
  assert.equal(pullErrors({ author: "ann", authorIsAdmin: false, paths, projects: new Map() }).length, 1);
  assert.deepEqual(pullErrors({ author: "simon", authorIsAdmin: true, paths, projects: new Map() }), []);
});

test("a project needs a Dockerfile and a manifest unless it is removed whole", () => {
  const paths = ["projects/hello/a.js"];
  assert.ok(pullErrors({ author: "ann", authorIsAdmin: false, paths, projects: one("hello", { base: null, head: manifest("hello"), dockerfile: false }) }).some((e) => /Dockerfile/.test(e)));
  assert.ok(pullErrors({ author: "ann", authorIsAdmin: false, paths, projects: one("hello", { base: manifest("hello"), head: null }) }).some((e) => /missing/.test(e)));
  assert.deepEqual(pullErrors({ author: "ann", authorIsAdmin: false, paths, projects: one("hello", { base: manifest("hello"), head: null, remains: false }) }), []);
});
