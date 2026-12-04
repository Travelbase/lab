// "Connect your own Claude": a small MCP server (Streamable HTTP, stateless) living inside the AI Lab.
// It has no login of its own and no shortcut around the lab: the person is whoever the lab's gateway says
// (X-Forwarded-Email). Every tool calls the same server actions as the screens, so the permission rules
// are identical, and what Claude does is logged "via Claude".
const PHASES = ["experiment", "beta", "live", "stopped"];
const str = (d) => ({ type: "string", description: d });
const TOOLS = [
  { name: "list_options", description: "List the choices for new and edited projects: divisions, areas (with their division), business units and AI tools. Use these names in create_project and update_project.", inputSchema: { type: "object", properties: {} } },
  { name: "search_projects", description: "List or search AI Lab projects by words in the title or one-liner and/or by phase.", inputSchema: { type: "object", properties: { query: str("Words to look for (optional)"), phase: { type: "string", enum: PHASES, description: "Only this phase (optional)" } } } },
  { name: "get_project", description: "Read one project in full: details, team, KPIs, notes, feedback and its log.", inputSchema: { type: "object", properties: { id: str("Project id from search_projects") }, required: ["id"] } },
  { name: "create_project", description: "Create a new project. It starts in Experiment and you become the owner.", inputSchema: { type: "object", properties: { title: str("Title (max 120 characters)"), oneLiner: str("One line about it (max 200)"), explanation: str("Longer explanation (optional)"), division: str("Division name"), area: str("Area name inside that division"), aiTools: { type: "array", items: { type: "string" }, description: "AI tool names, at least one (new names are added)" }, businessUnits: { type: "array", items: { type: "string" }, description: "Business unit names (optional)" }, mainLink: str("Link to open the tool (optional)") }, required: ["title", "oneLiner", "division", "area", "aiTools"] } },
  { name: "update_project", description: "Change details of a project you own or build. Only the fields you give are changed.", inputSchema: { type: "object", properties: { id: str("Project id"), title: str("New title"), oneLiner: str("New one-liner"), explanation: str("New explanation"), division: str("Division name"), area: str("Area name"), aiTools: { type: "array", items: { type: "string" } }, businessUnits: { type: "array", items: { type: "string" } }, mainLink: str("New main link") }, required: ["id"] } },
  { name: "add_feedback", description: "Leave feedback on a project. Kind: improve (minor changes to optimise the workflow), issue (bugs and things that don't work) or idea (suggestions and other features).", inputSchema: { type: "object", properties: { projectId: str("Project id"), kind: { type: "string", enum: ["improve", "issue", "idea"] }, text: str("The feedback") }, required: ["projectId", "kind", "text"] } },
  { name: "add_note", description: "Add a note to a project (free comment, not feedback).", inputSchema: { type: "object", properties: { projectId: str("Project id"), text: str("The note") }, required: ["projectId", "text"] } },
];

const find = (lists, kind, name, divisionId) => { const n = String(name || "").trim().toLowerCase(); return lists.find((l) => l.kind === kind && (l.name.toLowerCase() === n || l.id === name) && (!divisionId || l.divisionId === divisionId)); };

