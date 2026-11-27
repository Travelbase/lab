// Cloud Armor: the allow list that keeps everyone but the listed IPs out, in
// front of the load balancer. Its default rule denies everything; this module
// owns the allow rules in priorities 1000-1099 and nothing else.
//
// A save writes the new rules first and removes the old ones after, so there is
// no moment where an allowed IP is shut out. Two blocks take turns for that:
// 1000-1049 and 1050-1099.
import { GoogleAuth } from "google-auth-library";

const PROJECT = process.env.GCP_PROJECT || "travelbase-lab";
const POLICY = process.env.ARMOR_POLICY || "lab-allowlist";
const BASE = `https://compute.googleapis.com/compute/v1/projects/${PROJECT}/global`;
const BLOCKS = [1000, 1050];
const BLOCK_SIZE = 50;
const PER_RULE = 10; // Cloud Armor's limit of ranges in one basic rule

const auth = new GoogleAuth({ scopes: ["https://www.googleapis.com/auth/cloud-platform"] });

async function call(method, path, body) {
  const client = await auth.getClient();
  const res = await client.request({ method, url: `${BASE}${path}`, data: body });
  return res.data;
}

async function settle(op) {
  if (!op?.name || op.status === "DONE") return op;
  const done = await call("POST", `/operations/${op.name}/wait`);
  if (done.error) throw new Error(`Cloud Armor: ${JSON.stringify(done.error)}`);
  return done;
}

const inBlock = (p, start) => p >= start && p < start + BLOCK_SIZE;

/** Split ranges into rules of at most ten. Pure, exported for tests. */
export function rulesFor(cidrs, start) {
  const rules = [];
  for (let i = 0; i < cidrs.length; i += PER_RULE) {
    rules.push({
      priority: start + rules.length,
      action: "allow",
      description: "lab allow list (managed by the Lab portal)",
      match: { versionedExpr: "SRC_IPS_V1", config: { srcIpRanges: cidrs.slice(i, i + PER_RULE) } },
    });
  }
  if (rules.length > BLOCK_SIZE) throw new Error("Too many IP ranges.");
  return rules;
}

/** The ranges Cloud Armor lets in right now. */
export async function currentRanges() {
  const policy = await call("GET", `/securityPolicies/${POLICY}`);
  return (policy.rules ?? [])
    .filter((r) => r.action === "allow" && BLOCKS.some((b) => inBlock(r.priority, b)))
    .flatMap((r) => r.match?.config?.srcIpRanges ?? []);
}

/** Replace the allow list with exactly `cidrs`. */
export async function applyRanges(cidrs) {
  const policy = await call("GET", `/securityPolicies/${POLICY}`);
  const used = (policy.rules ?? []).map((r) => r.priority);
  const active = BLOCKS.find((b) => used.some((p) => inBlock(p, b)));
  const next = active === BLOCKS[0] ? BLOCKS[1] : BLOCKS[0];

  // Clear leftovers in the block we are about to write (an earlier save that failed halfway).
  for (const p of used.filter((p) => inBlock(p, next))) {
    await settle(await call("POST", `/securityPolicies/${POLICY}/removeRule?priority=${p}`));
  }
  for (const rule of rulesFor(cidrs, next)) {
    await settle(await call("POST", `/securityPolicies/${POLICY}/addRule`, rule));
  }
  if (active !== undefined) {
    for (const p of used.filter((p) => inBlock(p, active))) {
      await settle(await call("POST", `/securityPolicies/${POLICY}/removeRule?priority=${p}`));
    }
  }
}
