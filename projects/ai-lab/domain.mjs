// AI Lab rules: who may do what, the phases, checklists, KPIs, related projects, the log.
import { newId } from "./store.mjs";

export const PHASES = ["experiment", "beta", "live", "stopped"];
export const PHASE_NAMES = { experiment: "Experiment", beta: "Beta", live: "Live", stopped: "Stopped" };
export const KINDS = { improve: "Improve", issue: "Issue", idea: "Suggestion" };
export const KIND_HINTS = { improve: "Minor changes so we can optimise the workflow", issue: "Bugs and things that don't work", idea: "Ideas and other features to add" };
export const normKind = (k) => (k === "works" ? "improve" : k);   // "Works well" was renamed to Improve
export const DAY = 86400000;

export const CHECKLISTS = {
  experiment: [
    "I checked what already exists (Apps portal, AI Lab)",
    "I know whether it replaces current work or takes it to a whole new level",
    "It doesn't create extra or new human work",
    "It fits in an existing system, or I'm creating a new system on purpose",
    "Shared with the SkillCircle and 1 or 2 people who will actually use it",
    "Their input is processed and quality lifted to about 80%",
  ],
  beta: [
    "Announced to everyone",
    "Testers are using it and leaving feedback",
    "UX and workflow improved based on that feedback",
    "It runs without breaking and genuinely improves daily work",
  ],
  live: [
    "Integrated in Amigo, or in the system it belongs to",
    "A clear owner and someone who maintains it",
    "90% of feedback resolved",
    "At least 100 sessions",
    "It's part of the workflow",
    "A quality and safety check is done",
  ],
};
// Live lines 2 and 3 (0-based) tick themselves.
export const AUTO_LIVE = { feedback: 2, sessions: 3 };

const STOP = new Set(["the", "a", "an", "for", "tool", "of", "and", "to", "in", "on", "with", "my", "our", "is", "it"]);

export const nameFromEmail = (e) => {
  const local = String(e || "").split("@")[0];
  if (!local) return "";
  if (local.includes(".")) return local.split(/[._-]/).filter(Boolean).map((w) => w[0].toUpperCase() + w.slice(1)).join(" ");
  return local[0].toUpperCase() + local.slice(1);
};
export const firstName = (e) => nameFromEmail(e).split(" ")[0];
export const isEmail = (e) => /^[^\s@]+@travelbase\.eu$/i.test(String(e || "").trim());
export const norm = (e) => String(e || "").trim().toLowerCase();
const slug = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

// ---------- starting lists (spec section 9) ----------
export const START_LISTS = {
  divisions: {
    "Marketing": ["Ads", "Communication", "Creative", "Content & SEO", "Data & reporting"],
    "Sales": ["Leads & follow-up", "Quotes & proposals", "Groups & B2B", "Sales reporting"],
    "Customer service": ["Inbox & replies", "Traveller information", "Reviews & surveys", "Booking changes"],
    "Operations": ["Trip planning", "Suppliers", "Budgets & costing", "On-trip support"],
    "Flights": ["Flight requests & search", "Ticketing", "Schedule changes"],
    "Finance": ["Invoicing", "Payments", "Reporting", "Budgeting"],
    "Product & tech": ["Websites & Travelblox", "Amigo", "Core & data", "Internal tools"],
    "People/HR": ["Recruitment", "Onboarding", "Internal communication", "Knowledge & training"],
  },
  units: ["WeAdventures", "Trails", "Nomads", "Lapland", "Rally", "Vespa", "Paddle", "Ski", "Surf", "Glamping", "Tribe Life", "Bike", "Travelbase-wide"],
  tools: ["Claude", "Gemini", "ChatGPT", "Suno", "Lovable"],
};
// Who is admin on a brand-new database. Set AI_LAB_FIRST_ADMINS (comma-separated @travelbase.eu addresses) in the lab; no names are kept in the code.
export const FIRST_ADMINS = (process.env.AI_LAB_FIRST_ADMINS || "").split(",").map(norm).filter(isEmail);
// Always admins, on every start (also on the live database). They can't be removed in Settings; anyone else added there stays untouched.
export const ALWAYS_ADMINS = ["esteban.dedecker@travelbase.eu", "simon.vandeweghe@travelbase.eu"];
export const isAlwaysAdmin = (e) => ALWAYS_ADMINS.includes(norm(e));

