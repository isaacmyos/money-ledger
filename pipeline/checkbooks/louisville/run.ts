// Louisville checkbook: npx tsx pipeline/checkbooks/louisville/run.ts [--offline] [--review] [--rules]
// Reads Louisville Metro's "Expenditures Data For Fiscal Year <year>" tables on its open data
// portal (one per fiscal year, FY2015-FY2026), streams and sums the CSV downloads, checks each
// year against the table's own statistics query and Census city-government general expenditure,
// and writes data/checkbooks/2148003.json.
//
// Field meanings, checked against the values of every file (2026-12-14):
// - One row per distribution line of an invoice payment. The amount is DistributionAmt
//   (FY2015-FY2017) or extended_amount (FY2018 on): the item dictionaries call it the "dollar
//   amount paid to payee". InvoiceAmt / invoice_amount repeat the whole invoice on each of its
//   lines, and CheckAmt the whole check, so they are not summed.
// - The payee is Vendor_Name or payee ("Recipient of payment amount"), never empty; some new-system
//   names carry the remit-to address after " - Remit-To:", which is dropped. The paying agency is
//   Agency_Name or agency. The broad category is Category or expenditure_category (empty on almost
//   every line from FY2023), the spend category Sub_Category or spend_category, the budget type
//   Budget_Type ("Metro Government Operations" or "Metro Government Capital") or expenditure_type
//   ("Operating" or "Capital" from FY2023).
// - Fiscal_Year / fiscal_year is the table's year on every line. Payment dates: CheckDt
//   ("M/D/YYYY 4:00:00 AM" or "5:00:00 AM", midnight in Louisville written in UTC) and payment_date
//   ("YYYY-MM-DD", or "YYYY/MM/DD" in some tables). The former system's tables (FY2015-FY2017, FY2022) also hold payments made in
//   the months after June 30 for the year's invoices (the year-end close); the source assigns them
//   to the year, and so do we.
// - FY2015-FY2017: CheckVoidDt is 1/1/1900 (not voided) on every line. Negative lines (credits and
//   corrections) are netted. FY2017 holds a line of $224,850,025 and its reversal on the same
//   $14,995 invoice; they cancel.
// - Payroll is not in the tables (a few pay-like lines, under $0.5 million a year). No entity
//   type. From FY2020 the tables write "CONFIDENTIAL" in place of some payees (withheld: counted
//   with payments to individuals), and from FY2023 employees reimbursed are named "Employee:
//   <name>" (counted with payments to individuals as the source's own mark of a person). Other
//   people paid by Metro (refunds, assistance, loans) appear by name, and the name detector counts
//   them with payments to individuals.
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
import { parseCents, readableAgencyName } from "../lib/normalize.ts";
import { printHeldForReview, REPO_ROOT, runOptions, writeOutputs } from "../lib/output.ts";
import { buildPayees, classifyPayee } from "../lib/privacy.ts";
import { internalChecks, ratioChecks, sourceTotalCheck } from "../lib/reconcile.ts";
import { PRIVACY_RULES } from "../lib/rules-text.ts";
import { sourceFromManifest } from "../lib/sources.ts";
import { LOU_CATEGORY_RULES } from "./categories.ts";
import {
  LOU,
  LOU_ACFR_NOTE,
  LOU_MISSING_YEARS,
  LOU_PRIVACY,
  LOU_TABLES,
  amountField,
  itemPage,
  louCleanName,
  louPayeeTypes,
  table,
  type LouLayout,
} from "./config.ts";
import { fetchLouYear, saveManifest, yearDir, type LouYearFiles } from "./fetch.ts";

/** Largest share of a year's dollars allowed to fall to the "unmapped" rule. */
const MAX_UNMAPPED_SHARE = 0.001;

export const paymentsSourceId = (fy: number) => `louisville-expenditures-${fy}`;

/** Agency labels the two systems spell differently, and abbreviations. */
const AGENCY_NAMES: Readonly<Record<string, string>> = {
  "Public Works & Assets Department": "Public Works and Assets",
  "OMB Finance": "Office of Management and Budget, Finance",
  "Office of Management & Budget": "Office of Management and Budget",
  "Kentuckiana Works": "KentuckianaWorks",
};

export const agencyName = (raw: string): string => {
  const clean = raw.replace(/\s+/g, " ").trim();
  return AGENCY_NAMES[clean] ?? readableAgencyName(clean, new Set(["OMB", "EMS", "LMPD", "IT"]));
};

