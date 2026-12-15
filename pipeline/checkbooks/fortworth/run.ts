// Fort Worth checkbook: npx tsx pipeline/checkbooks/fortworth/run.ts [--offline] [--review] [--rules]
// Reads the City's yearly Accounts Payable Payment Register workbooks (FY2021-FY2026), checks each
// against the row count and date range printed at its top, sums the paid lines by fund, account,
// payee and month, compares each year with Census city-government general expenditure and the
// governmental funds' expenditures in the City's FY2025 ACFR, and writes
// data/checkbooks/4827000.json.
//
// Field meanings, checked against the values of every row (December 14, 2026):
// - One row per voucher line paid: Payment ID (a check number, an ACH or EFT number, or
//   "W<number>" for a wire), Payment Date (an Excel day number), Payment Status ("Paid" or "Void"),
//   Amount, Payment Method (CHK, ACH, EFT, WIR), Voucher ID, Supplier Name, Invoice Number and
//   Date, Fund and Fund Descr, Account and Acct Descr, Project and Project Descr. A payment
//   covering several vouchers, funds or accounts has a row for each; Amount is the line's part.
// - FY2023-FY2026 workbooks start with three lines: "CHECKBOOK USED FOR WEBSITE" and the number of
//   rows that follow the header, "Payment From Date = <date>" and "Payment Through Date = <date>".
//   FY2021-FY2022 start with the header. No workbook prints a dollar total.
// - Every payment date falls in the fiscal year the workbook names (October to September), as the
//   page says ("Fiscal Year spreadsheets are based on Payment Date").
// - "Void" rows (456-1,185 a year) are payments that were voided after they were issued; they are
//   left out. Negative "Paid" rows (2,791-5,935 a year) are credits, mostly releases of retainage
//   and credit memos; they are netted.
// - The register names no department: Fund Descr is the only organizational field, so the
//   paying units shown are the City's funds. A few funds are spelled two ways ("Fleet & Equipment
//   Serv" with one or two spaces; "Info Technology Systems" renamed "IT SOLUTIONS"); spaces are
//   collapsed, names are otherwise kept as written.
// - Supplier Name is never empty. The register has no entity type and no withheld-name label; the
//   page says information that could reveal protected privacy details is excluded, yet people
//   paid by the City (refunds, reimbursements, settlements, small contractors) still appear by
//   name, so the shared name detector counts them only as payments to individuals.
import type {
  CheckbookFile,
  CheckbookReconciliation,
  CheckbookYear,
} from "../../../schema/checkbook.ts";
import type { Source } from "../../../schema/types.ts";
import { assembleYear, type AgencyInput, type CategoryInput } from "../lib/assemble.ts";
import { censusStateSpending } from "../lib/census.ts";
import { checkRules, mapCategory, UNMAPPED_RULE } from "../lib/category-map.ts";
import { parseCents } from "../lib/normalize.ts";
import { printHeldForReview, REPO_ROOT, runOptions, writeOutputs } from "../lib/output.ts";
import { buildPayees, classifyPayee } from "../lib/privacy.ts";
import { internalChecks, ratioChecks } from "../lib/reconcile.ts";
import { PRIVACY_RULES } from "../lib/rules-text.ts";
import { sourceFromManifest } from "../lib/sources.ts";
import { excelDate, xlsxRows } from "../lib/xlsx.ts";
import { FTW_CATEGORY_RULES } from "./categories.ts";
import {
  FTW,
  FTW_ACFR,
  FTW_MISSING_YEARS,
  FTW_PRIVACY,
  ftwCleanName,
  fileRelPath,
  fileUrl,
} from "./config.ts";
import { acfrRelPath, fetchAcfr, fetchRegister, saveManifest } from "./fetch.ts";

/** Largest share of a year's dollars allowed to fall to the "unmapped" rule. */
const MAX_UNMAPPED_SHARE = 0.001;

export const paymentsSourceId = (fy: number) => `fortworth-payment-register-${fy}`;

