// City of Jacksonville, Florida (1235000), the consolidated city and county government of Duval
// County. The fiscal year runs October 1 to September 30 and is named for the year it ends: FY
// 2026-27 is fiscal 2027. The Mayor presents the proposed budget to the City Council in July (the
// Mayor's Proposed Annual Budget, filed as the annual budget ordinance, 20xx-504); the Council
// Finance Committee holds budget hearings in August; the Council holds two public hearings in
// September and adopts the amended budget ordinance at its last meeting in September, before the
// year begins on October 1.
//
// Sources, all on www.jacksonville.gov (robots.txt read first: it disallows only /specialpages/
// and /admin/ for all agents and sets no crawl delay; www.coj.net redirects there):
// - Proposed: the Mayor's Proposed Annual Budget books, FY 2021-22 to FY 2026-27 (Budget Office
//   page and its archive).
// - Adopted: the Approved (or Adopted) Annual Budget books for FY 2021-22, 2023-24, 2024-25,
//   2025-26 and 2026-27. The archive's link labeled "FY22-23 Approved Annual Budget" serves the
//   FY 2020-21 book (its cover says fiscal year 2020-2021), so FY 2022-23 is read from the Summary
//   of Annual Budget for the fiscal year ending September 30, 2023, which prints the same summary
//   schedules with the "Council Approved" column.
// - Dates: the Council Finance Committee's budget information page for each year (the Mayor's
//   budget presentation to a special Council meeting, the Finance Committee's budget hearings, and
//   the budget ordinance's enactment), the adopted books' list of annual budget bills (the public
//   hearing on the millage rates and the tentative budget) and the FY 2026-27 book's letter from the
//   Council President (the adoption date). The Council's Legistar site (jaxcityc.legistar.com)
//   answers the workspace with an Akamai "Access Denied" (HTTP 403), robots.txt included, so it
//   was not used.
//
// Tables (read with ./books.ts), the same in every edition so the stages compare:
// - Summary of Budgets: every subfund's appropriation and the total for all funds (spending by
//   fund, all funds), and its General Fund section (the general fund subfunds and their total);
// - Summary of Employee Cap by Fund: the full-time positions the budget ordinance authorizes, by
//   subfund, all funds and General Fund ("Authorized positions (cap)");
// - General Fund Operating (subfund 00111), Schedule of Revenues (budgeted revenue estimate by
//   source) and Schedule of Expenditures (by department, with the non-departmental expenses);
// - adopted books from FY 2023-24 only: the Schedule of Appropriations by Department, Summary of
//   Major Fund Type (departmental appropriations by department, all funds and general funds);
// - the FY 2026-27 adopted book only: Full Time Equivalents by Category and Department (FTE, all
//   funds), the only edition that prints FTE by department.
// The stage of each snapshot comes from the edition (the Mayor's proposed book is the proposal;
// the approved book or the Summary of Annual Budget is the adoption). The proposed books print an
// empty "Council Approved" column; only the budget year's proposed or approved column is read.
import type {
  BudgetEvent,
  BudgetSnapshot,
  BudgetTable,
  BudgetTotal,
} from "../../../schema/budgets.ts";
import { quotedEvent, totalOf, type TableMeta } from "../lib/build.ts";
import type { CycleDraft, DocumentSpec, PlaceBudgetSpec, PlaceContext } from "../lib/place.ts";
import { bookTable, type RowSpec } from "./books.ts";

const PUBLISHER = "City of Jacksonville, Finance and Administration, Budget Office";
const COUNCIL = "City of Jacksonville, City Council, Finance Committee";
const TERMS =
  "Public record published by the City of Jacksonville, Florida on jacksonville.gov; no license stated, reused as a public record with attribution (Florida public records law, ch. 119, F.S.)";
const ASSET = "https://www.jacksonville.gov/getContentAsset";
const FOLDER = "135b97c9-84fa-4e82-b956-0fbccec4aa1f";
const asset = (id: string, file: string) => `${ASSET}/${id}/${FOLDER}/${file}?language=en`;
const FINANCE = "https://www.jacksonville.gov/city-council/standing-committees/finance";

type Stage = BudgetSnapshot["stage"];

/** One table: the PDF pages it is printed on, the layout and the budget year's column. */
interface TableAt {
  pages: number[];
  columns: number;
  column: number;
  columnLabel: string;
}

interface Book {
  id: string;
  stage: Stage;
  fiscalYear: number;
  /** "2026-27" */
  years: string;
  title: string;
  url: string;
  file: string;
  summary: TableAt;
  cap: TableAt;
  revenue: TableAt;
  expenditure: TableAt;
  /** Schedule of Appropriations by Department, Summary of Major Fund Type (adopted books). */
  departments?: number;
  /** Full Time Equivalents by Category and Department. */
  fte?: { page: number; columnLabel: string };
  /** The list of annual budget bills: the public hearing on the millage and tentative budget. */
  hearing?: { page: number; date: string; quote: string };
  /** A statement of the adoption date printed in the book. */
  adopted?: { page: number; date: string; quote: string };
}

// Column headers, as printed (the header's lines joined, the fiscal year first).
const OLD_PROPOSED = (yy: string) => `FY ${yy} MAYOR'S PROPOSED`;
const OLD_APPROVED = (yy: string) => `FY ${yy} COUNCIL APPROVED`;

