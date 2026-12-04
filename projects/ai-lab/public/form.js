// New / edit project form (spec 3.5). A dialog. Used by the board and the project page.
import { h, api, toast, go, S, load, listOf } from "./app.js";
import { modal, refresh } from "./project.js";

const BASE = window.BASE;

// make a square logo of at most ~200 KB from a picked image
export async function logoFrom(file) {
  if (!/^image\/(png|jpeg)$/.test(file.type)) throw new Error("The logo must be a PNG or JPG image.");
  const bmp = await createImageBitmap(file), side = Math.min(bmp.width, bmp.height), size = Math.min(256, side);
  const c = document.createElement("canvas"); c.width = c.height = size;
  c.getContext("2d").drawImage(bmp, (bmp.width - side) / 2, (bmp.height - side) / 2, side, side, 0, 0, size, size);
  return file.type === "image/png" ? c.toDataURL("image/png") : c.toDataURL("image/jpeg", 0.85);
}

const iconPencil = () => { const e = document.createElementNS("http://www.w3.org/2000/svg", "svg"); e.setAttribute("width", 12); e.setAttribute("height", 12); e.setAttribute("viewBox", "0 0 24 24"); e.setAttribute("fill", "none"); e.setAttribute("stroke", "currentColor"); e.setAttribute("stroke-width", "2"); e.setAttribute("stroke-linecap", "round"); e.setAttribute("stroke-linejoin", "round"); e.innerHTML = '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/>'; return e; };
// a rounded square: the logo (or initials) with a pencil to upload a new one
export function logoTile(title, src, onFile, small) {
  const words = String(title || "?").split(/\s+/).filter(Boolean), ini = ((words[0]?.[0] || "?") + (words.length > 1 ? words[words.length - 1][0] : "")).toUpperCase();
  const input = h("input", { type: "file", accept: "image/png,image/jpeg", hidden: true, onchange: async () => { const f = input.files[0]; input.value = ""; if (f) onFile(f); } });
  const img = src ? h("img", { src, alt: "" }) : h("span", { class: "ltile-ini", text: ini });
  return h("div", { class: "ltile" + (small ? " sm" : "") }, img, !onFile ? null : h("button", { type: "button", class: "ltile-pen", title: "Upload a logo", "aria-label": "Upload a logo", onclick: () => input.click() }, iconPencil()), onFile ? input : null);
}
export async function saveLogo(p, file) {
  const logo = await logoFrom(file);
  await api(`/projects/${p.id}`, "PUT", { title: p.title, oneLiner: p.oneLiner, explanation: p.explanation || "", division: p.division, area: p.area, businessUnits: p.businessUnits, aiTools: p.aiTools, logo, mainLink: p.mainLink || "", otherLinks: (p.otherLinks || []).join("\n") });
}

