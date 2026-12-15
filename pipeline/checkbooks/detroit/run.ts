// Detroit checkbook: npx tsx pipeline/checkbooks/detroit/run.ts [--offline] [--review] [--rules]
// Reads the City of Detroit's "Open Checkbook Payments" table on its open data portal (FY2018 to
// FY2021 in one table), streams and sums the CSV export, checks each year against the table's own
// statistics query and Census city-government general expenditure, and writes
// data/checkbooks/2622000.json.
//
// Field meanings, checked against the values of every row (2026-12-14):
// - One row per invoice distribution paid (415,534 rows): invoice_payment_dist_amount is the
//   amount of the line, in dollars and cents; check_number, check_date and check_amount describe
//   the whole payment and repeat on each of its lines (the lines of a payment sum to its
//   check_amount for all but 2,127 of 142,523 payments, which pay invoice amounts not itemized).
//   Every figure here sums invoice_payment_dist_amount.
// - fiscal_year is the City's fiscal year (July to June, named for the year it ends). period_name
//   is the accounting period, exported as a date whose year is the export year and whose day is the
//   period's two-digit year ("2020/03/19 00:00:00+00" is March 2019). Every line's period falls in
//   its fiscal year, apart from post-closing adjustments in the next month or two (FY2018: August
//   2018, $0.2 million; FY2020: July 2020, under $10,000). check_date and accounting_date mix
//   month-first and day-first dates ("20/11/2018", "12/4/2018"), so months come from period_name.
// - agency_desc is the paying agency (34 names), including "Pass Through Payments": property taxes
//   collected in the City's tax receiving fund and paid on to the school district, Wayne County, the
//   Library, the City's own funds and tax-increment authorities. object_desc is the object and
//   object_desc_shorthand its group; fund_desc, approp_desc and costcenter_desc are not used.
// - status_code is CLEARED or NEGOTIABLE (issued and not yet cleared): no voided or canceled
//   status. 9,174 lines in FY2018-FY2020 are negative (credits and corrections); they are netted.
// - party_type is PERSON for 40,000 lines; vendor_type ADVANCE PAY, POLL WORKER, JUROR and
//   GARNISHMENTS mark people paid as suppliers. Many people are recorded under labels in place of
//   names ("Taxpayer", "Employee", "Poll Worker"): see DET_REDACTED_LABELS.
// - FY2021 holds only the November and December 2020 periods, so it is left out.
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
import { DET_CATEGORY_RULES } from "./categories.ts";
import {
  DET,
  DET_ACRONYMS,
  DET_AGENCY_NAMES,
  DET_MISSING_YEARS,
  DET_PARTIAL,
  DET_PRIVACY,
  csvUrl,
  detCleanName,
  itemPage,
  payeeTypeOf,
  portalDownloadUrl,
  totalsUrl,
} from "./config.ts";
import { fetchDetroit, type DetFiles } from "./fetch.ts";

/** Largest share of a year's dollars allowed to fall to the "unmapped" rule. */
const MAX_UNMAPPED_SHARE = 0.001;

export const paymentsSourceId = (fy: number) => `detroit-checkbook-fy${fy}`;

export const agencyName = (raw: string): string => {
  const clean = raw.replace(/\s+/g, " ").trim();
  return DET_AGENCY_NAMES[clean] ?? readableAgencyName(clean, DET_ACRONYMS);
};

/** What a payee is, for the category rules only: person, government, organization or unknown. */
export function payeeKind(name: string, types: readonly string[]): string {
  const cls = classifyPayee(detCleanName(name), types, DET_PRIVACY);
  if (cls.bucket === "individual") return "person";
  if (cls.bucket === "candidate")
    return cls.kind === "government" ? "government" : cls.verified ? "organization" : "unknown";
  return "unknown";
}

/**
 * The accounting month ("2019-03") of a period_name. The export writes the period "MAR-19" as a
 * date in the export year with the period's year as the day: "2020/03/19 00:00:00+00".
 */
export function periodMonth(text: string): string {
  const m = /^20(?:20|21)\/(0[1-9]|1[0-2])\/(1[6-9]|2[01]) 00:00:00\+00$/.exec(text.trim());
  if (!m) throw new Error(`period_name not understood: "${text}"`);
  return `20${m[2]}-${m[1]}`;
}

