import { describe, expect, it } from "vitest";
import {
  validateBudgetCycle,
  type BudgetCycleFile,
  type BudgetSnapshot,
  type BudgetTable,
} from "../../schema/budgets.ts";
import { layoutTable } from "../../pipeline/budgets/lib/build.ts";
import { checkCycle, failures } from "../../pipeline/budgets/lib/checks.ts";
import type { PlaceContext } from "../../pipeline/budgets/lib/place.ts";
import { htmlToText } from "../../pipeline/budgets/lib/html.ts";
import { figureValue, parseLayoutTable } from "../../pipeline/budgets/lib/layout.ts";
import { nameKey, normalizeLabel, tidyName } from "../../pipeline/budgets/lib/normalize.ts";
import {
  parseScheduleA,
  parseScheduleB,
} from "../../pipeline/budgets/tx-el-paso/el-paso-changes.ts";
import { itemAt } from "../../shared/must.ts";

describe("layout tables", () => {
  const page = [
    "                 All Funds Expenditures",
    "   DEPARTMENTS              FY 2025 ACTUAL    FY 2026 ADOPTED   FY 2027 ADOPTED",
    "   ANIMAL SERVICES             $11,424,319       $13,091,383       $15,136,782",
    "   CAPITAL IMPROVEMENT PLAN    110,555,718                 -                 -",
    "   INTERGOVERNMENTAL",
    "   EXPENDITURES                   (189,422)          1,000             2,000",
    "   Grand Total $ 1,000,000 $ 1,100,000 $ 1,200,000",
    "",
    "   Notes below the table",
  ].join("\n");
  const spec = { start: /DEPARTMENTS/, end: /^Grand Total$/, columns: 3 };

  it("reads labels, figures, wrapped labels and a total row with loose dollar signs", () => {
    const rows = parseLayoutTable(page, spec);
    expect(rows.map((r) => r.label)).toEqual([
      "ANIMAL SERVICES",
      "CAPITAL IMPROVEMENT PLAN",
      "INTERGOVERNMENTAL EXPENDITURES",
      "Grand Total",
    ]);
    expect(rows[0]?.figures).toEqual(["11,424,319", "13,091,383", "15,136,782"]);
    expect(rows[1]?.figures).toEqual(["110,555,718", "-", "-"]);
    expect(rows[3]?.figures).toEqual(["1,000,000", "1,100,000", "1,200,000"]);
  });

  it("drops footnote markers and trailing text, and labels an unlabeled total", () => {
    const fte = [
      "Department     FY 2025   FY 2026   FY 2027   (Decrease)",
      "LIBRARY         174.25    176.80    176.50       (.30)   15",
      "CITY CLERK        8.00      8.00      8.00           -",
      "FTE Grand Total 182.25    184.80    184.50       (.30)",
    ].join("\n");
    const rows = parseLayoutTable(fte, {
      start: /^Department/,
      end: /^FTE Grand Total$/,
      columns: 4,
      footnotes: true,
    });
    expect(rows[0]?.figures).toEqual(["174.25", "176.80", "176.50", "(.30)"]);
    const deck = [
      "  ADOPTED   PRELIMINARY   VARIANCE",
      "SALES TAXES 146,725,816 157,931,000 11,205,184 4.8% increase over FY 2026 projection",
      "INTEREST 2,500,000 2,500,000 -",
      "$149,225,816 $160,431,000 $11,205,184",
    ].join("\n");
    const rows2 = parseLayoutTable(deck, {
      start: /ADOPTED\s+PRELIMINARY/,
      end: /^Total$/,
      columns: 3,
      trailingText: true,
      unlabeledTotal: "Total",
    });
    expect(rows2.map((r) => [r.label, r.figures[1]])).toEqual([
      ["SALES TAXES", "157,931,000"],
      ["INTEREST", "2,500,000"],
      ["Total", "160,431,000"],
    ]);
  });

  it("refuses a row with the wrong number of figures, or a missing total", () => {
    expect(() => parseLayoutTable("DEPARTMENTS\nPOLICE 1 2\nGrand Total 1 2 3", spec)).toThrow(
      /expected 3/,
    );
    expect(() => parseLayoutTable("DEPARTMENTS\nPOLICE 1 2 3", spec)).toThrow(/not found/);
  });

  it("reads printed figures", () => {
    expect(figureValue("$1,234")).toBe(1234);
    expect(figureValue("(1,234)")).toBe(-1234);
    expect(figureValue("($6,654,040)")).toBe(-6654040);
    expect(figureValue("(.30)")).toBe(-0.3);
    expect(figureValue("-1%")).toBe(-1);
    expect(figureValue("-")).toBeNull();
    expect(() => figureValue("N/A")).toThrow();
  });
});