/** What a payee is, for the category rules only: person, government, organization or unknown. */
export function payeeKind(name: string): string {
  const cls = classifyPayee(louCleanName(name), louPayeeTypes(name), LOU_PRIVACY);
  if (cls.bucket === "individual") return "person";
  if (cls.bucket === "candidate")
    return cls.kind === "government" ? "government" : cls.verified ? "organization" : "unknown";
  return "unknown";
}

/** The calendar month ("2024-07") of a payment date as the tables write it. */
export function paymentMonth(text: string): string {
  const t = text.trim();
  // The former system: midnight in Louisville, written in UTC (4 AM in summer, 5 AM in winter).
  let m = /^(\d{1,2})\/(\d{1,2})\/(\d{4}) [45]:00:00 AM$/.exec(t);
  if (m) return `${m[3]}-${m[1]!.padStart(2, "0")}`;
  // The new layout: "2025-10-09" (some tables write "2023/01/13").
  m = /^(\d{4})([-/])(\d{2})\2(\d{2})$/.exec(t);
  if (m) return `${m[1]}-${m[3]}`;
  throw new Error(`Payment date not understood: "${text}"`);
}

/** One line of a year's table, with the fields the pipeline uses. */
export interface LouLine {
  fiscalYear: number;
  payee: string;
  agency: string;
  /** Broad category, or the budget type when the line has none. */
  code: string;
  /** Spend category. */
  name: string;
  budgetType: string;
  month: string;
  /** 0 for a line published with an empty amount. */
  cents: number;
  noAmount: boolean;
}

/** The fields read, by layout (the CSVs hold others too: invoice and check numbers, funds). */
const LEGACY_FIELDS = [
  "Fiscal_Year",
  "Budget_Type",
  "Agency_Name",
  "Category",
  "Sub_Category",
  "Vendor_Name",
  "DistributionAmt",
  "CheckDt",
  "CheckVoidDt",
];
const CURRENT_FIELDS = [
  "fiscal_year",
  "payee",
  "payment_date",
  "agency",
  "expenditure_type",
  "expenditure_category",
  "spend_category",
  "extended_amount",
];

/** The name shown for a line published without a spend category (a few lines from FY2023). */
export const NO_SPEND_CATEGORY = "(no spend category)";

const NOT_VOIDED = /^1\/1\/1900 [45]:00:00 AM$/;
const AMOUNT = /^-?\d+(\.\d{1,2})?$/;

/** Every line of a cached year file, streamed one record at a time. */
export async function* louLines(path: string, layout: LouLayout): AsyncGenerator<LouLine> {
  let checked = false;
  const legacy = layout === "legacy";
  for await (const r of csvFileRecords(path)) {
    if (!checked) {
      const have = new Set(Object.keys(r));
      const missing = (legacy ? LEGACY_FIELDS : CURRENT_FIELDS).filter((f) => !have.has(f));
      if (missing.length > 0) throw new Error(`${path}: missing ${missing.join(", ")}`);
      checked = true;
    }
    const amount = r[amountField(layout)]!.trim();
    if (amount !== "" && !AMOUNT.test(amount)) throw new Error(`${path}: amount "${amount}"`);
    if (legacy && !NOT_VOIDED.test(r["CheckVoidDt"]!.trim()))
      throw new Error(`${path}: a voided check (${r["CheckVoidDt"]})`);
    const category = (legacy ? r["Category"] : r["expenditure_category"])!.trim();
    const budgetType = (legacy ? r["Budget_Type"] : r["expenditure_type"])!.trim();
    yield {
      fiscalYear: Number.parseInt((legacy ? r["Fiscal_Year"] : r["fiscal_year"])!, 10),
      payee: (legacy ? r["Vendor_Name"] : r["payee"])!,
      agency: (legacy ? r["Agency_Name"] : r["agency"])!.replace(/\s+/g, " ").trim(),
      code: category !== "" ? category : budgetType,
      name:
        (legacy ? r["Sub_Category"] : r["spend_category"])!.replace(/\s+/g, " ").trim() ||
        NO_SPEND_CATEGORY,
      budgetType,
      month: paymentMonth((legacy ? r["CheckDt"] : r["payment_date"])!),
      cents: amount === "" ? 0 : parseCents(amount),
      noAmount: amount === "",
    };
  }
}