const BOOKS: Book[] = [
  // ---- proposed ----
  {
    id: "proposed-fy2027",
    stage: "proposed",
    fiscalYear: 2027,
    years: "2026-27",
    title: "City of Jacksonville Proposed Annual Budget, Fiscal Year 2026-2027",
    url: asset("3074a04f-6323-4501-a616-27c99ea44a35", "FY26-27-Proposed-Annual-Budget-ADA.pdf"),
    file: "fy2027-proposed-annual-budget.pdf",
    summary: { pages: [14, 15, 16], columns: 3, column: 1, columnLabel: "FY 2026 - 2027 Proposed" },
    cap: { pages: [17], columns: 3, column: 1, columnLabel: "FY 2026 - 2027 Proposed" },
    revenue: { pages: [22], columns: 3, column: 2, columnLabel: "FY 2026 - 2027 PROPOSED" },
    expenditure: { pages: [24], columns: 3, column: 2, columnLabel: "FY 2026 - 2027 PROPOSED" },
  },
  {
    id: "proposed-fy2026",
    stage: "proposed",
    fiscalYear: 2026,
    years: "2025-26",
    title: "City of Jacksonville Proposed Annual Budget, Fiscal Year 2025-2026",
    url: asset("97c00979-c9b0-4596-981b-0e3e4c67aac7", "FY25-26-Annual-Budget-Proposed.pdf"),
    file: "fy2026-proposed-annual-budget.pdf",
    summary: { pages: [10, 11, 12], columns: 4, column: 1, columnLabel: "FY 2025-2026 Proposed" },
    cap: { pages: [13], columns: 3, column: 1, columnLabel: "FY 2025-2026 Proposed" },
    revenue: { pages: [18], columns: 4, column: 2, columnLabel: "FY 2025-2026 PROPOSED" },
    expenditure: { pages: [20], columns: 4, column: 2, columnLabel: "FY 2025-2026 PROPOSED" },
  },
  {
    id: "proposed-fy2025",
    stage: "proposed",
    fiscalYear: 2025,
    years: "2024-25",
    title: "City of Jacksonville Proposed Annual Budget, Fiscal Year 2024-2025",
    url: asset("2e9d9460-2faa-4b22-a9fd-94b8f945edcf", "FY24-25-Annual-Budget-Proposed.pdf"),
    file: "fy2025-proposed-annual-budget.pdf",
    summary: { pages: [7, 8, 9], columns: 4, column: 1, columnLabel: "FY 2024-2025 Proposed" },
    cap: { pages: [10], columns: 4, column: 1, columnLabel: "FY 2024-2025 Proposed" },
    revenue: { pages: [14], columns: 4, column: 2, columnLabel: "FY 2024-2025 PROPOSED" },
    expenditure: { pages: [16], columns: 4, column: 2, columnLabel: "FY 2024-2025 PROPOSED" },
  },
  {
    id: "proposed-fy2024",
    stage: "proposed",
    fiscalYear: 2024,
    years: "2023-24",
    title: "City of Jacksonville Proposed Annual Budget, Fiscal Year 2023-2024",
    url: asset("02dbae29-30f5-4c1b-9544-6f57c4b60f3d", "FY23-24-Annual-Budget-Proposed.pdf"),
    file: "fy2024-proposed-annual-budget.pdf",
    summary: { pages: [7, 8, 9], columns: 2, column: 1, columnLabel: OLD_PROPOSED("23-24") },
    cap: { pages: [10], columns: 4, column: 1, columnLabel: OLD_PROPOSED("23-24") },
    revenue: { pages: [14], columns: 3, column: 1, columnLabel: OLD_PROPOSED("23-24") },
    expenditure: { pages: [16], columns: 3, column: 1, columnLabel: OLD_PROPOSED("23-24") },
  },
  {
    id: "proposed-fy2023",
    stage: "proposed",
    fiscalYear: 2023,
    years: "2022-23",
    title: "City of Jacksonville Proposed Annual Budget, Fiscal Year 2022-2023",
    url: asset("e2d038f6-0169-4e45-8869-ff73a3cb7ca2", "FY22-23-Annual-Budget-Proposed.pdf"),
    file: "fy2023-proposed-annual-budget.pdf",
    summary: { pages: [7, 8, 9], columns: 2, column: 1, columnLabel: OLD_PROPOSED("22-23") },
    cap: { pages: [10], columns: 4, column: 1, columnLabel: OLD_PROPOSED("22-23") },
    revenue: { pages: [14], columns: 3, column: 1, columnLabel: OLD_PROPOSED("22-23") },
    expenditure: { pages: [16], columns: 3, column: 1, columnLabel: OLD_PROPOSED("22-23") },
  },
  {
    id: "proposed-fy2022",
    stage: "proposed",
    fiscalYear: 2022,
    years: "2021-22",
    title: "City of Jacksonville Proposed Annual Budget, Fiscal Year 2021-2022",
    url: asset("4956b9f7-d9d4-4e05-87d7-48a3df942273", "FY21-22-Annual-Budget-Proposed.pdf"),
    file: "fy2022-proposed-annual-budget.pdf",
    summary: { pages: [9, 10, 11], columns: 2, column: 1, columnLabel: OLD_PROPOSED("21-22") },
    cap: { pages: [12], columns: 3, column: 1, columnLabel: OLD_PROPOSED("21-22") },
    revenue: { pages: [16], columns: 2, column: 1, columnLabel: OLD_PROPOSED("21-22") },
    expenditure: { pages: [18], columns: 2, column: 1, columnLabel: OLD_PROPOSED("21-22") },
  },
  // ---- adopted ----
  {
    id: "adopted-fy2027",
    stage: "adopted",
    fiscalYear: 2027,
    years: "2026-27",
    title: "City of Jacksonville Approved Annual Budget, Fiscal Year 2026-2027",
    url: asset("514cfe40-5d56-4bb0-bc1a-2cb0fc073868", "FY27-Approved-Budget-Web-ADA.pdf"),
    file: "fy2027-approved-annual-budget.pdf",
    summary: {
      pages: [167, 168, 169],
      columns: 4,
      column: 2,
      columnLabel: "FY 2026 - 2027 Approved",
    },
    cap: { pages: [177], columns: 4, column: 2, columnLabel: "FY 2026 - 2027 Approved" },
    revenue: { pages: [279], columns: 4, column: 3, columnLabel: "FY 2026 - 2027 APPROVED" },
    expenditure: { pages: [281], columns: 4, column: 3, columnLabel: "FY 2026 - 2027 APPROVED" },
    departments: 176,
    fte: { page: 181, columnLabel: "Fiscal Year 2026-2027" },
    hearing: {
      page: 150,
      date: "2026-09-08",
      quote:
        "the September 8, 2026, public hearing for City Council to consider the millage rates and the tentative budget",
    },
    adopted: {
      page: 12,
      date: "2026-09-22",
      quote: "Fiscal Year 2026-2027 Adopted Budget, approved on September 22, 2026.",
    },
  },
  {
    id: "adopted-fy2026",
    stage: "adopted",
    fiscalYear: 2026,
    years: "2025-26",
    title: "City of Jacksonville Approved Annual Budget, Fiscal Year 2025-2026",
    url: asset("783b7af8-aca5-4dbb-8db2-a2348c4905da", "FY25-26-Annual-Budget-Adopted.pdf"),
    file: "fy2026-approved-annual-budget.pdf",
    summary: {
      pages: [169, 170, 171],
      columns: 4,
      column: 2,
      columnLabel: "FY 2025-2026 Approved",
    },
    cap: { pages: [180], columns: 4, column: 2, columnLabel: "FY 2025-2026 Approved" },
    revenue: { pages: [277], columns: 4, column: 3, columnLabel: "FY 2025-2026 APPROVED" },
    expenditure: { pages: [279], columns: 4, column: 3, columnLabel: "FY 2025-2026 APPROVED" },
    departments: 179,
    hearing: {
      page: 154,
      date: "2025-09-09",
      quote:
        "the September 9, 2025, public hearing for City Council to consider the millage rates and the tentative budget",
    },
  },
  {
    id: "adopted-fy2025",
    stage: "adopted",
    fiscalYear: 2025,
    years: "2024-25",
    title: "City of Jacksonville Approved Annual Budget, Fiscal Year 2024-2025",
    url: asset("3499c39b-74db-4228-967c-9177f883a82c", "FY24-25-Annual-Budget-Adopted.pdf"),
    file: "fy2025-approved-annual-budget.pdf",
    summary: {
      pages: [171, 172, 173],
      columns: 4,
      column: 2,
      columnLabel: "FY 2024-2025 Council Approved",
    },
    cap: { pages: [181], columns: 4, column: 2, columnLabel: "FY 2024-2025 Council Approved" },
    revenue: { pages: [277], columns: 4, column: 3, columnLabel: "FY 2024-2025 Council Approved" },
    expenditure: {
      pages: [279],
      columns: 4,
      column: 3,
      columnLabel: "FY 2024-2025 Council Approved",
    },
    departments: 180,
  },
  {
    id: "adopted-fy2024",
    stage: "adopted",
    fiscalYear: 2024,
    years: "2023-24",
    title: "City of Jacksonville Adopted Annual Budget, Fiscal Year 2023-2024",
    url: asset("78948940-53e3-4228-aa61-6ef6f3ebcb22", "FY23-24-Annual-Budget-Adopted.pdf"),
    file: "fy2024-adopted-annual-budget.pdf",
    summary: {
      pages: [163, 164, 165],
      columns: 4,
      column: 2,
      columnLabel: "FY 2023-2024 Council Approved",
    },
    cap: { pages: [178], columns: 4, column: 2, columnLabel: "FY 2023-2024 Council Approved" },
    revenue: { pages: [279], columns: 4, column: 3, columnLabel: "FY 2023-2024 APPROVED" },
    expenditure: { pages: [281], columns: 4, column: 3, columnLabel: "FY 2023-2024 APPROVED" },
    departments: 177,
    hearing: {
      page: 148,
      date: "2023-09-13",
      quote:
        "the September 13, 2023, public hearing for City Council to consider the millage rates and the tentative budget",
    },
  },
  {
    id: "adopted-fy2023-summary",
    stage: "adopted",
    fiscalYear: 2023,
    years: "2022-23",
    title:
      "City of Jacksonville Summary of Annual Budget for Fiscal Year Ending September 30, 2023 (Council Approved)",
    url: asset("9531b1e1-5490-4f63-bc57-6eb1c1c41827", "FY22-23-Budget-Summary.pdf"),
    file: "fy2023-summary-of-annual-budget.pdf",
    summary: {
      pages: [6, 7, 8],
      columns: 4,
      column: 2,
      columnLabel: "FY 2022-2023 Council Approved",
    },
    cap: { pages: [9], columns: 4, column: 2, columnLabel: "FY 2022-2023 Council Approved" },
    revenue: { pages: [13], columns: 4, column: 3, columnLabel: "FY 2022-2023 APPROVED" },
    expenditure: { pages: [15], columns: 4, column: 3, columnLabel: "FY 2022-2023 APPROVED" },
    hearing: {
      page: 5,
      date: "2022-09-13",
      quote:
        "the September 13, 2022, public hearing for City Council to consider the millage rates and the tentative budget",
    },
  },
  {
    id: "adopted-fy2022",
    stage: "adopted",
    fiscalYear: 2022,
    years: "2021-22",
    title: "City of Jacksonville Annual Budget, Fiscal Year 2021-2022 (Council Approved)",
    url: asset("61a63720-b19f-4643-8c9d-c7e019a1a1fb", "FY21-22-Annual-Budget-Adopted.pdf"),
    file: "fy2022-approved-annual-budget.pdf",
    summary: { pages: [159, 160, 161], columns: 3, column: 2, columnLabel: OLD_APPROVED("21-22") },
    cap: { pages: [173], columns: 4, column: 2, columnLabel: OLD_APPROVED("21-22") },
    revenue: { pages: [271], columns: 3, column: 2, columnLabel: OLD_APPROVED("21-22") },
    expenditure: { pages: [273], columns: 3, column: 2, columnLabel: OLD_APPROVED("21-22") },
    hearing: {
      page: 145,
      date: "2021-09-14",
      quote:
        "the September 14, 2021, public hearing for City Council to consider the millage rates and the tentative budget",
    },
  },
];