describe("names", () => {
  it("tidies case and ampersands, keeping acronyms and mixed case", () => {
    expect(tidyName("PARKS & RECREATION")).toBe("Parks and Recreation");
    expect(tidyName("OFFICE OF THE COMPTROLLER")).toBe("Office of the Comptroller");
    expect(tidyName("NON-DEPARTMENTAL")).toBe("Non-Departmental");
    expect(tidyName("SIF REVENUES")).toBe("SIF Revenues");
    expect(tidyName("OTHER SOURCES (USES)")).toBe("Other Sources (Uses)");
    expect(tidyName("Arts & Cultural Affairs")).toBe("Arts and Cultural Affairs");
    expect(tidyName("Mayor’s Office")).toBe("Mayor's Office");
  });

  it("keys names and applies a place's aliases", () => {
    expect(nameKey("Mayor's Office")).toBe("mayors-office");
    expect(
      normalizeLabel("INTERNAL AUDIT DEPARTMENT", {
        "Internal Audit Department": "Internal Audit",
      }),
    ).toEqual({
      name: "Internal Audit",
      key: "internal-audit",
    });
  });

  it("decodes HTML text", () => {
    expect(htmlToText("<p>Mayor&rsquo;s <b>2027</b>&nbsp;budget</p><script>x()</script>")).toBe(
      "Mayor’s 2027 budget",
    );
  });
});

// ---- checks ----

const cite = (column: string, row: string | null = null) => ({
  doc: "book",
  page: 1,
  pageLabel: "printed page 1",
  table: "Summary by Department",
  row,
  column,
});

function table(
  id: string,
  scope: BudgetTable["scope"],
  lines: [string, number][],
  total: number,
  column = "FY 2027 ADOPTED",
): BudgetTable {
  return {
    id,
    measure: "spending",
    scope,
    dimension: "department",
    basisKey: scope === "all_funds" ? "book-all-funds" : "general-fund",
    precision: 1,
    title: "Summary by Department",
    total: { amount: total, receipt: cite(column, "Grand Total") },
    lines: lines.map(([name, amount]) => ({
      key: nameKey(name),
      name,
      original: name.toUpperCase(),
      amount,
      receipt: cite(column, name.toUpperCase()),
    })),
  };
}

function snapshot(overrides: Partial<BudgetSnapshot> = {}): BudgetSnapshot {
  const all = table(
    "all",
    "all_funds",
    [
      ["Police", 60],
      ["Fire", 40],
    ],
    100,
  );
  const general = table(
    "general",
    "general_fund",
    [
      ["Police", 50],
      ["Fire", 30],
    ],
    80,
  );
  return {
    id: "fy2027-adopted",
    fiscalYear: 2027,
    stage: "adopted",
    stageLabel: "Adopted",
    role: "budget_year",
    columnLabel: "FY 2027 ADOPTED",
    totals: [
      {
        measure: "spending",
        scope: "all_funds",
        basisKey: "book-all-funds",
        basis: "all",
        value: all.total,
      },
      {
        measure: "spending",
        scope: "general_fund",
        basisKey: "general-fund",
        basis: "gf",
        value: general.total,
      },
    ],
    tables: [all, general],
    notes: [],
    ...overrides,
  };
}

