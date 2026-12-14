// Charleston checkbook: npx tsx pipeline/checkbooks/charlestonsc/run.ts [--offline] [--review] [--rules]
// Reads the City's twelve monthly Spending Transparency Report workbooks for 2025, checks every
// line's check date against the range each report prints, sums the lines by cost center, spend
// category, payee and month, compares the year with the governmental funds' expenditures in the
// City's 2025 ACFR (Census city-government figures end at 2023), and writes
// data/checkbooks/4513330.json.
//
// Field meanings, checked against the values of every line (December 14, 2026):
// - Each workbook has one sheet: "CITY OF CHARLESTON", "SPENDING TRANSPARENCY REPORT" and "CHECK
//   DATES: <first> - <last>" (the month), a blank row from May on, then the header. The header is
//   Payee, Date, Description, Cost Center, Spend Category, Amount; September writes "Item Amount",
//   and October to December write Supplier, Payment Date, ..., Item Amount. The page's own names
//   for the fields are Vendor, Date ("the date on which the payment check was printed"),
//   Description, Division, Object and Amount.
// - Date is an Excel day number. Every line's date falls inside the month the report prints,
//   except in June: its workbook repeats 534 lines dated in May (May 1 to May 30, 2025; $352,283.66),
//   each of which is also in May's workbook with the same payee, date and amount. Lines dated
//   outside the printed range are left out, and the run stops unless every one of them is in the
//   previous month's workbook.
// - January to April list lines almost all over $150 (6 or 7 a month are not), and no purchase
//   card lines. From May the reports list invoice lines, many of them $150 or less (parts of larger
//   payments), and each purchase card purchase as a "Bank of America" line with the merchant in
//   the description. In September the 1,486 Bank of America lines have no spend category and no
//   amount, in both the workbook and the PDF; they cannot be counted.
// - January to August list no line over $100,000 (the largest is exactly $100,000); September to
//   December list 173 such lines ($86 million), among them construction pay applications, a fire
//   engine, payroll taxes and retirement contributions. The page does not describe the change.
// - Negative amounts (credits) appear from May; they are netted. Some amounts are stored with
//   floating-point noise ("21974.400000000001") and are rounded to the cent.
// - Cost Center is the City division charged; 243 lines have none ("Cost center not recorded").
//   Spend Category is blank on one line besides the September purchase card lines.
// - Neither the workbooks nor the PDFs print a total, a line count or a subtotal.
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
import { ratioChecks, internalChecks } from "../lib/reconcile.ts";
import { PRIVACY_RULES } from "../lib/rules-text.ts";
import { sourceFromManifest } from "../lib/sources.ts";
import { excelDate, xlsxRows } from "../lib/xlsx.ts";
import { CHS_CATEGORY_RULES } from "./categories.ts";
import {
  CHS,
  CHS_ACFR,
  CHS_MISSING_YEARS,
  CHS_PRIVACY,
  chsCleanName,
  MONTH_NAMES,
  monthInWords,
  monthsOf,
  xlsUrl,
  xlsYearPrefix,
} from "./config.ts";
import { acfrRelPath, fetchAcfr, fetchMonth, saveManifest } from "./fetch.ts";

/** Largest share of a year's dollars allowed to fall to the "unmapped" rule. */
const MAX_UNMAPPED_SHARE = 0.001;

export const paymentsSourceId = (year: number) => `charlestonsc-spending-transparency-${year}`;

/** The header row, as each month writes it (field by field, alternatives allowed). */
export const HEADER: readonly (readonly string[])[] = [
  ["Payee", "Supplier"],
  ["Date", "Payment Date"],
  ["Description"],
  ["Cost Center"],
  ["Spend Category"],
  ["Amount", "Item Amount"],
];

/** The City's text with single spaces. */
export const cleanText = (raw: string): string => raw.replace(/\s+/g, " ").trim();

/** The cost center as a paying unit. */
export const costCenterName = (raw: string): string => cleanText(raw) || "Cost center not recorded";

/** The spend category, used as the code; "(none)" when blank. */
export const spendCategory = (raw: string | undefined): string => cleanText(raw ?? "") || "(none)";

