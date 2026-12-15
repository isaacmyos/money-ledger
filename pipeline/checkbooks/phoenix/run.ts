// Phoenix checkbook: npx tsx pipeline/checkbooks/phoenix/run.ts [--offline] [--review] [--rules]
// Reads every CSV of the City Checkbook datasets on phoenixopendata.com (January 2014 to the latest
// month published), streams and sums them by fiscal year of the payment date, checks each year
// against Census city-government general expenditure and the audited governmental-funds
// expenditures in the FY2025 ACFR, and writes data/checkbooks/0455000.json. Field meanings are in
// config.ts.
import type {
  CheckbookFile,
  CheckbookReconciliation,
  CheckbookYear,
} from "../../../schema/checkbook.ts";
import type { Source } from "../../../schema/types.ts";
import { join } from "node:path";
import { writeJsonIfChanged } from "../../lib/json.ts";
import { sortedManifest } from "../../lib/manifest.ts";
import { assembleYear, type AgencyInput, type CategoryInput } from "../lib/assemble.ts";
import { censusStateSpending } from "../lib/census.ts";
import { checkRules, mapCategory, UNMAPPED_RULE } from "../lib/category-map.ts";
import { printHeldForReview, REPO_ROOT, runOptions, writeOutputs } from "../lib/output.ts";
import { classifyName } from "../lib/person.ts";
import { buildPayees, classifyPayee } from "../lib/privacy.ts";
import { internalChecks, ratioChecks } from "../lib/reconcile.ts";
import { PRIVACY_RULES } from "../lib/rules-text.ts";
import { filesDigest, sourceFromManifest } from "../lib/sources.ts";
import { cacheFile, type CacheOptions } from "../lib/stream-download.ts";
import { PHX_CATEGORY_RULES } from "./categories.ts";
import {
  PHX,
  PHX_ACFR,
  PHX_AGENCY_NAMES,
  PHX_ITEM_NAMES_REVIEWED,
  PHX_MISSING_YEARS,
  PHX_PRIVACY,
  phxCleanName,
} from "./config.ts";
import { fetchPhxFiles, phxLines, politeFetch, type PhxFile, type PhxFileRead } from "./fetch.ts";

/** Largest share of a year's dollars allowed to fall to the "unmapped" rule. */
const MAX_UNMAPPED_SHARE = 0.001;
/** FY2015's item column mixes commitment items with project and program names (config.ts). */
const FIRST_MAPPED_YEAR = 2016;

export const paymentsSourceId = (fy: number) => `phoenix-city-checkbook-fy${fy}`;
export const ACFR_SOURCE = "phoenix-acfr-fy2025";

/** The label for rows published without a department. */
export const NO_DEPARTMENT = "Department not recorded";

export const agencyName = (raw: string): string => {
  const name = raw.replace(/\s+/g, " ").trim();
  if (name === "") return NO_DEPARTMENT;
  return PHX_AGENCY_NAMES[name] ?? name;
};

/** The City's fiscal year (July to June, named for the year it ends) of a payment date. */
export const fiscalYearOf = (date: string): number =>
  Number(date.slice(0, 4)) + (Number(date.slice(5, 7)) >= 7 ? 1 : 0);

/** What a payee is, for the category rules only: person, government, organization or unknown. */
export function payeeKind(raw: string): string {
  const cls = classifyPayee(phxCleanName(raw), [], PHX_PRIVACY);
  if (cls.bucket === "individual") return "person";
  if (cls.bucket === "candidate")
    return cls.kind === "government" ? "government" : cls.verified ? "organization" : "unknown";
  return "unknown";
}

const SEP = "\u0000";

/** One fiscal year's sums. */
export interface PhxYearSums {
  fiscalYear: number;
  lines: number;
  cents: number;
  /** By department, commitment item and payee. */
  ledger: Map<string, { dept: string; item: string; payee: string; cents: number; lines: number }>;
  payees: Map<string, number>;
  /** By calendar month of the payment date ("2024-07"). */
  months: Map<string, number>;
  negativeLines: number;
  negativeCents: number;
  /** The files holding lines of this year. */
  files: Set<PhxFile>;
}

