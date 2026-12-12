// New Jersey (state government). Fiscal year July 1 to June 30, named for the year it ends. The
// budget is annual. The Governor delivers the Budget Message to the Legislature in February or
// March (on or before the fourth Tuesday in February unless a law moves it; a new Governor's first
// message comes in March), with the Office of Management and Budget's (OMB) Detailed Budget. The
// Senate and Assembly budget committees hold hearings from March to May, and the Legislature passes
// the Appropriations Act in late June. The Governor signs it before July 1 with line-item vetoes and
// a certification of revenues; the act as approved is the enacted budget.
//
// Proposed: the Governor's Detailed Budget (OMB, "Governor's Budget Message"), the budget year's
// "Recommended" column. Table II ("Summary of Fiscal Year 20xx-yy Appropriation Recommendations")
// gives the State-funds grand total, the General Fund by spending category and each fund's total;
// each department's "Total Appropriation" row (the Summary of Appropriations by Fund at the head of
// its section) gives spending by department, and the department rows add up exactly to Table II's
// grand total. The Budget Message's "Resources" list gives the budgeted revenue estimate by source
// (in millions), and the "State Funded Workforce" appendix the funded positions.
//
// Adopted: the Office of Legislative Services' (OLS) summary of each Appropriations Act as approved
// "with Line Item Veto and Revenue Certification" (the scoresheet), column (3), the act: its
// comparisons of appropriations by department, by fund and by category, and its revenue total. The
// General Fund's revenue by source is the act's own schedule of anticipated revenues, as OMB prints
// it in the Appropriations Handbook ("Revenues Anticipated"). Supplemental appropriations enacted
// later in the year amend the adopted budget and are not recorded.
//
// Every figure is State funds: the General Fund, the Property Tax Relief Fund, the Casino Control
// Fund, the Casino Revenue Fund and the Gubernatorial Elections Fund, which New Jersey calls the
// State budget. Federal funds (appropriated in the same act, $30.5 billion for FY 2027), the
// dedicated and off-budget funds (the Transportation Trust Fund's bond-financed program, the Health
// Care Subsidy Fund, the Unemployment Trust Fund, pension and health benefit funds) and the
// independent authorities are outside it.
//
// Dates: OMB's Detailed Budget is dated on its title page (the day of the Budget Message); the act
// as published by OMB prints "P.L.20xx, CHAPTER nn, approved <date>" and its title names the fiscal
// year. The FY 2026 Detailed Budget's front pages are printed in a font pdftotext cannot decode
// (its date reads "February 2\x18, 202\x18"), so FY 2026 has no proposal date. The Legislature's
// site (njleg.state.nj.us) is a JavaScript application; its bill histories (committee votes, final
// passage) were not read, and hearings are not recorded.
import type {
  BudgetCite,
  BudgetEvent,
  BudgetLine,
  BudgetSnapshot,
  BudgetTable,
  BudgetTotal,
  BudgetValue,
} from "../../../schema/budgets.ts";
import { lineOf, quotedEvent } from "../lib/build.ts";
import { cellValue, parseLayoutTable, totalRowOf } from "../lib/layout.ts";
import type { CycleDraft, DocumentSpec, PlaceBudgetSpec, PlaceContext } from "../lib/place.ts";
import {
  departmentOf,
  figure,
  folio,
  handbookFigure,
  leaderRows,
  majorTaxRows,
  njName,
  ombDepartmentTotal,
  ombRows,
  scoresheetPage,
  splitLine,
  workforceRows,
  type OmbRow,
} from "./readers.ts";

const OMB = "New Jersey Department of the Treasury, Office of Management and Budget";
const OLS = "New Jersey Legislature, Office of Legislative Services";
const TERMS =
  "Public record published by the State of New Jersey; no license stated, reused as a public record with attribution";
const OMB_PUB = "https://www.nj.gov/treasury/omb/publications";
const OLS_PUB = "https://pub.njleg.state.nj.us/publications/budget";

const STATE_FUNDS_BASIS =
  "State funds appropriated in the State budget: the General Fund, the Property Tax Relief Fund, the Casino Control Fund, the Casino Revenue Fund and the Gubernatorial Elections Fund. Federal funds, dedicated and off-budget funds (such as the Transportation Trust Fund's bond-financed program and the Health Care Subsidy Fund) and independent authorities are not included";
const GENERAL_BASIS =
  "General Fund appropriations, before transfers to and from the other State funds; the Property Tax Relief Fund (the income tax, which pays most school and municipal aid) is a separate fund";
const REVENUE_BASIS =
  "Budgeted revenue estimate of the State funds (General Fund, Property Tax Relief Fund, Casino Control Fund, Casino Revenue Fund, Gubernatorial Elections Fund): taxes, fees and interfund transfers anticipated for the year, without the opening fund balance";
const GENERAL_REVENUE_BASIS =
  "Budgeted revenue estimate of the General Fund: the major taxes (net of the sales tax dedicated to the Property Tax Relief Fund and the petroleum products gross receipts tax reserved for capital), miscellaneous taxes, fees and revenues, and interfund transfers, without the opening fund balance";
const POSITIONS_BASIS =
  "Positions funded from State funds (the State budget's funds), as the Detailed Budget's State Funded Workforce appendix counts them; positions funded by federal and other funds (the Non-State Funded Workforce) are not included. Headcount of funded positions, not full-time equivalents";

// ---- the documents ----