/** What a payee is, for the category rules only: person, government, organization or unknown. */
export function payeeKind(name: string): string {
  const cls = classifyPayee(chsCleanName(name), [], CHS_PRIVACY);
  if (cls.bucket === "individual") return "person";
  if (cls.bucket === "candidate")
    return cls.kind === "government" ? "government" : cls.verified ? "organization" : "unknown";
  return "unknown";
}

const AMOUNT = /^-?\d+(\.\d+)?$/;
const EXPONENT = /^-?\d(\.\d+)?E-\d+$/;

/** Cents of a cell's amount, rounding floating-point noise ("21974.400000000001") to the cent. */
export function amountCents(text: string): number {
  if (AMOUNT.test(text)) return parseCents(Number(text).toFixed(2));
  if (EXPONENT.test(text)) return parseCents(Number(text).toFixed(2));
  throw new Error(`Not an amount: "${text}"`);
}
const DAY = /^\d{5}$/;

/** "CHECK DATES: 5/01/2025 - 5/31/2025" as ISO dates. */
export function printedRange(text: string): { from: string; through: string } | null {
  const m = /^CHECK DATES: (\d{1,2})\/(\d{1,2})\/(\d{4}) - (\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(
    cleanText(text),
  );
  if (!m) return null;
  const iso = (mo: string, d: string, y: string) =>
    `${y}-${mo.padStart(2, "0")}-${d.padStart(2, "0")}`;
  return { from: iso(m[1]!, m[2]!, m[3]!), through: iso(m[4]!, m[5]!, m[6]!) };
}

/** One line of a monthly report. `cents` is null for a line printed without an amount. */
export interface ChsLine {
  row: number;
  date: string;
  payee: string;
  costCenter: string;
  category: string;
  cents: number | null;
}

/** What a workbook prints above its header. */
export interface ChsPrinted {
  from: string | null;
  through: string | null;
}

/** The lines of one monthly workbook, streamed with the shared xlsx reader. */
export async function* chsLines(path: string, printed: ChsPrinted): AsyncGenerator<ChsLine> {
  let header = false;
  for await (const r of xlsxRows(path)) {
    const c = r.cells.map((x) => x ?? "");
    if (!header) {
      const first = cleanText(c[0] ?? "");
      if (first === "Payee" || first === "Supplier") {
        if (HEADER.some((alts, i) => !alts.includes(cleanText(c[i] ?? ""))))
          throw new Error(`${path}: header ${JSON.stringify(c)}`);
        header = true;
      } else if (first.startsWith("CHECK DATES:")) {
        const range = printedRange(first);
        if (!range) throw new Error(`${path}: printed range "${first}"`);
        printed.from = range.from;
        printed.through = range.through;
      } else if (
        first !== "CITY OF CHARLESTON" &&
        first !== "SPENDING TRANSPARENCY REPORT" &&
        c.some((x) => cleanText(x) !== "")
      )
        throw new Error(`${path}: row ${r.row} above the header: ${JSON.stringify(c)}`);
      continue;
    }
    if (c.every((x) => cleanText(x) === "")) continue;
    const payee = cleanText(c[0] ?? "");
    if (payee === "") throw new Error(`${path}: row ${r.row} has no payee`);
    const day = c[1] ?? "";
    if (!DAY.test(day)) throw new Error(`${path}: row ${r.row} date "${day}"`);
    const amount = cleanText(c[5] ?? "");
    if (amount !== "" && !AMOUNT.test(amount) && !EXPONENT.test(amount))
      throw new Error(`${path}: row ${r.row} amount "${amount}"`);
    yield {
      row: r.row,
      date: excelDate(day),
      payee,
      costCenter: costCenterName(c[3] ?? ""),
      category: spendCategory(c[4]),
      cents: amount === "" ? null : amountCents(amount),
    };
  }
  if (!header) throw new Error(`${path}: no header row`);
}

/** One month's report, as read. */
export interface ChsMonthSums {
  month: string;
  printed: ChsPrinted;
  /** Lines counted (with an amount, dated inside the printed range). */
  lines: number;
  cents: number;
  /** Lines printed without an amount (and without a spend category). */
  noAmountLines: number;
  noAmountPayees: Set<string>;
  /** Lines dated before the printed range, each also in the previous month's report. */
  repeatedLines: number;
  repeatedCents: number;
  negativeLines: number;
  negativeCents: number;
  /** Lines of $150 or less, and lines over $100,000. */
  smallLines: number;
  largeLines: number;
  largeCents: number;
  firstDate: string;
  lastDate: string;
}

/** One year's sums, read from its twelve workbooks. */
export interface ChsYearSums {
  year: number;
  months: ChsMonthSums[];
  lines: number;
  cents: number;
  /** By cost center, spend category and payee. */
  ledger: Map<
    string,
    { costCenter: string; category: string; payee: string; cents: number; lines: number }
  >;
  payees: Map<string, number>;
}

const SEP = "\u0000";
/** A line's identity for finding repeats in the next month's report: payee, date and amount. */
export const lineKey = (l: Pick<ChsLine, "payee" | "date" | "cents">) =>
  [l.payee, l.date, l.cents ?? ""].join(SEP);

/**
 * Sum one year's monthly workbooks, in order. A line dated before its report's printed range is
 * left out when the previous month's report has a line with the same payee, date and amount (each
 * such line matched once); any other line outside the range stops the run.
 */
export async function sumYear(
  year: number,
  pathOf: (month: string) => string,
): Promise<ChsYearSums> {
  const y: ChsYearSums = {
    year,
    months: [],
    lines: 0,
    cents: 0,
    ledger: new Map(),
    payees: new Map(),
  };
  let previous = new Map<string, number>();
  for (const month of monthsOf(year)) {
    const printed: ChsPrinted = { from: null, through: null };
    const m: ChsMonthSums = {
      month,
      printed,
      lines: 0,
      cents: 0,
      noAmountLines: 0,
      noAmountPayees: new Set(),
      repeatedLines: 0,
      repeatedCents: 0,
      negativeLines: 0,
      negativeCents: 0,
      smallLines: 0,
      largeLines: 0,
      largeCents: 0,
      firstDate: "9999-12-31",
      lastDate: "0000-01-01",
    };
    const seen = new Map<string, number>();
    for await (const l of chsLines(pathOf(month), printed)) {
      if (!printed.from || !printed.through)
        throw new Error(`${month}: no printed check date range above the header`);
      const key = lineKey(l);
      seen.set(key, (seen.get(key) ?? 0) + 1);
      if (l.date < printed.from || l.date > printed.through) {
        const left = previous.get(key) ?? 0;
        if (l.date > printed.through || left === 0)
          throw new Error(
            `${month}: row ${l.row} dated ${l.date}, outside ${printed.from} to ${printed.through}, and not in the previous month's report`,
          );
        previous.set(key, left - 1);
        m.repeatedLines += 1;
        m.repeatedCents += l.cents ?? 0;
        continue;
      }
      if (l.cents === null) {
        if (l.category !== "(none)")
          throw new Error(`${month}: row ${l.row} has a category but no amount`);
        m.noAmountLines += 1;
        m.noAmountPayees.add(l.payee);
        continue;
      }
      m.lines += 1;
      m.cents += l.cents;
      if (l.date < m.firstDate) m.firstDate = l.date;
      if (l.date > m.lastDate) m.lastDate = l.date;
      if (l.cents < 0) {
        m.negativeLines += 1;
        m.negativeCents += l.cents;
      }
      if (l.cents <= CHS.thresholdDollars * 100) m.smallLines += 1;
      if (l.cents > 10_000_000) {
        m.largeLines += 1;
        m.largeCents += l.cents;
      }
      y.payees.set(l.payee, (y.payees.get(l.payee) ?? 0) + l.cents);
      const k = [l.costCenter, l.category, l.payee].join(SEP);
      const row = y.ledger.get(k) ?? {
        costCenter: l.costCenter,
        category: l.category,
        payee: l.payee,
        cents: 0,
        lines: 0,
      };
      row.cents += l.cents;
      row.lines += 1;
      y.ledger.set(k, row);
    }
    if (printed.from !== `${month}-01` || printed.through?.slice(0, 7) !== month)
      throw new Error(`${month}: the report prints ${printed.from} to ${printed.through}`);
    y.lines += m.lines;
    y.cents += m.cents;
    y.months.push(m);
    previous = seen;
  }
  return y;
}

/** "October 1, 2025" for "2025-10-01". */
export const dateInWords = (d: string) =>
  `${MONTH_NAMES[Number(d.slice(5, 7)) - 1]} ${Number(d.slice(8, 10))}, ${d.slice(0, 4)}`;

const dollars = (cents: number) =>
  `${cents < 0 ? "-" : ""}$${(Math.abs(cents) / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const roundDollars = (cents: number) =>
  `${cents < 0 ? "-" : ""}$${Math.abs(Math.round(cents / 100)).toLocaleString("en-US")}`;
const count = (n: number) => n.toLocaleString("en-US");
const sum = <T>(xs: readonly T[], f: (x: T) => number) => xs.reduce((s, x) => s + f(x), 0);

interface Built {
  year: CheckbookYear;
  redaction: ReturnType<typeof assembleYear>["redaction"];
}

export function buildYear(y: ChsYearSums): Built {
  const year = y.year;
  const kinds = new Map<string, string>();
  const kindOf = (payee: string) => {
    let k = kinds.get(payee);
    if (k === undefined) kinds.set(payee, (k = payeeKind(payee)));
    return k;
  };
  const agencies: AgencyInput[] = [];
  const categories: CategoryInput[] = [];
  for (const r of y.ledger.values()) {
    agencies.push({ name: r.costCenter, cents: r.cents, count: r.lines });
    const mapped = mapCategory(CHS_CATEGORY_RULES, {
      code: r.category,
      name: r.category,
      agency: r.costCenter,
      program: r.payee,
      payeeType: kindOf(r.payee),
    });
    categories.push({ code: r.category, name: r.category, ...mapped, cents: r.cents });
  }
  const unmapped = categories
    .filter((c) => c.rule === UNMAPPED_RULE)
    .reduce((s, c) => s + Math.abs(c.cents), 0);
  if (unmapped > MAX_UNMAPPED_SHARE * y.cents)
    throw new Error(
      `${year}: ${(unmapped / y.cents).toFixed(4)} of dollars are in unmapped categories: ${[
        ...new Set(categories.filter((c) => c.rule === UNMAPPED_RULE).map((c) => c.code)),
      ].join(", ")}`,
    );

  const payees = buildPayees(
    [...y.payees.entries()].map(([name, cents]) => ({ name, cents })),
    y.cents,
    CHS_PRIVACY,
    CHS.topPayees,
    chsCleanName,
  );
  printHeldForReview(year, payees.heldForReview);

  const receipt = (query: string, note?: string) => ({
    sourceId: paymentsSourceId(year),
    query,
    ...(note ? { note } : {}),
  });
  const rows = `${CHS.pageUrl}: the monthly Spending Transparency Report workbooks for January to December ${year} (${xlsUrl(`${year}-01`)} and the eleven others linked there), lines below the header dated inside each report's printed check date range`;
  const m = y.months;
  const byMonth = (months: readonly ChsMonthSums[]) => sum(months, (x) => x.cents);
  const janApr = m.slice(0, 4);
  const janAug = m.slice(0, 8);
  const sepDec = m.slice(8);
  const repeated = m.filter((x) => x.repeatedLines > 0);
  const noAmount = m.filter((x) => x.noAmountLines > 0);
  const notes: string[] = [
    `Counts are lines as published (${count(y.lines)} lines with an amount this year). In January to April almost every line is over $150 (${count(sum(janApr, (x) => x.smallLines))} are not); from May the reports list invoice lines, so a payment can have several lines, many of them $150 or less (${count(sum(m.slice(4), (x) => x.smallLines))} such lines from May to December).`,
    `Each report prints the check dates it covers (the month, for example ${dateInWords(m[0]!.printed.from!)} to ${dateInWords(m[0]!.printed.through!)}) and no total, line count or subtotal, in the workbook or the PDF. Every line counted is dated inside its report's range.`,
    ...repeated.map(
      (x) =>
        `The ${monthInWords(x.month)} workbook also repeats ${count(x.repeatedLines)} lines dated in the month before (${dollars(x.repeatedCents)}), each of them also in that month's report with the same payee, date and amount; they are counted once, in the month of their check date.`,
    ),
    `The reports for January to August list no line over $100,000 (the largest is exactly $100,000); the reports for September to December list ${count(sum(sepDec, (x) => x.largeLines))} such lines (${roundDollars(sum(sepDec, (x) => x.largeCents))}), among them construction pay applications, vehicles, payroll taxes and retirement contributions sent on. The City's page does not describe the change. So January to August (${roundDollars(byMonth(janAug))} in all) hold fewer and smaller payments than September to December (${roundDollars(byMonth(sepDec))}); the monthly figures are not comparable across the change.`,
    `The reports for January to April (${roundDollars(byMonth(janApr))} in all) have no purchase card lines; from May each purchase card purchase is a "Bank of America" line, as the page explains.`,
    ...noAmount.map(
      (x) =>
        `In the ${monthInWords(x.month)} report, ${count(x.noAmountLines)} purchase card lines have no spend category and no amount, in the workbook and the PDF alike; they cannot be counted, so that month's purchase card spending is missing from the totals.`,
    ),
    `${count(sum(m, (x) => x.negativeLines))} lines are negative (credits), ${dollars(sum(m, (x) => x.negativeCents))} in all; they are netted in every figure.`,
  ];
  const { year: built, redaction } = assembleYear({
    fiscalYear: year,
    startMonth: CHS.fiscalYearStartMonth,
    kind: "City",
    complete: true,
    precision: 1,
    totalCents: y.cents,
    paymentCount: y.lines,
    agencies,
    agencyName: costCenterName,
    categories,
    payees,
    monthly: m.map((x) => ({ month: x.month, cents: x.cents })),
    receipts: {
      total: receipt(`${rows}, Amount summed`),
      byAgency: receipt(
        `${rows}, Amount summed by Cost Center`,
        "The paying units are the City's cost centers (the page calls them divisions).",
      ),
      byCategory: receipt(
        `${rows}, Amount summed by Spend Category`,
        "Categories are mapped by the rules in pipeline/checkbooks/charlestonsc/categories.ts; cooperative agreements are split by payee.",
      ),
      payees: receipt(`${rows}, Amount summed by Payee (Supplier from October)`),
      monthly: receipt(`${rows}, Amount summed by report month (the month of the check date)`),
    },
    notes,
  });
  return { year: built, redaction };
}

