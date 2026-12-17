// The committed budget files: valid, every check passing again from the data alone, and every
// receipt tied to a source entry and a manifest entry with the same URL and sha256. Runs in CI,
// without the raw books.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  isBienniumOnly,
  snapshotReceipts,
  validateBudgetCrosscheck,
  validateBudgetCycle,
  type BudgetCycleFile,
} from "../../schema/budgets.ts";
import { validatePlaceFile, validateSources } from "../../schema/validate.ts";
import { checkCycle, failures } from "../../pipeline/budgets/lib/checks.ts";
import { figureFingerprint } from "../../pipeline/budgets/lib/fingerprint.ts";
import { PLACES } from "../../pipeline/budgets/places.ts";
import type { Manifest } from "../../pipeline/lib/manifest.ts";

const DATA = join(import.meta.dirname, "..", "..", "data");
const BUDGETS = join(DATA, "budgets");
const readJson = (path: string): unknown => JSON.parse(readFileSync(path, "utf8"));

const placeIds = existsSync(BUDGETS) ? readdirSync(BUDGETS).sort() : [];

function cycles(placeId: string): BudgetCycleFile[] {
  return readdirSync(join(BUDGETS, placeId))
    .filter((f) => /^fy\d{4}(-\d{4})?\.json$/.test(f))
    .map((f) => validateBudgetCycle(readJson(join(BUDGETS, placeId, f)), `${placeId}/${f}`));
}

describe("budget data", () => {
  it("has a place file for every place with data, and data for every place file", () => {
    expect(placeIds).toEqual(PLACES.map((p) => p.placeId).sort());
  });

  for (const placeId of placeIds) {
    describe(placeId, () => {
      const files = cycles(placeId);
      const sources = validateSources(
        readJson(join(DATA, "sources", "budgets", `${placeId}.json`)),
      );
      const manifest = readJson(
        join(DATA, "raw-manifests", "budgets", `${placeId}.json`),
      ) as Manifest;

      it("has at least one cycle, each named for its file", () => {
        expect(files.length).toBeGreaterThan(0);
        for (const f of files) expect(f.placeId).toBe(placeId);
      });

      it("passes every arithmetic and labeling check again, and records each one", () => {
        for (const file of files) {
          const { checks, ...rest } = file;
          const outcomes = checkCycle(rest);
          expect(failures(outcomes)).toEqual([]);
          const recorded = new Set(checks.map((c) => c.id));
          for (const o of outcomes) expect(recorded.has(o.id), `${file.cycle} ${o.id}`).toBe(true);
        }
      });

      it("ties every document to its source entry and its raw-file manifest entry", () => {
        for (const file of files)
          for (const doc of file.documents) {
            const source = sources.find((s) => s.id === doc.sourceId);
            expect(source, doc.sourceId).toBeDefined();
            expect(source?.url).toBe(doc.url);
            expect(source?.sha256).toBe(doc.sha256);
            const entry = manifest.entries.find((e) => e.url === doc.url);
            expect(entry?.sha256, doc.url).toBe(doc.sha256);
            expect(entry?.bytes).toBe(doc.bytes);
          }
      });

      it("cites pages that exist, and every PDF figure has a page", () => {
        for (const file of files) {
          const docs = new Map(file.documents.map((d) => [d.id, d]));
          for (const s of [...file.snapshots, ...(file.biennium?.snapshots ?? [])])
            for (const r of snapshotReceipts(s)) {
              for (const c of [r, ...(r.derived?.inputs ?? [])]) {
                const doc = docs.get(c.doc);
                if (doc?.format === "pdf") {
                  expect(c.page, `${s.id} ${c.table}`).not.toBeNull();
                  expect(c.page ?? 0).toBeLessThanOrEqual(doc.pages ?? 0);
                } else expect(c.page).toBeNull();
              }
            }
        }
      });

      it("still hashes to the second-reading fingerprint it was committed with", () => {
        // The fingerprint is recomputed from the figures and the documents' sha256, without
        // pdfplumber: any figure, page or book changed since the pipeline read it breaks it.
        for (const file of files) {
          const stored = file.checks.find((c) => c.id === "second-reading")?.fingerprint;
          if (stored === undefined) continue;
          const docs = new Map(file.documents.map((d) => [d.id, d]));
          expect(
            figureFingerprint([...file.snapshots, ...(file.biennium?.snapshots ?? [])], docs),
          ).toBe(stored);
        }
      });

      it("labels the budget year of each cycle and keeps one snapshot per stage and year", () => {
        for (const file of files) {
          const year = Number(file.cycle.slice(2, 6));
          const seen = new Set<string>();
          for (const s of file.snapshots) {
            if (s.role === "budget_year" || s.role === "prior_year_restated")
              expect(s.fiscalYear).toBe(year);
            if (s.role === "planned_out_year") expect(s.fiscalYear).toBeGreaterThan(year);
            expect(seen.has(s.id)).toBe(false);
            seen.add(s.id);
            expect(s.totals.some((t) => t.measure === "spending")).toBe(true);
          }
        }
      });

      it("has fiscal-year snapshots, or is biennium-only under the rule, with no year figure made up", () => {
        // A cycle with no fiscal-year snapshots is allowed only when it is biennial and every stage
        // of its biennium has a spending total: the state prints no fiscal-year figure, and none is
        // halved or assigned to a year. The check that says so is recorded with it.
        for (const file of files) {
          if (!isBienniumOnly(file)) {
            expect(file.snapshots.length, file.cycle).toBeGreaterThan(0);
            continue;
          }
          expect(file.cadence, file.cycle).toBe("biennial");
          expect(file.biennium.snapshots.length, file.cycle).toBeGreaterThan(0);
          for (const b of file.biennium.snapshots) {
            expect(
              b.totals.some((t) => t.measure === "spending"),
              b.id,
            ).toBe(true);
            expect(Object.keys(b), b.id).not.toContain("fiscalYear");
          }
          expect(
            file.checks.some((c) => c.id === "biennium-only"),
            file.cycle,
          ).toBe(true);
        }
      });

      it("compares with Census where it can, or says why not", () => {
        const check = validateBudgetCrosscheck(
          readJson(join(BUDGETS, placeId, "census-crosscheck.json")),
        );
        expect(check.comparisons.length > 0 || check.unavailable !== null).toBe(true);
        // Census is per fiscal year: a place that budgets only for two-year bienniums is never
        // compared, and says why.
        if (files.every(isBienniumOnly)) {
          expect(check.comparisons).toEqual([]);
          expect(check.unavailable).not.toBeNull();
        }
        const placePath = join(DATA, "places", `${placeId}.json`);
        for (const c of check.comparisons) {
          const file = files.find((f) => f.cycle === c.budget.cycle);
          expect(file === undefined || isBienniumOnly(file), c.budget.cycle).toBe(false);
          const snapshot = file?.snapshots.find((s) => s.id === c.budget.snapshot);
          expect(snapshot?.stage).toBe("adopted");
          const total = snapshot?.totals.find(
            (t) => t.measure === "spending" && t.scope === "all_funds",
          );
          expect(total?.value.amount).toBe(c.budget.amount);
          if (existsSync(placePath)) {
            const place = validatePlaceFile(readJson(placePath));
            const record = place.records.find(
              (r) => r.fiscalYear === c.fiscalYear && r.basis === "census_general",
            );
            expect(record?.spending.total).toEqual({ kind: "value", amount: c.census.amount });
          }
          expect(c.ratio).toBeCloseTo(c.budget.amount / c.census.amount, 3);
        }
      });
    });
  }
});