/** The Governor's Detailed Budget for a fiscal year, and where its tables are. */
interface Proposal {
  fy: number;
  doc: DocumentSpec;
  /** Table II. */
  table2: number;
  /** The Budget Message's "Resources and Recommendations" page (revenue by source, in millions). */
  resources: number;
  /** The State Funded Workforce appendix. */
  workforce: number;
  /** The page of each department's Summary of Appropriations by Fund total. */
  departments: number[];
  /** The title page's date, or null where it cannot be read. */
  date: { page: number; date: string; quote: string } | null;
}

/** The enacted act for a fiscal year: OLS's summary, the Handbook's revenue pages, the act. */
interface Enactment {
  fy: number;
  /** "P.L.2026, c.27", as OLS heads column (3). */
  law: string;
  scoresheet: DocumentSpec;
  /** Section C (by fund), D (by category) and E (by department) of the scoresheet. */
  byFund: number;
  /** Whether the comparison by department prints its own total row (all but FY 2022). */
  departmentTotalPrinted: boolean;
  byCategory: number;
  byDepartment: number;
  handbook: DocumentSpec;
  /** Revenues Anticipated: the Major Taxes page, the miscellaneous total, the interfund total. */
  revenuePages: { major: number; misc: number; interfund: number };
  act: DocumentSpec;
  /** The page printing "P.L.20xx, CHAPTER nn, approved <date>" and the act's title. */
  approved: { page: number; date: string; quote: string };
}

const proposal = (
  fy: number,
  path: string,
  file: string,
  pages: Omit<Proposal, "fy" | "doc" | "date">,
  date: Proposal["date"],
): Proposal => ({
  fy,
  doc: {
    id: `gbm-fy${fy}`,
    title: `Governor's Budget Message: The Governor's FY ${fy} Budget, Detailed Budget`,
    publisher: OMB,
    url: `${OMB_PUB}/${path}`,
    format: "pdf",
    file,
    coversYear: fy,
    terms: TERMS,
  },
  ...pages,
  date,
});

const PROPOSALS: Proposal[] = [
  proposal(
    2027,
    "27budget/FY%202027%20Budget%20Detail%20-%20Full.pdf",
    "fy2027-budget-detail.pdf",
    {
      table2: 40,
      resources: 39,
      workforce: 616,
      departments: [
        88, 96, 100, 110, 118, 132, 173, 190, 220, 254, 286, 348, 370, 404, 410, 451, 473, 526, 538,
        543, 558,
      ],
    },
    { page: 3, date: "2026-03-10", quote: "Office of Management and Budget March 10, 2026" },
  ),
  proposal(
    2026,
    "26budget/FY2026-Budget-Detail-Full.pdf",
    "fy2026-budget-detail.pdf",
    {
      table2: 38,
      resources: 37,
      workforce: 588,
      departments: [
        83, 90, 93, 103, 110, 122, 163, 180, 211, 243, 274, 335, 356, 388, 404, 443, 464, 515, 520,
        536,
      ],
    },
    null,
  ),
  proposal(
    2025,
    "25budget/FY2025BudgetDetail-Full.pdf",
    "fy2025-budget-detail.pdf",
    {
      table2: 36,
      resources: 35,
      workforce: 581,
      departments: [
        81, 88, 91, 101, 108, 120, 157, 174, 204, 237, 266, 326, 347, 379, 394, 434, 455, 507, 512,
        528,
      ],
    },
    { page: 3, date: "2024-02-27", quote: "Office of Management and Budget February 27, 2024" },
  ),
  proposal(
    2024,
    "24budget/FY2024BudgetDetail-Full.pdf",
    "fy2024-budget-detail.pdf",
    {
      table2: 38,
      resources: 37,
      workforce: 580,
      departments: [
        84, 92, 96, 106, 114, 126, 155, 172, 202, 236, 264, 322, 342, 374, 390, 429, 449, 500, 505,
        522,
      ],
    },
    { page: 3, date: "2023-02-28", quote: "Office of Management and Budget February 28, 2023" },
  ),
  proposal(
    2023,
    "23budget/FY2023BudgetDetail-FullPDF.pdf",
    "fy2023-budget-detail.pdf",
    {
      table2: 36,
      resources: 35,
      workforce: 586,
      departments: [
        82, 90, 94, 104, 112, 124, 149, 166, 194, 225, 252, 310, 329, 360, 376, 437, 457, 508, 513,
        530,
      ],
    },
    { page: 3, date: "2022-03-08", quote: "Office of Management and Budget March 8, 2022" },
  ),
];

const enactment = (e: {
  fy: number;
  law: string;
  scoresheetFile: string;
  scoresheetTitle: string;
  sections: [number, number, number];
  handbookPath: string;
  handbookFile: string;
  handbookTitle: string;
  revenuePages: Enactment["revenuePages"];
  actPath: string;
  actFile: string;
  actTitle: string;
  approved: Enactment["approved"];
}): Enactment => ({
  fy: e.fy,
  law: e.law,
  scoresheet: {
    id: `ols-act-fy${e.fy}`,
    title: e.scoresheetTitle,
    publisher: OLS,
    url: `${OLS_PUB}/${e.scoresheetFile}`,
    format: "pdf",
    file: `ols-scoresheet-fy${e.fy}.pdf`,
    coversYear: e.fy,
    terms: TERMS,
  },
  byFund: e.sections[0],
  departmentTotalPrinted: e.fy !== 2022,
  byCategory: e.sections[1],
  byDepartment: e.sections[2],
  handbook: {
    id: `handbook-fy${e.fy}`,
    title: e.handbookTitle,
    publisher: OMB,
    url: `${OMB_PUB}/${e.handbookPath}`,
    format: "pdf",
    file: e.handbookFile,
    coversYear: e.fy,
    terms: TERMS,
  },
  revenuePages: e.revenuePages,
  act: {
    id: `act-fy${e.fy}`,
    title: e.actTitle,
    publisher: OMB,
    url: `${OMB_PUB}/${e.actPath}`,
    format: "pdf",
    file: e.actFile,
    coversYear: e.fy,
    terms: TERMS,
  },
  approved: e.approved,
});