function cycle(
  snapshots: BudgetSnapshot[],
  events: BudgetCycleFile["events"] = [],
): Omit<BudgetCycleFile, "checks"> {
  return {
    schemaVersion: 1,
    placeId: "4824000",
    placeName: "Test City",
    cycle: "fy2027",
    cycleLabel: "Fiscal year 2027",
    fiscalYearStartMonth: 9,
    cadence: "annual",
    documents: [
      {
        id: "book",
        title: "Fiscal Year 2027 Adopted Budget",
        publisher: "Test City",
        url: "https://example.gov/book.pdf",
        format: "pdf",
        sha256: "0".repeat(64),
        bytes: 1,
        retrieved: "2026-12-12",
        pages: 10,
        sourceId: "budgets-test-book",
      },
    ],
    events,
    snapshots,
    notes: [],
  };
}

describe("budget checks", () => {
  it("pass a consistent adopted snapshot, and the file validates", () => {
    const file = cycle([snapshot()]);
    expect(failures(checkCycle(file))).toEqual([]);
    expect(() =>
      validateBudgetCycle({
        ...file,
        checks: [{ id: "x", description: "x", passed: true }],
      }),
    ).not.toThrow();
  });

  it("block departments that do not add up to the stated total", () => {
    const bad = table(
      "all",
      "all_funds",
      [
        ["Police", 60],
        ["Fire", 30],
      ],
      100,
    );
    const s = snapshot();
    const file = cycle([{ ...s, tables: [bad, ...s.tables.slice(1)] }]);
    expect(failures(checkCycle(file)).join("\n")).toMatch(/add up to 90/);
  });

  it("allow differences within the book's rounding", () => {
    const rounded = table(
      "all",
      "all_funds",
      [
        ["Police", 60],
        ["Fire", 41],
      ],
      100,
    );
    const s = snapshot();
    expect(
      failures(checkCycle(cycle([{ ...s, tables: [rounded, ...s.tables.slice(1)] }]))),
    ).toEqual([]);
  });

  it("block a general fund larger than all funds", () => {
    const s = snapshot();
    const totals = s.totals.map((t) =>
      t.scope === "general_fund" ? { ...t, value: { ...t.value, amount: 120 } } : t,
    );
    expect(failures(checkCycle(cycle([{ ...s, totals, tables: [] }]))).join("\n")).toMatch(
      /more than all funds/,
    );
  });

  it("block adopted figures labeled as proposed", () => {
    const s = snapshot({
      id: "fy2027-proposed",
      stage: "proposed",
      columnLabel: "FY 2027 Proposed",
    });
    const problems = failures(checkCycle(cycle([s]))).join("\n");
    expect(problems).toMatch(/is not a proposed column/);
  });

  it("block figures from actual, estimated, amended or outlook columns", () => {
    for (const column of ["FY 2026 Amended Budget", "FY 2026 Estimate", "FY 2025 Actual"]) {
      const s = snapshot();
      const t = itemAt(s.tables, 0);
      const moved = { ...t, total: { ...t.total, receipt: { ...t.total.receipt, column } } };
      const problems = failures(checkCycle(cycle([{ ...s, tables: [moved] }]))).join("\n");
      expect(problems).toMatch(/is not a proposed or adopted budget/);
    }
  });

  it("block one printed figure used as both proposed and adopted", () => {
    const adopted = snapshot();
    const proposed = snapshot({
      id: "fy2027-proposed",
      stage: "proposed",
      columnLabel: "FY 2027 Proposed",
      tables: [],
    });
    expect(failures(checkCycle(cycle([proposed, adopted]))).join("\n")).toMatch(
      /same printed figure/,
    );
  });

  it("block dates out of order and money that is not whole dollars", () => {
    const quote = { ...cite("x"), column: null, quote: "q" };
    const events: BudgetCycleFile["events"] = [
      { kind: "adopted", date: "2026-08-18", label: "Adopted", status: "held", receipt: quote },
      { kind: "hearing", date: "2026-08-20", label: "Hearing", status: "held", receipt: quote },
    ];
    const s = snapshot();
    const cents = {
      ...s,
      totals: s.totals.map((t) => ({ ...t, value: { ...t.value, amount: 100.5 } })),
    };
    const problems = failures(checkCycle(cycle([cents], events))).join("\n");
    expect(problems).toMatch(/comes after/);
    expect(problems).toMatch(/not whole dollars/);
  });

  describe("timeline with two proposals", () => {
    const quote = { ...cite("x"), column: null, quote: "q" };
    const ev = (kind: BudgetCycleFile["events"][number]["kind"], date: string) => ({
      kind,
      date,
      label: `${kind} ${date}`,
      status: "held" as const,
      receipt: quote,
    });
    const problemsOf = (events: BudgetCycleFile["events"]) =>
      failures(checkCycle(cycle([snapshot()], events))).filter((p) => p.includes("comes after"));

    it("lets a hearing on the first proposal come before a later proposed revision", () => {
      expect(
        problemsOf([
          ev("proposed_released", "2026-02-17"),
          ev("hearing", "2026-03-11"),
          ev("proposed_released", "2026-05-12"),
          ev("hearing", "2026-05-30"),
          ev("adopted", "2026-06-30"),
        ]),
      ).toEqual([]);
    });

    it("still blocks a hearing before the first proposal, or after adoption", () => {
      expect(
        problemsOf([
          ev("hearing", "2026-01-10"),
          ev("proposed_released", "2026-02-17"),
          ev("proposed_released", "2026-05-12"),
        ]).join("\n"),
      ).toMatch(
        /hearing 2026-01-10.*comes after|proposed_released 2026-02-17.*comes after hearing/,
      );
      expect(
        problemsOf([
          ev("proposed_released", "2026-02-17"),
          ev("adopted", "2026-06-30"),
          ev("hearing", "2026-07-02"),
        ]).join("\n"),
      ).toMatch(/adopted 2026-06-30 .* comes after|comes after/);
    });

    it("blocks a later proposal released after adoption", () => {
      expect(
        problemsOf([
          ev("proposed_released", "2026-02-17"),
          ev("proposed_released", "2026-07-12"),
          ev("adopted", "2026-06-30"),
        ]).length,
      ).toBeGreaterThan(0);
    });
  });

  it("reject receipts that cite an unknown document", () => {
    const s = snapshot();
    const t = itemAt(s.tables, 0);
    const stray = { ...t, total: { ...t.total, receipt: { ...t.total.receipt, doc: "missing" } } };
    expect(() =>
      validateBudgetCycle({
        ...cycle([{ ...s, tables: [stray] }]),
        checks: [{ id: "x", description: "x", passed: true }],
      }),
    ).toThrow(/unknown document/);
  });
});