/** The Council Finance Committee's budget information page of each year. */
interface FinancePage {
  fiscalYear: number;
  id: string;
  title: string;
  url: string;
  file: string;
  /** The budget ordinance's adoption, as the page states it. */
  adopted?: { date: string; quote: string };
}

const FINANCE_PAGES: FinancePage[] = [
  {
    fiscalYear: 2027,
    id: "finance-committee-fy2027",
    title: "City Council Finance Committee, 2026/2027 Budget Information",
    url: `${FINANCE}/2026-2027-budget-information`,
    file: "fy2027-finance-committee-budget-information.html",
  },
  {
    fiscalYear: 2026,
    id: "finance-committee-fy2026",
    title: "City Council Finance Committee, Archive 2025/2026 Budget Information",
    url: `${FINANCE}/2025-2026-budget-information`,
    file: "fy2026-finance-committee-budget-information.html",
    adopted: {
      date: "2025-09-23",
      quote:
        "2025-0504-E Enacted 09/23/2025 ORD Estab the City’s 25-26 FY Consolidated Gov’t Budget",
    },
  },
  {
    fiscalYear: 2025,
    id: "finance-committee-fy2025",
    title: "City Council Finance Committee, Archive 2024/2025 Budget Information",
    url: `${FINANCE}/2024-2025-budget-information`,
    file: "fy2025-finance-committee-budget-information.html",
    adopted: {
      date: "2024-09-24",
      quote:
        "2024-0504-E Enacted 09/24/2024 ORD Estab the City’s 24-25 FY Consolidated Govt Budget",
    },
  },
  {
    fiscalYear: 2024,
    id: "finance-committee-fy2024",
    title: "City Council Finance Committee, Archive 2023/2024 Budget Information",
    url: `${FINANCE}/2023-2024-budget-information`,
    file: "fy2024-finance-committee-budget-information.html",
    adopted: {
      date: "2023-09-26",
      quote:
        "2023-0504-E Enacted 09/26/23 ORD Estab the City’s 2023-2024 FY Consolidated Govt Budget",
    },
  },
  {
    fiscalYear: 2023,
    id: "finance-committee-fy2023",
    title: "City Council Finance Committee, Archive 2022/2023 Budget Information",
    url: `${FINANCE}/fy-2022-2023-budget-information`,
    file: "fy2023-finance-committee-budget-information.html",
    adopted: {
      date: "2022-09-27",
      quote:
        "2022-0504-E Enacted 09/27/22 ORD Estab the City of Jax’s 2022-2023 FY Consolidated Govt Budget",
    },
  },
  {
    fiscalYear: 2022,
    id: "finance-committee-fy2022",
    title: "City Council Finance Committee, Archive 2021/2022 Budget Information",
    url: `${FINANCE}/2021-2022-budget-information`,
    file: "fy2022-finance-committee-budget-information.html",
    adopted: {
      date: "2021-09-28",
      quote: "Budget Ordinance 2021-0504 Council Approved - Dated 9/28/21",
    },
  },
];

