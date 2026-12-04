// Firestore: people and their roles, the allowed IPs, and an audit trail.
//
//   people/<email>      { email, roles[], github, githubId, updatedAt }
//   settings/access     { ips: [{ cidr, label }] , updatedAt, updatedBy }
//   audit/<auto>        { at, by, action, detail }
//   board_*             the board: see board/store.mjs
import { Firestore, FieldValue } from "@google-cloud/firestore";

export const db = new Firestore({ ignoreUndefinedProperties: true });
const people = db.collection("people");
const access = db.collection("settings").doc("access");
const audit = db.collection("audit");

export const normEmail = (e) => String(e ?? "").trim().toLowerCase();

export async function getPerson(email) {
  const snap = await people.doc(normEmail(email)).get();
  return snap.exists ? snap.data() : null;
}

export async function listPeople() {
  const snap = await people.orderBy("email").get();
  return snap.docs.map((d) => d.data());
}

export async function setRoles(email, roles, by) {
  const id = normEmail(email);
  await people.doc(id).set({ email: id, roles, updatedAt: FieldValue.serverTimestamp() }, { merge: true });
  await log(by, "roles.set", `${id}: ${roles.join(", ") || "none"}`);
}

export async function removePerson(email, by) {
  const id = normEmail(email);
  await people.doc(id).delete();
  await log(by, "person.removed", id);
}

export async function personByGithubId(githubId) {
  const snap = await people.where("githubId", "==", githubId).limit(1).get();
  return snap.empty ? null : snap.docs[0].data();
}

/** Link a GitHub account to one person. A GitHub account belongs to one person only. */
export async function linkGithub(email, login, githubId) {
  const id = normEmail(email);
  await db.runTransaction(async (tx) => {
    const taken = await tx.get(people.where("githubId", "==", githubId).limit(1));
    if (!taken.empty && taken.docs[0].id !== id) throw new Error("This GitHub account is linked to someone else.");
    tx.set(people.doc(id), { email: id, github: login, githubId, updatedAt: FieldValue.serverTimestamp() }, { merge: true });
  });
  await log(id, "github.linked", login);
}

export async function unlinkGithub(email) {
  const id = normEmail(email);
  await people.doc(id).set({ github: FieldValue.delete(), githubId: FieldValue.delete() }, { merge: true });
  await log(id, "github.unlinked", "");
}

export async function getAccess() {
  const snap = await access.get();
  return snap.exists ? snap.data() : { ips: [] };
}

export async function setAccess(ips, by) {
  await access.set({ ips, updatedAt: FieldValue.serverTimestamp(), updatedBy: by });
  await log(by, "ips.set", ips.map((i) => i.cidr).join(", "));
}

export async function log(by, action, detail) {
  await audit.add({ at: FieldValue.serverTimestamp(), by: normEmail(by), action, detail });
}

export async function recentAudit(limit = 30) {
  const snap = await audit.orderBy("at", "desc").limit(limit).get();
  return snap.docs.map((d) => {
    const a = d.data();
    return { ...a, at: a.at?.toDate?.() ?? null };
  });
}
