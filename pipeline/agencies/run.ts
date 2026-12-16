// Builds data/agencies/<place id>.json for every place with an agency name in at least two of its
// checkbook, budget and payroll files, and writes the review report (docs/agencies-report.md):
// per place, what matched and every name still unmatched. Reads only validated data files; fetches
// nothing. Fails when an alias names something its layer doesn't have.
//
//   npx tsx pipeline/agencies/run.ts [--place <id>]
import { existsSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import {
  aliasFileSchema,
  validateAgencyCrosswalk,
  type AgencyCrosswalk,
} from "../../schema/agencies.ts";
import { writeJsonIfChanged } from "../lib/json.ts";
import { parseJsonText, readJson } from "../lib/read-json.ts";
import { layerCount, readLayers } from "./layers.ts";
import { buildCrosswalk } from "./match.ts";

const ROOT = resolve(import.meta.dirname, "..", "..");
const DATA = join(ROOT, "data");
const OUT = join(DATA, "agencies");
const ALIASES = join(import.meta.dirname, "aliases");
const REPORT = join(ROOT, "docs", "agencies-report.md");

/** Every place id with a file in any of the three layers. */
export function candidatePlaces(data: string): string[] {
  const ids = new Set<string>();
  const add = (dir: string, dirs = false) => {
    if (!existsSync(dir)) return;
    for (const n of readdirSync(dir)) {
      const id = dirs ? n : n.replace(/\.json$/, "");
      if (/^(\d{2}|\d{7})$/.test(id)) ids.add(id);
    }
  };
  add(join(data, "checkbooks"));
  add(join(data, "payroll"));
  add(join(data, "budgets"), true);
  return [...ids].sort();
}

function report(all: AgencyCrosswalk[]): string {
  const lines = [
    "# Agency crosswalk: review report",
    "",
    "Written by `pipeline/agencies/run.ts`; don't edit by hand. Each place's matches and the names still in one layer only. How to review them and add aliases: `docs/agencies-method.md`.",
    "",
    "| Place | Reviewed | Agencies | By alias | Checkbook unmatched | Budget unmatched | Payroll unmatched | Ambiguous | Findings attributed |",
    "| --- | --- | --- | --- | --- | --- | --- | --- | --- |",
  ];
  for (const c of all) {
    const byAlias = c.agencies.filter((a) =>
      [a.checkbook, a.budget, a.payroll].some((r) => r?.how === "alias"),
    ).length;
    const attributed = new Set(
      c.agencies.flatMap((a) => a.findings.map((f) => `${f.reportId} ${f.referenceNumber}`)),
    ).size;
    lines.push(
      `| ${c.name} (${c.placeId}) | ${c.aliasFile === null ? "no" : "yes"} | ${c.agencies.length} | ${byAlias} | ${c.layers.checkbook === null ? "–" : c.unmatched.checkbook.length} | ${c.layers.budget === null ? "–" : c.unmatched.budget.length} | ${c.layers.payroll === null ? "–" : c.unmatched.payroll.length} | ${c.ambiguous.length} | ${attributed} of ${c.layers.findings.findings} |`,
    );
  }
  for (const c of all) {
    lines.push("", `## ${c.name} (${c.placeId})`, "");
    lines.push(
      c.aliasFile === null
        ? "Not reviewed yet: no alias file, so no crosswalk is written and the site has no pages for it."
        : `Reviewed. Alias file: \`${c.aliasFile}\`.`,
      "",
    );
    for (const layer of ["checkbook", "budget", "payroll"] as const) {
      const names = c.unmatched[layer];
      if (c.layers[layer] === null || names.length === 0) continue;
      lines.push(`- **${layer} only** (${names.length}): ${names.map((n) => `“${n}”`).join(", ")}`);
    }
    for (const n of c.notes) lines.push(`- ${n}`);
    for (const a of c.ambiguous)
      lines.push(
        `- **ambiguous in ${a.layer}** (key “${a.key}”): ${a.names.map((n) => `“${n}”`).join(", ")}`,
      );
  }
  return `${lines.join("\n")}\n`;
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const only = args.includes("--place") ? args[args.indexOf("--place") + 1] : undefined;
  const results: AgencyCrosswalk[] = [];
  const problems: string[] = [];
  for (const id of candidatePlaces(DATA)) {
    const layers = readLayers(DATA, id);
    if (layerCount(layers) < 2) continue;
    const outPath = join(OUT, `${id}.json`);
    if (only !== undefined && only !== id) {
      if (existsSync(outPath))
        results.push(
          validateAgencyCrosswalk(parseJsonText(readFileSync(outPath, "utf8"), outPath)),
        );
      continue;
    }
    const aliasPath = join(ALIASES, `${id}.json`);
    const aliases = existsSync(aliasPath) ? readJson(aliasPath, aliasFileSchema) : null;
    // Only a place someone has reviewed (it has an alias file) gets a crosswalk, and pages; the
    // report still lists every other place's matches, for the next review.
    if (aliases !== null && aliases.placeId !== id)
      problems.push(`${aliasPath}: placeId ${aliases.placeId}`);
    const previous = existsSync(outPath)
      ? validateAgencyCrosswalk(parseJsonText(readFileSync(outPath, "utf8"), outPath))
      : null;
    const { crosswalk, unresolved } = buildCrosswalk(layers, aliases, previous);
    for (const u of unresolved) problems.push(`${id}: alias ${u} is in no file`);
    const checked = validateAgencyCrosswalk(crosswalk, outPath);
    if (aliases !== null) await writeJsonIfChanged(outPath, checked);
    else if (existsSync(outPath)) rmSync(outPath);
    results.push(checked);
    console.log(
      `${id} ${layers.name}: ${checked.agencies.length} agencies; unmatched ${checked.unmatched.checkbook.length}/${checked.unmatched.budget.length}/${checked.unmatched.payroll.length}`,
    );
  }
  if (problems.length > 0) throw new Error(`Alias problems:\n  ${problems.join("\n  ")}`);
  writeFileSync(REPORT, report(results));
}

if (import.meta.url === `file://${process.argv[1]}`)
  main().catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  });