async function runTool(name, a, call) {
  const boot = async () => (await call("GET", "/bootstrap")).lists;
  const fields = async (a, base = {}) => {
    const lists = await boot(); const out = { ...base };
    for (const k of ["title", "oneLiner", "explanation", "mainLink"]) if (a[k] !== undefined) out[k] = a[k];
    if (a.division !== undefined || a.area !== undefined) {
      const dv = find(lists, "division", a.division ?? out._divisionName); if (!dv) throw new Error(`Unknown division "${a.division}". Call list_options.`);
      const ar = find(lists, "area", a.area ?? out._areaName, dv.id); if (!ar) throw new Error(`Unknown area "${a.area}" in ${dv.name}. Call list_options.`);
      out.division = dv.id; out.area = ar.id;
    }
    if (a.businessUnits !== undefined) out.businessUnits = a.businessUnits.map((n) => { const u = find(lists, "unit", n); if (!u) throw new Error(`Unknown business unit "${n}". Call list_options.`); return u.id; });
    if (a.aiTools !== undefined) { out.aiTools = []; for (const n of a.aiTools) { const t = find(lists, "tool", n); out.aiTools.push(t ? t.id : (await call("POST", "/tools", { name: n })).id); } }
    delete out._divisionName; delete out._areaName; return out;
  };
  switch (name) {
    case "list_options": { const l = await boot(); const on = (k) => l.filter((x) => x.kind === k && x.active).sort((a, b) => a.order - b.order);
      return { divisions: on("division").map((d) => d.name), areas: on("area").map((x) => ({ name: x.name, division: l.find((d) => d.id === x.divisionId)?.name })), businessUnits: on("unit").map((x) => x.name), aiTools: on("tool").map((x) => x.name) }; }
    case "search_projects": { const b = await call("GET", "/bootstrap"); const q = String(a.query || "").toLowerCase(); const nm = (id) => b.lists.find((l) => l.id === id)?.name;
      return b.projects.filter((p) => (!a.phase || p.phase === a.phase) && (!q || `${p.title} ${p.oneLiner}`.toLowerCase().includes(q))).slice(0, 30)
        .map((p) => ({ id: p.id, title: p.title, oneLiner: p.oneLiner, phase: p.phase, division: nm(p.division), area: nm(p.area), owner: p.owner?.name, feedback: p.feedback, myRole: p.myRole })); }
    case "get_project": { const p = await call("GET", `/projects/${a.id}`); const b = await call("GET", "/bootstrap"); const nm = (id) => b.lists.find((l) => l.id === id)?.name;
      const { logo, ...rest } = p; return { ...rest, division: nm(p.division), area: nm(p.area), businessUnits: (p.businessUnits || []).map(nm), aiTools: (p.aiTools || []).map(nm), log: (p.events || p.log || []).slice(0, 15) }; }
    case "create_project": { const body = await fields(a); const r = await call("POST", "/projects", body); return { id: r.id, message: "Project created in Experiment." }; }
    case "update_project": {
      const p = await call("GET", `/projects/${a.id}`); const lists = await boot();
      const base = { title: p.title, oneLiner: p.oneLiner, explanation: p.explanation, division: p.division, area: p.area, businessUnits: p.businessUnits, aiTools: p.aiTools, mainLink: p.mainLink, otherLinks: (p.otherLinks || []).join("\n"),
        _divisionName: lists.find((l) => l.id === p.division)?.name, _areaName: lists.find((l) => l.id === p.area)?.name };
      await call("PUT", `/projects/${a.id}`, await fields(a, base)); return { message: "Project updated." }; }
    case "add_feedback": await call("POST", `/projects/${a.projectId}/feedback`, { kind: a.kind, text: a.text }); return { message: "Feedback added." };
    case "add_note": await call("POST", `/projects/${a.projectId}/notes`, { text: a.text }); return { message: "Note added." };
    default: throw new Error(`Unknown tool ${name}`);
  }
}

// One JSON-RPC message in, one out (or null for notifications).
export async function handleMcp(msg, call) {
  const reply = (result) => ({ jsonrpc: "2.0", id: msg.id, result });
  const error = (code, message) => ({ jsonrpc: "2.0", id: msg.id ?? null, error: { code, message } });
  if (msg.method === "initialize") return reply({ protocolVersion: msg.params?.protocolVersion || "2025-03-26", capabilities: { tools: {} }, serverInfo: { name: "ai-lab", version: "1.0.0" }, instructions: "Travelbase AI Lab. Everything you do here is done as the signed-in person, follows their permissions, and is logged \"via Claude\"." });
  if (msg.method === "ping") return reply({});
  if (msg.method?.startsWith("notifications/")) return null;
  if (msg.method === "tools/list") return reply({ tools: TOOLS });
  if (msg.method === "tools/call") {
    try { const out = await runTool(msg.params?.name, msg.params?.arguments || {}, call); return reply({ content: [{ type: "text", text: JSON.stringify(out, null, 1) }] }); }
    catch (e) { return reply({ isError: true, content: [{ type: "text", text: e.message || "That didn't work." }] }); }
  }
  return error(-32601, "Method not found");
}
