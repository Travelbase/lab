// Esteban's first lab project: a copy of hello-lab to test the route into the lab.
// The gateway signs people in and sends their address in X-Forwarded-Email.
import { createServer } from "node:http";

const PORT = process.env.PORT || 8080;
const BASE = process.env.BASE_PATH || "/a/esteban-hello";
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

// "esteban.dedecker@travelbase.eu" -> "Esteban"
const firstName = (email) => {
  const w = String(email ?? "").split("@")[0].split(/[._-]/)[0];
  return w ? w[0].toUpperCase() + w.slice(1) : "there";
};

const page = (email) => `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Esteban Hello</title>
<style>
body{margin:0;font:16px/1.55 system-ui,-apple-system,Segoe UI,sans-serif;background:#f7f7f5;color:#1d1d1b}
main{max-width:680px;margin:0 auto;padding:48px 20px 72px}
h1{font-size:32px;margin:0 0 6px}
.muted{color:#6b6b66}
.card{background:#fff;border:1px solid #e4e3de;border-radius:10px;padding:14px 18px;margin-top:24px}
</style></head><body><main>

<h1>Hello, ${esc(firstName(email))}</h1>
<p class="muted">You're signed in as ${esc(email ?? "nobody")}.</p>

<div class="card">
<p>This is a test project from Esteban. It proves the route from Claude Code into the lab works:
built on a laptop, sent in as a pull request, approved by a reviewer, and now running here.</p>
<p class="muted">Nothing else lives here yet. Real AI tools will follow the same route.</p>
</div>
</main></body></html>`;

createServer((req, res) => {
  const path = new URL(req.url, "http://x").pathname;
  if (path !== BASE && path !== `${BASE}/`) {
    res.writeHead(404, { "content-type": "text/plain" }).end("Not found");
    return;
  }
  res.writeHead(200, { "content-type": "text/html; charset=utf-8" }).end(page(req.headers["x-forwarded-email"]));
}).listen(PORT);
