// Baltimore checkbook: npx tsx pipeline/checkbooks/baltimore/run.ts [--offline] [--review] [--rules]
// Reads Open Baltimore's "Open Checkbook FY2022 Through Present" table (one CSV download of every
// row), sums each fiscal year from FY2023 to FY2026, checks each year against the table's own
// statistics query, Census city-government general expenditure and the City's ACFR, and writes
// data/checkbooks/2404000.json.
//
// Field meanings, checked against the values of every row (December 14, 2026):
// - One row per supplier invoice paid: Check_Number (a check number, or "EFT-<id>-<date>" for an
//   electronic payment), Payment_Date, Supplier_Name, Supplier_Invoice_Number, Payment_Amount (the
//   whole payment, repeated on each of its rows, so it is not summed) and Payment_Amount_split
//   (the invoice's part of the payment: the amount summed). Category is "Supplier Payment" on
//   every row.
// - Payment_Date is midnight in Baltimore written in UTC ("10/16/2026 4:00:00 AM", 4 or 5 AM on
//   every row), so its calendar date is the payment's date. The fiscal year is the payment date's
//   (July to June); the table has no fiscal year column.
// - The paying agency is Agency (with Agency_Code), the fund Fund and Fund_Description, the spend
//   category Spend_Category ("SC630326") and Spend_Category_Description; some descriptions carry
//   literal quotes ('"Gas, Electric, and Steam"'), which are dropped. About 2,200 to 3,100 rows a
//   year have no agency, fund or cost center (utilities, professional services, collections passed
//   on); they are shown as "Agency not recorded".
// - Supplier_Name is never empty. The table has no entity type and no withheld-name label:
//   "SUPPLIER NAME: A person or company billing the City" (the item's glossary), so people are
//   named in the source, and the name detector counts them only with payments to individuals.
// - Negative rows (3,769 in all, about -$5 million) are credits and corrections; they are netted.
// - 27 groups of rows repeat the same check, invoice, amount, cost center and spend category; each
//   was loaded from a different daily file, and invoice numbers that a spreadsheet shortened
//   ("2.022E+11") make some look alike. They are kept, as the table's own sums keep them.
import type {
  CheckbookFile,
  CheckbookReconciliation,
  CheckbookYear,
} from "../../../schema/checkbook.ts";
import type { Source } from "../../../schema/types.ts";
import { centsToDollars } from "../lib/apportion.ts";
import { assembleYear, type AgencyInput, type CategoryInput } from "../lib/assemble.ts";
import { censusStateSpending } from "../lib/census.ts";
import { checkRules, mapCategory, UNMAPPED_RULE } from "../lib/category-map.ts";
import { csvFileRecords } from "../lib/csv-stream.ts";
import { parseCents } from "../lib/normalize.ts";
import { printHeldForReview, REPO_ROOT, runOptions, writeOutputs } from "../lib/output.ts";
import { buildPayees, classifyPayee } from "../lib/privacy.ts";
import { internalChecks, ratioChecks, sourceTotalCheck } from "../lib/reconcile.ts";
import { PRIVACY_RULES } from "../lib/rules-text.ts";
import { sourceFromManifest } from "../lib/sources.ts";
import { BAL_CATEGORY_RULES } from "./categories.ts";
import {
  BAL,
  BAL_ACFR,
  BAL_FIRST_PAYMENT,
  BAL_MISSING_YEARS,
  BAL_PRIVACY,
  balCleanName,
  csvUrl,
  itemPage,
  totalUrl,
} from "./config.ts";
import {
  acfrRelPath,
  csvRelPath,
  fetchAcfr,
  fetchCsv,
  fetchYearTotal,
  saveManifest,
  totalRelPath,
  type TableTotal,
} from "./fetch.ts";

/** Largest share of a year's dollars allowed to fall to the "unmapped" rule. */
const MAX_UNMAPPED_SHARE = 0.001;

export const paymentsSourceId = (fy: number) => `baltimore-open-checkbook-${fy}`;
export const totalSourceId = (fy: number) => `baltimore-open-checkbook-total-${fy}`;

/** The name shown for rows published without an agency. */
export const NO_AGENCY = "Agency not recorded";