const DOCUMENTS: DocumentSpec[] = [
  ...BOOKS.map((b) => ({
    id: b.id,
    title: b.title,
    publisher: PUBLISHER,
    url: b.url,
    format: "pdf" as const,
    file: b.file,
    coversYear: b.fiscalYear,
    terms: TERMS,
  })),
  ...FINANCE_PAGES.map((f) => ({
    id: f.id,
    title: f.title,
    publisher: COUNCIL,
    url: f.url,
    format: "html" as const,
    file: f.file,
    coversYear: f.fiscalYear,
    terms: TERMS,
  })),
];

// ---- layouts ----

/** Page numbers printed alone on a line ("14", "Page 6 of 339"). */
const FOLIO = String.raw`^\s*(Page \d+ of \d+|\d{1,3})\s*$`;
const HEADER = /(APPROVED|ADOPTED)\s+PROPOSED\s+APPROVED|Adopted\s+Proposed\s+Approved/i;

const SUMMARY_ALL: Omit<RowSpec, "columns"> = {
  start: HEADER,
  end: /^(TOTAL FOR ALL GENERAL GOVERNMENT FUNDS|Total For All Subfunds|Total For All Funds)$/,
  // Fund-type subtotals ("Total General Fund", "TOTAL SPECIAL REVENUE FUNDS"), not the grand total.
  skip: new RegExp(`${FOLIO}|^\\s*(Total|TOTAL)\\s(?!.*(For All|FOR ALL|All Subfunds))`),
};
const SUMMARY_GENERAL = {
  start: HEADER,
  end: /^(TOTAL GENERAL FUND|Total General Fund|Total General Fund - Fund)$/,
  skip: new RegExp(FOLIO),
};
const CAP_ALL = {
  start:
    /(APPROVED|ADOPTED)\s+PROPOSED\s+APPROVED|Adopted\s+Proposed\s+Approved|Proposed\s+Approved\s+Change/i,
  end: /^(TOTAL EMPLOYEE CAP FOR ALL FUNDS|Total Employee Cap All Subfunds|Total Employee Cap For All Funds|Total Employee Cap For All Subfunds)$/,
  skip: new RegExp(`${FOLIO}|^\\s*(Total|TOTAL)\\s(?!.*(EMPLOYEE CAP|Employee Cap))`),
};
const CAP_GENERAL = {
  start: CAP_ALL.start,
  end: /^(TOTAL General Fund|Total General Fund|Total General Fund - Fund)$/,
  skip: new RegExp(FOLIO),
};
const REVENUE = {
  start: HEADER,
  end: /^TOTAL GENERAL FUND (OPERATING|- GSD) REVENUES$/i,
  // Net ad valorem taxes (ad valorem taxes less the tax increment distributions) and the
  // non-departmental and departmental subtotals.
  skip: new RegExp(`${FOLIO}|^\\s*(TOTAL (NON-)?DEPARTMENTAL|NET AD VALOREM)`, "i"),
};
const EXPENDITURE = { ...REVENUE, end: /^TOTAL GENERAL FUND (OPERATING|- GSD) EXPENDITURES$/i };
const DEPARTMENTS = {
  start: /^\s*Department\s.*Total\s*$/,
  end: /^Total Major Fund Type:?$/,
  columns: 7,
  skip: new RegExp(FOLIO),
};
const FTE = {
  start: /^\s*2021-2022\s+2022-2023/,
  end: /^Total Full Time Equivalents$/,
  columns: 6,
  // The three category subtotals.
  skip: /^\s*(City Departments|Elected, Constitutional, or Statutory Officer|Public Safety and Judicial)\s/,
};

