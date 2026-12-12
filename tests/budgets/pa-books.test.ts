// Pennsylvania's readers (pipeline/budgets/pa/books.ts): the Governor's Executive Budget tables,
// printed with leader dots and footnote letters, and the General Fund tracking runs, with their
// department totals, single-appropriation departments, blank columns and change columns.
import { describe, expect, it } from "vitest";
import {
  bookTable,
  readBookRows,
  splitRow,
  trackingRunDepartments,
  withoutLeaders,
  type TrackingRunSpec,
} from "../../pipeline/budgets/pa/books.ts";

const COMPLEMENT = [
  "                                                     Authorized Salaried Complement by Agency",
  "                                                  2022-23       2023-24      2024-25      2025-26     2026-27",
  "Department                                         Actual       Actual       Actual       Available   Budget",
  "Governor's Office ..............................       88           98           98           100        100",
  "Executive Offices ................................ a 3,322        3,403        3,422        3,469      3,477",
  "Milk Board .....................................       22           22           22            22         22",
  "TOTAL ALL DEPARTMENTS ...........................   3,432        3,523        3,542         3,591      3,599",
  "",
  "                                                                I2       GOVERNOR’S EXECUTIVE BUDGET 2026-2027",
].join("\n");

const SPEC = {
  start: /^\s*Department\s+Actual/,
  end: /^TOTAL ALL DEPARTMENTS$/,
  columns: 5,
  column: 4,
  year: "2026-27",
};

describe("Executive Budget tables", () => {
  it("drops leader dots and the footnote letter after them", () => {
    expect(withoutLeaders("Executive Offices ........ a 3,322   3,403").trim()).toBe(
      "Executive Offices    3,322   3,403",
    );
  });

  it("reads the budget year's column and the total row", () => {
    const rows = readBookRows(COMPLEMENT, SPEC);
    expect(rows.map((r) => [r.label, r.figures[4]])).toEqual([
      ["Governor's Office", "100"],
      ["Executive Offices", "3,477"],
      ["Milk Board", "22"],
      ["TOTAL ALL DEPARTMENTS", "3,599"],
    ]);
  });

  it("refuses a column that is not the budget year's", () => {
    expect(() => readBookRows(COMPLEMENT, { ...SPEC, column: 3 })).toThrow(/headed 2025-26/);
    expect(() => readBookRows(COMPLEMENT, { ...SPEC, year: "2027-28" })).toThrow(
      /expected 2027-28/,
    );
  });

  it("builds a table with a receipt per line, in the printed unit", () => {
    const t = bookTable(() => COMPLEMENT, {
      id: "complement",
      measure: "positions",
      scope: "all_funds",
      dimension: "department",
      basisKey: "complement",
      precision: 1,
      doc: "book",
      page: 762,
      pageLabel: "printed page I2",
      title: "Authorized Salaried Complement by Agency",
      spec: SPEC,
      unit: "positions",
      columnLabel:
        "Governor's Executive Budget 2026-27, Authorized Salaried Complement by Agency: 2026-27 Budget",
    });
    expect(t.total.amount).toBe(3599);
    expect(t.lines.map((l) => [l.key, l.amount])).toEqual([
      ["governors-office", 100],
      ["executive-offices", 3477],
      ["milk-board", 22],
    ]);
    expect(t.lines[1]?.receipt).toMatchObject({ page: 762, row: "Executive Offices" });
  });
});

describe("tracking-run rows", () => {
  it("keeps a number that ends a label in the label", () => {
    expect(
      splitRow(
        "     Annual Fixed Charges-Project 70          88         -          (88)   -100.00%",
      ),
    ).toEqual({
      label: "Annual Fixed Charges-Project 70",
      figures: ["88", "-", "(88)", "-100.00%"],
      starred: false,
    });
    expect(
      splitRow("  211 Communications.........................     750     1,000     250    33.33%")
        .label,
    ).toBe("211 Communications");
  });

  it("drops dollar signs, footnote stars and reads -% as a dash", () => {
    expect(
      splitRow(
        "  Criminal Justice Total      $    1,612,381 $     2,664,454 $ 1,052,073     65.25%*",
      ).figures,
    ).toEqual(["1,612,381", "2,664,454", "1,052,073", "65.25%"]);
    expect(
      splitRow("  General Support.......     242,096        242,096 *           -           -")
        .figures,
    ).toEqual(["242,096", "242,096", "-", "-"]);
    expect(
      splitRow("  Main Street Matters.......     20,000         20,008            8           -%")
        .figures,
    ).toEqual(["20,000", "20,008", "8", "-"]);
  });
});

const header = [
  "                                   2026-27 General Fund Tracking Run",
  "                                        (amounts in thousands)",
  "                                                   2025-26",
  "                                                Available with   2026-27          $              %",
  "Department/Appropriation                        Supplementals    Budget         Change         Change",
];
const line = (label: string, ...figures: string[]) =>
  `     ${label.padEnd(42)}${figures.map((f) => f.padStart(14)).join("")}`;
