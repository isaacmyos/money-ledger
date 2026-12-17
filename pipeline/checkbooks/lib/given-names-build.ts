// Builds pipeline/checkbooks/lib/given-names.json, the given-name list the person-name detector
// reads, from the Census Bureau's 1990 name-frequency files (public domain). Run by hand when the
// list should change: npx tsx pipeline/checkbooks/lib/given-names-build.ts [--offline]
import { join } from "node:path";
import { readFileSync } from "node:fs";
import { readManifest, sortedManifest } from "../../lib/manifest.ts";
import { writeJsonIfChanged } from "../../lib/json.ts";
import { cacheFile } from "../../lib/fetch/index.ts";

const REPO = join(import.meta.dirname, "..", "..", "..");
const FILES = [
  ["https://www2.census.gov/topics/genealogy/1990surnames/dist.male.first", "male"],
  ["https://www2.census.gov/topics/genealogy/1990surnames/dist.female.first", "female"],
] as const;

async function main(): Promise<void> {
  const manifestPath = join(REPO, "data/raw-manifests/checkbooks-names.json");
  const manifest = readManifest(manifestPath, "checkbooks-names");
  const options = {
    repoRoot: REPO,
    manifest,
    today: new Date().toISOString().slice(0, 10),
    offline: process.argv.includes("--offline"),
    log: console.log,
  };
  const names = new Set<string>();
  const files: { url: string; sha256: string }[] = [];
  for (const [url, label] of FILES) {
    const rel = `data/raw/checkbooks/names/${label}.first`;
    const entry = await cacheFile(options, url, rel, `Census 1990 ${label} first names`);
    files.push({ url, sha256: entry.sha256 });
    for (const line of readFileSync(join(REPO, rel), "utf8").split("\n")) {
      const name = line.trim().split(/\s+/)[0] ?? "";
      if (/^[A-Z]{3,}$/.test(name)) names.add(name);
    }
  }
  await writeJsonIfChanged(join(import.meta.dirname, "given-names.json"), {
    source:
      "US Census Bureau, 1990 Census name files (dist.male.first, dist.female.first), public domain",
    files,
    names: [...names].sort(),
  });
  await writeJsonIfChanged(manifestPath, sortedManifest(manifest));
  console.log(`${names.size} given names`);
}

await main();