export async function ensureStarted(store) {
  if ((await store.list("lists")).length === 0) {
    let o = 0;
    for (const [div, areas] of Object.entries(START_LISTS.divisions)) {
      const did = "div-" + slug(div);
      await store.set("lists", did, { kind: "division", name: div, order: ++o, active: true });
      let ao = 0;
      for (const a of [...areas, "Other"]) await store.set("lists", `area-${slug(div)}-${slug(a)}`, { kind: "area", name: a, divisionId: did, order: ++ao, active: true });
    }
    for (const [i, u] of START_LISTS.units.entries()) await store.set("lists", "bu-" + slug(u), { kind: "unit", name: u, order: i + 1, active: true });
    for (const [i, t] of START_LISTS.tools.entries()) await store.set("lists", "tool-" + slug(t), { kind: "tool", name: t, order: i + 1, active: true });
  }
  const have = await store.list("admins");
  if (have.length === 0) {
    for (const e of FIRST_ADMINS) await store.set("admins", e, { addedBy: "system", addedAt: Date.now() });
  }
  const now = new Set((await store.list("admins")).map((a) => a.id));
  for (const e of ALWAYS_ADMINS) if (!now.has(e)) await store.set("admins", e, { addedBy: "system", addedAt: Date.now() });
}

// ---------- loading everything (small data: dozens of projects) ----------
export async function loadAll(store) {
  const [lists, projects, feedback, invitations, requests, admins] = await Promise.all(
    ["lists", "projects", "feedback", "invitations", "requests", "admins"].map((c) => store.list(c)));
  return { lists, projects, feedback, invitations, requests, admins };
}

// ---------- roles ----------
export const roleOf = (p, email) => {
  if (!email) return null;
  if (p.owner && p.owner === email) return "owner";
  if ((p.builders || []).includes(email)) return "builder";
  if ((p.testers || []).includes(email)) return "tester";
  return null;
};
export const isAdmin = (D, email) => D.admins.some((a) => a.id === email);
export const canManage = (D, p, email) => isAdmin(D, email) || ["owner", "builder"].includes(roleOf(p, email));
export const canOwn = (D, p, email) => isAdmin(D, email) || roleOf(p, email) === "owner";

export const person = (email, pendingName) =>
  email ? { email, name: nameFromEmail(email) } : { email: null, name: pendingName || "Not set", pending: true };
const ownerPerson = (p) => person(p.owner, p.ownerName);

// ---------- KPIs ----------
export function kpis(p, fbs, clicks, now) {
  const total = fbs.length, done = fbs.filter((f) => f.status === "done").length;
  const feedback = { total, done, pct: total ? Math.floor((done / total) * 100) : null };
  const cutoff = now - 30 * DAY;
  const people = new Set(clicks.filter((c) => c.projectId === p.id && c.at >= cutoff).map((c) => c.person));
  const usage = { ...(p.usage || {}), openedBy: people.size, history: (p.usageHistory && p.usageHistory.length ? p.usageHistory : (p.usage?.asOf != null ? [{ at: p.usage.asOf, sessions: p.usage.sessions }] : [])).slice(-30) };
  let beta;
  if (p.phase === "beta" && p.enteredBetaAt) beta = { state: "in", days: Math.floor((now - p.enteredBetaAt) / DAY), since: p.enteredBetaAt };
  else if (p.phase === "live") {
    beta = p.enteredBetaAt && p.leftBetaAt ? { state: "was", days: Math.floor((p.leftBetaAt - p.enteredBetaAt) / DAY), since: p.enteredBetaAt, until: p.leftBetaAt } : { state: "skipped" };
  } else beta = { state: "none" };
  return { feedback, usage, beta };
}

export function checklistFor(p, k) {
  const items = CHECKLISTS[p.phase];
  if (!items) return null;
  const ticks = new Set((p.checklist || {})[p.phase] || []);
  return items.map((text, i) => {
    let auto = false, checked = ticks.has(i);
    if (p.phase === "live" && i === AUTO_LIVE.feedback) { auto = true; checked = k.feedback.pct !== null && k.feedback.pct >= 90; }
    if (p.phase === "live" && i === AUTO_LIVE.sessions) { auto = true; checked = (p.usage?.sessions || 0) >= 100; }
    return { index: i, text, checked, auto };
  });
}