const SECTION_REVENUES = { major: 1, misc: 5, interfund: 6 };

const ENACTMENTS: Enactment[] = [
  enactment({
    fy: 2027,
    law: "P.L.2026, c.27",
    scoresheetFile: "FY%202027%20Appropriations%20Act%20Scoresheet.pdf",
    scoresheetTitle:
      "FY 2027 Appropriations Act, P.L.2026, c.27 with Line Item Veto and Revenue Certification (OLS summary of the Appropriations Act)",
    sections: [4, 5, 6],
    handbookPath: "27approp/FY2027AppropriationsHandbook-Full.pdf",
    handbookFile: "fy2027-appropriations-handbook.pdf",
    handbookTitle: "Appropriations Handbook, Fiscal Year 2027",
    revenuePages: { major: 6, misc: 10, interfund: 11 },
    actPath: "27budget/S5327.pdf",
    actFile: "fy2027-appropriations-act.pdf",
    actTitle:
      "Assembly Bill No. 5327, the FY 2027 Appropriations Act (P.L.2026, c.27), as approved by the Governor with line item veto",
    approved: {
      page: 2,
      date: "2026-06-30",
      quote: "P.L.2026, CHAPTER 27, approved June 30, 2026",
    },
  }),
  enactment({
    fy: 2026,
    law: "P.L.2025, c.74",
    scoresheetFile: "FY%202026%20Appropriations%20Act%20Scoresheet%2C%20with%20LIV.pdf",
    scoresheetTitle:
      "FY 2026 Appropriations Act, P.L.2025, c.74 with Line Item Veto and Revenue Certification (OLS summary of the Appropriations Act)",
    sections: [6, 7, 8],
    handbookPath: "26approp/RevenuesAnticipated.pdf",
    handbookFile: "fy2026-handbook-revenues.pdf",
    handbookTitle: "Appropriations Handbook, Fiscal Year 2026: Revenues Anticipated",
    revenuePages: SECTION_REVENUES,
    actPath: "26budget/S2026.pdf",
    actFile: "fy2026-appropriations-act.pdf",
    actTitle:
      "Senate Bill No. 2026, the FY 2026 Appropriations Act (P.L.2025, c.74), as approved by the Governor with line item veto",
    approved: {
      page: 2,
      date: "2025-06-30",
      quote: "P.L.2025, CHAPTER 74, approved June 30, 2025",
    },
  }),
  enactment({
    fy: 2025,
    law: "P.L.2024, c.22",
    scoresheetFile: "Scoresheet_FY_2025_Appropriations_Act_%28P.L.2024%2C_c.22%29.pdf",
    scoresheetTitle:
      "FY 2025 Appropriations Act, P.L.2024, c.22 with Line Item Veto and Revenue Certification (OLS summary of the Appropriations Act)",
    sections: [4, 5, 6],
    handbookPath: "25approp/RevenuesAnticipated.pdf",
    handbookFile: "fy2025-handbook-revenues.pdf",
    handbookTitle: "Appropriations Handbook, Fiscal Year 2025: Revenues Anticipated",
    revenuePages: SECTION_REVENUES,
    actPath: "25budget/pdf/FY2025-AdvancedLawAppropriationsAct.pdf",
    actFile: "fy2025-appropriations-act.pdf",
    actTitle: "The FY 2025 Appropriations Act (P.L.2024, c.22), as approved by the Governor",
    approved: {
      page: 1,
      date: "2024-06-28",
      quote: "P.L.2024, CHAPTER 22, approved June 28, 2024",
    },
  }),
  enactment({
    fy: 2024,
    law: "P.L.2023, c.74",
    scoresheetFile: "Scoresheet%20P.L.2023%20c.74.pdf",
    scoresheetTitle:
      "FY 2024 Appropriations Act, P.L.2023, c.74 with Line Item Veto and Revenue Certification (OLS summary of the Appropriations Act)",
    sections: [4, 5, 6],
    handbookPath: "24approp/RevenuesAnticipated.pdf",
    handbookFile: "fy2024-handbook-revenues.pdf",
    handbookTitle: "Appropriations Handbook, Fiscal Year 2024: Revenues Anticipated",
    revenuePages: SECTION_REVENUES,
    actPath: "24bill/AppropriationsAct.pdf",
    actFile: "fy2024-appropriations-act.pdf",
    actTitle: "The FY 2024 Appropriations Act (P.L.2023, c.74), as approved by the Governor",
    approved: {
      page: 1,
      date: "2023-06-30",
      quote: "P.L.2023, CHAPTER 74, approved June 30, 2023",
    },
  }),
  enactment({
    fy: 2023,
    law: "P.L.2022, c.49",
    scoresheetFile: "FY23%20Appropriations%20Act%20Score%20Sheet.pdf",
    scoresheetTitle:
      "FY 2023 Appropriations Act, P.L.2022, c.49 with Line Item Veto and Revenue Certification (OLS summary of the Appropriations Act)",
    sections: [4, 5, 6],
    handbookPath: "23approp/RevenuesAnticipated.pdf",
    handbookFile: "fy2023-handbook-revenues.pdf",
    handbookTitle: "Appropriations Handbook, Fiscal Year 2023: Revenues Anticipated",
    revenuePages: SECTION_REVENUES,
    actPath: "23bill/AppropriationsAct.pdf",
    actFile: "fy2023-appropriations-act.pdf",
    actTitle: "The FY 2023 Appropriations Act (P.L.2022, c.49), as approved by the Governor",
    approved: {
      page: 1,
      date: "2022-06-30",
      quote: "P.L.2022, CHAPTER 49, approved June 30, 2022",
    },
  }),
  enactment({
    fy: 2022,
    law: "P.L.2021, c.133",
    scoresheetFile: "FY%202022%20Appropriations%20Act.pdf",
    scoresheetTitle:
      "FY 2022 Appropriations Act, P.L.2021, c.133 - Revenue Certification (OLS summary of the Appropriations Act)",
    sections: [4, 5, 6],
    handbookPath: "22approp/A-Revenue.pdf",
    handbookFile: "fy2022-handbook-revenues.pdf",
    handbookTitle: "Appropriations Handbook, Fiscal Year 2022: Revenues Anticipated",
    revenuePages: SECTION_REVENUES,
    actPath: "22bill/AppropriationsActFY22.pdf",
    actFile: "fy2022-appropriations-act.pdf",
    actTitle: "The FY 2022 Appropriations Act (P.L.2021, c.133), as approved by the Governor",
    approved: {
      page: 1,
      date: "2021-06-29",
      quote: "P.L.2021, CHAPTER 133, approved June 29, 2021",
    },
  }),
];

