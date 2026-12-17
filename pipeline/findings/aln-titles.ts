// One title per Assistance Listing number, so a program has one name on every page and in every
// year (QA states-b P7, states-c 7 and 29, cities-a M12): auditees file their own program names,
// and some file agency names (Texas files "U.S. Department of Health and Human Services (HHS)" for
// every HHS program), "Various", or internal grant titles ("FY22-23 WIOA ADULT - AA-36324-...").
//
// The titles are USAspending's Assistance Listing titles, read from the flows pipeline's cached
// spending_by_category/cfda responses, and written to aln-titles.json so the findings pipeline runs
// without the flows cache.
//   npx tsx pipeline/findings/aln-titles.ts   (rewrites aln-titles.json from data/raw/flows/)
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { writeJsonIfChanged } from "../lib/json.ts";
import { z } from "zod";
import { readJson } from "../../shared/read-json.ts";

const ROOT = join(import.meta.dirname, "..", "..");
export const ALN_TITLES_PATH = join(import.meta.dirname, "aln-titles.json");

const alnTitles = z.object({ about: z.string(), titles: z.record(z.string(), z.string()) });
export type AlnTitles = z.infer<typeof alnTitles>;

/** The committed table: ALN -> USAspending's Assistance Listing title. */
export function readAlnTitles(): Readonly<Record<string, string>> {
  if (!existsSync(ALN_TITLES_PATH)) return {};
  return readJson(ALN_TITLES_PATH, alnTitles).titles;
}

/** Every ALN title in the cached cfda responses; the most frequent where a code has several. */
export function titlesFromFlowsCache(dir: string): Record<string, string> {
  const counts = new Map<string, Map<string, number>>();
  for (const name of readdirSync(dir).filter((f) => f.endsWith(".json"))) {
    let body: unknown;
    try {
      body = JSON.parse(readFileSync(join(dir, name), "utf8"));
    } catch {
      continue;
    }
    const b = body as { category?: string; results?: { code?: string; name?: string }[] };
    if (b.category !== "cfda" || !Array.isArray(b.results)) continue;
    for (const r of b.results) {
      if (typeof r.code !== "string" || typeof r.name !== "string") continue;
      const byName = counts.get(r.code) ?? new Map<string, number>();
      byName.set(r.name.trim(), (byName.get(r.name.trim()) ?? 0) + 1);
      counts.set(r.code, byName);
    }
  }
  return Object.fromEntries(
    [...counts]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([code, byName]) => [code, [...byName].sort((a, b) => b[1] - a[1])[0]![0]]),
  );
}

async function main(): Promise<void> {
  const titles = titlesFromFlowsCache(join(ROOT, "data/raw/flows"));
  const file: AlnTitles = {
    about:
      "Assistance Listing titles by ALN, from USAspending's spending_by_category/cfda responses cached by pipeline/flows (data/raw/flows, sha256 in data/raw-manifests/flows.json). Regenerate with npx tsx pipeline/findings/aln-titles.ts.",
    titles,
  };
  await writeJsonIfChanged(ALN_TITLES_PATH, file);
  console.log(`${Object.keys(titles).length} titles`);
}

if (process.argv[1] !== undefined && resolve(process.argv[1]) === fileURLToPath(import.meta.url))
  await main();