export const HEADER = [
  "Payment ID",
  "Payment Date",
  "Payment Status",
  "Amount",
  "Payment Method",
  "Voucher ID",
  "Supplier Name",
  "Invoice Number",
  "Invoice Date",
  "Fund",
  "Fund Descr",
  "Account",
  "Acct Descr",
  "Project",
  "Project Descr",
] as const;
const COL = Object.fromEntries(HEADER.map((h, i) => [h, i])) as Record<
  (typeof HEADER)[number],
  number
>;

/** The City's text with single spaces. */
export const cleanText = (raw: string): string => raw.replace(/\s+/g, " ").trim();

/** The fund as a paying unit: its description with spaces collapsed. */
export const fundName = (raw: string): string => cleanText(raw) || "Fund not recorded";

/** What a payee is, for the category rules only: person, government, organization or unknown. */
export function payeeKind(name: string): string {
  const cls = classifyPayee(ftwCleanName(name), [], FTW_PRIVACY);
  if (cls.bucket === "individual") return "person";
  if (cls.bucket === "candidate")
    return cls.kind === "government" ? "government" : cls.verified ? "organization" : "unknown";
  return "unknown";
}

/** The fiscal year (October to September, named for the year it ends) of an ISO date. */
export const fiscalYearOf = (date: string): number =>
  Number(date.slice(0, 4)) + (Number(date.slice(5, 7)) >= 10 ? 1 : 0);

const AMOUNT = /^-?\d+(\.\d+)?$/;
const EXPONENT = /^-?\d(\.\d+)?E-\d+$/;

/**
 * Cents of a cell's amount. Excel stores some amounts with floating-point noise, written in
 * decimal ("18468.189999999999") or, for small values, in exponent form ("7.0000000000000007E-2");
 * both are rounded to the cent.
 */
export function amountCents(text: string): number {
  if (AMOUNT.test(text)) return parseCents(text);
  if (EXPONENT.test(text)) return parseCents(Number(text).toFixed(2));
  throw new Error(`Not an amount: "${text}"`);
}
const DAY = /^\d{5}$/;

/** One paid or voided row of a register, with the fields the pipeline uses. */
export interface FtwLine {
  row: number;
  date: string;
  status: "Paid" | "Void";
  cents: number;
  method: string;
  payee: string;
  fund: string;
  code: string;
  name: string;
}

/** What a workbook prints above its header (FY2023 onward). */
export interface FtwPrinted {
  rows: number | null;
  from: string | null;
  through: string | null;
}

/**
 * The rows of one register workbook, streamed with the shared xlsx reader. The lines above the
 * header are returned through `printed` once the header is reached.
 */
export async function* ftwLines(path: string, printed: FtwPrinted): AsyncGenerator<FtwLine> {
  let header = false;
  for await (const r of xlsxRows(path)) {
    const c = r.cells;
    if (!header) {
      const first = cleanText(c[0] ?? "");
      if (first === "Payment ID") {
        if (HEADER.some((h, i) => cleanText(c[i] ?? "") !== h))
          throw new Error(`${path}: header ${JSON.stringify(c)}`);
        header = true;
      } else if (first === "CHECKBOOK USED FOR WEBSITE") printed.rows = Number(cleanText(c[1]!));
      else if (first.startsWith("Payment From Date = ")) printed.from = first.slice(20);
      else if (first.startsWith("Payment Through Date = ")) printed.through = first.slice(23);
      else throw new Error(`${path}: row ${r.row} above the header: ${JSON.stringify(c)}`);
      continue;
    }
    const status = c[COL["Payment Status"]];
    if (status !== "Paid" && status !== "Void")
      throw new Error(`${path}: row ${r.row} status "${status}"`);
    const amount = c[COL.Amount] ?? "";
    if (!AMOUNT.test(amount) && !EXPONENT.test(amount))
      throw new Error(`${path}: row ${r.row} amount "${amount}"`);
    const day = c[COL["Payment Date"]] ?? "";
    if (!DAY.test(day)) throw new Error(`${path}: row ${r.row} payment date "${day}"`);
    const code = cleanText(c[COL.Account] ?? "");
    if (!/^\d{7}$/.test(code)) throw new Error(`${path}: row ${r.row} account "${code}"`);
    const payee = cleanText(c[COL["Supplier Name"]] ?? "");
    if (payee === "") throw new Error(`${path}: row ${r.row} has no supplier`);
    yield {
      row: r.row,
      date: excelDate(day),
      status,
      cents: amountCents(amount),
      method: cleanText(c[COL["Payment Method"]] ?? ""),
      payee,
      fund: fundName(c[COL["Fund Descr"]] ?? ""),
      code,
      name: cleanText(c[COL["Acct Descr"]] ?? ""),
    };
  }
  if (!header) throw new Error(`${path}: no header row`);
}

