// Storage. In the lab: the project's own Firestore database.
// On a laptop (no FIRESTORE_DATABASE): one JSON file, same calls, so the rest of the code never knows.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";

export const newId = () => crypto.randomBytes(10).toString("hex");

export async function openStore() {
  // In the lab (Cloud Run markers present) the database setting is required: no silent fallback to a temporary file.
  if (!process.env.FIRESTORE_DATABASE && (process.env.K_SERVICE || process.env.K_REVISION)) throw new Error("FIRESTORE_DATABASE is not set. Refusing to start without the project database.");
  if (process.env.FIRESTORE_DATABASE) {
    const { Firestore } = await import("@google-cloud/firestore");
    const db = new Firestore({ databaseId: process.env.FIRESTORE_DATABASE, ignoreUndefinedProperties: true });
    return {
      kind: "firestore",
      async list(col) { return (await db.collection(col).get()).docs.map((d) => ({ id: d.id, ...d.data() })); },
      async get(col, id) { const d = await db.collection(col).doc(id).get(); return d.exists ? { id, ...d.data() } : null; },
      async set(col, id, obj) { const { id: _drop, ...rest } = obj; await db.collection(col).doc(id).set(rest); },
      async del(col, id) { await db.collection(col).doc(id).delete(); },
    };
  }
  const file = process.env.AI_LAB_DATA_FILE || path.join(os.tmpdir(), "ai-lab-local-data.json");
  fs.mkdirSync(path.dirname(file), { recursive: true });
  let data = {};
  try { data = JSON.parse(fs.readFileSync(file, "utf8")); } catch { data = {}; }
  const save = () => { fs.writeFileSync(file + ".tmp", JSON.stringify(data)); fs.renameSync(file + ".tmp", file); };
  return {
    kind: "file", file,
    async list(col) { return Object.entries(data[col] || {}).map(([id, v]) => ({ id, ...v })); },
    async get(col, id) { const v = (data[col] || {})[id]; return v ? { id, ...v } : null; },
    async set(col, id, obj) { const { id: _drop, ...rest } = obj; (data[col] ||= {})[id] = JSON.parse(JSON.stringify(rest)); save(); },
    async del(col, id) { if (data[col]) { delete data[col][id]; save(); } },
  };
}
