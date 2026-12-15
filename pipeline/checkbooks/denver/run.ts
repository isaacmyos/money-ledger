// Denver checkbook: npx tsx pipeline/checkbooks/denver/run.ts [--offline] [--review] [--rules]
// Reads the City and County of Denver's Checkbook tables on Denver Open Data (one per calendar
// year, 2018 to the latest complete year), streams and sums the CSV downloads, checks each year
// against the table's own statistics query, Census city-government general expenditure and the
// audited governmental-funds expenditures, and writes data/checkbooks/0820000.json.
//
// Field meanings, checked against the values of every file (2026-12-12):
// - One row per line of a payment (PaymentId), with RowId unique in every file. Payee is the
//   vendor's name (never empty), City and State its address, ProgramArea the City's service area
//   and Department the paying department or agency (cut to 40 characters, e.g. "Denver Department
//   of Public Health and E"), FundingSourceDescription the fund, ExpenseCategory and
//   ExpenseSubCategory the City's expense category names (cut to 30 characters), Amount dollars and
//   cents. Year is the calendar year of the table in every row.
// - PaymentDate is "M/D/YYYY 12:00:00 AM" in 2018 and 2020-2023 and "YYYY/MM/DD 06:00:00+00" (or
//   07:00, midnight in Denver) in 2024; every date falls in the table's year. The 2019 table has no
//   dates: every PaymentDate is "00:00.0", in the download and in the service alike.
// - 1,300-2,200 lines a year are negative (credits and corrections); they are netted.
// - Payroll is not in the tables; amounts withheld from pay and passed on (pension contributions,
//   health plans) are, under "Payroll Liabilities". Bond principal and interest do not appear,
//   apart from lease-purchase payments.
// - The City says confidential payments are left out, and personal data is removed. No entity type
//   and no redaction label: people paid by the City (refunds, claims, reimbursements) appear by
//   name, and the name detector counts them with payments to individuals.
import type {
  CheckbookFile,
  CheckbookReconciliation,
  CheckbookYear,
} from "../../../schema/checkbook.ts";
import type { Source } from "../../../schema/types.ts";
import { join } from "node:path";
import { writeJsonIfChanged } from "../../lib/json.ts";
import { sortedManifest } from "../../lib/manifest.ts";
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
import { DEN_CATEGORY_RULES } from "./categories.ts";
import {
  DEN,
  DEN_ACFR,
  DEN_AGENCY_NAMES,
  DEN_MISSING_YEARS,
  DEN_PARTIAL,
  DEN_PRIVACY,
  DEN_TABLES,
  denCleanName,
  itemPage,
} from "./config.ts";
import { acfrRelPath, fetchAcfr, fetchDenYear, yearDir, type DenYearFiles } from "./fetch.ts";

/** Largest share of a year's dollars allowed to fall to the "unmapped" rule. */
const MAX_UNMAPPED_SHARE = 0.001;

export const paymentsSourceId = (fy: number) => `denver-checkbook-${fy}`;
export const ACFR_SOURCE = "denver-acfr-2025";

/** Years whose table has no payment dates. */
export const UNDATED_YEARS: ReadonlySet<number> = new Set([2019]);

export const agencyName = (raw: string): string => {
  const clean = raw.replace(/\s+/g, " ").trim();
  return DEN_AGENCY_NAMES[clean] ?? readableAgencyName(clean, new Set(["DOTI", "HOST"]));
};

/** What a payee is, for the category rules only: person, government, organization or unknown. */
export function payeeKind(name: string): string {
  const cls = classifyPayee(denCleanName(name), [], DEN_PRIVACY);
  if (cls.bucket === "individual") return "person";
  if (cls.bucket === "candidate")
    return cls.kind === "government" ? "government" : cls.verified ? "organization" : "unknown";
  return "unknown";
}

/**
 * The calendar month ("2024-07") of a PaymentDate, or null for the 2019 table's "00:00.0".
 * 2024's dates are midnight in Denver written in UTC (06:00 or 07:00), so the date is the day.
 */
