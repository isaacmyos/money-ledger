// Biennium-only cycles (Wyoming, North Dakota, Oregon): states that appropriate for the two-year
// biennium as a whole and print no fiscal-year figure. Such a cycle has no fiscal-year snapshots,
// which the schema allows only when the cycle is biennial and its biennium table has a stage with a
// spending total; every other cycle still needs at least one fiscal-year snapshot. The checks
// record the rule, and the Census cross-check (per fiscal year) is skipped with a reason.
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  isBienniumOnly,
  validateBudgetCycle,
  type BudgetBienniumSnapshot,
  type BudgetCite,
  type BudgetCycleFile,
  type BudgetSnapshot,
} from "../../schema/budgets.ts";
import { BIENNIUM_ONLY_UNAVAILABLE, censusCrosscheck } from "../../pipeline/budgets/lib/census.ts";
import { checkCycle, failures } from "../../pipeline/budgets/lib/checks.ts";
import type { PlaceBudgetSpec } from "../../pipeline/budgets/lib/place.ts";
import { firstOf } from "../../shared/must.ts";

const cite = (row: string, column: string): BudgetCite => ({
  doc: "summary",
  page: 1,
  pageLabel: "page 1",
  table: "Summary/Major Elements",
  row,
  column,
});

const ENACTED = "This act contains the following appropriations";
const PROPOSED = "BY 27-28 Governor's Recommendation";

function two(
  stage: "proposed" | "adopted",
  totals: { measure: "spending" | "revenue"; amount: number; row: string }[],
): BudgetBienniumSnapshot {
  const column = stage === "adopted" ? ENACTED : PROPOSED;
  return {
    id: `biennium-2026-28-${stage}`,
    stage,
    stageLabel: stage === "adopted" ? "Enacted" : "Governor's recommendation",
    columnLabel: column,
    totals: totals.map((t) => ({
      measure: t.measure,
      scope: "general_fund",
      basisKey: `gf-${stage}`,
      basis: "General Fund for the biennium",
      value: { amount: t.amount, receipt: cite(t.row, column) },
    })),
    tables: [],
    notes: ["A two-year figure."],
  };
}

function cycle(
  over: Partial<Omit<BudgetCycleFile, "checks">> = {},
): Omit<BudgetCycleFile, "checks"> {
  return {
    schemaVersion: 1,
    placeId: "56",
    placeName: "Wyoming",
    cycle: "fy2027-2028",
    cycleLabel: "Fiscal years 2027 and 2028",
    fiscalYearStartMonth: 7,
    cadence: "biennial",
    documents: [
      {
        id: "summary",
        title: "Bill summary",
        publisher: "Wyoming Legislative Service Office",
        url: "https://example.gov/summary.pdf",
        format: "pdf",
        sha256: "a".repeat(64),
        bytes: 1,
        retrieved: "2026-12-12",
        pages: 2,
        sourceId: "budgets-56-summary",
      },
    ],
    events: [],
    snapshots: [],
    biennium: {
      label: "2026-28",
      snapshots: [
        two("proposed", [{ measure: "spending", amount: 3_000, row: "Gov Rec" }]),
        two("adopted", [{ measure: "spending", amount: 3_400, row: "General Fund (GF)" }]),
      ],
    },
    notes: [],
    ...over,
  };
}

const withChecks = (f: Omit<BudgetCycleFile, "checks">) => ({
  ...f,
  checks: [{ id: "x", description: "x", passed: true }],
});

function yearSnapshot(): BudgetSnapshot {
  return {
    id: "fy2027-adopted",
    fiscalYear: 2027,
    stage: "adopted",
    stageLabel: "Enacted",
    role: "budget_year",
    columnLabel: "FY 2027 Adopted",
    totals: [
      {
        measure: "spending",
        scope: "all_funds",
        basisKey: "all",
        basis: "all funds",
        value: { amount: 10, receipt: cite("Total", "FY 2027 Adopted") },
      },
    ],
    tables: [],
    notes: [],
  };
}

