// Column headers that name a budget stage in a publisher's own shorthand, which the general stage
// words in checks.ts do not recognise. Each entry is approved by the budgets lead for one
// publisher, says which stage the shorthand means, and is matched against a whole column header.
// A header matching an alias names that stage, and only that stage; the general "not a budget"
// words (actual, estimate, forecast...) are not applied to it, because the alias was approved
// knowing what the publisher's label says.
//
// The aliases themselves live with their place, in pipeline/budgets/<code>/aliases.ts (or .py),
// and are loaded here (see docs/budgets-adding-a-place.md); nothing place-specific is kept in this file.
import { execFileSync } from "node:child_process";
import { existsSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { BUDGET_STAGES, type BudgetStage } from "../../../schema/budgets.ts";
import { z } from "zod";
import { parseJson } from "../../../shared/read-json.ts";

export interface StageAlias {
  /** Matches the whole column header, as printed. */
  pattern: RegExp;
  stage: BudgetStage;
  /** Whose shorthand this is and what it means. */
  publisher: string;
  meaning: string;
  /** The date (YYYY-MM-DD) the budgets lead approved this alias, where it was approved by request. */
  approved?: string;
}

/** The aliases the lib itself declares: none. Every approved alias so far is one publisher's. */
const GENERIC_ALIASES: readonly StageAlias[] = [];

const BUDGETS_DIR = join(dirname(fileURLToPath(import.meta.url)), "..");

/**
 * Each place declares its own aliases in pipeline/budgets/<code>/aliases.ts (exporting `ALIASES`)
 * or aliases.py (printing a JSON list of {pattern, flags?, stage, publisher, meaning} when run as
 * `python3 -I aliases.py`; the pattern is JavaScript regex source). The lib loads every such file,
 * so a place never edits a shared table.
 */
export const PLACE_ALIAS_FILES = ["aliases.ts", "aliases.py"] as const;

function checkAlias(a: unknown, where: string): StageAlias {
  const e = a as Partial<StageAlias> | null;
  const problems: string[] = [];
  if (!e || !(e.pattern instanceof RegExp)) problems.push("pattern must be a RegExp");
  else if (!e.pattern.source.startsWith("^") || !e.pattern.source.endsWith("$"))
    problems.push("pattern must match a whole column header (start with ^, end with $)");
  if (e?.stage !== "proposed" && e?.stage !== "adopted")
    problems.push('stage must be "proposed" or "adopted"');
  if (!e?.publisher?.trim()) problems.push("publisher is required");
  if (!e?.meaning?.trim()) problems.push("meaning is required");
  if (e?.approved !== undefined && !/^\d{4}-\d{2}-\d{2}$/.test(e.approved))
    problems.push("approved must be a date (YYYY-MM-DD)");
  if (problems.length) throw new Error(`${where}: bad stage alias: ${problems.join("; ")}`);
  return e as StageAlias;
}

function pythonAliases(file: string): StageAlias[] {
  const out = execFileSync("python3", ["-I", file], { encoding: "utf8" });
  const list = parseJson(
    out,
    z.array(
      z.object({
        pattern: z.string(),
        flags: z.string().optional(),
        stage: z.enum(BUDGET_STAGES),
        publisher: z.string(),
        meaning: z.string(),
        approved: z.string().optional(),
      }),
    ),
    file,
  );
  return list.map(({ pattern, flags, approved, ...a }) => ({
    ...a,
    pattern: new RegExp(pattern, flags ?? ""),
    ...(approved === undefined ? {} : { approved }),
  }));
}

/** Every place's aliases under `budgetsDir` (pipeline/budgets), places in code order. */
export async function loadPlaceAliases(budgetsDir: string = BUDGETS_DIR): Promise<StageAlias[]> {
  const found: StageAlias[] = [];
  const codes = readdirSync(budgetsDir, { withFileTypes: true })
    .filter((d) => d.isDirectory() && d.name !== "lib" && d.name !== "places")
    .map((d) => d.name)
    .sort();
  for (const code of codes) {
    for (const name of PLACE_ALIAS_FILES) {
      const file = join(budgetsDir, code, name);
      if (!existsSync(file)) continue;
      const where = `pipeline/budgets/${code}/${name}`;
      const list =
        name === "aliases.ts"
          ? ((await import(pathToFileURL(file).href)) as { ALIASES?: unknown }).ALIASES
          : pythonAliases(file);
      if (!Array.isArray(list))
        throw new Error(`${where}: must export ALIASES, a list of stage aliases`);
      for (const a of list) found.push(checkAlias(a, where));
    }
  }
  return found;
}

const placeAliases = await loadPlaceAliases();

/** Two declarations of the same pattern would make the stage depend on load order. */
export function assertNoDuplicates(aliases: readonly StageAlias[]): void {
  const seen = new Set<string>();
  for (const a of aliases) {
    const key = `${a.pattern.source}/${a.pattern.flags}`;
    if (seen.has(key)) throw new Error(`stage alias declared twice: ${a.pattern}`);
    seen.add(key);
  }
}
assertNoDuplicates([...GENERIC_ALIASES, ...placeAliases]);

export const STAGE_ALIASES: readonly StageAlias[] = [...GENERIC_ALIASES, ...placeAliases];

/** The stage a column header names through an approved alias, or null. */
export function aliasStage(column: string): BudgetStage | null {
  const trimmed = column.trim();
  return STAGE_ALIASES.find((a) => a.pattern.test(trimmed))?.stage ?? null;
}