export function paymentMonth(text: string): string | null {
  const t = text.trim();
  let m = /^(\d{1,2})\/(\d{1,2})\/(\d{4}) 12:00:00 AM$/.exec(t);
  if (m) return `${m[3]}-${m[1]!.padStart(2, "0")}`;
  m = /^(\d{4})\/(\d{2})\/(\d{2}) 0[67]:00:00\+00$/.exec(t);
  if (m) return `${m[1]}-${m[2]}`;
  if (t === "00:00.0") return null;
  throw new Error(`PaymentDate not understood: "${text}"`);
}

/** One line of a year's table, with the fields the pipeline uses. */
export interface DenLine {
  rowId: string;
  payee: string;
  department: string;
  year: number;
  month: string | null;
  category: string;
  subCategory: string;
  cents: number;
}

const FIELDS = [
  "RowId",
  "Payee",
  "City",
  "State",
  "ProgramArea",
  "Department",
  "PaymentId",
  "PaymentDate",
  "Year",
  "Amount",
  "PurchaseOrder",
  "FundingSourceDescription",
  "Project",
  "ProjectDescription",
  "ExpenseCategory",
  "ExpenseSubCategory",
];

/** Every line of a cached year file, streamed one record at a time. */
export async function* denLines(path: string): AsyncGenerator<DenLine> {
  let checked = false;
  for await (const r of csvFileRecords(path)) {
    if (!checked) {
      const header = Object.keys(r).filter((h) => h !== "OBJECTID" && h !== "ObjectId");
      if (header.join("|") !== FIELDS.join("|"))
        throw new Error(`${path}: unexpected header ${Object.keys(r).join(", ")}`);
      checked = true;
    }
    const amount = r["Amount"]!.trim();
    if (!/^-?\d+(\.\d{1,2})?$/.test(amount)) throw new Error(`${path}: amount "${amount}"`);
    yield {
      rowId: r["RowId"]!,
      payee: r["Payee"]!,
      department: r["Department"]!.trim(),
      year: Number.parseInt(r["Year"]!, 10),
      month: paymentMonth(r["PaymentDate"]!),
      category: r["ExpenseCategory"]!.trim(),
      subCategory: r["ExpenseSubCategory"]!.trim(),
      cents: parseCents(amount),
    };
  }
}

/** The year's sums, read from the cached CSV. */
export interface DenYearSums {
  lines: number;
  cents: number;
  /** By department, expense category, subcategory and payee. */
  ledger: Map<
    string,
    { dept: string; code: string; name: string; payee: string; cents: number; lines: number }
  >;
  payees: Map<string, number>;
  /** By calendar month of PaymentDate ("2024-07"); empty for an undated year. */
  months: Map<string, number>;
  undatedLines: number;
  negativeLines: number;
  negativeCents: number;
}

const SEP = "\u0000";

export async function sumYear(files: DenYearFiles): Promise<DenYearSums> {
  const fy = files.fiscalYear;
  const sums: DenYearSums = {
    lines: 0,
    cents: 0,
    ledger: new Map(),
    payees: new Map(),
    months: new Map(),
    undatedLines: 0,
    negativeLines: 0,
    negativeCents: 0,
  };
  for await (const l of denLines(files.csvPath)) {
    if (l.year !== fy) throw new Error(`${fy}: a line with Year ${l.year}`);
    if (l.month !== null && !l.month.startsWith(`${fy}-`))
      throw new Error(`${fy}: a line paid in ${l.month}`);
    sums.lines += 1;
    sums.cents += l.cents;
    if (l.cents < 0) {
      sums.negativeLines += 1;
      sums.negativeCents += l.cents;
    }
    sums.payees.set(l.payee, (sums.payees.get(l.payee) ?? 0) + l.cents);
    if (l.month === null) sums.undatedLines += 1;
    else sums.months.set(l.month, (sums.months.get(l.month) ?? 0) + l.cents);
    const key = [l.department, l.category, l.subCategory, l.payee].join(SEP);
    const row = sums.ledger.get(key) ?? {
      dept: l.department,
      code: l.category,
      name: l.subCategory,
      payee: l.payee,
      cents: 0,
      lines: 0,
    };
    row.cents += l.cents;
    row.lines += 1;
    sums.ledger.set(key, row);
  }
  if (sums.undatedLines > 0 && sums.undatedLines !== sums.lines)
    throw new Error(`${fy}: ${sums.undatedLines} of ${sums.lines} lines have no date`);
  if (UNDATED_YEARS.has(fy) !== sums.undatedLines > 0)
    throw new Error(`${fy}: dated lines do not match UNDATED_YEARS`);
  return sums;
}

