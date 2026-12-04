import { test } from "node:test";
import assert from "node:assert/strict";
import { canManage, changeStatus, checklistFor, cleanImages, kpis, statusAfterDouble } from "../src/board/rules.mjs";

const A = "ann@travelbase.eu", B = "bob@travelbase.eu";
const item = (over = {}) => ({ id: "p1", title: "Quote helper", status: "idea", owner: null, createdBy: A, builders: [], testers: [], ...over });

test("an idea moves only to Experiment, and whoever builds it becomes the owner", () => {
  assert.throws(() => changeStatus(item(), "beta", { by: B }), /Experiment first/);
  const p = item({ testers: [B] });
  assert.equal(changeStatus(p, "experiment", { by: B }).type, "building");
  assert.equal(p.owner, B);
  assert.deepEqual(p.testers, []);
});

test("an idea nobody builds belongs to whoever added it", () => {
  assert.equal(canManage(item(), A, false), true);
  assert.equal(canManage(item(), B, false), false);
  assert.equal(canManage(item({ owner: B }), A, false), false);
  assert.equal(canManage(item(), B, true), true);
});

test("aborting needs a reason and a restart skips Live", () => {
  const p = item({ status: "beta", owner: A });
  assert.throws(() => changeStatus(p, "aborted", { reason: " " }), /why/);
  changeStatus(p, "aborted", { reason: "Nobody used it" });
  assert.equal(p.abortReason, "Nobody used it");
  assert.ok(p.leftBetaAt);
  assert.throws(() => changeStatus(p, "live"), /Experiment or Beta/);
  assert.equal(changeStatus(p, "experiment").type, "restarted");
  assert.equal(p.abortReason, "");
});

test("a double points at an original and goes back where it was", () => {
  const original = item({ id: "p0", status: "live" });
  const twin = item({ id: "p9", status: "double", doubleOf: "p0" });
  const p = item({ status: "experiment", owner: A });
  assert.throws(() => changeStatus(p, "double", { doubleOf: "p1", items: [p] }), /Choose the project/);
  assert.throws(() => changeStatus(p, "double", { doubleOf: "p9", items: [twin] }), /original/);
  changeStatus(p, "double", { doubleOf: "p0", items: [original, p] });
  assert.equal(p.doubleOf, "p0");
  assert.equal(statusAfterDouble(p), "experiment");
  changeStatus(p, statusAfterDouble(p));
  assert.equal(p.doubleOf, null);
  const idea = item();
  changeStatus(idea, "double", { doubleOf: "p0", items: [original] });
  assert.throws(() => changeStatus(idea, "live"), /back to Idea/);
  changeStatus(idea, "idea");
  assert.equal(idea.status, "idea");
  const stopped = item({ status: "aborted", abortReason: "Too slow" });
  changeStatus(stopped, "double", { doubleOf: "p0", items: [original] });
  changeStatus(stopped, statusAfterDouble(stopped));
  assert.equal(stopped.abortReason, "Too slow");
});

test("two Live lines tick themselves", () => {
  const p = item({ status: "live", owner: A, usage: { sessions: 120 } });
  const fb = Array.from({ length: 10 }, (_, i) => ({ itemId: "p1", status: i < 9 ? "done" : "open" }));
  const lines = checklistFor(p, kpis(p, fb, [], Date.now()));
  assert.equal(lines[2].checked, true);
  assert.equal(lines[3].checked, true);
  const q = { ...p, usage: { sessions: 99 } };
  const few = checklistFor(q, kpis(q, fb.slice(5), [], Date.now()));
  assert.equal(few[2].checked, false);
  assert.equal(few[3].checked, false);
});

test("only real PNG and JPG pass as screenshots", () => {
  const png = "data:image/png;base64," + Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0]).toString("base64");
  const svgAsPng = "data:image/png;base64," + Buffer.from("<svg onload=alert(1)>").toString("base64");
  assert.deepEqual(cleanImages(png), [png]);
  assert.throws(() => cleanImages(svgAsPng), /PNG and JPG/);
  assert.throws(() => cleanImages(Array(5).fill(png)), /at most/);
});
