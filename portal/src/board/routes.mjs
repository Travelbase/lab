// The board: every project and idea at Travelbase, from idea to live. Server-rendered like the rest
// of the portal. Lab admins are the board's admins; each project has its own owner, builders and testers.
import express from "express";
import { page, esc, button, avatar } from "../views.mjs";
import { listPeople } from "../store.mjs";
import { isAdmin } from "../roles.mjs";
import * as db from "./store.mjs";
import * as R from "./rules.mjs";
import { BOARD_JS } from "./client.mjs";

class UserError extends Error {}
const rule = (fn) => { try { return fn(); } catch (e) { throw new UserError(e.message); } };
const bad = (msg) => new UserError(msg);

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const fmt = (ms) => { if (!ms) return ""; const d = new Date(ms); return `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`; };
const nameOf = (e) => (e && String(e).includes("@") ? R.nameFromEmail(e) : e || "Someone");
const statusPill = (s) => `<span class="pill status st-${esc(s)}"><span class="dot"></span>${esc(R.STATUS_NAMES[s] || s)}</span>`;
const linkify = (t) => esc(t).replace(/https?:\/\/[^\s<]+/g, (u) => `<a href="${u}" target="_blank" rel="noopener">${u}</a>`);
const arr = (v) => [].concat(v ?? []).filter((x) => typeof x === "string" && x);

const cleanLink = (u) => {
  u = String(u || "").trim();
  if (!u) return "";
  if (!/^https?:\/\/\S+$/i.test(u)) throw bad("That link doesn't look right. It should start with https://");
  return u;
};

let listsReady;
const ready = () => (listsReady ??= db.ensureLists().catch((e) => { listsReady = null; throw e; }));

/**
 * @param {object} deps  back(res, path, flash), wrap(fn), liveProjects()
 */
