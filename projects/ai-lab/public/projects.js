// The Projects tab: the shop window. Live and Beta projects as logo tiles with an info card.
import { h, api, toast, S, load, listName, fmtDate } from "./app.js";
import { logoTile } from "./form.js";

const BASE = window.BASE;
let openCard = null;
const closeCard = () => { if (openCard) { openCard.classList.remove("open"); openCard = null; } };
document.addEventListener("click", (e) => { if (openCard && !openCard.contains(e.target)) closeCard(); });
document.addEventListener("keydown", (e) => { if (e.key === "Escape") closeCard(); });

const kpiLines = (p) => {
  const k = p.kpis, f = k.feedback, u = k.usage || {}, b = k.beta;
  return [
    ["Feedback resolved", f.pct === null ? "—" : `${f.pct}% (${f.done} of ${f.total})`],
    ["Usage", u.sessions != null ? `${u.sessions} sessions, ${u.period}` : "—"],
    ["Time in Beta", b.state === "in" ? `${b.days} days` : b.state === "was" ? `was ${b.days} days` : "—"],
  ];
};

function tile(p) {
  const logoSrc = p.hasLogo ? `${BASE}/api/projects/${p.id}/logo?v=${p.logoV}` : null;
  const internal = !p.mainLink;
  const logo = h("a", { class: "ptile-logo", href: internal ? `${BASE}/p/${p.id}` : p.mainLink, ...(internal ? { "data-nav": `/p/${p.id}` } : { target: "_blank", rel: "noopener noreferrer" }), "aria-label": `Open ${p.title}`,
    onclick: () => { if (!internal) api(`/projects/${p.id}/open`, "POST").catch(() => {}); } }, logoTile(p.title, logoSrc, null));
  const card = h("div", { class: "pinfo", role: "dialog", "aria-label": `About ${p.title}` },
    h("div", { class: "pinfo-head" }, h("b", { text: p.title }), h("span", { class: "pill" + (p.phase === "live" ? " live" : ""), text: p.phase === "live" ? "Live" : "Beta" })),
    h("p", { class: "pinfo-one", text: p.oneLiner }),
    p.aiTools.length ? h("div", { class: "chips" }, p.aiTools.map((t) => h("span", { class: "pill ai", text: listName(t) }))) : null,
    h("div", { class: "muted small", text: `Owner: ${p.owner.name}${p.mainLink ? "" : " · No link yet"}` }),
    h("dl", { class: "pinfo-kpis" }, kpiLines(p).flatMap(([l, v]) => [h("dt", { text: l }), h("dd", { text: v })])),
    h("a", { class: "pinfo-link", href: `${BASE}/p/${p.id}`, "data-nav": `/p/${p.id}`, text: "Open in the Lab" }),
    p.phase === "beta" ? h("div", { class: "muted small", text: "Opening it makes you a tester." }) : null);
  const wrap = h("div", { class: "ptile" });
  let timer;
  const show = () => { clearTimeout(timer); if (openCard && openCard !== wrap) closeCard(); wrap.classList.toggle("flip", wrap.getBoundingClientRect().right + 320 > window.innerWidth); wrap.classList.add("open"); openCard = wrap; };
  const hide = () => { timer = setTimeout(() => { if (openCard === wrap) closeCard(); }, 150); };
  const info = h("button", { class: "ptile-i", type: "button", "aria-label": `About ${p.title}`, "aria-haspopup": "dialog", onclick: (e) => { e.stopPropagation(); wrap.classList.contains("open") ? closeCard() : show(); } }, "i");
  if (matchMedia("(hover: hover)").matches) { info.addEventListener("mouseenter", show); info.addEventListener("mouseleave", hide); card.addEventListener("mouseenter", () => clearTimeout(timer)); card.addEventListener("mouseleave", hide); }
  wrap.append(logo, info, h("div", { class: "ptile-title", text: p.title }), card);
  return wrap;
}

function section(title, items, empty) {
  return h("section", { class: "psect" }, h("h2", {}, title, h("span", { class: "count", text: String(items.length) })),
    items.length ? h("div", { class: "pgridtiles" }, items.map(tile)) : h("p", { class: "muted", text: empty }));
}

export function projectsView() {
  const head = h("div", { class: "pagehead" }, h("div", {}, h("h1", { text: "The Lab" }), h("p", { text: "AI tools built at Travelbase. Live tools are ready to use; Beta tools are looking for testers." })));
  if (S.error && !S.data) return h("main", { class: "page" }, head, h("div", { class: "notice" }, h("span", { text: "The projects couldn't be loaded. Try again." }), h("button", { class: "btn sm", type: "button", onclick: () => load() }, "Try again")));
  if (!S.data) return h("main", { class: "page" }, head, ["Live", "Beta"].map((t) => h("section", { class: "psect" }, h("h2", { text: t }), h("div", { class: "pgridtiles" }, Array.from({ length: 6 }, () => h("div", { class: "skel", style: "height:120px" }))))));
  const all = S.data.projects, live = all.filter((p) => p.phase === "live").sort((a, b) => b.phaseSince - a.phaseSince), beta = all.filter((p) => p.phase === "beta").sort((a, b) => b.lastActivityAt - a.lastActivityAt);
  return h("main", { class: "page" }, head,
    section("Live", live, "Nothing is Live yet. Projects land here when their owner moves them to Live."),
    h("section", { class: "psect" }, h("h2", {}, "Beta", h("span", { class: "count", text: String(beta.length) })),
      beta.length ? h("div", { class: "pgridtiles" }, beta.map(tile)) : h("p", { class: "muted" }, "No projects in Beta right now. See what's being built in ", h("a", { href: `${BASE}/lab`, "data-nav": "/lab", text: "The Lab" }), ".")));
}