export interface PhxSums {
  years: Map<number, PhxYearSums>;
  /** Per file: lines, sum and its own total row, if any. */
  files: Map<PhxFile, PhxFileRead>;
}

/** Stream every file once and sum its lines by fiscal year of the payment date. */
export async function sumFiles(files: readonly PhxFile[]): Promise<PhxSums> {
  const years = new Map<number, PhxYearSums>();
  const reads = new Map<PhxFile, PhxFileRead>();
  for (const f of files) {
    const read: PhxFileRead = { lines: 0, cents: 0, totalRow: null, blankRows: 0 };
    for await (const l of phxLines(f.path, read)) {
      const fy = fiscalYearOf(l.date);
      let y = years.get(fy);
      if (!y) {
        y = {
          fiscalYear: fy,
          lines: 0,
          cents: 0,
          ledger: new Map(),
          payees: new Map(),
          months: new Map(),
          negativeLines: 0,
          negativeCents: 0,
          files: new Set(),
        };
        years.set(fy, y);
      }
      y.files.add(f);
      y.lines += 1;
      y.cents += l.cents;
      if (l.cents < 0) {
        y.negativeLines += 1;
        y.negativeCents += l.cents;
      }
      y.payees.set(l.vendor, (y.payees.get(l.vendor) ?? 0) + l.cents);
      const month = l.date.slice(0, 7);
      y.months.set(month, (y.months.get(month) ?? 0) + l.cents);
      const key = [l.dept, l.item, l.vendor].join(SEP);
      const row = y.ledger.get(key) ?? {
        dept: l.dept,
        item: l.item,
        payee: l.vendor,
        cents: 0,
        lines: 0,
      };
      row.cents += l.cents;
      row.lines += 1;
      y.ledger.set(key, row);
    }
    reads.set(f, read);
  }
  return { years, files: reads };
}

interface Built {
  year: CheckbookYear;
  redaction: ReturnType<typeof assembleYear>["redaction"];
}

const dollars = (cents: number) =>
  `${cents < 0 ? "-" : ""}$${Math.abs(Math.round(cents / 100)).toLocaleString("en-US")}`;

/** The year's files, in date order, as a short list for receipts. */
export const fileList = (y: PhxYearSums): string =>
  [...y.files].map((f) => `${f.dataset}/resource/${f.resourceId}`).join(", ");

export const yearSelection = (fy: number) =>
  `rows with a payment date from ${fy - 1}-07-01 to ${fy}-06-30`;

