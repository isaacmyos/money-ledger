// Approved stage-label aliases (pipeline/budgets/lib/stage-aliases.ts): a publisher's shorthand
// names its stage, only that stage, and only as a whole column header.
import { describe, expect, it } from "vitest";
import type { BudgetCycleFile, BudgetSnapshot } from "../../schema/budgets.ts";
import { checkCycle, failures } from "../../pipeline/budgets/lib/checks.ts";
import { aliasStage, STAGE_ALIASES } from "../../pipeline/budgets/lib/stage-aliases.ts";

function cycleWith(
  stage: BudgetSnapshot["stage"],
  column: string,
): Omit<BudgetCycleFile, "checks"> {
  const receipt = {
    doc: "cfs",
    page: 1,
    pageLabel: "printed page 1",
    table: "T",
    row: "Total",
    column,
  };
  const value = { amount: 100, receipt };
  return {
    schemaVersion: 1,
    placeId: "27",
    placeName: "Minnesota",
    cycle: "fy2026-2027",
    cycleLabel: "Biennium FY 2026-27",
    fiscalYearStartMonth: 7,
    cadence: "biennial",
    // A title that names no stage, so the column header is the only stage label.
    documents: [
      {
        id: "cfs",
        title: "Consolidated Fund Statement",
        publisher: "Minnesota Management and Budget",
        url: "https://example.gov/cfs.pdf",
        format: "pdf",
        sha256: "0".repeat(64),
        bytes: 1,
        retrieved: "2026-12-12",
        pages: 1,
        sourceId: "budgets-27-cfs",
      },
    ],
    events: [],
    snapshots: [
      {
        id: `fy2026-${stage}`,
        fiscalYear: 2026,
        stage,
        stageLabel: stage,
        role: "biennium_year",
        columnLabel: column,
        totals: [{ measure: "spending", scope: "all_funds", basisKey: "cfs", basis: "b", value }],
        tables: [],
        notes: [],
      },
    ],
    notes: [],
  };
}

const stageProblems = (stage: BudgetSnapshot["stage"], column: string) =>
  failures(checkCycle(cycleWith(stage, column)));