interface Built {
  year: CheckbookYear;
  redaction: ReturnType<typeof assembleYear>["redaction"];
}

const dollars = (cents: number) =>
  `${cents < 0 ? "-" : ""}$${Math.abs(Math.round(cents / 100)).toLocaleString("en-US")}`;

function buildYear(files: DenYearFiles, sums: DenYearSums): Built {
  const fy = files.fiscalYear;
  const totalCents = sums.cents;
  if (files.tableTotal.lines !== sums.lines)
    throw new Error(
      `${fy}: ${sums.lines} lines in the file, ${files.tableTotal.lines} in the table`,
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
    agencies.push({ name: r.dept, cents: r.cents, count: r.lines });
    const mapped = mapCategory(DEN_CATEGORY_RULES, {
      code: r.code,
      name: r.name,
      agency: r.dept,
      program: denCleanName(r.payee),
      payeeType: kindOf(r.payee),
    });
    categories.push({ code: r.code, name: r.name, ...mapped, cents: r.cents });
  }
  const unmapped = categories
    .filter((c) => c.rule === UNMAPPED_RULE)
    .reduce((s, c) => s + Math.abs(c.cents), 0);
  if (unmapped > MAX_UNMAPPED_SHARE * totalCents)
    throw new Error(
      `${fy}: ${(unmapped / totalCents).toFixed(4)} of dollars are in unmapped categories: ${[
        ...new Set(categories.filter((c) => c.rule === UNMAPPED_RULE).map((c) => c.code)),
      ].join(", ")}`,
    );

  const payees = buildPayees(
    [...sums.payees.entries()].map(([name, cents]) => ({ name, cents })),
    totalCents,
    DEN_PRIVACY,
    DEN.topPayees,
    denCleanName,
    // Who each department paid, for the payee ledger: the ledger rows name both.
    [...sums.ledger.values()].map((r) => ({ name: r.payee, cents: r.cents, agency: r.dept })),
  );
  printHeldForReview(fy, payees.heldForReview);

  const undated = UNDATED_YEARS.has(fy);
  const monthly = undated
    ? {
        note: `The City's ${fy} Checkbook table has no payment dates: every PaymentDate is "00:00.0", in the download and in the feature service alike.`,
      }
    : [...sums.months.entries()].map(([month, cents]) => ({ month, cents }));

  const receipt = (query: string, note?: string) => ({
    sourceId: paymentsSourceId(fy),
    query,
    ...(note ? { note } : {}),
  });
  const notes: string[] = [
    `Counts are payment lines as published (${sums.lines.toLocaleString("en-US")} this year), not checks: a payment covering several invoices or accounts has a line for each.`,
    `${sums.negativeLines.toLocaleString("en-US")} lines are negative (credits and corrections), ${dollars(sums.negativeCents)} in all; they are netted in every figure.`,
  ];
  if (undated)
    notes.push(
      "The table for this year publishes no payment dates, so months are not reported. Its lines are the year's payments by its Year column.",
    );
  const { year, redaction } = assembleYear({
    fiscalYear: fy,
    startMonth: DEN.fiscalYearStartMonth,
    kind: "City",
    complete: fy <= DEN.lastYear,
    precision: 1,
    totalCents,
    paymentCount: sums.lines,
    agencies,
    agencyName,
    categories,
    payees,
    monthly,
    receipts: {
      total: receipt(`${files.csvUrl}: every row, Amount summed`),
      byAgency: receipt(`${files.csvUrl}: rows summed by Department`),
      byCategory: receipt(
        `${files.csvUrl}: rows summed by ExpenseCategory and ExpenseSubCategory`,
        "Categories are mapped by the rules in pipeline/checkbooks/denver/categories.ts; grant-like categories are split by payee.",
      ),
      payees: receipt(`${files.csvUrl}: rows summed by Payee`),
      ...(undated
        ? {}
        : {
            monthly: receipt(
              `${files.csvUrl}: rows summed by the month of PaymentDate`,
              "The month of the payment date.",
            ),
          }),
    },
    notes,
  });
  return { year, redaction };
}

