// The board's rules: statuses, checklists, who may do what, KPIs, related projects and the log.
// Pure functions, covered by test/board.test.mjs. Taken over from Esteban's AI Lab project.
import { randomBytes } from "node:crypto";

export const newId = () => randomBytes(10).toString("hex");
export const DAY = 86400000;

// The board shows the first four as columns; aborted and double sit behind a filter.
export const STATUSES = ["idea", "experiment", "beta", "live", "aborted", "double"];
export const COLUMNS = ["idea", "experiment", "beta", "live"];
export const STATUS_NAMES = { idea: "Idea", experiment: "Experiment", beta: "Beta", live: "Live", aborted: "Aborted", double: "Double" };
export const STATUS_HINTS = {
  idea: "Someone thought of it. Nobody builds it yet.",
  experiment: "First versions, one owner and a few helpers.",
  beta: "Everyone can test it and leave feedback.",
  live: "Part of how we work.",
};

export const KINDS = { improve: "Improve", issue: "Issue", idea: "Suggestion" };
export const KIND_HINTS = { improve: "Small changes to make it work better", issue: "Bugs and things that don't work", idea: "Ideas and features to add" };

export const CHECKLISTS = {
  experiment: [
    "I checked what already exists (Apps portal, the lab)",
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
// These two Live lines tick themselves (0-based).
export const AUTO_LIVE = { feedback: 2, sessions: 3 };

export const START_LISTS = {
  divisions: {
    Marketing: ["Ads", "Communication", "Creative", "Content & SEO", "Data & reporting"],
    Sales: ["Leads & follow-up", "Quotes & proposals", "Groups & B2B", "Sales reporting"],
    "Customer service": ["Inbox & replies", "Traveller information", "Reviews & surveys", "Booking changes"],
    Operations: ["Trip planning", "Suppliers", "Budgets & costing", "On-trip support"],
    Flights: ["Flight requests & search", "Ticketing", "Schedule changes"],
    Finance: ["Invoicing", "Payments", "Reporting", "Budgeting"],
    "Product & tech": ["Websites & Travelblox", "Amigo", "Core & data", "Internal tools"],
    "People/HR": ["Recruitment", "Onboarding", "Internal communication", "Knowledge & training"],
  },
  units: ["WeAdventures", "Trails", "Nomads", "Lapland", "Rally", "Vespa", "Paddle", "Ski", "Surf", "Glamping", "Tribe Life", "Bike", "Travelbase-wide"],
  tools: ["Claude", "Gemini", "ChatGPT", "Suno", "Lovable"],
};

export const slug = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

/** The starting lists as records, for an empty database. */
export function startListRecords() {
  const out = [];
  let o = 0;
  for (const [div, areas] of Object.entries(START_LISTS.divisions)) {
    const did = "div-" + slug(div);
    out.push({ id: did, kind: "division", name: div, order: ++o, active: true });
    let ao = 0;
    for (const a of [...areas, "Other"]) out.push({ id: `area-${slug(div)}-${slug(a)}`, kind: "area", name: a, divisionId: did, order: ++ao, active: true });
  }
  START_LISTS.units.forEach((u, i) => out.push({ id: "bu-" + slug(u), kind: "unit", name: u, order: i + 1, active: true }));
  START_LISTS.tools.forEach((t, i) => out.push({ id: "tool-" + slug(t), kind: "tool", name: t, order: i + 1, active: true }));
  return out;
}

// ---------- people ----------
export const norm = (e) => String(e ?? "").trim().toLowerCase();
export const isEmail = (e) => /^[^\s@]+@travelbase\.eu$/i.test(String(e ?? "").trim());
export const nameFromEmail = (e) => {
  const local = String(e || "").split("@")[0];
  if (!local) return "";
  return local.split(/[._-]/).filter(Boolean).map((w) => w[0].toUpperCase() + w.slice(1)).join(" ");
};
export const firstName = (e) => nameFromEmail(e).split(" ")[0];

// ---------- roles ----------
// `admin` is the lab's own admin role: lab admins are the board's admins.
export const roleOf = (p, email) => {
  if (!email) return null;
  if (p.owner && p.owner === email) return "owner";
  if ((p.builders || []).includes(email)) return "builder";
  if ((p.testers || []).includes(email)) return "tester";
  return null;
};
/** Edit it, move it, tick its checklist. An idea nobody builds yet belongs to whoever added it. */
export const canManage = (p, email, admin) =>
  Boolean(admin) || ["owner", "builder"].includes(roleOf(p, email)) || (!p.owner && p.createdBy === email);
/** Change the owner, answer join requests, remove people. */
export const canOwn = (p, email, admin) => Boolean(admin) || roleOf(p, email) === "owner" || (!p.owner && p.createdBy === email);

// ---------- status changes ----------
/**
 * Change the status of `p` in place. Returns the log event { type, details }, or throws with a reason.
 * `opts`: { reason } for aborted, { doubleOf, items } for double, `now`, `by` for "I'll build this".
 */
export function changeStatus(p, to, opts = {}) {
  const from = p.status;
  const now = opts.now ?? Date.now();
  if (!STATUSES.includes(to) || to === from) throw new Error("Choose another status.");
  let ev;
  if (from === "double") {
    // "Not a double": back to where it was, abort reason and all.
    if (to !== statusAfterDouble(p)) throw new Error(`It goes back to ${STATUS_NAMES[statusAfterDouble(p)]}.`);
    p.doubleOf = null;
    p.statusBeforeDouble = null;
    ev = { type: "not_double", details: { to } };
  } else if (to === "aborted") {
    const r = String(opts.reason ?? "").trim();
    if (!r) throw new Error("Say why in one line.");
    if (r.length > 200) throw new Error("Keep the reason under 200 characters.");
    p.abortReason = r;
    ev = { type: "aborted", details: { reason: r } };
  } else if (to === "double") {
    const target = (opts.items || []).find((x) => x.id === opts.doubleOf);
    if (!target || target.id === p.id) throw new Error("Choose the project this is a double of.");
    if (target.status === "double") throw new Error("That one is a double itself. Choose the original.");
    p.doubleOf = target.id;
    p.statusBeforeDouble = from;
    ev = { type: "double", details: { of: target.id, title: target.title } };
  } else if (to === "idea") {
    throw new Error("A project can't go back to an idea.");
  } else {
    if (from === "aborted" && to === "live") throw new Error("An aborted project restarts in Experiment or Beta.");
    if (from === "idea" && to !== "experiment") throw new Error("An idea moves to Experiment first.");
    if (from === "idea") {
      if (!p.owner) {
        if (!isEmail(opts.by)) throw new Error("Someone has to own it first.");
        p.owner = opts.by;
        p.builders = (p.builders || []).filter((x) => x !== opts.by);
        p.testers = (p.testers || []).filter((x) => x !== opts.by);
      }
      ev = { type: "building", details: { to } };
    } else if (from === "aborted") ev = { type: "restarted", details: { to } };
    else ev = { type: "status", details: { from, to } };
    if (from === "aborted") p.abortReason = "";
  }
  p.status = to;
  if (to === "beta") { p.enteredBetaAt = now; p.leftBetaAt = null; }
  if (from === "beta" && to !== "beta") p.leftBetaAt = now;
  if (to === "live") p.reachedLiveAt = now;
  p.statusSince = now;
  return ev;
}

/** Where "Not a double" sends a project back to. */
export const statusAfterDouble = (p) => (["idea", "experiment", "beta", "live", "aborted"].includes(p.statusBeforeDouble) ? p.statusBeforeDouble : "idea");

// ---------- KPIs and checklists ----------
export function kpis(p, feedback, opens, now) {
  const fbs = feedback.filter((f) => f.itemId === p.id && !f.archived);
  const total = fbs.length, done = fbs.filter((f) => f.status === "done").length;
  const cutoff = now - 30 * DAY;
  const openedBy = new Set(opens.filter((c) => c.itemId === p.id && c.at >= cutoff).map((c) => c.person)).size;
  let beta;
  if (p.status === "beta" && p.enteredBetaAt) beta = { state: "in", days: Math.floor((now - p.enteredBetaAt) / DAY) };
  else if (p.status === "live") beta = p.enteredBetaAt && p.leftBetaAt ? { state: "was", days: Math.floor((p.leftBetaAt - p.enteredBetaAt) / DAY) } : { state: "skipped" };
  else beta = { state: "none" };
  return {
    feedback: { total, done, open: total - done, pct: total ? Math.floor((done / total) * 100) : null },
    sessions: p.usage?.sessions ?? null,
    openedBy,
    beta,
  };
}

export function checklistFor(p, k) {
  const items = CHECKLISTS[p.status];
  if (!items) return null;
  const ticks = new Set((p.checklist || {})[p.status] || []);
  return items.map((text, i) => {
    let auto = false, checked = ticks.has(i);
    if (p.status === "live" && i === AUTO_LIVE.feedback) { auto = true; checked = k.feedback.pct !== null && k.feedback.pct >= 90; }
    if (p.status === "live" && i === AUTO_LIVE.sessions) { auto = true; checked = (k.sessions || 0) >= 100; }
    return { index: i, text, checked, auto };
  });
}

// ---------- related and similar ----------
const STOP = new Set(["the", "a", "an", "for", "tool", "of", "and", "to", "in", "on", "with", "my", "our", "is", "it"]);
const words = (s) => String(s || "").toLowerCase().match(/[a-z0-9]+/g)?.filter((w) => w.length >= 3 && !STOP.has(w)) || [];

export function related(items, lists, p) {
  const wide = lists.find((l) => l.kind === "unit" && l.name === "Travelbase-wide")?.id;
  const out = [];
  for (const o of items) {
    if (o.id === p.id || o.status === "double") continue;
    let score = 0;
    const why = [];
    if (o.area && o.area === p.area) { score += 3; why.push("same area"); }
    const sharedBu = (o.units || []).filter((b) => b !== wide && (p.units || []).includes(b));
    if (sharedBu.length) { score += sharedBu.length; why.push("same business unit"); }
    for (const t of (o.tools || []).filter((t) => (p.tools || []).includes(t))) { score += 1; why.push(lists.find((l) => l.id === t)?.name || t); }
    if (score >= 2) out.push({ id: o.id, title: o.title, status: o.status, score, why: why.join(" · "), lastActivityAt: o.lastActivityAt || 0 });
  }
  return out.sort((a, b) => b.score - a.score || b.lastActivityAt - a.lastActivityAt).slice(0, 4);
}

/** Projects whose title or one-liner shares words with what someone is typing. */
export function similar(items, q, exceptId) {
  const typed = words(q);
  if (!typed.length) return [];
  return items
    .filter((p) => p.id !== exceptId && p.status !== "double")
    .map((p) => {
      const tw = words(p.title), ow = words(p.oneLiner);
      let score = 0;
      for (const w of typed) {
        if (tw.some((x) => x.startsWith(w))) score += 3;
        else if (ow.some((x) => x.startsWith(w))) score += 1;
      }
      return { p, score };
    })
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 5)
    .map(({ p }) => ({ id: p.id, title: p.title, status: p.status }));
}

// ---------- the log ----------
const and = (list) => list.join(", ").replace(/, ([^,]*)$/, " and $1");
export function describe(ev, nameOf) {
  const who = nameOf(ev.by), d = ev.details || {};
  switch (ev.type) {
    case "created": return `${who} added it as ${STATUS_NAMES[d.status] || "an idea"}`;
    case "edited": return `${who} edited the ${and(d.fields || [])}`;
    case "building": return `${who} started building it`;
    case "status": return `${who} moved it from ${STATUS_NAMES[d.from]} to ${STATUS_NAMES[d.to]}`;
    case "aborted": return `${who} aborted it: '${d.reason}'`;
    case "restarted": return `${who} restarted it in ${STATUS_NAMES[d.to]}`;
    case "double": return `${who} marked it as a double of ${d.title}`;
    case "not_double": return `${who} said it's not a double after all`;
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
    case "feedback_added": return `${who} gave feedback (${KINDS[d.kind] || d.kind})`;
    case "feedback_done": return `${who} marked ${nameOf(d.author)}'s feedback as done`;
    case "feedback_reopened": return `${who} reopened ${nameOf(d.author)}'s feedback`;
    case "usage": return `${who} updated usage: ${d.sessions} sessions, ${d.period}`;
    default: return `${who} changed something`;
  }
}

// ---------- images ----------
// Screenshots arrive as data URLs the browser already shrank. Look at the bytes, not the claimed type,
// so an SVG or HTML file can't pass as a picture.
export const MAX_IMAGES = 4;
export const MAX_IMAGE_CHARS = 220_000;
export function imageBytes(dataUrl) {
  const m = /^data:image\/(png|jpeg);base64,([A-Za-z0-9+/=]+)$/.exec(String(dataUrl || ""));
  if (!m) return null;
  const buf = Buffer.from(m[2], "base64");
  const png = buf.length > 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  const jpeg = buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
  if (m[1] === "png" ? !png : !jpeg) return null;
  return { type: `image/${m[1]}`, buf };
}
export function cleanImages(raw) {
  const list = [].concat(raw ?? []).filter((s) => typeof s === "string" && s);
  if (list.length > MAX_IMAGES) throw new Error(`${MAX_IMAGES} images at most.`);
  for (const s of list) {
    if (s.length > MAX_IMAGE_CHARS) throw new Error("One of the images is too big.");
    if (!imageBytes(s)) throw new Error("Only PNG and JPG images can be added.");
  }
  return list;
}