// ---- names ----

/** OLS prints departments in capitals with "Totals:"; the Detailed Budget names them in full. */
const OLS_DEPARTMENTS: Record<string, string> = {
  LEGISLATURE: "Legislature",
  "CHIEF EXECUTIVE": "Chief Executive",
  AGRICULTURE: "Department of Agriculture",
  "BANKING AND INSURANCE": "Department of Banking and Insurance",
  "CHILDREN AND FAMILIES": "Department of Children and Families",
  "COMMUNITY AFFAIRS": "Department of Community Affairs",
  CORRECTIONS: "Department of Corrections",
  EDUCATION: "Department of Education",
  "ENVIRONMENTAL PROTECTION": "Department of Environmental Protection",
  HEALTH: "Department of Health",
  "HUMAN SERVICES": "Department of Human Services",
  "LABOR AND WORKFORCE DEVELOPMENT": "Department of Labor and Workforce Development",
  "LAW AND PUBLIC SAFETY": "Department of Law and Public Safety",
  "MILITARY AND VETERANS' AFFAIRS": "Department of Military and Veterans' Affairs",
  "MILITARY AFFAIRS": "Department of Military Affairs",
  "VETERANS AFFAIRS": "Department of Veterans Affairs",
  STATE: "Department of State",
  TRANSPORTATION: "Department of Transportation",
  TREASURY: "Department of the Treasury",
  "MISCELLANEOUS EXECUTIVE COMMISSIONS": "Miscellaneous Commissions",
  "INTERDEPARTMENTAL ACCOUNTS": "Interdepartmental Accounts",
  JUDICIARY: "The Judiciary",
  "DEBT SERVICE": "Debt Service",
  "GENERAL PROVISIONS": "General Provisions",
};

const OLS_FUNDS: Record<string, string> = {
  "General Fund": "General Fund",
  "Property Tax Relief Fund": "Property Tax Relief Fund",
  "Casino Control Fund": "Casino Control Fund",
  "Casino Revenue Fund": "Casino Revenue Fund",
  "Gubernatorial Elections Fund": "Gubernatorial Elections Fund",
  "Federal Approp": "Federal Appropriations",
};

const OLS_CATEGORIES: Record<string, string> = {
  "Direct State Services": "Direct State Services",
  "State Aid": "State Aid",
  "Grants-In-Aid": "Grants-in-Aid",
  Capital: "Capital Construction",
  "Capital Construction": "Capital Construction",
  "Debt Service": "Debt Service",
};

/** layoutTable looks a label up by its tidied form, "LEGISLATURE Totals:". */
const totalsAliases = (names: Record<string, string>): Record<string, string> =>
  Object.fromEntries(Object.entries(names).map(([k, v]) => [`${k} Totals:`, v]));

const OLS_ALIASES = {
  ...totalsAliases(OLS_DEPARTMENTS),
  ...totalsAliases(OLS_FUNDS),
  ...totalsAliases(OLS_CATEGORIES),
};

/** Names in the Detailed Budget and the Handbook that need a judgment. */
const ALIASES: Readonly<Record<string, string>> = {
  "Total General Fund": "General Fund",
  "Grants-in-Aid": "Grants-in-Aid",
  "Grants-In-Aid": "Grants-in-Aid",
  "Total Miscellaneous Taxes, Fees, Revenues": "Miscellaneous Taxes, Fees, Revenues",
  "Total Interfund Transfers": "Interfund Transfers",
  // The Workforce appendix's "- SCI" under the Legislature.
  Sci: "State Commission of Investigation",
};

// ---- helpers ----

const fmtFy = (fy: number) => `${fy - 1}-${String(fy).slice(2)}`;

function line(label: string, amount: number, receipt: BudgetCite, name?: string): BudgetLine {
  const n = njName(name ?? label, ALIASES);
  return { key: n.key, name: n.name, original: label, amount, receipt };
}

function table(
  meta: Omit<BudgetTable, "lines" | "total">,
  lines: BudgetLine[],
  total: BudgetValue,
): BudgetTable {
  return { ...meta, total, lines: lines.filter((l) => l.amount !== 0) };
}