describe("stage-label aliases", () => {
  it("each say who uses them and what they mean", () => {
    for (const a of STAGE_ALIASES) {
      expect(a.publisher.length).toBeGreaterThan(0);
      expect(a.meaning.length).toBeGreaterThan(0);
    }
  });

  it("read Minnesota's headers as the stage the lead approved", () => {
    expect(aliasStage("Governor's Rec 2026")).toBe("proposed");
    expect(aliasStage("Gov Rec 2022")).toBe("proposed");
    expect(aliasStage("EOS 25 Fcst 2026")).toBe("adopted");
    expect(stageProblems("proposed", "Governor's Rec 2026")).toEqual([]);
    expect(stageProblems("adopted", "EOS 25 Fcst 2026")).toEqual([]);
  });

  it("read New York's Executive Budget header as proposed, and leave its enacted header to the stage words", () => {
    expect(aliasStage("Appropriations Recommended 2026-27")).toBe("proposed");
    expect(stageProblems("proposed", "Appropriations Recommended 2026-27")).toEqual([]);
    expect(stageProblems("adopted", "Appropriations Recommended 2026-27").join("\n")).toMatch(
      /is not a adopted column/,
    );
    expect(aliasStage("Enacted Appropriations 2026-27")).toBeNull();
    expect(stageProblems("adopted", "Enacted Appropriations 2026-27")).toEqual([]);
    expect(aliasStage("Reappropriations Recommended 2026-27")).toBeNull();
  });

  it("read California's schedule columns by the edition in their title, never by the header", () => {
    const enacted = "SCHEDULE 9 AT 2026 BUDGET ACT: Estimated 2026-27 / Budget Total";
    const governor = "SCHEDULE 9 AT 2026-27 GOVERNOR'S BUDGET: Estimated 2026-27 / Budget Total";
    expect(aliasStage(governor)).toBe("proposed");
    expect(aliasStage(enacted)).toBe("adopted");
    expect(aliasStage("SCHEDULE 4 AT 2026 BUDGET ACT: Proposed 2026-27* / Positions")).toBe(
      "adopted",
    );
    expect(aliasStage("SCHEDULE 9 AT 2026 BUDGET ACT: Estimated 2026-27 / Federal Funds")).toBe(
      "adopted",
    );
    expect(stageProblems("proposed", governor)).toEqual([]);
    expect(stageProblems("adopted", enacted)).toEqual([]);
    // The header alone, the same in both editions, names no stage and stays refused.
    expect(aliasStage("Estimated 2026-27")).toBeNull();
    expect(stageProblems("adopted", "Estimated 2026-27").join("\n")).toMatch(
      /not a proposed or adopted budget/,
    );
    expect(aliasStage("SCHEDULE 9 AT 2026 BUDGET ACT: Actual 2024-25 / Budget Total")).toBeNull();
  });

  it("never read an enacted California edition as proposed", () => {
    for (const column of [
      "SCHEDULE 9 AT 2026 BUDGET ACT: Estimated 2026-27 / Budget Total",
      "SCHEDULE 8 AT 2026 BUDGET ACT: Estimated 2026-27 / General Fund",
      "SCHEDULE 4 AT 2026 BUDGET ACT: Proposed 2026-27* / Positions",
      "SCHEDULE 1 AT 2026 BUDGET ACT: 2026-27 / Expenditure Totals",
    ]) {
      expect(aliasStage(column)).toBe("adopted");
      expect(stageProblems("proposed", column).join("\n")).toMatch(
        /does not name the proposed stage/,
      );
    }
  });

  it("read California's May Revision as proposed, and only the May Revision", () => {
    expect(aliasStage("May Revision Total State Fund*")).toBe("proposed");
    expect(aliasStage("May Revision Total General Fund*")).toBe("proposed");
    expect(stageProblems("proposed", "May Revision Total State Fund*")).toEqual([]);
    expect(stageProblems("adopted", "May Revision Total State Fund*").join("\n")).toMatch(
      /does not name the adopted stage/,
    );
    expect(aliasStage("Revised Budget 2026-27")).toBeNull();
  });

  it("read a Connecticut budget act's year column as adopted, and only with the act named", () => {
    expect(aliasStage("Public Act No. 25-168: 2025-2026")).toBe("adopted");
    expect(aliasStage("Special Act No. 21-15: 2022-2023")).toBe("adopted");
    expect(stageProblems("adopted", "Public Act No. 25-168: 2025-2026")).toEqual([]);
    expect(stageProblems("proposed", "Public Act No. 25-168: 2025-2026").join("\n")).toMatch(
      /does not name the proposed stage/,
    );
    // The bare header is the same in the Governor's bill and the act, and names no stage.
    expect(aliasStage("2025-2026")).toBeNull();
    expect(aliasStage("Public Act No. 25-168: Actual 2024-2025")).toBeNull();
    // The Governor's bill is named by the general stage words, without an alias.
    expect(aliasStage("Governor's Budget, Section C: 2025-2026")).toBeNull();
    expect(stageProblems("proposed", "Governor's Budget, Section C: 2025-2026")).toEqual([]);
  });

  it("name only their own stage", () => {
    expect(stageProblems("adopted", "Governor's Rec 2026").join("\n")).toMatch(
      /is not a adopted column/,
    );
    expect(stageProblems("proposed", "EOS 23 Fcst 2024").join("\n")).toMatch(
      /is not a proposed column/,
    );
  });

  it("match whole headers only, so other forecasts stay refused", () => {
    expect(aliasStage("Nov 24 Fcst 2026")).toBeNull();
    expect(aliasStage("EOS 25 Fcst 2026 revised")).toBeNull();
    expect(stageProblems("adopted", "February Forecast 2026").join("\n")).toMatch(
      /not a proposed or adopted budget/,
    );
  });
});