function buildYear(y: PhxYearSums): Built {
  const fy = y.fiscalYear;
  const totalCents = y.cents;
  const kinds = new Map<string, string>();
  const kindOf = (payee: string) => {
    let k = kinds.get(payee);
    if (k === undefined) kinds.set(payee, (k = payeeKind(payee)));
    return k;
  };
  const agencies: AgencyInput[] = [];
  const categories: CategoryInput[] = [];
  const mapped = fy >= FIRST_MAPPED_YEAR;
  for (const r of y.ledger.values()) {
    agencies.push({ name: r.dept === "" ? NO_DEPARTMENT : r.dept, cents: r.cents, count: r.lines });
    if (!mapped) continue;
    const m = mapCategory(PHX_CATEGORY_RULES, {
      code: r.item,
      name: r.item,
      agency: agencyName(r.dept),
      program: phxCleanName(r.payee),
      payeeType: kindOf(r.payee),
    });
    categories.push({ code: r.item, name: r.item, ...m, cents: r.cents });
  }
  if (mapped) {
    const unmapped = categories
      .filter((c) => c.rule === UNMAPPED_RULE)
      .reduce((s, c) => s + Math.abs(c.cents), 0);
    if (unmapped > MAX_UNMAPPED_SHARE * totalCents)
      throw new Error(
        `FY${fy}: ${(unmapped / totalCents).toFixed(4)} of dollars are in unmapped items: ${[
          ...new Set(categories.filter((c) => c.rule === UNMAPPED_RULE).map((c) => c.name)),
        ].join(", ")}`,
      );
    // Item names are published: none may read as a person's name.
    for (const name of new Set(categories.map((c) => c.name)))
      if (classifyName(name).kind === "person" && !PHX_ITEM_NAMES_REVIEWED.has(name))
        throw new Error(`FY${fy}: commitment item "${name}" reads as a person's name`);
  }

  const payees = buildPayees(
    [...y.payees.entries()].map(([name, cents]) => ({ name, cents })),
    totalCents,
    PHX_PRIVACY,
    PHX.topPayees,
    phxCleanName,
    // Who each department paid, for the payee ledger: the ledger rows name both.
    [...y.ledger.values()].map((r) => ({
      name: r.payee,
      cents: r.cents,
      agency: r.dept === "" ? NO_DEPARTMENT : r.dept,
    })),
  );
  printHeldForReview(fy, payees.heldForReview);
  const monthly = [...y.months.entries()]
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([month, cents]) => ({ month, cents }));

  const files = fileList(y);
  const sel = yearSelection(fy);
  const receipt = (query: string, note?: string) => ({
    sourceId: paymentsSourceId(fy),
    query,
    ...(note ? { note } : {}),
  });
  const notes: string[] = [
    `Counts are payment lines as published (${y.lines.toLocaleString("en-US")} this year), not checks: a payment charged to several commitment items is one line per item.`,
    `${y.negativeLines.toLocaleString("en-US")} lines are negative (credits and corrections), ${dollars(y.negativeCents)} in all; they are netted in every figure.`,
  ];
  const { year, redaction } = assembleYear({
    fiscalYear: fy,
    startMonth: PHX.fiscalYearStartMonth,
    kind: "City",
    complete: fy <= PHX.lastYear,
    precision: 1,
    totalCents,
    paymentCount: y.lines,
    agencies,
    agencyName,
    categories: mapped
      ? categories
      : {
          note: "Not mapped: until June 2015 the City's files put commitment items and project, program and grant names in the same column (2,540 distinct values in FY2015, against 340-380 a year from FY2016), so what the money bought cannot be read reliably. Totals, departments, payees and months are complete.",
        },
    payees,
    monthly,
    receipts: {
      total: receipt(`${PHX.datasetUrl} (${files}): ${sel}, amount summed`),
      byAgency: receipt(
        `${PHX.datasetUrl} (${files}): ${sel}, summed by department`,
        "Older spellings of a department's name are combined under its current name.",
      ),
      ...(mapped
        ? {
            byCategory: receipt(
              `${PHX.datasetUrl} (${files}): ${sel}, summed by commitment item`,
              "Commitment items are mapped by the rules in pipeline/checkbooks/phoenix/categories.ts; grant accounts are split by payee.",
            ),
          }
        : {}),
      payees: receipt(`${PHX.datasetUrl} (${files}): ${sel}, summed by vendor name`),
      monthly: receipt(`${PHX.datasetUrl} (${files}): ${sel}, summed by month of the payment date`),
    },
    notes,
  });
  return { year, redaction };
}

const manifestPath = () => join(REPO_ROOT, "data", "raw-manifests", `checkbooks-${PHX.code}.json`);

export const acfrRelPath = () => `${PHX.rawDir}/acfr/${PHX_ACFR.file}`;

async function fetchAcfr(options: CacheOptions): Promise<void> {
  await cacheFile(options, PHX_ACFR.url, acfrRelPath(), "City of Phoenix FY2025 ACFR");
}

