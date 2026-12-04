// The board's data, in the portal's own Firestore database. Small on purpose: dozens of
// projects, so every page reads what it needs in one go.
//
//   board_items/<id>        a project on the board, from experiment to live
//   board_feedback/<id>     { itemId, author, kind, text, images[], status, archived, createdAt }
//   board_notes/<id>        { itemId, author, text, images[], createdAt }
//   board_events/<id>       { itemId, type, by, at, details }  the log
//   board_invitations/<id>  { itemId, person, role, invitedBy, status, createdAt }
//   board_requests/<id>     { itemId, person, role, status, createdAt }
//   board_opens/<item_person_day>  { itemId, person, at }  who opened it, once a day
//   board_lists/<id>        { kind: division|area|unit|tool, name, divisionId, order, active }
import { db } from "../store.mjs";
import { newId, startListRecords } from "./rules.mjs";

const col = (name) => db.collection(`board_${name}`);

export async function list(name) {
  return (await col(name).get()).docs.map((d) => ({ ...d.data(), id: d.id }));
}
export async function get(name, id) {
  const d = await col(name).doc(String(id)).get();
  return d.exists ? { ...d.data(), id } : null;
}
export async function set(name, id, obj) {
  const { id: _drop, ...rest } = obj;
  await col(name).doc(String(id)).set(rest);
}
export async function del(name, id) {
  await col(name).doc(String(id)).delete();
}
export async function add(name, obj) {
  const id = newId();
  await set(name, id, obj);
  return id;
}

/** Fill the lists on an empty database. */
export async function ensureLists() {
  if (!(await col("lists").limit(1).get()).empty) return;
  const batch = db.batch();
  for (const l of startListRecords()) {
    const { id, ...rest } = l;
    batch.set(col("lists").doc(id), rest);
  }
  await batch.commit();
}

/** Everything the board and the project pages need. Images stay in their documents but are not used here. */
export async function loadAll() {
  const names = ["items", "lists", "feedback", "notes", "invitations", "requests", "opens"];
  const all = await Promise.all(names.map(list));
  return Object.fromEntries(names.map((n, i) => [n, all[i]]));
}

export async function logEvent(item, type, by, details, at) {
  await add("events", { itemId: item.id, type, by, at, details: details || {} });
  item.lastActivityAt = Math.max(item.lastActivityAt || 0, at);
}
