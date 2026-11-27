import { test } from "node:test";
import assert from "node:assert/strict";
import { parseCidr, inCidr, keepsCallerIn } from "../src/ip.mjs";

test("parseCidr accepts one address or a narrow range", () => {
  assert.equal(parseCidr(" 91.183.202.96 "), "91.183.202.96/32");
  assert.equal(parseCidr("10.0.0.0/24"), "10.0.0.0/24");
  assert.equal(parseCidr("2A02:1810::/48"), "2a02:1810::/48");
});

test("parseCidr refuses junk and wide ranges", () => {
  for (const bad of ["", "abc", "1.2.3", "10.0.0.0/16", "0.0.0.0/0", "2a02::/32", "1.2.3.4/33", "1.2.3.4/24/1"]) {
    assert.equal(parseCidr(bad), null, bad);
  }
});

test("inCidr matches inside the range only", () => {
  assert.ok(inCidr("91.183.202.96", "91.183.202.96/32"));
  assert.ok(!inCidr("91.183.202.97", "91.183.202.96/32"));
  assert.ok(inCidr("10.0.0.200", "10.0.0.0/24"));
  assert.ok(inCidr("2a02:1810:1:2::5", "2a02:1810::/32"));
  assert.ok(!inCidr("2a02:1811::5", "2a02:1810::/32"));
  assert.ok(!inCidr("10.0.0.1", "2a02:1810::/32"));
});

test("keepsCallerIn finds the caller among the forwarded addresses", () => {
  const xff = "91.183.202.96, 34.120.1.1, 169.254.1.1";
  assert.ok(keepsCallerIn(["91.183.202.96/32"], xff));
  assert.ok(!keepsCallerIn(["1.2.3.4/32"], xff));
  assert.ok(!keepsCallerIn([], xff));
});