async function main(): Promise<void> {
  checkRules(PHX_CATEGORY_RULES);
  const options = runOptions(PHX.code);
  options.fetchImpl = politeFetch(PHX.crawlDelayMs);
  const files = await fetchPhxFiles(options);
  if (!options.offline) await writeJsonIfChanged(manifestPath(), sortedManifest(options.manifest));
  const sums = await sumFiles(files);

  for (const [f, read] of sums.files) {
    if (read.lines === 0) throw new Error(`${f.relPath}: no payment lines`);
    if (read.totalRow !== null && read.totalRow !== read.cents)
      console.log(
        `${f.relPath}: total row ${dollars(read.totalRow)}, lines ${dollars(read.cents)} (difference ${dollars(read.totalRow - read.cents)})`,
      );
  }

  const years: CheckbookYear[] = [];
  const redactions: ReturnType<typeof assembleYear>["redaction"][] = [];
  const reconciliation: CheckbookReconciliation[] = [];
  const sources: Source[] = [];
  for (let fy = PHX.firstYear; fy <= PHX.lastYear; fy++) {
    const y = sums.years.get(fy);
    if (!y) throw new Error(`FY${fy}: no payment lines`);
    if (y.months.size !== 12) throw new Error(`FY${fy}: ${y.months.size} months`);
    const built = buildYear(y);
    years.push(built.year);
    redactions.push(built.redaction);
    reconciliation.push(...internalChecks(built.year, paymentsSourceId(fy)));
    const yearFiles = options.manifest.entries.filter((e) =>
      [...y.files].some((f) => f.relPath === e.path),
    );
    sources.push({
      id: paymentsSourceId(fy),
      name: "City of Phoenix, City Checkbook",
      dataset: `City Checkbook (phoenixopendata.com city-checkbook and city-checkbook26), the ${yearFiles.length} CSV files holding FY${fy} payments (${fileList(y)}), ${yearSelection(fy)}, every line summed; sha256 is of the sorted "<sha256>  <path>" lines of those cached files (data/raw-manifests/)`,
      url: [...y.files][0]!.dataset === "city-checkbook26" ? PHX.datasetUrl26 : PHX.datasetUrl,
      coversYear: fy,
      retrieved: yearFiles.map((f) => f.retrieved).sort()[0]!,
      sha256: filesDigest(yearFiles),
      terms: PHX.terms,
    });
    console.log(
      `FY${fy}: ${dollars(y.cents)} from ${y.lines.toLocaleString("en-US")} lines in ${y.files.size} files`,
    );
  }

  await fetchAcfr(options);
  const acfr = new Map<number, { amount: number; sourceId: string }>();
  for (const [key, thousands] of Object.entries(PHX_ACFR.totalExpendituresThousands))
    acfr.set(Number(key), { amount: thousands * 1000, sourceId: ACFR_SOURCE });
  sources.push(
    sourceFromManifest(options.manifest, acfrRelPath(), {
      id: ACFR_SOURCE,
      name: "City of Phoenix, Annual Comprehensive Financial Report",
      dataset: `FY2025 ACFR, Statistical Section, Table 4, "Changes in Fund Balances of Governmental Funds, Last Ten Fiscal Years", Total Expenditures, FY2016-FY2025 (${PHX_ACFR.pages}), in thousands: ${Object.entries(
        PHX_ACFR.totalExpendituresThousands,
      )
        .map(([fy, t]) => `FY${fy} $${t.toLocaleString("en-US")}`)
        .join(", ")}`,
      url: PHX_ACFR.url,
      coversYear: 2025,
      terms: `Public record (City of Phoenix, Finance Department, ${PHX_ACFR.pageUrl})`,
    }),
  );

  const census = censusStateSpending(REPO_ROOT, PHX.placeId, "city_government");
  reconciliation.push(
    ...ratioChecks("census_ratio", years, census, {
      low: CENSUS_BAND.min,
      high: CENSUS_BAND.max,
      maxDrift: 0.2,
      explanation: CENSUS_JUSTIFICATION,
      explainedYears: CENSUS_EXPLAINED,
    }),
    ...ratioChecks("state_ledger_ratio", years, acfr, {
      low: ACFR_BAND.min,
      high: ACFR_BAND.max,
      maxDrift: 0.2,
      explanation: ACFR_JUSTIFICATION,
      explainedYears: ACFR_EXPLAINED,
    }),
  );

  const file: CheckbookFile = {
    schemaVersion: 1,
    placeId: PHX.placeId,
    state: PHX.state,
    name: PHX.name,
    fiscalYearStartMonth: PHX.fiscalYearStartMonth,
    basis: `Every line of the City of Phoenix's City Checkbook CSVs on phoenixopendata.com (datasets city-checkbook and city-checkbook26), by fiscal year of the payment date, FY${PHX.firstYear}-FY${PHX.lastYear}.`,
    coverage: {
      firstYear: PHX.firstYear,
      lastYear: PHX.lastYear,
      latestCompleteYear: PHX.lastYear,
      missingYears: PHX_MISSING_YEARS,
      sourceTotal: {
        kind: "none",
        reason:
          "The portal publishes no total for a year: its CKAN API and datastore (/api/, /datastore/), which could sum the files, are disallowed by its robots.txt, and only six of the 117 files end with a total row of their own. Yearly totals were summed by hand from the files with a separate script (tests/checkbooks/phoenix.test.ts).",
      },
      scope: {
        includes: [
          "Payments by check and ACH recorded in the City Checkbook, every department, by the fiscal year (July to June) of the payment date, from FY2015 (July 2014): the payee, the department and the commitment item.",
          "Enterprise funds: Aviation (Sky Harbor airport), Water Services and Public Transit, with their construction contracts, raw water purchases and contracted bus and light rail operations.",
          "Debt service on general obligation bonds and City Improvement Corporation lease-purchase obligations, paid to the trustees and paying agents, including refunding.",
          "Housing Choice Voucher payments through the voucher administrator, emergency and utility assistance, grants to the regional transit bodies and nonprofits, insurance premiums and self-insurance, and court surcharges passed on to the State.",
        ],
        excludes: [
          "Wages and salaries: the City Checkbook has no payroll, and no pension contributions to the retirement systems.",
          "FY2014 and earlier (the files begin in January 2014, halfway through FY2014) and FY2027 (July 2026 on), still in progress.",
          "What the money bought in FY2015: that year's files mix commitment items with project and program names, so its categories are not reported.",
          "Names of people paid refunds, reimbursements, settlements, instruction and court restitution ('Court Restitution: Name withheld'): they are counted only as payments to individuals.",
        ],
      },
      censusRatioBand: {
        min: CENSUS_BAND.min,
        max: CENSUS_BAND.max,
        justification: `${CENSUS_JUSTIFICATION} This is the band set in pipeline/checkbooks/phoenix/run.ts.`,
      },
    },
    years,
    redactionLog: { rules: PRIVACY_RULES, years: redactions },
    reconciliation,
    notes: PHX_NOTES,
  };
  await writeOutputs(PHX.code, file, sources, options.manifest);
  const failed = reconciliation.filter((r) => r.status === "fail");
  console.log(
    `Wrote data/checkbooks/${PHX.placeId}.json: ${years.length} years, ${failed.length} failed checks`,
  );
  for (const r of reconciliation.filter((c) => c.ratio !== null))
    console.log(`${r.check} FY${r.fiscalYear}: ${r.ratio}`);
  if (process.argv.includes("--rules")) {
    // Console only: dollars by rule and item, to check the mapping by hand.
    for (const y of years)
      if (Array.isArray(y.byCategory))
        for (const cat of y.byCategory)
          for (const s of cat.stateCategories)
            console.log(`FY${y.fiscalYear}\t${cat.category}\t${s.rule}\t${s.name}\t${s.amount}`);
  }
}