/** One fiscal year's sums, read from its workbook. */
export interface FtwYearSums {
  fiscalYear: number;
  printed: FtwPrinted;
  /** Rows below the header (paid and void). */
  rows: number;
  lines: number;
  cents: number;
  voidLines: number;
  voidCents: number;
  negativeLines: number;
  negativeCents: number;
  /** By fund, account and payee. */
  ledger: Map<
    string,
    { fund: string; code: string; name: string; payee: string; cents: number; lines: number }
  >;
  payees: Map<string, number>;
  months: Map<string, number>;
  methods: Map<string, number>;
  firstDate: string;
  lastDate: string;
}

const SEP = "\u0000";

export async function sumRegister(path: string, fy: number): Promise<FtwYearSums> {
  const printed: FtwPrinted = { rows: null, from: null, through: null };
  const y: FtwYearSums = {
    fiscalYear: fy,
    printed,
    rows: 0,
    lines: 0,
    cents: 0,
    voidLines: 0,
    voidCents: 0,
    negativeLines: 0,
    negativeCents: 0,
    ledger: new Map(),
    payees: new Map(),
    months: new Map(),
    methods: new Map(),
    firstDate: "9999-12-31",
    lastDate: "0000-01-01",
  };
  for await (const l of ftwLines(path, printed)) {
    y.rows += 1;
    if (fiscalYearOf(l.date) !== fy)
      throw new Error(`FY${fy}: row ${l.row} paid ${l.date}, outside the fiscal year`);
    if (l.status === "Void") {
      y.voidLines += 1;
      y.voidCents += l.cents;
      continue;
    }
    y.lines += 1;
    y.cents += l.cents;
    if (l.date < y.firstDate) y.firstDate = l.date;
    if (l.date > y.lastDate) y.lastDate = l.date;
    if (l.cents < 0) {
      y.negativeLines += 1;
      y.negativeCents += l.cents;
    }
    const month = l.date.slice(0, 7);
    y.months.set(month, (y.months.get(month) ?? 0) + l.cents);
    y.payees.set(l.payee, (y.payees.get(l.payee) ?? 0) + l.cents);
    y.methods.set(l.method, (y.methods.get(l.method) ?? 0) + l.cents);
    const key = [l.fund, l.code, l.name, l.payee].join(SEP);
    const row = y.ledger.get(key) ?? {
      fund: l.fund,
      code: l.code,
      name: l.name,
      payee: l.payee,
      cents: 0,
      lines: 0,
    };
    row.cents += l.cents;
    row.lines += 1;
    y.ledger.set(key, row);
  }
  return y;
}

