// Lab portal: the root of lab.travelbase.eu, behind the lab gateway.
//
// The gateway has already checked the caller's IP (Cloud Armor) and Travelbase
// sign-in (Logto) and sends the verified address in X-Forwarded-Email. This
// service is private: only the gateway may call it, so that header is trusted.
import express from "express";
import { randomBytes } from "node:crypto";
import * as store from "./store.mjs";
import * as armor from "./armor.mjs";
import * as github from "./github.mjs";
import { liveProjects } from "./registry.mjs";
import { parseCidr, keepsCallerIn } from "./ip.mjs";
import { ROLES, approvalBlocker, cleanRoles, isAdmin, isReviewer, leavesAnAdmin } from "./roles.mjs";
import { pullErrors } from "./rules.mjs";
import { page, esc, pill, button } from "./views.mjs";
import { startBody } from "./start.mjs";

const PORT = process.env.PORT || 8080;
const BASE_URL = (process.env.BASE_URL || "https://lab.travelbase.eu").replace(/\/+$/, "");
const STAFF_DOMAIN = "@travelbase.eu";
const STATE_COOKIE = "lab_gh_state";

const app = express();
app.disable("x-powered-by");
app.use(express.urlencoded({ extended: false, limit: "20kb" }));

const log = (severity, event, extra = {}) => console.log(JSON.stringify({ severity, app: "lab-portal", event, ...extra }));

// ── Who is asking ─────────────────────────────────────────────────────────────
app.use(async (req, res, next) => {
  const email = store.normEmail(req.get("x-forwarded-email") || process.env.DEV_EMAIL);
  if (!email) return res.status(401).send("Sign in through lab.travelbase.eu.");
  req.email = email;
  req.person = (await store.getPerson(email)) ?? { email, roles: [] };
  next();
});

// A form post must come from the lab itself.
app.use((req, res, next) => {
  if (req.method !== "POST") return next();
  if (req.get("origin") !== new URL(BASE_URL).origin) return res.status(403).send("Forbidden");
  next();
});

const back = (res, path, { msg, err } = {}) => {
  const q = new URLSearchParams(msg ? { msg } : err ? { err } : {});
  res.redirect(303, q.size ? `${path}?${q}` : path);
};
const flashOf = (req) => ({ msg: req.query.msg, err: req.query.err });
const render = (req, res, title, active, body) => res.send(page({ title, active, email: req.email, flash: flashOf(req), body }));
const wrap = (fn) => (req, res, next) => fn(req, res, next).catch(next);

// ── Projects ──────────────────────────────────────────────────────────────────
app.get(
  "/",
  wrap(async (req, res) => {
    const [projects, people] = await Promise.all([liveProjects(), store.listPeople()]);
    const byGithub = new Map(people.filter((p) => p.github).map((p) => [p.github.toLowerCase(), p.email]));
    const rows = projects.length
      ? projects
          .map(
            (p) => `<div class="card row"><div class="grow"><a href="/a/${esc(p.id)}/"><b>${esc(p.name)}</b></a>
<div class="muted small">${esc(p.description)}</div></div>
<div class="small muted">${esc(byGithub.get(p.github.toLowerCase()) ?? p.github)}</div></div>`,
          )
          .join("")
      : `<div class="card muted">No projects yet.</div>`;
    render(req, res, "Projects", "/", `<h1>Projects</h1>${rows}
<p class="muted small">Built something you want here? <a href="/start">Start here</a>.</p>`);
  }),
);

app.get(
  "/start",
  wrap(async (req, res) => {
    const admins = (await store.listPeople()).filter(isAdmin).map((p) => p.email);
    render(req, res, "Start here", "/start", startBody(github.repoUrl, admins));
  }),
);