const CENSUS_BAND = { min: 0.7, max: 1.2 } as const;
const CENSUS_JUSTIFICATION =
  "Census city-government general expenditure counts City payroll (police, fire and the other departments), which is not in the checkbook; the checkbook holds what Census leaves out of general expenditure: the water utility, debt principal and refunding escrows, insurance, and money passed on to the State. Payroll weighs more, so the checkbook usually sits below Census.";

const CENSUS_EXPLAINED: Readonly<Record<number, string>> = {
  2022: "FY2022: Census general expenditure fell from $3,163 million in FY2021 to $3,016 million while the checkbook rose by $187 million, mostly outside general expenditure or one-time: Water Services construction (construction-manager-at-risk contracts from $74 million to $182 million, other construction contracts from $45 million to $131 million), Public Transit professional services from $131 million to $246 million, a $60 million lease-purchase principal payment and a $47 million building purchase by Finance.",
};

const ACFR_BAND = { min: 0.8, max: 1.3 } as const;
const ACFR_JUSTIFICATION =
  "Expected gap: the checkbook holds the airport's, the water system's and other enterprise funds' payments (construction, raw water, operations) and their debt service, which are outside the governmental funds; the governmental funds' expenditures hold City payroll, which is not in the checkbook.";
const ACFR_EXPLAINED: Readonly<Record<number, string>> = {
  2019: "FY2019: Aviation's and Water Services' payments (enterprise funds, outside the governmental funds) rose from $730 million in FY2018 to $1,050 million, mostly construction (the airport's construction-manager-at-risk contracts from $47 million to $178 million, and job order contracts from $2 million to $153 million), while the governmental funds' expenditures were flat ($2,531 million in FY2018, $2,530 million in FY2019).",
};