const totalFrom = (
  t: { measure: BudgetTable["measure"]; scope: BudgetTable["scope"]; basisKey: string },
  basis: string,
  value: BudgetValue,
): BudgetTotal => ({ measure: t.measure, scope: t.scope, basisKey: t.basisKey, basis, value });

/** A page's label: the printed folio when there is one. */
function omPageLabel(ctx: PlaceContext, doc: string, page: number): string {
  const f = folio(ctx.pageText(doc, page));
  return f ? `printed page ${f}` : `PDF page ${page}`;
}

const thousands = (printed: string): number => {
  const v = figure(printed);
  if (v === null) throw new Error(`a dash where a figure was expected`);
  return v * 1000;
};

// ---- proposed: the Governor's Detailed Budget ----

const TABLE2_ROWS = [
  "Direct State Services",
  "Grants-in-Aid",
  "State Aid",
  "Capital Construction",
  "Debt Service",
  "Total General Fund",
  "Property Tax Relief Fund",
  "Casino Control Fund",
  "Casino Revenue Fund",
  "Gubernatorial Elections Fund",
  "GRAND TOTAL STATE APPROPRIATIONS",
];

function proposedSnapshot(ctx: PlaceContext, p: Proposal): BudgetSnapshot {
  const doc = p.doc.id;
  const column = `Year Ending June 30, ${p.fy}: Recommended`;
  const recommended = (row: OmbRow) => thousands(row.right[2] as string);

  // Table II: by fund and the General Fund by category.
  const t2Title = `Table II: Summary of Fiscal Year ${fmtFy(p.fy)} Appropriation Recommendations`;
  const t2Text = ctx.pageText(doc, p.table2);
  const t2 = ombRows(t2Text, {
    start: /^\s*General Fund\s*$/,
    end: /^GRAND TOTAL STATE APPROPRIATIONS$/,
    columns: 3,
  });
  const labels = t2.map((r) => njName(r.label, ALIASES).name);
  const expected = TABLE2_ROWS.map((l) => njName(l, ALIASES).name);
  if (labels.join("|") !== expected.join("|"))
    throw new Error(`FY ${p.fy} Table II rows: ${labels.join(", ")}`);
  const t2Cite = (row: string): BudgetCite => ({
    doc,
    page: p.table2,
    pageLabel: omPageLabel(ctx, doc, p.table2),
    table: t2Title,
    row,
    column,
  });
  // A fund with no recommendation prints a dash (the Gubernatorial Elections Fund in FY 2027).
  const t2Lines = (rows: OmbRow[]) =>
    rows.flatMap((r) =>
      figure(r.right[2] as string) === null ? [] : [line(r.label, recommended(r), t2Cite(r.label))],
    );
  const generalRow = t2[5] as OmbRow;
  const grandRow = t2[10] as OmbRow;
  const grand: BudgetValue = { amount: recommended(grandRow), receipt: t2Cite(grandRow.label) };
  const general: BudgetValue = {
    amount: recommended(generalRow),
    receipt: t2Cite(generalRow.label),
  };

  const byFund = table(
    {
      id: "state-funds-by-fund",
      measure: "spending",
      scope: "all_funds",
      dimension: "fund",
      basisKey: "state-funds",
      precision: 1000,
      title: t2Title,
    },
    t2Lines(t2.slice(5, 10)),
    grand,
  );
  const generalByCategory = table(
    {
      id: "general-fund-by-category",
      measure: "spending",
      scope: "general_fund",
      dimension: "category",
      basisKey: "general-fund",
      precision: 1000,
      title: t2Title,
    },
    t2Lines(t2.slice(0, 5)),
    general,
  );

  // Each department's total, from the head of its section.
  const deptTitle = "Summary of Appropriations by Fund (each department's section)";
  const departments = p.departments.map((page) => {
    const row = ombDepartmentTotal(ctx.pageText(doc, page));
    return line(
      row.label,
      recommended(row),
      {
        doc,
        page,
        pageLabel: omPageLabel(ctx, doc, page),
        table: deptTitle,
        row: row.label,
        column,
      },
      departmentOf(row.label),
    );
  });
  const byDepartment = table(
    {
      id: "state-funds-by-department",
      measure: "spending",
      scope: "all_funds",
      dimension: "department",
      basisKey: "state-funds",
      precision: 1000,
      title: `${deptTitle}; total from ${t2Title}`,
    },
    departments,
    grand,
  );

  // Revenue by source: the Budget Message's "Resources" list, in millions.
  const rrTitle = `Resources and Recommendations for Fiscal Year ${p.fy}, All State Funds: Resources (in millions)`;
  const rrColumn = "Resources (in millions)";
  const rr = leaderRows(ctx.pageText(doc, p.resources), /^Subtotal Revenues$/);
  const rrCite = (row: string): BudgetCite => ({
    doc,
    page: p.resources,
    pageLabel: omPageLabel(ctx, doc, p.resources),
    table: rrTitle,
    row,
    column: rrColumn,
  });
  const millions = (r: { value: number | null; label: string }) => {
    if (r.value === null) throw new Error(`FY ${p.fy} resources: ${r.label} prints a dash`);
    return r.value * 1e6;
  };
  const rrTotal = rr.at(-1) as (typeof rr)[number];
  const revenue = table(
    {
      id: "state-revenue-by-source",
      measure: "revenue",
      scope: "all_funds",
      dimension: "source",
      basisKey: "state-revenues",
      precision: 1e6,
      title: `Budgeted revenue estimate (${rrTitle})`,
    },
    rr.slice(0, -1).map((r) => line(r.label, millions(r), rrCite(r.label))),
    { amount: millions(rrTotal), receipt: rrCite(rrTotal.label) },
  );

  // Funded positions.
  const wfTitle = "State Funded Workforce";
  const wfColumn = `FY ${p.fy} Funded Positions`;
  const wf = workforceRows(ctx.pageText(doc, p.workforce));
  const wfCite = (row: string): BudgetCite => ({
    doc,
    page: p.workforce,
    pageLabel: omPageLabel(ctx, doc, p.workforce),
    table: wfTitle,
    row,
    column: wfColumn,
  });
  const wfTotal = wf.at(-1) as OmbRow;
  // A division ("- Parole Board") is named with its department ("Corrections: Parole Board").
  let parent = "";
  const positionsLines = wf.slice(0, -1).flatMap((r) => {
    const division = r.label.startsWith("- ");
    if (!division) parent = njName(r.label.replace(/\s*\((Balance|Total)\)$/, "")).name;
    if (/^HUMAN SERVICES \(Total\)$|^SUBTOTAL, EXECUTIVE BRANCH$/.test(r.label)) return [];
    const v = figure(r.right[2] as string);
    if (v === null) return [];
    const name = division
      ? `${parent}: ${njName(r.label.slice(2), ALIASES).name}`
      : njName(r.label.replace(/\(Balance\)$/, "(BALANCE)")).name;
    return [line(r.label, v, wfCite(r.label), name)];
  });
  const positions = table(
    {
      id: "state-funded-positions",
      measure: "positions",
      scope: "all_funds",
      dimension: "department",
      basisKey: "state-funded-positions",
      precision: 1,
      title: `${wfTitle} (the Human Services total is left out; its divisions are listed)`,
    },
    positionsLines,
    { amount: figure(wfTotal.right[2] as string) as number, receipt: wfCite(wfTotal.label) },
  );

  return {
    id: `fy${p.fy}-proposed`,
    fiscalYear: p.fy,
    stage: "proposed",
    stageLabel: "Governor's Budget Message (recommended)",
    role: "budget_year",
    columnLabel: column,
    totals: [
      totalFrom(byFund, STATE_FUNDS_BASIS, grand),
      totalFrom(generalByCategory, GENERAL_BASIS, general),
      totalFrom(revenue, REVENUE_BASIS, revenue.total),
      totalFrom(positions, POSITIONS_BASIS, positions.total),
    ],
    tables: [byDepartment, byFund, generalByCategory, revenue, positions],
    notes: [
      `The Governor's recommendation for FY ${p.fy}, from OMB's Detailed Budget: the "Recommended" column (the Governor's decisions), not the departments' "Requested" column.`,
      "Spending by department is each department's Total Appropriation from the Summary of Appropriations by Fund at the head of its section of the Detailed Budget; the departments add up exactly to Table II's grand total of State appropriations. Debt service is inside the departments that pay it (Environmental Protection, the Treasury).",
      "Revenue is the budgeted revenue estimate printed in the Budget Message's Resources list (in millions), before the reserved Corporation Business Tax fund balance adjustment and the opening fund balance.",
      "Positions are State-funded positions as the Workforce appendix counts them for the budget year (headcount of funded positions). The Human Services total is replaced by its divisions, so each position is counted once.",
    ],
  };
}

