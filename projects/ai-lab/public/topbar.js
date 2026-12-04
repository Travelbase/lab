// Top bar parts: search (⌘K), the bell, and the Activity view.
import { h, api, go, S, ago, fmtDate } from "./app.js";

const redraw = () => window.dispatchEvent(new Event("ailab-rerender"));
const SEEN = "ailab-bell-seen";

// ---------- search ----------
export function searchBox() {
  const input = h("input", { type: "search", placeholder: "Search projects, notes, people", "aria-label": "Search", autocomplete: "off" });
  const panel = h("div", { class: "spanel", role: "listbox", hidden: true });
  const kbd = h("span", { class: "kbd", "aria-hidden": "true", text: /Mac|iPhone|iPad/.test(navigator.platform) ? "⌘K" : "Ctrl K" });
  let timer = 0, seq = 0;
  const close = () => { panel.hidden = true; };
  const open = (path) => { close(); input.value = ""; input.blur(); go(path); };
  const item = (title, sub, path, tag) => h("a", { class: "sitem", role: "option", href: BASE_() + path, "data-nav": path, onclick: () => { close(); input.value = ""; } },
    h("div", { class: "st" }, h("b", { text: title }), tag ? h("span", { class: "stag", text: tag }) : null), sub ? h("div", { class: "muted small", text: sub }) : null);
  const draw = (r, q) => {
    const rows = [];
    const grp = (t, els) => { if (els.length) rows.push(h("div", { class: "sgroup", text: t }), ...els); };
    grp("Projects", r.projects.map((p) => item(p.title, p.oneLiner, `/p/${p.id}`, p.phase)));
    grp("Notes & feedback", r.texts.map((t) => item(t.projectTitle, `…${t.snippet}…`, `/p/${t.projectId}`, t.kind)));
    grp("People", r.people.map((p) => item(p.name, p.projects.map((x) => x.title).join(" · ") || p.email, p.projects[0] ? `/p/${p.projects[0].id}` : "/", "")));
    panel.replaceChildren(...(rows.length ? rows : [h("div", { class: "sempty", text: `Nothing found for “${q}”.` })])); panel.hidden = false;
  };
  input.addEventListener("input", () => {
    clearTimeout(timer); const q = input.value.trim();
    if (q.length < 2) { close(); return; }
    timer = setTimeout(async () => { const my = ++seq; try { const r = await api(`/search?q=${encodeURIComponent(q)}`); if (my === seq) draw(r, q); } catch { /* ignore */ } }, 180);
  });
  input.addEventListener("keydown", (e) => { if (e.key === "Escape") { close(); input.blur(); } if (e.key === "Enter") panel.querySelector("a")?.click(); });
  input.addEventListener("focus", () => { if (input.value.trim().length >= 2 && panel.children.length) panel.hidden = false; });
  document.addEventListener("mousedown", (e) => { if (!wrap.contains(e.target)) close(); });
  const wrap = h("div", { class: "searchbox" }, h("span", { class: "sicon", "aria-hidden": "true", text: "⌕" }), input, kbd, panel);
  return wrap;
}
const BASE_ = () => window.BASE;
if (!window.__ailabKeys) { window.__ailabKeys = true; document.addEventListener("keydown", (e) => { if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") { const i = document.querySelector(".searchbox input"); if (i) { e.preventDefault(); i.focus(); i.select(); } } }); }

// ---------- bell (everything for me) and rocket (milestones) ----------
const ICONS = {
  bell: '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/></svg>',
  rocket: '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4.5 16.5c-1.5 1.26-2 5-2 5s3.74-.5 5-2c.71-.84.7-2.13-.09-2.91a2.18 2.18 0 0 0-2.91-.09z"/><path d="m12 15-3-3a22 22 0 0 1 2-3.95A12.88 12.88 0 0 1 22 2c0 2.72-.78 7.5-6 11a22.35 22.35 0 0 1-4 2z"/><path d="M9 12H4s.55-3.03 2-4c1.62-1.08 5 0 5 0"/><path d="M12 15v5s3.03-.55 4-2c1.08-1.62 0-5 0-5"/></svg>',
};
const feeds = {};
function iconMenu({ key, icon, label, emptyText, title, url, seenKey, always, color }) {
  const f = feeds[key] ||= { items: [], at: 0, loading: false };
  if (!f.loading && Date.now() - f.at > 20000) { f.loading = true; api(url).then((r) => { f.items = r; f.at = Date.now(); }).catch(() => {}).finally(() => { f.loading = false; redraw(); }); }
  const seen = Number(localStorage.getItem(seenKey) || 0);
  const n = f.items.filter((i) => (always && always.includes(i.kind)) || i.at > seen).length;
  const panel = h("div", { class: "hmenu right bellpanel", role: "menu", hidden: true });
  const draw = () => panel.replaceChildren(h("div", { class: "hmenu-id" }, h("b", { text: title })),
    ...(f.items.length ? f.items.slice(0, 12).map((i) => h("a", { role: "menuitem", href: window.BASE + `/p/${i.projectId}`, "data-nav": `/p/${i.projectId}`, onclick: () => { panel.hidden = true; } }, h("span", { text: i.text }), h("span", { class: "muted small", text: ago(i.at, S.data?.now || Date.now()) }))) : [h("div", { class: "sempty", text: emptyText })]));
  const badge = h("span", { class: "badge " + color, text: n > 9 ? "9+" : String(n) });
  const btn = h("button", { class: "roundbtn", type: "button", "aria-label": n ? `${label}: ${n} new` : label, "aria-haspopup": "menu", onclick: (e) => {
    e.stopPropagation(); const willOpen = panel.hidden; document.querySelectorAll(".bellpanel").forEach((p) => { p.hidden = true; });
    if (willOpen) { draw(); localStorage.setItem(seenKey, String(Date.now())); badge.remove(); } panel.hidden = !willOpen;
  } });
  btn.innerHTML = ICONS[icon]; if (n) btn.append(badge);
  document.addEventListener("click", (e) => { if (!wrap.contains(e.target)) panel.hidden = true; });
  const wrap = h("div", { class: "hdrop" }, btn, panel);
  return wrap;
}
export const bellButton = () => iconMenu({ key: "bell", icon: "bell", label: "Notifications", title: "For you", emptyText: "Nothing new.", url: "/bell", seenKey: SEEN, always: ["invite", "request"], color: "red" });
export const rocketButton = () => iconMenu({ key: "miles", icon: "rocket", label: "Milestones", title: "Milestones", emptyText: "No milestones yet.", url: "/milestones", seenKey: "ailab-miles-seen", color: "blue" });

// ---------- Activity ----------
let feed = null, failed = false, loadingFeed = false;
async function loadFeed() { if (loadingFeed) return; loadingFeed = true; failed = false; try { feed = await api("/activity"); } catch { failed = true; } loadingFeed = false; redraw(); }
export function activityView() {
  if (!feed && !loadingFeed && !failed) loadFeed();
  const now = S.data?.now || Date.now();
  let body;
  if (failed) body = h("div", { class: "notice" }, h("span", { text: "The activity couldn't be loaded." }), h("button", { class: "btn sm", type: "button", onclick: () => { failed = false; loadFeed(); redraw(); } }, "Try again"));
  else if (!feed) body = h("div", { class: "skel", style: "height:200px" });
  else if (!feed.length) body = h("div", { class: "notice soft", text: "No activity yet." });
  else {
    const rel = (at) => { const m = Math.max(0, Math.round((now - at) / 60000)); if (m < 1) return "just now"; if (m < 60) return `${m} minute${m === 1 ? "" : "s"} ago`; const hr = Math.round(m / 60); if (hr < 24) return `about ${hr} hour${hr === 1 ? "" : "s"} ago`; const d = Math.round(hr / 24); return d === 1 ? "yesterday" : `${d} days ago`; };
    body = h("ul", { class: "actfeed" }, feed.map((e) => {
      const rest = e.line.startsWith(e.by + " ") ? e.line.slice(e.by.length + 1) : e.line;
      return h("li", {}, h("span", { class: "af-main" }, h("a", { class: "af-proj", href: window.BASE + `/p/${e.projectId}`, "data-nav": `/p/${e.projectId}`, text: e.projectTitle }),
        h("span", { class: "af-who", text: e.line.startsWith(e.by + " ") ? e.by : "" }), h("span", { class: "af-what", text: rest })), h("span", { class: "af-time", text: rel(e.at) }));
    }));
  }
  return h("main", { class: "page" }, h("div", { class: "pagehead" }, h("div", {}, h("h1", { text: "Activity" }), h("p", { text: "What happened on all projects, newest first." }))), body);
}