/** Names printed two ways across the books. */
const ALIASES: Readonly<Record<string, string>> = {};

const BASIS = {
  summary: "summary-of-budgets",
  gfo: "general-fund-operating",
  gfoRevenue: "general-fund-operating-revenue",
  cap: "employee-cap",
  departmental: "departmental-appropriations",
  fte: "fte-all-funds",
} as const;

const BASIS_TEXT = {
  summaryAll: (what: string) =>
    `Total for all funds in the Summary of Budgets of the ${what}: the appropriation of every subfund of the consolidated general government (general, special revenue, capital project, enterprise, internal service, pension trust and permanent funds), gross. It includes contingencies, cash carryover, the Debt Management Fund's loans to other funds, internal service fund billings and transfers between funds, which count the same dollar in more than one fund. JEA, the Jacksonville Aviation, Port, Transportation and Housing Finance Authorities, the Police and Fire Pension Fund and the Duval County School Board budget separately and are not in it. An appropriation for the year, not spending.`,
  summaryGeneral: (what: string) =>
    `Total General Fund in the Summary of Budgets of the ${what}: the general fund subfunds (General Fund Operating, the emergency reserve, special events, the Property Appraiser, Clerk of the Court and Tax Collector, and others as listed), including their transfers out and reserves.`,
  gfo: (what: string) =>
    `General Fund Operating (subfund 00111), the City's main operating fund, in the ${what}: its Schedule of Expenditures, the departments' expenses plus the non-departmental expenses (reserves, inter-local agreements, transfers to other subfunds and other citywide items).`,
  gfoRevenue: (what: string) =>
    `Budgeted revenue estimate of General Fund Operating (subfund 00111) in the ${what}: its Schedule of Revenues, the non-departmental revenues (property taxes net of the distributions to tax increment districts, state shared revenue, utility service and other taxes, JEA's contribution, transfers in and fund balance appropriated) and the departments' fees and charges. An estimate, not actual collections.`,
  capAll: (what: string) =>
    `The employee cap of the ${what}: the full-time positions the budget ordinance authorizes in all subfunds (the Summary of Employee Cap by Fund). A ceiling set by the ordinance, not a count of FTE; part-time hours are capped separately and are not in it.`,
  capGeneral: (what: string) =>
    `The employee cap of the general fund subfunds in the ${what} (the Summary of Employee Cap by Fund's General Fund section). A ceiling, not a count of FTE.`,
  departmental: (what: string) =>
    `Departmental appropriations in the ${what} (Schedule of Appropriations by Department, Summary of Major Fund Type): the departments' personnel, operating, capital, grants and other expenses in every fund type. Non-departmental appropriations (cash carryover, contingencies, transfers to other funds, debt service and fiscal agent fees) are not in it, so it is smaller than the Summary of Budgets' total.`,
  departmentalGeneral: (what: string) =>
    `Departmental appropriations of the general fund subfunds in the ${what} (Schedule of Appropriations by Department, Summary of Major Fund Type, General column), without the non-departmental appropriations.`,
  fte: (what: string) =>
    `Full-time equivalents in all funds in the ${what} (Full Time Equivalents by Category and Department): full-time positions plus part-time hours converted to FTE, as the book prints them, in whole FTE.`,
};

