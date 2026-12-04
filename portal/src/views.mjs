// Server-rendered pages. Small on purpose: the lab is a handful of screens.
export const esc = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

const CSS = `
:root{--bg:#f2f4f3;--card:#fff;--ink:#0a0a0a;--muted:#6b7280;--soft:#f4f4f5;--line:#e5e7e6;--accent:#1b9388;--accent-ink:#0f5f58;--accent-bg:#e3efee;
--warn:#c2410c;--warn-bg:#fff4ed;--ok:#15803d;--ai:#7c3aed;--ai-bg:#f3ebff;
--s-idea:#7c3aed;--s-experiment:#d97706;--s-beta:#2563eb;--s-live:#16a34a;--s-aborted:#9ca3af;--s-double:#9ca3af;
--shadow:0 1px 2px rgba(16,24,20,.06),0 2px 8px rgba(16,24,20,.05)}
*{box-sizing:border-box}html{-webkit-text-size-adjust:100%}
body{margin:0;font:14px/1.5 Inter,system-ui,-apple-system,"Segoe UI",sans-serif;background:var(--bg);color:var(--ink)}
button,input,select,textarea{font:inherit;color:inherit}
a{color:var(--accent)}:focus-visible{outline:2px solid var(--accent);outline-offset:2px}
h1,h2,h3{letter-spacing:-.01em}
header{background:var(--card);border-bottom:1px solid var(--line);position:sticky;top:0;z-index:20}
.bar{max-width:1000px;margin:0 auto;padding:0 20px;height:56px;display:flex;gap:20px;align-items:center}
.brand{display:flex;align-items:center;gap:9px;font-weight:700;font-size:15px;color:var(--ink);text-decoration:none;white-space:nowrap}
.brand .mark{width:26px;height:26px;border-radius:7px;background:linear-gradient(135deg,#1b9388,#0f5f58);color:#fff;display:grid;place-items:center;font-size:12px;font-weight:800;letter-spacing:.02em}
.brand span{color:var(--accent)}
nav{display:flex;gap:2px}nav a{color:var(--muted);text-decoration:none;padding:6px 12px;border-radius:8px;font-weight:500}
nav a:hover{color:var(--ink);background:var(--soft)}nav a.on{background:var(--accent-bg);color:var(--accent-ink)}
.who{margin-left:auto;display:flex;align-items:center;gap:10px;color:var(--muted);font-size:13px}.who a{color:var(--muted)}
@media(max-width:760px){.bar{gap:10px}nav{overflow-x:auto;min-width:0}nav a{white-space:nowrap;padding:6px 9px}.who span,.who a{display:none}.brand{font-size:0}.brand .mark{font-size:12px}}
main{max-width:1000px;margin:0 auto;padding:28px 20px 80px}
main.wide,body.wide .bar{max-width:1320px}
h1{font-size:24px;font-weight:700;margin:0 0 16px}h2{font-size:16px;font-weight:600;margin:28px 0 10px}
.card{background:var(--card);border:1px solid var(--line);border-radius:12px;padding:18px 20px;margin-bottom:14px}
.card>b:first-child,.card-title{display:block;font-size:15px;font-weight:600;margin-bottom:10px}
.row{display:flex;gap:10px;align-items:center;flex-wrap:wrap}.grow{flex:1}
.muted{color:var(--muted)}.small{font-size:13px}
table{width:100%;border-collapse:separate;border-spacing:0;background:var(--card);border:1px solid var(--line);border-radius:12px;overflow:hidden}
th,td{text-align:left;padding:10px 14px;border-bottom:1px solid var(--line);vertical-align:middle}th{font-size:12px;color:var(--muted);font-weight:600;text-transform:uppercase;letter-spacing:.04em;background:#fafbfa}
tr:last-child td{border-bottom:0}
input[type=text],input[type=email],input[type=url],input[type=number],input[type=search],select,textarea{height:36px;padding:0 11px;border:1px solid var(--line);border-radius:8px;background:var(--card);min-width:0}
input[type=text],input[type=email]{min-width:200px}
textarea{height:auto;min-height:88px;padding:9px 11px;width:100%;resize:vertical}
input:focus,select:focus,textarea:focus{outline:none;border-color:var(--accent);box-shadow:0 0 0 3px var(--accent-bg)}
button{height:36px;padding:0 14px;border-radius:8px;border:1px solid var(--line);background:var(--card);font-weight:500;cursor:pointer;white-space:nowrap}
button:hover{background:var(--soft)}
button.primary{background:var(--accent);border-color:var(--accent);color:#fff}button.primary:hover{background:#178277}
button.danger{color:var(--warn)}button.danger:hover{background:var(--warn-bg)}
button.ghost{border-color:transparent;background:transparent;color:var(--muted)}button.ghost:hover{background:var(--soft);color:var(--ink)}
a>button{color:var(--ink)}a>button.primary{color:#fff}
button.sm,.sm button,.sm details.pop>summary{height:28px;padding:0 10px;font-size:13px}
form.inline{display:inline}
.pill{display:inline-flex;align-items:center;gap:5px;height:22px;padding:0 9px;border-radius:999px;font-size:12px;font-weight:600;background:var(--soft);color:var(--muted);white-space:nowrap;vertical-align:middle}
.pill.ok{background:#e7f6ec;color:var(--ok)}.pill.bad{background:var(--warn-bg);color:var(--warn)}
.pill .dot{width:7px;height:7px;border-radius:50%;background:currentColor}
.st-idea{color:var(--s-idea)}.st-experiment{color:var(--s-experiment)}.st-beta{color:var(--s-beta)}.st-live{color:var(--s-live)}.st-aborted,.st-double{color:var(--s-aborted)}
.pill.status{background:color-mix(in srgb,currentColor 12%,#fff)}
.chip{display:inline-flex;align-items:center;height:20px;padding:0 7px;border-radius:5px;font-size:11.5px;font-weight:500;background:var(--ai-bg);color:var(--ai)}
.chip.lab{background:var(--accent-bg);color:var(--accent-ink)}
.chips{display:flex;flex-wrap:wrap;gap:4px}
.av{display:inline-grid;place-items:center;width:24px;height:24px;border-radius:50%;font-size:10.5px;font-weight:700;color:#fff;flex:none;border:2px solid #fff}
.av.lg{width:32px;height:32px;font-size:12px}.avs{display:inline-flex}.avs .av+.av{margin-left:-7px}
.flash{padding:11px 16px;border-radius:10px;margin-bottom:18px;border:1px solid #cfe7e4;background:var(--accent-bg);color:var(--accent-ink);font-weight:500}
.flash.err{border-color:#fed7c3;background:var(--warn-bg);color:var(--warn)}
.lead{color:var(--muted);margin:-8px 0 16px;max-width:680px}
ol.steps{list-style:none;padding:0;margin:0;counter-reset:step var(--start,0)}
ol.steps li{counter-increment:step;position:relative;padding-left:58px}
ol.steps li::before{content:counter(step);position:absolute;left:18px;top:17px;width:26px;height:26px;border-radius:50%;background:var(--accent);color:#fff;font-weight:600;font-size:13px;display:flex;align-items:center;justify-content:center}
ol.steps li .muted{margin-top:2px}
.prompt{position:relative;margin-top:10px}.prompt pre{margin:0;background:#f1f3f2;border-radius:8px;padding:12px 14px;font-size:13px;white-space:pre-wrap}
.prompt .copy{position:absolute;top:8px;right:8px;height:28px;font-size:13px;padding:0 10px}
.card.warn{border-color:#fed7c3}.card.warn b{color:var(--warn)}
.faq details{padding:0}.faq summary{cursor:pointer;padding:14px 18px;font-weight:600;list-style-position:inside}.faq details p{margin:0 18px 12px;color:var(--muted)}.faq details p:first-of-type{margin-top:-4px}
ul.rules{padding-left:20px}ul.rules li{margin-bottom:6px}
code{background:#eef1f0;padding:1px 6px;border-radius:5px;font-size:12.5px}
details>summary{cursor:pointer;color:var(--muted);font-size:13px;font-weight:500}details>summary:hover{color:var(--ink)}
details.inline{display:inline-block;position:relative}
details.pop>form{position:absolute;z-index:5;top:42px;left:0;background:var(--card);border:1px solid var(--line);border-radius:10px;padding:12px;box-shadow:0 8px 24px rgba(0,0,0,.08);min-width:340px}
details.pop>summary{list-style:none;display:inline-flex;align-items:center;height:36px;padding:0 14px;border:1px solid var(--line);border-radius:8px;background:var(--card);color:var(--ink)}
details.pop>summary::-webkit-details-marker{display:none}
/* the board */
.pagehead{display:flex;align-items:flex-end;gap:16px;flex-wrap:wrap;margin-bottom:18px}.pagehead h1{margin:0}.pagehead p{margin:4px 0 0;color:var(--muted)}
.filters{display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-bottom:18px}
.filters .search{position:relative;flex:0 1 320px}.filters .search input{width:100%;padding-left:34px}
.filters .search::before{content:"";position:absolute;left:12px;top:11px;width:11px;height:11px;border:2px solid var(--muted);border-radius:50%}
.filters .search::after{content:"";position:absolute;left:24px;top:23px;width:6px;height:2px;background:var(--muted);transform:rotate(45deg)}
.toggle{display:inline-flex;align-items:center;gap:6px;height:36px;padding:0 12px;border:1px solid var(--line);border-radius:8px;background:var(--card);font-weight:500;cursor:pointer;user-select:none}
.toggle input{accent-color:var(--accent);margin:0}
.cols{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:14px;align-items:start}
@media(max-width:1000px){.cols{grid-template-columns:repeat(2,minmax(0,1fr))}}@media(max-width:620px){.cols{grid-template-columns:1fr}}
.col{background:#e8edeb;border-radius:14px;padding:14px 12px 4px;border-top:4px solid var(--c);min-height:180px}
.col .stage{font:600 11px/1 ui-monospace,SFMono-Regular,Menlo,monospace;letter-spacing:.08em;text-transform:uppercase;color:var(--c)}
.col h2{margin:6px 0 2px;font-size:18px;display:flex;align-items:center;gap:8px}.col h2 .n{margin-left:auto;font-size:12px;font-weight:600;color:var(--muted);background:#fff;border-radius:999px;padding:1px 8px}
.col .hint{font-size:13px;color:var(--muted);margin-bottom:12px;min-height:20px}
.tile{display:block;background:var(--card);border:1px solid transparent;border-radius:10px;padding:13px 14px;margin-bottom:10px;color:inherit;text-decoration:none;box-shadow:var(--shadow);transition:border-color .12s,transform .12s}
.tile:hover{border-color:var(--c,var(--accent));transform:translateY(-1px)}
.tile .t{font-weight:600;font-size:14.5px;line-height:1.3}.tile .o{color:var(--muted);font-size:13px;margin:3px 0 8px;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.tile .meta{font-size:12px;color:var(--muted);margin-top:6px}
.tile .foot{display:flex;align-items:center;gap:8px;margin-top:10px;font-size:12px;color:var(--muted)}.tile .foot .grow{text-align:right}
.tile .nobody{font-size:12px;color:var(--s-idea);font-weight:500}
.empty{border:1.5px dashed #c9d2ce;border-radius:10px;padding:16px;font-size:13px;color:var(--muted);text-align:center;margin-bottom:10px}
.parked{display:grid;grid-template-columns:repeat(auto-fill,minmax(260px,1fr));gap:10px}.parked .tile{opacity:.85}
.waiting{border-left:4px solid var(--accent)}
.waiting .row+.row{border-top:1px solid var(--line);padding-top:10px;margin-top:10px}
/* the project page */
.crumbs{font-size:13px;margin-bottom:14px}.crumbs a{color:var(--muted);text-decoration:none}.crumbs a:hover{color:var(--ink)}
.hero{display:flex;gap:18px;align-items:flex-start;margin-bottom:18px}
.icon{width:64px;height:64px;border-radius:16px;display:grid;place-items:center;font-size:22px;font-weight:800;flex:none;background:color-mix(in srgb,var(--c) 14%,#fff);color:var(--c);box-shadow:var(--shadow)}
.hero h1{margin:0;font-size:26px;display:flex;align-items:center;gap:10px;flex-wrap:wrap}.hero .lead{margin:4px 0 0}
.actions{display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-bottom:20px}
.split{display:grid;grid-template-columns:minmax(0,1fr) 340px;gap:20px;align-items:start}@media(max-width:960px){.split{grid-template-columns:1fr}}
.kpis{display:grid;grid-template-columns:repeat(4,1fr);gap:10px;margin-bottom:14px}@media(max-width:700px){.kpis{grid-template-columns:repeat(2,1fr)}}
.kpis .card{margin:0;padding:14px 16px}.kpis .card b{margin:0;display:block;font-size:22px;font-weight:700;letter-spacing:-.02em}.kpis span{font-size:12px;color:var(--muted)}
.bar-progress{height:6px;border-radius:99px;background:var(--soft);overflow:hidden;margin:4px 0 12px}.bar-progress i{display:block;height:100%;background:var(--c,var(--accent))}
ul.checklist{list-style:none;padding:0;margin:0}ul.checklist li{padding:5px 0}ul.checklist label{display:flex;gap:9px;align-items:flex-start;cursor:pointer}
ul.checklist input{accent-color:var(--accent);margin-top:3px}ul.checklist .on{color:var(--muted);text-decoration:line-through}
.field{margin-bottom:16px}.field>label{display:block;font-weight:600;font-size:13.5px;margin-bottom:5px}.field .muted{font-size:12.5px;margin-top:3px}
.field input[type=text],.field input[type=url],.field input[type=email],.field select{width:100%}
form.sheet{max-width:780px}
.checks{display:flex;flex-wrap:wrap;gap:6px}
.checks label{display:inline-flex;align-items:center;gap:6px;height:32px;padding:0 11px;border:1px solid var(--line);border-radius:8px;background:var(--card);cursor:pointer;font-size:13px}
.checks label:has(input:checked){border-color:var(--accent);background:var(--accent-bg);color:var(--accent-ink)}
.checks input{accent-color:var(--accent);margin:0}
.choice{display:flex;gap:10px;flex-wrap:wrap}.choice label{flex:1 1 220px;border:1px solid var(--line);border-radius:10px;padding:12px 14px;cursor:pointer;background:var(--card)}
.choice label:has(input:checked){border-color:var(--accent);background:var(--accent-bg)}.choice b{display:block}.choice input{accent-color:var(--accent)}
.kinds{display:flex;gap:6px;flex-wrap:wrap;margin:4px 0 10px}.kinds label{display:inline-flex;align-items:center;gap:6px;height:30px;padding:0 11px;border:1px solid var(--line);border-radius:999px;cursor:pointer;font-size:13px;font-weight:500}
.kinds label:has(input:checked){border-color:var(--accent);background:var(--accent-bg);color:var(--accent-ink)}.kinds input{display:none}
.item{display:flex;gap:12px;border-top:1px solid var(--line);padding:14px 0}.item:first-child{border-top:0;padding-top:4px}.item>.body{flex:1;min-width:0}
.item .head{font-size:12.5px;color:var(--muted);display:flex;gap:6px;align-items:center;flex-wrap:wrap}.item .head b{color:var(--ink);font-weight:600}
.item.done .text{color:var(--muted)}
.item .acts{display:flex;gap:6px;flex-wrap:wrap;margin-top:8px}
.kind-issue{background:#fdecec;color:#b91c1c}.kind-improve{background:#e8f1fd;color:#1d4ed8}.kind-idea{background:var(--ai-bg);color:var(--ai)}
.text{white-space:pre-wrap;overflow-wrap:anywhere;margin-top:3px}
.shots{display:flex;gap:8px;flex-wrap:wrap;margin-top:8px}.shots img{height:96px;max-width:180px;object-fit:cover;border:1px solid var(--line);border-radius:8px}
.composer{border:1px solid var(--line);border-radius:10px;padding:10px;background:#fbfcfb}.composer textarea{border:0;background:transparent;padding:4px;min-height:70px}.composer textarea:focus{box-shadow:none}
.composer .tools{display:flex;align-items:center;gap:10px;border-top:1px solid var(--line);padding-top:8px;margin-top:4px}
.drop{outline:2px dashed var(--accent);outline-offset:2px}
.pending .shot{position:relative;display:inline-block}.pending .shot button{position:absolute;top:4px;right:4px;height:22px;padding:0 7px;font-size:12px}
.person{display:flex;align-items:center;gap:10px;padding:7px 0}.person .grow{min-width:0}.person .role{font-size:12px;color:var(--muted)}
.facts{display:grid;grid-template-columns:110px 1fr;gap:6px 10px;font-size:13px}.facts dt{color:var(--muted)}.facts dd{margin:0;overflow-wrap:anywhere}
.log div{display:flex;gap:10px;padding:5px 0;font-size:13px}.log span{color:var(--muted);white-space:nowrap;min-width:52px}
.banner{display:flex;gap:10px;align-items:center;padding:12px 16px;border-radius:10px;margin-bottom:18px;background:var(--warn-bg);border:1px solid #fed7c3;color:var(--warn);font-weight:500}
.tabs{display:flex;gap:4px;border-bottom:1px solid var(--line);margin:-4px 0 14px}.tabs b{padding:6px 2px;margin-right:14px;border-bottom:2px solid var(--accent);font-weight:600}
`;

