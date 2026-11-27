// GitHub, through the "Travelbase Lab" GitHub App.
//
// The app does two things, both from here and never from GitHub Actions:
//   - it lets a colleague link their GitHub account (OAuth sign-in with the app)
//   - it puts an approved pull request live: the `lab/approval` status, then the merge
// Its private key and client secret live in Secret Manager, never in the repository.
import { createSign } from "node:crypto";
import yaml from "js-yaml";

const REPO = process.env.GITHUB_REPO || "Travelbase/lab";
const APP_ID = process.env.GITHUB_APP_ID;
const PRIVATE_KEY = (process.env.GITHUB_APP_PRIVATE_KEY || "").replace(/\\n/g, "\n");
const CLIENT_ID = process.env.GITHUB_CLIENT_ID;
const CLIENT_SECRET = process.env.GITHUB_CLIENT_SECRET;
const API = "https://api.github.com";

export const CHECK_NAME = "checks"; // the job name in .github/workflows/check.yml
export const APPROVAL_CONTEXT = "lab/approval";
export const configured = Boolean(APP_ID && PRIVATE_KEY && CLIENT_ID && CLIENT_SECRET);

const b64url = (b) => Buffer.from(b).toString("base64url");

function appJwt() {
  const now = Math.floor(Date.now() / 1000);
  const head = b64url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const body = b64url(JSON.stringify({ iat: now - 60, exp: now + 540, iss: APP_ID }));
  const sig = createSign("RSA-SHA256").update(`${head}.${body}`).sign(PRIVATE_KEY, "base64url");
  return `${head}.${body}.${sig}`;
}

async function request(method, path, { token, body } = {}) {
  const res = await fetch(path.startsWith("http") ? path : `${API}${path}`, {
    method,
    headers: {
      accept: "application/vnd.github+json",
      "x-github-api-version": "2022-11-28",
      "user-agent": "travelbase-lab",
      ...(token ? { authorization: `Bearer ${token}` } : {}),
      ...(body ? { "content-type": "application/json" } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  const data = text ? JSON.parse(text) : null;
  if (!res.ok) throw new Error(`GitHub ${method} ${path}: ${res.status} ${data?.message ?? ""}`.trim());
  return data;
}

let cached = { token: null, expires: 0 };
async function installationToken() {
  if (cached.token && Date.now() < cached.expires - 60_000) return cached.token;
  const jwt = appJwt();
  const inst = await request("GET", `/repos/${REPO}/installation`, { token: jwt });
  const t = await request("POST", `/app/installations/${inst.id}/access_tokens`, { token: jwt });
  cached = { token: t.token, expires: Date.parse(t.expires_at) };
  return cached.token;
}

const gh = async (method, path, body) => request(method, path, { token: await installationToken(), body });

export const openPulls = () => gh("GET", `/repos/${REPO}/pulls?state=open&base=main&per_page=50`);
export const getPull = (n) => gh("GET", `/repos/${REPO}/pulls/${Number(n)}`);
export const pullFiles = (n) => gh("GET", `/repos/${REPO}/pulls/${Number(n)}/files?per_page=100`);

/** "success" | "failure" | "pending" | "waiting" (a run waits for someone to let it start) | "missing" */
export async function checkState(sha) {
  const runs = await gh("GET", `/repos/${REPO}/commits/${sha}/check-runs?check_name=${CHECK_NAME}`);
  const run = runs.check_runs?.[0];
  if (run) {
    if (run.status !== "completed") return "pending";
    return run.conclusion === "success" ? "success" : "failure";
  }
  const waiting = await gh("GET", `/repos/${REPO}/actions/runs?head_sha=${sha}&status=action_required`);
  return waiting.total_count > 0 ? "waiting" : "missing";
}

/** Let the checks of a first-time contributor start. */
export async function startWaitingChecks(sha) {
  const waiting = await gh("GET", `/repos/${REPO}/actions/runs?head_sha=${sha}&status=action_required`);
  for (const run of waiting.workflow_runs ?? []) {
    await gh("POST", `/repos/${REPO}/actions/runs/${run.id}/approve`);
  }
  return waiting.total_count ?? 0;
}

/**
 * The wall. Marks exactly this commit approved and merges it; a commit pushed
 * after the approval has no status and cannot be merged without a new one.
 */
export async function approveAndMerge(n, sha) {
  await gh("POST", `/repos/${REPO}/statuses/${sha}`, {
    state: "success",
    context: APPROVAL_CONTEXT,
    description: "Approved in the lab",
  });
  return gh("PUT", `/repos/${REPO}/pulls/${Number(n)}/merge`, { sha, merge_method: "squash" });
}

// ── Linking a colleague's GitHub account ──────────────────────────────────────
export function authorizeUrl(state, redirectUri) {
  const q = new URLSearchParams({ client_id: CLIENT_ID, redirect_uri: redirectUri, state, allow_signup: "true" });
  return `https://github.com/login/oauth/authorize?${q}`;
}

/** Trade the OAuth code for the account it belongs to. The token is used once and dropped. */
export async function accountForCode(code, redirectUri) {
  const res = await fetch("https://github.com/login/oauth/access_token", {
    method: "POST",
    headers: { accept: "application/json", "content-type": "application/json" },
    body: JSON.stringify({ client_id: CLIENT_ID, client_secret: CLIENT_SECRET, code, redirect_uri: redirectUri }),
  });
  const data = await res.json();
  if (!data.access_token) throw new Error(data.error_description || "GitHub did not accept the sign-in.");
  const user = await request("GET", "/user", { token: data.access_token });
  return { login: user.login, id: user.id };
}

export const repoUrl = `https://github.com/${REPO}`;

// ── What a pull request changes, read from GitHub's own record of it ─────────
async function contents(path, ref) {
  try {
    return await gh("GET", `/repos/${REPO}/contents/${path}?ref=${encodeURIComponent(ref)}`);
  } catch (e) {
    if (/: 404/.test(e.message)) return null;
    throw e;
  }
}

async function manifestAt(id, ref) {
  const f = await contents(`projects/${id}/travelbase.app.yaml`, ref);
  if (!f?.content) return null;
  try {
    return yaml.load(Buffer.from(f.content, "base64").toString("utf8"));
  } catch {
    return null;
  }
}

/** The input rules.pullErrors needs, for one pull request. */
export async function pullShape(pr, files) {
  const paths = files.flatMap((f) => [f.filename, f.previous_filename].filter(Boolean));
  const ids = [...new Set(paths.map((p) => p.match(/^projects\/([^/]+)\//)?.[1]).filter(Boolean))];
  const projects = new Map();
  for (const id of ids) {
    const [base, head, dir] = await Promise.all([manifestAt(id, "main"), manifestAt(id, pr.head.sha), contents(`projects/${id}`, pr.head.sha)]);
    const names = Array.isArray(dir) ? dir.map((d) => d.name) : [];
    projects.set(id, { base, head, dockerfile: names.includes("Dockerfile"), remains: names.length > 0 });
  }
  return { author: pr.user.login, paths, projects, truncated: files.length >= 100 };
}