const stageWords = (b: Book) =>
  b.stage === "proposed"
    ? `Mayor's Proposed Budget for FY ${b.years}`
    : `Council Approved Budget for FY ${b.years}`;

// ---- snapshots ----

/** How a reader finds the page: the folio printed at its foot ("176", "Page 7 of 339"), or else the PDF page. */
function pageLabelOf(ctx: PlaceContext, doc: string, page: number): string {
  const lines = ctx
    .pageText(doc, page)
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l !== "");
  const folio = /^(?:Page )?(\d{1,4})(?: of \d+)?$/.exec(lines.at(-1) ?? "");
  return folio ? `printed page ${folio[1]}` : `PDF page ${page}`;
}

function snapshot(ctx: PlaceContext, b: Book): BudgetSnapshot {
  const what = stageWords(b);
  const at = (pages: number[]) =>
    pages.map((page) => ({ page, pageLabel: pageLabelOf(ctx, b.id, page) }));
  const meta = (
    id: string,
    title: string,
    fields: Pick<TableMeta, "measure" | "scope" | "dimension" | "basisKey" | "precision">,
  ) => ({ id, doc: b.id, title, aliases: ALIASES, ...fields });
  const read = (t: TableAt, spec: Omit<RowSpec, "columns">) => ({
    pages: at(t.pages),
    spec: { ...spec, columns: t.columns },
    column: t.column,
    columnLabel: t.columnLabel,
  });
  const money = { measure: "spending", precision: 1 } as const;
  const caps = { measure: "authorized_positions", precision: 1 } as const;

  const summary = bookTable(ctx, {
    ...meta("spending-all-funds-by-fund", "Summary of Budgets", {
      ...money,
      scope: "all_funds",
      dimension: "fund",
      basisKey: BASIS.summary,
    }),
    ...read(b.summary, SUMMARY_ALL),
  });
  const summaryGeneral = bookTable(ctx, {
    ...meta("spending-general-fund-by-fund", "Summary of Budgets, General Fund", {
      ...money,
      scope: "general_fund",
      dimension: "fund",
      basisKey: BASIS.summary,
    }),
    ...read({ ...b.summary, pages: b.summary.pages.slice(0, 1) }, SUMMARY_GENERAL),
  });
  const gfo = bookTable(ctx, {
    ...meta(
      "spending-general-fund-operating-by-department",
      "General Fund Operating, Schedule of Expenditures",
      { ...money, scope: "general_fund", dimension: "department", basisKey: BASIS.gfo },
    ),
    ...read(b.expenditure, EXPENDITURE),
  });
  const revenue = bookTable(ctx, {
    ...meta(
      "revenue-general-fund-operating-by-source",
      "Budgeted revenue estimate (General Fund Operating, Schedule of Revenues)",
      {
        measure: "revenue",
        precision: 1,
        scope: "general_fund",
        dimension: "source",
        basisKey: BASIS.gfoRevenue,
      },
    ),
    ...read(b.revenue, REVENUE),
  });
  const capAll = bookTable(ctx, {
    ...meta("authorized-positions-all-funds-by-fund", "Summary of Employee Cap by Fund", {
      ...caps,
      scope: "all_funds",
      dimension: "fund",
      basisKey: BASIS.cap,
    }),
    ...read(b.cap, CAP_ALL),
  });
  const capGeneral = bookTable(ctx, {
    ...meta(
      "authorized-positions-general-fund-by-fund",
      "Summary of Employee Cap by Fund, General Fund",
      { ...caps, scope: "general_fund", dimension: "fund", basisKey: BASIS.cap },
    ),
    ...read(b.cap, CAP_GENERAL),
  });
  const tables: BudgetTable[] = [summary, summaryGeneral, gfo, revenue, capAll, capGeneral];
  const totals: BudgetTotal[] = [
    totalOf(summary, BASIS_TEXT.summaryAll(what)),
    totalOf(summaryGeneral, BASIS_TEXT.summaryGeneral(what)),
    totalOf(gfo, BASIS_TEXT.gfo(what)),
    totalOf(revenue, BASIS_TEXT.gfoRevenue(what)),
    totalOf(capAll, BASIS_TEXT.capAll(what)),
    totalOf(capGeneral, BASIS_TEXT.capGeneral(what)),
  ];
  if (b.departments !== undefined) {
    const title = "Schedule of Appropriations by Department, Summary of Major Fund Type";
    const dept = (column: number, columnLabel: string) => ({
      pages: at([b.departments as number]),
      spec: DEPARTMENTS,
      column,
      columnLabel,
    });
    const all = bookTable(ctx, {
      ...meta("spending-all-funds-by-department", title, {
        ...money,
        scope: "all_funds",
        dimension: "department",
        basisKey: BASIS.departmental,
      }),
      ...dept(6, "Total"),
    });
    const general = bookTable(ctx, {
      ...meta("spending-general-fund-by-department", `${title}, General Fund`, {
        ...money,
        scope: "general_fund",
        dimension: "department",
        basisKey: BASIS.departmental,
      }),
      ...dept(0, b.fiscalYear === 2024 ? "General Fund" : "General"),
    });
    tables.push(all, general);
    totals.push(
      totalOf(all, BASIS_TEXT.departmental(what)),
      totalOf(general, BASIS_TEXT.departmentalGeneral(what)),
    );
  }
  if (b.fte) {
    const fte = bookTable(ctx, {
      ...meta(
        "positions-all-funds-by-department",
        "Full Time Equivalents by Category and Department",
        {
          measure: "positions",
          precision: 1,
          scope: "all_funds",
          dimension: "department",
          basisKey: BASIS.fte,
        },
      ),
      pages: at([b.fte.page]),
      spec: FTE,
      column: 5,
      columnLabel: b.fte.columnLabel,
    });
    tables.push(fte);
    totals.push(totalOf(fte, BASIS_TEXT.fte(what)));
  }
  const notes = [
    `Read from the ${b.title}: the budget year's ${b.stage === "proposed" ? "proposed" : "approved"} column of each table ("${b.summary.columnLabel}" in the Summary of Budgets).`,
    "The employee cap is recorded as authorized positions (cap): the ceiling on full-time positions the budget ordinance sets, not a count of FTE.",
    "General Fund Operating's schedules list the non-departmental items (reserves, transfers to other subfunds, inter-local agreements) with the departments, as the book does; its revenue schedule lists the departments' own fees and charges as sources.",
  ];
  if (b.stage === "proposed")
    notes.push(
      "The proposed book prints the Council Approved column empty (or as zeros); no figure is taken from it.",
    );
  if (b.departments === undefined && b.stage === "adopted")
    notes.push(
      "This edition prints no Summary of Major Fund Type by department in the form read here, so departments are recorded for General Fund Operating only.",
    );
  if (b.fiscalYear === 2023 && b.stage === "adopted")
    notes.push(
      "The FY 2022-23 Approved Annual Budget book is not online: the archive's link with that label serves the FY 2020-21 book. The Summary of Annual Budget for the year, which prints the Council Approved column of the same schedules, is used instead.",
    );
  return {
    id: `fy${b.fiscalYear}-${b.stage}`,
    fiscalYear: b.fiscalYear,
    stage: b.stage,
    stageLabel:
      b.stage === "proposed" ? "Mayor's Proposed Annual Budget" : "Council Approved Annual Budget",
    role: "budget_year",
    columnLabel: b.summary.columnLabel,
    totals,
    tables,
    notes,
  };
}

