// The rules a pull request must meet before it can go live. Pure functions.
//
// Two places run them. The `checks` job on GitHub gives the builder quick
// feedback, but a pull request can rewrite its own workflow, so that is a
// courtesy, not the wall. The portal runs them again on approval, from main's
// code and GitHub's own record of the pull request; that is the wall.
// 3-26 characters, ending in a letter or digit, no double dash. Each project
// runs as the service account prj-<id> with the Firestore database prj-<id>,
// and Google caps a service account name at 30 characters. Its secrets are
// named prj-<id>--<name>, so a double dash would let one project's name
// start another's secret prefix.
export const PROJECT_ID_RE = /^[a-z][a-z0-9-]{1,24}[a-z0-9]$/;
export const GCP_PROJECT = "travelbase-lab";
export const REGION = "europe-west1";

/** "projects/hello-lab/src/x.js" -> "hello-lab"; anything else -> null. */
export function projectOf(path) {
  return path.match(/^projects\/([^/]+)\//)?.[1] ?? null;
}

/** Everything wrong with one project's manifest, as sentences. */
export function manifestErrors(m, id) {
  const e = [];
  const where = `projects/${id}/travelbase.app.yaml`;
  if (!PROJECT_ID_RE.test(id) || id.includes("--")) {
    e.push(`"${id}" is not a valid project name: 3-26 lowercase letters, digits and single dashes, starting with a letter and ending with a letter or digit.`);
  }
  if (id.startsWith("lab-")) e.push(`Project names starting with "lab-" are reserved for the lab itself.`);
  if (!m || typeof m !== "object") return [...e, `${where} is missing or is not YAML.`];
  if (m.id !== id) e.push(`${where}: id must be "${id}", the folder name.`);
  if (!m.name || typeof m.name !== "string") e.push(`${where}: name is required.`);
  if (m.type !== "internal-tool") e.push(`${where}: type must be internal-tool.`);
  if (!m.owner?.github) e.push(`${where}: owner.github must be your GitHub username.`);
  const r = m.runtime ?? {};
  if (r.primary !== "cloud-run") e.push(`${where}: runtime.primary must be cloud-run.`);
  if (r.gcp_project !== GCP_PROJECT) e.push(`${where}: runtime.gcp_project must be ${GCP_PROJECT}.`);
  if (r.cloud_run_service !== id) e.push(`${where}: runtime.cloud_run_service must be "${id}".`);
  if (r.region !== REGION) e.push(`${where}: runtime.region must be ${REGION}.`);
  if (r.websockets) e.push(`${where}: websockets are not available in the lab yet.`);
  // Anything else would take the project out from behind the Travelbase sign-in.
  if (m.auth?.mode !== "google-workspace") e.push(`${where}: auth.mode must be google-workspace.`);
  return e;
}

const same = (a, b) => String(a ?? "").toLowerCase() === String(b ?? "").toLowerCase();

/**
 * Everything that stops this pull request, as sentences.
 *
 * @param {object} pr
 * @param {string} pr.author        GitHub login that opened the pull request
 * @param {boolean} pr.authorIsAdmin a lab admin may also change the lab itself
 * @param {string[]} pr.paths        every changed path (renames: both sides)
 * @param {Map<string, {base: object|null, head: object|null, dockerfile: boolean, remains: boolean}>} pr.projects
 *        per touched project: its manifest on main, at the pull request's head,
 *        whether the head has a Dockerfile, and whether any file of it remains
 */
export function pullErrors({ author, authorIsAdmin, paths, projects }) {
  const e = [];
  const outside = paths.filter((p) => !projectOf(p));
  if (outside.length && !authorIsAdmin) {
    e.push(`Only files under projects/<your-project>/ may change. Also changed: ${outside.slice(0, 5).join(", ")}${outside.length > 5 ? ", ..." : ""}.`);
  }
  for (const [id, { base, head, dockerfile, remains }] of projects) {
    // An existing project belongs to whoever owns it on main. A new one to whoever adds it.
    const owner = base?.owner?.github ?? head?.owner?.github;
    if (!same(owner, author) && !authorIsAdmin) e.push(`projects/${id} belongs to ${owner ?? "nobody"}, not to ${author}.`);
    if (base && head && !same(base.owner?.github, head.owner?.github) && !authorIsAdmin) {
      e.push(`projects/${id}: only an admin can hand a project to someone else.`);
    }
    if (!remains) continue; // the whole folder is removed
    e.push(...manifestErrors(head, id));
    if (!dockerfile) e.push(`projects/${id}/Dockerfile is missing.`);
  }
  return e;
}
