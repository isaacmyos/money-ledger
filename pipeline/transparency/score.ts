// Writes data/transparency/scores.json: every state's score from the normalized evidence
// (data/transparency/<fips>.json) and the single audit dates, by the rule in shared/transparency.ts.
// Usage: npx tsx pipeline/transparency/score.ts
import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { validateFacFile } from "../../schema/transparency-fac.ts";
import { readEvidenceDir, scoreAll } from "../../shared/transparency.ts";
import { writeJsonIfChanged } from "../lib/json.ts";

async function main(): Promise<void> {
  const dir = join(import.meta.dirname, "..", "..", "data", "transparency");
  const fac = validateFacFile(
    JSON.parse(readFileSync(join(dir, "fac-single-audit.json"), "utf8")),
    "data/transparency/fac-single-audit.json",
  );
  const scores = scoreAll(readEvidenceDir(dir), fac);
  const changed = await writeJsonIfChanged(join(dir, "scores.json"), scores);
  console.log(
    `${scores.places.length} places, ${scores.rankedCount} ranked; scores.json ${changed ? "written" : "unchanged"}`,
  );
}

if (process.argv[1] !== undefined && resolve(process.argv[1]) === fileURLToPath(import.meta.url))
  await main();
