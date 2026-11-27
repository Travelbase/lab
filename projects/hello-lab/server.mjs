// The smallest lab project: one page under /a/hello-lab/.
// The gateway signs people in and sends their address in X-Forwarded-Email.
import { createServer } from "node:http";

const PORT = process.env.PORT || 8080;
const BASE = process.env.BASE_PATH || "/a/hello-lab";
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

createServer((req, res) => {
  const path = new URL(req.url, "http://x").pathname;
  if (path !== BASE && path !== `${BASE}/`) {
    res.writeHead(404, { "content-type": "text/plain" }).end("Not found");
    return;
  }
  const who = req.headers["x-forwarded-email"] || "stranger";
  res.writeHead(200, { "content-type": "text/html; charset=utf-8" }).end(`<!doctype html>
<html lang="en"><meta charset="utf-8"><title>Hello Lab</title>
<body style="font:16px system-ui;max-width:560px;margin:64px auto;padding:0 20px">
<h1>Hello, ${esc(who)}</h1>
<p>This project runs in the Travelbase Lab. Copy <code>projects/hello-lab</code> to start your own.</p>
</body></html>`);
}).listen(PORT);
