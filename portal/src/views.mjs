// Server-rendered pages. Small on purpose: the lab is a handful of screens.
export const esc = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

const CSS = `
:root{--bg:#f7f7f5;--card:#fff;--ink:#1d1d1b;--muted:#6b6b66;--line:#e4e3de;--accent:#1f6f5c;--warn:#a8481c;--ok:#1f6f5c}
*{box-sizing:border-box}body{margin:0;font:15px/1.5 system-ui,-apple-system,Segoe UI,sans-serif;background:var(--bg);color:var(--ink)}
header{background:var(--card);border-bottom:1px solid var(--line)}
.bar{max-width:960px;margin:0 auto;padding:12px 20px;display:flex;gap:24px;align-items:center}
.brand{font-weight:700;letter-spacing:.2px}.brand span{color:var(--accent)}
nav a{color:var(--muted);text-decoration:none;margin-right:16px}nav a.on{color:var(--ink);font-weight:600}
.who{margin-left:auto;color:var(--muted);font-size:13px}
main{max-width:960px;margin:0 auto;padding:24px 20px 64px}
h1{font-size:22px;margin:0 0 16px}h2{font-size:16px;margin:28px 0 10px}
.card{background:var(--card);border:1px solid var(--line);border-radius:10px;padding:16px 18px;margin-bottom:12px}
.row{display:flex;gap:12px;align-items:center;flex-wrap:wrap}.grow{flex:1}
.muted{color:var(--muted)}.small{font-size:13px}
table{width:100%;border-collapse:collapse;background:var(--card);border:1px solid var(--line);border-radius:10px;overflow:hidden}
th,td{text-align:left;padding:9px 12px;border-bottom:1px solid var(--line);vertical-align:middle}th{font-size:13px;color:var(--muted);font-weight:600}
tr:last-child td{border-bottom:0}
input[type=text],input[type=email]{padding:7px 9px;border:1px solid var(--line);border-radius:6px;font:inherit;min-width:200px}
button{font:inherit;padding:7px 12px;border-radius:6px;border:1px solid var(--line);background:var(--card);cursor:pointer}
button.primary{background:var(--accent);border-color:var(--accent);color:#fff}button.danger{color:var(--warn)}
form.inline{display:inline}
.pill{display:inline-block;font-size:12px;padding:1px 8px;border-radius:99px;border:1px solid var(--line);color:var(--muted)}
.pill.ok{color:var(--ok);border-color:var(--ok)}.pill.bad{color:var(--warn);border-color:var(--warn)}
.flash{padding:10px 14px;border-radius:8px;margin-bottom:16px;border:1px solid var(--line);background:var(--card)}
.flash.err{border-color:var(--warn);color:var(--warn)}
.lead{color:var(--muted);margin:-6px 0 8px;max-width:680px}
ol.steps{list-style:none;padding:0;margin:0;counter-reset:step var(--start,0)}
ol.steps li{counter-increment:step;position:relative;padding-left:56px}
ol.steps li::before{content:counter(step);position:absolute;left:16px;top:15px;width:26px;height:26px;border-radius:50%;background:var(--accent);color:#fff;font-weight:600;font-size:13px;display:flex;align-items:center;justify-content:center}
ol.steps li .muted{margin-top:2px}
.prompt{position:relative;margin-top:10px}.prompt pre{margin:0;background:#efeee9;border-radius:8px;padding:12px 14px;font-size:13px;white-space:pre-wrap}
.prompt .copy{position:absolute;top:8px;right:8px;font-size:13px;padding:3px 10px}
.card.warn{border-color:var(--warn)}.card.warn b{color:var(--warn)}
.faq details{padding:0}.faq summary{cursor:pointer;padding:14px 18px;font-weight:600;list-style-position:inside}.faq details p{margin:0 18px 12px;color:var(--muted)}.faq details p:first-of-type{margin-top:-4px}
ul.rules{padding-left:20px}ul.rules li{margin-bottom:6px}
a{color:var(--accent)}code{background:#efeee9;padding:1px 5px;border-radius:4px;font-size:13px}
`;

export function page({ title, active, email, flash, body }) {
  const nav = [
    ["/", "Projects"],
    ["/start", "Start here"],
    ["/reviews", "Reviews"],
    ["/me", "Profile"],
    ["/settings", "Settings"],
  ]
    .map(([href, label]) => `<a href="${href}"${active === href ? ' class="on"' : ""}>${label}</a>`)
    .join("");
  const f = flash?.msg ? `<div class="flash">${esc(flash.msg)}</div>` : flash?.err ? `<div class="flash err">${esc(flash.err)}</div>` : "";
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)} · Travelbase Lab</title><style>${CSS}</style></head><body>
<header><div class="bar"><div class="brand">Travelbase <span>Lab</span></div><nav>${nav}</nav>
<div class="who">${esc(email)} · <a href="/__auth/logout">Sign out</a></div></div></header>
<main>${f}${body}</main></body></html>`;
}

export const pill = (text, kind = "") => `<span class="pill ${kind}">${esc(text)}</span>`;

export const button = (action, label, { hidden = {}, kind = "", confirm } = {}) =>
  `<form class="inline" method="post" action="${esc(action)}"${confirm ? ` onsubmit="return confirm('${esc(confirm)}')"` : ""}>${Object.entries(hidden)
    .map(([k, v]) => `<input type="hidden" name="${esc(k)}" value="${esc(v)}">`)
    .join("")}<button class="${kind}">${esc(label)}</button></form>`;
