// Admin settings: the four lists and the admins. Changes take effect at once.
import { h, api, toast, load, S, fmtDate } from "./app.js";

let page = "access", tab = "division", data = null, failed = false, loading = false, areaFilter = "";
const redraw = () => window.dispatchEvent(new Event("ailab-rerender"));
async function fetchData() {
  if (loading) return; loading = true; failed = false;
  try { data = await api("/settings"); } catch (e) { failed = e.message || true; }
  loading = false; redraw();
}
// save, then refresh this screen and the lists the rest of the app uses
const act = async (fn, okMsg) => { try { await fn(); if (okMsg) toast(okMsg); await load(); await fetchData(); } catch (e) { toast(e.message); await fetchData(); } };

function section(title, note, kind) {
  const divs = data.lists.filter((l) => l.kind === "division").sort((a, b) => a.order - b.order);
  let rows = data.lists.filter((l) => l.kind === kind).sort((a, b) => a.order - b.order || a.name.localeCompare(b.name));
  if (kind === "area" && areaFilter) rows = rows.filter((r) => r.divisionId === areaFilter);
  const hasOrder = kind !== "tool";
  const nameIn = h("input", { type: "text", placeholder: "New name", "aria-label": `New ${title} name`, maxlength: 60 });
  const divSel = kind === "area" ? h("select", { "aria-label": "Division" }, divs.map((d) => h("option", { value: d.id, text: d.name }))) : null;
  const add = () => act(() => api("/lists", "POST", { kind, name: nameIn.value, divisionId: divSel?.value }), "Added");
  nameIn.addEventListener("keydown", (e) => { if (e.key === "Enter") add(); });
  const head = ["Name", kind === "area" ? "Division" : null, hasOrder ? "Order" : null, "Active", "Projects", ""].filter((x) => x !== null);
  return h("div", { class: "tabbody" },
    kind === "area" ? h("select", { "aria-label": "Filter by division", onchange: (e) => { areaFilter = e.target.value; redraw(); } }, h("option", { value: "", text: "All divisions" }), ...divs.map((d) => h("option", { value: d.id, text: d.name, selected: d.id === areaFilter }))) : null,
    note ? h("p", { class: "muted small", text: note }) : null,
    h("table", { class: "ntable atable" },
      h("thead", {}, h("tr", {}, head.map((t) => h("th", { text: t })))),
      h("tbody", {},
        rows.map((l) => h("tr", { class: l.active ? "" : "off" },
          h("td", {}, h("input", { type: "text", value: l.name, maxlength: 60, "aria-label": "Name", onchange: (e) => act(() => api(`/lists/${l.id}`, "PUT", { name: e.target.value }), "Renamed everywhere") })),
          kind === "area" ? h("td", { class: "muted", text: divs.find((d) => d.id === l.divisionId)?.name || "" }) : null,
          hasOrder ? h("td", {}, h("input", { class: "ord", type: "number", value: l.order, "aria-label": "Order", onchange: (e) => act(() => api(`/lists/${l.id}`, "PUT", { order: e.target.value })) })) : null,
          h("td", { class: "ncell" }, h("input", { type: "checkbox", checked: l.active, "aria-label": `${l.name} active`, onchange: (e) => act(() => api(`/lists/${l.id}`, "PUT", { active: e.target.checked }), e.target.checked ? "Switched on" : "Switched off") })),
          h("td", { class: "ncell", text: String(l.used) }),
          h("td", { class: "ncell" }, h("button", { class: "btn sm ghost", type: "button", title: l.used ? "In use: switch it off instead" : "Delete", "aria-label": `Delete ${l.name}`, disabled: !!l.used, onclick: () => { if (confirm(`Delete "${l.name}"? This can't be undone.`)) act(() => api(`/lists/${l.id}`, "DELETE"), "Deleted"); } }, "Delete")))),
        h("tr", { class: "addrow" }, h("td", { colspan: head.length }, h("div", { class: "addline" }, nameIn, divSel, h("button", { class: "btn sm", type: "button", onclick: add }, "+ Add"))))
      )));
}

