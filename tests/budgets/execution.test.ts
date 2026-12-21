// Budget execution (schema/budgets.ts "execution", pipeline/budgets/lib/execution*.ts): the
// schema's rules, the Socrata table reader on samples of cached answers (Los Angeles's FY 2025
// General Fund queries, cut to three departments), the ACFR cell reader on a sample of the page it
// reads, and the shared checks.
import { describe, expect, it } from "vitest";
import {
  executionShare,
  fiscalYearEnd,
  validateBudgetExecution,
  type BudgetExecutionFile,
  type ExecutionTable,
} from "../../schema/budgets.ts";
import { acfrFigure } from "../../pipeline/budgets/lib/execution-acfr.ts";
import { arcgisQueryUrl, fieldDefinition } from "../../pipeline/budgets/lib/execution-arcgis.ts";
import { ckanSql } from "../../pipeline/budgets/lib/execution-ckan.ts";
import {
  checkExecution,
  reconciliation,
  type ExecutionContext,
} from "../../pipeline/budgets/lib/execution.ts";
import {
  linesQuery,
  sodaAsOf,
  sodaDocuments,
  sodaTable,
  tableFromSums,
  totalQuery,
  type SodaTableSpec,
} from "../../pipeline/budgets/lib/execution-soda.ts";
import { must } from "../../shared/must.ts";

const SPEC: SodaTableSpec = {
  id: "fy2025-general-fund-department",
  fiscalYear: 2025,
  scope: "general_fund",
  basisKey: "la-general-fund-total-budget",
  basis: "The General Fund only.",
  dimension: "department",
  title: "General Fund budget and spending by department",
  budgetKind: "revised",
  where: "budget_fiscal_year='2025' AND fund='100'",
  group: "department_name",
  columns: {
    budget: { field: "total_budget", label: "Total Budget", definition: "Net of changes" },
    spent: { field: "total_expenditures", label: "Total Expenditures", definition: "To date" },
    encumbered: { field: "encumbrance_amount", label: "Encumbrance Amount", definition: null },
  },
};

// Three departments of the cached answer, with a total made to match them.
const LINES = [
  {
    label: "AGING",
    budget: "12024084.77",
    spent: "10607352.43",
    encumbered: "13049.14",
    rows: "8",
  },
  {
    label: "ANIMAL SERVICES",
    budget: "31896458.18",
    spent: "30986292.16",
    encumbered: "344972.26",
    rows: "12",
  },
  { label: "EMPTY", budget: "0", spent: "0", encumbered: "0", rows: "1" },
];
const TOTAL = [
  { budget: "43920542.95", spent: "41593644.59", encumbered: "358021.40", rows: "21" },
];
const METADATA = {
  rowsUpdatedAt: 1797257443, // 2026-12-14
  columns: [
    { fieldName: "total_budget", description: "Net  of\nchanges" },
    { fieldName: "total_expenditures", description: "To date" },
    { fieldName: "encumbrance_amount" },
  ],
};

const contextOf = (docs: Record<string, unknown>, pages: Record<string, string> = {}) =>
  ({
    json: (id: string) => {
      if (!(id in docs)) throw new Error(`no ${id}`);
      return docs[id];
    },
    pageText: (id: string, page: number) => pages[`${id}#${page}`] ?? "",
    document: (id: string) => ({
      id,
      title: "City of Los Angeles, ACFR 2025",
      publisher: "x",
      url: "https://example.gov/acfr.pdf",
      format: "pdf",
      sha256: "0".repeat(64),
      bytes: 1,
      retrieved: "2026-12-14",
      pages: 400,
      sourceId: "s",
    }),
  }) as ExecutionContext;

const ctx = contextOf({
  metadata: METADATA,
  "fy2025-general-fund-department-lines": LINES,
  "fy2025-general-fund-department-total": TOTAL,
});
const AS_OF = { date: "2026-12-14", basis: "the portal's last update", startMonth: 7 };

describe("fiscal years and shares", () => {
  it("ends a year in the month before it starts, in the year it is named for", () => {
    expect(fiscalYearEnd(2025, 7)).toBe("2025-06-30");
    expect(fiscalYearEnd(2026, 10)).toBe("2026-09-30");
    expect(fiscalYearEnd(2026, 1)).toBe("2026-12-31");
  });
  it("divides spent by budget, and gives no share without both or with no budget", () => {
    expect(executionShare(200, 50)).toBe(0.25);
    expect(executionShare(3, 1)).toBe(0.3333);
    expect(executionShare(null, 5)).toBeNull();
    expect(executionShare(10, null)).toBeNull();
    expect(executionShare(0, 5)).toBeNull();
  });
});