/** The governmental funds' total expenditures in the City's 2025 ACFR (dollars). */
export const ACFR_TOTALS: Readonly<Record<number, number>> = { 2025: 545_824_275 };
export const ACFR_TABLE =
  "Statement of Revenues, Expenditures and Changes in Fund Balances, Governmental Funds, for the year ended December 31, 2025 (printed page 24), column 'Total Governmental Funds', row 'Total expenditures'";

const CENSUS_BAND = { min: 0.3, max: 0.8 } as const;
const CENSUS_MAX_DRIFT = 0.2;
const CENSUS_JUSTIFICATION =
  "Expected, not yet observed: Census city-government general expenditure for Charleston ends at 2023 and the City's monthly reports start in February 2024, so no complete year can be compared yet (the 2025 total is about half of Census's 2023 figure). Census counts the City's payroll, which the reports leave out, and all purchases, while the reports list only accounts payable lines over $150 and, from January to August 2025, none over $100,000. The reports hold some things Census leaves out: debt principal, payroll withholdings and retirement contributions sent on, and money passed on for the State and the James Island Public Service District. So the checkbook should sit well below Census, between three tenths and four fifths of it.";

const ACFR_BAND = { min: 0.2, max: 0.6 } as const;
const ACFR_MAX_DRIFT = 0.2;
const ACFR_JUSTIFICATION =
  "Expected gap: the governmental funds' expenditures in the City's ACFR ($545.8 million in 2025) hold payroll, most of the $154 million spent on public safety, which the reports leave out except for the withholdings and retirement contributions sent on, and every purchase, while the reports list only accounts payable lines over $150 and, from January to August 2025, none over $100,000 (in September to December such lines were three quarters of the dollars). So the reports sit well below the ACFR, between one fifth and three fifths of it.";

