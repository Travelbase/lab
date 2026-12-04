// AI Lab 2.0: one small server. Pages and API both live under $BASE_PATH.
// Who is using it: only the X-Forwarded-Email header the lab's sign-in adds. No login here.
import * as N from "./notify.mjs";
import { handleMcp } from "./mcp.mjs";
import { createServer } from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { openStore, newId } from "./store.mjs";
import * as X from "./domain.mjs";

const PORT = process.env.PORT || 8080;
const BASE = (process.env.BASE_PATH || "/a/ai-lab").replace(/\/$/, "");
const PUB = path.join(path.dirname(fileURLToPath(import.meta.url)), "public");
const IN_LAB = Boolean(process.env.FIRESTORE_DATABASE || process.env.K_SERVICE || process.env.K_REVISION);
// The server starts listening first; the database is opened (and first lists filled) on the first request.
// If that fails, the error goes to the log and the next request tries again, so a slow or refused database
// can never stop the container from starting.
let realStore = null, opening = null;
function ready() {
  if (realStore) return Promise.resolve(realStore);
  if (!opening) opening = (async () => { const s = await openStore(); await X.ensureStarted(s); realStore = s; return s; })()
    .catch((e) => { console.error("Database not ready:", e); opening = null; throw e; });
  return opening;
}
const store = {
  get kind() { return realStore ? realStore.kind : "starting"; },
  list: async (...a) => (await ready()).list(...a),
  get: async (...a) => (await ready()).get(...a),
  set: async (...a) => (await ready()).set(...a),
  del: async (...a) => (await ready()).del(...a),
};
ready().catch(() => {});

class Fail extends Error { constructor(code, msg) { super(msg); this.code = code; } }
const bad = (m) => new Fail(400, m), nope = (m = "You can't do that here.") => new Fail(403, m), nf = (m = "Not found") => new Fail(404, m);

// ---------- helpers ----------
const cleanLink = (u) => { u = String(u || "").trim(); if (!u) return ""; if (!/^https?:\/\/\S+$/i.test(u)) throw bad("That link doesn't look right. It should start with https://"); return u; };
const listName = (D, id) => D.lists.find((l) => l.id === id)?.name || id;
const nameOf = (e) => (e && e.includes("@") ? X.firstName(e) : e || "Someone");
const people = (arr, D) => (arr || []).map((e) => X.person(e));

function summary(D, p, ctx, clicks) {
  const fbs = D.feedback.filter((f) => f.projectId === p.id && !f.archived);
  const me = ctx.email, role = X.roleOf(p, me), manage = X.canManage(D, p, me);
  const team = [X.person(p.owner, p.ownerName), ...people(p.builders), ...people(p.testers)];
  return {
    id: p.id, title: p.title, oneLiner: p.oneLiner, phase: p.phase, stopReason: p.stopReason || "",
    division: p.division, area: p.area, businessUnits: p.businessUnits || [], aiTools: p.aiTools || [],
    mainLink: p.mainLink || "", hasLogo: Boolean(p.logo), logoV: p.logoV || 0,
    owner: X.person(p.owner, p.ownerName), team, feedback: { total: fbs.length, open: fbs.filter((f) => f.status !== "done").length },
    lastActivityAt: p.lastActivityAt || p.createdAt, createdAt: p.createdAt, phaseSince: p.phaseSince || p.createdAt,
    myRole: role, canManage: manage,
    joinRequestCount: X.canOwn(D, p, me) ? D.requests.filter((r) => r.projectId === p.id && r.status === "pending").length : 0,
    myRequestPending: D.requests.some((r) => r.projectId === p.id && r.person === me && r.status === "pending"),
    kpis: X.kpis(p, fbs, clicks, ctx.now),
  };
}

async function validateProject(D, body, existing) {
  const t = String(body.title || "").trim(), o = String(body.oneLiner || "").trim();
  if (!t) throw bad("Give it a title."); if (t.length > 120) throw bad("The title is too long (120 characters at most).");
  if (!o) throw bad("Add a one-liner."); if (o.length > 200) throw bad("The one-liner is too long (200 characters at most).");
  const item = (id, kind) => D.lists.find((l) => l.id === id && l.kind === kind);
  const div = item(body.division, "division"); if (!div) throw bad("Choose a division.");
  const area = item(body.area, "area"); if (!area || area.divisionId !== div.id) throw bad("Choose an area.");
  const keepActive = (id, kind, was) => { const it = item(id, kind); return it && (it.active || (was || []).includes(id)); };
  if (!existing || existing.division !== div.id) if (!div.active) throw bad("That division is switched off.");
  if ((!existing || existing.area !== area.id) && !area.active) throw bad("That area is switched off.");
  const units = [...new Set(body.businessUnits || [])]; for (const u of units) if (!keepActive(u, "unit", existing?.businessUnits)) throw bad("Unknown business unit.");
  const tools = [...new Set(body.aiTools || [])]; if (!tools.length) throw bad("Choose at least one AI tool.");
  for (const u of tools) if (!keepActive(u, "tool", existing?.aiTools)) throw bad("Unknown AI tool.");
  let logo = existing?.logo || null;
  if (body.logo === null || body.logo === "") logo = null;
  else if (typeof body.logo === "string" && body.logo !== "keep") {
    if (!/^data:image\/(png|jpeg);base64,[A-Za-z0-9+/=]+$/.test(body.logo) || !realImage(body.logo, ["png", "jpeg"])) throw bad("The logo must be a PNG or JPG image.");
    if (body.logo.length > 200 * 1024 * 1.4) throw bad("The logo is over 200 KB.");
    logo = body.logo;
  }
  const others = String(body.otherLinks || "").split(/\r?\n/).map((s) => s.trim()).filter(Boolean).map(cleanLink);
  return { title: t, oneLiner: o, explanation: String(body.explanation || "").trim(), division: div.id, area: area.id, businessUnits: units, aiTools: tools, logo, mainLink: cleanLink(body.mainLink), otherLinks: others };
}

