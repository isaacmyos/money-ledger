// The Minneapolis pilot ports the Minneapolis ledger's budget data. Its figures are read from
// ClearGov's API; this confirms each one equals the table the ledger saved when it built its site
// (source/research/raw/cgr/<page>.data.json), and that the API's current tables are the ones the
// ledger saved. Runs only where the ledger's repository is checked out (MINNEAPOLIS_LEDGER, or
// /home/claude/minneapolis-money-ledger).
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { validateBudgetCycle, type BudgetLine } from "../../schema/budgets.ts";
import { readClearGov, toPrecision } from "../../pipeline/budgets/lib/build.ts";
import { hasRaw } from "../support/raw.ts";
import { z } from "zod";
import { manifestSchema } from "../../pipeline/lib/manifest.ts";
import { readJson } from "../../shared/read-json.ts";

const ROOT = join(import.meta.dirname, "..", "..");
const LEDGER = process.env.MINNEAPOLIS_LEDGER ?? "/home/claude/minneapolis-money-ledger";
const SAVED = join(LEDGER, "source", "research", "raw", "cgr");
/** The other repository is checked out here: a maintainer's machine, not CI. */
const ledgerSaved = existsSync(SAVED);
const PLACE = "2743000";

type Saved = ReturnType<typeof readClearGov>;

/** The dynamic table the ledger saved for a ClearGov page, keyed by the API URL it fetched. */
function savedTable(url: string): Saved {
  const page = /pages\/(\d+)\//.exec(url)?.[1];
  const saved = readJson(join(SAVED, `${page}.data.json`), z.record(z.string(), z.unknown()));
  const entry = saved[url];
  if (!entry) throw new Error(`the ledger saved no table at ${url}`);
  return readClearGov(entry, url);
}

describe.runIf(ledgerSaved)("Minneapolis port", () => {
  const files = ["fy2027", "fy2026"].map((c) =>
    validateBudgetCycle(
      JSON.parse(readFileSync(join(ROOT, "data", "budgets", PLACE, `${c}.json`), "utf8")),
    ),
  );

  it("reads every figure the ledger's saved tables hold, rounded as the book prints them", () => {
    let compared = 0;
    for (const file of files) {
      const urls = new Map(file.documents.map((d) => [d.id, d.url]));
      for (const s of file.snapshots)
        for (const t of s.tables) {
          const check = (line: Pick<BudgetLine, "amount" | "receipt">) => {
            const url = urls.get(line.receipt.doc) ?? "";
            if (!url.includes("gw.cleargov.com")) return;
            const table = savedTable(url);
            const col = table.columns.findIndex((c) => c.title === line.receipt.column);
            const row = table.items.find((i) => i.item === line.receipt.row);
            const value = row ? row.values[col] : table.totals?.[col];
            expect(value, `${s.id} ${t.id} ${line.receipt.row}`).toBeDefined();
            expect(line.amount).toBe(toPrecision(value ?? NaN, t.precision));
            compared++;
          };
          check(t.total);
          t.lines.forEach(check);
        }
    }
    expect(compared).toBeGreaterThan(300);
  });

  it("downloaded the same tables the ledger saved", () => {
    const manifestPath = join(ROOT, "data", "raw-manifests", "budgets", `${PLACE}.json`);
    const manifest = readJson(manifestPath, manifestSchema);
    for (const e of manifest.entries.filter((x) => x.url.includes("gw.cleargov.com"))) {
      const raw = join(ROOT, e.path);
      if (!hasRaw(raw)) continue;
      const live = readClearGov(JSON.parse(readFileSync(raw, "utf8")), e.url);
      expect(live, e.url).toEqual(savedTable(e.url));
    }
  });
});