/** The table's text with the literal quotes some values carry, and single spaces. */
export const cleanText = (raw: string): string =>
  raw
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^"+|"+$/g, "")
    .trim();

export const agencyName = (raw: string): string => cleanText(raw) || NO_AGENCY;

/** What a payee is, for the category rules only: person, government, organization or unknown. */
export function payeeKind(name: string): string {
  const cls = classifyPayee(balCleanName(name), [], BAL_PRIVACY);
  if (cls.bucket === "individual") return "person";
  if (cls.bucket === "candidate")
    return cls.kind === "government" ? "government" : cls.verified ? "organization" : "unknown";
  return "unknown";
}

const DATE = /^(\d{1,2})\/(\d{1,2})\/(\d{4}) ([45]):00:00 AM$/;

/** The payment's date ("2026-10-16") from the table's "10/16/2026 4:00:00 AM". */
export function paymentDate(text: string): string {
  const m = DATE.exec(text.trim());
  if (!m) throw new Error(`Payment date not understood: "${text}"`);
  return `${m[3]}-${m[1]!.padStart(2, "0")}-${m[2]!.padStart(2, "0")}`;
}

/** The fiscal year (July to June, named for the year it ends) of an ISO date. */
export const fiscalYearOf = (date: string): number =>
  Number(date.slice(0, 4)) + (Number(date.slice(5, 7)) >= 7 ? 1 : 0);

/** One row of the table, with the fields the pipeline uses. */
export interface BalLine {
  date: string;
  payee: string;
  agency: string;
  fund: string;
  code: string;
  name: string;
  cents: number;
}

const FIELDS = [
  "Category",
  "Payment_Date",
  "Supplier_Name",
  "Payment_Amount_split",
  "Agency",
  "Fund_Description",
  "Spend_Category",
  "Spend_Category_Description",
];
const AMOUNT = /^-?\d+(\.\d{1,2})?$/;

/** Every row of the cached CSV, streamed one record at a time. */
export async function* balLines(path: string): AsyncGenerator<BalLine> {
  let checked = false;
  for await (const r of csvFileRecords(path)) {
    if (!checked) {
      const have = new Set(Object.keys(r));
      const missing = FIELDS.filter((f) => !have.has(f));
      if (missing.length > 0) throw new Error(`${path}: missing ${missing.join(", ")}`);
      checked = true;
    }
    if (r["Category"] !== "Supplier Payment")
      throw new Error(`${path}: a row of category "${r["Category"]}"`);
    const amount = r["Payment_Amount_split"]!.trim();
    if (!AMOUNT.test(amount)) throw new Error(`${path}: amount "${amount}"`);
    const code = r["Spend_Category"]!.trim();
    if (code === "") throw new Error(`${path}: a row without a spend category`);
    yield {
      date: paymentDate(r["Payment_Date"]!),
      payee: r["Supplier_Name"]!,
      agency: cleanText(r["Agency"]!),
      fund: cleanText(r["Fund_Description"]!),
      code,
      name: cleanText(r["Spend_Category_Description"]!),
      cents: parseCents(amount),
    };
  }
}

/** One fiscal year's sums, read from the cached CSV. */
export interface BalYearSums {
  fiscalYear: number;
  lines: number;
  cents: number;
  /** By agency, spend category, fund and payee. */
  ledger: Map<
    string,
    {
      agency: string;
      code: string;
      name: string;
      fund: string;
      payee: string;
      cents: number;
      lines: number;
    }
  >;
  payees: Map<string, number>;
  months: Map<string, number>;
  firstDate: string;
  lastDate: string;
  negativeLines: number;
  negativeCents: number;
  noAgencyLines: number;
  noAgencyCents: number;
}

/** Rows dated after the last year used (FY2027, in progress), counted but not used. */
export interface BalSums {
  years: Map<number, BalYearSums>;
  laterLines: number;
  laterCents: number;
  firstDate: string;
}

const SEP = "\u0000";