// ---- events ----

const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];
const isoOf = (month: string, day: string, year: string) =>
  `${year}-${String(MONTHS.indexOf(month) + 1).padStart(2, "0")}-${day.padStart(2, "0")}`;

function financeEvents(ctx: PlaceContext, f: FinancePage): BudgetEvent[] {
  const text = ctx.htmlText(f.id);
  const receipt = (quote: string) => ({
    doc: f.id,
    page: null,
    pageLabel: "Budget Hearings / Meetings",
    table: "Budget Hearings / Meetings",
    row: null,
    column: null,
    quote,
  });
  const events: BudgetEvent[] = [];
  const presentation = [
    ...text.matchAll(
      /(January|February|March|April|May|June|July|August|September) (\d{1,2}), (20\d\d) Special Council Meeting - Mayor's Budget Presentation/g,
    ),
  ];
  if (presentation.length !== 1)
    throw new Error(`${f.id}: ${presentation.length} budget presentations listed, expected 1`);
  for (const m of presentation)
    events.push(
      quotedEvent(ctx, {
        kind: "proposed_released",
        date: isoOf(m[1] as string, m[2] as string, m[3] as string),
        label: "The Mayor presents the proposed budget to a special meeting of the City Council",
        status: "scheduled",
        receipt: receipt(m[0]),
      }),
    );
  const hearings = [
    ...text.matchAll(
      /(July|August|September) (\d{1,2}), (20\d\d) Finance Committee Budget Hearing - Meeting #(\d)/g,
    ),
  ];
  if (hearings.length === 0)
    throw new Error(`${f.id}: no Finance Committee budget hearings listed`);
  for (const m of hearings)
    events.push(
      quotedEvent(ctx, {
        kind: "hearing",
        date: isoOf(m[1] as string, m[2] as string, m[3] as string),
        label: `Finance Committee budget hearing, meeting ${m[4]}`,
        status: "scheduled",
        receipt: receipt(m[0]),
      }),
    );
  if (f.adopted)
    events.push(
      quotedEvent(ctx, {
        kind: "adopted",
        date: f.adopted.date,
        label: "The City Council adopts the annual budget ordinance",
        status: "held",
        receipt: {
          ...receipt(f.adopted.quote),
          pageLabel: "Budget Legislation",
          table: "Budget Legislation",
        },
      }),
    );
  return events;
}