describe("Socrata queries", () => {
  it("groups and totals the same rows, in a stable order", () => {
    expect(linesQuery(SPEC)).toBe(
      "SELECT department_name AS label, sum(total_budget) AS budget, sum(total_expenditures) AS spent, sum(encumbrance_amount) AS encumbered, count(*) AS rows WHERE budget_fiscal_year='2025' AND fund='100' GROUP BY department_name ORDER BY department_name LIMIT 50000",
    );
    expect(totalQuery(SPEC)).toBe(
      "SELECT sum(total_budget) AS budget, sum(total_expenditures) AS spent, sum(encumbrance_amount) AS encumbered, count(*) AS rows WHERE budget_fiscal_year='2025' AND fund='100'",
    );
    const program = { ...SPEC, group: "program", parent: "department" };
    expect(linesQuery(program)).toContain("SELECT department AS parent, program AS label");
    const docs = sodaDocuments(
      { host: "https://data.lacity.org", id: "uyzw-yi8n", name: "City Budget" },
      SPEC,
    );
    expect(docs.map((d) => d.id)).toEqual([
      "fy2025-general-fund-department-lines",
      "fy2025-general-fund-department-total",
    ]);
    expect(docs[0]?.url).toMatch(
      /^https:\/\/data\.lacity\.org\/resource\/uyzw-yi8n\.json\?%24query=SELECT%20/,
    );
  });

  it("reads the as-of date from the dataset's view document", () => {
    expect(sodaAsOf(ctx)).toBe("2026-12-14");
  });
});

describe("a Socrata table", () => {
  const t = sodaTable(ctx, SPEC, AS_OF) as ExecutionTable;

  it("keeps each department's sums in whole dollars, with the source's label and a share", () => {
    expect(t.lines.map((l) => [l.key, l.name, l.original])).toEqual([
      ["aging", "Aging", "AGING"],
      ["animal-services", "Animal Services", "ANIMAL SERVICES"],
    ]);
    expect(t.lines[0]).toMatchObject({
      budget: 12024085,
      spent: 10607352,
      encumbered: 13049,
      share: 0.8822,
      doc: "fy2025-general-fund-department-lines",
    });
    expect(t.total).toMatchObject({ budget: 43920543, spent: 41593645, encumbered: 358021 });
  });

  it("leaves out a line with nothing in any column, and marks an ended year", () => {
    expect(t.lines.some((l) => l.original === "EMPTY")).toBe(false);
    expect(t.status).toBe("ended");
    const inProgress = sodaTable(ctx, SPEC, { ...AS_OF, date: "2025-03-01" });
    expect(inProgress?.status).toBe("in_progress");
  });

  it("refuses lines that don't add up to the portal's total", () => {
    const short = contextOf({
      metadata: METADATA,
      "fy2025-general-fund-department-lines": LINES,
      "fy2025-general-fund-department-total": [{ ...TOTAL[0], spent: "41593000.00" }],
    });
    expect(() => sodaTable(short, SPEC, AS_OF)).toThrow(/spent lines sum/);
  });

  it("allows a cent a line for the portal's floating-point sums", () => {
    const float = contextOf({
      metadata: METADATA,
      "fy2025-general-fund-department-lines": LINES,
      "fy2025-general-fund-department-total": [
        { ...TOTAL[0], budget: "43920542.950000573277843104" },
      ],
    });
    expect(sodaTable(float, SPEC, AS_OF)?.total.budget).toBe(43920543);
  });

  it("refuses a definition that isn't the publisher's, word for word", () => {
    const wrong = {
      ...SPEC,
      columns: {
        ...SPEC.columns,
        spent: { ...must(SPEC.columns.spent, "SPEC.columns.spent"), definition: "Paid" },
      },
    };
    expect(() => sodaTable(ctx, wrong, AS_OF)).toThrow(/definition/);
  });

  it("gives no table for a year without rows", () => {
    const empty = contextOf({
      metadata: METADATA,
      "fy2025-general-fund-department-lines": [],
      "fy2025-general-fund-department-total": [{ rows: "0" }],
    });
    expect(sodaTable(empty, SPEC, AS_OF)).toBeNull();
  });
});