// ---- adopted: OLS's summary of the act, and the Handbook's revenues ----

function scoresheetLabel(ctx: PlaceContext, doc: string, page: number): string {
  const s = scoresheetPage(ctx.pageText(doc, page));
  return s ? `OLS ${s}` : `PDF page ${page}`;
}

/** One figure of the scoresheet's summary page (page 1): the row's column (3). */
function summaryFigure(ctx: PlaceContext, e: Enactment, row: RegExp): BudgetValue {
  const doc = e.scoresheet.id;
  const text = ctx.pageText(doc, 1);
  const found = text
    .split("\n")
    .map(splitLine)
    .filter((s) => row.test(s.label) && s.right.length === 4);
  if (found.length !== 1)
    throw new Error(`FY ${e.fy} summary: ${found.length} rows match ${row}, expected 1`);
  const s = found[0] as ReturnType<typeof splitLine>;
  return {
    amount: thousands(s.right[2] as string),
    receipt: {
      doc,
      page: 1,
      pageLabel: "page 1 (summary)",
      table: `FY ${e.fy} Appropriations Act ${e.law}: summary of resources and appropriations ($ in thousands)`,
      row: s.label,
      column: `(3) FY ${e.fy} Appropriations Act ${e.law}`,
    },
  };
}

function olsTable(
  ctx: PlaceContext,
  e: Enactment,
  spec: {
    id: string;
    page: number;
    dimension: BudgetTable["dimension"];
    title: string;
    names: Record<string, string>;
    /** The table's total, where its page prints none (FY 2022's comparison by department). */
    total?: BudgetValue;
  },
): BudgetTable {
  const doc = e.scoresheet.id;
  const meta = {
    id: spec.id,
    measure: "spending" as const,
    scope: "all_funds" as const,
    dimension: spec.dimension,
    basisKey: "state-funds",
    precision: 1000,
    doc,
    page: spec.page,
    pageLabel: scoresheetLabel(ctx, doc, spec.page),
    title: `${spec.title}, FY ${e.fy} Appropriations Act -- ${e.law} ($ in thousands)`,
    aliases: OLS_ALIASES,
  };
  const rows = parseLayoutTable(ctx.pageText(doc, spec.page), {
    start: /^\s*Synopsis\s/,
    end: /^Appropriations Act Summary Totals$/,
    columns: 4,
    continues: spec.total !== undefined,
  });
  const body = spec.total ? rows : rows.slice(0, -1);
  const lines = body.flatMap((r) => {
    const v = cellValue(r, 2);
    return v === null || v === 0 ? [] : [lineOf(meta, r.label, v * 1000, e.law)];
  });
  const known = new Set(Object.values(spec.names));
  for (const l of lines)
    if (!known.has(l.name)) throw new Error(`FY ${e.fy} ${spec.id}: unknown row "${l.original}"`);
  let total = spec.total;
  if (!total) {
    const row = totalRowOf(rows);
    const v = cellValue(row, 2);
    if (v === null) throw new Error(`FY ${e.fy} ${spec.id}: the total prints a dash`);
    total = {
      amount: v * 1000,
      receipt: {
        doc,
        page: spec.page,
        pageLabel: meta.pageLabel,
        table: meta.title,
        row: row.label,
        column: e.law,
      },
    };
  }
  return {
    id: meta.id,
    measure: meta.measure,
    scope: meta.scope,
    dimension: meta.dimension,
    basisKey: meta.basisKey,
    precision: meta.precision,
    title: meta.title,
    total,
    lines,
  };
}