export function openProjectForm(p) {
  const editing = Boolean(p), me = S.data.me;
  const val = (k, d = "") => (p ? p[k] ?? d : d);
  const divisions = listOf("division").filter((d) => d.active || d.id === val("division"));
  const allAreas = listOf("area");
  const units = listOf("unit").filter((u) => u.active || (p?.businessUnits || []).includes(u.id));
  const toolsAll = () => listOf("tool").filter((t) => t.active || (p?.aiTools || []).includes(t.id) || picked.tools.has(t.id));
  const picked = { units: new Set(p?.businessUnits || []), tools: new Set(p?.aiTools || []) };
  let logo = p ? "keep" : null, logoPreview = p?.hasLogo ? `${BASE}/api/projects/${p.id}/logo?v=${p.logoV}` : null;

  modal(editing ? "Edit project" : "New project", (close) => {
    const errs = {};
    const field = (key, label, input, help) => { const e = h("div", { class: "err" }); errs[key] = e; return h(["INPUT", "SELECT", "TEXTAREA"].includes(input.tagName) ? "label" : "div", { class: "field" }, h("span", { text: label }), input, help ? h("span", { class: "help muted small", text: help }) : null, e); };
    const title = h("input", { type: "text", maxlength: 120, value: val("title"), placeholder: "e.g. Budget tool for destinations" });
    const one = h("input", { type: "text", maxlength: 200, value: val("oneLiner"), placeholder: "What does it do and who is it for?" });
    const expl = h("textarea", { rows: 4, placeholder: "How it works, the prompt or steps, results so far. Links become clickable." }); expl.value = val("explanation");
    const sim = h("div", { class: "similar muted small", hidden: true });
    let t;
    if (!editing) title.addEventListener("input", () => {
      clearTimeout(t); const q = title.value.trim();
      if (q.length < 3) { sim.hidden = true; return; }
      t = setTimeout(async () => {
        try {
          const r = await api(`/similar?q=${encodeURIComponent(q)}`);
          sim.replaceChildren("Similar projects already in the lab: ", ...r.flatMap((x, i) => [i ? ", " : "", h("a", { href: `${BASE}/p/${x.id}`, target: "_blank", rel: "noopener" }, h("i", { text: x.title }), ` (${x.phase[0].toUpperCase() + x.phase.slice(1)}, ${x.owner})`)]));
          sim.hidden = !r.length;
        } catch { sim.hidden = true; }
      }, 250);
    });

    const div = h("select", {}, h("option", { value: "", text: "Choose…" }), divisions.map((d) => h("option", { value: d.id, text: d.name })));
    const area = h("select", {});
    div.value = val("division");
    const fillAreas = (keep) => {
      const opts = allAreas.filter((a) => a.divisionId === div.value && (a.active || a.id === val("area")));
      area.replaceChildren(h("option", { value: "", text: div.value ? "Choose…" : "Choose a division first" }), ...opts.map((a) => h("option", { value: a.id, text: a.name })));
      area.value = keep && opts.some((a) => a.id === keep) ? keep : "";
    };
    fillAreas(val("area")); div.addEventListener("change", () => fillAreas(""));

    const chips = (set, items, onAdd) => h("div", { class: "pickchips" }, items().map((i) => h("button", { type: "button", class: "pickchip", "aria-pressed": String(set.has(i.id)), onclick: (e) => { set.has(i.id) ? set.delete(i.id) : set.add(i.id); e.currentTarget.setAttribute("aria-pressed", String(set.has(i.id))); } }, i.name)));
    const unitBox = h("div", {}, chips(picked.units, () => units));
    const toolBox = h("div", {});
    const drawTools = () => toolBox.replaceChildren(chips(picked.tools, toolsAll));
    drawTools();
    const addIn = h("input", { type: "text", maxlength: 40, placeholder: "Name of the tool", hidden: true });
    const addGo = h("button", { class: "btn sm", type: "button", hidden: true, onclick: async () => {
      const name = addIn.value.trim(); if (!name) return;
      try { const r = await api("/tools", "POST", { name }); if (!S.data.lists.some((l) => l.id === r.id)) S.data.lists.push({ id: r.id, kind: "tool", name: r.name, order: 99, active: true }); picked.tools.add(r.id); addIn.value = ""; addIn.hidden = addGo.hidden = true; drawTools(); }
      catch (e) { toast(e.message); }
    } }, "Add");
    const addLink = h("button", { class: "linkbtn", type: "button", onclick: () => { addIn.hidden = addGo.hidden = false; addIn.focus(); } }, "Missing a tool? Add it");

    const showLogo = editing && (p.phase !== "experiment" || p.hasLogo);
    const tileHost = h("div", {});
    const logoRm = h("button", { class: "linkbtn small", type: "button", hidden: !logoPreview, onclick: () => { logo = ""; logoPreview = null; drawTile(); } }, "Remove");
    const drawTile = () => { tileHost.replaceChildren(logoTile(title.value || p?.title, logoPreview, async (file) => { errs.title.textContent = ""; try { logo = await logoFrom(file); logoPreview = logo; drawTile(); } catch (e) { errs.title.textContent = e.message; } })); logoRm.hidden = !logoPreview; };
    const tile = tileHost; drawTile();
    const main = h("input", { type: "text", value: val("mainLink"), placeholder: "https://…" });
    const others = h("textarea", { rows: 2, placeholder: "One link per line" }); others.value = (p?.otherLinks || []).join("\n");
    const canSetOwner = !editing || p.myRole === "owner" || me.isAdmin;
    const owner = h("input", { type: "email", value: p ? (p.owner?.email || "") : me.email, placeholder: p && !p.owner?.email ? `${p.owner?.name || "Owner"}: add their @travelbase.eu address` : "name@travelbase.eu", disabled: !canSetOwner });
    const formErr = h("div", { class: "err" });

    const save = h("button", { class: "btn solid", type: "button", onclick: async () => {
      Object.values(errs).forEach((e) => (e.textContent = "")); formErr.textContent = "";
      const bad = (k, m) => { errs[k].textContent = m; return true; };
      let failed = false;
      if (!title.value.trim()) failed = bad("title", "Give it a title.");
      if (!one.value.trim()) failed = bad("one", "Add a one-liner.");
      if (!div.value) failed = bad("div", "Choose a division.");
      if (!area.value) failed = bad("area", "Choose an area.");
      if (!picked.tools.size) failed = bad("tools", "Choose at least one AI tool.");
      const linkOk = (u) => /^https?:\/\/\S+$/i.test(u);
      if (main.value.trim() && !linkOk(main.value.trim())) failed = bad("main", "That link doesn't look right. It should start with https://");
      if (others.value.split(/\r?\n/).map((x) => x.trim()).filter(Boolean).some((u) => !linkOk(u))) failed = bad("others", "One of those links doesn't look right. Each should start with https://");
      if (failed) return;
      const body = { title: title.value, oneLiner: one.value, explanation: expl.value, division: div.value, area: area.value, businessUnits: [...picked.units], aiTools: [...picked.tools], logo, mainLink: main.value.trim(), otherLinks: others.value };
      if (canSetOwner && owner.value.trim()) body.owner = owner.value.trim();
      if (!editing) body.phase = "experiment";
      save.disabled = true;
      try {
        const r = await api(editing ? `/projects/${p.id}` : "/projects", editing ? "PUT" : "POST", body);
        close();
        if (editing) { toast("Changes saved"); await refresh(); } else { toast("Added to the lab"); await load(); go(`/p/${r.id}`); }
      } catch (e) { formErr.textContent = e.message; save.disabled = false; }
    } }, editing ? "Save changes" : "Add to the lab");

    setTimeout(() => title.focus(), 30);
    return h("div", { class: "modal-body form" },
      h("div", { class: "title-line" }, showLogo ? h("div", { class: "title-tile" }, tile, logoRm) : null, field("title", "Title", title)), sim,
      field("one", "One-liner", one),
      field("expl", "Explanation (optional)", expl),
      h("div", { class: "two" }, field("div", "Division", div), field("area", "Area", area)),
      field("units", "Business units (optional)", unitBox, "Leave empty if it's not for one brand, or choose Travelbase-wide."),
      field("tools", "AI tools", toolBox), h("div", { class: "addtool" }, addLink, addIn, addGo),
      field("main", "Main link (optional)", main, "The prototype or tool: Lovable preview, lab app, claude.ai page…"),
      field("others", "Other links (optional)", others),
      field("owner", "Owner", owner, canSetOwner ? (editing ? "Type a colleague's address to hand the project over." : "Defaults to you.") : "Only the owner or an admin can change this."),
      formErr,
      h("div", { class: "modal-foot" }, h("button", { class: "btn", type: "button", onclick: close }, "Cancel"), save));
  }, { wide: true });
}