export const FIELDS = [
  "check_number",
  "check_date",
  "check_amount",
  "status_code",
  "party_type",
  "vendor_type",
  "vendor_name",
  "city",
  "state",
  "zip",
  "country",
  "payment_number",
  "period_name",
  "accounting_date",
  "invoice_payment_dist_amount",
  "invoice_source",
  "invoice_number",
  "invoice_amount",
  "invoice_date",
  "fund_desc",
  "agency_desc",
  "approp_desc",
  "costcenter_desc",
  "object_desc",
  "object_desc_shorthand",
  "fiscal_year",
  "ObjectId",
];

/** One line of the table, with the fields the pipeline uses. */
export interface DetLine {
  fiscalYear: number;
  month: string;
  status: string;
  payee: string;
  payeeType: string;
  agency: string;
  group: string;
  object: string;
  cents: number;
}

/** Every line of the cached CSV, streamed one record at a time. */
export async function* detLines(path: string): AsyncGenerator<DetLine> {
  let checked = false;
  for await (const r of csvFileRecords(path)) {
    if (!checked) {
      if (Object.keys(r).join("|") !== FIELDS.join("|"))
        throw new Error(`${path}: unexpected header ${Object.keys(r).join(", ")}`);
      checked = true;
    }
    const amount = r["invoice_payment_dist_amount"]!.trim();
    if (!/^-?\d+(\.\d{1,2})?$/.test(amount)) throw new Error(`${path}: amount "${amount}"`);
    yield {
      fiscalYear: Number.parseInt(r["fiscal_year"]!, 10),
      month: periodMonth(r["period_name"]!),
      status: r["status_code"]!.trim(),
      payee: r["vendor_name"]!,
      payeeType: payeeTypeOf(r["party_type"]!, r["vendor_type"]!),
      agency: r["agency_desc"]!.trim(),
      group: r["object_desc_shorthand"]!.trim(),
      object: r["object_desc"]!.trim(),
      cents: parseCents(amount),
    };
  }
}

/** One fiscal year's sums, read from the cached CSV. */
export interface DetYearSums {
  lines: number;
  cents: number;
  /** By agency, object group, object and payee. */
  ledger: Map<
    string,
    { agency: string; code: string; name: string; payee: string; cents: number; lines: number }
  >;
  payees: Map<string, { cents: number; types: Set<string> }>;
  /** By accounting month ("2019-03"). */
  months: Map<string, number>;
  /** Lines in accounting periods after the fiscal year's June (post-closing adjustments). */
  lateLines: number;
  lateCents: number;
  negativeLines: number;
  negativeCents: number;
}

const SEP = "\u0000";

const emptySums = (): DetYearSums => ({
  lines: 0,
  cents: 0,
  ledger: new Map(),
  payees: new Map(),
  months: new Map(),
  lateLines: 0,
  lateCents: 0,
  negativeLines: 0,
  negativeCents: 0,
});

/** Sum every built year in one pass; years outside the build only get line counts and totals. */
export async function sumFile(path: string): Promise<{
  years: Map<number, DetYearSums>;
  others: Map<number, { lines: number; cents: number }>;
}> {
  const years = new Map<number, DetYearSums>();
  const others = new Map<number, { lines: number; cents: number }>();
  for (let fy = DET.firstYear; fy <= DET.lastYear; fy++) years.set(fy, emptySums());
  for await (const l of detLines(path)) {
    if (l.status !== "CLEARED" && l.status !== "NEGOTIABLE")
      throw new Error(`FY${l.fiscalYear}: status "${l.status}"`);
    const sums = years.get(l.fiscalYear);
    if (!sums) {
      const o = others.get(l.fiscalYear) ?? { lines: 0, cents: 0 };
      o.lines += 1;
      o.cents += l.cents;
      others.set(l.fiscalYear, o);
      continue;
    }
    const fy = l.fiscalYear;
    // The period must fall in the fiscal year, or in the two months after it (adjustments).
    if (l.month < `${fy - 1}-07` || l.month > `${fy}-08`)
      throw new Error(`FY${fy}: a line in period ${l.month}`);
    if (l.month > `${fy}-06`) {
      sums.lateLines += 1;
      sums.lateCents += l.cents;
    }
    sums.lines += 1;
    sums.cents += l.cents;
    if (l.cents < 0) {
      sums.negativeLines += 1;
      sums.negativeCents += l.cents;
    }
    const p = sums.payees.get(l.payee) ?? { cents: 0, types: new Set<string>() };
    p.cents += l.cents;
    p.types.add(l.payeeType);
    sums.payees.set(l.payee, p);
    sums.months.set(l.month, (sums.months.get(l.month) ?? 0) + l.cents);
    const key = [l.agency, l.group, l.object, l.payee].join(SEP);
    const row = sums.ledger.get(key) ?? {
      agency: l.agency,
      code: l.group,
      name: l.object,
      payee: l.payee,
      cents: 0,
      lines: 0,
    };
    row.cents += l.cents;
    row.lines += 1;
    sums.ledger.set(key, row);
  }
  return { years, others };
}

