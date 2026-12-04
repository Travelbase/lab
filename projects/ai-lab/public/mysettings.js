// My settings: personal choices (look, notifications). Saved per person; the look is saved on this device.
import { h, api, toast, S } from "./app.js";

const THEME_KEY = "ailab-theme";
let forceStyle = null;
export function applyTheme() {
  const t = localStorage.getItem(THEME_KEY) || "system", root = document.documentElement;
  if (forceStyle) { forceStyle.remove(); forceStyle = null; }
  if (t === "light") { root.setAttribute("data-theme", "light"); return; }
  root.removeAttribute("data-theme");
  if (t === "dark") {   // dark even when the computer is set to light: reuse the dark rules without the media condition
    fetch(`${window.BASE}/app.css`).then((r) => r.text()).then((css) => {
      if (localStorage.getItem(THEME_KEY) !== "dark") return;
      forceStyle = document.createElement("style"); forceStyle.id = "force-dark"; forceStyle.textContent = css.replaceAll("@media (prefers-color-scheme: dark)", "@media all"); document.head.append(forceStyle);
    });
  }
}

let prefs = null, loading = false, failed = false;
async function loadPrefs() {
  if (loading) return; loading = true; failed = false;
  try { prefs = await api("/me/prefs"); } catch { failed = true; }
  loading = false; window.dispatchEvent(new Event("ailab-rerender"));
}

export function mySettingsView() {
  if (!prefs && !loading && !failed) loadPrefs();
  const cur = localStorage.getItem(THEME_KEY) || "system";
  const themeBtns = [["system", "System"], ["light", "Light"], ["dark", "Dark"]].map(([v, n]) => h("button", { type: "button", "aria-pressed": String(cur === v), onclick: () => { localStorage.setItem(THEME_KEY, v); applyTheme(); themeBtns.forEach((b, i) => b.setAttribute("aria-pressed", String(["system", "light", "dark"][i] === v))); toast("Look saved on this device"); } }, n));
  let notif;
  if (failed) notif = h("div", { class: "notice" }, h("span", { text: "Your choices couldn't be loaded. Try again." }), h("button", { class: "btn sm", type: "button", onclick: () => { failed = false; loadPrefs(); window.dispatchEvent(new Event("ailab-rerender")); } }, "Try again"));
  else if (!prefs) notif = h("div", { class: "skel", style: "height:160px" });
  else {
    const save = async () => { try { prefs = await api("/me/prefs", "PUT", { events: prefs.events }); toast("Saved"); } catch (e) { toast(e.message); } };
    notif = h("table", { class: "ntable" },
      h("thead", {}, h("tr", {}, h("th", { text: "Tell me when…" }), h("th", { text: "Email" }), h("th", { text: "Slack" }))),
      h("tbody", {}, prefs.events_list.map((e) => h("tr", {}, h("td", {}, h("div", { text: e.label }), h("div", { class: "muted small", text: `Sent to: ${e.note}` })),
        ["email", "slack"].map((ch) => h("td", { class: "ncell" }, h("input", { type: "checkbox", checked: prefs.events[e.key][ch], "aria-label": `${e.label}, by ${ch}`, onchange: (ev) => { prefs.events[e.key][ch] = ev.target.checked; save(); } })))))));
  }
  return h("main", { class: "page narrow" },
    h("div", { class: "pagehead" }, h("div", {}, h("h1", { text: "My settings" }), h("p", { text: S.data ? `${S.data.me.name} · ${S.data.me.email}` : "" }))),
    h("section", { class: "mycard" }, h("h2", { text: "Look" }), h("p", { class: "muted", text: "Dark or light. \"System\" follows your computer. This is remembered on this device." }), h("div", { class: "seg" }, themeBtns)),
    h("section", { class: "mycard" }, h("h2", { text: "Notifications" }),
      h("p", { class: "muted", text: "Choose what you want to hear about and where. Everything is on by default." }),
      h("div", { class: "notice soft" }, "Sending is switched off for now. Your choices are saved and will apply when notifications go live."), notif));
}