// ---------- related + similar ----------
export function related(D, p, now) {
  const wide = D.lists.find((l) => l.kind === "unit" && l.name === "Travelbase-wide")?.id;
  const out = [];
  for (const o of D.projects) {
    if (o.id === p.id) continue;
    let score = 0; const why = [];
    if (o.area && o.area === p.area) { score += 3; why.push("same area"); }
    const sharedBu = (o.businessUnits || []).filter((b) => b !== wide && (p.businessUnits || []).includes(b));
    if (sharedBu.length) { score += sharedBu.length; why.push("same business unit"); }
    const sharedTools = (o.aiTools || []).filter((t) => (p.aiTools || []).includes(t));
    sharedTools.forEach((t) => { score += 1; why.push(D.lists.find((l) => l.id === t)?.name || t); });
    if (score >= 2) out.push({ id: o.id, title: o.title, phase: o.phase, score, why: why.join(" · "), lastActivityAt: o.lastActivityAt || 0 });
  }
  return out.sort((a, b) => b.score - a.score || b.lastActivityAt - a.lastActivityAt).slice(0, 4);
}
const words = (s) => String(s || "").toLowerCase().match(/[a-z0-9]+/g)?.filter((w) => w.length >= 3 && !STOP.has(w)) || [];
export function similar(D, q) {
  const typed = words(q);
  if (!typed.length) return [];
  return D.projects.map((p) => {
    const tw = words(p.title), ow = words(p.oneLiner);
    let score = 0;
    for (const w of typed) {
      if (tw.some((x) => x.startsWith(w))) score += 3;
      else if (ow.some((x) => x.startsWith(w))) score += 1;
    }
    return { p, score };
  }).filter((x) => x.score > 0).sort((a, b) => b.score - a.score).slice(0, 5)
    .map(({ p }) => ({ id: p.id, title: p.title, phase: p.phase, owner: ownerPerson(p).name }));
}

// ---------- activity log ----------
export const describe = (ev, nameOf) => { const t = describeBase(ev, nameOf); return ev.details?.via === "claude" ? `${t} (via Claude)` : t; };
const describeBase = (ev, nameOf) => {
  const who = nameOf(ev.by), d = ev.details || {};
  switch (ev.type) {
    case "created": return `${who} added the project (${PHASE_NAMES[d.phase] || ""})`;
    case "edited": return `${who} edited the ${d.fields.join(", ").replace(/, ([^,]*)$/, " and $1")}`;
    case "phase": return `${who} moved it from ${PHASE_NAMES[d.from]} to ${PHASE_NAMES[d.to]}`;
    case "stopped": return `${who} stopped it: '${d.reason}'`;
    case "restarted": return `${who} restarted it in ${PHASE_NAMES[d.to]}`;
    case "owner": return `${who} made ${d.name} the owner`;
    case "invited": return `${who} invited ${nameOf(d.person)} as ${d.role}`;
    case "invite_cancelled": return `${who} cancelled the invitation for ${nameOf(d.person)}`;
    case "joined": return `${who} joined as ${d.role}${d.via === "link" ? " via an invite link" : d.via === "trying it" ? " by trying it" : ""}`;
    case "link_reset": return `${who} reset the invite links`;
    case "declined": return `${who} declined the invitation`;
    case "join_requested": return `${who} asked to join as ${d.role}`;
    case "join_accepted": return `${who} accepted ${nameOf(d.person)} as ${d.role}`;
    case "join_declined": return `${who} declined ${nameOf(d.person)}'s request to join`;
    case "removed": return `${who} removed ${nameOf(d.person)}`;
    case "left": return `${who} left the team`;
    case "feedback_added": return `${who} gave feedback (${KINDS[normKind(d.kind)] || d.kind})`;
    case "feedback_done": return `${who} marked ${nameOf(d.author)}'s feedback as done`;
    case "feedback_reopened": return `${who} reopened ${nameOf(d.author)}'s feedback`;
    case "usage": return `${who} updated usage: ${d.sessions} sessions, ${d.period}`;
    case "moved": return `Moved from the old AI Lab page (first added ${d.addedLabel} by ${d.addedBy})`;
    default: return `${who} did something`;
  }
};

export async function logEvent(store, p, type, by, details, at) {
  const ev = { projectId: p.id, type, by, at, details: details || {} };
  await store.set("events", newId(), ev);
  p.lastActivityAt = Math.max(p.lastActivityAt || 0, at);
  return ev;
}

// ---------- personal notification choices ----------
export const NOTIFY_EVENTS = [
  { key: "phase", label: "A project I'm on changes phase", note: "owner and builders" },
  { key: "feedback", label: "Feedback or a note is added to my project", note: "owner" },
  { key: "invite", label: "I'm invited to a project", note: "the person invited" },
  { key: "request", label: "Someone asks to become a builder of my project", note: "owner" },
];
export const defaultPrefs = () => ({ events: Object.fromEntries(NOTIFY_EVENTS.map((e) => [e.key, { email: true, slack: true }])) });
export const cleanPrefs = (raw) => {
  const out = defaultPrefs();
  for (const e of NOTIFY_EVENTS) for (const ch of ["email", "slack"]) { const v = raw?.events?.[e.key]?.[ch]; if (typeof v === "boolean") out.events[e.key][ch] = v; }
  return out;
};