function admins() {
  const inp = h("input", { type: "email", placeholder: "name@travelbase.eu", "aria-label": "New admin email" });
  const add = () => act(async () => { await api("/admins", "POST", { email: inp.value }); inp.value = ""; }, "Admin added");
  inp.addEventListener("keydown", (e) => { if (e.key === "Enter") add(); });
  return h("div", { class: "tabbody" }, h("h2", { text: "Admins" }),
    h("p", { class: "muted small", text: "Admins can change these lists and edit any project. Esteban and Simon are always admins. The last admin can't be removed." }),
    h("table", { class: "ntable atable" },
      h("thead", {}, h("tr", {}, ["Email", "Added by", "Date", ""].map((t) => h("th", { text: t })))),
      h("tbody", {}, data.admins.map((a) => h("tr", {},
        h("td", {}, h("div", { text: a.name }), h("div", { class: "muted small", text: a.email })),
        h("td", { class: "muted", text: a.addedBy || "" }), h("td", { class: "muted", text: a.addedAt ? fmtDate(a.addedAt, Date.now()) : "" }),
        h("td", { class: "ncell" }, h("button", { class: "btn sm ghost", type: "button", disabled: a.locked || data.admins.length <= 1, title: a.locked ? "Always an admin" : "", onclick: () => { if (confirm(`Remove ${a.email} as admin?`)) act(() => api(`/admins/${encodeURIComponent(a.email)}`, "DELETE"), "Admin removed"); } }, "Remove")))),
        h("tr", { class: "addrow" }, h("td", { colspan: 4 }, h("div", { class: "addline" }, inp, h("button", { class: "btn sm", type: "button", onclick: add }, "+ Add admin")))))));
}

function peopleTable() {
  const q = h("input", { type: "search", placeholder: "Search people", "aria-label": "Search people" });
  const tb = h("tbody");
  const draw = () => { const t = q.value.toLowerCase(); tb.replaceChildren(...data.people.filter((p) => !t || (p.name + p.email).toLowerCase().includes(t)).map((p) => h("tr", {},
    h("td", {}, h("div", { text: p.name }), h("div", { class: "muted small", text: p.email })),
    h("td", { class: "ncell", text: String(p.owner) }), h("td", { class: "ncell", text: String(p.builder) }), h("td", { class: "ncell", text: String(p.tester) }),
    h("td", { class: "ncell", text: p.pending ? String(p.pending) : "" }),
    h("td", { class: "ncell muted", text: data.admins.some((a) => a.email === p.email) ? "Admin" : "" })))); };
  q.addEventListener("input", draw); draw();
  return h("section", { class: "mycard" }, h("h2", { text: "People" }),
    h("p", { class: "muted small", text: "Everyone who appears in the AI Lab, and where. Only people with an AI Lab link show up. Anyone with a @travelbase.eu address can open the lab." }), q,
    h("table", { class: "ntable atable" }, h("thead", {}, h("tr", {}, ["Person", "Owner", "Builder", "Tester", "Waiting", ""].map((t) => h("th", { text: t })))), tb));
}

