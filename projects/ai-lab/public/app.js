// AI Lab front end. Plain browser code, no build step.
const BASE = window.BASE;
const DAY = 86400000;
const PHASES = [
  { key: "experiment", name: "Experiment", sub: "First versions, one owner and a few helpers" },
  { key: "beta", name: "Beta", sub: "Everyone can test; feedback is collected" },
  { key: "live", name: "Live", sub: "Part of how we work" },
  { key: "stopped", name: "Stopped", sub: "Stopped on purpose, with a reason" },
];
const EMPTY_COL = { experiment: "Nothing in Experiment.", beta: "When an experiment works for its owner, it moves here for testing.", live: "Finished tools appear here.", stopped: "Nothing is stopped." };

// ---------- tiny helpers ----------
export function h(tag, attrs, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === false || v == null) continue;
    if (k === "class") el.className = v;
    else if (k === "text") el.textContent = v;
    else if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
    else if (k === "value") el.value = v;
    else el.setAttribute(k, v === true ? "" : v);
  }
  for (const kid of kids.flat()) if (kid != null && kid !== false) el.append(kid.nodeType ? kid : document.createTextNode(kid));
  return el;
}
const svg = (d, size = 16) => { const s = document.createElementNS("http://www.w3.org/2000/svg", "svg"); s.setAttribute("width", size); s.setAttribute("height", size); s.setAttribute("viewBox", "0 0 24 24"); s.setAttribute("fill", "none"); s.setAttribute("stroke", "currentColor"); s.setAttribute("stroke-width", "2"); s.setAttribute("stroke-linecap", "round"); s.innerHTML = d; return s; };
const iconSearch = () => svg('<circle cx="11" cy="11" r="7"/><path d="m21 21-4.3-4.3"/>');
const iconX = () => svg('<path d="M18 6 6 18M6 6l12 12"/>', 12);
const iconDown = () => svg('<path d="m6 9 6 6 6-6"/>', 14);
export function toast(msg) { const t = document.getElementById("toast"); t.textContent = msg; t.classList.add("show"); clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove("show"), 2600); }
export async function api(path, method = "GET", body) {
  const r = await fetch(`${BASE}/api${path}`, { method, headers: method === "GET" ? {} : { "content-type": "application/json" }, body: method === "GET" ? undefined : JSON.stringify(body || {}) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) { const e = new Error(j.error || "Couldn't save. Try again."); e.status = r.status; throw e; }
  return j;
}
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export const fmtDate = (ms, now) => { const d = new Date(ms); return `${d.getDate()} ${MONTHS[d.getMonth()]}${d.getFullYear() !== new Date(now).getFullYear() ? " " + d.getFullYear() : ""}`; };
export const daysSince = (ms, now) => Math.max(0, Math.floor((now - ms) / DAY));
export const ago = (ms, now) => { const d = daysSince(ms, now); return d === 0 ? "today" : d === 1 ? "yesterday" : `${d} days ago`; };
export const initials = (name) => { const w = String(name || "?").split(/\s+/).filter(Boolean); return ((w[0]?.[0] || "?") + (w.length > 1 ? w[w.length - 1][0] : "")).toUpperCase(); };

import { projectPanel, stopDialog } from "./project.js";
import { openProjectForm } from "./form.js";
import { projectsView } from "./projects.js";
import { mySettingsView, applyTheme } from "./mysettings.js";
import { adminSettingsView } from "./adminsettings.js";
import { searchBox, bellButton, rocketButton, activityView } from "./topbar.js";

// ---------- state ----------
export const S = { data: null, loading: true, error: false, route: null, filters: emptyFilters(), showStopped: false, mobilePhase: "experiment", filtersOpen: false };
function emptyFilters() { return { q: "", division: [], area: [], unit: [], tool: [], phase: [], mine: false }; }
export const listName = (id) => S.data?.lists.find((l) => l.id === id)?.name || id;
export const listOf = (kind) => (S.data?.lists || []).filter((l) => l.kind === kind).sort((a, b) => a.order - b.order || a.name.localeCompare(b.name));

export async function load() {
  S.error = false;
  try { S.data = await api("/bootstrap"); } catch { S.error = true; }
  S.loading = false; render();
}

// ---------- routing ----------
const parse = () => {
  const p = location.pathname.slice(BASE.length) || "/";
  let m;
  if (p === "/" || p === "") return { name: "projects" };
  if (p === "/lab") return { name: "lab" };
  if ((m = p.match(/^\/p\/([\w-]+)\/?$/))) return { name: "project", id: m[1] };
  if (p === "/settings") return { name: "settings" };
  if (p === "/me") return { name: "me" };
  if (p === "/activity") return { name: "activity" };
  return { name: "lab" };
};
export function go(path) { history.pushState({}, "", BASE + path); S.route = parse(); render(); window.scrollTo(0, 0); }
window.addEventListener("popstate", () => { S.route = parse(); render(); });
document.addEventListener("click", (e) => {
  const a = e.target.closest("a[data-nav]");
  if (a && !e.metaKey && !e.ctrlKey && !e.shiftKey) { e.preventDefault(); go(a.getAttribute("data-nav")); }
});

// ---------- shell ----------
const LAB = "https://lab.travelbase.eu";
// one small dropdown: a button and a menu that closes on outside click or Escape
let openMenu = null;
document.addEventListener("click", (e) => { if (openMenu && !openMenu.wrap.contains(e.target)) { openMenu.menu.hidden = true; openMenu.btn.setAttribute("aria-expanded", "false"); openMenu = null; } });
document.addEventListener("keydown", (e) => { if (e.key === "Escape" && openMenu) { openMenu.menu.hidden = true; openMenu.btn.setAttribute("aria-expanded", "false"); openMenu.btn.focus(); openMenu = null; } });
function dropdown(btnAttrs, btnKids, menuKids, cls = "") {
  const menu = h("div", { class: "hmenu " + cls, role: "menu", hidden: true }, menuKids);
  const btn = h("button", { type: "button", "aria-haspopup": "menu", "aria-expanded": "false", ...btnAttrs, onclick: (e) => {
    e.stopPropagation(); const willOpen = menu.hidden;
    if (openMenu) { openMenu.menu.hidden = true; openMenu.btn.setAttribute("aria-expanded", "false"); openMenu = null; }
    if (willOpen) { menu.hidden = false; btn.setAttribute("aria-expanded", "true"); openMenu = { wrap, menu, btn }; }
  } }, btnKids);
  const wrap = h("div", { class: "hdrop" }, btn, menu);
  return wrap;
}
function header() {
  const me = S.data?.me, r = S.route.name;
  const tab = (path, label, name) => h("a", { href: BASE + path, "data-nav": path, "aria-current": r === name || (name === "lab" && r === "project") ? "page" : false, text: label });
  const out = (path, label) => h("a", { href: LAB + path, text: label + " ↗", title: "Opens in the Travelbase Lab" });
  const item = (path, label) => h("a", { role: "menuitem", href: LAB + path, text: label });
  const who = me ? dropdown({ class: "whobtn", "aria-label": "Account menu" }, [h("span", { class: "avatar", text: initials(me.name).slice(0, 1) })],
    [h("div", { class: "hmenu-id" }, h("b", { text: me.name }), h("span", { class: "muted small", text: me.email })),
      item("/me", "Profile"),
      h("a", { role: "menuitem", href: BASE + "/me", "data-nav": "/me", text: "My settings" }),
      me.isAdmin ? h("a", { role: "menuitem", href: BASE + "/settings", "data-nav": "/settings", text: "Lab admin settings" }) : null,
      h("a", { role: "menuitem", href: LAB + "/__auth/logout", text: "Sign out" })], "right") : null;
  return h("div", { class: "heads" },
    h("header", { class: "topbar" }, h("div", { class: "in" },
      h("a", { class: "labcrumb", href: LAB + "/", title: "Back to the Travelbase Lab" }, h("img", { class: "lg-l", src: BASE + "/logo-light.png", alt: "Travelbase Lab" }), h("img", { class: "lg-d", src: BASE + "/logo-dark.png", alt: "" })), h("span", { class: "sep", "aria-hidden": "true" }),
      h("a", { class: "brand", href: BASE + "/lab", "data-nav": "/lab" }, h("span", { class: "mark" }), h("span", { class: "bname" }, h("b", { text: "AI Lab" }))),
      searchBox(),
      h("nav", { class: "tabs-nav", "aria-label": "AI Lab" }, tab("/", "The Lab", "projects"), tab("/lab", "Board", "lab"), tab("/activity", "Activity", "activity"), out("/start", "Start here"), out("/reviews", "Reviews")),
      h("div", { class: "who" }, me ? bellButton() : null, me ? rocketButton() : null, who))));
}

// ---------- The Lab board ----------
const textOf = (p) => [p.title, p.oneLiner, p.owner.name, ...p.team.map((t) => t.name), ...p.aiTools.map(listName), ...p.businessUnits.map(listName), listName(p.division), listName(p.area)].join(" ").toLowerCase();
function visible(p) {
  const f = S.filters, me = S.data.me.email;
  if (f.q && !textOf(p).includes(f.q.toLowerCase())) return false;
  if (f.division.length && !f.division.includes(p.division)) return false;
  if (f.area.length && !f.area.includes(p.area)) return false;
  if (f.unit.length && !p.businessUnits.some((u) => f.unit.includes(u))) return false;
  if (f.tool.length && !p.aiTools.some((u) => f.tool.includes(u))) return false;
  if (f.phase.length && !f.phase.includes(p.phase)) return false;
  if (f.mine && !(p.myRole || p.createdBy === me)) return false;
  return true;
}
const anyFilter = () => { const f = S.filters; return f.q || f.division.length || f.area.length || f.unit.length || f.tool.length || f.phase.length || f.mine; };

function multiSelect(label, kind, options) {
  const sel = S.filters[kind];
  const wrap = h("div", { class: "ms" });
  const menu = h("div", { class: "menu", hidden: true });
  const btn = h("button", { class: "btn", type: "button", "aria-haspopup": "true", onclick: (e) => { e.stopPropagation(); document.querySelectorAll(".ms .menu").forEach((m) => m !== menu && (m.hidden = true)); menu.hidden = !menu.hidden; } }, label, iconDown());
  if (!options.length) menu.append(h("div", { class: "none", text: "Nothing to choose yet." }));
  for (const o of options) {
    menu.append(h("label", {}, h("input", { type: "checkbox", checked: sel.includes(o.id), onchange: (e) => {
      const s = S.filters[kind]; e.target.checked ? s.push(o.id) : s.splice(s.indexOf(o.id), 1);
      if (kind === "division") S.filters.area = S.filters.area.filter((a) => !S.filters.division.length || S.filters.division.includes(S.data.lists.find((l) => l.id === a)?.divisionId));
      keepOpen = kind; render();
    } }), o.name));
  }
  menu.addEventListener("click", (e) => e.stopPropagation());
  if (keepOpen === kind) menu.hidden = false;
  wrap.append(btn, menu);
  return wrap;
}
let keepOpen = null;
document.addEventListener("click", () => document.querySelectorAll(".pmenu").forEach((m) => (m.hidden = true)));
document.addEventListener("click", () => document.querySelectorAll(".ms .menu").forEach((m) => (m.hidden = true)));

function toolbar() {
  const f = S.filters, d = S.data;
  const areas = listOf("area").filter((a) => a.active && (!f.division.length || f.division.includes(a.divisionId)))
    .map((a) => ({ ...a, name: f.division.length === 1 ? a.name : `${listName(a.divisionId)} · ${a.name}` }));
  const used = (kind, key) => (id) => d.projects.some((p) => (Array.isArray(p[key]) ? p[key].includes(id) : p[key] === id));
  const act = (kind, key) => listOf(kind).filter((l) => l.active || used(kind, key)(l.id));
  const chips = [];
  const chipFor = (kind, label, nameFn) => f[kind].forEach((id) => chips.push(h("span", { class: "chip" }, `${label}: ${nameFn(id)}`, h("button", { type: "button", "aria-label": "Remove filter", onclick: () => { f[kind].splice(f[kind].indexOf(id), 1); render(); } }, iconX()))));
  chipFor("division", "Division", listName); chipFor("area", "Area", listName); chipFor("unit", "Business unit", listName); chipFor("tool", "AI tool", listName);
  chipFor("phase", "Phase", (k) => PHASES.find((p) => p.key === k).name);
  const groupOpen = S.filtersOpen ? " open" : "";
  const q = h("input", { type: "search", placeholder: "Search projects", "aria-label": "Search projects", value: f.q, oninput: (e) => { f.q = e.target.value; keepSearch = true; renderBoardOnly(); } });
  return h("div", {},
    h("div", { class: "toolbar" },
      h("label", { class: "search" }, iconSearch(), q),
      h("button", { class: "btn filters-btn", type: "button", onclick: () => { S.filtersOpen = !S.filtersOpen; render(); } }, "Filters", iconDown()),
      h("div", { class: "filter-group" + groupOpen },
        multiSelect("Division", "division", act("division", "division")),
        multiSelect("Area", "area", areas),
        multiSelect("Business unit", "unit", act("unit", "businessUnits")),
        multiSelect("AI tool", "tool", act("tool", "aiTools")),
        h("button", { class: "toggle", type: "button", "aria-pressed": String(f.mine), onclick: () => { f.mine = !f.mine; render(); } }, "Only mine"),
        anyFilter() ? h("button", { class: "linkbtn", type: "button", onclick: () => { S.filters = emptyFilters(); render(); } }, "Clear all") : null)),
    chips.length ? h("div", { class: "toolbar" }, chips) : null);
}
let keepSearch = false;

function invitationsBanner() {
  const inv = S.data.invitations;
  if (!inv.length) return null;
  const answer = async (i, what) => { try { await api(`/invitations/${i.id}/${what}`, "POST"); toast(what === "accept" ? `You joined ${i.projectTitle}` : "Invitation declined"); await load(); } catch (e) { toast(e.message); } };
  return h("div", { class: "banner" }, inv.map((i) => h("div", { class: "line" },
    h("span", {}, `${i.by.name.split(" ")[0]} invited you to join `, h("b", { text: i.projectTitle }), ` as ${i.role}.`),
    h("button", { class: "btn sm", type: "button", onclick: () => answer(i, "accept") }, "Accept"),
    h("button", { class: "btn sm ghost", type: "button", onclick: () => answer(i, "decline") }, "Decline"))));
}

function card(p) {
  const now = S.data.now, quiet = daysSince(p.lastActivityAt, now);
  const where = [listName(p.division), listName(p.area)].join(" · ");
  const units = p.businessUnits.map(listName);
  const el = h("a", { class: "card" + (p.canManage ? " movable" : ""), href: `${BASE}/p/${p.id}`, "data-nav": `/p/${p.id}`, draggable: p.canManage ? "true" : "false" },
    p.hasLogo ? h("div", { class: "card-title" }, h("img", { class: "card-logo", src: `${BASE}/api/projects/${p.id}/logo?v=${p.logoV}`, alt: "" }), h("h3", { text: p.title })) : h("h3", { text: p.title }),
    p.phase === "stopped" ? h("p", { class: "reason", text: p.stopReason || "Stopped" }) : h("p", { class: "one", text: p.oneLiner }),
    p.aiTools.length ? h("div", { class: "chips" }, p.aiTools.map((t) => h("span", { class: "pill ai", text: listName(t) }))) : null,
    h("div", { class: "where", text: where }),
    units.length ? h("div", { class: "chips" }, units.map((u) => h("span", { class: "pill", text: u }))) : null,
    h("div", { class: "meta" },
      h("span", { class: "faces", title: p.team.map((t) => t.name).join(", ") }, p.team.slice(0, 5).map((t, i) => h("span", { class: "face" + (i === 0 ? " owner" : ""), text: initials(t.name) }))),
      h("span", { class: "small", text: `${p.feedback.total} feedback${p.feedback.total ? ` · ${p.feedback.open} open` : ""}` })),
    quiet >= 30 ? h("div", { class: "small stale", text: `No activity for ${quiet} days` }) : h("div", { class: "small", text: `Last activity ${ago(p.lastActivityAt, now)}` }),
    p.joinRequestCount ? h("div", { class: "small", text: `${p.joinRequestCount} join request${p.joinRequestCount > 1 ? "s" : ""}` }) : null,
    p.myRequestPending ? h("div", { class: "small", text: "Join request sent" }) : null);
  el.addEventListener("dragstart", (e) => {
    if (!p.canManage) { e.preventDefault(); return; }
    e.dataTransfer.setData("text/plain", p.id); e.dataTransfer.effectAllowed = "move"; el.classList.add("dragging");
    document.getElementById("board")?.classList.add("dragging-on");
  });
  el.addEventListener("dragend", () => { el.classList.remove("dragging"); document.getElementById("board")?.classList.remove("dragging-on"); document.querySelectorAll(".col.over").forEach((c) => c.classList.remove("over")); });
  return el;
}
const PHASE_ORDER = ["experiment", "beta", "live", "stopped"];
async function dropOn(id, to) {
  const p = S.data.projects.find((x) => x.id === id); if (!p || p.phase === to) return;
  const name = (k) => PHASES.find((x) => x.key === k).name;
  if (to === "stopped") { stopDialog(p, load); return; }
  if (p.phase === "stopped" && to === "live") { toast("A stopped project restarts in Experiment or Beta."); return; }
  if (PHASE_ORDER.indexOf(to) < PHASE_ORDER.indexOf(p.phase) && p.phase !== "stopped" && !confirm(`Move "${p.title}" back to ${name(to)}?`)) return;
  try { await api(`/projects/${id}/phase`, "POST", { phase: to }); toast(`${p.title} moved to ${name(to)}`); await load(); } catch (e) { toast(e.message); }
}

function boardEl() {
  const all = S.data.projects, shown = all.filter(visible);
  if (!all.length) return h("div", { class: "empty" }, "No projects yet. Building something with AI? Add it, even if it's rough.", h("div", { style: "margin-top:12px" }, newButton()));
  const phaseList = PHASES.filter((p) => S.showStopped || p.key !== "stopped" || S.filters.phase.includes("stopped"));
  const stoppedCount = shown.filter((p) => p.phase === "stopped").length;
  const showStopped = S.showStopped || S.filters.phase.includes("stopped");
  const cols = PHASES.filter((p) => p.key !== "stopped" || showStopped).map((ph) => {
    const items = shown.filter((p) => p.phase === ph.key).sort((a, b) => b.lastActivityAt - a.lastActivityAt);
    const isEmptyAll = !shown.length;
    const sec = h("section", { class: "col " + ph.key + (S.mobilePhase === ph.key ? " active" : ""), "aria-label": ph.name },
      h("div", { class: "stage", text: `Stage ${PHASES.indexOf(ph) + 1}` }),
      h("div", { class: "colhead" }, h("h2", {}, ph.name, ph.key === "live" ? h("span", { class: "livedot", title: "Live", role: "img", "aria-label": "Live" }) : null), h("span", { class: "count", text: String(items.length) })),
      h("p", { class: "colsub", text: ph.sub }),
      h("div", { class: "cards" }, items.length ? items.map(card) : [h("div", { class: "empty", text: isEmptyAll ? "No projects match these filters." : EMPTY_COL[ph.key] })]));
    sec.addEventListener("dragover", (e) => { e.preventDefault(); e.dataTransfer.dropEffect = "move"; sec.classList.add("over"); });
    sec.addEventListener("dragleave", (e) => { if (!sec.contains(e.relatedTarget)) sec.classList.remove("over"); });
    sec.addEventListener("drop", (e) => { e.preventDefault(); sec.classList.remove("over"); dropOn(e.dataTransfer.getData("text/plain"), ph.key); });
    return sec;
  });
  const tabs = h("div", { class: "phase-tabs", role: "tablist" }, PHASES.map((ph) => h("button", { type: "button", role: "tab", "aria-selected": String(S.mobilePhase === ph.key), onclick: () => { S.mobilePhase = ph.key; renderBoardOnly(); } }, `${ph.name} (${shown.filter((p) => p.phase === ph.key).length})`)));
  const board = h("div", { class: "board" + (showStopped ? " with-stopped" : "") }, cols);
  return h("div", {},
    !shown.length ? h("div", { class: "notice" }, h("span", { text: "No projects match these filters." }), h("button", { class: "btn sm", type: "button", onclick: () => { S.filters = emptyFilters(); render(); } }, "Clear all")) : null,
    tabs, board,
    !S.filters.phase.includes("stopped") ? h("div", { class: "stopped-toggle" }, h("button", { class: "btn ghost sm", type: "button", onclick: () => { S.showStopped = !S.showStopped; if (!S.showStopped && S.mobilePhase === "stopped") S.mobilePhase = "experiment"; render(); } }, S.showStopped ? "Hide stopped" : `Show stopped (${stoppedCount})`)) : null);
}
const newButton = () => h("button", { class: "btn solid", type: "button", onclick: () => openProjectForm(null) }, "+ New project");

function labView() {
  if (S.loading) {
    return h("main", { class: "page" }, h("div", { class: "pagehead" }, h("h1", { text: "Board" })),
      h("div", { class: "board" }, PHASES.slice(0, 3).map((ph) => h("section", { class: "col active " + ph.key }, h("div", { class: "stage", text: `Stage ${PHASES.indexOf(ph) + 1}` }), h("div", { class: "colhead" }, h("h2", { text: ph.name })), h("p", { class: "colsub", text: ph.sub }), h("div", { class: "cards" }, h("div", { class: "skel" }), h("div", { class: "skel" }))))));
  }
  return h("main", { class: "page" },
    h("div", { class: "pagehead" }, h("h1", { text: "Board" }), S.data ? newButton() : null),
    S.error ? h("div", { class: "notice" }, h("span", { text: "The projects couldn't be loaded. Try again." }), h("button", { class: "btn sm", type: "button", onclick: () => load() }, "Try again")) : null,
    S.data ? [invitationsBanner(), toolbar(), h("div", { id: "board" }, boardEl())] : null);
}
function renderBoardOnly() {
  const b = document.getElementById("board"); if (!b) return render();
  b.replaceChildren(boardEl());
}

// ---------- other screens (built one by one, next steps) ----------
function comingView(title, text) {
  return h("main", { class: "page" }, h("div", { class: "pagehead" }, h("div", {}, h("h1", { text: title }), h("p", { text }))));
}

window.addEventListener("ailab-rerender", () => render());
// ---------- render ----------
export function render() {
  const app = document.getElementById("app");
  const active = document.activeElement, wasSearch = active?.matches?.(".search input"), pos = wasSearch ? active.selectionStart : 0;
  const r = S.route.name;
  let main;
  if (r === "lab" || r === "project") main = labView();
  else if (r === "projects") main = projectsView();
  else if (r === "me") main = mySettingsView();
  else if (r === "activity") main = activityView();
  else main = adminSettingsView();
  const oldPanel = document.querySelector(".panel"), keepScroll = oldPanel ? oldPanel.scrollTop : 0;
  app.replaceChildren(header(), main);
  if (r === "project") { app.append(projectPanel()); const np = document.querySelector(".panel"); if (np) np.scrollTop = keepScroll; document.body.classList.add("noscroll"); } else document.body.classList.remove("noscroll");
  keepOpen = null;
  if (wasSearch) { const i = app.querySelector(".search input"); i?.focus(); i?.setSelectionRange(pos, pos); }
}

applyTheme();
S.route = parse();
render();
load();
