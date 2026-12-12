// Pennsylvania's approved stage alias (pipeline/budgets/lib/stage-aliases.ts): a column of the
// Governor's Executive Budget names the proposed stage, only for the edition's own budget year.
import { describe, expect, it } from "vitest";
import { aliasStage } from "../../pipeline/budgets/lib/stage-aliases.ts";

describe("Pennsylvania Governor's Executive Budget columns", () => {
  it("reads the budget year's column of each table as proposed", () => {
    for (const table of [
      "Summary of Revenues and Expenditures for the Operating Program",
      "General Fund Revenue Summary",
      "Authorized Salaried Complement by Agency",
      "General Fund Tracking Run",
    ])
      expect(aliasStage(`Governor's Executive Budget 2026-27, ${table}: 2026-27 Budget`)).toBe(
        "proposed",
      );
    expect(
      aliasStage("Governor's Executive Budget 2026-27, Department Funding Summary: General Fund"),
    ).toBe("proposed");
    expect(
      aliasStage("Governor's Executive Budget 2021-22, Department Funding Summary: Augmentations"),
    ).toBe("proposed");
  });

  it("refuses another year's column, actuals, estimates and the bare header", () => {
    for (const column of [
      "Governor's Executive Budget 2026-27, General Fund Revenue Summary: 2027-28 Budget",
      "Governor's Executive Budget 2026-27, General Fund Revenue Summary: 2025-26 Estimated",
      "Governor's Executive Budget 2026-27, Authorized Salaried Complement by Agency: 2024-25 Actual",
      "Governor's Executive Budget 2026-27, General Fund Tracking Run: 2025-26 Available with Supplementals",
      "Governor's Executive Budget 2026-27, Program Funding Summary: 2026-27 Budget",
      "2026-27 Budget",
      "2026-27 Enacted Budget, General Fund Tracking Run: 2026-27 Budget",
    ])
      expect(aliasStage(column)).toBeNull();
  });
});