interface Built {
  year: CheckbookYear;
  redaction: ReturnType<typeof assembleYear>["redaction"];
}

const dollars = (cents: number) =>
  `${cents < 0 ? "-" : ""}$${Math.abs(Math.round(cents / 100)).toLocaleString("en-US")}`;

function buildYear(fy: number, files: DetFiles, sums: DetYearSums): Built {
  const totalCents = sums.cents;
  const table = files.tableTotals.get(fy);
  if (!table || table.lines !== sums.lines)
    throw new Error(`FY${fy}: ${sums.lines} lines in the file, ${table?.lines} in the table`);

  const kinds = new Map<string, string>();
  const kindOf = (payee: string) => {
    let k = kinds.get(payee);
    if (k === undefined)
      kinds.set(payee, (k = payeeKind(payee, [...(sums.payees.get(payee)?.types ?? [])])));
    return k;
  };
  const agencies: AgencyInput[] = [];
  const categories: CategoryInput[] = [];
  for (const r of sums.ledger.values()) {
    agencies.push({ name: r.agency, cents: r.cents, count: r.lines });
    const mapped = mapCategory(DET_CATEGORY_RULES, {
      code: r.code,
      name: r.name,
      agency: r.agency,
      program: detCleanName(r.payee),
      payeeType: kindOf(r.payee),
    });
    categories.push({ code: r.code || "(no group)", name: r.name, ...mapped, cents: r.cents });
  }
  const unmapped = categories
    .filter((c) => c.rule === UNMAPPED_RULE)
    .reduce((s, c) => s + Math.abs(c.cents), 0);
  if (unmapped > MAX_UNMAPPED_SHARE * totalCents)
    throw new Error(
      `FY${fy}: ${(unmapped / totalCents).toFixed(4)} of dollars are in unmapped objects: ${[
        ...new Set(
          categories.filter((c) => c.rule === UNMAPPED_RULE).map((c) => `${c.code}/${c.name}`),
        ),
      ].join(", ")}`,
    );

  const payees = buildPayees(
    [...sums.payees.entries()].flatMap(([name, p]) =>
      // One input per type, so every type the payee was recorded with is seen; the cents go once.
      [...p.types].map((stateType, i) => ({ name, cents: i === 0 ? p.cents : 0, stateType })),
    ),
    totalCents,
    DET_PRIVACY,
    DET.topPayees,
    detCleanName,
    // Who each agency paid, for the payee ledger: the ledger rows name both.
    [...sums.ledger.values()].map((r) => ({ name: r.payee, cents: r.cents, agency: r.agency })),
  );
  printHeldForReview(fy, payees.heldForReview);

  const receipt = (query: string, note?: string) => ({
    sourceId: paymentsSourceId(fy),
    query,
    ...(note ? { note } : {}),
  });
  const sel = `${csvUrl}: rows with fiscal_year=${fy}`;
  const notes: string[] = [
    `Counts are payment lines as published (${sums.lines.toLocaleString("en-US")} this year), one per invoice distribution paid, not checks: a check covering several invoices or accounts has a line for each.`,
    `${sums.negativeLines.toLocaleString("en-US")} lines are negative (credits and corrections), ${dollars(sums.negativeCents)} in all; they are netted in every figure.`,
    "Months are the City's accounting periods (period_name), not check dates, which the table writes in mixed day-first and month-first order.",
  ];
  if (sums.lateLines > 0)
    notes.push(
      `${sums.lateLines.toLocaleString("en-US")} lines (${dollars(sums.lateCents)}) are post-closing adjustments recorded in the accounting period after June; they are counted in this fiscal year, as the table records them, and shown in that month.`,
    );
  const { year, redaction } = assembleYear({
    fiscalYear: fy,
    startMonth: DET.fiscalYearStartMonth,
    kind: "City",
    complete: true,
    precision: 1,
    totalCents,
    paymentCount: sums.lines,
    agencies,
    agencyName,
    categories,
    payees,
    monthly: [...sums.months.entries()].map(([month, cents]) => ({ month, cents })),
    receipts: {
      total: receipt(`${sel}, invoice_payment_dist_amount summed`),
      byAgency: receipt(`${sel}, invoice_payment_dist_amount summed by agency_desc`),
      byCategory: receipt(
        `${sel}, invoice_payment_dist_amount summed by object_desc_shorthand and object_desc`,
        "Objects are mapped by the rules in pipeline/checkbooks/detroit/categories.ts; pass-through and grant objects are split by payee.",
      ),
      payees: receipt(`${sel}, invoice_payment_dist_amount summed by vendor_name`),
      monthly: receipt(
        `${sel}, invoice_payment_dist_amount summed by the month of period_name`,
        "The accounting period: period_name holds the month and, as its day, the two-digit year.",
      ),
    },
    notes,
  });
  return { year, redaction };
}