function adoptedSnapshot(ctx: PlaceContext, e: Enactment): BudgetSnapshot {
  // The summary page's appropriations total, which FY 2022's comparison by department, printed
  // without a total row, takes as its total.
  const appropriations = summaryFigure(ctx, e, /^Appropriations$/);
  const byDepartment = olsTable(ctx, e, {
    id: "state-funds-by-department",
    page: e.byDepartment,
    dimension: "department",
    title: "Comparison of Appropriations by Department",
    names: OLS_DEPARTMENTS,
    ...(e.departmentTotalPrinted ? {} : { total: appropriations }),
  });
  const byFund = olsTable(ctx, e, {
    id: "state-funds-by-fund",
    page: e.byFund,
    dimension: "fund",
    title: "Comparison of Appropriations by Fund",
    names: OLS_FUNDS,
  });
  const byCategory = olsTable(ctx, e, {
    id: "state-funds-by-category",
    page: e.byCategory,
    dimension: "category",
    title: "Comparison of Appropriations by Category",
    names: OLS_CATEGORIES,
  });
  for (const t of [byFund, byCategory])
    if (t.total.amount !== byDepartment.total.amount)
      throw new Error(`FY ${e.fy}: ${t.id} total differs from the department total`);
  const generalLine = byFund.lines.find((l) => l.key === "general-fund");
  if (!generalLine) throw new Error(`FY ${e.fy}: no General Fund row`);

  // The appropriations and revenue totals of the summary page.
  if (appropriations.amount !== byDepartment.total.amount)
    throw new Error(`FY ${e.fy}: the summary's appropriations differ from the department total`);
  const revenues = summaryFigure(ctx, e, /^Revenues$/);

  // General Fund revenue by source: the act's anticipated revenues (Handbook).
  const hb = e.handbook.id;
  const fyLabel = `${e.fy - 1}-${e.fy}`;
  const hbColumn = `Anticipated Resources for the Fiscal Year ${fyLabel} (thousands of dollars)`;
  const hbTitle = `Revenues Anticipated, General Fund (Appropriations Handbook, Fiscal Year ${e.fy})`;
  const hbCite = (page: number, row: string): BudgetCite => ({
    doc: hb,
    page,
    pageLabel: omPageLabel(ctx, hb, page),
    table: hbTitle,
    row,
    column: hbColumn,
  });
  const major = majorTaxRows(ctx.pageText(hb, e.revenuePages.major));
  const majorTotal = major.at(-1) as { label: string; value: number };
  const misc = handbookFigure(
    ctx.pageText(hb, e.revenuePages.misc),
    /^Total Miscellaneous Taxes, Fees, Revenues$/,
  );
  const interfundText = ctx.pageText(hb, e.revenuePages.interfund);
  const interfund = handbookFigure(interfundText, /^Total Interfund Transfers$/);
  const generalRevenue = handbookFigure(interfundText, /^Total Revenues, General Fund$/);
  const majorLines = major
    .slice(0, -1)
    .map((r) => line(r.label, r.value * 1000, hbCite(e.revenuePages.major, r.label)));
  const majorSum = majorLines.reduce((s, l) => s + l.amount, 0);
  if (majorSum !== majorTotal.value * 1000)
    throw new Error(`FY ${e.fy}: the major taxes add up to ${majorSum}, not ${majorTotal.value}`);
  const generalRevenueTable = table(
    {
      id: "general-fund-revenue-by-source",
      measure: "revenue",
      scope: "general_fund",
      dimension: "source",
      basisKey: "general-fund-revenues",
      precision: 1000,
      title: `Budgeted revenue estimate (${hbTitle})`,
    },
    [
      ...majorLines,
      line(misc.label, misc.value * 1000, hbCite(e.revenuePages.misc, misc.label)),
      line(
        interfund.label,
        interfund.value * 1000,
        hbCite(e.revenuePages.interfund, interfund.label),
      ),
    ],
    {
      amount: generalRevenue.value * 1000,
      receipt: hbCite(e.revenuePages.interfund, generalRevenue.label),
    },
  );

  return {
    id: `fy${e.fy}-adopted`,
    fiscalYear: e.fy,
    stage: "adopted",
    stageLabel: `Appropriations Act (${e.law}), as approved with line-item vetoes`,
    role: "budget_year",
    columnLabel: `FY ${e.fy} Appropriations Act, ${e.law}`,
    totals: [
      totalFrom(byDepartment, STATE_FUNDS_BASIS, byDepartment.total),
      totalFrom(
        { measure: "spending", scope: "general_fund", basisKey: "general-fund" },
        GENERAL_BASIS,
        { amount: generalLine.amount, receipt: generalLine.receipt },
      ),
      totalFrom(
        { measure: "revenue", scope: "all_funds", basisKey: "state-revenues" },
        REVENUE_BASIS,
        revenues,
      ),
      totalFrom(generalRevenueTable, GENERAL_REVENUE_BASIS, generalRevenueTable.total),
    ],
    tables: [byDepartment, byFund, byCategory, generalRevenueTable],
    notes: [
      `The Appropriations Act as approved by the Governor (${e.law}), after the Governor's line-item vetoes and certification of revenues, as the Office of Legislative Services summarizes it (column (3) of its comparison of the Governor's Budget Message, the appropriations bill and the act). Supplemental appropriations enacted later in the fiscal year are not included.`,
      "OLS lists debt service as its own line, where the Governor's Detailed Budget counts it inside the paying departments (Environmental Protection, the Treasury); the two stages' department figures for those lines differ for that reason as well.",
      "Revenue is the budgeted revenue estimate the act anticipates: all State funds from OLS's summary, and the General Fund by source from the act's schedule of anticipated revenues as OMB prints it in the Appropriations Handbook. The opening fund balance is not counted as revenue.",
      "Positions are not appropriated by the act and are not recorded for the adopted budget.",
    ],
  };
}