function bookEvents(ctx: PlaceContext, b: Book): BudgetEvent[] {
  const events: BudgetEvent[] = [];
  if (b.hearing)
    events.push(
      quotedEvent(ctx, {
        kind: "hearing",
        date: b.hearing.date,
        label: "City Council public hearing on the millage rates and the tentative budget",
        status: "scheduled",
        receipt: {
          doc: b.id,
          page: b.hearing.page,
          pageLabel: pageLabelOf(ctx, b.id, b.hearing.page),
          table: "Annual Budget Bills",
          row: null,
          column: null,
          quote: b.hearing.quote,
        },
      }),
    );
  if (b.adopted)
    events.push(
      quotedEvent(ctx, {
        kind: "adopted",
        date: b.adopted.date,
        label: "The City Council approves the budget",
        status: "held",
        receipt: {
          doc: b.id,
          page: b.adopted.page,
          pageLabel: pageLabelOf(ctx, b.id, b.adopted.page),
          table: "Letter from the Council President",
          row: null,
          column: null,
          quote: b.adopted.quote,
        },
      }),
    );
  return events;
}

// ---- cycles ----

const YEARS = [2027, 2026, 2025, 2024, 2023, 2022];

function cycle(ctx: PlaceContext, fiscalYear: number): CycleDraft {
  const books = BOOKS.filter((b) => b.fiscalYear === fiscalYear);
  const order: Stage[] = ["proposed", "adopted"];
  books.sort((a, c) => order.indexOf(a.stage) - order.indexOf(c.stage));
  const years = (books[0] as Book).years;
  const finance = FINANCE_PAGES.find((f) => f.fiscalYear === fiscalYear);
  const events = [
    ...(finance ? financeEvents(ctx, finance) : []),
    ...books.flatMap((b) => bookEvents(ctx, b)),
  ].sort((a, c) => (a.date < c.date ? -1 : a.date > c.date ? 1 : 0));
  const notes = [
    "Dates of the Mayor's budget presentation and the Finance Committee's hearings are from the Council Finance Committee's budget information page, which lists the meetings as noticed; they are recorded as scheduled. The public hearing on the millage rates and the tentative budget is from the resolution setting it, as the adopted book lists it (scheduled). The adoption is recorded as held where the source says the ordinance was enacted or approved.",
  ];
  if (fiscalYear === 2025)
    notes.push(
      "The FY 2024-25 book's list of annual budget bills repeats the previous year's text (\"the September 13, 2023, public hearing\"), so the public hearing on the tentative budget is not recorded for this year.",
    );
  if (fiscalYear === 2027)
    notes.push(
      "The adoption date is from the Council President's letter in the approved book; the Finance Committee's page lists ordinance 2026-504 without its enactment.",
    );
  return {
    cycle: `fy${fiscalYear}`,
    cycleLabel: `Fiscal year ${years} (October 1, ${fiscalYear - 1} to September 30, ${fiscalYear})`,
    cadence: "annual",
    events,
    snapshots: books.map((b) => snapshot(ctx, b)),
    notes,
  };
}

export const JACKSONVILLE: PlaceBudgetSpec = {
  placeId: "1235000",
  placeName: "Jacksonville",
  fiscalYearStartMonth: 10,
  documents: DOCUMENTS,
  secondReadingFingerprint: true,
  cycles: (ctx) => YEARS.map((y) => cycle(ctx, y)),
  census: {
    comparisons: [
      {
        fiscalYear: 2023,
        cycle: "fy2023",
        snapshot: "fy2023-adopted",
        differences: [
          "Plan versus spending: the approved budget is set before the year; Census counts what was spent during it.",
          "Transfers and internal billing: the Summary of Budgets' total counts transfers between subfunds, internal service fund billings and the Debt Management Fund's loans to other funds in both the paying and the receiving fund (the books' Comparative Net Consolidated Budget schedule takes these out); Census counts each dollar once.",
          "Reserves and carryover: the total includes contingencies, the emergency reserve and cash carryover, which are appropriated but not spent in the year.",
          "Debt: the budget's debt service includes repayment of principal, which Census does not count as expenditure.",
          "Independent authorities: JEA (electric, water and sewer), the Jacksonville Transportation, Aviation and Port Authorities and the Duval County School Board adopt budgets of their own and are outside the Summary of Budgets; Census's figure for the City may include payments to some of them but not their own spending.",
          "Capital: the budget appropriates the year's capital improvement program; Census counts capital outlay as it is spent, including from bonds and appropriations of earlier years.",
        ],
      },
    ],
    unavailable: null,
  },
};