// ── Reviews: the wall before anything goes live ───────────────────────────────
const projectsTouched = (files) => [...new Set(files.map((f) => f.filename.match(/^projects\/([^/]+)\//)?.[1]).filter(Boolean))];

/** Why this pull request cannot go live, from main's rules and GitHub's record of it; null when it can. */
async function wallBlocker(pr, files, approver, author) {
  const who = approvalBlocker(approver, author);
  if (who) return who;
  const shape = await github.pullShape(pr, files);
  if (shape.truncated) return "Too many changed files to check. Split the pull request.";
  const errors = pullErrors({ ...shape, authorIsAdmin: isAdmin(author) });
  return errors.length ? errors[0] : null;
}

app.get(
  "/reviews",
  wrap(async (req, res) => {
    if (!github.configured) return render(req, res, "Reviews", "/reviews", `<h1>Reviews</h1><div class="card muted">The GitHub App is not set up yet.</div>`);
    const [pulls, people] = await Promise.all([github.openPulls(), store.listPeople()]);
    const byGithubId = new Map(people.filter((p) => p.githubId).map((p) => [p.githubId, p]));
    const cards = await Promise.all(
      pulls.map(async (pr) => {
        const [checks, files] = await Promise.all([github.checkState(pr.head.sha), github.pullFiles(pr.number)]);
        const author = byGithubId.get(pr.user.id) ?? null;
        const blocker = await wallBlocker(pr, files, req.person, author);
        const checkPill = {
          success: pill("checks passed", "ok"),
          failure: pill("checks failed", "bad"),
          pending: pill("checks running"),
          waiting: pill("checks waiting to start"),
          missing: pill("no checks yet"),
        }[checks];
        let action = "";
        if (checks === "waiting" && isReviewer(req.person)) {
          action = button(`/reviews/${pr.number}/start-checks`, "Start checks", { hidden: { sha: pr.head.sha } });
        } else if (checks === "success" && !blocker) {
          action = button(`/reviews/${pr.number}/approve`, "Approve and go live", {
            hidden: { sha: pr.head.sha },
            kind: "primary",
            confirm: "Put this pull request live?",
          });
        } else if (checks === "success") {
          action = `<span class="muted small">${esc(blocker)}</span>`;
        }
        return `<div class="card"><div class="row"><div class="grow">
<a href="${esc(pr.html_url)}"><b>#${pr.number} ${esc(pr.title)}</b></a>
<div class="small muted">by ${esc(author?.email ?? `${pr.user.login} (not linked)`)} · ${projectsTouched(files).map(esc).join(", ") || "no project"}
· <a href="${esc(pr.html_url)}/files">read the code</a></div></div>${checkPill}</div>
<div class="row" style="margin-top:10px">${action}</div></div>`;
      }),
    );
    const unlinked = req.person.github
      ? ""
      : `<div class="flash err">No GitHub account linked. <a href="/me">Link it on Profile</a>, or the lab can't tell which pull requests are yours.</div>`;
    render(req, res, "Reviews", "/reviews", `<h1>Reviews</h1>${unlinked}
<p class="muted small">Read the code before you approve. Approving merges it and puts it live.</p>
${cards.join("") || `<div class="card muted">Nothing waiting.</div>`}`);
  }),
);

app.post(
  "/reviews/:n/start-checks",
  wrap(async (req, res) => {
    if (!isReviewer(req.person)) return back(res, "/reviews", { err: "You need the reviewer role." });
    const pr = await github.getPull(req.params.n);
    if (pr.head.sha !== req.body.sha) return back(res, "/reviews", { err: "The pull request changed. Look again." });
    await github.startWaitingChecks(pr.head.sha);
    await store.log(req.email, "checks.started", `#${pr.number}`);
    back(res, "/reviews", { msg: `Checks started for #${pr.number}.` });
  }),
);

app.post(
  "/reviews/:n/approve",
  wrap(async (req, res) => {
    const pr = await github.getPull(req.params.n);
    if (pr.state !== "open" || pr.base.ref !== "main") return back(res, "/reviews", { err: "This pull request is not open." });
    // Approve what the reviewer saw, nothing pushed after.
    if (pr.head.sha !== req.body.sha) return back(res, "/reviews", { err: "New commits arrived. Read them first." });
    const author = await store.personByGithubId(pr.user.id);
    const blocker = await wallBlocker(pr, await github.pullFiles(pr.number), req.person, author);
    if (blocker) return back(res, "/reviews", { err: blocker });
    if ((await github.checkState(pr.head.sha)) !== "success") return back(res, "/reviews", { err: "The checks have not passed." });
    await github.approveAndMerge(pr.number, pr.head.sha);
    await store.log(req.email, "pull.approved", `#${pr.number} ${pr.head.sha.slice(0, 7)} by ${author.email}`);
    log("INFO", "pull.approved", { pull: pr.number, sha: pr.head.sha });
    back(res, "/reviews", { msg: `#${pr.number} is merged. It is live in a few minutes.` });
  }),
);

// ── Me: roles and the GitHub link ─────────────────────────────────────────────
app.get(
  "/me",
  wrap(async (req, res) => {
    const p = req.person;
    const roles = p.roles?.length ? p.roles.map((r) => pill(r)).join(" ") : `<span class="muted">none yet, ask an admin</span>`;
    const gh = p.github
      ? `<div class="row"><div class="grow">Linked to <b>${esc(p.github)}</b></div>${button("/me/github/unlink", "Unlink", { kind: "danger" })}</div>`
      : github.configured
        ? `<div class="row"><div class="grow muted">Not linked. Builders link the GitHub account they send pull requests from.</div><a href="/me/github"><button class="primary">Link GitHub</button></a></div>`
        : `<div class="muted">The GitHub App is not set up yet.</div>`;
    render(req, res, "Profile", "/me", `<h1>Profile</h1><div class="card"><div class="small muted">Roles</div>${roles}</div>
<div class="card"><div class="small muted">GitHub</div>${gh}</div>`);
  }),
);

app.get("/me/github", (req, res) => {
  const state = randomBytes(16).toString("hex");
  res.cookie(STATE_COOKIE, state, { httpOnly: true, secure: true, sameSite: "lax", maxAge: 10 * 60 * 1000, path: "/me/github" });
  res.redirect(github.authorizeUrl(state, `${BASE_URL}/me/github/callback`));
});

app.get(
  "/me/github/callback",
  wrap(async (req, res) => {
    const sent = (req.get("cookie") || "").match(new RegExp(`${STATE_COOKIE}=([a-f0-9]+)`))?.[1];
    res.clearCookie(STATE_COOKIE, { path: "/me/github" });
    if (!sent || sent !== req.query.state || typeof req.query.code !== "string") return back(res, "/me", { err: "Linking failed. Try again." });
    try {
      const acct = await github.accountForCode(req.query.code, `${BASE_URL}/me/github/callback`);
      await store.linkGithub(req.email, acct.login, acct.id);
      back(res, "/me", { msg: `Linked to ${acct.login}.` });
    } catch (e) {
      back(res, "/me", { err: e.message });
    }
  }),
);

app.post(
  "/me/github/unlink",
  wrap(async (req, res) => {
    await store.unlinkGithub(req.email);
    back(res, "/me", { msg: "GitHub unlinked." });
  }),
);

// ── Settings (admins) ─────────────────────────────────────────────────────────
const adminOnly = (req, res, next) => (isAdmin(req.person) ? next() : render(req, res, "Settings", "/settings", `<h1>Settings</h1><div class="card muted">Only admins can change settings.</div>`));

app.get(
  "/settings",
  adminOnly,
  wrap(async (req, res) => {
    const [accessCfg, people, audit, enforced] = await Promise.all([
      store.getAccess(),
      store.listPeople(),
      store.recentAudit(),
      armor.currentRanges().catch(() => null),
    ]);
    const stored = accessCfg.ips.map((i) => i.cidr).sort();
    const drift = enforced && JSON.stringify([...enforced].sort()) !== JSON.stringify(stored);
    const ipRows = accessCfg.ips
      .map(
        (i) => `<tr><td><code>${esc(i.cidr)}</code></td><td>${esc(i.label)}</td>
<td style="text-align:right">${button("/settings/ips/remove", "Remove", { hidden: { cidr: i.cidr }, kind: "danger", confirm: "Remove this IP?" })}</td></tr>`,
      )
      .join("");
    const roleBoxes = (p) =>
      ROLES.map((r) => `<label class="small"><input type="checkbox" name="roles" value="${r}"${p?.roles?.includes(r) ? " checked" : ""}> ${r}</label>`).join(" ");
    const peopleRows = people
      .map(
        (p) => `<tr><td>${esc(p.email)}</td><td class="small muted">${esc(p.github ?? "")}</td>
<td><form class="inline" method="post" action="/settings/people"><input type="hidden" name="email" value="${esc(p.email)}">${roleBoxes(p)} <button>Save</button></form></td>
<td style="text-align:right">${button("/settings/people/remove", "Remove", { hidden: { email: p.email }, kind: "danger", confirm: "Remove this person?" })}</td></tr>`,
      )
      .join("");
    const auditRows = audit
      .map((a) => `<tr><td class="small muted">${a.at ? a.at.toISOString().slice(0, 16).replace("T", " ") : ""}</td><td class="small">${esc(a.by)}</td><td class="small">${esc(a.action)}</td><td class="small">${esc(a.detail)}</td></tr>`)
      .join("");
    render(req, res, "Settings", "/settings", `<h1>Settings</h1>
<h2>Allowed IPs</h2>
<p class="muted small">Only these addresses reach the lab. Everyone else gets nothing, not even the sign-in page.</p>
${drift ? `<div class="flash err">Cloud Armor lets in ${esc(enforced.join(", ") || "nobody")}, which differs from this list. Save the list again.</div>` : ""}
<table><tr><th>IP or range</th><th>Label</th><th></th></tr>${ipRows}</table>
<form method="post" action="/settings/ips/add" class="row" style="margin-top:10px">
<input type="text" name="cidr" placeholder="91.183.202.96 or 2a02:1810::/48" required>
<input type="text" name="label" placeholder="Office" required><button class="primary">Add</button></form>
<h2>People and roles</h2>
<p class="muted small">Builder: sends projects. Reviewer: approves them. Admin: these settings.</p>
<table><tr><th>Person</th><th>GitHub</th><th>Roles</th><th></th></tr>${peopleRows}</table>
<form method="post" action="/settings/people" class="row" style="margin-top:10px">
<input type="email" name="email" placeholder="name@travelbase.eu" required>${roleBoxes(null)}<button class="primary">Add</button></form>
<h2>Recent changes</h2><table>${auditRows}</table>`);
  }),
);

async function saveIps(req, res, ips) {
  const cidrs = ips.map((i) => i.cidr);
  if (!keepsCallerIn(cidrs, req.get("x-forwarded-for"))) {
    return back(res, "/settings", { err: "That would lock you out. Your own IP has to stay on the list." });
  }
  await armor.applyRanges(cidrs);
  await store.setAccess(ips, req.email);
  back(res, "/settings", { msg: "Allowed IPs saved. Cloud Armor takes up to a minute." });
}

app.post(
  "/settings/ips/add",
  adminOnly,
  wrap(async (req, res) => {
    const cidr = parseCidr(req.body.cidr);
    const label = String(req.body.label ?? "").trim().slice(0, 60);
    if (!cidr) return back(res, "/settings", { err: "Not an IP address, or a range wider than /24 (IPv4) or /48 (IPv6)." });
    if (!label) return back(res, "/settings", { err: "Give it a label." });
    const { ips } = await store.getAccess();
    if (ips.some((i) => i.cidr === cidr)) return back(res, "/settings", { err: "Already on the list." });
    await saveIps(req, res, [...ips, { cidr, label }]);
  }),
);

app.post(
  "/settings/ips/remove",
  adminOnly,
  wrap(async (req, res) => {
    const { ips } = await store.getAccess();
    await saveIps(req, res, ips.filter((i) => i.cidr !== req.body.cidr));
  }),
);

app.post(
  "/settings/people",
  adminOnly,
  wrap(async (req, res) => {
    const email = store.normEmail(req.body.email);
    if (!email.endsWith(STAFF_DOMAIN)) return back(res, "/settings", { err: `Only ${STAFF_DOMAIN} accounts.` });
    const roles = cleanRoles(req.body.roles);
    if (!leavesAnAdmin(await store.listPeople(), email, roles)) return back(res, "/settings", { err: "The lab needs at least one admin." });
    await store.setRoles(email, roles, req.email);
    back(res, "/settings", { msg: `Saved ${email}.` });
  }),
);

app.post(
  "/settings/people/remove",
  adminOnly,
  wrap(async (req, res) => {
    const email = store.normEmail(req.body.email);
    if (!leavesAnAdmin(await store.listPeople(), email, [])) return back(res, "/settings", { err: "The lab needs at least one admin." });
    await store.removePerson(email, req.email);
    back(res, "/settings", { msg: `Removed ${email}.` });
  }),
);

app.use((err, req, res, _next) => {
  log("ERROR", "request.failed", { path: req.path, message: err.message });
  res.status(500).send(page({ title: "Error", email: req.email, flash: { err: "Something went wrong. Try again, or tell an admin." }, body: "" }));
});

app.listen(PORT, () => log("INFO", "app.started", { port: PORT }));
