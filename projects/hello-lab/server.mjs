// The example project, and the page that explains how a project gets into the lab.
// The gateway signs people in and sends their address in X-Forwarded-Email.
import { createServer } from "node:http";

const PORT = process.env.PORT || 8080;
const BASE = process.env.BASE_PATH || "/a/hello-lab";
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

// "simon.vandeweghe@travelbase.eu" -> "Simon"
const firstName = (email) => {
  const w = String(email ?? "").split("@")[0].split(/[._-]/)[0];
  return w ? w[0].toUpperCase() + w.slice(1) : "there";
};

const page = (email) => `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Hello Lab</title>
<style>
body{margin:0;font:16px/1.55 system-ui,-apple-system,Segoe UI,sans-serif;background:#f7f7f5;color:#1d1d1b}
main{max-width:680px;margin:0 auto;padding:48px 20px 72px}
h1{font-size:32px;margin:0 0 6px}h2{font-size:18px;margin:36px 0 12px}
.muted{color:#6b6b66}a{color:#1f6f5c}
.card{background:#fff;border:1px solid #e4e3de;border-radius:10px;padding:14px 18px;margin-bottom:10px}
ol{padding-left:22px}ol li{margin-bottom:10px}
dl{margin:0}dt{font-weight:600}dd{margin:0 0 12px;color:#6b6b66}
code{background:#efeee9;padding:1px 5px;border-radius:4px;font-size:14px}
.cta{display:inline-block;margin-top:8px;background:#1f6f5c;color:#fff;text-decoration:none;padding:9px 16px;border-radius:6px}
</style></head><body><main>

<h1>Hello, ${esc(firstName(email))}</h1>
<p class="muted">You're signed in as ${esc(email ?? "nobody")}. The lab told this page who you are, so it never had to ask.</p>

<p>This is Hello Lab, the example project. Every project in the lab starts as a copy of this one.
You don't copy anything yourself: Claude does that for you.</p>

<h2>How your project gets here</h2>
<ol>
<li>You build something with Claude on your laptop, the way you always do.</li>
<li>When you want colleagues to use it, you give Claude the prompt from <a href="/start">Start here</a>.</li>
<li>Claude makes a copy of this example, gives it your project's name, and puts what you built inside.</li>
<li>Claude starts the copy on your laptop. You open it in your browser and click around. It looks the way it will in the lab.</li>
<li>Claude shows you the files it wants to send. You check there's nothing private in there, and say ok.</li>
<li>Claude sends it to the lab. A reviewer reads it and puts it live.</li>
<li>Your project shows up on the <a href="/">Projects</a> page. Colleagues open it there, signed in like you are now.</li>
</ol>

<h2>What's in this example</h2>
<div class="card"><dl>
<dt>A name card</dt>
<dd>What the project is called, one line about what it does, and who owns it. The lab reads it to list your project on Projects.</dd>
<dt>A recipe</dt>
<dd>How the lab's server starts your app. Claude writes it to fit what you built.</dd>
<dt>The app itself</dt>
<dd>Here it's tiny: this one page. In your copy, it's what you made with Claude.</dd>
</dl></div>
<p class="muted">That's all a project needs. No login of its own: the lab already signs colleagues in, as this page shows.</p>

<a class="cta" href="/start">Start here</a>
</main></body></html>`;

createServer((req, res) => {
  const path = new URL(req.url, "http://x").pathname;
  if (path !== BASE && path !== `${BASE}/`) {
    res.writeHead(404, { "content-type": "text/plain" }).end("Not found");
    return;
  }
  res.writeHead(200, { "content-type": "text/html; charset=utf-8" }).end(page(req.headers["x-forwarded-email"]));
}).listen(PORT);