const MONTH_NAMES = [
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
/** "October 1, 2025" for "2025-10-01". */
export const dateInWords = (d: string) =>
  `${MONTH_NAMES[Number(d.slice(5, 7)) - 1]} ${Number(d.slice(8, 10))}, ${d.slice(0, 4)}`;

const dollars = (cents: number) =>
  `${cents < 0 ? "-" : ""}$${Math.abs(Math.round(cents / 100)).toLocaleString("en-US")}`;
const count = (n: number) => n.toLocaleString("en-US");

/** Check the workbook against what it prints at its top; returns the sentence for the notes. */
export function printedCheck(y: FtwYearSums): string {
  const fy = y.fiscalYear;
  const p = y.printed;
  const start = `${fy - 1}-10-01`;
  const end = `${fy}-09-30`;
  if (p.rows === null && p.from === null && p.through === null)
    return `The FY${fy} workbook prints no row count, date range or total above its header; every payment date in it falls between ${dateInWords(start)} and ${dateInWords(end)}.`;
  if (p.rows !== y.rows)
    throw new Error(`FY${fy}: the workbook prints ${p.rows} rows, ${y.rows} follow the header`);
  if (p.from !== start || p.through !== end)
    throw new Error(`FY${fy}: the workbook prints ${p.from} to ${p.through}`);
  return `The FY${fy} workbook prints its row count (${count(p.rows)}) and its payment dates (${dateInWords(p.from)} to ${dateInWords(p.through)}) above the header, and both match the rows read; it prints no dollar total.`;
}

interface Built {
  year: CheckbookYear;
  redaction: ReturnType<typeof assembleYear>["redaction"];
}

export function buildYear(y: FtwYearSums): Built {
  const fy = y.fiscalYear;
  const kinds = new Map<string, string>();
  const kindOf = (payee: string) => {
    let k = kinds.get(payee);
    if (k === undefined) kinds.set(payee, (k = payeeKind(payee)));
    return k;
  };
  const agencies: AgencyInput[] = [];
  const categories: CategoryInput[] = [];
  for (const r of y.ledger.values()) {
    agencies.push({ name: r.fund, cents: r.cents, count: r.lines });
    const mapped = mapCategory(FTW_CATEGORY_RULES, {
      code: r.code,
      name: r.name,
      agency: r.fund,
      program: r.payee,
      payeeType: kindOf(r.payee),
    });
    categories.push({ code: r.code, name: r.name, ...mapped, cents: r.cents });
  }
  const unmapped = categories
    .filter((c) => c.rule === UNMAPPED_RULE)
    .reduce((s, c) => s + Math.abs(c.cents), 0);
  if (unmapped > MAX_UNMAPPED_SHARE * y.cents)
    throw new Error(
      `FY${fy}: ${(unmapped / y.cents).toFixed(4)} of dollars are in unmapped categories: ${[
        ...new Set(
          categories.filter((c) => c.rule === UNMAPPED_RULE).map((c) => `${c.code}/${c.name}`),
        ),
      ].join(", ")}`,
    );

  const payees = buildPayees(
    [...y.payees.entries()].map(([name, cents]) => ({ name, cents })),
    y.cents,
    FTW_PRIVACY,
    FTW.topPayees,
    ftwCleanName,
    // Who each fund paid, for the payee ledger (the checkbook's agency rows are funds).
    [...y.ledger.values()].map((r) => ({ name: r.payee, cents: r.cents, agency: r.fund })),
  );
  printHeldForReview(fy, payees.heldForReview);

  const receipt = (query: string, note?: string) => ({
    sourceId: paymentsSourceId(fy),
    query,
    ...(note ? { note } : {}),
  });
  const rows = `${fileUrl(fy)}: rows below the header with Payment Status "Paid"`;
  const methods = ["ACH", "EFT", "CHK", "WIR"]
    .filter((m) => y.methods.has(m))
    .map((m) => `${m} ${dollars(y.methods.get(m)!)}`)
    .join(", ");
  const notes: string[] = [
    `Counts are rows as published (${count(y.lines)} paid rows this year), one for each voucher line paid, not payments: a payment covering several invoices, funds or accounts has a row for each.`,
    printedCheck(y),
    `${count(y.voidLines)} rows marked "Void" (${dollars(y.voidCents)}), payments voided after they were issued, are left out. ${count(y.negativeLines)} paid rows are negative (credits and released retainage), ${dollars(y.negativeCents)} in all; they are netted in every figure.`,
    `Payment dates run from ${dateInWords(y.firstDate)} to ${dateInWords(y.lastDate)}. By payment method: ${methods}.`,
  ];
  const { year, redaction } = assembleYear({
    fiscalYear: fy,
    startMonth: FTW.fiscalYearStartMonth,
    kind: "City",
    complete: true,
    precision: 1,
    totalCents: y.cents,
    paymentCount: y.lines,
    agencies,
    agencyName: fundName,
    categories,
    payees,
    monthly: [...y.months.entries()].map(([month, cents]) => ({ month, cents })),
    receipts: {
      total: receipt(`${rows}, Amount summed`),
      byAgency: receipt(
        `${rows}, Amount summed by Fund Descr`,
        "The register names no department; the paying units are the City's funds.",
      ),
      byCategory: receipt(
        `${rows}, Amount summed by Account and Acct Descr`,
        "Categories are mapped by the rules in pipeline/checkbooks/fortworth/categories.ts; grant-fund, incentive and contractual accounts are split by fund and payee.",
      ),
      payees: receipt(`${rows}, Amount summed by Supplier Name`),
      monthly: receipt(`${rows}, Amount summed by the month of Payment Date`),
    },
    notes,
  });
  return { year, redaction };
}

/** The governmental funds' total expenditures (thousands), from the FY2025 ACFR's Table 4. */
export const ACFR_TOTALS_THOUSANDS: Readonly<Record<number, number>> = {
  2016: 1_072_261,
  2017: 1_110_420,
  2018: 1_308_285,
  2019: 1_204_419,
  2020: 1_283_089,
  2021: 1_435_678,
  2022: 1_425_132,
  2023: 1_574_546,
  2024: 1_904_885,
  2025: 2_101_573,
};
export const ACFR_TABLE =
  "Statistical Section, Table 4, 'Changes in Fund Balances of Governmental Funds, Last Ten Fiscal Years' (printed pages 196-197), row 'Total Expenditures', in thousands";

const CENSUS_BAND = { min: 0.75, max: 1.2 } as const;
const CENSUS_MAX_DRIFT = 0.15;
const CENSUS_JUSTIFICATION =
  "Census city-government general expenditure counts the City's payroll (net pay is not in the register) and leaves out the water and sewer utility's spending (Census counts it as utility expenditure), debt principal and money passed on for others. The register holds what Census leaves out: the water and sewer fund's purchases and capital work, bond principal and interest paid to the paying agent, taxes, court costs and hotel tax passed on, and payroll withholdings sent on (retirement contributions to the Employees' Retirement Fund, federal taxes, benefit plans), which stand in for part of payroll. The two roughly offset, so the register sits near Census, between three quarters and six fifths of it.";
const CENSUS_EXPLAINED: Readonly<Record<number, string>> = {};

const ACFR_BAND = { min: 0.95, max: 1.45 } as const;
const ACFR_MAX_DRIFT = 0.15;
const ACFR_JUSTIFICATION =
  "Expected gap: the governmental funds' expenditures in the City's ACFR hold payroll (police, fire and general government), which the register holds only as the withholdings and retirement contributions sent on; the register holds the water and sewer, stormwater, solid waste, airport and parking funds' payments (enterprise funds, outside the governmental funds), the internal service funds' health claims and insurance, and money passed on for others. The enterprise funds are the larger, so the register sits above the governmental funds.";
const ACFR_EXPLAINED: Readonly<Record<number, string>> = {};

async function main(): Promise<void> {
  checkRules(FTW_CATEGORY_RULES);
  const options = runOptions(FTW.code);
  const years: CheckbookYear[] = [];
  const redactions: ReturnType<typeof assembleYear>["redaction"][] = [];
  const reconciliation: CheckbookReconciliation[] = [];
  const sources: Source[] = [];
  for (let fy = FTW.firstYear; fy <= FTW.lastYear; fy++) {
    const path = await fetchRegister(options, fy);
    if (!options.offline) await saveManifest(options.manifest);
    const sums = await sumRegister(path, fy);
    const built = buildYear(sums);
    years.push(built.year);
    redactions.push(built.redaction);
    reconciliation.push(...internalChecks(built.year, paymentsSourceId(fy)));
    sources.push(
      sourceFromManifest(options.manifest, fileRelPath(fy), {
        id: paymentsSourceId(fy),
        name: "City of Fort Worth, Accounts Payable Payment Register",
        dataset: `Financial Management Services, Accounts Payable Payment Register, Fiscal Year ${fy} workbook (October 1, ${fy - 1} to September 30, ${fy}, by payment date), rows with Payment Status "Paid" summed; linked from ${FTW.pageUrl}`,
        url: fileUrl(fy),
        coversYear: fy,
        terms: FTW.terms,
      }),
    );
    console.log(
      `FY${fy}: $${built.year.total.toLocaleString("en-US")} from ${count(sums.lines)} paid rows (${count(sums.voidLines)} void)`,
    );
  }

  await fetchAcfr(options);
  if (!options.offline) await saveManifest(options.manifest);
  const acfr = new Map<number, { amount: number; sourceId: string }>();
  for (const [key, thousands] of Object.entries(ACFR_TOTALS_THOUSANDS))
    acfr.set(Number(key), { amount: thousands * 1000, sourceId: FTW_ACFR.id });
  sources.push(
    sourceFromManifest(options.manifest, acfrRelPath, {
      id: FTW_ACFR.id,
      name: "City of Fort Worth, Annual Comprehensive Financial Report",
      dataset: `${FTW_ACFR.title}, ${ACFR_TABLE}: ${Object.entries(ACFR_TOTALS_THOUSANDS)
        .map(([fy, t]) => `FY${fy} $${t.toLocaleString("en-US")}`)
        .join(", ")}`,
      url: FTW_ACFR.url,
      coversYear: 2025,
      terms: `Public record (City of Fort Worth, Financial Management Services, linked from ${FTW_ACFR.pageUrl})`,
    }),
  );

  const census = censusStateSpending(REPO_ROOT, FTW.placeId, "city_government");
  reconciliation.push(
    ...ratioChecks("census_ratio", years, census, {
      low: CENSUS_BAND.min,
      high: CENSUS_BAND.max,
      maxDrift: CENSUS_MAX_DRIFT,
      explanation: CENSUS_JUSTIFICATION,
      explainedYears: CENSUS_EXPLAINED,
    }),
    ...ratioChecks("state_ledger_ratio", years, acfr, {
      low: ACFR_BAND.min,
      high: ACFR_BAND.max,
      maxDrift: ACFR_MAX_DRIFT,
      explanation: ACFR_JUSTIFICATION,
      explainedYears: ACFR_EXPLAINED,
    }),
  );

  const file: CheckbookFile = {
    schemaVersion: 1,
    placeId: FTW.placeId,
    state: FTW.state,
    name: FTW.name,
    fiscalYearStartMonth: FTW.fiscalYearStartMonth,
    basis: `The City of Fort Worth's yearly Accounts Payable Payment Register workbooks for FY${FTW.firstYear}-FY${FTW.lastYear} (${FTW.pageUrl}), every row read, paid rows summed by fund, account, supplier and month.`,
    coverage: {
      firstYear: FTW.firstYear,
      lastYear: FTW.lastYear,
      latestCompleteYear: FTW.lastYear,
      missingYears: FTW_MISSING_YEARS,
      sourceTotal: {
        kind: "none",
        reason:
          "The City publishes no dollar total for its payment registers: the FY2023-FY2026 workbooks print only their row count and payment date range (both checked), and FY2021-FY2022 print nothing above the header. The yearly totals are summed by hand in tests/checkbooks/fortworth.test.ts.",
      },
      scope: {
        includes: [
          "Vendor payments for goods and services the City of Fort Worth made from its financial system, whatever the payment method (check, ACH, electronic funds transfer, wire), one row per voucher line, by payment date and fiscal year (October to September), FY2021 to FY2026.",
          "Payments of every City fund: the General Fund, the water and sewer, stormwater, solid waste, airport and parking funds, capital project and bond funds, debt service funds (principal and interest sent to the paying agent), grant funds, special districts (crime control, public improvement and tax increment districts) and internal service funds (fleet, IT, group health and risk).",
          "Payroll withholdings and contributions the City sends on: retirement contributions to the Employees' Retirement Fund, federal income tax and FICA, deferred compensation, health, dental, life and other benefit plans.",
          "Money passed through the City's books: sales and mixed beverage taxes, court costs and fees collected for the State, hotel occupancy tax and assessments passed to the State and a public improvement district, escrows and refunds.",
        ],
        excludes: [
          "Payroll: salaries and wages paid to City employees are not in the register.",
          'Payments marked "Void" in the register, voided after they were issued.',
          "Fiscal years before FY2021: the register page posts summary registers for the past five fiscal years only.",
          "FY2027 (October 2026 onward), which is in progress and posted only as monthly registers.",
          "Information that could reveal protected privacy details, which the City says it excludes; names of people paid by the City that remain are counted only as payments to individuals.",
        ],
      },
      censusRatioBand: {
        min: CENSUS_BAND.min,
        max: CENSUS_BAND.max,
        justification: `${CENSUS_JUSTIFICATION} This is the band set in pipeline/checkbooks/fortworth/run.ts.`,
      },
    },
    years,
    redactionLog: { rules: PRIVACY_RULES, years: redactions },
    reconciliation,
    notes: [
      "Fort Worth's fiscal year runs from October 1 to September 30 and is named for the year it ends. Each yearly workbook holds the payments dated in its fiscal year (the page: 'Fiscal Year spreadsheets are based on Payment Date, not Accounting Date').",
      "The register names no department. Its only organizational field is the fund charged, so the paying units shown are the City's funds as the register names them (139 to 153 a year); bond and capital project funds appear one by one.",
      "The page warns that the totals may not match the City's budget or its Annual Comprehensive Financial Report, and that the registers are point-in-time extracts not updated after posting; the workbooks used were downloaded on December 14, 2026 (FY2026's was run on November 24, 2026).",
      "Payroll itself is not in the register, but the withholdings and contributions sent on with each payroll are: about $187-291 million a year to the Employees' Retirement Fund, and federal income tax and FICA sent to the Internal Revenue Service. They are counted under pensions, insurance and running agencies; no employee is named.",
      "Some accounts record money passing through the City's books rather than purchases: taxes and court costs collected for the State, hotel occupancy tax and assessments passed on, escrows, deposits and refunds. They are in the totals; the categories say what they are.",
      "Grant funds' contractual and pass-through payments to subrecipients (United Way of Tarrant County, $40 million in FY2021; shelters, child care and housing providers) are counted as grants by payee, as are contractual payments to nonprofits that run City-funded venues and programs; other contractual services are counted as contractors.",
      'The register has no entity type. From February 25, 2026 it writes "SINGLE EFT" in place of the payee of one-time electronic payments (refunds, claim payments, cash bonds returned and developer reimbursements: 1,044 rows, $10.3 million in FY2026); those rows are counted with payments to individuals, as withheld names. People paid by the City appear by name in other rows; they are counted only in payments to individuals, and the name detector errs toward privacy, so some companies named for a person are counted there too.',
      "Amounts are dollars and cents, summed exactly; a few amounts are stored with floating-point noise (18468.189999999999, or 7.0000000000000007E-2 for seven cents) and are rounded to the cent.",
    ],
  };
  await writeOutputs(FTW.code, file, sources, options.manifest);
  const failed = reconciliation.filter((r) => r.status === "fail");
  console.log(
    `Wrote data/checkbooks/${FTW.placeId}.json: ${years.length} years, ${failed.length} failed checks`,
  );
  if (process.argv.includes("--rules")) {
    // Console only: dollars by rule and code, to check the mapping by hand.
    for (const y of years)
      if (Array.isArray(y.byCategory))
        for (const cat of y.byCategory)
          for (const s of cat.stateCategories)
            console.log(
              `${y.fiscalYear}\t${cat.category}\t${s.rule}\t${s.code}\t${s.name}\t${s.amount}`,
            );
  }
}

if (import.meta.url === `file://${process.argv[1]}`) await main();