async function main(): Promise<void> {
  checkRules(CHS_CATEGORY_RULES);
  const options = runOptions(CHS.code);
  const years: CheckbookYear[] = [];
  const redactions: ReturnType<typeof assembleYear>["redaction"][] = [];
  const reconciliation: CheckbookReconciliation[] = [];
  const sources: Source[] = [];
  for (let year = CHS.firstYear; year <= CHS.lastYear; year++) {
    const paths = new Map<string, string>();
    for (const month of monthsOf(year)) {
      paths.set(month, await fetchMonth(options, month));
      if (!options.offline) await saveManifest(options.manifest);
    }
    const sums = await sumYear(year, (month) => paths.get(month)!);
    const built = buildYear(sums);
    years.push(built.year);
    redactions.push(built.redaction);
    reconciliation.push(...internalChecks(built.year, paymentsSourceId(year)));
    sources.push(
      sourceFromManifest(options.manifest, xlsYearPrefix(year), {
        id: paymentsSourceId(year),
        name: "City of Charleston, Spending Transparency Reports",
        dataset: `Spending Transparency Report workbooks for January to December ${year} (accounts payable transactions over $150, by check date), lines dated inside each report's printed check date range summed; linked from ${CHS.pageUrl}`,
        url: CHS.pageUrl,
        coversYear: year,
        terms: CHS.terms,
      }),
    );
    for (const m of sums.months)
      console.log(
        `${m.month}: ${dollars(m.cents)} from ${count(m.lines)} lines (${m.repeatedLines} repeated, ${m.noAmountLines} without an amount, ${m.largeLines} over $100,000)`,
      );
    console.log(
      `${year}: $${built.year.total.toLocaleString("en-US")} from ${count(sums.lines)} lines`,
    );
  }

  await fetchAcfr(options);
  if (!options.offline) await saveManifest(options.manifest);
  const acfr = new Map<number, { amount: number; sourceId: string }>();
  for (const [key, amount] of Object.entries(ACFR_TOTALS))
    acfr.set(Number(key), { amount, sourceId: CHS_ACFR.id });
  sources.push(
    sourceFromManifest(options.manifest, acfrRelPath, {
      id: CHS_ACFR.id,
      name: "City of Charleston, Annual Comprehensive Financial Report",
      dataset: `${CHS_ACFR.title}, ${ACFR_TABLE}: 2025 $${ACFR_TOTALS[2025]!.toLocaleString("en-US")}`,
      url: CHS_ACFR.url,
      coversYear: 2025,
      terms: `Public record (City of Charleston, linked from ${CHS_ACFR.pageUrl})`,
    }),
  );

  const census = censusStateSpending(REPO_ROOT, CHS.placeId, "city_government");
  reconciliation.push(
    ...ratioChecks("census_ratio", years, census, {
      low: CENSUS_BAND.min,
      high: CENSUS_BAND.max,
      maxDrift: CENSUS_MAX_DRIFT,
      explanation: CENSUS_JUSTIFICATION,
    }),
    ...ratioChecks("state_ledger_ratio", years, acfr, {
      low: ACFR_BAND.min,
      high: ACFR_BAND.max,
      maxDrift: ACFR_MAX_DRIFT,
      explanation: ACFR_JUSTIFICATION,
    }),
  );

  const file: CheckbookFile = {
    schemaVersion: 1,
    placeId: CHS.placeId,
    state: CHS.state,
    name: CHS.name,
    fiscalYearStartMonth: CHS.fiscalYearStartMonth,
    basis: `The City of Charleston's monthly Spending Transparency Report workbooks for January to December ${CHS.firstYear} (${CHS.pageUrl}), every line read, lines dated inside each report's printed check date range summed by cost center, spend category, payee and month.`,
    coverage: {
      firstYear: CHS.firstYear,
      lastYear: CHS.lastYear,
      latestCompleteYear: CHS.lastYear,
      missingYears: CHS_MISSING_YEARS,
      sourceTotal: {
        kind: "none",
        reason:
          "The City publishes no total for its Spending Transparency Reports: each monthly workbook and PDF prints only the check dates it covers (checked against every line), with no dollar total, line count or subtotal. The yearly and monthly totals are summed by hand in tests/checkbooks/charlestonsc.test.ts, and the year is compared with the City's ACFR.",
      },
      scope: {
        includes: [
          `Accounts payable transactions over $${CHS.thresholdDollars} that the City of Charleston paid, reported by month and sorted by check date and vendor, as the City's Spending Transparency Reports page describes them, for January to December 2025 (the City's fiscal year is the calendar year).`,
          "From May 2025, invoice lines of those payments (some of them $150 or less) and purchase card purchases, each listed as a payment to Bank of America with the merchant in the description.",
          "From September 2025, lines over $100,000: construction pay applications, vehicles, debt payments, payroll taxes, and retirement and insurance contributions sent on with each payroll.",
          "Payments charged to every City division, including capital projects, the stormwater program and money passed on for the State (court remittances) and the James Island Public Service District.",
        ],
        excludes: [
          `Accounts payable transactions of $${CHS.thresholdDollars} or less: the page says the report includes transactions over $${CHS.thresholdDollars} only.`,
          "Payroll: salaries and wages paid to City employees are not in the reports.",
          "Information exempt from disclosure under the South Carolina Freedom of Information Act and the federal Health Insurance Portability and Accountability Act (HIPAA), and fees associated with the City's legal actions, which the page says the reports leave out.",
          "Lines over $100,000 from January to August 2025: the reports for those months list none, while those for September to December list 173.",
          "Purchase card purchases from January to April 2025, which those reports do not list, and in September 2025, whose 1,486 purchase card lines are printed without amounts.",
          "Years before 2025: the page links monthly reports from February 2024 only, so 2024 is incomplete and earlier years are not published there. 2026 is in progress.",
        ],
      },
      censusRatioBand: {
        min: CENSUS_BAND.min,
        max: CENSUS_BAND.max,
        justification: `${CENSUS_JUSTIFICATION} This is the band set in pipeline/checkbooks/charlestonsc/run.ts.`,
      },
    },
    years,
    redactionLog: { rules: PRIVACY_RULES, years: redactions },
    reconciliation,
    notes: [
      "Charleston's fiscal year is the calendar year. The City posts one Spending Transparency Report a month, as an Excel workbook and a PDF; each lists the accounts payable transactions over $150 whose checks were printed that month.",
      "The paying units shown are the City's cost centers (the page calls them divisions) as the reports name them; payroll liabilities are charged to a cost center named City-Wide.",
      "Payroll itself is not in the reports, but from September 2025 the withholdings and contributions sent on with each payroll are: federal income tax and FICA sent to the Internal Revenue Service, state income tax, retirement contributions to the South Carolina Retirement System and the Police Officers Retirement System, deferred compensation and insurance. They are counted under pensions, insurance and running agencies; no employee is named.",
      "The reports changed during 2025: invoice lines and purchase card purchases appear from May, and lines over $100,000 from September. The 2025 total therefore holds fewer of the City's payments for the early months than for the late ones; see the year's notes.",
      "Payments to Bank of America are the City's purchase card (P-Card) purchases; the page explains that the merchant is shown in the description, which this file does not publish.",
      "Descriptions are not published here: they are free text and sometimes name people.",
      "The reports have no entity type and no withheld-name label. People paid by the City (instructors, performers, refunds, claims) appear by name; they are counted only in payments to individuals, and the name detector errs toward privacy, so some businesses named for a person are counted there too.",
      "Amounts are dollars and cents, summed exactly; a few amounts are stored with floating-point noise (21974.400000000001) and are rounded to the cent.",
    ],
  };
  await writeOutputs(CHS.code, file, sources, options.manifest);
  const failed = reconciliation.filter((r) => r.status === "fail");
  console.log(
    `Wrote data/checkbooks/${CHS.placeId}.json: ${years.length} years, ${failed.length} failed checks`,
  );
  if (process.argv.includes("--rules")) {
    // Console only: dollars by rule and spend category, to check the mapping by hand.
    for (const y of years)
      if (Array.isArray(y.byCategory))
        for (const cat of y.byCategory)
          for (const s of cat.stateCategories)
            console.log(`${y.fiscalYear}\t${cat.category}\t${s.rule}\t${s.name}\t${s.amount}`);
  }
}

if (import.meta.url === `file://${process.argv[1]}`) await main();