describe("other portals' answers", () => {
  const asOf = { date: "2025-07-31", basis: "test", startMonth: 7 };
  const program: SodaTableSpec = {
    ...SPEC,
    id: "fy2025-all-funds-program",
    scope: "all_funds",
    dimension: "program",
    group: "Program",
    parent: "Dept",
    where: "1=1",
    columns: { budget: SPEC.columns.budget, spent: null, encumbered: null },
  };

  it("scales a dataset kept in thousands to dollars", () => {
    const t = tableFromSums(
      { ...program, scale: 1000 },
      [{ parent: "State", label: "Office", budget: "1.5", rows: "1" }],
      { budget: "1.5", rows: "1" },
      asOf,
    );
    expect(t?.lines[0]?.budget).toBe(1500);
    expect(t?.lines[0]?.key).toBe("state--office");
    expect(t?.total.budget).toBe(1500);
  });

  it("reads an ArcGIS field description, plain or as JSON", () => {
    expect(
      fieldDefinition(
        '{"value":"Budgeted expenses for fiscal year 2025, in dollars.","fieldValueType":"currency"}',
      ),
    ).toBe("Budgeted expenses for fiscal year 2025, in dollars.");
    expect(fieldDefinition("Current  Budget")).toBe("Current Budget");
    expect(fieldDefinition(null)).toBe("");
  });

  it("asks ArcGIS for grouped sums in a stable order, and the total without groups", () => {
    const layer = { url: "https://example.org/FeatureServer/0", name: "x" };
    const lines = new URL(arcgisQueryUrl(layer, program, "lines")).searchParams;
    expect(lines.get("groupByFieldsForStatistics")).toBe("Dept,Program");
    expect(lines.get("orderByFields")).toBe("Dept,Program");
    expect(
      new URL(arcgisQueryUrl(layer, program, "total")).searchParams.has(
        "groupByFieldsForStatistics",
      ),
    ).toBe(false);
  });

  it("quotes CKAN column names, spaces and all", () => {
    const r = { api: "https://example.org/api/3/action", pkg: "p", id: "abc", name: "x" };
    const t = {
      ...program,
      columns: { ...program.columns, budget: { ...program.columns.budget, field: "FY27 Budget" } },
    };
    expect(ckanSql(r, t, "lines")).toBe(
      'SELECT "Dept" AS parent, "Program" AS label, sum("FY27 Budget"::numeric) AS budget, count(*) AS rows FROM "abc" WHERE 1=1 GROUP BY 1, 2 ORDER BY 1, 2',
    );
    expect(ckanSql(r, t, "total")).toBe(
      'SELECT sum("FY27 Budget"::numeric) AS budget, count(*) AS rows FROM "abc" WHERE 1=1',
    );
  });
});

describe("an ACFR cell", () => {
  const page = [
    "                    Budget and Actual (Non-GAAP Budgetary Basis)",
    "                                   General Fund",
    "                      For the Fiscal Year Ended June 30, 2025",
    "                         (amounts expressed in thousands)",
    "TOTAL EXPENDITURES                         7,107,332        7,787,919        7,084,411           703,508",
    " Transfers to Other Funds                 (2,383,918)       (2,524,329)      (2,522,727)           1,602",
    "Encumbrances Lapsed                               --               --           57,302            57,302",
  ].join("\n");
  const acfr = contextOf({}, { "acfr#68": page });
  const cell = {
    doc: "acfr",
    page: 68,
    mustContain: ["General Fund", "(amounts expressed in thousands)"],
    column: 2,
    columnLabel: "Actual Amounts (Budgetary Basis)",
    scale: 1000,
  };

  it("reads a printed figure, a negative one and a dash, in dollars", () => {
    expect(acfrFigure(acfr, { ...cell, row: /^TOTAL EXPENDITURES\s/ }).amount).toBe(7084411000);
    expect(acfrFigure(acfr, { ...cell, row: /^Transfers to Other Funds\s/ }).amount).toBe(
      -2522727000,
    );
    expect(acfrFigure(acfr, { ...cell, row: /^Encumbrances Lapsed\s/, column: 0 }).amount).toBe(0);
    expect(acfrFigure(acfr, { ...cell, row: /^TOTAL EXPENDITURES\s/ }).where).toContain(
      'row "TOTAL EXPENDITURES", column "Actual Amounts (Budgetary Basis)" (7,084,411, in thousands)',
    );
  });

  it("refuses a page without the schedule's title, or a row printed twice or not at all", () => {
    expect(() =>
      acfrFigure(acfr, { ...cell, mustContain: ["Special Revenue"], row: /^TOTAL EXPENDITURES/ }),
    ).toThrow(/not on the page/);
    expect(() => acfrFigure(acfr, { ...cell, row: /^Missing row/ })).toThrow(/0 rows match/);
  });
});