// ---------- API ----------
async function api(req, ctx, route, body) {
  const { method } = req;
  const D = await X.loadAll(store);
  const me = ctx.email;
  if (!me) throw new Fail(401, "Not signed in.");
  const admin = X.isAdmin(D, me);
  const getProject = (id) => { const p = D.projects.find((x) => x.id === id); if (!p) throw nf("This project doesn't exist any more."); return p; };
  const save = (p) => store.set("projects", p.id, p);
  const log = (p, type, details, by = me) => X.logEvent(store, p, type, by, ctx.via ? { ...details, via: ctx.via } : details, ctx.now);
  const clicksAll = () => store.list("clicks");
  const link = (p) => `https://lab.travelbase.eu${BASE}/p/${p.id}`;
  const tell = (event, p, to, subject, extra = "") => N.notify(store, { event, to, by: me, subject, text: `${subject}${extra}\n${link(p)}`, projectId: p.id, now: ctx.now });
  const team = (p) => [p.owner, ...(p.builders || [])];
  let m;

  // my own choices (notifications). Sending itself is switched off for now.
  if (route === "/me/prefs") {
    if (!me) throw nope();
    if (method === "GET") { const p = await store.get("prefs", me); return { ...X.cleanPrefs(p), events_list: X.NOTIFY_EVENTS }; }
    if (method === "PUT") { const clean = X.cleanPrefs(body); await store.set("prefs", me, clean); return { ...clean, events_list: X.NOTIFY_EVENTS }; }
  }
  // who am I + everything the board needs
  if (method === "GET" && route === "/bootstrap") {
    const clicks = await clicksAll();
    const invites = D.invitations.filter((i) => i.person === me && i.status === "pending").map((i) => ({ id: i.id, projectId: i.projectId, projectTitle: D.projects.find((p) => p.id === i.projectId)?.title || "?", role: i.role, by: X.person(i.invitedBy), note: i.note || "" }));
    return {
      me: { email: me, name: X.nameFromEmail(me), isAdmin: admin }, now: ctx.now, devMode: !IN_LAB,
      lists: D.lists.map(({ id, kind, name, divisionId, order, active }) => ({ id, kind, name, divisionId, order, active })),
      projects: D.projects.map((p) => summary(D, p, ctx, clicks)), invitations: invites,
      // colleagues the AI Lab already knows, for the "type a name" suggestions
      people: [...new Set([...D.projects.flatMap((p) => [p.owner, p.createdBy, ...(p.builders || []), ...(p.testers || [])]), ...D.feedback.map((f) => f.author), ...D.invitations.map((i) => i.person), ...D.requests.map((r) => r.person), ...D.admins.map((a) => a.id || a.email)])]
        .filter((e) => typeof e === "string" && X.isEmail(e) && e !== me).map((e) => ({ email: e, name: X.nameFromEmail(e) })).sort((a, b) => a.name.localeCompare(b.name)),
    };
  }
  // activity feed: the automatic log across all projects
  if (method === "GET" && route === "/activity") {
    const evs = (await store.list("events")).sort((a, b) => b.at - a.at).slice(0, 80);
    return evs.map((e) => { const p = D.projects.find((x) => x.id === e.projectId); return p ? { id: e.id, at: e.at, projectId: p.id, projectTitle: p.title, by: nameOf(e.by), line: X.describe(e, nameOf) } : null; }).filter(Boolean);
  }
  // things for me: invites, requests, feedback and notes on my projects
  if (method === "GET" && route === "/bell") {
    const mine = D.projects.filter((p) => p.owner === me || (p.builders || []).includes(me));
    const title = (id) => D.projects.find((x) => x.id === id)?.title || "?";
    const items = [];
    for (const i of D.invitations) if (i.person === me && i.status === "pending") items.push({ kind: "invite", at: i.createdAt || 0, projectId: i.projectId, text: `${nameOf(i.invitedBy)} invited you to ${title(i.projectId)} as ${i.role}` });
    for (const r of D.requests) if (r.status === "pending" && D.projects.find((p) => p.id === r.projectId && X.canOwn(D, p, me))) items.push({ kind: "request", at: r.createdAt, projectId: r.projectId, text: `${nameOf(r.person)} asks to become a builder of ${title(r.projectId)}` });
    const since = ctx.now - 14 * 86400000;
    for (const f of D.feedback) if (f.author !== me && !f.archived && f.createdAt > since && mine.some((p) => p.id === f.projectId)) items.push({ kind: "feedback", at: f.createdAt, projectId: f.projectId, text: `${nameOf(f.author)} gave feedback on ${title(f.projectId)}` });
    for (const n of await store.list("notes")) if (n.author !== me && n.createdAt > since && mine.some((p) => p.id === n.projectId)) items.push({ kind: "note", at: n.createdAt, projectId: n.projectId, text: `${nameOf(n.author)} added a note to ${title(n.projectId)}` });
    return items.sort((a, b) => b.at - a.at).slice(0, 30);
  }
  // milestones: projects reaching Beta or Live, new projects (last 30 days)
  if (method === "GET" && route === "/milestones") {
    const since = ctx.now - 30 * 86400000, out = [];
    for (const e of await store.list("events")) {
      const p = D.projects.find((x) => x.id === e.projectId); if (!p || e.at < since) continue;
      const d = e.details || {}; let text = null;
      if (e.type === "phase" && d.to === "live") text = `${p.title} went Live`;
      else if (e.type === "phase" && d.to === "beta") text = `${p.title} reached Beta`;
      else if (e.type === "restarted" && d.to === "beta") text = `${p.title} is back in Beta`;
      else if (e.type === "created") text = `New project: ${p.title}`;
      if (text) out.push({ kind: e.type === "created" ? "new" : d.to, at: e.at, projectId: p.id, text });
    }
    return out.sort((a, b) => b.at - a.at).slice(0, 30);
  }
  // search: projects, notes and feedback, people
  if (method === "GET" && route === "/search") {
    const q = (new URL(req.url, "http://x").searchParams.get("q") || "").trim().toLowerCase(); if (q.length < 2) return { projects: [], texts: [], people: [] };
    const has = (...v) => v.some((x) => String(x || "").toLowerCase().includes(q));
    const title = (id) => D.projects.find((x) => x.id === id)?.title || "?";
    const projects = D.projects.filter((p) => has(p.title, p.oneLiner, p.explanation)).slice(0, 8).map((p) => ({ id: p.id, title: p.title, oneLiner: p.oneLiner, phase: p.phase }));
    const snip = (t) => { const i = String(t).toLowerCase().indexOf(q); return String(t).slice(Math.max(0, i - 30), i + 70).replace(/\s+/g, " "); };
    const texts = [...D.feedback.filter((f) => !f.archived && has(f.text)).map((f) => ({ kind: "Feedback", projectId: f.projectId, projectTitle: title(f.projectId), snippet: snip(f.text), at: f.createdAt })),
      ...(await store.list("notes")).filter((n) => has(n.text)).map((n) => ({ kind: "Note", projectId: n.projectId, projectTitle: title(n.projectId), snippet: snip(n.text), at: n.createdAt }))].sort((a, b) => b.at - a.at).slice(0, 8);
    const emails = new Set(D.projects.flatMap((p) => [p.owner, ...(p.builders || []), ...(p.testers || [])]).filter((e) => typeof e === "string" && X.isEmail(e)));
    const people = [...emails].filter((e) => has(e, X.nameFromEmail(e))).slice(0, 6).map((e) => ({ email: e, name: X.nameFromEmail(e), projects: D.projects.filter((p) => p.owner === e || (p.builders || []).includes(e) || (p.testers || []).includes(e)).map((p) => ({ id: p.id, title: p.title })).slice(0, 4) }));
    return { projects, texts, people };
  }
  if (method === "GET" && route === "/similar") return similar(D, new URL(req.url, "http://x").searchParams.get("q"));
  if (method === "GET" && (m = route.match(/^\/projects\/([\w-]+)\/logo$/))) {
    const p = getProject(m[1]); if (!p.logo || !realImage(p.logo, ["png", "jpeg"])) throw nf();
    const mt = p.logo.match(/^data:([^;]+);base64,(.*)$/); return { __raw: Buffer.from(mt[2], "base64"), type: mt[1] };
  }

  // one project, full
  if (method === "GET" && (m = route.match(/^\/projects\/([\w-]+)$/))) {
    const p = getProject(m[1]); const clicks = await clicksAll();
    const s = summary(D, p, ctx, clicks);
    const events = (await store.list("events")).filter((e) => e.projectId === p.id).sort((a, b) => b.at - a.at)
      .map((e) => ({ id: e.id, at: e.at, type: e.type, line: X.describe(e, nameOf) }));
    return {
      ...s, explanation: p.explanation || "", otherLinks: p.otherLinks || [],
      editedAt: p.editedAt || p.createdAt, phaseSince: p.phaseSince || p.createdAt,
      builders: people(p.builders), testers: people(p.testers), createdBy: X.person(p.createdBy), movedFromOld: Boolean(p.movedFromOld),
      checklist: X.checklistFor(p, s.kpis), usage: s.kpis.usage,
      feedback: D.feedback.filter((f) => f.projectId === p.id).sort((a, b) => (a.status === "done") - (b.status === "done") || b.createdAt - a.createdAt)
        .map((f) => ({ ...f, kind: X.normKind(f.kind), images: (f.images || []).length, author: X.person(f.author), mine: f.author === me })),
      invitations: D.invitations.filter((i) => i.projectId === p.id && i.status === "pending").map((i) => ({ id: i.id, person: X.person(i.person), role: i.role, note: i.note, mine: i.person === me })),
      requests: D.requests.filter((r) => r.projectId === p.id && r.status === "pending").map((r) => ({ id: r.id, person: X.person(r.person), role: r.role, note: r.note, mine: r.person === me })),
      notes: (await store.list("notes")).filter((n) => n.projectId === p.id).sort((a, b) => b.createdAt - a.createdAt).map((n) => ({ id: n.id, text: n.text, createdAt: n.createdAt, images: (n.images || []).length, author: X.person(n.author), mine: n.author === me })),
      related: X.related(D, p, ctx.now), events,
    };
  }

  if (method === "POST" && route === "/projects") {
    const v = await validateProject(D, body);
    const phase = ["experiment", "beta", "live"].includes(body.phase) ? body.phase : "experiment";
    let ownerEmail = me;
    if (body.owner && X.norm(body.owner) !== me) { ownerEmail = X.norm(body.owner); if (!X.isEmail(ownerEmail)) throw bad("The owner's address must end in @travelbase.eu."); }
    const p = { id: newId(), ...v, phase, owner: ownerEmail, builders: [], testers: [], checklist: {}, usage: null, createdAt: ctx.now, createdBy: me, lastActivityAt: ctx.now, editedAt: ctx.now, phaseSince: ctx.now,
      enteredBetaAt: phase === "beta" ? ctx.now : null, leftBetaAt: null, reachedLiveAt: phase === "live" ? ctx.now : null };
    await log(p, "created", { phase }); await save(p); return { id: p.id };
  }
  if (method === "PUT" && (m = route.match(/^\/projects\/([\w-]+)$/))) {
    const p = getProject(m[1]); if (!X.canManage(D, p, me)) throw nope("Only the owner, builders and admins can edit this project.");
    const v = await validateProject(D, body, p);
    const fields = [];
    if (v.title !== p.title) fields.push("title"); if (v.oneLiner !== p.oneLiner) fields.push("one-liner");
    if (v.explanation !== (p.explanation || "")) fields.push("explanation");
    if (v.division !== p.division || v.area !== p.area) fields.push("division and area");
    if (JSON.stringify(v.businessUnits) !== JSON.stringify(p.businessUnits || [])) fields.push("business units");
    if (JSON.stringify(v.aiTools) !== JSON.stringify(p.aiTools || [])) fields.push("AI tools");
    if (v.mainLink !== (p.mainLink || "") || JSON.stringify(v.otherLinks) !== JSON.stringify(p.otherLinks || [])) fields.push("links");
    if (v.logo !== (p.logo || null)) { fields.push("logo"); p.logoV = ctx.now; }
    Object.assign(p, v);
    if (fields.length) p.editedAt = ctx.now;
    if (body.owner !== undefined && body.owner !== (p.owner || "")) {
      if (!X.canOwn(D, p, me)) throw nope("Only the owner or an admin can change the owner.");
      const no = X.norm(body.owner); if (!X.isEmail(no)) throw bad("The owner's address must end in @travelbase.eu.");
      p.owner = no; p.ownerName = null; p.builders = (p.builders || []).filter((x) => x !== no); p.testers = (p.testers || []).filter((x) => x !== no);
      p.editedAt = ctx.now; await log(p, "owner", { name: X.firstName(no) });
    }
    if (fields.length) await log(p, "edited", { fields });
    await save(p); return { id: p.id };
  }
  if (method === "DELETE" && (m = route.match(/^\/projects\/([\w-]+)$/))) {
    const p = getProject(m[1]); if (!admin) throw nope("Only AI Lab admins can delete a project. Stopping it is usually better.");
    for (const col of ["feedback", "invitations", "requests"]) for (const x of D[col].filter((x) => x.projectId === p.id)) await store.del(col, x.id);
    for (const e of (await store.list("events")).filter((e) => e.projectId === p.id)) await store.del("events", e.id);
    for (const c of (await clicksAll()).filter((c) => c.projectId === p.id)) await store.del("clicks", c.id);
    for (const n of (await store.list("notes")).filter((n) => n.projectId === p.id)) await store.del("notes", n.id);
    await store.del("projects", p.id); return { ok: true };
  }

  // phases + checklist + usage + open click
  if (method === "POST" && (m = route.match(/^\/projects\/([\w-]+)\/phase$/))) {
    const p = getProject(m[1]); if (!X.canManage(D, p, me)) throw nope();
    const to = body.phase, from = p.phase; if (!X.PHASES.includes(to) || to === from) throw bad("Choose another phase.");
    if (to === "stopped") {
      const r = String(body.reason || "").trim(); if (!r) throw bad("Tell us why in one line."); if (r.length > 200) throw bad("Keep the reason under 200 characters.");
      p.stopReason = r; p.phase = "stopped"; if (from === "beta") p.leftBetaAt = ctx.now;
      await log(p, "stopped", { reason: r });
    } else {
      if (from === "stopped") { if (to === "live") throw bad("A stopped project restarts in Experiment or Beta."); p.stopReason = ""; await log(p, "restarted", { to }); }
      else await log(p, "phase", { from, to });
      p.phase = to;
      if (to === "beta") { p.enteredBetaAt = ctx.now; p.leftBetaAt = null; }
      if (from === "beta" && to !== "beta") p.leftBetaAt = ctx.now;
      if (to === "live") p.reachedLiveAt = ctx.now;
    }
    p.phaseSince = ctx.now; await save(p);
    await tell("phase", p, team(p), `${X.firstName(me)} moved ${p.title} to ${p.phase === "stopped" ? "Stopped" : p.phase[0].toUpperCase() + p.phase.slice(1)}`, p.phase === "stopped" ? `: ${p.stopReason}` : "");
    return { ok: true };
  }
  if (method === "PUT" && (m = route.match(/^\/projects\/([\w-]+)\/checklist$/))) {
    const p = getProject(m[1]); if (!X.canManage(D, p, me)) throw nope();
    const i = Number(body.index); if (!X.CHECKLISTS[p.phase]?.[i]) throw bad("Unknown line.");
    const set = new Set((p.checklist ||= {})[p.phase] || []); body.checked ? set.add(i) : set.delete(i);
    p.checklist[p.phase] = [...set]; await save(p); return { ok: true };
  }
  if (method === "PUT" && (m = route.match(/^\/projects\/([\w-]+)\/usage$/))) {
    const p = getProject(m[1]); if (!X.canManage(D, p, me)) throw nope();
    const n = Number(body.sessions); if (!Number.isFinite(n) || n < 0) throw bad("Enter the number of sessions.");
    const period = String(body.period || "").trim().slice(0, 60) || "last 30 days";
    p.usage = { sessions: Math.floor(n), period, asOf: ctx.now, updatedBy: me, note: String(body.note || "").slice(0, 200) };
    p.usageHistory = [...(p.usageHistory || []), { at: ctx.now, sessions: p.usage.sessions }].slice(-30);
    await log(p, "usage", { sessions: p.usage.sessions, period }); await save(p); return { ok: true };
  }
  if (method === "POST" && (m = route.match(/^\/projects\/([\w-]+)\/open$/))) {
    const p = getProject(m[1]); const day = new Date(ctx.now).toISOString().slice(0, 10);
    await store.set("clicks", `${p.id}_${me}_${day}`, { projectId: p.id, person: me, at: ctx.now, day });
    // trying it makes you a tester, no questions asked
    let joined = false;
    if (me && p.phase !== "stopped" && !X.roleOf(p, me) && X.isEmail(me)) { p.testers = [...(p.testers || []), me]; await log(p, "joined", { role: "tester", via: "trying it" }); await save(p); joined = true; }
    return { ok: true, joined };
  }

  // team: invitations, join requests, members
  const memberAdd = (p, who, role) => { p.builders = (p.builders || []).filter((x) => x !== who); p.testers = (p.testers || []).filter((x) => x !== who); (role === "builder" ? p.builders : p.testers).push(who); };
  if (method === "POST" && (m = route.match(/^\/projects\/([\w-]+)\/invitations$/))) {
    const p = getProject(m[1]); if (!X.canManage(D, p, me)) throw nope();
    const who = X.norm(body.email), role = body.role === "builder" ? "builder" : body.role === "tester" ? "tester" : null;
    if (!X.isEmail(who)) throw bad("Use a colleague's address that ends in @travelbase.eu."); if (!role) throw bad("Choose builder or tester.");
    const has = X.roleOf(p, who); if (has) throw bad(`${X.firstName(who)} is already ${has === "owner" ? "the owner" : "a " + has}.`);
    for (const i of D.invitations.filter((i) => i.projectId === p.id && i.person === who && i.status === "pending")) await store.del("invitations", i.id);
    await store.set("invitations", newId(), { projectId: p.id, person: who, role, note: String(body.note || "").slice(0, 200), invitedBy: me, createdAt: ctx.now, status: "pending" });
    await log(p, "invited", { person: who, role }); await save(p);
    await tell("invite", p, [who], `${X.firstName(me)} invited you to ${p.title} as ${role}`, body.note ? `\n"${String(body.note).slice(0, 200)}"` : "");
    return { ok: true, name: X.firstName(who) };
  }
  // invite by link: a secret link per role. Opening it asks the person to join. Resetting makes old links stop working.
  if (method === "POST" && (m = route.match(/^\/projects\/([\w-]+)\/invite-link$/))) {
    const p = getProject(m[1]); if (!X.canManage(D, p, me)) throw nope();
    const role = body.role === "builder" ? "builder" : "tester";
    if (role === "builder" && !X.canOwn(D, p, me)) throw nope("Only the owner can share a builder link.");
    p.inviteLinks = p.inviteLinks || {};
    if (body.reset) { p.inviteLinks = {}; await log(p, "link_reset", {}); }
    if (!p.inviteLinks[role]) p.inviteLinks[role] = newId() + newId();
    await save(p); return { token: p.inviteLinks[role], role };
  }
  if (method === "POST" && (m = route.match(/^\/projects\/([\w-]+)\/join-link$/))) {
    const p = getProject(m[1]); const tok = String(body.token || "");
    const role = tok && ["builder", "tester"].find((r) => p.inviteLinks?.[r] === tok); if (!role) throw bad("This invite link isn't valid any more. Ask the owner for a new one.");
    if (X.roleOf(p, me)) return { ok: true, already: true, projectId: p.id };
    memberAdd(p, me, role);
    for (const i of D.invitations.filter((i) => i.projectId === p.id && i.person === me && i.status === "pending")) { i.status = "accepted"; i.answeredAt = ctx.now; await store.set("invitations", i.id, i); }
    await log(p, "joined", { role, via: "link" }); await save(p); return { ok: true, role, projectId: p.id };
  }
  if (method === "POST" && (m = route.match(/^\/invitations\/([\w-]+)\/(accept|decline|cancel)$/))) {
    const inv = D.invitations.find((i) => i.id === m[1]); if (!inv || inv.status !== "pending") throw nf("That invitation isn't open any more.");
    const p = getProject(inv.projectId);
    if (m[2] === "cancel") {
      if (!(inv.invitedBy === me || X.canOwn(D, p, me))) throw nope();
      inv.status = "cancelled"; inv.answeredAt = ctx.now; await store.set("invitations", inv.id, inv); await log(p, "invite_cancelled", { person: inv.person }); await save(p); return { ok: true };
    }
    if (inv.person !== me) throw nope("This invitation is for someone else.");
    inv.answeredAt = ctx.now;
    if (m[2] === "accept") { inv.status = "accepted"; memberAdd(p, me, inv.role); await log(p, "joined", { role: inv.role }); }
    else { inv.status = "declined"; await log(p, "declined", {}); }
    await store.set("invitations", inv.id, inv); await save(p); return { ok: true, projectId: p.id };
  }
  if (method === "POST" && (m = route.match(/^\/projects\/([\w-]+)\/join$/))) {
    const p = getProject(m[1]); if (["owner", "builder"].includes(X.roleOf(p, me))) throw bad("You're already a builder.");
    if (D.requests.some((r) => r.projectId === p.id && r.person === me && r.status === "pending")) throw bad("Your request is already sent.");
    const role = "builder";   // testers join for free (by trying it); only builder needs the owner's OK
    await store.set("requests", newId(), { projectId: p.id, person: me, role, note: String(body.note || "").slice(0, 200), createdAt: ctx.now, status: "pending" });
    await log(p, "join_requested", { role }); await save(p);
    await tell("request", p, [p.owner], `${X.firstName(me)} asks to become a builder of ${p.title}`);
    return { ok: true };
  }
  if (method === "POST" && (m = route.match(/^\/requests\/([\w-]+)\/(accept|decline|cancel)$/))) {
    const r = D.requests.find((x) => x.id === m[1]); if (!r || r.status !== "pending") throw nf("That request isn't open any more.");
    const p = getProject(r.projectId);
    if (m[2] === "cancel") { if (r.person !== me) throw nope(); r.status = "cancelled"; r.answeredAt = ctx.now; await store.set("requests", r.id, r); return { ok: true }; }
    if (!X.canOwn(D, p, me)) throw nope("Only the owner can answer join requests.");
    r.answeredBy = me; r.answeredAt = ctx.now;
    if (m[2] === "accept") { r.status = "accepted"; memberAdd(p, r.person, r.role); await log(p, "join_accepted", { person: r.person, role: r.role }); }
    else { r.status = "declined"; await log(p, "join_declined", { person: r.person }); }
    await store.set("requests", r.id, r); await save(p); return { ok: true };
  }
  if (method === "DELETE" && (m = route.match(/^\/projects\/([\w-]+)\/members\/([^/]+)$/))) {
    const p = getProject(m[1]); const who = decodeURIComponent(m[2]);
    if (who === me && X.roleOf(p, me) !== "owner") { p.builders = (p.builders || []).filter((x) => x !== me); p.testers = (p.testers || []).filter((x) => x !== me); await log(p, "left", {}); await save(p); return { ok: true }; }
    if (!X.canOwn(D, p, me)) throw nope("Only the owner can remove people."); if (who === p.owner) throw bad("The owner can't be removed. Change the owner first.");
    p.builders = (p.builders || []).filter((x) => x !== who); p.testers = (p.testers || []).filter((x) => x !== who);
    await log(p, "removed", { person: who }); await save(p); return { ok: true };
  }

  // notes: free comments on a project (not feedback, no status)
  if (method === "POST" && (m = route.match(/^\/projects\/([\w-]+)\/notes$/))) {
    const p = getProject(m[1]); const text = String(body.text || "").trim();
    const images = cleanImages(body.images);
    if (!text && !images.length) throw bad("Write a few words or add an image first.");
    if (text.length > 2000) throw bad("That's a bit long. Keep it under 2000 characters.");
    await store.set("notes", newId(), { projectId: p.id, author: me, text, images, createdAt: ctx.now, via: ctx.via || null });
    await tell("feedback", p, [p.owner], `${X.firstName(me)} added a note to ${p.title}`);
    return { ok: true };
  }
  if (method === "GET" && (m = route.match(/^\/notes\/([\w-]+)\/img\/(\d)$/))) {
    const n = await store.get("notes", m[1]); const im = n?.images?.[Number(m[2])]; if (!im) throw nf();
    const mt = im.match(/^data:([^;]+);base64,(.*)$/); return { __raw: Buffer.from(mt[2], "base64"), type: mt[1] };
  }
  if (method === "DELETE" && (m = route.match(/^\/notes\/([\w-]+)$/))) {
    const n = await store.get("notes", m[1]); if (!n) throw nf("That note is gone.");
    if (n.author !== me && !admin) throw nope("Only the author can remove a note."); await store.del("notes", n.id); return { ok: true };
  }

  // feedback
  if (method === "POST" && (m = route.match(/^\/projects\/([\w-]+)\/feedback$/))) {
    const p = getProject(m[1]); const text = String(body.text || "").trim(); const images = cleanImages(body.images);
    if (!text && !images.length) throw bad("Write a few words first.");
    if (text.length > 2000) throw bad("That's a bit long. Keep it under 2000 characters.");
    const kind = X.KINDS[X.normKind(body.kind)] ? X.normKind(body.kind) : "idea";
    await store.set("feedback", newId(), { projectId: p.id, author: me, kind, text, images, createdAt: ctx.now, editedAt: null, status: "open", via: ctx.via || null });
    await log(p, "feedback_added", { kind }); await save(p);
    await tell("feedback", p, [p.owner], `${X.firstName(me)} gave feedback on ${p.title} (${X.KINDS[kind]})`);
    return { ok: true };
  }
  if (method === "GET" && (m = route.match(/^\/feedback\/([\w-]+)\/img\/(\d)$/))) {
    const f = D.feedback.find((x) => x.id === m[1]); const im = f?.images?.[Number(m[2])]; if (!im) throw nf();
    const mt = im.match(/^data:([^;]+);base64,(.*)$/); return { __raw: Buffer.from(mt[2], "base64"), type: mt[1] };
  }
  if ((m = route.match(/^\/feedback\/([\w-]+)(?:\/(done|reopen|archive|unarchive))?$/))) {
    const f = D.feedback.find((x) => x.id === m[1]); if (!f) throw nf("That feedback is gone."); const p = getProject(f.projectId);
    if (method === "POST" && (m[2] === "archive" || m[2] === "unarchive")) {
      if (!(X.canManage(D, p, me) || f.author === me)) throw nope();
      f.archived = m[2] === "archive"; await store.set("feedback", f.id, f); return { ok: true };
    }
    if (method === "POST" && m[2]) {
      if (!X.canManage(D, p, me)) throw nope();
      if (m[2] === "done") { f.status = "done"; f.markedDoneBy = me; f.markedDoneAt = ctx.now; } else { f.status = "open"; f.markedDoneBy = null; f.markedDoneAt = null; }
      await store.set("feedback", f.id, f); await log(p, m[2] === "done" ? "feedback_done" : "feedback_reopened", { author: f.author }); await save(p); return { ok: true };
    }
    if (f.author !== me && !(admin && method === "DELETE")) throw nope("Only the author can change their feedback.");
    if (method === "PUT") { const text = String(body.text || "").trim(); if (!text && !(f.images || []).length) throw bad("Write a few words first."); f.text = text; if (X.KINDS[X.normKind(body.kind)]) f.kind = X.normKind(body.kind); f.editedAt = ctx.now; await store.set("feedback", f.id, f); return { ok: true }; }
    if (method === "DELETE") { await store.del("feedback", f.id); return { ok: true }; }
  }

  // lists + settings
  if (method === "POST" && route === "/tools") {
    const name = String(body.name || "").trim().replace(/\s+/g, " ").slice(0, 40); if (!name) throw bad("Type the name of the tool.");
    const ex = D.lists.find((l) => l.kind === "tool" && l.name.toLowerCase() === name.toLowerCase());
    if (ex) { if (!ex.active) { if (!admin) throw bad("That tool is switched off."); ex.active = true; await store.set("lists", ex.id, ex); } return { id: ex.id, name: ex.name }; }
    const id = "tool-" + newId().slice(0, 6); await store.set("lists", id, { kind: "tool", name, order: 99, active: true }); return { id, name };
  }
  if (route.startsWith("/settings") || route.startsWith("/lists") || route.startsWith("/admins")) {
    if (!admin) throw nope("Only AI Lab admins can see this page.");
    const usedBy = (l) => D.projects.filter((p) => l.kind === "division" ? p.division === l.id : l.kind === "area" ? p.area === l.id : l.kind === "unit" ? (p.businessUnits || []).includes(l.id) : (p.aiTools || []).includes(l.id)).length;
    if (method === "GET" && route === "/settings") return { lists: D.lists.map((l) => ({ ...l, used: usedBy(l) })), admins: D.admins.map((a) => ({ email: a.id, name: X.nameFromEmail(a.id), addedBy: a.addedBy, addedAt: a.addedAt, locked: X.isAlwaysAdmin(a.id) })),
      people: (() => { const m = new Map(); const get = (e) => { e = X.norm(e); if (!e || !e.includes("@")) return null; if (!m.has(e)) m.set(e, { email: e, name: X.nameFromEmail(e), owner: 0, builder: 0, tester: 0, pending: 0 }); return m.get(e); };
        for (const p of D.projects) { if (p.stage === "archived") continue; get(p.owner) && get(p.owner).owner++; for (const b of p.builders || []) get(b) && get(b).builder++; for (const t of p.testers || []) get(t) && get(t).tester++; }
        for (const a of D.admins) get(a.id);
        for (const i of D.invitations) if (i.status === "pending" && get(i.person)) get(i.person).pending++;
        for (const r of D.requests) if (r.status === "pending" && get(r.person)) get(r.person).pending++;
        return [...m.values()].sort((a, b) => a.name.localeCompare(b.name)); })() };
    if (method === "POST" && route === "/lists") {
      const kind = body.kind, name = String(body.name || "").trim(); if (!["division", "area", "unit", "tool"].includes(kind) || !name) throw bad("Give it a name.");
      if (kind === "area" && !D.lists.some((l) => l.id === body.divisionId && l.kind === "division")) throw bad("Choose a division.");
      const id = `${kind}-${newId().slice(0, 6)}`;
      await store.set("lists", id, { kind, name, divisionId: kind === "area" ? body.divisionId : null, order: Number(body.order) || 99, active: true }); return { id };
    }
    if ((m = route.match(/^\/lists\/([\w-]+)$/))) {
      const l = D.lists.find((x) => x.id === m[1]); if (!l) throw nf();
      if (method === "PUT") { if (body.name !== undefined) { const n = String(body.name).trim(); if (!n) throw bad("Give it a name."); l.name = n; } if (body.order !== undefined) l.order = Number(body.order) || 0; if (body.active !== undefined) l.active = Boolean(body.active); await store.set("lists", l.id, l); return { ok: true }; }
      if (method === "DELETE") {
        if (usedBy(l) || (l.kind === "division" && D.lists.some((a) => a.divisionId === l.id))) throw new Fail(409, "It's in use, so it can't be deleted. Switch it off instead.");
        await store.del("lists", l.id); return { ok: true };
      }
    }
    if (route === "/settings/notifications") {
      if (method === "GET") return { ...(await N.getSettings(store)), connected: N.connected(), outbox: (await store.list("outbox")).sort((a, b) => b.at - a.at).slice(0, 40) };
      if (method === "PUT") { await store.set("settings", "notifications", { enabled: Boolean(body.enabled), changedBy: me, changedAt: ctx.now }); return { ok: true }; }
    }
    if (method === "POST" && route === "/admins") {
      const e = X.norm(body.email); if (!X.isEmail(e)) throw bad("Use an address that ends in @travelbase.eu.");
      if (!D.admins.some((a) => a.id === e)) await store.set("admins", e, { addedBy: me, addedAt: ctx.now }); return { ok: true };
    }
    if (method === "DELETE" && (m = route.match(/^\/admins\/([^/]+)$/))) {
      if (X.isAlwaysAdmin(decodeURIComponent(m[1]))) throw bad("That person is always an admin and can't be removed here.");
      if (D.admins.length <= 1) throw bad("You can't remove the last admin."); await store.del("admins", decodeURIComponent(m[1])); return { ok: true };
    }
  }
  throw nf();
}
const similar = (D, q) => X.similar(D, q);
// look at the file's first bytes, not just the name or the claimed type (so an SVG or HTML file can't pass as a picture)
function realImage(dataUrl, allowed) {
  const m = /^data:image\/(png|jpeg|webp);base64,(.*)$/.exec(dataUrl || ""); if (!m) return false;
  const b = Buffer.from(m[2], "base64"); let kind = null;
  if (b.length > 12 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) kind = "png";
  else if (b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) kind = "jpeg";
  else if (b.length > 12 && b.toString("ascii", 0, 4) === "RIFF" && b.toString("ascii", 8, 12) === "WEBP") kind = "webp";
  return kind === m[1] && allowed.includes(kind);
}
function cleanImages(raw) {
  const images = Array.isArray(raw) ? raw : [];
  if (images.length > 4) throw bad("Add up to 4 images.");
  for (const im of images) if (typeof im !== "string" || !/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(im) || !realImage(im, ["png", "jpeg", "webp"])) throw bad("Images must be JPG, PNG or WebP.");
  if (images.reduce((a, b) => a + b.length, 0) > 850_000) throw bad("Those images are too big together. Try fewer or smaller ones.");
  return images;
}

