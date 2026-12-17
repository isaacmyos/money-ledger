// The committed budget execution files (data/budgets/<placeId>/execution.json): valid, written for
// exactly the places the registry builds, every check passing again from the data alone, every
// document tied to a source and a manifest entry with the same URL and sha256, and every
// comparison with a second published figure stated with its difference and its reasons. Where the
// cached queries are present (after a pipeline run), each place is rebuilt from them and must equal
// the committed file.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { validateBudgetExecution, type BudgetExecutionFile } from "../../schema/budgets.ts";
import { validateSources } from "../../schema/validate.ts";
import {
  assembleExecution,
  checkExecution,
  executionContext,
  loadExecutionDocuments,
} from "../../pipeline/budgets/lib/execution.ts";
import { EXECUTION_PLACES } from "../../pipeline/budgets/execution-places.ts";
import type { Manifest } from "../../pipeline/lib/manifest.ts";
import { hasRaw } from "../support/raw.ts";

const ROOT = join(import.meta.dirname, "..", "..");
const DATA = join(ROOT, "data");
const readJson = (path: string): unknown => JSON.parse(readFileSync(path, "utf8"));

const placeIds = readdirSync(join(DATA, "budgets"))
  .filter((id) => existsSync(join(DATA, "budgets", id, "execution.json")))
  .sort();

/** Every source id the site build knows (it merges data/sources/*.json). */
const known = new Set(
  readdirSync(join(DATA, "sources"), { recursive: true, encoding: "utf8" })
    .filter((n) => n.endsWith(".json"))
    .flatMap((n) => validateSources(readJson(join(DATA, "sources", n))).map((s) => s.id)),
);

const fileOf = (id: string): BudgetExecutionFile =>
  validateBudgetExecution(readJson(join(DATA, "budgets", id, "execution.json")), id);

describe("budget execution data", () => {
  it("has a file for every place the pipeline builds, and no other", () => {
    expect(placeIds).toEqual(EXECUTION_PLACES.map((p) => p.placeId).sort());
  });

  for (const id of placeIds) {
    describe(id, () => {
      const file = fileOf(id);
      const sources = validateSources(
        readJson(join(DATA, "sources", "budget-execution", `${id}.json`)),
      );
      const manifest = readJson(
        join(DATA, "raw-manifests", "budget-execution", `${id}.json`),
      ) as Manifest;

      it("passes the shared checks again", () => {
        expect(() => checkExecution(file, file.fiscalYearStartMonth)).not.toThrow();
      });

      it("ties every document to its source and its download", () => {
        for (const d of file.documents) {
          const s = sources.find((x) => x.id === d.sourceId);
          expect(s?.url, d.id).toBe(d.url);
          expect(s?.sha256, d.id).toBe(d.sha256);
          const m = manifest.entries.find((e) => e.url === d.url);
          expect(m?.sha256, d.id).toBe(d.sha256);
        }
      });

      it("names the scope of every table and never mixes two in one", () => {
        for (const t of file.tables) {
          expect(t.basis.length).toBeGreaterThan(20);
          expect(t.title).toMatch(/all funds|General Fund/);
          expect(t.title.includes("all funds")).toBe(t.scope === "all_funds");
        }
      });

      it("states every comparison with a second figure: both figures, the difference and why", () => {
        for (const r of file.reconciliations) {
          expect(r.difference).toBe(r.ours - r.other.amount);
          expect(r.share).toBeCloseTo(r.difference / r.other.amount, 4);
          expect(r.explanation.length).toBeGreaterThan(0);
          // The second figure may cite another pipeline's source (a checkbook, a budget book).
          expect(known.has(r.other.sourceId), r.id).toBe(true);
        }
      });
    });
  }
});

describe("budget execution reconciliations", () => {
  const all = Object.fromEntries(placeIds.map((id) => [id, fileOf(id)]));
  const find = (id: string, r: string) => all[id]?.reconciliations.find((x) => x.id === r);

  it("compares every place's figures with a second published figure", () => {
    for (const id of placeIds) expect(all[id]?.reconciliations.length, id).toBeGreaterThan(0);
  });

  it("matches the annual report and the adopted ordinance exactly where they print the same budget", () => {
    expect(find("0446000", "fy2025-acfr-budget")?.difference).toBe(0);
    expect(find("0667000", "fy2026-aao-total")?.difference).toBe(0);
    expect(find("0667000", "fy2027-aao-total")?.difference).toBe(0);
    for (const fy of [2025, 2026]) {
      expect(find("10", `fy${fy}-general-fund-budget-act`)?.difference).toBe(0);
      expect(find("10", `fy${fy}-appropriated-funds-budget-act`)?.difference).toBe(0);
    }
    expect(find("4819000", "fy2027-adopted-general-fund")?.difference).toBe(0);
  });

  it("states the differences that come from rounding or the year's amendments", () => {
    // Boston's book prints its total to a tenth of a million dollars.
    expect(
      Math.abs(find("2507000", "fy2027-adopted-general-fund")?.difference ?? 1e9),
    ).toBeLessThan(50_000);
    // Dallas's current budget is the adopted one as amended during fiscal 2026.
    expect(find("4819000", "fy2026-adopted-general-fund")?.share).toBeGreaterThan(0);
    expect(find("4819000", "fy2026-adopted-general-fund")?.share).toBeLessThan(0.05);
    // Nashville's budgeted expenses run above the adopted ordinance; the dataset doesn't say why.
    for (const fy of [2022, 2023, 2024, 2025])
      expect(find("4752004", `fy${fy}-operating-funds-ordinance`)?.share).toBeLessThan(0.06);
  });

  it("comes within a few percent of the audited budgetary-basis spending", () => {
    expect(Math.abs(find("0644000", "fy2025-acfr-general-fund")?.share ?? 1)).toBeLessThan(0.01);
    expect(Math.abs(find("0446000", "fy2025-acfr-spent")?.share ?? 1)).toBeLessThan(0.05);
  });
});

const cached = (id: string) => hasRaw(join(DATA, "raw", "budgets", id, "execution"));

describe("budget execution rebuilt from the cached queries", () => {
  for (const spec of EXECUTION_PLACES)
    it.runIf(cached(spec.placeId))(
      `${spec.placeId} equals the committed file`,
      async () => {
        const { docs } = await loadExecutionDocuments(ROOT, spec, {
          offline: true,
          today: "2000-01-01",
          log: () => undefined,
        });
        const rebuilt = assembleExecution(spec, docs, spec.build(executionContext(docs)));
        expect(JSON.parse(JSON.stringify(rebuilt))).toEqual(fileOf(spec.placeId));
        // San Diego's two files are 130 MB of CSV.
      },
      60_000,
    );
});