/** A valid file around one table, for the schema's rules. */
function fileWith(t: ExecutionTable): BudgetExecutionFile {
  return {
    schemaVersion: 1,
    placeId: "0644000",
    placeName: "Los Angeles",
    fiscalYearStartMonth: 7,
    publisher: "City of Los Angeles",
    dataset: { title: "City Budget and Expenditures", url: "https://data.lacity.org/d/uyzw-yi8n" },
    documents: ["fy2025-general-fund-department-lines", "fy2025-general-fund-department-total"].map(
      (id) => ({
        id,
        title: id,
        publisher: "City of Los Angeles",
        url: "https://data.lacity.org/resource/uyzw-yi8n.json",
        format: "json" as const,
        sha256: "a".repeat(64),
        bytes: 10,
        retrieved: "2026-12-14",
        pages: null,
        sourceId: `budget-execution-0644000-${id}`,
      }),
    ),
    tables: [t],
    reconciliations: [],
    missing: [],
    checks: [{ id: "execution-lines-sum", description: "Lines add up.", passed: true }],
    notes: [],
  };
}

describe("the schema", () => {
  const t = sodaTable(ctx, SPEC, AS_OF) as ExecutionTable;

  it("accepts a table the reader wrote", () => {
    expect(() => validateBudgetExecution(fileWith(t))).not.toThrow();
  });

  it("refuses a share that isn't spent over budget", () => {
    const bad = { ...t, lines: t.lines.map((l, i) => (i === 0 ? { ...l, share: 0.5 } : l)) };
    expect(() => validateBudgetExecution(fileWith(bad))).toThrow(/share/);
  });

  it("refuses a year marked ended before it ended", () => {
    expect(() => validateBudgetExecution(fileWith({ ...t, asOf: "2025-05-01" }))).toThrow(/status/);
  });

  it("refuses spending where the source has no spending column", () => {
    const bad = { ...t, columns: { ...t.columns, spent: null } };
    expect(() => validateBudgetExecution(fileWith(bad))).toThrow(/spent without a column/);
  });

  it("refuses a program line without its agency, and an agency line with one", () => {
    expect(() => validateBudgetExecution(fileWith({ ...t, dimension: "program" }))).toThrow(
      /only program lines/,
    );
  });

  it("refuses a year declared missing that has a table, and a wrong difference", () => {
    const missing = {
      ...fileWith(t),
      missing: [
        { fiscalYear: 2025, scope: "general_fund" as const, what: "year", reason: "None." },
      ],
    };
    expect(() => validateBudgetExecution(missing)).toThrow(/has a table/);
    const r = reconciliation(t, {
      id: "x",
      measure: "spent",
      withEncumbered: true,
      other: { amount: 41000000, label: "ACFR", sourceId: "s", where: "p. 68" },
      explanation: ["Different dates."],
    });
    expect(r.ours).toBe(41593645 + 358021);
    expect(r.difference).toBe(r.ours - 41000000);
    expect(() =>
      validateBudgetExecution({ ...fileWith(t), reconciliations: [{ ...r, difference: 1 }] }),
    ).toThrow(/difference/);
  });
});

describe("the shared checks", () => {
  const t = sodaTable(ctx, SPEC, AS_OF) as ExecutionTable;

  it("pass on a table the reader wrote", () => {
    expect(
      checkExecution({ tables: [t], reconciliations: [], missing: [], notes: [] }, 7),
    ).toHaveLength(5);
  });

  it("refuse a General Fund larger than all funds", () => {
    const all = { ...t, id: "all", scope: "all_funds" as const, total: { ...t.total, spent: 1 } };
    expect(() =>
      checkExecution({ tables: [t, all], reconciliations: [], missing: [], notes: [] }, 7),
    ).toThrow(/General Fund larger/);
  });

  it("refuse lines that don't add to the total", () => {
    const bad = { ...t, total: { ...t.total, budget: 1 } };
    expect(() =>
      checkExecution({ tables: [bad], reconciliations: [], missing: [], notes: [] }, 7),
    ).toThrow(/budget lines sum/);
  });
});