const saveManifest = (manifest: Parameters<typeof sortedManifest>[0]) =>
  writeJsonIfChanged(
    join(REPO_ROOT, "data", "raw-manifests", `checkbooks-${DET.code}.json`),
    sortedManifest(manifest),
  );

const CENSUS_BAND = { min: 0.5, max: 0.95 } as const;
const CENSUS_JUSTIFICATION =
  "Census city-government general expenditure counts City payroll (salaries and wages are not in the checkbook, which the City says excludes payroll and benefits expenses, though it holds health premiums and amounts withheld from pay) and leaves out the water and sewer utility; the checkbook holds what Census leaves out of general expenditure: property taxes collected for the school district, Wayne County, the Library and tax-increment authorities and passed on (about $420 million a year), the water and sewer department's payments, and refunds. Payroll is the larger part, so the checkbook sits below Census: observed FY2018-FY2020 0.69-0.78.";

async function main(): Promise<void> {
  checkRules(DET_CATEGORY_RULES);
  const options = runOptions(DET.code);
  const files = await fetchDetroit(options);
  if (!options.offline) await saveManifest(options.manifest);
  const { years: sumsByYear, others } = await sumFile(files.csvPath);

  // The table holds FY2018-FY2021 and nothing else; FY2021 is the partial year left out.
  for (const fy of files.tableTotals.keys())
    if (!sumsByYear.has(fy) && fy !== DET_PARTIAL.year)
      throw new Error(`FY${fy} is in the table but not built or listed as partial`);
  const partial = others.get(DET_PARTIAL.year);
  if (others.size !== 1 || partial?.lines !== DET_PARTIAL.lines)
    throw new Error(`Unexpected years outside the build: ${[...others.keys()].join(", ")}`);
  if (files.tableTotals.get(DET_PARTIAL.year)?.lines !== partial.lines)
    throw new Error(`FY${DET_PARTIAL.year}: line count differs from the table's`);

  const years: CheckbookYear[] = [];
  const redactions: ReturnType<typeof assembleYear>["redaction"][] = [];
  const reconciliation: CheckbookReconciliation[] = [];
  const sources: Source[] = [];
  for (let fy = DET.firstYear; fy <= DET.lastYear; fy++) {
    const sums = sumsByYear.get(fy)!;
    const built = buildYear(fy, files, sums);
    years.push(built.year);
    redactions.push(built.redaction);
    reconciliation.push(...internalChecks(built.year, paymentsSourceId(fy)));
    const table = files.tableTotals.get(fy)!;
    const check = sourceTotalCheck(built.year, centsToDollars(table.cents), paymentsSourceId(fy));
    reconciliation.push({
      ...check,
      note: `${check.note} The feature service's own count and sum of invoice_payment_dist_amount for fiscal_year ${fy} (${table.lines.toLocaleString("en-US")} lines, the same count as the download), by its statistics query.`,
    });
    sources.push(
      sourceFromManifest(options.manifest, `${DET.rawDir}/`, {
        id: paymentsSourceId(fy),
        name: "City of Detroit, Open Checkbook Payments",
        dataset: `City of Detroit open data portal, "${files.item.title}" (ArcGIS item ${DET.item}, table Vendor_Spending/FeatureServer/${DET.layer}, last edited ${new Date(files.item.modified).toISOString().slice(0, 10)}), CSV export from the Hub download API (the portal's link ${portalDownloadUrl} redirects there), rows with fiscal_year=${fy} summed; the table's own count and sum by fiscal_year from its statistics query (${totalsUrl}); item metadata ${itemPage}`,
        url: csvUrl,
        coversYear: fy,
        terms: DET.terms,
      }),
    );
    console.log(
      `FY${fy}: $${built.year.total.toLocaleString("en-US")} from ${sums.lines.toLocaleString("en-US")} lines`,
    );
  }

  const census = censusStateSpending(REPO_ROOT, DET.placeId, "city_government");
  reconciliation.push(
    ...ratioChecks("census_ratio", years, census, {
      low: CENSUS_BAND.min,
      high: CENSUS_BAND.max,
      maxDrift: 0.15,
      explanation: CENSUS_JUSTIFICATION,
    }),
  );

  const file: CheckbookFile = {
    schemaVersion: 1,
    placeId: DET.placeId,
    state: DET.state,
    name: DET.name,
    fiscalYearStartMonth: DET.fiscalYearStartMonth,
    basis: `Every line of the City of Detroit's "Open Checkbook Payments" table on its open data portal (ArcGIS item ${DET.item}), as a CSV export, FY${DET.firstYear}-FY${DET.lastYear}.`,
    coverage: {
      firstYear: DET.firstYear,
      lastYear: DET.lastYear,
      latestCompleteYear: DET.lastYear,
      missingYears: DET_MISSING_YEARS,
      scope: {
        includes: [
          "Payments the City of Detroit made to vendors, suppliers and individuals, as published in its Open Checkbook Payments table, by the City's fiscal year (July to June), FY2018 to FY2020: one line per invoice distribution paid.",
          "Property taxes the City collects for other governments and passes on (the Detroit Public Schools Community District, Wayne County, the State, the Detroit Public Library, the Downtown Development Authority and other tax-increment authorities), and to its own funds, recorded under the Pass Through Payments agency.",
          "The Water and Sewerage Department, the Department of Transportation (buses) and the other enterprise departments.",
          "Employee and retiree health, prescription, life and dental premiums, and amounts withheld from pay and passed on (union dues, voluntary insurance, garnishments).",
          "Refunds of taxes, fees and fines, and settlements of claims and lawsuits.",
        ],
        excludes: [
          "City payroll: the item's description says the data does not include City payroll and benefits expenses (it does hold benefit premiums paid to insurers and amounts withheld from pay).",
          "Years before FY2018, which the City does not publish as payments on its portal.",
          `FY${DET_PARTIAL.year}, whose lines in the table (${DET_PARTIAL.lines.toLocaleString("en-US")}, ${DET_PARTIAL.dollars}) cover only the ${DET_PARTIAL.periods} accounting periods; the table was last edited on ${new Date(files.item.modified).toISOString().slice(0, 10)} and not since, and nothing after it is published on the portal.`,
          "Names of people paid refunds, claims, reimbursements, pay advances, poll worker and juror fees and other payments: the City records many under labels such as 'Taxpayer', 'Employee' or 'Poll Worker', and they are counted only as payments to individuals.",
        ],
      },
      censusRatioBand: {
        min: CENSUS_BAND.min,
        max: CENSUS_BAND.max,
        justification: `${CENSUS_JUSTIFICATION} This is the band set in pipeline/checkbooks/detroit/run.ts.`,
      },
    },
    years,
    redactionLog: { rules: PRIVACY_RULES, years: redactions },
    reconciliation,
    notes: [
      "Detroit's fiscal year runs from July 1 to June 30 and is named for the year it ends (FY2020 is July 2019 to June 2020). Each line carries its fiscal year.",
      "Each line is one invoice distribution paid: the amount charged to one object and agency. Categories are the City's object names (object_desc) within its object groups (object_desc_shorthand).",
      "About a third of each year's dollars are property taxes passed on under the Pass Through Payments agency: to the Detroit Public Schools Community District (aid to schools), to Wayne County, the State, the Library and tax-increment authorities (aid to local governments), and to the City's own General Fund, Debt Service Fund and solid waste fund (transfers between City accounts).",
      "Every line is marked CLEARED or NEGOTIABLE (issued and not yet cleared when the table was loaded); the table has no voided or canceled status. Negative lines are netted.",
      "The City records many payments to people under labels in place of their names ('Taxpayer', 'Employee', 'Employee Cost', 'Poll Worker', 'Juror', 'Payee', 'Refunds' and others), and marks other people as party type PERSON or as vendor types such as ADVANCE PAY and POLL WORKER. All of them are counted only in payments to individuals, with people found by the name detector.",
      "The ACFR check is unavailable: the City's Annual Comprehensive Financial Reports are published only on detroitmi.gov, which answers automated requests with a Cloudflare bot challenge (HTTP 403, robots.txt included), so no state_ledger_ratio check is made. The open data portal's index of financial reports links only to detroitmi.gov.",
      "Amounts are dollars and cents, summed exactly.",
    ],
  };
  await writeOutputs(DET.code, file, sources, options.manifest);
  const failed = reconciliation.filter((r) => r.status === "fail");
  console.log(
    `Wrote data/checkbooks/${DET.placeId}.json: ${years.length} years, ${failed.length} failed checks`,
  );
  if (process.argv.includes("--rules")) {
    // Console only: dollars by rule and object, to check the mapping by hand.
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