describe("El Paso Schedule A and B", () => {
  const scheduleA = [
    "   Beginning Proposed General Fund Expenditures                      655,320,318",
    "   Department                  Division Account Account Description   Inc / (Decrease)",
    "   NON-DEPARTMENTAL            99999     544050  OPERATING CONTINGENCY RESERVE      3,096,727",
    "                               99999     570000  INTERFUND TRANSFERS (USES)            78,000",
    "   Total Revisions to the General Fund Expenditures                    3,174,727",
    "   Beginning Proposed General Fund Revenue                            655,320,318",
    "   NON-DEPARTMENTAL            99999     401010  REAL PROPERTY TAX COLLECTIONS      3,174,727",
    "   Total Revisions to the General Fund Revenue                         3,174,727",
    "   Beginning Proposed Non-General Fund Revenue                        751,595,818",
    "   ECONOMIC DEVELOPMENT        48050     401010  REAL PROPERTY TAX COLLECTIONS        (64,361)",
    "   Total Revisions to the Non-General Fund Revenue                       (64,361)",
    "   Beginning Proposed Non-General Fund Expenditures                   751,595,818",
    "   ECONOMIC DEVELOPMENT        48050     570020  FUND BALANCE TRANSFERS (USES)        (64,361)",
    "   Total Revisions to the Non-General Fund Expenditures                  (64,361)",
  ].join("\n");

  it("reads changes by department, carrying the department down, and checks section totals", () => {
    const parsed = parseScheduleA([{ page: 797, text: scheduleA }]);
    expect(
      parsed.changes
        .filter((c) => c.section === "gf-spending")
        .map((c) => [c.department, c.amount]),
    ).toEqual([
      ["NON-DEPARTMENTAL", 3096727],
      ["NON-DEPARTMENTAL", 78000],
    ]);
    expect(parsed.revisions["other-spending"]).toBe(-64361);
    expect(() =>
      parseScheduleA([{ page: 797, text: scheduleA.replace("78,000", "79,000") }]),
    ).toThrow(/printed total/);
  });

  it("reads staffing changes and their total", () => {
    const text = [
      "   CITY MANAGER",
      "        U1155      Performance Analyst            Delete      (1.00)",
      "        U1170      Community Innovation Analyst   Add          1.00",
      "   TOTAL REVISIONS                                              -",
    ].join("\n");
    const parsed = parseScheduleB(text);
    expect(parsed.changes.map((c) => [c.department, c.fte])).toEqual([
      ["CITY MANAGER", -1],
      ["CITY MANAGER", 1],
    ]);
    expect(parsed.revisions).toBe(0);
  });
});