/** The year's sums, read from the cached CSV. */
export interface LouYearSums {
  lines: number;
  cents: number;
  /** By agency, category, spend category, budget type and payee. */
  ledger: Map<
    string,
    {
      agency: string;
      code: string;
      name: string;
      budgetType: string;
      payee: string;
      cents: number;
      lines: number;
    }
  >;
  payees: Map<string, number>;
  months: Map<string, number>;
  negativeLines: number;
  negativeCents: number;
  /** Lines published with an empty amount (counted as $0, as the table's own sum does). */
  noAmountLines: number;
  noAmountNames: Map<string, number>;
  /** Lines paid after the fiscal year ended (the year-end close). */
  afterYearLines: number;
  afterYearCents: number;
}

const SEP = "\u0000";

/** The last month of a fiscal year ("2025-06" for FY2025). */
const yearEnd = (fy: number) => `${fy}-06`;

export async function sumYear(files: LouYearFiles): Promise<LouYearSums> {
  const fy = files.fiscalYear;
  const sums: LouYearSums = {
    lines: 0,
    cents: 0,
    ledger: new Map(),
    payees: new Map(),
    months: new Map(),
    negativeLines: 0,
    negativeCents: 0,
    noAmountLines: 0,
    noAmountNames: new Map(),
    afterYearLines: 0,
    afterYearCents: 0,
  };
  for await (const l of louLines(files.csvPath, table(fy).layout)) {
    if (l.fiscalYear !== fy) throw new Error(`FY${fy}: a line with fiscal year ${l.fiscalYear}`);
    if (l.month < `${fy - 1}-07`) throw new Error(`FY${fy}: a line paid in ${l.month}`);
    sums.lines += 1;
    sums.cents += l.cents;
    if (l.noAmount) {
      sums.noAmountLines += 1;
      sums.noAmountNames.set(l.name, (sums.noAmountNames.get(l.name) ?? 0) + 1);
    }
    if (l.cents < 0) {
      sums.negativeLines += 1;
      sums.negativeCents += l.cents;
    }
    if (l.month > yearEnd(fy)) {
      sums.afterYearLines += 1;
      sums.afterYearCents += l.cents;
    }
    sums.payees.set(l.payee, (sums.payees.get(l.payee) ?? 0) + l.cents);
    sums.months.set(l.month, (sums.months.get(l.month) ?? 0) + l.cents);
    const key = [l.agency, l.code, l.name, l.budgetType, l.payee].join(SEP);
    const row = sums.ledger.get(key) ?? {
      agency: l.agency,
      code: l.code,
      name: l.name,
      budgetType: l.budgetType,
      payee: l.payee,
      cents: 0,
      lines: 0,
    };
    row.cents += l.cents;
    row.lines += 1;
    sums.ledger.set(key, row);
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
const monthName = (m: string) =>
  `${MONTH_NAMES[Number.parseInt(m.slice(5), 10) - 1]} ${m.slice(0, 4)}`;

/** Notes for single years, from the values of the tables. */
const YEAR_NOTES: Readonly<Record<number, string>> = {
  2017: "The table holds a line of $224,850,025 and its reversal, both on the same $14,995 invoice for police equipment; they cancel. It also holds a line of -$1,946,025 on a $1,395 invoice for recreation supplies, with no matching positive line; it is netted as published.",
  2022: "The FY2022 table, the last of the former financial system, also holds payments made from July to September 2022 (mostly for invoices dated before July 2022), as the source assigns them.",
  2023: "The FY2023 table, the first of the new financial system, holds payments made from October 2022 to June 2023: no line is dated July to September 2022. The FY2022 table holds $33.2 million of payments dated July to September 2022, mostly for invoices dated before July 2022; no other payments of those months are published. So FY2023 is lower than the years around it.",
};

export function buildYear(files: LouYearFiles, sums: LouYearSums): Built {
  const fy = files.fiscalYear;
  const totalCents = sums.cents;
  if (files.tableTotal.lines !== sums.lines)
    throw new Error(
      `FY${fy}: ${sums.lines} lines in the file, ${files.tableTotal.lines} in the table`,
    );

  const kinds = new Map<string, string>();
  const kindOf = (payee: string) => {
    let k = kinds.get(payee);
    if (k === undefined) kinds.set(payee, (k = payeeKind(payee)));
    return k;
  };
  const agencies: AgencyInput[] = [];
  const categories: CategoryInput[] = [];
  for (const r of sums.ledger.values()) {
    agencies.push({ name: r.agency, cents: r.cents, count: r.lines });
    const mapped = mapCategory(LOU_CATEGORY_RULES, {
      code: r.code,
      name: r.name,
      agency: agencyName(r.agency),
      program: `${r.budgetType}\t${louCleanName(r.payee)}`,
      payeeType: kindOf(r.payee),
    });
    categories.push({ code: r.code, name: r.name, ...mapped, cents: r.cents });
  }
  const unmapped = categories
    .filter((c) => c.rule === UNMAPPED_RULE)
    .reduce((s, c) => s + Math.abs(c.cents), 0);
  if (unmapped > MAX_UNMAPPED_SHARE * totalCents)
    throw new Error(
      `FY${fy}: ${(unmapped / totalCents).toFixed(4)} of dollars are in unmapped categories: ${[
        ...new Set(
          categories.filter((c) => c.rule === UNMAPPED_RULE).map((c) => `${c.code}/${c.name}`),
        ),
      ].join(", ")}`,
    );

  const payees = buildPayees(
    [...sums.payees.entries()].map(([name, cents]) => {
      const types = louPayeeTypes(name);
      return { name, cents, ...(types.length > 0 ? { stateType: types[0]! } : {}) };
    }),
    totalCents,
    LOU_PRIVACY,
    LOU.topPayees,
    louCleanName,
    // Who each agency paid, for the payee ledger: the ledger rows name both.
    [...sums.ledger.values()].map((r) => ({ name: r.payee, cents: r.cents, agency: r.agency })),
  );
  printHeldForReview(fy, payees.heldForReview);

  const receipt = (query: string, note?: string) => ({
    sourceId: paymentsSourceId(fy),
    query,
    ...(note ? { note } : {}),
  });
  const layout = table(fy).layout;
  const amount = amountField(layout);
  const f =
    layout === "legacy"
      ? {
          agency: "Agency_Name",
          cat: "Category and Sub_Category",
          payee: "Vendor_Name",
          date: "CheckDt",
        }
      : {
          agency: "agency",
          cat: "expenditure_category, spend_category and expenditure_type",
          payee: "payee",
          date: "payment_date",
        };
  const months = [...sums.months.keys()].sort();
  const notes: string[] = [
    `Counts are payment lines as published (${sums.lines.toLocaleString("en-US")} this year), not checks: a payment covering several invoices or accounts has a line for each.`,
    `${sums.negativeLines.toLocaleString("en-US")} lines are negative (credits and corrections), ${dollars(sums.negativeCents)} in all; they are netted in every figure.`,
    `Payment dates run from ${monthName(months[0]!)} to ${monthName(months.at(-1)!)}.`,
  ];
  if (sums.noAmountLines > 0) {
    const names = [...sums.noAmountNames.entries()]
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .map(([n]) => n);
    notes.push(
      `${sums.noAmountLines.toLocaleString("en-US")} lines are published with no amount (spend categories ${names.slice(0, 3).join(", ")}${names.length > 3 ? " and others" : ""}); they count as lines and add $0, as in the table's own sum.`,
    );
  }
  if (sums.afterYearLines > 0)
    notes.push(
      `${sums.afterYearLines.toLocaleString("en-US")} lines (${dollars(sums.afterYearCents)}) were paid after June 30, ${fy}, in the year-end close; the source assigns them to FY${fy}, and the months show them when they were paid.`,
    );
  const extra = YEAR_NOTES[fy];
  if (extra) notes.push(extra);
  const { year, redaction } = assembleYear({
    fiscalYear: fy,
    startMonth: LOU.fiscalYearStartMonth,
    kind: "City",
    complete: fy <= LOU.lastYear,
    precision: 1,
    totalCents,
    paymentCount: sums.lines,
    agencies,
    agencyName,
    categories,
    payees,
    monthly: [...sums.months.entries()].map(([month, cents]) => ({ month, cents })),
    receipts: {
      total: receipt(`${files.csvUrl}: every row, ${amount} summed`),
      byAgency: receipt(`${files.csvUrl}: rows summed by ${f.agency}`),
      byCategory: receipt(
        `${files.csvUrl}: rows summed by ${f.cat}`,
        "Categories are mapped by the rules in pipeline/checkbooks/louisville/categories.ts; grant-like spend categories are split by payee.",
      ),
      payees: receipt(`${files.csvUrl}: rows summed by ${f.payee}`),
      monthly: receipt(
        `${files.csvUrl}: rows summed by the month of ${f.date}`,
        "The month of the payment date.",
      ),
    },
    notes,
  });
  return { year, redaction };
}

async function main(): Promise<void> {
  checkRules(LOU_CATEGORY_RULES);
  const options = runOptions(LOU.code);
  const years: CheckbookYear[] = [];
  const redactions: ReturnType<typeof assembleYear>["redaction"][] = [];
  const reconciliation: CheckbookReconciliation[] = [];
  const sources: Source[] = [];
  for (let fy = LOU.firstYear; fy <= LOU.lastYear; fy++) {
    const files = await fetchLouYear(options, fy);
    if (!options.offline) await saveManifest(options.manifest);
    const sums = await sumYear(files);
    const built = buildYear(files, sums);
    years.push(built.year);
    redactions.push(built.redaction);
    reconciliation.push(...internalChecks(built.year, paymentsSourceId(fy)));
    const check = sourceTotalCheck(
      built.year,
      centsToDollars(files.tableTotal.cents),
      paymentsSourceId(fy),
    );
    const t = LOU_TABLES[fy]!;
    reconciliation.push({
      ...check,
      note: `${check.note} The feature service's own count and sum of ${amountField(t.layout)} for the same table (${files.tableTotal.lines.toLocaleString("en-US")} lines, the same count as the download), by its statistics query.`,
    });
    sources.push(
      sourceFromManifest(options.manifest, yearDir(fy), {
        id: paymentsSourceId(fy),
        name: "Louisville/Jefferson County Metro Government, Expenditures Data",
        dataset: `Louisville Metro open data portal, "Louisville Metro KY - Expenditures Data For Fiscal Year ${fy}" (Louisville Metro Management and Budget; ArcGIS item ${t.item}, table ${t.service}/FeatureServer/0), CSV download, every line summed; the table's own count and sum of ${amountField(t.layout)} from its statistics query (${files.totalUrl}); item page ${itemPage(fy)}`,
        url: files.csvUrl,
        coversYear: fy,
        terms: LOU.terms,
      }),
    );
    console.log(
      `FY${fy}: $${built.year.total.toLocaleString("en-US")} from ${sums.lines.toLocaleString("en-US")} lines`,
    );
  }

  const census = censusStateSpending(REPO_ROOT, LOU.placeId, "city_government");
  reconciliation.push(
    ...ratioChecks("census_ratio", years, census, {
      low: CENSUS_BAND.min,
      high: CENSUS_BAND.max,
      maxDrift: CENSUS_MAX_DRIFT,
      explanation: CENSUS_JUSTIFICATION,
      explainedYears: CENSUS_EXPLAINED,
    }),
  );

  const file: CheckbookFile = {
    schemaVersion: 1,
    placeId: LOU.placeId,
    state: LOU.state,
    name: LOU.name,
    fiscalYearStartMonth: LOU.fiscalYearStartMonth,
    basis: `Every line of Louisville Metro's "Expenditures Data For Fiscal Year" tables on its open data portal (one ArcGIS feature service per fiscal year), as CSV downloads, FY${LOU.firstYear}-FY${LOU.lastYear}.`,
    coverage: {
      firstYear: LOU.firstYear,
      lastYear: LOU.lastYear,
      latestCompleteYear: LOU.lastYear,
      missingYears: LOU_MISSING_YEARS,
      scope: {
        includes: [
          'Payments Louisville/Jefferson County Metro Government made to vendors and others, as published in its yearly expenditures tables ("all expenditures by agency", with the payee and the dollar amount paid), by fiscal year (July to June), FY2015-FY2026.',
          "Operating and capital budget payments of every Metro agency, with their contractors, external agency contracts (nonprofits and public bodies that run Metro-funded programs), housing and economic development loans and incentives, and assistance paid for residents to landlords and utilities.",
          "In the former financial system's tables (FY2015-FY2017 and FY2022), payments made after June 30 for the year's invoices, as the source assigns them.",
        ],
        excludes: [
          "Payroll: salaries and wages of Metro employees, and the pension and health contributions paid with them, are not in the tables (pay-like lines total under $0.5 million a year).",
          "Debt service: bond principal and interest do not appear in the tables, apart from a few lines and lease-purchase payments.",
          "Payments dated July to September 2022, apart from the $33.2 million the FY2022 table holds (mostly for invoices dated before July 2022): the FY2023 table, the first of the new financial system, starts in October 2022.",
          "FY2027 (July 2026 onward), which is still in progress, and FY2008-FY2014, which the portal also publishes but which are outside this file's years.",
          "Names of people paid refunds, assistance, reimbursements and loans: they are counted only as payments to individuals.",
        ],
      },
      censusRatioBand: {
        min: CENSUS_BAND.min,
        max: CENSUS_BAND.max,
        justification: `${CENSUS_JUSTIFICATION} This is the band set in pipeline/checkbooks/louisville/run.ts.`,
        ...(CENSUS_EXCEPTIONS.length > 0 ? { exceptions: CENSUS_EXCEPTIONS } : {}),
      },
    },
    years,
    redactionLog: { rules: PRIVACY_RULES, years: redactions },
    reconciliation,
    notes: [
      "Louisville Metro's fiscal year runs from July 1 to June 30 and is named for the year it ends. Each fiscal year is one table on the open data portal, published by Louisville Metro Management and Budget; its fiscal year column holds that year on every line.",
      "FY2015-FY2017 come from tables of the former financial system (Vendor_Name, Agency_Name, Category, Sub_Category, DistributionAmt); FY2018-FY2022 from the same system in a new layout (payee, agency, expenditure_category, spend_category, extended_amount); FY2023-FY2026 from the new financial system, which leaves the broad category empty and names only the spend category and the budget type (Operating or Capital). Categories are mapped by the spend category's name, so the same purchase maps the same way in both systems.",
      "Each line is one distribution of an invoice payment: the amount charged to one spend category, agency and fund. The amount summed is the line's own amount (DistributionAmt or extended_amount), not the invoice or check amount repeated on each line.",
      "Payroll is not in the tables, nor are bond principal and interest (apart from a few lines and lease-purchase payments); so the checkbook is about a fifth of Census general expenditure.",
      'The tables have no entity type. From FY2020 some payees are written "CONFIDENTIAL" (withheld by Metro), and from FY2023 employees reimbursed for expenses are named "Employee: <name>"; both are counted only in payments to individuals. Other people paid by Metro appear by name in the source, and are counted only in payments to individuals.',
      "The name detector errs toward privacy: some organizations are counted with payments to individuals, among them the Belle of Louisville (its operator is paid about $4.7 million over FY2015-FY2026; 'Belle' reads as a given name), housing developments whose names end in a Roman numeral ('Beecher IV', read as a generation suffix), law and design firms organized as PLLCs or PSCs named for their partners, and companies named for a person ('Julius Schnurr & Sons'). A change to the shared detector is requested (docs/checkbooks-requests.md).",
      LOU_ACFR_NOTE,
      "Amounts are dollars and cents, summed exactly; negative lines are netted.",
    ],
  };
  await writeOutputs(LOU.code, file, sources, options.manifest);
  const failed = reconciliation.filter((r) => r.status === "fail");
  console.log(
    `Wrote data/checkbooks/${LOU.placeId}.json: ${years.length} years, ${failed.length} failed checks`,
  );
  if (process.argv.includes("--rules")) {
    // Console only: dollars by rule and category, to check the mapping by hand.
    for (const y of years)
      if (Array.isArray(y.byCategory))
        for (const cat of y.byCategory)
          for (const s of cat.stateCategories)
            console.log(
              `${y.fiscalYear}\t${cat.category}\t${s.rule}\t${s.code}\t${s.name}\t${s.amount}`,
            );
  }
}

const CENSUS_BAND = { min: 0.1, max: 0.3 } as const;
const CENSUS_MAX_DRIFT = 0.1;
const CENSUS_JUSTIFICATION =
  "Census city-government general expenditure counts Louisville Metro's payroll (most of its operating spending, with the police, fire and EMS, corrections and public works staff of a consolidated city-county), pension and health contributions, and bond interest, none of which is in these tables; the tables hold vendor, contract, grant and loan payments only. So the checkbook sits far below Census: observed FY2015-FY2024 about 0.12-0.25.";
const CENSUS_EXPLAINED: Readonly<Record<number, string>> = {};
const CENSUS_EXCEPTIONS: { fiscalYear: number; ratio: number; reason: string }[] = [];

if (import.meta.url === `file://${process.argv[1]}`) await main();