describe("the schema", () => {
  it("accepts a biennial cycle with no fiscal-year snapshots when its biennium has a spending total", () => {
    const file = validateBudgetCycle(withChecks(cycle()));
    expect(file.snapshots).toEqual([]);
    expect(isBienniumOnly(file)).toBe(true);
    // Only the adopted stage, with a spending total, is enough too.
    const adoptedOnly = cycle({
      biennium: {
        label: "2026-28",
        snapshots: [two("adopted", [{ measure: "spending", amount: 3_400, row: "GF" }])],
      },
    });
    expect(() => validateBudgetCycle(withChecks(adoptedOnly))).not.toThrow();
  });

  it("still needs a fiscal-year snapshot in every other cycle", () => {
    // No biennium at all.
    const bare = cycle();
    delete bare.biennium;
    expect(() => validateBudgetCycle(withChecks(bare))).toThrow(
      /at least one fiscal-year snapshot/,
    );
    // An annual cycle (named for one year, so it cannot carry a biennium either).
    const annual = { ...bare, cycle: "fy2027", cadence: "annual" as const };
    expect(() => validateBudgetCycle(withChecks(annual))).toThrow(
      /at least one fiscal-year snapshot/,
    );
    // An annual cadence with a biennium is refused twice over.
    expect(() => validateBudgetCycle(withChecks(cycle({ cadence: "annual" })))).toThrow(
      /at least one fiscal-year snapshot/,
    );
    // A biennium with no spending total (revenue only) does not make up for the missing years.
    const revenueOnly = cycle({
      biennium: {
        label: "2026-28",
        snapshots: [two("proposed", [{ measure: "revenue", amount: 3_700, row: "Revenue" }])],
      },
    });
    expect(() => validateBudgetCycle(withChecks(revenueOnly))).toThrow(
      /at least one fiscal-year snapshot/,
    );
    // An empty biennium is refused as before.
    expect(() =>
      validateBudgetCycle(withChecks(cycle({ biennium: { label: "2026-28", snapshots: [] } }))),
    ).toThrow();
    // A cycle with a year snapshot is not biennium-only, and validates as before.
    const withYear = cycle({ snapshots: [yearSnapshot()] });
    expect(isBienniumOnly(validateBudgetCycle(withChecks(withYear)))).toBe(false);
  });
});

describe("the checks", () => {
  it("record the biennium-only rule on such a cycle, and only there", () => {
    const outcomes = checkCycle(cycle());
    expect(failures(outcomes)).toEqual([]);
    expect(outcomes.map((o) => o.id)).toContain("biennium-only");
    const withYear = checkCycle(cycle({ snapshots: [yearSnapshot()] }));
    expect(withYear.map((o) => o.id)).not.toContain("biennium-only");
  });

  it("block a biennium-only snapshot without a spending total", () => {
    const file = cycle({
      biennium: {
        label: "2026-28",
        snapshots: [
          two("proposed", [{ measure: "revenue", amount: 3_700, row: "Revenue" }]),
          two("adopted", [{ measure: "spending", amount: 3_400, row: "GF" }]),
        ],
      },
    });
    expect(failures(checkCycle(file)).join("\n")).toMatch(/has no spending total/);
  });

  it("keep a biennium's proposed and adopted figures distinct", () => {
    const same = cycle({
      biennium: {
        label: "2026-28",
        snapshots: [
          { ...two("proposed", [{ measure: "spending", amount: 1, row: "GF" }]) },
          two("adopted", [{ measure: "spending", amount: 1, row: "GF" }]),
        ],
      },
    });
    // The proposed snapshot cites the adopted column: the stage check and the distinct check catch it.
    const b = same.biennium?.snapshots[0];
    if (b === undefined) throw new Error("fixture");
    firstOf(b.totals).value.receipt = cite("GF", ENACTED);
    expect(failures(checkCycle(same)).join("\n")).toMatch(/cite the same printed figure/);
  });
});

describe("the Census cross-check", () => {
  const spec = (census: PlaceBudgetSpec["census"]): PlaceBudgetSpec => ({
    placeId: "56",
    placeName: "Wyoming",
    fiscalYearStartMonth: 7,
    documents: [],
    cycles: () => [],
    census,
  });
  const files = [validateBudgetCycle(withChecks(cycle()))];
  const nowhere = join(import.meta.dirname, "no-such-place.json");

  it("is skipped with the place's reason, or the general one, and invents no fiscal-year figure", () => {
    const own = censusCrosscheck(
      spec({ comparisons: [], unavailable: "Two-year figures only." }),
      files,
      nowhere,
    );
    expect(own).toMatchObject({ comparisons: [], unavailable: "Two-year figures only." });
    const general = censusCrosscheck(spec({ comparisons: [], unavailable: null }), files, nowhere);
    expect(general.comparisons).toEqual([]);
    expect(general.unavailable).toBe(BIENNIUM_ONLY_UNAVAILABLE);
    expect(general.unavailable).toMatch(/two years at a time/);
  });

  it("refuses a comparison asked for a biennium-only cycle", () => {
    const placePath = join(import.meta.dirname, "..", "..", "data", "places", "56.json");
    expect(() =>
      censusCrosscheck(
        spec({
          comparisons: [
            {
              fiscalYear: 2027,
              cycle: "fy2027-2028",
              snapshot: "biennium-2026-28-adopted",
              differences: ["x"],
            },
          ],
          unavailable: null,
        }),
        files,
        placePath,
      ),
    ).toThrow(/biennium-only/);
  });
});