// ---------- http ----------
const MIME = { ".js": "text/javascript", ".css": "text/css", ".png": "image/png", ".ico": "image/x-icon", ".woff2": "font/woff2" };
const readBody = (req, limit = 400_000) => new Promise((res, rej) => {
  let n = 0; const ch = [];
  req.on("data", (c) => { n += c.length; if (n > limit) { rej(bad("That's too big.")); req.destroy(); } else ch.push(c); });
  req.on("end", () => { try { res(ch.length ? JSON.parse(Buffer.concat(ch)) : {}); } catch { rej(bad("Couldn't read that.")); } });
});
const send = (res, code, obj) => res.writeHead(code, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" }).end(JSON.stringify(obj));

createServer(async (req, res) => {
  try {
    const url = new URL(req.url, "http://x");
    if (url.pathname !== BASE && !url.pathname.startsWith(BASE + "/")) return void res.writeHead(404, { "content-type": "text/plain" }).end("Not found");
    const rel = url.pathname.slice(BASE.length) || "/";
    // who is using it
    let email = X.norm(req.headers["x-forwarded-email"]);
    let now = Date.now();
    if (!IN_LAB) {   // laptop only: a fake person and a pretend date. Ignored in the lab.
      if (!email) email = X.norm(process.env.DEV_EMAIL);
      const t = Date.parse(req.headers["x-test-now"] || process.env.TEST_NOW || ""); if (t) now = t;
    }
    if (email && !X.isEmail(email)) return send(res, 403, { error: "The AI Lab is for @travelbase.eu addresses." });
    const ctx = { email, now };
    if (["POST", "PUT", "DELETE"].includes(req.method) && (rel.startsWith("/api/") || rel === "/mcp") && !/^application\/json(\s*;|$)/i.test(req.headers["content-type"] || "")) return send(res, 415, { error: "Send JSON." });
    if (rel === "/mcp") {   // the connector: same actions, same rules, logged "via Claude"
      if (req.method !== "POST") return send(res, 405, { error: "POST only" });
      if (!email) return send(res, 401, { error: "Not signed in." });
      const msg = await readBody(req, 400_000); const mctx = { email, now, via: "claude" };
      const call = (method, route, b) => api({ method, url: BASE + "/api" + route }, mctx, route.split("?")[0], b || {});
      const out = Array.isArray(msg) ? (await Promise.all(msg.map((m) => handleMcp(m, call)))).filter(Boolean) : await handleMcp(msg, call);
      if (out === null || (Array.isArray(out) && !out.length)) return void res.writeHead(202).end();
      return send(res, 200, out);
    }
    if (rel.startsWith("/api/")) {
      const body = ["POST", "PUT", "DELETE"].includes(req.method) ? await readBody(req, (rel.endsWith("/notes") || rel.endsWith("/feedback")) ? 1_100_000 : 400_000) : {};
      const out = await api(req, ctx, rel.slice(4), body);
      if (out && out.__raw) return void res.writeHead(200, { "content-type": out.type, "cache-control": "public, max-age=3600", "x-content-type-options": "nosniff", "content-security-policy": "default-src 'none'; sandbox" }).end(out.__raw);
      return send(res, 200, out);
    }
    // files, then the page itself for every screen address
    const file = path.join(PUB, path.normalize(rel).replace(/^(\.\.[/\\])+/, ""));
    if (rel !== "/" && file.startsWith(PUB) && fs.existsSync(file) && fs.statSync(file).isFile()) {
      return void res.writeHead(200, { "content-type": MIME[path.extname(file)] || "application/octet-stream", "cache-control": "no-cache" }).end(fs.readFileSync(file));
    }
    const html = fs.readFileSync(path.join(PUB, "index.html"), "utf8").replaceAll("__BASE__", BASE);
    res.writeHead(200, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" }).end(html);
  } catch (e) {
    if (e instanceof Fail) return send(res, e.code, { error: e.message });
    console.error(e); send(res, 500, { error: "Couldn't save. Try again." });
  }
}).listen(PORT, () => console.log(`AI Lab on :${PORT}${BASE} (${store.kind})`));