export async function sumTable(path: string): Promise<BalSums> {
  const sums: BalSums = { years: new Map(), laterLines: 0, laterCents: 0, firstDate: "9999" };
  for await (const l of balLines(path)) {
    const fy = fiscalYearOf(l.date);
    if (l.date < sums.firstDate) sums.firstDate = l.date;
    if (fy < BAL.firstYear) throw new Error(`A row paid ${l.date}, before FY${BAL.firstYear}`);
    if (fy > BAL.lastYear) {
      sums.laterLines += 1;
      sums.laterCents += l.cents;
      continue;
    }
    let y = sums.years.get(fy);
    if (!y) {
      y = {
        fiscalYear: fy,
        lines: 0,
        cents: 0,
        ledger: new Map(),
        payees: new Map(),
        months: new Map(),
        firstDate: l.date,
        lastDate: l.date,
        negativeLines: 0,
        negativeCents: 0,
        noAgencyLines: 0,
        noAgencyCents: 0,
      };
      sums.years.set(fy, y);
    }
    y.lines += 1;
    y.cents += l.cents;
    if (l.date < y.firstDate) y.firstDate = l.date;
    if (l.date > y.lastDate) y.lastDate = l.date;
    if (l.cents < 0) {
      y.negativeLines += 1;
      y.negativeCents += l.cents;
    }
    if (l.agency === "") {
      y.noAgencyLines += 1;
      y.noAgencyCents += l.cents;
    }
    const month = l.date.slice(0, 7);
    y.payees.set(l.payee, (y.payees.get(l.payee) ?? 0) + l.cents);
    y.months.set(month, (y.months.get(month) ?? 0) + l.cents);
    const key = [l.agency, l.code, l.name, l.fund, l.payee].join(SEP);
    const row = y.ledger.get(key) ?? {
      agency: l.agency,
      code: l.code,
      name: l.name,
      fund: l.fund,
      payee: l.payee,
      cents: 0,
      lines: 0,
    };
    row.cents += l.cents;
    row.lines += 1;
    y.ledger.set(key, row);
  }
  return sums;
}

interface Built {
  year: CheckbookYear;
  redaction: ReturnType<typeof assembleYear>["redaction"];
}

const dollars = (cents: number) =>
  `${cents < 0 ? "-" : ""}$${Math.abs(Math.round(cents / 100)).toLocaleString("en-US")}`;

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
/** "August 10, 2022" for "2022-08-10". */
export const dateInWords = (d: string) =>
  `${MONTH_NAMES[Number(d.slice(5, 7)) - 1]} ${Number(d.slice(8, 10))}, ${d.slice(0, 4)}`;

/** Notes for single years. */
const YEAR_NOTES: Readonly<Record<number, string>> = {
  2023: `The table starts with payments of ${BAL_FIRST_PAYMENT.words}, after the City moved its finances to Workday; payments of ${BAL_FIRST_PAYMENT.missing} are not published, so FY2023 holds about ten and a half months and is lower than the years after it.`,
};