const PHX_NOTES: string[] = [
  "The City's fiscal year runs July to June and is named for the year it ends: FY2025 is July 2024 to June 2025. Each year is every line whose payment date falls in it, whichever file holds it.",
  "Each line is a payment charged to one commitment item (the City's budget account, named in 20 characters without a number) of one department. The City Checkbook publishes no fund, account number or payment number.",
  "Wages and salaries are not in the City Checkbook, nor are pension contributions to the retirement systems; payments to insurers and benefit plans are.",
  "Debt service, including payments into refunding escrows, is paid to the trustees and paying agents (US Bank Trust, Bank of New York Mellon) under 'Amt Prv-Lng-Trm Oblg' and related items: $0.5-0.6 billion a year.",
  "Housing Choice Voucher payments are made through the voucher administrator (Arizona Quadel Consulting, then Quadel Holding) under 'Cash-Fiscal Agents', from FY2019; they are counted as aid to individuals.",
  "Public Transit's grants and subsidies to Valley Metro Rail and the Regional Public Transportation Authority, and its cost shares with neighboring cities, are counted as aid to local governments; its contracts for bus and light rail operations (Transdev, First Transit, MV Transportation, Valley Metro Rail) as contractors.",
  "Court surcharges and other money collected for the State and County and passed on, refunds, unclaimed property, settlements and balance-sheet items (warrants payable, clearing accounts, imprest accounts) are counted under Other.",
  "The City withholds the names of people paid court restitution ('Court Restitution: Name withheld'); they are counted with payments to individuals. Other people are listed by name in the City's data; they are counted only in payments to individuals.",
  "The name detector reads some organizations as people, so they are counted with payments to individuals: the largest is Booker T. Washington (published 'BOOKER T WASHINGTON', paid under Human Services' special contractual services), $1.2-6.3 million a year, then L.N. Curtis & Sons (published 'LN CURTIS & SONS', fire equipment), $0.4-1.7 million a year, and law firms named for their partners.",
  "FY2015's categories are not reported: until June 2015 the files mix commitment items with project, program and grant names in one column.",
  "Six files end with a row holding only their total. Five equal the sum of their lines; the June 2018 file's total row is $5,352.00 more than its lines, which are what is counted.",
  "Amounts are dollars and cents, summed exactly; negative lines are netted.",
];

if (import.meta.url === `file://${process.argv[1]}`) await main();