let notif = null;
async function fetchNotif() { try { notif = await api("/settings/notifications"); } catch (e) { toast(e.message); } redraw(); }
function notificationsPage() {
  if (!notif) { fetchNotif(); return h("div", { class: "skel", style: "height:200px" }); }
  const live = notif.connected.email && notif.connected.slack;
  const toggle = h("input", { type: "checkbox", checked: notif.enabled, "aria-label": "Send notifications", onchange: async (e) => {
    const on = e.target.checked;
    if (on && !confirm("Switch notifications on? " + (live ? "People will get real emails and Slack messages." : "No sending service is connected yet, so messages are only recorded below, not sent."))) { e.target.checked = false; return; }
    try { await api("/settings/notifications", "PUT", { enabled: on }); toast(on ? "Notifications on" : "Notifications off"); } catch (er) { toast(er.message); }
    await fetchNotif();
  } });
  const status = (ok) => h("span", { class: "pillstat " + (ok ? "ok" : "off"), text: ok ? "Connected" : "Not connected" });
  return h("div", { class: "stack" },
    h("section", { class: "mycard" }, h("h2", { text: "Notifications" }),
      h("p", { class: "muted small", text: "One switch for the whole AI Lab. It is off by default. People choose for themselves what they want, per event and per channel, under My settings." }),
      h("label", { class: "switchrow" }, toggle, h("span", { text: notif.enabled ? "On" : "Off" })),
      h("table", { class: "ntable atable" }, h("tbody", {},
        h("tr", {}, h("td", { text: "Email" }), h("td", {}, status(notif.connected.email)), h("td", { class: "muted small", text: "Needs an email sending service (a lab admin adds its key)." })),
        h("tr", {}, h("td", { text: "Slack" }), h("td", {}, status(notif.connected.slack)), h("td", { class: "muted small", text: "Needs a Slack app for the workspace (a lab admin adds its token)." }))))),
    h("section", { class: "mycard" }, h("h2", { text: "Latest messages" }),
      h("p", { class: "muted small", text: live ? "Messages sent." : "Nothing is sent while a service is not connected. These are the messages that would have gone out." }),
      notif.outbox.length ? h("table", { class: "ntable atable" }, h("thead", {}, h("tr", {}, ["When", "To", "Via", "Message", ""].map((t) => h("th", { text: t })))),
        h("tbody", {}, notif.outbox.map((o) => h("tr", {}, h("td", { class: "muted", text: new Date(o.at).toTimeString().slice(0, 5) }), h("td", { text: o.to }), h("td", { text: o.channel }), h("td", { text: o.subject }), h("td", { class: "muted small", text: o.status }))))) : h("p", { class: "muted", text: "No messages yet." })));
}

export function adminSettingsView() {
  if (!S.data?.me?.isAdmin) return h("main", { class: "page narrow" }, h("div", { class: "pagehead" }, h("div", {}, h("h1", { text: "Admin" }), h("p", { text: "Only AI Lab admins can see this page." }))));
  if (!data && !loading && !failed) fetchData();
  let body;
  if (failed) body = h("div", { class: "notice" }, h("span", { text: "The settings couldn't be loaded." }), h("button", { class: "btn sm", type: "button", onclick: () => { failed = false; fetchData(); redraw(); } }, "Try again"));
  else if (!data) body = h("div", { class: "skel", style: "height:240px" });
  else if (page === "notifications") body = notificationsPage();
  else if (page === "access") body = h("div", { class: "stack" }, h("section", { class: "mycard" }, admins()), peopleTable());
  else {
    const TABS = [["division", "Divisions"], ["area", "Areas"], ["unit", "Business units"], ["tool", "AI tools"]];
    const count = (k) => k === "admins" ? data.admins.length : data.lists.filter((l) => l.kind === k).length;
    const content = section(TABS.find((t) => t[0] === tab)[1], tab === "division" ? "Rename, reorder or switch off. A division in use can't be deleted." : tab === "tool" ? "Anyone can add a tool from the project form. Here you rename, merge duplicates by renaming, or hide." : null, tab);
    body = h("section", { class: "mycard" },
      h("div", { class: "seg tabs", role: "tablist" }, TABS.map(([k, n]) => h("button", { type: "button", role: "tab", "aria-selected": String(tab === k), "aria-pressed": String(tab === k), onclick: () => { tab = k; redraw(); } }, n, h("span", { class: "count", text: ` ${count(k)}` })))),
      content);
  }
  return h("main", { class: "page" }, h("div", { class: "pagehead" }, h("div", {}, h("h1", { text: "Lab admin settings" }), h("p", { text: "Access and lists for the AI Lab. Changes apply at once." }))),
    h("div", { class: "adminlayout" }, h("nav", { class: "sidenav", "aria-label": "Admin sections" }, [["access", "Access & users"], ["categories", "Categories & filters"], ["notifications", "Notifications"]].map(([k, n]) => h("button", { type: "button", "aria-current": page === k ? "page" : false, onclick: () => { page = k; redraw(); } }, n)), h("a", { class: "sidelink", href: "https://lab.travelbase.eu/settings", text: "Travelbase Lab settings ↗" })), h("div", { class: "adminmain" }, body)));
}