// ---- events ----

function proposedEvent(ctx: PlaceContext, p: Proposal): BudgetEvent[] {
  if (!p.date) return [];
  return [
    quotedEvent(ctx, {
      kind: "proposed_released",
      date: p.date.date,
      label: `The Governor delivers the FY ${p.fy} Budget Message; OMB publishes the Detailed Budget`,
      status: "held",
      receipt: {
        doc: p.doc.id,
        page: p.date.page,
        pageLabel: "title page",
        table: "Title page",
        row: null,
        column: null,
        quote: p.date.quote,
      },
    }),
  ];
}

function adoptedEvents(ctx: PlaceContext, e: Enactment): BudgetEvent[] {
  const cite = {
    doc: e.act.id,
    page: e.approved.page,
    pageLabel: e.approved.page === 1 ? "first page" : `PDF page ${e.approved.page}`,
    table: "Title of the act",
    row: null,
    column: null,
  };
  return [
    quotedEvent(ctx, {
      kind: "adopted",
      date: e.approved.date,
      label: `The Governor approves the FY ${e.fy} Appropriations Act (${e.law}) with line-item vetoes`,
      status: "held",
      receipt: { ...cite, quote: e.approved.quote },
    }),
    quotedEvent(ctx, {
      kind: "fiscal_year_start",
      date: `${e.fy - 1}-07-01`,
      label: `Fiscal year ${e.fy} begins`,
      status: "held",
      receipt: { ...cite, quote: `for the fiscal year ending June 30, ${e.fy}` },
    }),
  ];
}

// ---- cycles ----

function cycle(ctx: PlaceContext, fy: number): CycleDraft {
  const p = PROPOSALS.find((x) => x.fy === fy);
  const e = ENACTMENTS.find((x) => x.fy === fy);
  const snapshots: BudgetSnapshot[] = [];
  const events: BudgetEvent[] = [];
  const notes: string[] = [];
  if (p) {
    snapshots.push(proposedSnapshot(ctx, p));
    events.push(...proposedEvent(ctx, p));
    if (!p.date)
      notes.push(
        `The FY ${fy} Detailed Budget's title page and Governor's Message are printed in a font that cannot be read as text, so the date of the Budget Message is not recorded.`,
      );
  } else
    notes.push(
      `The Governor's FY ${fy} Detailed Budget is published only in sections (not read); FY ${fy} has the adopted budget only.`,
    );
  if (e) {
    snapshots.push(adoptedSnapshot(ctx, e));
    events.push(...adoptedEvents(ctx, e));
  }
  notes.push(
    "All figures are State funds (the State budget). Federal funds, which the same Appropriations Act appropriates, are not included.",
  );
  return {
    cycle: `fy${fy}`,
    cycleLabel: `Fiscal year ${fy} (July 1, ${fy - 1} to June 30, ${fy})`,
    cadence: "annual",
    events,
    snapshots,
    notes,
  };
}

export const NEW_JERSEY: PlaceBudgetSpec = {
  placeId: "34",
  placeName: "New Jersey",
  fiscalYearStartMonth: 7,
  documents: [
    ...PROPOSALS.map((p) => p.doc),
    ...ENACTMENTS.flatMap((e) => [e.scoresheet, e.handbook, e.act]),
  ],
  cycles: (ctx) => [2027, 2026, 2025, 2024, 2023, 2022].map((fy) => cycle(ctx, fy)),
  census: {
    comparisons: [
      {
        fiscalYear: 2024,
        cycle: "fy2024",
        snapshot: "fy2024-adopted",
        differences: [
          "The budget counts State funds only; Census general expenditure also counts spending from federal funds, which New Jersey appropriates in the same act but outside the State budget (the FY 2027 act appropriates $30.5 billion of federal funds beside $60.7 billion of State funds).",
          "Dedicated and off-budget funds are outside the State budget and inside Census spending: the Transportation Trust Fund Authority's bond-financed capital program, the Health Care Subsidy Fund (which receives the cigarette tax), the Motor Vehicle Commission and other dedicated funds.",
          "Census counts spending financed by borrowing and by bond proceeds of earlier years (school construction, capital projects); the budget counts only the year's appropriations, including debt service.",
          "The budget is a plan made before the year; Census counts what was spent, after supplemental appropriations, lapses and carried-forward reappropriations.",
        ],
      },
    ],
    unavailable: null,
  },
};