const total = (label: string, ...figures: string[]) =>
  `${label.padStart(47)}${figures.map((f) => f.padStart(14)).join("")}`;

const RUN_SPEC: TrackingRunSpec = {
  columns: 4,
  column: 1,
  change: { from: 0, to: 1, change: 2 },
  header: /Supplementals\s+Budget\s+Change/,
  total: /^TOTAL$/,
  pages: { first: 1, last: 2 },
};

const PAGE_1 = [
  ...header,
  "Governor",
  line("Governor's Office", "11,867", "12,096", "229", "1.93%"),
  "",
  "Executive Offices",
  line("Office of Administration", "19,170", "18,473", "(697)", "-3.64%"),
  line("Audit of the Auditor General", "-", "99", "99", "100.00%"),
  total("Executive Offices Total", "19,170", "18,572", "(598)", "-3.12%"),
  "",
  "Emergency Management Agency",
  line("Hazard Mitigation", "2,000", "1,000", "(1,000)", "-50.0%"),
  `     ${"Urban Search and Rescue".padEnd(42)}${"".padStart(14)}${"6,000".padStart(14)}`,
  total("Emergency Management Agency Total", "2,000", "7,000", "5,000", "250.0%"),
  "                                              1",
].join("\n");

const PAGE_2 = [
  ...header,
  "Legislature",
  "     Senate",
  line("Senators' Salaries", "100", "100", "-", "0.00%"),
  total("Subtotal", "100", "100", "-", "0.00%"),
  "     House of Representatives",
  line("Members' Salaries", "200", "210", "10", "5.00%"),
  total("Subtotal", "200", "210", "10", "5.00%"),
  total("Legislature Total", "300", "310", "10", "3.33%"),
  "",
  total("TOTAL", "33,337", "37,978", "4,641", "13.92%"),
].join("\n");

describe("General Fund tracking runs", () => {
  const read = (pages: string[], spec: Partial<TrackingRunSpec> = {}) =>
    trackingRunDepartments((p) => pages[p - 1] ?? "", {
      ...RUN_SPEC,
      ...spec,
      pages: { first: 1, last: pages.length },
    });

  it("reads one figure per department, and the grand total", () => {
    const run = read([PAGE_1, PAGE_2]);
    expect(run.departments.map((d) => [d.department, d.row, d.value, d.page])).toEqual([
      ["Governor", "Governor's Office", 12096, 1],
      ["Executive Offices", "Executive Offices Total", 18572, 1],
      ["Emergency Management Agency", "Emergency Management Agency Total", 7000, 1],
      ["Legislature", "Legislature Total", 310, 2],
    ]);
    expect(run.total).toEqual({ row: "TOTAL", value: 37978, page: 2 });
  });

  it("refuses a department total that its appropriations do not add up to", () => {
    const bad = PAGE_1.replace(
      total("Executive Offices Total", "19,170", "18,572", "(598)", "-3.12%"),
      total("Executive Offices Total", "19,170", "18,672", "(498)", "-2.60%"),
    );
    expect(() => read([bad, PAGE_2])).toThrow(/add up to 18572/);
  });

  it("refuses a row whose change column does not match its year columns", () => {
    const bad = PAGE_1.replace(
      line("Hazard Mitigation", "2,000", "1,000", "(1,000)", "-50.0%"),
      line("Hazard Mitigation", "2,000", "1,500", "(1,000)", "-50.0%"),
    );
    expect(() => read([bad, PAGE_2])).toThrow(/change column does not match/);
  });

  it("refuses a department with several appropriations and no total row", () => {
    const bad = PAGE_1.replace(
      total("Executive Offices Total", "19,170", "18,572", "(598)", "-3.12%"),
      "",
    );
    // The next heading is read as a sub-heading, so the next total row finds too many lines.
    expect(() => read([bad, PAGE_2])).toThrow(/add up to/);
  });

  it("lists the appropriations a department marks with a star after their figures", () => {
    const marked = PAGE_1.replace(
      line("Audit of the Auditor General", "-", "99", "99", "100.00%"),
      `${line("Audit of the Auditor General", "-", "99", "99", "100.00%")} *`.replace(
        " 100.00% *",
        " 100.00%*",
      ),
    );
    const run = read([marked, PAGE_2]);
    expect(run.departments[1]?.starred).toEqual([
      { row: "Audit of the Auditor General", under: "Executive Offices", value: 99, page: 1 },
    ]);
    expect(run.departments.filter((d) => d.starred.length > 0)).toHaveLength(1);
  });

  it("refuses rows before the column header", () => {
    expect(() => read([PAGE_1, PAGE_2], { header: /Enacted/ })).toThrow(/before the column header/);
  });
});
