// `npm run lint`: ESLint with type information (eslint.config.js), plus a ratchet on the rules the
// code doesn't meet everywhere yet. Those rules warn; their warnings are counted by folder
// (two levels deep: pipeline/payroll, site/pages, tests/checkbooks) and compared with
// scripts/lint-baseline.json. The run fails on any error, and on any count that differs from the
// baseline: a higher count lists the new warnings to fix, and a lower one asks for the baseline to
// be lowered, so the committed counts are always today's and can only go down.
//
//   npm run lint                          check
//   npm run lint -- --update-baseline     write today's counts (after fixing warnings)
//   npm run lint -- <path>...             lint only these files or folders (no ratchet)
import { readFileSync, writeFileSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { parseArgs } from "node:util";
import { ESLint } from "eslint";
import { z } from "zod";
import { isMain } from "../pipeline/lib/cli.ts";

const ROOT = join(import.meta.dirname, "..");
const BASELINE = join(import.meta.dirname, "lint-baseline.json");

const baselineSchema = z.record(z.string(), z.record(z.string(), z.number().int().positive()));
type Counts = z.infer<typeof baselineSchema>;

/** The folder a file's warnings are counted under: its first two path segments. */
export function folderOf(file: string): string {
  const parts = relative(ROOT, file).split(sep);
  return parts.slice(0, Math.min(2, parts.length)).join("/");
}

/** Warnings per folder and rule, with the keys sorted so the file diffs cleanly. */
export function countWarnings(results: readonly ESLint.LintResult[]): Counts {
  const counts: Record<string, Record<string, number>> = {};
  for (const r of results)
    for (const m of r.messages) {
      if (m.severity !== 1) continue;
      const folder = (counts[folderOf(r.filePath)] ??= {});
      const rule = m.ruleId ?? "(no rule)";
      folder[rule] = (folder[rule] ?? 0) + 1;
    }
  return sortCounts(counts);
}

function sortCounts(counts: Counts): Counts {
  const byKey = <T>(entries: [string, T][]) => entries.sort(([a], [b]) => a.localeCompare(b));
  return Object.fromEntries(
    byKey(Object.entries(counts)).map(([folder, rules]) => [
      folder,
      Object.fromEntries(byKey(Object.entries(rules))),
    ]),
  );
}

export interface Difference {
  folder: string;
  rule: string;
  allowed: number;
  found: number;
}

/** Every folder and rule whose count isn't the baseline's. */
export function compareCounts(baseline: Counts, found: Counts): Difference[] {
  const out: Difference[] = [];
  for (const folder of new Set([...Object.keys(baseline), ...Object.keys(found)]))
    for (const rule of new Set([
      ...Object.keys(baseline[folder] ?? {}),
      ...Object.keys(found[folder] ?? {}),
    ])) {
      const allowed = baseline[folder]?.[rule] ?? 0;
      const count = found[folder]?.[rule] ?? 0;
      if (allowed !== count) out.push({ folder, rule, allowed, found: count });
    }
  return out.sort((a, b) => a.folder.localeCompare(b.folder) || a.rule.localeCompare(b.rule));
}

async function main(argv: readonly string[]): Promise<number> {
  const { values, positionals } = parseArgs({
    args: [...argv],
    options: { "update-baseline": { type: "boolean" } },
    allowPositionals: true,
  });
  const eslint = new ESLint({ cwd: ROOT });
  const results = await eslint.lintFiles(positionals.length > 0 ? positionals : ["."]);
  const formatter = await eslint.loadFormatter("stylish");
  const errors = ESLint.getErrorResults(results);
  if (errors.length > 0) console.log(await formatter.format(errors));

  if (positionals.length > 0) {
    // Part of the tree: show the warnings too, since no baseline applies.
    const warned = results.filter((r) => r.warningCount > 0);
    if (warned.length > 0) console.log(await formatter.format(warned));
    return errors.length > 0 ? 1 : 0;
  }

  const found = countWarnings(results);
  if (values["update-baseline"] === true) {
    writeFileSync(BASELINE, `${JSON.stringify(found, null, 2)}\n`);
    const total = Object.values(found).reduce(
      (n, rules) => n + Object.values(rules).reduce((a, b) => a + b, 0),
      0,
    );
    console.log(`Wrote ${relative(ROOT, BASELINE)}: ${total} warnings allowed.`);
    return errors.length > 0 ? 1 : 0;
  }

  const baseline = baselineSchema.parse(JSON.parse(readFileSync(BASELINE, "utf8")));
  const differences = compareCounts(baseline, found);
  const more = differences.filter((d) => d.found > d.allowed);
  const fewer = differences.filter((d) => d.found < d.allowed);
  for (const d of more) {
    console.log(`${d.folder}: ${d.found} × ${d.rule}, ${d.allowed} allowed. Fix the new ones:`);
    for (const r of results)
      if (folderOf(r.filePath) === d.folder)
        for (const m of r.messages)
          if (m.severity === 1 && m.ruleId === d.rule)
            console.log(`  ${relative(ROOT, r.filePath)}:${m.line}:${m.column}  ${m.message}`);
  }
  for (const d of fewer)
    console.log(`${d.folder}: ${d.found} × ${d.rule}, down from ${d.allowed}.`);
  if (fewer.length > 0 && more.length === 0)
    console.log("Fewer warnings than the baseline: run `npm run lint -- --update-baseline`.");
  return errors.length > 0 || differences.length > 0 ? 1 : 0;
}

if (isMain(import.meta)) process.exitCode = await main(process.argv.slice(2));
