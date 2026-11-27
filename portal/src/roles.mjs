// Who may do what in the lab. Pure functions, covered by test/roles.test.mjs.
//
// Everyone who gets past the gateway (an allowed IP and a Travelbase sign-in)
// may open lab projects. Roles add to that:
//   builder  - links a GitHub account; their pull requests can go live
//   reviewer - approves a builder's pull request, which puts it live
//   admin    - edits the allowed IPs and the roles, and may approve their own work
export const ROLES = ["admin", "reviewer", "builder"];

export const has = (person, role) => Boolean(person?.roles?.includes(role));

export const isAdmin = (person) => has(person, "admin");

export const isReviewer = (person) => has(person, "reviewer") || isAdmin(person);

/**
 * May `approver` put this pull request live?
 * `author` is the person whose linked GitHub account opened it, or null.
 * Returns null when allowed, else the reason it is not.
 */
export function approvalBlocker(approver, author) {
  if (!isReviewer(approver)) return "You need the reviewer role to approve.";
  if (!author) return "The author has not linked this GitHub account in the lab.";
  if (!has(author, "builder")) return "The author does not have the builder role.";
  if (author.email === approver.email && !isAdmin(approver)) return "Someone else has to approve your own work.";
  return null;
}

/** Keep only known roles, once each, in a fixed order. */
export function cleanRoles(roles) {
  const wanted = new Set([].concat(roles ?? []));
  return ROLES.filter((r) => wanted.has(r));
}

/** Refuse a role change that leaves the lab without an admin. */
export function leavesAnAdmin(people, email, newRoles) {
  return people.some((p) => (p.email === email ? newRoles.includes("admin") : isAdmin(p)));
}