describe("tables over several pages", () => {
  const pages: Record<number, string> = {
    5: "Department   FY 2027 Adopted\nPOLICE        60\nFIRE          30",
    6: "Department   FY 2027 Adopted\nLIBRARY       10\nTotal        100",
  };
  const ctx: PlaceContext = {
    doc: () => {
      throw new Error("unused");
    },
    pageText: (_doc, page) => pages[page] ?? "",
    json: () => null,
    htmlText: () => "",
  };

  it("reads rows from each page and cites the page each line is on", () => {
    const t = layoutTable(ctx, {
      id: "spending-all-funds-by-department",
      measure: "spending",
      scope: "all_funds",
      dimension: "department",
      basisKey: "book-all-funds",
      precision: 1,
      doc: "book",
      page: 5,
      pageLabel: "printed page 5",
      title: "Summary by Department",
      layout: { start: /^Department/, end: /^Total$/, columns: 1 },
      column: 0,
      columnLabel: "FY 2027 Adopted",
      continuedOn: [{ page: 6, pageLabel: "printed page 6" }],
    });
    expect(t.lines.map((l) => [l.name, l.amount, l.receipt.page])).toEqual([
      ["Police", 60, 5],
      ["Fire", 30, 5],
      ["Library", 10, 6],
    ]);
    expect(t.total.amount).toBe(100);
    expect(t.total.receipt.page).toBe(6);
  });

  it("converts a table printed in thousands to dollars", () => {
    const t = layoutTable(ctx, {
      id: "spending-all-funds-by-department",
      measure: "spending",
      scope: "all_funds",
      dimension: "department",
      basisKey: "book-all-funds",
      precision: 1000,
      scale: 1000,
      doc: "book",
      page: 6,
      pageLabel: "printed page 6",
      title: "Summary by Department ($ in thousands)",
      layout: { start: /^Department/, end: /^Total$/, columns: 1 },
      column: 0,
      columnLabel: "FY 2027 Adopted",
    });
    expect(t.lines[0]?.amount).toBe(10_000);
    expect(t.total.amount).toBe(100_000);
  });
});