export function page({ title, active, email, flash, body, wide = false, script = "" }) {
  const nav = [
    ["/", "Board"],
    ["/start", "Start here"],
    ["/reviews", "Reviews"],
    ["/me", "Profile"],
    ["/settings", "Settings"],
  ]
    .map(([href, label]) => `<a href="${href}"${active === href ? ' class="on"' : ""}>${label}</a>`)
    .join("");
  const f = flash?.msg ? `<div class="flash">${esc(flash.msg)}</div>` : flash?.err ? `<div class="flash err">${esc(flash.err)}</div>` : "";
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)} · Travelbase Lab</title><style>${CSS}</style></head><body${wide ? ' class="wide"' : ""}>
<header><div class="bar"><a class="brand" href="/"><span class="mark">TB</span>Travelbase <span>Lab</span></a><nav>${nav}</nav>
<div class="who">${avatar(email)}<span>${esc(email)}</span><a href="/__auth/logout">Sign out</a></div></div></header>
<main${wide ? ' class="wide"' : ""}>${f}${body}</main>${script ? `<script>${script}</script>` : ""}</body></html>`;
}

export const pill = (text, kind = "") => `<span class="pill ${kind}">${esc(text)}</span>`;

export const button = (action, label, { hidden = {}, kind = "", confirm } = {}) =>
  `<form class="inline" method="post" action="${esc(action)}"${confirm ? ` onsubmit="return confirm('${esc(confirm)}')"` : ""}>${Object.entries(hidden)
    .map(([k, v]) => `<input type="hidden" name="${esc(k)}" value="${esc(v)}">`)
    .join("")}<button class="${kind}">${esc(label)}</button></form>`;

/** A round badge with someone's initials, in a colour of their own. */
export function avatar(email, size = "") {
  const local = String(email || "?").split("@")[0];
  const words = local.split(/[._-]/).filter(Boolean);
  const ini = ((words[0]?.[0] || "?") + (words.length > 1 ? words[words.length - 1][0] : "")).toUpperCase();
  let h = 0;
  for (const c of local) h = (h * 31 + c.charCodeAt(0)) % 360;
  return `<span class="av ${size}" style="background:hsl(${h} 45% 42%)" title="${esc(email)}">${esc(ini)}</span>`;
}