export function buildYear(y: BalYearSums, total: TableTotal): Built {
  const fy = y.fiscalYear;
  if (total.lines !== y.lines)
    throw new Error(`FY${fy}: ${y.lines} rows in the file, ${total.lines} in the table`);

  const kinds = new Map<string, string>();
  const kindOf = (payee: string) => {
    let k = kinds.get(payee);
    if (k === undefined) kinds.set(payee, (k = payeeKind(payee)));
    return k;
  };
  const agencies: AgencyInput[] = [];
  const categories: CategoryInput[] = [];
  for (const r of y.ledger.values()) {
    agencies.push({ name: r.agency || NO_AGENCY, cents: r.cents, count: r.lines });
    const mapped = mapCategory(BAL_CATEGORY_RULES, {
      code: r.code,
      name: r.name,
      agency: r.agency,
      program: `${r.code}\t${r.fund}\t${balCleanName(r.payee)}`,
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
    BAL_PRIVACY,
    BAL.topPayees,
    balCleanName,
    // Who each agency paid, for the payee ledger: the ledger rows name both.
    [...y.ledger.values()].map((r) => ({
      name: r.payee,
      cents: r.cents,
      agency: r.agency || NO_AGENCY,
    })),
  );
  printHeldForReview(fy, payees.heldForReview);

  const receipt = (query: string, note?: string) => ({
    sourceId: paymentsSourceId(fy),
    query,
    ...(note ? { note } : {}),
  });
  const rows = `${csvUrl}: rows with Payment_Date from July 1, ${fy - 1} to June 30, ${fy}`;
  const notes: string[] = [
    `Counts are rows as published (${y.lines.toLocaleString("en-US")} this year), one for each supplier invoice paid, not checks: a check covering several invoices or accounts has a row for each.`,
    `${y.negativeLines.toLocaleString("en-US")} rows are negative (credits and corrections), ${dollars(y.negativeCents)} in all; they are netted in every figure.`,
    `Payment dates run from ${dateInWords(y.firstDate)} to ${dateInWords(y.lastDate)}.`,
    `${y.noAgencyLines.toLocaleString("en-US")} rows (${dollars(y.noAgencyCents)}) name no agency, fund or cost center in the source; they are listed as "${NO_AGENCY}".`,
  ];
  const extra = YEAR_NOTES[fy];
  if (extra) notes.push(extra);
  const { year, redaction } = assembleYear({
    fiscalYear: fy,
    startMonth: BAL.fiscalYearStartMonth,
    kind: "City",
    complete: true,
    precision: 1,
    totalCents: y.cents,
    paymentCount: y.lines,
    agencies,
    agencyName,
    categories,
    payees,
    monthly: [...y.months.entries()].map(([month, cents]) => ({ month, cents })),
    receipts: {
      total: receipt(`${rows}, Payment_Amount_split summed`),
      byAgency: receipt(`${rows}, Payment_Amount_split summed by Agency`),
      byCategory: receipt(
        `${rows}, Payment_Amount_split summed by Spend_Category and Spend_Category_Description`,
        "Categories are mapped by the rules in pipeline/checkbooks/baltimore/categories.ts; grant codes and some agencies' payments to sub-contractors are split by payee.",
      ),
      payees: receipt(`${rows}, Payment_Amount_split summed by Supplier_Name`),
      monthly: receipt(
        `${rows}, Payment_Amount_split summed by the month of Payment_Date`,
        "The month of the payment date.",
      ),
    },
    notes,
  });
  return { year, redaction };
}

async function main(): Promise<void> {
  checkRules(BAL_CATEGORY_RULES);
  const options = runOptions(BAL.code);
  const csvPath = await fetchCsv(options);
  if (!options.offline) await saveManifest(options.manifest);
  const sums = await sumTable(csvPath);
  if (sums.firstDate !== BAL_FIRST_PAYMENT.date)
    throw new Error(`The table starts on ${sums.firstDate}, not ${BAL_FIRST_PAYMENT.date}`);

  const years: CheckbookYear[] = [];
  const redactions: ReturnType<typeof assembleYear>["redaction"][] = [];
  const reconciliation: CheckbookReconciliation[] = [];
  const sources: Source[] = [];
  for (let fy = BAL.firstYear; fy <= BAL.lastYear; fy++) {
    const y = sums.years.get(fy);
    if (!y) throw new Error(`FY${fy}: no rows`);
    const total = await fetchYearTotal(options, fy);
    if (!options.offline) await saveManifest(options.manifest);
    const built = buildYear(y, total);
    years.push(built.year);
    redactions.push(built.redaction);
    reconciliation.push(...internalChecks(built.year, paymentsSourceId(fy)));
    const check = sourceTotalCheck(built.year, centsToDollars(total.cents), totalSourceId(fy));
    reconciliation.push({
      ...check,
      note: `${check.note} The feature service's own count and sum of Payment_Amount_split for the payments dated in the year (${total.lines.toLocaleString("en-US")} rows, the same count as the download), by its statistics query.`,
    });
    sources.push(
      sourceFromManifest(options.manifest, csvRelPath, {
        id: paymentsSourceId(fy),
        name: "City of Baltimore, Open Checkbook",
        dataset: `Open Baltimore, "Open Checkbook FY2022 Through Present" (ArcGIS item ${BAL.item}, table OpenCheckbookFY2022_Through_Present/FeatureServer/0), CSV download of every row, rows with Payment_Date in FY${fy} (July 1, ${fy - 1} to June 30, ${fy}) summed; item page ${itemPage}`,
        url: csvUrl,
        coversYear: fy,
        terms: BAL.terms,
      }),
      sourceFromManifest(options.manifest, totalRelPath(fy), {
        id: totalSourceId(fy),
        name: "City of Baltimore, Open Checkbook",
        dataset: `Open Baltimore, "Open Checkbook FY2022 Through Present" (ArcGIS item ${BAL.item}), the feature service's own count and sum of Payment_Amount_split for payments dated July 1, ${fy - 1} to June 30, ${fy}, by its statistics query`,
        url: totalUrl(fy),
        coversYear: fy,
        terms: BAL.terms,
      }),
    );
    console.log(
      `FY${fy}: $${built.year.total.toLocaleString("en-US")} from ${y.lines.toLocaleString("en-US")} rows`,
    );
  }

  await fetchAcfr(options);
  if (!options.offline) await saveManifest(options.manifest);
  const acfr = new Map<number, { amount: number; sourceId: string }>();
  for (const [key, thousands] of Object.entries(BAL_ACFR.totalExpendituresThousands))
    acfr.set(Number(key), { amount: thousands * 1000, sourceId: BAL_ACFR.id });
  sources.push(
    sourceFromManifest(options.manifest, acfrRelPath, {
      id: BAL_ACFR.id,
      name: "City of Baltimore, Annual Comprehensive Financial Report",
      dataset: `${BAL_ACFR.title}, ${BAL_ACFR.table}, FY${BAL_ACFR.years[0]}-FY${BAL_ACFR.years[1]}, in thousands: ${Object.entries(
        BAL_ACFR.totalExpendituresThousands,
      )
        .map(([fy, t]) => `FY${fy} $${t.toLocaleString("en-US")}`)
        .join(", ")}`,
      url: BAL_ACFR.url,
      coversYear: 2025,
      terms: `Public record (City of Baltimore, Department of Finance, linked from ${BAL_ACFR.pageUrl})`,
    }),
  );

  const census = censusStateSpending(REPO_ROOT, BAL.placeId, "city_government");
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
    placeId: BAL.placeId,
    state: BAL.state,
    name: BAL.name,
    fiscalYearStartMonth: BAL.fiscalYearStartMonth,
    basis: `Every row of Open Baltimore's "Open Checkbook FY2022 Through Present" table (ArcGIS item ${BAL.item}), as one CSV download, summed by payment date into fiscal years FY${BAL.firstYear}-FY${BAL.lastYear}.`,
    coverage: {
      firstYear: BAL.firstYear,
      lastYear: BAL.lastYear,
      latestCompleteYear: BAL.lastYear,
      missingYears: BAL_MISSING_YEARS,
      scope: {
        includes: [
          `Payments the City of Baltimore made to suppliers through its Workday financial system, one row per invoice paid, by payment date and fiscal year (July to June), from ${BAL_FIRST_PAYMENT.words} to June 30, 2026.`,
          "Payments of every City agency and fund: the General Fund, the water, wastewater and stormwater utilities and their capital project funds, federal, state and American Rescue Plan Act grant funds, and internal service funds (fleet, buildings, risk management).",
          "Grants and contracts with nonprofits and public bodies that run City-funded programs, housing and community development payments, and payments to Baltimore City Public Schools recorded in the checkbook.",
          "Money that passes through the City's books: the State's share of property taxes, hotel tax and district surcharges collected for others, and amounts withheld from employees' pay and passed on to the Fire and Police Employees' Retirement System, unions and insurers.",
        ],
        excludes: [
          "Payroll: salaries and wages of City employees are not in the table, which holds supplier payments only.",
          `Payments of July 1, 2021 to ${BAL_FIRST_PAYMENT.missing.replace("July 1 to ", "")}: the table starts on ${BAL_FIRST_PAYMENT.words}, so FY2022 is missing and FY2023 lacks its first forty days.`,
          "FY2020 and FY2021, which Open Baltimore publishes as general-ledger expense entries of the former financial system rather than payments, and fiscal years before FY2020, for which no checkbook is published.",
          "FY2027 (July 2026 onward), which is still in progress.",
          "Names of people paid by the City (jurors, claimants, contractors who are people, recipients of assistance): they are counted only as payments to individuals.",
        ],
      },
      censusRatioBand: {
        min: CENSUS_BAND.min,
        max: CENSUS_BAND.max,
        justification: `${CENSUS_JUSTIFICATION} This is the band set in pipeline/checkbooks/baltimore/run.ts.`,
      },
    },
    years,
    redactionLog: { rules: PRIVACY_RULES, years: redactions },
    reconciliation,
    notes: [
      "Baltimore's fiscal year runs from July 1 to June 30 and is named for the year it ends. The table has no fiscal year column: each payment is placed in the fiscal year of its payment date.",
      `The table is the City's Open Checkbook from its Workday financial system, updated daily; the copy used was downloaded on December 14, 2026 (exported by the portal on December 13, 2026). Payments dated after June 30, 2026 (${sums.laterLines.toLocaleString("en-US")} rows, ${dollars(sums.laterCents)}) belong to FY2027, which is in progress, and are not used.`,
      "Each row is one supplier invoice paid. The amount summed is Payment_Amount_split, the invoice's part of the payment; Payment_Amount repeats the whole check on each of its rows and is not summed.",
      "Payroll is not in the table, and the City's contributions for pensions and health benefits are mostly paid with payroll; the checkbook is about a third of Census general expenditure and about half of the governmental funds' expenditures in the City's ACFR.",
      "Some codes record money passing through the City's books rather than purchases: the State's share of property taxes, sent to the Comptroller of the Treasury ($41-61 million a year), hotel tax and special benefit district surcharges collected for others, and amounts withheld from pay and passed on (the largest, employee contributions to the Fire and Police Employees' Retirement System, $24-35 million a year). They are in the totals; the categories say what they are.",
      "Payments to sub-contractors by the Health Department, the Office of Homeless Services, the American Rescue Plan Act office and other program offices pay the nonprofits and public bodies that run their programs, so they are counted as grants by payee, as the City's grant codes are; other agencies' sub-contractors (traffic cameras, transit) are counted as contractors.",
      "The table has no entity type and no withheld-name label; its glossary says a supplier is 'a person or company billing the City'. People paid by the City appear by name in the source; they are counted only in payments to individuals, and the name detector errs toward privacy, so some companies named for a person are counted there too.",
      "Amounts are dollars and cents, summed exactly; negative rows are netted.",
    ],
  };
  await writeOutputs(BAL.code, file, sources, options.manifest);
  const failed = reconciliation.filter((r) => r.status === "fail");
  console.log(
    `Wrote data/checkbooks/${BAL.placeId}.json: ${years.length} years, ${failed.length} failed checks`,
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

const CENSUS_BAND = { min: 0.2, max: 0.5 } as const;
const CENSUS_MAX_DRIFT = 0.1;
const CENSUS_JUSTIFICATION =
  "Census city-government general expenditure counts the City's payroll and the pension and health contributions paid with it, bond interest, and Baltimore City Public Schools, a school system Census counts with the City's government, none of which is in the supplier payments (the City's own payments for education, $417-423 million a year in FY2024-FY2025 in the ACFR's governmental funds, appear in the checkbook as at most $18.2 million a year paid to Baltimore City Public Schools). The checkbook holds money Census leaves out of general expenditure: the water utility's purchases (Census counts water supply as utility spending), taxes and surcharges collected for others, and amounts withheld from pay and passed on. Payroll and the schools are much the larger, so the checkbook sits at about a third of Census.";
const CENSUS_EXPLAINED: Readonly<Record<number, string>> = {};

const ACFR_BAND = { min: 0.35, max: 0.75 } as const;
const ACFR_MAX_DRIFT = 0.15;
const ACFR_JUSTIFICATION =
  "Expected gap: the governmental funds' expenditures in the City's ACFR hold payroll and benefits (police, fire and general government), debt service and the City's payments for education ($417-423 million a year in FY2024-FY2025), which are mostly not supplier payments; the checkbook holds the water, wastewater and stormwater utilities' operating and capital payments, which are in the enterprise funds, outside the governmental funds, and money passed through to others. Payroll is the larger, so the checkbook sits at about half of the governmental funds.";
const ACFR_EXPLAINED: Readonly<Record<number, string>> = {};

if (import.meta.url === `file://${process.argv[1]}`) await main();
