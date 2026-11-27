// The `checks` job: quick feedback for the builder on a pull request.
// The portal runs the same rules again before anything goes live.
//
//   AUTHOR=<login> BASE=<sha> HEAD=<sha> node scripts/check-pr.mjs
import { execFileSync } from "node:child_process";
import { appendFileSync } from "node:fs";
import yaml from "../portal/node_modules/js-yaml/index.js";
import { pullErrors, projectOf } from "../portal/src/rules.mjs";

const { AUTHOR, BASE, HEAD } = process.env;
if (!AUTHOR || !BASE || !HEAD) throw new Error("AUTHOR, BASE and HEAD are required");

const git = (...args) => execFileSync("git", args, { encoding: "utf8", maxBuffer: 64 << 20 });
const tryGit = (...args) => {
  try {
    return execFileSync("git", args, { encoding: "utf8", maxBuffer: 64 << 20, stdio: ["ignore", "pipe", "ignore"] });
  } catch {
    return null;
  }
};
const load = (text) => {
  try {
    return text == null ? null : yaml.load(text);
  } catch {
    return null;
  }
};

// Name-status with renames: "R100\told\tnew" lists both sides.
const paths = git("diff", "--name-status", "-M", `${BASE}...${HEAD}`)
  .trim()
  .split("\n")
  .filter(Boolean)
  .flatMap((line) => line.split("\t").slice(1));

// Admins may change the lab itself. Read from main, so a pull request cannot add itself.
const admins = (tryGit("show", `${BASE}:.github/lab-admins`) ?? "")
  .split("\n")
  .map((l) => l.replace(/#.*/, "").trim().toLowerCase())
  .filter(Boolean);

const projects = new Map();
for (const id of new Set(paths.map(projectOf).filter(Boolean))) {
  const tree = (tryGit("ls-tree", "--name-only", HEAD, `projects/${id}/`) ?? "").trim().split("\n").filter(Boolean);
  projects.set(id, {
    base: load(tryGit("show", `${BASE}:projects/${id}/travelbase.app.yaml`)),
    head: load(tryGit("show", `${HEAD}:projects/${id}/travelbase.app.yaml`)),
    dockerfile: tree.includes(`projects/${id}/Dockerfile`),
    remains: tree.length > 0,
  });
}

const errors = pullErrors({ author: AUTHOR, authorIsAdmin: admins.includes(AUTHOR.toLowerCase()), paths, projects });

// Symlinks can point a build outside the project folder.
const links = tryGit("diff", "--diff-filter=AMT", "--raw", `${BASE}...${HEAD}`) ?? "";
for (const line of links.split("\n")) {
  const m = line.match(/^:\d+ 120000 \S+ \S+ \S+\t(.+)$/);
  if (m) errors.push(`${m[1]} is a symlink. Symlinks are not allowed.`);
}
// Large files belong in storage, not in git.
for (const p of paths) {
  const size = Number(tryGit("cat-file", "-s", `${HEAD}:${p}`) ?? 0);
  if (size > 5 * 1024 * 1024) errors.push(`${p} is larger than 5 MB.`);
}

const touched = [...projects.entries()].filter(([, v]) => v.remains).map(([id]) => id);
if (process.env.GITHUB_OUTPUT) {
  // Only valid names reach the build step; errors below stop the job before it anyway.
  appendFileSync(process.env.GITHUB_OUTPUT, `projects=${touched.filter((id) => /^[a-z][a-z0-9-]{2,29}$/.test(id)).join(" ")}\n`);
}
if (errors.length) {
  for (const e of errors) console.log(`::error::${e}`);
  process.exit(1);
}
console.log(`OK. Projects to build: ${touched.join(", ") || "none"}`);
