// The projects that are live: the manifests the deploy workflow copied to the
// registry bucket, the same files the lab gateway routes by.
import { Storage } from "@google-cloud/storage";
import yaml from "js-yaml";

const BUCKET = process.env.REGISTRY_BUCKET || "travelbase-lab-registry";
const storage = new Storage();

export async function liveProjects() {
  const [files] = await storage.bucket(BUCKET).getFiles();
  const out = [];
  for (const f of files.filter((f) => f.name.endsWith(".yaml"))) {
    const [buf] = await f.download();
    try {
      const m = yaml.load(buf.toString("utf8"));
      out.push({
        id: m.id,
        name: m.name ?? m.id,
        description: m.description ?? "",
        github: m.owner?.github ?? "",
        updated: f.metadata.updated ? new Date(f.metadata.updated) : null,
      });
    } catch {
      // A manifest the checks let through always parses; skip anything else.
    }
  }
  return out.sort((a, b) => a.name.localeCompare(b.name));
}
