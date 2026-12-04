// Project page: a wide panel over The Lab board, with its own web address.
import { h, api, toast, go, S, load, render, listName, fmtDate, ago, daysSince, initials } from "./app.js";

import { openProjectForm, logoTile, saveLogo } from "./form.js";
const BASE = window.BASE;
const PHASE_NAME = { experiment: "Experiment", beta: "Beta", live: "Live", stopped: "Stopped" };
const KIND_NAME = { improve: "Improve", issue: "Issue", idea: "Suggestion" };
const KIND_HINT = { improve: "Minor changes so we can optimise the workflow", issue: "Bugs and things that don't work", idea: "Ideas and other features to add" };

// ---------- shared bits ----------
export function modal(title, body, { wide } = {}) {
  const back = h("div", { class: "modal-back" });
  const close = () => back.remove();
  back.addEventListener("mousedown", (e) => { if (e.target === back) close(); });
  back.addEventListener("keydown", (e) => { if (e.key === "Escape") { e.stopPropagation(); close(); } });
  back.append(h("div", { class: "modal" + (wide ? " wide" : ""), role: "dialog", "aria-modal": "true", "aria-label": title },
    h("div", { class: "modal-head" }, h("h2", { text: title }), h("button", { class: "x", type: "button", "aria-label": "Close", onclick: close }, "×")),
    body(close)));
  document.body.append(back);
  back.querySelector("input,textarea,select,button.btn")?.focus();
  return close;
}
export const linkify = (text) => {
  const out = []; let last = 0;
  for (const m of String(text).matchAll(/https?:\/\/[^\s<>"]+/g)) {
    out.push(text.slice(last, m.index)); out.push(h("a", { href: m[0], target: "_blank", rel: "noopener noreferrer", text: m[0] })); last = m.index + m[0].length;
  }
  out.push(text.slice(last)); return out;
};
const ico = (d) => { const e = document.createElementNS("http://www.w3.org/2000/svg", "svg"); e.setAttribute("width", 16); e.setAttribute("height", 16); e.setAttribute("viewBox", "0 0 24 24"); e.setAttribute("fill", "none"); e.setAttribute("stroke", "currentColor"); e.setAttribute("stroke-width", "2"); e.setAttribute("stroke-linecap", "round"); e.setAttribute("stroke-linejoin", "round"); e.innerHTML = d; return e; };
const iconCheck = () => ico('<circle cx="12" cy="12" r="9"/><path d="m8 12 3 3 5-6"/>');
const iconUndo = () => ico('<path d="M9 14 4 9l5-5"/><path d="M4 9h10a6 6 0 0 1 0 12h-3"/>');
const iconClip = () => ico('<path d="m21.4 11.1-9.2 9.2a6 6 0 0 1-8.5-8.5l9.2-9.2a4 4 0 0 1 5.7 5.7l-9.2 9.2a2 2 0 0 1-2.8-2.8l8.5-8.5"/>');
const iconLink = () => ico('<path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7"/><path d="M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7"/>');
async function shareLink() { try { await navigator.clipboard.writeText(location.href); toast("Link copied"); } catch { toast("Copy this address from the browser bar."); } }
function attachDialog(p) {
  modal("Attach a link", (close) => {
    const url = h("input", { class: "input", type: "url", placeholder: "https://…  (Drive, Notion, artifact, doc)", "aria-label": "Link" });
    const go1 = async () => {
      const u = url.value.trim(); if (!u) return;
      try {
        await api(`/projects/${p.id}`, "PUT", { title: p.title, oneLiner: p.oneLiner, explanation: p.explanation || "", division: p.division, area: p.area, businessUnits: p.businessUnits, aiTools: p.aiTools, logo: "keep", mainLink: p.mainLink || "", otherLinks: [...p.otherLinks, u].join("\n") });
        close(); toast("Link attached"); await refresh();
      } catch (e) { toast(e.message); }
    };
    url.addEventListener("keydown", (e) => { if (e.key === "Enter") go1(); });
    setTimeout(() => url.focus(), 30);
    return h("div", { class: "modal-body" }, h("p", { class: "muted small", text: "Files aren't stored in the AI Lab. Put the file where your team already keeps it and attach its link here. It shows under About." }), url,
      h("div", { class: "modal-foot" }, h("button", { class: "btn", type: "button", onclick: close }, "Cancel"), h("button", { class: "btn primary", type: "button", onclick: go1 }, "Attach")));
  });
}
const iconImage = () => ico('<rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="9" cy="9" r="2"/><path d="m21 15-3.1-3.1a2 2 0 0 0-2.8 0L6 21"/>');
const iconArchive = () => ico('<rect x="3" y="4" width="18" height="4" rx="1"/><path d="M5 8v11a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V8M10 12h4"/>');
const iconTrash = () => ico('<path d="M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14M10 11v5M14 11v5"/>');
const safe = (u) => /^https?:\/\//i.test(u) ? u : "#";
const personChip = (p, extra) => h("span", { class: "person" }, h("span", { class: "face", text: initials(p.name) }), p.name, extra);
const phaseBadge = (ph) => h("span", { class: "pill" + (ph === "live" ? " live" : ""), text: PHASE_NAME[ph] });

export async function refresh() { await Promise.all([load(), loadDetail(S.route.id)]); }
export async function loadDetail(id) {
  S.detailId = id; S.detailState = "loading";
  try { S.detail = await api(`/projects/${id}`); S.detailState = "ok"; }
  catch (e) { S.detail = null; S.detailState = e.status === 404 ? "gone" : "error"; }
  if (S.route.name === "project" && S.route.id === id) render();
}
async function act(fn, ok) {
  try { await fn(); if (ok) toast(ok); await refresh(); } catch (e) { toast(e.message || "Couldn't save. Try again."); }
}

// ---------- sections ----------
export function stopDialog(p, after) {
  modal("Stop this project", (close) => {
    const t = h("textarea", { rows: 2, maxlength: 200, placeholder: "e.g. Replaced by the new budget sheet in Amigo" });
    const err = h("div", { class: "err" });
    return h("div", { class: "modal-body" }, h("p", { class: "muted", text: "Why are you stopping it? One line is enough. Stopping is allowed." }), t, err,
      h("div", { class: "modal-foot" }, h("button", { class: "btn", type: "button", onclick: close }, "Cancel"),
        h("button", { class: "btn solid", type: "button", onclick: async () => {
          if (!t.value.trim()) { err.textContent = "Tell us why in one line."; return; }
          try { await api(`/projects/${p.id}/phase`, "POST", { phase: "stopped", reason: t.value }); close(); toast("Project stopped"); await (after ? after() : refresh()); } catch (e) { err.textContent = e.message; }
        } }, "Stop project")));
  });
}
function phaseBar(p) {
  const move = (to, label, solid) => h("button", { class: "btn sm" + (solid ? " solid" : ""), type: "button", onclick: () => act(() => api(`/projects/${p.id}/phase`, "POST", { phase: to }), `Moved to ${PHASE_NAME[to]}`) }, label);
  const stop = h("button", { class: "btn sm", type: "button", onclick: () => stopDialog(p) }, "Stop project");
  const btns = !p.canManage ? [] : { experiment: [move("beta", "Move to Beta", true), stop], beta: [move("live", "Move to Live", true), stop], live: [stop], stopped: [move("experiment", "Restart in Experiment"), move("beta", "Restart in Beta")] }[p.phase];
  const prev = p.canManage ? { beta: "experiment", live: "beta" }[p.phase] : null;
  const back = prev ? h("button", { class: "linkbtn back", type: "button", onclick: () => { if (confirm(`Move back to ${PHASE_NAME[prev]}?`)) act(() => api(`/projects/${p.id}/phase`, "POST", { phase: prev }), `Moved back to ${PHASE_NAME[prev]}`); } }, `Move back to ${PHASE_NAME[prev]}`) : null;
  const body = p.phase === "stopped"
    ? h("div", { class: "reason-box" }, h("div", { class: "lbl", text: "Why it was stopped" }), h("p", { text: p.stopReason || "No reason given." }))
    : h("details", { class: "fold", open: S.checkOpen ? true : false, ontoggle: (e) => { S.checkOpen = e.target.open; } },
      h("summary", {}, h("span", { class: "lbl", text: `${PHASE_NAME[p.phase]} checklist` }), h("span", { class: "muted small", text: ` · ${(p.checklist || []).filter((c) => c.checked).length} of ${(p.checklist || []).length} ticked` })),
      h("ul", { class: "checks" }, (p.checklist || []).map((c) => h("li", {}, h("label", { class: c.checked ? "on" : "" },
        h("input", { type: "checkbox", checked: c.checked, disabled: !p.canManage || c.auto, onchange: (e) => act(() => api(`/projects/${p.id}/checklist`, "PUT", { index: c.index, checked: e.target.checked })) }),
        h("span", { text: c.text }), c.auto ? h("span", { class: "muted small", text: " (ticks itself)" }) : null)))));
  return h("section", { class: "phasebar" }, h("div", { class: "pb-main" }, p.phase === "stopped" ? h("div", { class: "lbl", text: "Stopped" }) : null, body), btns.length ? h("div", { class: "pb-btns" }, btns, back) : null);
}
function usageDialog(p) {
  modal("Update usage", (close) => {
    const s = h("input", { type: "number", min: 0, value: p.usage?.sessions ?? "" });
    const per = h("input", { type: "text", value: p.usage?.period || "last 30 days", maxlength: 60 });
    const note = h("input", { type: "text", value: p.usage?.note || "", maxlength: 200, placeholder: "Optional" });
    const err = h("div", { class: "err" });
    return h("div", { class: "modal-body" },
      h("label", { class: "field" }, "Sessions", s), h("label", { class: "field" }, "Period", per), h("label", { class: "field" }, "Note", note), err,
      h("div", { class: "modal-foot" }, h("button", { class: "btn", type: "button", onclick: close }, "Cancel"),
        h("button", { class: "btn solid", type: "button", onclick: async () => {
          try { await api(`/projects/${p.id}/usage`, "PUT", { sessions: s.value, period: per.value, note: note.value }); close(); toast("Usage updated"); await refresh(); } catch (e) { err.textContent = e.message; }
        } }, "Save")));
  });
}
function spark(hist, goal) {
  const NS = "http://www.w3.org/2000/svg", W = 120, H = 26, pad = 3;
  const svg = document.createElementNS(NS, "svg"); svg.setAttribute("viewBox", `0 0 ${W} ${H}`); svg.setAttribute("class", "spark"); svg.setAttribute("role", "img");
  const pts = hist.slice(-12), max = Math.max(goal, ...pts.map((x) => x.sessions)), y = (v) => H - pad - (v / max) * (H - 2 * pad);
  svg.setAttribute("aria-label", `Usage over time: ${pts.map((x) => x.sessions).join(", ")} sessions`);
  const mk = (tag, a) => { const e = document.createElementNS(NS, tag); for (const k in a) e.setAttribute(k, a[k]); svg.append(e); return e; };
  mk("line", { x1: 0, x2: W, y1: y(goal), y2: y(goal), class: "spark-goal" });
  const x = (i) => pts.length < 2 ? W / 2 : pad + (i / (pts.length - 1)) * (W - 2 * pad);
  if (pts.length > 1) mk("polyline", { points: pts.map((p, i) => `${x(i).toFixed(1)},${y(p.sessions).toFixed(1)}`).join(" "), class: "spark-line", fill: "none" });
  mk("circle", { cx: x(pts.length - 1), cy: y(pts[pts.length - 1].sessions), r: 2.5, class: "spark-dot" });
  return svg;
}
function kpiRow(p) {
  if (!["beta", "live"].includes(p.phase)) return null;
  const k = p.kpis, now = S.data.now, f = k.feedback, u = p.usage || {};
  const card = (label, value, sub, positive, tip, extra) => h("div", { class: "kpi", title: tip || "" }, h("div", { class: "kpi-l" }, label, extra || null), h("div", { class: "kpi-v" + (positive ? " pos" : ""), text: value }), h("div", { class: "kpi-s", text: sub }));
  const fb = card("Feedback resolved", f.pct === null ? "—" : `${f.pct}%`, f.pct === null ? "no feedback yet" : `${f.done} of ${f.total} · goal 90%`, f.pct !== null && f.pct >= 90, "Target: 90% of feedback resolved before Live");
  const hasU = u.sessions != null;
  const upd = p.canManage ? h("button", { class: "linkbtn", type: "button", onclick: () => usageDialog(p) }, "Update") : null;
  const us = card("Usage", hasU ? String(u.sessions) : "—", hasU ? `sessions, ${u.period} · goal 100` : "not filled in · goal 100", hasU && u.sessions >= 100, `Target: 100 sessions before Live. Each update adds a point to the graph.${hasU ? ` Last updated ${fmtDate(u.asOf, now)}.` : ""}`, upd);
  if (hasU) us.insertBefore(spark(u.history || [], 100), us.lastChild);
  const b = k.beta;
  const tb = b.state === "in" ? card("Time in Beta", `${b.days} days`, `since ${fmtDate(b.since, now)}`)
    : b.state === "was" ? card("Time in Beta", `${b.days} days`, `${fmtDate(b.since, now)} – ${fmtDate(b.until, now)}`)
    : card("Time in Beta", "—", "skipped Beta");
  const op = u.openedBy || 0;
  const opened = card("Opened from AI Lab", String(op), op === 1 ? "person, last 30 days" : "people, last 30 days", false, "People who clicked Open on this project from the AI Lab in the last 30 days.");
  const quiet = daysSince(p.lastActivityAt, now);
  const last = card("Last activity", quiet === 0 ? "today" : `${quiet} days`, quiet === 0 ? "active now" : "ago", false, "Days since the last change, feedback or note. After 30 days the board shows a warning.");
  return h("div", { class: "kpis" }, fb, us, opened, tb, last);
}
const roleChoice = (name, def) => {
  const mk = (v, label, hint) => h("label", { class: "rolepick" }, h("input", { type: "radio", name, value: v, checked: v === def }), h("span", {}, h("b", { text: label }), h("span", { class: "muted small", text: ` ${hint}` })));
  return h("div", { class: "rolepicks" }, mk("builder", "Builder", "helps build and edit"), mk("tester", "Tester", "tries it and gives feedback"));
};
const chosen = (root, name) => root.querySelector(`input[name="${name}"]:checked`)?.value;
function linkBlock(p) {
  const isOwner = p.myRole === "owner" || S.data.me.isAdmin;
  const role = h("select", { "aria-label": "Role for the link" }, h("option", { value: "tester", text: "as Tester" }), isOwner ? h("option", { value: "builder", text: "as Builder" }) : null);
  const copy = async (reset) => {
    try {
      const r = await api(`/projects/${p.id}/invite-link`, "POST", { role: role.value, reset: Boolean(reset) });
      const link = `${location.origin}${BASE}/p/${p.id}?join=${r.token}`;
      try { await navigator.clipboard.writeText(link); toast(reset ? "Old links stopped working. New link copied" : "Invite link copied"); } catch { toast("Copy this link: " + link); }
    } catch (e) { toast(e.message); }
  };
  return h("div", { class: "linkblock" }, h("div", { class: "or muted small", text: "or invite with a link" }),
    h("div", { class: "linkrow" }, role, h("button", { class: "btn", type: "button", onclick: () => copy(false) }, "Copy invite link")),
    h("p", { class: "muted small" }, "Anyone at Travelbase who opens the link can join the team. ", h("button", { class: "linkbtn", type: "button", onclick: () => { if (confirm("Old invite links will stop working. Continue?")) copy(true); } }, "Reset links")));
}
export function checkJoinLink(p) {
  const tok = new URLSearchParams(location.search).get("join"); if (!tok || S.joinAsked === tok) return; S.joinAsked = tok;
  const clean = () => history.replaceState({}, "", location.pathname);
  if (p.myRole) { toast("You're already on the team."); clean(); return; }
  modal("You're invited", (close) => {
    const err = h("div", { class: "err" });
    return h("div", { class: "modal-body" }, h("p", {}, "You've been invited to join ", h("b", { text: p.title }), " as a team member."), err,
      h("div", { class: "modal-foot" }, h("button", { class: "btn", type: "button", onclick: () => { close(); clean(); } }, "Not now"),
        h("button", { class: "btn solid", type: "button", onclick: async () => { try { await api(`/projects/${p.id}/join-link`, "POST", { token: tok }); close(); clean(); toast("You joined the project"); await refresh(); } catch (e) { err.textContent = e.message; } } }, "Join")));
  });
}
function inviteDialog(p) {
  modal("Invite someone", (close) => {
    const email = h("input", { type: "email", placeholder: "Type a name or name@travelbase.eu", autocomplete: "off", list: "people-suggest" });
    const known = h("datalist", { id: "people-suggest" }, (S.data.people || []).filter((x) => ![p.owner?.email, ...p.team.map((t) => t.email)].includes(x.email)).map((x) => h("option", { value: x.email, label: x.name })));
    const note = h("input", { type: "text", maxlength: 200, placeholder: "Optional, e.g. we could use your help with the prompts" });
    const err = h("div", { class: "err" });
    const roles = roleChoice("invrole", "tester");
    const body = h("div", { class: "modal-body" });
    const send = h("button", { class: "btn solid", type: "button", onclick: async () => {
      err.textContent = ""; const who = email.value.trim();
      if (!/^[^\s@]+@travelbase\.eu$/i.test(who)) { err.textContent = "Use a colleague's address that ends in @travelbase.eu."; return; }
      send.disabled = true;
      try {
        const r = await api(`/projects/${p.id}/invitations`, "POST", { email: who, role: chosen(body, "invrole"), note: note.value });
        const link = `${location.origin}${BASE}/p/${p.id}`;
        body.replaceChildren(h("p", {}, `Invitation saved. ${r.name} will see it on the next visit to the AI Lab. Want to message ${r.name} now?`),
          h("div", { class: "modal-foot" }, h("button", { class: "btn", type: "button", onclick: async () => { close(); await refresh(); } }, "Done"),
            h("button", { class: "btn solid", type: "button", onclick: async () => { try { await navigator.clipboard.writeText(`Hi ${r.name}, I invited you to ${p.title} in the AI Lab: ${link}`); toast("Link and message copied"); } catch { toast("Copy this address: " + link); } } }, "Copy link")));
        refresh();
      } catch (e) { err.textContent = e.message; send.disabled = false; }
    } }, "Send invitation");
    body.append(known, h("label", { class: "field" }, h("span", { text: "Colleague's email" }), email), h("div", { class: "field" }, h("span", { text: "Role" }), roles), h("label", { class: "field" }, h("span", { text: "Note (optional)" }), note), err,
      h("p", { class: "muted small", text: "Nothing is emailed. They'll see the invitation on The Lab page and on this project." }),
      linkBlock(p),
      h("div", { class: "modal-foot" }, h("button", { class: "btn", type: "button", onclick: close }, "Cancel"), send));
    setTimeout(() => email.focus(), 30);
    return body;
  });
}
function joinDialog(p) {
  modal("Ask to become a builder", (close) => {
    const note = h("input", { type: "text", maxlength: 200, placeholder: "Optional, e.g. I'd like to help improve the prompts" });
    const err = h("div", { class: "err" });
    const body = h("div", { class: "modal-body" });
    const send = h("button", { class: "btn solid", type: "button", onclick: async () => {
      send.disabled = true;
      try { await api(`/projects/${p.id}/join`, "POST", { role: "builder", note: note.value }); close(); toast("Request sent"); await refresh(); } catch (e) { err.textContent = e.message; send.disabled = false; }
    } }, "Send request");
    body.append(h("p", { class: "muted", text: `Builders can edit ${p.title}. The owner will see your request. Just want to try it? Open it and you're added as a tester automatically.` }), h("label", { class: "field" }, h("span", { text: "Note (optional)" }), note), err,
      h("div", { class: "modal-foot" }, h("button", { class: "btn", type: "button", onclick: close }, "Cancel"), send));
    return body;
  });
}
function teamSection(p) {
  const me = S.data.me;
  const chips = (list, role) => h("div", { class: "people" }, list.length ? list.map((x) => personChip(x,
    (S.detail.myRole === "owner" || me.isAdmin) && x.email ? h("button", { class: "chip-x", type: "button", "aria-label": `Remove ${x.name}`, onclick: () => act(() => api(`/projects/${p.id}/members/${encodeURIComponent(x.email)}`, "DELETE"), `${x.name} removed`) }, "×") : null))
    : [h("span", { class: "muted", text: role === "Owner" ? "Not set" : "Nobody yet." })]);
  const canOwn = p.myRole === "owner" || me.isAdmin;
  return h("section", { class: "sect side-card" }, h("div", { class: "sect-head" }, h("h3", { text: "Team" }),
    p.canManage ? h("button", { class: "btn sm", type: "button", onclick: () => inviteDialog(p) }, "Invite") : null),
    h("div", { class: "team-grid" },
      h("div", {}, h("div", { class: "lbl", text: "Owner" }), h("div", { class: "people" }, personChip(p.owner))),
      h("div", {}, h("div", { class: "lbl", text: "Builders" }), chips(p.builders, "Builders")),
      h("div", {}, h("div", { class: "lbl", text: "Testers" }), chips(p.testers, "Testers"))),
    canOwn ? (p.requests || []).map((r) => h("div", { class: "line-row" }, h("span", {}, h("b", { text: r.person.name }), ` asks to become a builder${r.note ? `: '${r.note}'` : ""}`),
      h("button", { class: "btn sm", type: "button", onclick: () => act(() => api(`/requests/${r.id}/accept`, "POST"), `${r.person.name} added`) }, "Accept"),
      h("button", { class: "btn sm ghost", type: "button", onclick: () => act(() => api(`/requests/${r.id}/decline`, "POST")) }, "Decline"))) : null,
    (p.invitations || []).filter((i) => !i.mine).map((i) => h("div", { class: "line-row muted" }, `Invited: ${i.person.name} (${i.role})`,
      p.canManage ? h("button", { class: "linkbtn", type: "button", onclick: () => act(() => api(`/invitations/${i.id}/cancel`, "POST")) }, "Cancel") : null)),
    (p.requests || []).filter((r) => r.mine).map((r) => h("div", { class: "line-row muted" }, "Request sent", h("button", { class: "linkbtn", type: "button", onclick: () => act(() => api(`/requests/${r.id}/cancel`, "POST")) }, "Cancel"))),
    (p.invitations || []).filter((i) => i.mine).map((i) => h("div", { class: "line-row" }, `You're invited as ${i.role}.`,
      h("button", { class: "btn sm", type: "button", onclick: () => act(() => api(`/invitations/${i.id}/accept`, "POST"), "You joined") }, "Accept"),
      h("button", { class: "btn sm ghost", type: "button", onclick: () => act(() => api(`/invitations/${i.id}/decline`, "POST")) }, "Decline"))));
}
function foldSect(key, title, extra, openDefault, ...body) {
  S.folds ||= {};
  const open = key in S.folds ? S.folds[key] : openDefault;
  return h("section", { class: "sect" }, h("details", { class: "fold big", open: open ? true : false, ontoggle: (e) => { S.folds[key] = e.target.open; } },
    h("summary", {}, h("h3", { text: title }), extra || null), h("div", { class: "fold-body" }, body)));
}
const iconPencilSm = () => ico('<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/>');
function feedbackForm(p) {
  let kind = ["beta", "live"].includes(p.phase) ? "improve" : "idea";
  const hint = h("span", { class: "muted small kind-hint", text: KIND_HINT[kind] });
  const kinds = h("div", { class: "seg kinds", role: "group", "aria-label": "Type of feedback" }, Object.entries(KIND_NAME).map(([k, n]) => h("button", { type: "button", class: "kind-btn kind-" + k, "aria-pressed": String(kind === k), title: KIND_HINT[k], onclick: (e) => { kind = k; hint.textContent = KIND_HINT[k]; [...e.currentTarget.parentNode.children].forEach((b) => b.setAttribute("aria-pressed", String(b === e.currentTarget))); } }, n)));
  const ph = ["beta", "live"].includes(p.phase) ? "Tried it? Tell the owner how it went… (drop or paste a screenshot)" : "Ask a question or share a tip… (drop or paste a screenshot)";
  return h("div", { class: "fb-form-slot" }, composer({ placeholder: ph, button: "Send feedback", boxed: true, extraTop: h("div", { class: "kind-row" }, h("b", { class: "kind-title", text: "Give feedback" }), kinds, hint),
    onSend: async (text, images) => { await api(`/projects/${p.id}/feedback`, "POST", { kind, text, images }); toast("Thanks, feedback sent"); await refresh(); } }));
}
function feedbackSection(p) {
  let filter = S.fbFilter || "all";
  const live = p.feedback.filter((f) => !f.archived), nArch = p.feedback.length - live.length;
  if (filter === "archived" && !nArch) filter = "all";
  const rows = filter === "archived" ? p.feedback.filter((f) => f.archived) : live.filter((f) => filter === "all" || f.status === filter);
  const setF = (v) => { S.fbFilter = v; render(); };
  const empty = ["beta", "live"].includes(p.phase) ? "No feedback yet. Tried it? Tell the owner how it went." : "No feedback yet. Ask a question or share a tip.";
  return foldSect("feedback", `Feedback (${live.length})`, null, true,
    feedbackForm(p),
    p.feedback.length ? h("div", { class: "seg" }, ["all", "open", "done", ...(nArch ? ["archived"] : [])].map((v) => h("button", { type: "button", "aria-pressed": String(filter === v), onclick: () => setF(v), text: v[0].toUpperCase() + v.slice(1) }))) : null,
    !live.length && !nArch ? h("div", { class: "empty", text: empty }) : h("div", { class: "table-wrap" }, h("table", {},
      h("thead", {}, h("tr", {}, ["Type", "Feedback", "From", "Date", "Status", ""].map((c) => h("th", { text: c })))),
      h("tbody", {}, rows.map((f) => h("tr", {},
        h("td", {}, h("span", { class: "pill kind-" + f.kind, text: KIND_NAME[f.kind] || f.kind })), h("td", { class: "fb-text" }, f.text ? h("div", {}, linkify(f.text), f.editedAt ? h("span", { class: "muted small", text: " (edited)" }) : null) : null, imgStrip("feedback", f.id, f.images)),
        h("td", { text: f.author.name }), h("td", { text: fmtDate(f.createdAt, S.data.now) }),
        h("td", {}, h("span", { class: "pill status " + (f.status === "done" ? "done" : "open") }, h("i", { class: "dot" }), f.status === "done" ? "Done" : "Open")),
        h("td", { class: "acts" },
          p.canManage ? h("button", { class: "icon-btn" + (f.status === "done" ? "" : " ok"), type: "button", title: f.status === "done" ? "Reopen" : "Mark done", "aria-label": f.status === "done" ? "Reopen" : "Mark done", onclick: () => act(() => api(`/feedback/${f.id}/${f.status === "done" ? "reopen" : "done"}`, "POST")) }, f.status === "done" ? iconUndo() : iconCheck()) : null,
          f.mine && !f.archived ? h("button", { class: "icon-btn", type: "button", title: "Edit", "aria-label": "Edit your feedback", onclick: () => editFeedback(f) }, iconPencilSm()) : null,
          f.mine || p.canManage ? h("button", { class: "icon-btn", type: "button", title: f.archived ? "Restore" : "Archive", "aria-label": f.archived ? "Restore" : "Archive", onclick: () => act(() => api(`/feedback/${f.id}/${f.archived ? "unarchive" : "archive"}`, "POST"), f.archived ? "Feedback restored" : "Feedback archived") }, f.archived ? iconUndo() : iconArchive()) : null))))),
      !rows.length ? h("div", { class: "empty", text: "Nothing here." }) : null));
}
const MAX_IMG = 4;
async function shrink(file) {
  const bmp = await createImageBitmap(file), k = Math.min(1, 1400 / Math.max(bmp.width, bmp.height));
  const c = document.createElement("canvas"); c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
  c.getContext("2d").drawImage(bmp, 0, 0, c.width, c.height);
  let q = 0.85, out = c.toDataURL("image/jpeg", q);
  while (out.length > 200_000 && q > 0.4) { q -= 0.1; out = c.toDataURL("image/jpeg", q); }
  if (out.length > 200_000) { c.width = Math.round(c.width * 0.7); c.height = Math.round(c.height * 0.7); c.getContext("2d").drawImage(bmp, 0, 0, c.width, c.height); out = c.toDataURL("image/jpeg", 0.7); }
  return out;
}
// a text box that also takes images (drop, paste, or the image icon). Used by Notes and Feedback.
function composer({ placeholder, button, extraTop, onSend, boxed }) {
  const pics = [];
  const box = h("textarea", { rows: 2, maxlength: 2000, placeholder });
  const thumbs = h("div", { class: "thumbs" });
  const drawThumbs = () => thumbs.replaceChildren(...pics.map((src, i) => h("div", { class: "thumb" }, h("img", { src, alt: "" }), h("button", { type: "button", "aria-label": "Remove image", onclick: () => { pics.splice(i, 1); drawThumbs(); } }, "×"))));
  const addFiles = async (files) => {
    for (const f of files) {
      if (f.type.startsWith("video/")) { toast("Videos can't be stored here. Paste a link (YouTube, Loom, Drive) in the text instead."); continue; }
      if (!/^image\/(jpeg|png|webp|gif)$/.test(f.type)) { toast("Only images can be added. Paste a link for other files."); continue; }
      if (pics.length >= MAX_IMG) { toast(`Up to ${MAX_IMG} images.`); break; }
      try { pics.push(await shrink(f)); } catch { toast("That image couldn't be read."); }
    }
    drawThumbs();
  };
  const zone = h("div", { class: "note-add" + (boxed ? " boxed" : "") }, extraTop || null, box, thumbs);
  ["dragenter", "dragover"].forEach((ev) => zone.addEventListener(ev, (e) => { if ([...(e.dataTransfer?.types || [])].includes("Files")) { e.preventDefault(); zone.classList.add("drop"); } }));
  ["dragleave", "drop"].forEach((ev) => zone.addEventListener(ev, () => zone.classList.remove("drop")));
  zone.addEventListener("drop", (e) => { e.preventDefault(); addFiles([...e.dataTransfer.files]); });
  box.addEventListener("paste", (e) => { const fs = [...(e.clipboardData?.files || [])]; if (fs.length) { e.preventDefault(); addFiles(fs); } });
  const pick = h("input", { type: "file", accept: "image/*", multiple: true, hidden: true, onchange: () => { addFiles([...pick.files]); pick.value = ""; } });
  const add = h("button", { class: "btn sm", type: "button", onclick: async () => {
    if (!box.value.trim() && !pics.length) { toast("Write a few words first."); return; }
    add.disabled = true;
    try { await onSend(box.value, pics); } catch (e) { toast(e.message); add.disabled = false; }
  } }, button);
  zone.append(h("div", { class: "note-add-foot" }, h("button", { class: "icon-btn", type: "button", title: "Add image", "aria-label": "Add image", onclick: () => pick.click() }, iconImage()), pick, add));
  return zone;
}
const imgStrip = (base, id, n) => n ? h("div", { class: "note-imgs" }, Array.from({ length: n }, (_, i) => h("a", { href: `${BASE}/api/${base}/${id}/img/${i}`, target: "_blank", rel: "noopener" }, h("img", { src: `${BASE}/api/${base}/${id}/img/${i}`, alt: "Attached image", loading: "lazy" })))) : null;
function notesSection(p) {
  const zone = composer({ placeholder: "Add a note… (drop or paste images here)", button: "Add note",
    onSend: async (text, images) => { await api(`/projects/${p.id}/notes`, "POST", { text, images }); toast("Note added"); await refresh(); } });
  return foldSect("notes", `Notes (${p.notes.length})`, null, true,
    zone,
    p.notes.length ? h("div", { class: "notes" }, p.notes.map((n) => h("div", { class: "note" }, h("span", { class: "face", text: initials(n.author.name) }),
      h("div", { class: "note-main" }, h("div", { class: "note-head" }, h("b", { text: n.author.name }), h("span", { class: "muted small", text: ` · ${fmtDate(n.createdAt, S.data.now)}` })),
        n.text ? h("div", { class: "note-text" }, linkify(n.text)) : null, imgStrip("notes", n.id, n.images)),
      n.mine || S.data.me.isAdmin ? h("button", { class: "icon-btn bad", type: "button", title: "Remove note", "aria-label": "Remove note", onclick: () => { if (confirm("Remove this note?")) act(() => api(`/notes/${n.id}`, "DELETE"), "Note removed"); } }, iconTrash()) : null))) : null);
}
function editFeedback(f) {
  modal("Edit your feedback", (close) => {
    let kind = f.kind; const text = h("textarea", { rows: 4, maxlength: 2000 }); text.value = f.text; const err = h("div", { class: "err" });
    const kinds = h("div", { class: "seg kinds" }, Object.entries(KIND_NAME).map(([k, n]) => h("button", { type: "button", "aria-pressed": String(kind === k), onclick: (e) => { kind = k; [...e.currentTarget.parentNode.children].forEach((b) => b.setAttribute("aria-pressed", String(b === e.currentTarget))); } }, n)));
    return h("div", { class: "modal-body" }, kinds, text, err, h("div", { class: "modal-foot" }, h("button", { class: "btn", type: "button", onclick: close }, "Cancel"),
      h("button", { class: "btn solid", type: "button", onclick: async () => { try { await api(`/feedback/${f.id}`, "PUT", { text: text.value, kind }); close(); toast("Feedback updated"); await refresh(); } catch (e) { err.textContent = e.message; } } }, "Save")));
  });
}
function tagsSection(p) {
  return h("section", { class: "side-card slim" }, h("div", { class: "chips" },
    h("span", { class: "pill", text: listName(p.division) }), h("span", { class: "pill", text: listName(p.area) }),
    p.businessUnits.map((u) => h("span", { class: "pill", text: listName(u) })), p.aiTools.map((t) => h("span", { class: "pill ai", text: listName(t) }))));
}
function datesSection(p) {
  const now = S.data.now, row = (l, v) => h("div", { class: "drow" }, h("span", { text: l }), h("span", { text: v }));
  return h("section", { class: "side-card slim dates muted small" },
    row("Created", `${fmtDate(p.createdAt, now)} · ${p.createdBy.name.split(" ")[0]}`),
    row("Last edited", fmtDate(p.editedAt, now)),
    row(`In ${PHASE_NAME[p.phase]} since`, `${fmtDate(p.phaseSince, now)} · ${daysSince(p.phaseSince, now)} d`));
}
function relatedSection(p) {
  return foldSect("related", "Related projects", h("span", { class: "muted small", text: ` · ${p.related.length}` }), false,
    p.related.length ? h("div", { class: "rel-grid" }, p.related.map((r) => h("a", { class: "rel", href: `${BASE}/p/${r.id}`, "data-nav": `/p/${r.id}` }, h("b", { text: r.title }), h("div", { class: "row" }, phaseBadge(r.phase)), h("div", { class: "muted small", text: r.why }))))
      : h("p", { class: "muted", text: "No related projects yet." }));
}
function logSection(p) {
  const all = !!S.logAll, ev = all ? p.events : p.events.slice(0, 10);
  return foldSect("log", "Activity log", h("span", { class: "muted small", text: ` · ${p.events.length}` }), false,
    h("ul", { class: "log" }, ev.map((e) => h("li", {}, h("i", { text: fmtDate(e.at, S.data.now) }), " · ", e.line))),
    p.events.length > 10 ? h("button", { class: "linkbtn", type: "button", onclick: () => { S.logAll = !all; render(); } }, all ? "Show fewer" : `Show all (${p.events.length})`) : null);
}
function footer(p) {
  const del = () => modal("Delete project", (close) => h("div", { class: "modal-body" },
    h("p", {}, `Delete ${p.title}? Its feedback, team and log go too. This can't be undone. Stopping is usually better.`),
    h("div", { class: "modal-foot" }, h("button", { class: "btn", type: "button", onclick: close }, "Cancel"),
      h("button", { class: "btn danger", type: "button", onclick: async () => { try { await api(`/projects/${p.id}`, "DELETE"); close(); toast("Project deleted"); await load(); go("/lab"); } catch (e) { toast(e.message); } } }, "Delete"))));
  return h("footer", { class: "pfoot" }, h("span", { class: "muted small", text: `Added ${fmtDate(p.createdAt, S.data.now)} by ${p.createdBy.name.split(" ")[0]} · last activity ${ago(p.lastActivityAt, S.data.now)}` }),
    S.data.me.isAdmin ? h("button", { class: "btn sm danger", type: "button", onclick: del }, "Delete") : null);
}
function menu(p) {
  const items = [];
  if (!["owner", "builder"].includes(p.myRole)) items.push(["Ask to become a builder", () => joinDialog(p)]);
  if (p.myRole && p.myRole !== "owner") items.push(["Leave the team", () => { if (confirm("Leave the team?")) act(() => api(`/projects/${p.id}/members/${encodeURIComponent(S.data.me.email)}`, "DELETE"), "You left the team"); }]);
  items.push(["Copy link", async () => { try { await navigator.clipboard.writeText(location.href); toast("Link copied"); } catch { toast("Copy this address from the browser bar."); } }]);
  const m = h("div", { class: "pmenu", hidden: true }, items.map(([t, fn]) => h("button", { type: "button", onclick: () => { m.hidden = true; fn(); } }, t)));
  return h("div", { class: "pmenu-wrap" }, h("button", { class: "btn ghost sm", type: "button", "aria-label": "More", "aria-haspopup": "true", onclick: (e) => { e.stopPropagation(); m.hidden = !m.hidden; } }, "⋯"), m);
}

// ---------- the panel ----------
export function projectPanel() {
  const id = S.route.id;
  if (S.detailId !== id) loadDetail(id);
  const close = () => go("/lab");
  const wrap = h("div", { class: "panel-back", onmousedown: (e) => { if (e.target === wrap) close(); } });
  const panel = h("div", { class: "panel", role: "dialog", "aria-modal": "true", "aria-label": "Project" });
  const top = (extra) => h("div", { class: "panel-top" }, h("div", { class: "grow" }), extra, h("button", { class: "x", type: "button", "aria-label": "Close", onclick: close }, "×"));
  const p = S.detail;
  if (S.detailState === "gone") panel.append(top(), h("div", { class: "panel-body" }, h("p", {}, "This project doesn't exist any more."), h("a", { href: `${BASE}/lab`, "data-nav": "/lab", text: "Back to The Lab" })));
  else if (S.detailState === "error") panel.append(top(), h("div", { class: "panel-body" }, h("div", { class: "notice" }, h("span", { text: "The project couldn't be loaded. Try again." }), h("button", { class: "btn sm", type: "button", onclick: () => loadDetail(id) }, "Try again"))));
  else if (!p || p.id !== id || !S.data) panel.append(top(), h("div", { class: "panel-body" }, h("div", { class: "skel", style: "height:28px;width:40%" }), h("div", { class: "skel", style: "height:44px;margin-top:12px" }), h("div", { class: "skel", style: "height:120px;margin-top:12px" })));
  else {
    setTimeout(() => checkJoinLink(p), 0);
    const where = [listName(p.division), listName(p.area)];
    panel.append(top(menu(p)), h("div", { class: "panel-body pgrid" }, h("div", { class: "pmain" },
      h("div", { class: "phead" },
        h("div", { class: "chips" }, phaseBadge(p.phase)),
        h("div", { class: "title-row" }, h("div", { class: "title-left" }, (p.canManage && p.phase !== "experiment") || p.hasLogo ? logoTile(p.title, p.hasLogo ? `${BASE}/api/projects/${p.id}/logo?v=${p.logoV}` : null, p.canManage ? async (file) => { try { await saveLogo(p, file); toast("Logo updated"); await refresh(); } catch (e) { toast(e.message); } } : null) : null, h("h1", { text: p.title })), h("div", { class: "title-btns" },
          p.mainLink ? h("a", { class: "btn", href: safe(p.mainLink), target: "_blank", rel: "noopener noreferrer", onclick: () => api(`/projects/${p.id}/open`, "POST").then((r) => { if (r.joined) { toast("You are now a tester of this project"); refresh(); } }).catch(() => {}) }, "Open ↗") : null,
          p.canManage ? h("button", { class: "btn icon", type: "button", title: "Attach", "aria-label": "Attach a link", onclick: () => attachDialog(p) }, iconClip()) : null,
          h("button", { class: "btn icon", type: "button", title: "Share", "aria-label": "Copy share link", onclick: shareLink }, iconLink()),
          p.canManage ? h("button", { class: "btn", type: "button", onclick: () => openProjectForm(p) }, "Edit") : null)),
        h("p", { class: "lede", text: p.oneLiner })),
      h("section", { class: "sect" }, h("h3", { text: "About" }),
        p.explanation ? h("div", { class: "prose" }, linkify(p.explanation)) : null,
        (p.mainLink || p.otherLinks.length) ? h("ul", { class: "links" }, [p.mainLink, ...p.otherLinks].filter(Boolean).map((u) => h("li", {}, h("a", { href: safe(u), target: "_blank", rel: "noopener noreferrer", text: u })))) : h("p", { class: "muted", text: "No link yet." })),
      notesSection(p), feedbackSection(p), relatedSection(p), logSection(p), footer(p)), h("aside", { class: "pside" }, phaseBar(p), teamSection(p), kpiRow(p), tagsSection(p), datesSection(p))));
  }
  wrap.append(panel);
  return wrap;
}

document.addEventListener("keydown", (e) => { if (e.key === "Escape" && S.route?.name === "project" && !document.querySelector(".modal-back")) go("/lab"); });