export function boardRoutes({ back, wrap, liveProjects }) {
  const r = express.Router();
  const labApps = () => liveProjects().catch(() => []);

  const show = (req, res, { title, active = "/", body, wide = false, script = "" }) =>
    res.send(page({ title, active, email: req.email, flash: { msg: req.query.msg, err: req.query.err }, body, wide, script }));

  const ctxOf = (req) => ({ me: req.email, admin: isAdmin(req.person), now: Date.now(), to: "/" });

  /** A form post: run it, then go back with a message, or with the reason it was refused. */
  const act = (fn) =>
    wrap(async (req, res) => {
      await ready();
      const ctx = ctxOf(req);
      try {
        const out = await fn(req, ctx);
        if (out?.redirect) return res.redirect(303, out.redirect);
        back(res, out?.to ?? ctx.to, { msg: out?.msg });
      } catch (e) {
        if (!(e instanceof UserError)) throw e;
        back(res, ctx.to, { err: e.message });
      }
    });

  const findItem = (D, id) => {
    const p = D.items.find((x) => x.id === id);
    if (!p) throw bad("This project doesn't exist any more.");
    return p;
  };
  const listName = (D, id) => D.lists.find((l) => l.id === id)?.name || "";
  const listOf = (D, kind) => D.lists.filter((l) => l.kind === kind).sort((a, b) => a.order - b.order || a.name.localeCompare(b.name));
  const log = (p, type, ctx, details) => db.logEvent(p, type, ctx.me, details, ctx.now);
  const save = (p) => db.set("items", p.id, p);

  // ── The board ──────────────────────────────────────────────────────────────
  const STAGE = { idea: "Stage 0", experiment: "Stage 1", beta: "Stage 2", live: "Stage 3", aborted: "Parked", double: "Parked" };
  const initials = (t) => { const w = String(t || "?").split(/\s+/).filter(Boolean); return ((w[0]?.[0] || "?") + (w.length > 1 ? w[1][0] : "")).toUpperCase(); };
  const ago = (ms, now) => { const d = Math.max(0, Math.floor((now - (ms || now)) / R.DAY)); return d === 0 ? "today" : d === 1 ? "yesterday" : `${d} days ago`; };

  /** Every app running in the lab is a project on the board too: one list, never two. */
  async function syncLabApps(D, apps, now) {
    const linked = new Set(D.items.map((p) => p.labApp).filter(Boolean));
    const fresh = apps.filter((a) => !linked.has(a.id));
    if (!fresh.length) return;
    const byGithub = new Map((await listPeople()).filter((x) => x.github).map((x) => [x.github.toLowerCase(), x.email]));
    for (const a of fresh) {
      const p = { id: `lab-${a.id}`, title: a.name, oneLiner: String(a.description || "Runs in the lab.").slice(0, 200), explanation: "", division: "", area: "", units: [], tools: [], mainLink: "", otherLinks: [], labApp: a.id,
        status: "experiment", owner: byGithub.get(String(a.github || "").toLowerCase()) || null, builders: [], testers: [], checklist: {}, usage: null,
        createdAt: now, createdBy: "The lab", editedAt: now, statusSince: now, lastActivityAt: now };
      await db.logEvent(p, "created", "The lab", { status: "experiment" }, now);
      await save(p);
      D.items.push(p);
    }
  }

  const tile = (D, p, now) => {
    const open = D.feedback.filter((x) => x.itemId === p.id && !x.archived && x.status !== "done").length;
    const team = [p.owner, ...(p.builders || [])].filter(Boolean).slice(0, 4);
    const tools = (p.tools || []).map((t) => listName(D, t)).filter(Boolean);
    const place = [listName(D, p.division), listName(D, p.area)].filter(Boolean).join(" · ");
    return `<a class="tile" href="/p/${esc(p.id)}" style="--c:var(--s-${p.status})"><div class="t">${esc(p.title)}</div><div class="o">${esc(p.oneLiner)}</div>
${tools.length || p.labApp ? `<div class="chips">${p.labApp ? `<span class="chip lab">Runs in the lab</span>` : ""}${tools.map((t) => `<span class="chip">${esc(t)}</span>`).join("")}</div>` : ""}
${place ? `<div class="meta">${esc(place)}</div>` : ""}
<div class="foot">${team.length ? `<span class="avs">${team.map((e) => avatar(e)).join("")}</span>` : `<span class="nobody">Looking for a builder</span>`}
<span class="grow">${open ? `${open} open feedback · ` : ""}${ago(p.lastActivityAt, now)}</span></div></a>`;
  };

  r.get("/", wrap(async (req, res) => {
    await ready();
    const ctx = ctxOf(req);
    const [D, apps] = await Promise.all([db.loadAll(), labApps()]);
    await syncLabApps(D, apps, ctx.now);
    const f = { q: String(req.query.q || "").trim().toLowerCase(), division: req.query.division || "", unit: req.query.unit || "", tool: req.query.tool || "", mine: req.query.mine === "1", all: req.query.all === "1" };
    const textOf = (p) => [p.title, p.oneLiner, p.explanation, ...D.feedback.filter((x) => x.itemId === p.id).map((x) => x.text), ...D.notes.filter((x) => x.itemId === p.id).map((x) => x.text)].join(" ").toLowerCase();
    const shown = D.items
      .filter((p) => (!f.q || textOf(p).includes(f.q)) && (!f.division || p.division === f.division) && (!f.unit || (p.units || []).includes(f.unit)) && (!f.tool || (p.tools || []).includes(f.tool)) && (!f.mine || R.roleOf(p, ctx.me) || p.createdBy === ctx.me))
      .sort((a, b) => (b.lastActivityAt || 0) - (a.lastActivityAt || 0));

    const cols = R.COLUMNS.map((s) => {
      const list = shown.filter((p) => p.status === s);
      return `<section class="col" style="--c:var(--s-${s})"><div class="stage">${STAGE[s]}</div><h2>${R.STATUS_NAMES[s]}<span class="n">${list.length}</span></h2><div class="hint">${esc(R.STATUS_HINTS[s])}</div>
${list.map((p) => tile(D, p, ctx.now)).join("") || `<div class="empty">${s === "idea" ? `No ideas yet. <a href="/p/new">Add one</a>` : "Nothing here yet."}</div>`}</section>`;
    }).join("");
    const parkedList = shown.filter((p) => p.status === "aborted" || p.status === "double");
    const parked = f.all
      ? `<h2>Aborted and doubles <span class="muted small">${parkedList.length}</span></h2>${parkedList.length ? `<div class="parked">${parkedList.map((p) => tile(D, p, ctx.now)).join("")}</div>` : `<div class="empty">Nothing here.</div>`}`
      : "";

    const invites = D.invitations.filter((i) => i.person === ctx.me && i.status === "pending");
    const requests = D.requests.filter((q) => q.status === "pending" && D.items.some((p) => p.id === q.itemId && R.canOwn(p, ctx.me, false)));
    const titleOf = (id) => esc(D.items.find((p) => p.id === id)?.title || "?");
    const waiting = invites.length || requests.length
      ? `<div class="card waiting"><span class="card-title">Waiting for you</span>
${invites.map((i) => `<div class="row small">${avatar(i.invitedBy)}<div class="grow">${esc(nameOf(i.invitedBy))} invited you to <a href="/p/${esc(i.itemId)}">${titleOf(i.itemId)}</a> as ${esc(i.role)}</div>
<span class="sm">${button(`/invitations/${i.id}/accept`, "Join", { kind: "primary" })} ${button(`/invitations/${i.id}/decline`, "Decline")}</span></div>`).join("")}
${requests.map((q) => `<div class="row small">${avatar(q.person)}<div class="grow">${esc(nameOf(q.person))} asks to become a builder of <a href="/p/${esc(q.itemId)}">${titleOf(q.itemId)}</a></div>
<span class="sm">${button(`/requests/${q.id}/accept`, "Accept", { kind: "primary" })} ${button(`/requests/${q.id}/decline`, "Decline")}</span></div>`).join("")}</div>`
      : "";

    const opt = (kind, cur, label) => `<select name="${kind}" onchange="this.form.submit()"><option value="">${label}</option>${listOf(D, kind).filter((l) => l.active || l.id === cur).map((l) => `<option value="${esc(l.id)}"${l.id === cur ? " selected" : ""}>${esc(l.name)}</option>`).join("")}</select>`;
    const filters = `<form class="filters" method="get" action="/">
<div class="search"><input type="search" name="q" value="${esc(req.query.q || "")}" placeholder="Search projects, feedback, notes"></div>
${opt("division", f.division, "Division")}${opt("unit", f.unit, "Business unit")}${opt("tool", f.tool, "AI tool")}
<label class="toggle"><input type="checkbox" name="mine" value="1"${f.mine ? " checked" : ""} onchange="this.form.submit()"> Only mine</label>
<label class="toggle"><input type="checkbox" name="all" value="1"${f.all ? " checked" : ""} onchange="this.form.submit()"> Aborted and doubles</label></form>`;

    show(req, res, { title: "Board", wide: true, body: `<div class="pagehead"><div class="grow"><h1>Board</h1><p>Every project and idea at Travelbase, from idea to live.</p></div>
<a href="/activity"><button class="ghost">Activity</button></a><a href="/p/new"><button class="primary">+ New project or idea</button></a></div>
${waiting}${filters}<div class="cols">${cols}</div>${parked}
<p class="muted small" style="margin-top:24px">Want your project to run in the lab itself? <a href="/start">Start here</a>.</p>` });
  }));

  r.get("/activity", wrap(async (req, res) => {
    await ready();
    const [items, events] = await Promise.all([db.list("items"), db.list("events")]);
    const rows = events.sort((a, b) => b.at - a.at).slice(0, 100).map((e) => {
      const p = items.find((x) => x.id === e.itemId);
      return p ? `<tr><td class="small muted">${fmt(e.at)}</td><td><a href="/p/${esc(p.id)}">${esc(p.title)}</a></td><td class="small">${esc(R.describe(e, nameOf))}</td></tr>` : "";
    }).join("");
    show(req, res, { title: "Activity", body: `<h1>Activity</h1><p class="lead">What happened on the board, newest first.</p>${rows ? `<table>${rows}</table>` : `<div class="card muted">Nothing yet.</div>`}` });
  }));

  r.get("/similar", wrap(async (req, res) => {
    res.json(R.similar(await db.list("items"), String(req.query.q || ""), String(req.query.except || "")));
  }));

  // ── Add and edit ───────────────────────────────────────────────────────────
  async function formPage(req, res, p) {
    await ready();
    const ctx = ctxOf(req);
    const [D, apps] = await Promise.all([db.loadAll(), labApps()]);
    const v = p || { title: "", oneLiner: "", explanation: "", division: "", area: "", units: [], tools: [], mainLink: "", otherLinks: [], labApp: String(req.query.labApp || "") };
    if (!p && v.labApp) { const a = apps.find((x) => x.id === v.labApp); if (a) { v.title = a.name; v.oneLiner = a.description; } }
    const live = (l, cur) => l.active || [].concat(cur).includes(l.id);
    const divs = listOf(D, "division").filter((l) => live(l, v.division));
    const areas = divs.map((d) => `<optgroup label="${esc(d.name)}" data-div="${esc(d.id)}">${listOf(D, "area").filter((a) => a.divisionId === d.id && live(a, v.area)).map((a) => `<option value="${esc(a.id)}"${a.id === v.area ? " selected" : ""}>${esc(a.name)}</option>`).join("")}</optgroup>`).join("");
    const boxes = (kind, name, cur) => listOf(D, kind).filter((l) => live(l, cur)).map((l) => `<label><input type="checkbox" name="${name}" value="${esc(l.id)}"${cur.includes(l.id) ? " checked" : ""}> ${esc(l.name)}</label>`).join("");
    const appOpts = apps.map((a) => `<option value="${esc(a.id)}"${a.id === v.labApp ? " selected" : ""}>${esc(a.name)}</option>`).join("");
    const isNew = !p;
    const statusField = isNew
      ? `<div class="field"><label>Where is it now?</label><div class="choice">
<label><input type="radio" name="status" value="idea" checked> <b>An idea</b><span class="small muted">Nobody builds it yet. Someone can pick it up.</span></label>
<label><input type="radio" name="status" value="experiment"> <b>I'm building it</b><span class="small muted">It starts in Experiment with you as owner.</span></label></div></div>`
      : "";
    const ownerField = !isNew && R.canOwn(p, ctx.me, ctx.admin)
      ? `<div class="field"><label>Owner</label><input type="email" name="owner" value="${esc(p.owner || "")}" placeholder="name@travelbase.eu"><div class="muted">Type a colleague's address to hand it over.</div></div>`
      : "";
    show(req, res, { title: isNew ? "New project or idea" : `Edit ${p.title}`, script: BOARD_JS, body: `<div class="crumbs"><a href="${isNew ? "/" : `/p/${esc(p.id)}`}">← ${isNew ? "Board" : esc(p.title)}</a></div><h1>${isNew ? "New project or idea" : "Edit project"}</h1>
<form method="post" action="${isNew ? "/p" : `/p/${esc(p.id)}`}" class="card sheet">
<div class="field"><label>Title</label><input type="text" name="title" maxlength="120" required value="${esc(v.title)}" data-similar="${esc(p?.id || "")}"><div class="small muted" id="similar"></div></div>
<div class="field"><label>One-liner</label><input type="text" name="oneLiner" maxlength="200" required value="${esc(v.oneLiner)}" placeholder="What does it do and who is it for?"></div>
${statusField}
<div class="field"><label>Explanation (optional)</label><textarea name="explanation" placeholder="How it works, the prompt or steps, results so far.">${esc(v.explanation)}</textarea></div>
<div class="row" style="align-items:flex-start;gap:14px"><div class="field grow"><label>Division</label><select name="division"><option value="">Choose…</option>${divs.map((d) => `<option value="${esc(d.id)}"${d.id === v.division ? " selected" : ""}>${esc(d.name)}</option>`).join("")}</select></div>
<div class="field grow"><label>Area</label><select name="area"><option value="">Choose…</option>${areas}</select></div></div>
<div class="field"><label>AI tools</label><div class="checks">${boxes("tool", "tools", v.tools || [])}</div>
<input type="text" name="newTool" maxlength="40" placeholder="Missing a tool? Type its name" style="margin-top:8px"></div>
<div class="field"><label>Business units (optional)</label><div class="checks">${boxes("unit", "units", v.units || [])}</div></div>
<div class="field"><label>Main link (optional)</label><input type="url" name="mainLink" value="${esc(v.mainLink)}" placeholder="https://"><div class="muted">The tool itself: a Lovable preview, a claude.ai page…</div></div>
<div class="field"><label>Other links (optional)</label><textarea name="otherLinks" placeholder="One link per line">${esc((v.otherLinks || []).join("\n"))}</textarea></div>
<div class="field"><label>Lab app (optional)</label><select name="labApp"><option value="">None</option>${appOpts}</select></div>
${ownerField}
<div class="row" style="border-top:1px solid var(--line);padding-top:16px;margin-top:4px"><button class="primary">${isNew ? "Add to the board" : "Save changes"}</button><a href="${isNew ? "/" : `/p/${esc(p.id)}`}"><button type="button" class="ghost">Cancel</button></a><span class="small muted grow" style="text-align:right">Division, area and an AI tool are needed once someone builds it.</span></div></form>` });
  }

  /** Check a submitted form. Ideas need only a title and a one-liner. */
  async function readForm(D, body, existing, status, ctx) {
    const t = String(body.title || "").trim(), o = String(body.oneLiner || "").trim();
    if (!t) throw bad("Give it a title.");
    if (t.length > 120) throw bad("The title is too long (120 characters at most).");
    if (!o) throw bad("Add a one-liner.");
    if (o.length > 200) throw bad("The one-liner is too long (200 characters at most).");
    const item = (id, kind) => D.lists.find((l) => l.id === id && l.kind === kind);
    const ok = (l, was) => l && (l.active || [].concat(was ?? []).includes(l.id));
    const div = body.division ? item(body.division, "division") : null;
    if (body.division && !ok(div, existing?.division)) throw bad("Choose a division.");
    const area = body.area ? item(body.area, "area") : null;
    if (body.area && (!ok(area, existing?.area) || area.divisionId !== div?.id)) throw bad("Choose an area in that division.");
    const units = [...new Set(arr(body.units))];
    for (const u of units) if (!ok(item(u, "unit"), existing?.units)) throw bad("Unknown business unit.");
    const tools = [...new Set(arr(body.tools))];
    for (const u of tools) if (!ok(item(u, "tool"), existing?.tools)) throw bad("Unknown AI tool.");
    const newTool = String(body.newTool || "").trim().replace(/\s+/g, " ").slice(0, 40);
    if (newTool) {
      const ex = D.lists.find((l) => l.kind === "tool" && l.name.toLowerCase() === newTool.toLowerCase());
      if (ex && !ex.active && !ctx.admin) throw bad("That tool is switched off.");
      const id = ex?.id || `tool-${R.newId().slice(0, 6)}`;
      if (!ex || !ex.active) { await db.set("lists", id, { kind: "tool", name: ex?.name || newTool, order: ex?.order ?? 99, active: true }); D.lists.push({ id, kind: "tool", name: newTool, order: 99, active: true }); }
      if (!tools.includes(id)) tools.push(id);
    }
    if (status !== "idea" && (!div || !area || !tools.length)) throw bad("Choose a division, an area and at least one AI tool.");
    const others = String(body.otherLinks || "").split(/\r?\n/).map((s) => s.trim()).filter(Boolean).map(cleanLink);
    const labApp = String(body.labApp || "").trim();
    if (labApp && !/^[a-z][a-z0-9-]{1,29}$/.test(labApp)) throw bad("Unknown lab app.");
    return { title: t, oneLiner: o, explanation: String(body.explanation || "").trim().slice(0, 5000), division: div?.id || "", area: area?.id || "", units, tools, mainLink: cleanLink(body.mainLink), otherLinks: others, labApp };
  }

  r.get("/p/new", wrap(async (req, res) => formPage(req, res, null)));

  r.post("/p", act(async (req, ctx) => {
    ctx.to = "/p/new";
    const D = await db.loadAll();
    const status = req.body.status === "experiment" ? "experiment" : "idea";
    const v = await readForm(D, req.body, null, status, ctx);
    const p = { id: R.newId(), ...v, status, owner: status === "idea" ? null : ctx.me, builders: [], testers: [], checklist: {}, usage: null,
      createdAt: ctx.now, createdBy: ctx.me, editedAt: ctx.now, statusSince: ctx.now, lastActivityAt: ctx.now };
    await log(p, "created", ctx, { status });
    await save(p);
    return { to: `/p/${p.id}`, msg: status === "idea" ? "Your idea is on the board." : "Added to the board." };
  }));

  r.get("/p/:id/edit", wrap(async (req, res) => {
    const p = await db.get("items", req.params.id);
    if (!p) return back(res, "/", { err: "This project doesn't exist any more." });
    if (!R.canManage(p, req.email, isAdmin(req.person))) return back(res, `/p/${p.id}`, { err: "Only the owner, builders and admins can edit this project." });
    return formPage(req, res, p);
  }));

  r.post("/p/:id", act(async (req, ctx) => {
    const D = await db.loadAll();
    const p = findItem(D, req.params.id);
    ctx.to = `/p/${p.id}/edit`;
    if (!R.canManage(p, ctx.me, ctx.admin)) throw bad("Only the owner, builders and admins can edit this project.");
    const v = await readForm(D, req.body, p, p.status, ctx);
    const fields = [];
    if (v.title !== p.title) fields.push("title");
    if (v.oneLiner !== p.oneLiner) fields.push("one-liner");
    if (v.explanation !== (p.explanation || "")) fields.push("explanation");
    if (v.division !== (p.division || "") || v.area !== (p.area || "")) fields.push("division and area");
    if (JSON.stringify(v.units) !== JSON.stringify(p.units || [])) fields.push("business units");
    if (JSON.stringify(v.tools) !== JSON.stringify(p.tools || [])) fields.push("AI tools");
    if (v.mainLink !== (p.mainLink || "") || JSON.stringify(v.otherLinks) !== JSON.stringify(p.otherLinks || []) || v.labApp !== (p.labApp || "")) fields.push("links");
    Object.assign(p, v);
    if (fields.length) { p.editedAt = ctx.now; await log(p, "edited", ctx, { fields }); }
    const owner = req.body.owner === undefined ? undefined : R.norm(req.body.owner);
    if (owner !== undefined && owner !== (p.owner || "") && owner) {
      if (!R.canOwn(p, ctx.me, ctx.admin)) throw bad("Only the owner or an admin can change the owner.");
      if (!R.isEmail(owner)) throw bad("The owner's address must end in @travelbase.eu.");
      p.owner = owner;
      p.builders = (p.builders || []).filter((x) => x !== owner);
      p.testers = (p.testers || []).filter((x) => x !== owner);
      await log(p, "owner", ctx, { name: R.nameFromEmail(owner) });
    }
    await save(p);
    return { to: `/p/${p.id}`, msg: "Changes saved." };
  }));

  r.post("/p/:id/delete", act(async (req, ctx) => {
    const D = await db.loadAll();
    const p = findItem(D, req.params.id);
    ctx.to = `/p/${p.id}`;
    if (!ctx.admin) throw bad("Only lab admins can delete a project. Aborting it is usually better.");
    for (const name of ["feedback", "notes", "invitations", "requests", "opens"]) for (const x of D[name].filter((x) => x.itemId === p.id)) await db.del(name, x.id);
    for (const e of (await db.list("events")).filter((e) => e.itemId === p.id)) await db.del("events", e.id);
    await db.del("items", p.id);
    return { to: "/", msg: `${p.title} is deleted.` };
  }));

  // ── The project page ───────────────────────────────────────────────────────
  r.get("/p/:id", wrap(async (req, res) => {
    await ready();
    const ctx = ctxOf(req);
    const [D, events] = await Promise.all([db.loadAll(), db.list("events")]);
    const p = D.items.find((x) => x.id === req.params.id);
    if (!p) return back(res, "/", { err: "This project doesn't exist any more." });
    const me = ctx.me, manage = R.canManage(p, me, ctx.admin), own = R.canOwn(p, me, ctx.admin), role = R.roleOf(p, me);
    const k = R.kpis(p, D.feedback, D.opens, ctx.now);
    const id = esc(p.id);

    // header and status
    const banner = p.status === "aborted"
      ? `<div class="banner">Aborted: ${esc(p.abortReason)}</div>`
      : p.status === "double"
        ? `<div class="banner">This is a double of&nbsp;<a href="/p/${esc(p.doubleOf)}">${esc(D.items.find((x) => x.id === p.doubleOf)?.title || "another project")}</a>. Feedback goes there.</div>`
        : "";
    const target = p.mainLink || (p.labApp ? `/a/${p.labApp}/` : "");
    const acts = [];
    if (target) acts.push(`<form class="inline" method="post" action="/p/${id}/open" target="_blank"><button class="primary">Open ↗</button></form>`);
    if (p.status === "idea") acts.push(button(`/p/${id}/build`, "I'll build this", { kind: target ? "" : "primary", confirm: "You become the owner and it moves to Experiment." }));
    if (manage && ["experiment", "beta", "live"].includes(p.status)) {
      const others = ["experiment", "beta", "live"].filter((s) => s !== p.status);
      acts.push(`<form class="inline row" method="post" action="/p/${id}/status" style="gap:6px"><select name="to">${others.map((s) => `<option value="${s}">Move to ${R.STATUS_NAMES[s]}</option>`).join("")}</select><button>Move</button></form>`);
    }
    if (manage && p.status === "aborted") acts.push(button(`/p/${id}/status`, "Restart in Experiment", { hidden: { to: "experiment" } }), button(`/p/${id}/status`, "Restart in Beta", { hidden: { to: "beta" } }));
    if (manage && p.status === "double") acts.push(button(`/p/${id}/status`, "Not a double", { hidden: { to: R.statusAfterDouble(p) } }));
    if (manage) acts.push(`<a href="/p/${id}/edit"><button>Edit</button></a>`);
    if (manage && !["aborted", "double"].includes(p.status)) {
      acts.push(`<details class="inline pop"><summary>Abort</summary><form method="post" action="/p/${id}/status"><input type="hidden" name="to" value="aborted"><div class="small muted" style="margin-bottom:6px">Why do you stop it?</div><div class="row"><input type="text" name="reason" maxlength="200" required class="grow" placeholder="One line"><button class="danger">Abort</button></div></form></details>`);
      const candidates = D.items.filter((x) => x.id !== p.id && x.status !== "double").sort((a, b) => a.title.localeCompare(b.title));
      if (candidates.length) acts.push(`<details class="inline pop"><summary>It's a double</summary><form method="post" action="/p/${id}/status"><input type="hidden" name="to" value="double"><div class="small muted" style="margin-bottom:6px">Which project does the same?</div><div class="row"><select name="doubleOf" required class="grow"><option value="">Choose…</option>${candidates.map((x) => `<option value="${esc(x.id)}">${esc(x.title)}</option>`).join("")}</select><button>Mark</button></div></form></details>`);
    }
    if (ctx.admin) acts.push(`<span class="grow"></span>${button(`/p/${id}/delete`, "Delete", { kind: "ghost", confirm: "Delete this project, its feedback and notes? This can't be undone." })}`);

    // numbers and checklist
    const lines = R.checklistFor(p, k);
    const ticked = lines ? lines.filter((l) => l.checked).length : 0;
    const checklist = lines
      ? `<div class="card" style="--c:var(--s-${p.status})"><div class="row"><span class="card-title grow" style="margin:0">${R.STATUS_NAMES[p.status]} checklist</span><span class="small muted">${ticked} of ${lines.length}</span></div>
<div class="bar-progress"><i style="width:${Math.round((ticked / lines.length) * 100)}%"></i></div>
<ul class="checklist">${lines.map((l) => `<li><form method="post" action="/p/${id}/checklist"><input type="hidden" name="index" value="${l.index}"><input type="hidden" name="checked" value="${l.checked ? "" : "1"}">
<label><input type="checkbox"${l.checked ? " checked" : ""}${l.auto || !manage ? " disabled" : ' onchange="this.form.submit()"'}><span class="${l.checked ? "on" : ""}">${esc(l.text)}${l.auto ? ' <span class="muted small">· ticks itself</span>' : ""}</span></label></form></li>`).join("")}</ul></div>`
      : "";
    const betaText = { in: `${k.beta.days} d`, was: `${k.beta.days} d`, skipped: "Skipped", none: "–" }[k.beta.state];
    const numbers = p.status === "idea" || p.status === "double" ? "" : `<div class="kpis"><div class="card"><b>${k.feedback.pct === null ? "–" : k.feedback.pct + "%"}</b><span>feedback resolved</span></div>
<div class="card"><b>${k.sessions ?? "–"}</b><span>sessions${p.usage?.period ? `, ${esc(p.usage.period)}` : ""}</span></div>
<div class="card"><b>${k.openedBy}</b><span>opened it in 30 days</span></div>
<div class="card"><b>${esc(betaText)}</b><span>${k.beta.state === "in" ? "in Beta so far" : "in Beta"}</span></div></div>`;

    // feedback and notes
    const shots = (kind, doc) => (doc.images || []).length ? `<div class="shots">${doc.images.map((_, n) => `<a href="/img/${kind}/${esc(doc.id)}/${n}" target="_blank"><img src="/img/${kind}/${esc(doc.id)}/${n}" alt="Screenshot" loading="lazy"></a>`).join("")}</div>` : "";
    const composer = (action, extra, placeholder, label) => `<form method="post" action="${action}" data-images>${extra}<div class="composer">
<textarea name="text" maxlength="2000" placeholder="${esc(placeholder)}"></textarea><div class="pending shots"></div>
<div class="tools"><label class="small"><input type="file" accept="image/*" multiple hidden><button type="button" class="ghost sm" onclick="this.previousElementSibling.click()">+ Screenshot</button></label><span class="small muted grow">or paste or drop one in</span><button class="primary">${label}</button></div></div></form>`;
    const fbAll = D.feedback.filter((x) => x.itemId === p.id).sort((a, b) => (a.status === "done") - (b.status === "done") || b.createdAt - a.createdAt);
    const fbRow = (x) => {
      const mine = x.author === me, a = [];
      if (manage && !x.archived) a.push(x.status === "done" ? button(`/feedback/${x.id}/reopen`, "Reopen") : button(`/feedback/${x.id}/done`, "Mark done"));
      if (manage || mine) a.push(button(`/feedback/${x.id}/${x.archived ? "unarchive" : "archive"}`, x.archived ? "Restore" : "Archive", { kind: "ghost" }));
      if (mine || ctx.admin) a.push(button(`/feedback/${x.id}/delete`, "Delete", { kind: "ghost", confirm: "Delete this feedback?" }));
      if (mine) a.push(`<details class="inline pop"><summary>Edit</summary><form method="post" action="/feedback/${x.id}/edit"><select name="kind">${Object.entries(R.KINDS).map(([kk, n]) => `<option value="${kk}"${kk === x.kind ? " selected" : ""}>${n}</option>`).join("")}</select>
<textarea name="text" maxlength="2000" style="margin:8px 0">${esc(x.text)}</textarea><button class="primary">Save</button></form></details>`);
      return `<div class="item${x.status === "done" ? " done" : ""}">${avatar(x.author, "lg")}<div class="body"><div class="head"><b>${esc(nameOf(x.author))}</b><span class="pill kind-${x.kind}">${R.KINDS[x.kind] || x.kind}</span>${fmt(x.createdAt)}${x.status === "done" ? ` · <span class="st-live">✓ done by ${esc(R.firstName(x.markedDoneBy))}</span>` : ""}</div>
<div class="text">${linkify(x.text)}</div>${shots("feedback", x)}${a.length ? `<div class="acts sm">${a.join("")}</div>` : ""}</div></div>`;
    };
    const fbLive = fbAll.filter((x) => !x.archived), fbArch = fbAll.filter((x) => x.archived);
    const openCount = fbLive.filter((x) => x.status !== "done").length;
    const kinds = `<div class="kinds">${Object.entries(R.KINDS).map(([kk, n], i) => `<label title="${esc(R.KIND_HINTS[kk])}"><input type="radio" name="kind" value="${kk}"${i === 0 ? " checked" : ""}>${n}</label>`).join("")}<span class="small muted" style="align-self:center">Improve, report an issue or suggest something</span></div>`;
    const feedback = `<div class="card"><div class="row"><span class="card-title grow" style="margin:0">Feedback</span><span class="small muted">${openCount} open · ${fbLive.length - openCount} done</span></div>
${p.status === "double" ? "" : `<div style="margin-top:10px">${composer(`/p/${id}/feedback`, kinds, "Tried it? Tell the team how it went.", "Send feedback")}</div>`}
<div style="margin-top:14px">${fbLive.map(fbRow).join("") || `<div class="muted small">No feedback yet. Be the first.</div>`}</div>
${fbArch.length ? `<details><summary>Archived (${fbArch.length})</summary>${fbArch.map(fbRow).join("")}</details>` : ""}</div>`;
    const notes = D.notes.filter((x) => x.itemId === p.id).sort((a, b) => b.createdAt - a.createdAt);
    const notesCard = `<div class="card"><span class="card-title">Notes</span>
${composer(`/p/${id}/notes`, "", "A question, a tip, a result.", "Add note")}
<div style="margin-top:14px">${notes.map((n) => `<div class="item">${avatar(n.author, "lg")}<div class="body"><div class="head"><b>${esc(nameOf(n.author))}</b>${fmt(n.createdAt)}</div><div class="text">${linkify(n.text)}</div>${shots("notes", n)}
${n.author === me || ctx.admin ? `<div class="acts sm">${button(`/notes/${n.id}/delete`, "Delete", { kind: "ghost", confirm: "Delete this note?" })}</div>` : ""}</div></div>`).join("") || `<div class="muted small">No notes yet.</div>`}</div></div>`;

    // team
    const personRow = (e, label, removable) => `<div class="person">${avatar(e, "lg")}<div class="grow"><div>${esc(nameOf(e))}</div><div class="role">${label}</div></div>${removable ? `<span class="sm">${button(`/p/${id}/remove`, "Remove", { hidden: { email: e }, kind: "ghost", confirm: `Remove ${nameOf(e)}?` })}</span>` : ""}</div>`;
    const invites = D.invitations.filter((i) => i.itemId === p.id && i.status === "pending");
    const requests = D.requests.filter((q) => q.itemId === p.id && q.status === "pending");
    const myRequest = requests.find((q) => q.person === me);
    const links = p.inviteLinks || {};
    const linkBtn = (rl) => links[rl]
      ? `<button type="button" class="sm" data-copy="${esc(`${req.protocol}://${req.get("host")}/p/${p.id}/join/${links[rl]}`)}">Copy ${rl} link</button>`
      : `<span class="sm">${button(`/p/${id}/invite-link`, `${rl[0].toUpperCase() + rl.slice(1)} link`, { hidden: { role: rl } })}</span>`;
    const team = `<div class="card"><span class="card-title">Team</span>
${p.owner ? personRow(p.owner, "Owner", false) : `<div class="person"><span class="av lg" style="background:var(--s-idea)">?</span><div class="grow"><div>Looking for a builder</div><div class="role">Added by ${esc(nameOf(p.createdBy))}</div></div></div>`}
${(p.builders || []).map((e) => personRow(e, "Builder", own)).join("")}${(p.testers || []).map((e) => personRow(e, "Tester", own)).join("")}
${invites.map((i) => `<div class="person">${avatar(i.person, "lg")}<div class="grow"><div class="muted">${esc(nameOf(i.person))}</div><div class="role">Invited as ${esc(i.role)}</div></div><span class="sm">${i.person === me ? `${button(`/invitations/${i.id}/accept`, "Join", { kind: "primary" })} ${button(`/invitations/${i.id}/decline`, "Decline")}` : manage ? button(`/invitations/${i.id}/cancel`, "Cancel", { kind: "ghost" }) : ""}</span></div>`).join("")}
${requests.map((q) => `<div class="person">${avatar(q.person, "lg")}<div class="grow"><div class="muted">${esc(nameOf(q.person))}</div><div class="role">Asks to become a builder</div></div><span class="sm">${own ? `${button(`/requests/${q.id}/accept`, "Accept", { kind: "primary" })} ${button(`/requests/${q.id}/decline`, "Decline")}` : q.person === me ? button(`/requests/${q.id}/cancel`, "Cancel", { kind: "ghost" }) : ""}</span></div>`).join("")}
${manage ? `<form method="post" action="/p/${id}/invite" class="row" style="margin-top:12px;gap:6px"><input type="email" name="email" placeholder="name@travelbase.eu" required style="min-width:0;flex:1"><select name="role"><option value="tester">Tester</option><option value="builder">Builder</option></select><button>Invite</button></form>
<div class="row" style="margin-top:8px;gap:6px"><span class="small muted">Share a link:</span>${linkBtn("tester")}${own ? linkBtn("builder") : ""}${links.tester || links.builder ? `<span class="sm">${button(`/p/${id}/invite-link`, "Reset", { hidden: { reset: "1", role: "tester" }, kind: "ghost", confirm: "Old links stop working." })}</span>` : ""}</div>` : ""}
${p.owner && !["owner", "builder"].includes(role) && !myRequest && !["aborted", "double"].includes(p.status) ? `<div style="margin-top:12px">${button(`/p/${id}/ask`, "Ask to become a builder")}</div>` : ""}
${role && role !== "owner" ? `<div style="margin-top:8px" class="sm">${button(`/p/${id}/leave`, "Leave the team", { kind: "ghost", confirm: "Leave the team?" })}</div>` : ""}</div>`;

    const tools = (p.tools || []).map((t) => listName(D, t)).filter(Boolean);
    const details = `<div class="card"><span class="card-title">About</span><dl class="facts">
<dt>Division</dt><dd>${esc(listName(D, p.division) || "–")}${p.area ? ` · ${esc(listName(D, p.area))}` : ""}</dd>
<dt>AI tools</dt><dd>${tools.length ? `<span class="chips">${tools.map((t) => `<span class="chip">${esc(t)}</span>`).join("")}</span>` : "–"}</dd>
${(p.units || []).length ? `<dt>Business units</dt><dd>${esc(p.units.map((u) => listName(D, u)).join(", "))}</dd>` : ""}
${p.labApp ? `<dt>In the lab</dt><dd><a href="/a/${esc(p.labApp)}/">lab.travelbase.eu/a/${esc(p.labApp)}</a></dd>` : ""}
${p.mainLink ? `<dt>Link</dt><dd><a href="${esc(p.mainLink)}" target="_blank" rel="noopener">${esc(p.mainLink.replace(/^https?:\/\//, ""))}</a></dd>` : ""}
${(p.otherLinks || []).map((u) => `<dt></dt><dd><a href="${esc(u)}" target="_blank" rel="noopener">${esc(u.replace(/^https?:\/\//, ""))}</a></dd>`).join("")}
<dt>Added</dt><dd>${fmt(p.createdAt)} by ${esc(nameOf(p.createdBy))}</dd></dl>
${manage && p.status !== "idea" ? `<details style="margin-top:10px"><summary>Update sessions</summary><form method="post" action="/p/${id}/usage" class="row" style="margin-top:8px;gap:6px"><input type="number" name="sessions" min="0" required placeholder="Sessions" style="width:110px"><input type="text" name="period" maxlength="60" placeholder="last 30 days" style="min-width:0;flex:1"><button>Save</button></form></details>` : ""}</div>`;
    const rel = R.related(D.items, D.lists, p);
    const relCard = rel.length ? `<div class="card"><span class="card-title">Related</span>${rel.map((x) => `<a class="tile" style="--c:var(--s-${x.status});margin-bottom:8px" href="/p/${esc(x.id)}"><div class="t">${esc(x.title)}</div><div class="meta">${esc(x.why)}</div></a>`).join("")}</div>` : "";
    const evs = events.filter((e) => e.itemId === p.id).sort((a, b) => b.at - a.at).slice(0, 30);
    const logCard = `<div class="card"><span class="card-title">Activity</span><div class="log">${evs.map((e) => `<div><span>${fmt(e.at).replace(/ \d{4}$/, "")}</span>${esc(R.describe(e, nameOf))}</div>`).join("") || `<div class="muted">Nothing yet.</div>`}</div></div>`;

    show(req, res, { title: p.title, wide: true, script: BOARD_JS, body: `<div class="crumbs"><a href="/">← Board</a></div>
<div class="hero" style="--c:var(--s-${p.status})"><div class="icon">${esc(initials(p.title))}</div><div class="grow"><h1>${esc(p.title)} ${statusPill(p.status)}</h1><p class="lead">${esc(p.oneLiner)}</p></div></div>
${banner}<div class="actions">${acts.join("")}</div>
<div class="split"><div>${numbers}${p.explanation ? `<div class="card"><span class="card-title">How it works</span><div class="text">${linkify(p.explanation)}</div></div>` : ""}${checklist}${feedback}${notesCard}</div>
<div>${team}${details}${relCard}${logCard}</div></div>` });
  }));

  // ── Status, checklist, usage, open ─────────────────────────────────────────
  const loadFor = async (req, ctx) => {
    const D = await db.loadAll();
    const p = findItem(D, req.params.id);
    ctx.to = `/p/${p.id}`;
    return { D, p };
  };

  r.post("/p/:id/build", act(async (req, ctx) => {
    const { p } = await loadFor(req, ctx);
    if (p.status !== "idea") throw bad("Someone is already building it.");
    if (p.owner && p.owner !== ctx.me && !R.canManage(p, ctx.me, ctx.admin)) throw bad("It already has an owner.");
    const ev = rule(() => R.changeStatus(p, "experiment", { by: ctx.me, now: ctx.now }));
    await log(p, ev.type, ctx, ev.details);
    await save(p);
    return { to: `/p/${p.id}/edit`, msg: "You own it now. Fill in the division, area and AI tool." };
  }));

  r.post("/p/:id/status", act(async (req, ctx) => {
    const { D, p } = await loadFor(req, ctx);
    if (!R.canManage(p, ctx.me, ctx.admin)) throw bad("Only the owner, builders and admins can change the status.");
    const to = String(req.body.to || "");
    if (p.status === "idea" && ["experiment", "beta", "live"].includes(to)) throw bad("Use \"I'll build this\".");
    if (["experiment", "beta", "live"].includes(to) && (!p.division || !p.area || !(p.tools || []).length)) throw bad("Fill in the division, area and AI tool first.");
    const ev = rule(() => R.changeStatus(p, to, { reason: req.body.reason, doubleOf: req.body.doubleOf, items: D.items, by: ctx.me, now: ctx.now }));
    await log(p, ev.type, ctx, ev.details);
    await save(p);
    return { msg: `Now ${R.STATUS_NAMES[p.status]}.` };
  }));

  r.post("/p/:id/checklist", act(async (req, ctx) => {
    const { p } = await loadFor(req, ctx);
    if (!R.canManage(p, ctx.me, ctx.admin)) throw bad("Only the owner, builders and admins can tick the checklist.");
    const i = Number(req.body.index);
    if (!R.CHECKLISTS[p.status]?.[i]) throw bad("Unknown line.");
    const set = new Set((p.checklist ||= {})[p.status] || []);
    req.body.checked ? set.add(i) : set.delete(i);
    p.checklist[p.status] = [...set].sort();
    await save(p);
  }));

  r.post("/p/:id/usage", act(async (req, ctx) => {
    const { p } = await loadFor(req, ctx);
    if (!R.canManage(p, ctx.me, ctx.admin)) throw bad("Only the owner, builders and admins can update this.");
    const n = Number(req.body.sessions);
    if (!Number.isFinite(n) || n < 0) throw bad("Enter the number of sessions.");
    const period = String(req.body.period || "").trim().slice(0, 60) || "last 30 days";
    p.usage = { sessions: Math.floor(n), period, asOf: ctx.now, updatedBy: ctx.me };
    await log(p, "usage", ctx, { sessions: p.usage.sessions, period });
    await save(p);
    return { msg: "Sessions saved." };
  }));

  r.post("/p/:id/open", act(async (req, ctx) => {
    const { p } = await loadFor(req, ctx);
    const target = p.mainLink || (p.labApp ? `/a/${p.labApp}/` : "");
    if (!target) throw bad("There's no link to open yet.");
    const day = new Date(ctx.now).toISOString().slice(0, 10);
    await db.set("opens", `${p.id}_${ctx.me}_${day}`, { itemId: p.id, person: ctx.me, at: ctx.now });
    // Trying a tool in Beta or Live makes you a tester, no questions asked.
    if (["beta", "live"].includes(p.status) && !R.roleOf(p, ctx.me) && R.isEmail(ctx.me)) {
      p.testers = [...(p.testers || []), ctx.me];
      await log(p, "joined", ctx, { role: "tester", via: "trying it" });
      await save(p);
    }
    return { redirect: target };
  }));

  // ── Team ───────────────────────────────────────────────────────────────────
  const memberAdd = (p, who, role) => {
    p.builders = (p.builders || []).filter((x) => x !== who);
    p.testers = (p.testers || []).filter((x) => x !== who);
    (role === "builder" ? p.builders : p.testers).push(who);
  };

  r.post("/p/:id/invite", act(async (req, ctx) => {
    const { D, p } = await loadFor(req, ctx);
    if (!R.canManage(p, ctx.me, ctx.admin)) throw bad("Only the owner, builders and admins can invite people.");
    const who = R.norm(req.body.email), role = req.body.role === "builder" ? "builder" : "tester";
    if (!R.isEmail(who)) throw bad("Use a colleague's address that ends in @travelbase.eu.");
    const has = R.roleOf(p, who);
    if (has) throw bad(`${R.firstName(who)} is already ${has === "owner" ? "the owner" : `a ${has}`}.`);
    for (const i of D.invitations.filter((i) => i.itemId === p.id && i.person === who && i.status === "pending")) await db.del("invitations", i.id);
    await db.add("invitations", { itemId: p.id, person: who, role, invitedBy: ctx.me, createdAt: ctx.now, status: "pending" });
    await log(p, "invited", ctx, { person: who, role });
    await save(p);
    return { msg: `${R.firstName(who)} is invited. They see it on the board.` };
  }));

  r.post("/p/:id/invite-link", act(async (req, ctx) => {
    const { p } = await loadFor(req, ctx);
    if (!R.canManage(p, ctx.me, ctx.admin)) throw bad("Only the owner, builders and admins can share links.");
    const role = req.body.role === "builder" ? "builder" : "tester";
    if (role === "builder" && !R.canOwn(p, ctx.me, ctx.admin)) throw bad("Only the owner can share a builder link.");
    p.inviteLinks ||= {};
    if (req.body.reset) { p.inviteLinks = {}; await log(p, "link_reset", ctx, {}); await save(p); return { msg: "Old links stopped working." }; }
    p.inviteLinks[role] ||= R.newId() + R.newId();
    await save(p);
    return { msg: `The ${role} link is ready. Copy it in Team.` };
  }));

  r.get("/p/:id/join/:token", wrap(async (req, res) => {
    const p = await db.get("items", req.params.id);
    const role = p && ["builder", "tester"].find((rl) => p.inviteLinks?.[rl] === req.params.token);
    if (!role) return back(res, p ? `/p/${p.id}` : "/", { err: "This invite link isn't valid any more. Ask the owner for a new one." });
    show(req, res, { title: `Join ${p.title}`, body: `<h1>Join ${esc(p.title)}</h1><div class="card"><p>${esc(p.oneLiner)}</p>
<form method="post" action="/p/${esc(p.id)}/join-link"><input type="hidden" name="token" value="${esc(req.params.token)}"><button class="primary">Join as ${role}</button> <a href="/p/${esc(p.id)}">Just look</a></form></div>` });
  }));

  r.post("/p/:id/join-link", act(async (req, ctx) => {
    const { D, p } = await loadFor(req, ctx);
    const tok = String(req.body.token || "");
    const role = tok && ["builder", "tester"].find((rl) => p.inviteLinks?.[rl] === tok);
    if (!role) throw bad("This invite link isn't valid any more. Ask the owner for a new one.");
    if (R.roleOf(p, ctx.me)) return { msg: "You're already on the team." };
    memberAdd(p, ctx.me, role);
    for (const i of D.invitations.filter((i) => i.itemId === p.id && i.person === ctx.me && i.status === "pending")) await db.set("invitations", i.id, { ...i, status: "accepted", answeredAt: ctx.now });
    await log(p, "joined", ctx, { role, via: "link" });
    await save(p);
    return { msg: `You joined as ${role}.` };
  }));

  r.post("/invitations/:iid/:action(accept|decline|cancel)", act(async (req, ctx) => {
    const inv = await db.get("invitations", req.params.iid);
    if (!inv || inv.status !== "pending") throw bad("That invitation isn't open any more.");
    const D = await db.loadAll();
    const p = findItem(D, inv.itemId);
    ctx.to = `/p/${p.id}`;
    if (req.params.action === "cancel") {
      if (!(inv.invitedBy === ctx.me || R.canManage(p, ctx.me, ctx.admin))) throw bad("Only the team can cancel an invitation.");
      await db.set("invitations", inv.id, { ...inv, status: "cancelled", answeredAt: ctx.now });
      await log(p, "invite_cancelled", ctx, { person: inv.person });
      await save(p);
      return { msg: "Invitation cancelled." };
    }
    if (inv.person !== ctx.me) throw bad("This invitation is for someone else.");
    if (req.params.action === "accept") { memberAdd(p, ctx.me, inv.role); await log(p, "joined", ctx, { role: inv.role }); }
    else await log(p, "declined", ctx, {});
    await db.set("invitations", inv.id, { ...inv, status: req.params.action === "accept" ? "accepted" : "declined", answeredAt: ctx.now });
    await save(p);
    return { msg: req.params.action === "accept" ? `You joined as ${inv.role}.` : "Invitation declined." };
  }));

  r.post("/p/:id/ask", act(async (req, ctx) => {
    const { D, p } = await loadFor(req, ctx);
    if (["owner", "builder"].includes(R.roleOf(p, ctx.me))) throw bad("You're already a builder.");
    if (!p.owner) throw bad("Nobody builds it yet. Click \"I'll build this\" instead.");
    if (D.requests.some((q) => q.itemId === p.id && q.person === ctx.me && q.status === "pending")) throw bad("Your request is already sent.");
    await db.add("requests", { itemId: p.id, person: ctx.me, role: "builder", createdAt: ctx.now, status: "pending" });
    await log(p, "join_requested", ctx, { role: "builder" });
    await save(p);
    return { msg: "Asked. The owner sees it on the board." };
  }));

  r.post("/requests/:rid/:action(accept|decline|cancel)", act(async (req, ctx) => {
    const q = await db.get("requests", req.params.rid);
    if (!q || q.status !== "pending") throw bad("That request isn't open any more.");
    const D = await db.loadAll();
    const p = findItem(D, q.itemId);
    ctx.to = `/p/${p.id}`;
    if (req.params.action === "cancel") {
      if (q.person !== ctx.me) throw bad("Only the person who asked can cancel.");
      await db.set("requests", q.id, { ...q, status: "cancelled", answeredAt: ctx.now });
      return { msg: "Request cancelled." };
    }
    if (!R.canOwn(p, ctx.me, ctx.admin)) throw bad("Only the owner can answer join requests.");
    if (req.params.action === "accept") { memberAdd(p, q.person, q.role); await log(p, "join_accepted", ctx, { person: q.person, role: q.role }); }
    else await log(p, "join_declined", ctx, { person: q.person });
    await db.set("requests", q.id, { ...q, status: req.params.action === "accept" ? "accepted" : "declined", answeredBy: ctx.me, answeredAt: ctx.now });
    await save(p);
    return { msg: req.params.action === "accept" ? `${R.firstName(q.person)} is a builder now.` : "Request declined." };
  }));

  r.post("/p/:id/remove", act(async (req, ctx) => {
    const { p } = await loadFor(req, ctx);
    const who = R.norm(req.body.email);
    if (!R.canOwn(p, ctx.me, ctx.admin)) throw bad("Only the owner can remove people.");
    if (who === p.owner) throw bad("The owner can't be removed. Change the owner first.");
    p.builders = (p.builders || []).filter((x) => x !== who);
    p.testers = (p.testers || []).filter((x) => x !== who);
    await log(p, "removed", ctx, { person: who });
    await save(p);
    return { msg: `${R.firstName(who)} is removed.` };
  }));

  r.post("/p/:id/leave", act(async (req, ctx) => {
    const { p } = await loadFor(req, ctx);
    if (R.roleOf(p, ctx.me) === "owner") throw bad("Hand the project to someone else first.");
    p.builders = (p.builders || []).filter((x) => x !== ctx.me);
    p.testers = (p.testers || []).filter((x) => x !== ctx.me);
    await log(p, "left", ctx, {});
    await save(p);
    return { msg: "You left the team." };
  }));

  // ── Feedback and notes ─────────────────────────────────────────────────────
  const textAndImages = (body) => {
    const text = String(body.text || "").trim();
    const images = rule(() => R.cleanImages(body.images));
    if (!text && !images.length) throw bad("Write a few words or add a screenshot first.");
    if (text.length > 2000) throw bad("That's a bit long. Keep it under 2000 characters.");
    return { text, images };
  };

  r.post("/p/:id/feedback", act(async (req, ctx) => {
    const { p } = await loadFor(req, ctx);
    if (p.status === "double") throw bad("Give feedback on the original.");
    const { text, images } = textAndImages(req.body);
    const kind = R.KINDS[req.body.kind] ? req.body.kind : "idea";
    await db.add("feedback", { itemId: p.id, author: ctx.me, kind, text, images, createdAt: ctx.now, editedAt: null, status: "open", archived: false });
    await log(p, "feedback_added", ctx, { kind });
    await save(p);
    return { msg: "Thanks, the owner sees it." };
  }));

  r.post("/feedback/:fid/:action(done|reopen|archive|unarchive|delete|edit)", act(async (req, ctx) => {
    const f = await db.get("feedback", req.params.fid);
    if (!f) throw bad("That feedback is gone.");
    const D = await db.loadAll();
    const p = findItem(D, f.itemId);
    ctx.to = `/p/${p.id}`;
    const a = req.params.action, manage = R.canManage(p, ctx.me, ctx.admin), mine = f.author === ctx.me;
    if (a === "done" || a === "reopen") {
      if (!manage) throw bad("Only the owner, builders and admins can do that.");
      Object.assign(f, a === "done" ? { status: "done", markedDoneBy: ctx.me, markedDoneAt: ctx.now } : { status: "open", markedDoneBy: null, markedDoneAt: null });
      await db.set("feedback", f.id, f);
      await log(p, a === "done" ? "feedback_done" : "feedback_reopened", ctx, { author: f.author });
      await save(p);
      return { msg: a === "done" ? "Marked as done." : "Reopened." };
    }
    if (a === "archive" || a === "unarchive") {
      if (!manage && !mine) throw bad("Only the team or the author can do that.");
      await db.set("feedback", f.id, { ...f, archived: a === "archive" });
      return { msg: a === "archive" ? "Archived." : "Restored." };
    }
    if (a === "delete") {
      if (!mine && !ctx.admin) throw bad("Only the author can delete their feedback.");
      await db.del("feedback", f.id);
      return { msg: "Deleted." };
    }
    if (!mine) throw bad("Only the author can change their feedback.");
    const text = String(req.body.text || "").trim();
    if (!text && !(f.images || []).length) throw bad("Write a few words first.");
    if (text.length > 2000) throw bad("That's a bit long. Keep it under 2000 characters.");
    await db.set("feedback", f.id, { ...f, text, kind: R.KINDS[req.body.kind] ? req.body.kind : f.kind, editedAt: ctx.now });
    return { msg: "Feedback updated." };
  }));

  r.post("/p/:id/notes", act(async (req, ctx) => {
    const { p } = await loadFor(req, ctx);
    const { text, images } = textAndImages(req.body);
    await db.add("notes", { itemId: p.id, author: ctx.me, text, images, createdAt: ctx.now });
    p.lastActivityAt = ctx.now;
    await save(p);
    return { msg: "Note added." };
  }));

  r.post("/notes/:nid/delete", act(async (req, ctx) => {
    const n = await db.get("notes", req.params.nid);
    if (!n) throw bad("That note is gone.");
    ctx.to = `/p/${n.itemId}`;
    if (n.author !== ctx.me && !ctx.admin) throw bad("Only the author can delete a note.");
    await db.del("notes", n.id);
    return { msg: "Note deleted." };
  }));

  r.get("/img/:kind(feedback|notes)/:docId/:n(\\d)", wrap(async (req, res) => {
    const doc = await db.get(req.params.kind, req.params.docId);
    const img = R.imageBytes(doc?.images?.[Number(req.params.n)]);
    if (!img) return res.status(404).send("Not found");
    res.set({ "content-type": img.type, "x-content-type-options": "nosniff", "content-security-policy": "default-src 'none'", "cache-control": "private, max-age=86400" }).send(img.buf);
  }));

  // ── Lists (lab admins) ─────────────────────────────────────────────────────
  const KINDS = [["division", "Divisions"], ["area", "Areas"], ["unit", "Business units"], ["tool", "AI tools"]];
  const usedBy = (D, l) => D.items.filter((p) => (l.kind === "division" ? p.division === l.id : l.kind === "area" ? p.area === l.id : l.kind === "unit" ? (p.units || []).includes(l.id) : (p.tools || []).includes(l.id))).length;

  r.get("/settings/board", wrap(async (req, res) => {
    if (!isAdmin(req.person)) return show(req, res, { title: "Board lists", active: "/settings", body: `<h1>Board lists</h1><div class="card muted">Only admins can change these.</div>` });
    await ready();
    const D = await db.loadAll();
    const divs = listOf(D, "division");
    const row = (l) => {
      const used = usedBy(D, l), parent = l.kind === "area" ? `${esc(listName(D, l.divisionId))} › ` : "";
      const blocked = used || (l.kind === "division" && D.lists.some((a) => a.divisionId === l.id));
      return `<tr><td><form class="row" method="post" action="/settings/board/lists/${esc(l.id)}"><span class="small muted">${parent}</span><input type="text" name="name" value="${esc(l.name)}" required style="min-width:160px">
<input type="number" name="order" value="${esc(l.order)}" style="width:70px"><label class="small"><input type="checkbox" name="active" value="1"${l.active ? " checked" : ""}> on</label><button>Save</button></form></td>
<td class="small muted">${used ? `${used} in use` : ""}</td><td style="text-align:right">${blocked ? "" : button(`/settings/board/lists/${l.id}/delete`, "Delete", { kind: "danger", confirm: `Delete ${l.name}?` })}</td></tr>`;
    };
    const sections = KINDS.map(([kind, title]) => {
      const rows = kind === "area" ? divs.flatMap((d) => listOf(D, "area").filter((a) => a.divisionId === d.id)) : listOf(D, kind);
      return `<h2>${title}</h2><table>${rows.map(row).join("")}</table>
<form method="post" action="/settings/board/lists" class="row" style="margin-top:8px"><input type="hidden" name="kind" value="${kind}">
${kind === "area" ? `<select name="divisionId" required><option value="">Division…</option>${divs.map((d) => `<option value="${esc(d.id)}">${esc(d.name)}</option>`).join("")}</select>` : ""}
<input type="text" name="name" placeholder="New name" required><button class="primary">Add</button></form>`;
    }).join("");
    show(req, res, { title: "Board lists", active: "/settings", body: `<div class="small"><a href="/settings">Settings</a></div><h1>Board lists</h1>
<p class="lead">The choices on the board's forms. Rename, reorder or switch off. Something in use can't be deleted: switch it off instead.</p>${sections}` });
  }));

  const adminAct = (fn) => act(async (req, ctx) => {
    ctx.to = "/settings/board";
    if (!ctx.admin) throw bad("Only admins can change the lists.");
    return fn(req, ctx);
  });

  r.post("/settings/board/lists", adminAct(async (req) => {
    const D = await db.loadAll();
    const kind = String(req.body.kind || ""), name = String(req.body.name || "").trim().slice(0, 60);
    if (!KINDS.some(([k]) => k === kind) || !name) throw bad("Give it a name.");
    if (kind === "area" && !D.lists.some((l) => l.id === req.body.divisionId && l.kind === "division")) throw bad("Choose a division.");
    await db.set("lists", `${kind}-${R.newId().slice(0, 6)}`, { kind, name, divisionId: kind === "area" ? req.body.divisionId : null, order: 99, active: true });
    return { msg: `${name} added.` };
  }));

  r.post("/settings/board/lists/:lid", adminAct(async (req) => {
    const l = await db.get("lists", req.params.lid);
    if (!l) throw bad("That's gone.");
    const name = String(req.body.name || "").trim().slice(0, 60);
    if (!name) throw bad("Give it a name.");
    await db.set("lists", l.id, { ...l, name, order: Number(req.body.order) || 0, active: req.body.active === "1" });
    return { msg: `${name} saved.` };
  }));

  r.post("/settings/board/lists/:lid/delete", adminAct(async (req) => {
    const D = await db.loadAll();
    const l = D.lists.find((x) => x.id === req.params.lid);
    if (!l) throw bad("That's gone.");
    if (usedBy(D, l) || (l.kind === "division" && D.lists.some((a) => a.divisionId === l.id))) throw bad("It's in use, so it can't be deleted. Switch it off instead.");
    await db.del("lists", l.id);
    return { msg: `${l.name} deleted.` };
  }));

  return r;
}