const saveManifest = (manifest: Parameters<typeof sortedManifest>[0]) =>
  writeJsonIfChanged(
    join(REPO_ROOT, "data", "raw-manifests", `checkbooks-${DEN.code}.json`),
    sortedManifest(manifest),
  );

async function main(): Promise<void> {
  checkRules(DEN_CATEGORY_RULES);
  const options = runOptions(DEN.code);
  const years: CheckbookYear[] = [];
  const redactions: ReturnType<typeof assembleYear>["redaction"][] = [];
  const reconciliation: CheckbookReconciliation[] = [];
  const sources: Source[] = [];
  for (let fy = DEN.firstYear; fy <= DEN.lastYear; fy++) {
    const files = await fetchDenYear(options, fy);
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
    reconciliation.push({
      ...check,
      note: `${check.note} The feature service's own count and sum of Amount for the same table (${files.tableTotal.lines.toLocaleString("en-US")} lines, the same count as the download), by its statistics query.`,
    });
    const t = DEN_TABLES[fy]!;
    sources.push(
      sourceFromManifest(options.manifest, yearDir(fy), {
        id: paymentsSourceId(fy),
        name: "City and County of Denver, Checkbook",
        dataset: `Denver Open Data, "${fy} Checkbook" (ArcGIS item ${t.item}, table ${t.service}/FeatureServer/${t.layer}), CSV download, every line summed; the table's own count and sum of Amount from its statistics query (${files.totalUrl}); item page ${itemPage(fy)}`,
        url: files.csvUrl,
        coversYear: fy,
        terms: DEN.terms,
      }),
    );
    console.log(
      `${fy}: $${built.year.total.toLocaleString("en-US")} from ${sums.lines.toLocaleString("en-US")} lines`,
    );
  }

  await fetchAcfr(options);
  const acfr = new Map<number, { amount: number; sourceId: string }>();
  for (const [key, thousands] of Object.entries(DEN_ACFR.totalExpendituresThousands))
    acfr.set(Number(key), { amount: thousands * 1000, sourceId: ACFR_SOURCE });
  sources.push(
    sourceFromManifest(options.manifest, acfrRelPath(), {
      id: ACFR_SOURCE,
      name: "City and County of Denver, Annual Comprehensive Financial Report",
      dataset: `2025 ACFR, Other Supplementary Schedules (statistical), "Changes in Fund Balances of Governmental Funds, Last 10 Fiscal Years", Total Expenditures (PDF page ${DEN_ACFR.pdfPage}, printed page ${DEN_ACFR.printedPage}), in thousands: ${Object.entries(
        DEN_ACFR.totalExpendituresThousands,
      )
        .map(([fy, t]) => `${fy} $${t.toLocaleString("en-US")}`)
        .join(", ")}`,
      url: DEN_ACFR.url,
      coversYear: 2025,
      terms:
        "Public record (City and County of Denver, Department of Finance, Controller's Office)",
    }),
  );

  const census = censusStateSpending(REPO_ROOT, DEN.placeId, "city_government");
  reconciliation.push(
    ...ratioChecks("census_ratio", years, census, {
      low: CENSUS_BAND.min,
      high: CENSUS_BAND.max,
      maxDrift: 0.15,
      explanation: CENSUS_JUSTIFICATION,
    }),
    ...ratioChecks("state_ledger_ratio", years, acfr, {
      low: 0.8,
      high: 1.2,
      maxDrift: 0.15,
      explanation:
        "Expected gap: the governmental funds' expenditures hold City payroll and bond principal and interest, which are not in the checkbook; the checkbook holds the airport's and the wastewater utility's payments (enterprise funds, outside the governmental funds) and pension and health contributions withheld from pay and passed on. The two roughly offset.",
    }),
  );

  const file: CheckbookFile = {
    schemaVersion: 1,
    placeId: DEN.placeId,
    state: DEN.state,
    name: DEN.name,
    fiscalYearStartMonth: DEN.fiscalYearStartMonth,
    basis: `Every line of the City and County of Denver's Checkbook tables on Denver Open Data (one ArcGIS feature service per calendar year), as CSV downloads, ${DEN.firstYear}-${DEN.lastYear}.`,
    coverage: {
      firstYear: DEN.firstYear,
      lastYear: DEN.lastYear,
      latestCompleteYear: DEN.lastYear,
      missingYears: DEN_MISSING_YEARS,
      scope: {
        includes: [
          "Accounts payable payments the City and County of Denver made to vendors and others, as published in its yearly Checkbook tables, by calendar year (the City's fiscal year), from 2018.",
          "Denver International Airport and the wastewater utility (enterprise funds), with their construction contracts.",
          "Pension and health plan contributions withheld from pay or paid for employees and passed on to the retirement plans and insurers, and self-insured health claims.",
          "Payments to Denver Health, the Denver Preschool Program, the Caring for Denver Foundation and other bodies that run City-funded programs, and sewer charges passed on to the regional wastewater district.",
          "Payments to the bank for purchases on City procurement and travel cards, as one line per payment.",
        ],
        excludes: [
          "Net pay to City employees: payroll is not in the Checkbook tables (only amounts withheld and benefit contributions are).",
          "Payments the City treats as confidential: its disclaimer says they are excluded, and that personal data is removed from payment details.",
          "Bond principal and interest, which do not appear in the tables apart from lease-purchase payments.",
          "The individual purchases on procurement cards, published in separate datasets (only the card payments to the bank are counted).",
          `Years before 2018, which are not published as Checkbook tables on the portal, and ${DEN_PARTIAL.year}, whose table held exactly ${DEN_PARTIAL.rows.toLocaleString("en-US")} rows, with payment dates from ${DEN_PARTIAL.dates}, on 2026-12-12, so it is not a complete year.`,
          "Names of people paid refunds, claims, reimbursements and assistance: they are counted only as payments to individuals.",
        ],
      },
      censusRatioBand: {
        min: CENSUS_BAND.min,
        max: CENSUS_BAND.max,
        justification: `${CENSUS_JUSTIFICATION} This is the band set in pipeline/checkbooks/denver/run.ts.`,
      },
    },
    years,
    redactionLog: { rules: PRIVACY_RULES, years: redactions },
    reconciliation,
    notes: [
      "Denver's fiscal year is the calendar year. Each year is one Checkbook table on Denver Open Data; its Year column holds that year on every line.",
      "Each line is part of a payment: the amount charged to one expense category and department. Categories are the City's ExpenseCategory and ExpenseSubCategory names, which the tables cut to 30 characters; department names are cut to 40 characters, and the readable names here complete them.",
      "Net pay to employees is not in the tables. Amounts withheld from pay and benefit contributions are, under Payroll Liabilities: contributions to the Denver Employees Retirement Plan (about $1.3 billion in 2018-2024) and the Fire and Police Pension Association are counted as pensions, and health, dental, life and disability premiums and health savings deposits as insurance.",
      "The 2019 table has no payment dates, so that year has no months.",
      "The City says payments it treats as confidential are not published. The tables have no entity type and no withheld-name label: people paid by the City appear by name, and are counted only in payments to individuals.",
      "Payments to the bank for procurement and travel card purchases are counted once, as recorded; the card purchases themselves are in separate datasets and are not added.",
      "The name detector errs toward privacy: it reads 'Rocky' (as in Rocky Mountain) as a given name, so some organizations (Rocky Mountain PBS and Rocky Mountain Pavement among them) are counted with payments to individuals, as are businesses named for a person (car dealerships, law firms) and candidates' campaign committees paid from the Fair Elections Fund. Payments to individuals are $7-20 million a year. A change to the shared detector is requested (docs/checkbooks-requests.md).",
      "Amounts are dollars and cents, summed exactly; negative lines are netted.",
    ],
  };
  await writeOutputs(DEN.code, file, sources, options.manifest);
  const failed = reconciliation.filter((r) => r.status === "fail");
  console.log(
    `Wrote data/checkbooks/${DEN.placeId}.json: ${years.length} years, ${failed.length} failed checks`,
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

const CENSUS_BAND = { min: 0.45, max: 0.85 } as const;
const CENSUS_JUSTIFICATION =
  "Census city-government general expenditure counts City payroll and bond interest, which are not in the checkbook, and Denver's whole consolidated city-county government; the checkbook holds what Census leaves out of general expenditure or counts as pay: pension and health contributions withheld from pay and passed on, the wastewater utility, and money held for others. Payroll is the larger part, so the checkbook sits well below Census: observed 2018-2022 0.58-0.61, 2023 0.69.";

if (import.meta.url === `file://${process.argv[1]}`) await main();
