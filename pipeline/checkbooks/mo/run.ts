// Missouri checkbook: npx tsx pipeline/checkbooks/mo/run.ts [--offline] [--review]
// Reads the Missouri Accountability Portal's yearly expenditure files (FY2000 to the latest complete
// fiscal year), sums them by agency, category and vendor, checks each year against MAP's own
// "Payments by Agency" page, compares the totals with Census and the State's FY2025 ACFR, and
// writes data/checkbooks/29.json.
import type { Source } from "../../../schema/types.ts";
import type {
  CheckbookFile,
  CheckbookReconciliation,
  CheckbookYear,
} from "../../../schema/checkbook.ts";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { assembleYear, type CategoryInput } from "../lib/assemble.ts";
import { centsToDollars } from "../lib/apportion.ts";
import { checkRules, mapCategory, UNMAPPED_RULE } from "../lib/category-map.ts";
import { censusStateSpending } from "../lib/census.ts";
import { printHeldForReview, REPO_ROOT, runOptions, writeOutputs } from "../lib/output.ts";
import { GrantPayees } from "../lib/grant-rows.ts";
import { buildPayees, type PayeeInput } from "../lib/privacy.ts";
import { PRIVACY_RULES } from "../lib/rules-text.ts";
import { internalChecks, ratioChecks, sourceTotalCheck, type RatioBand } from "../lib/reconcile.ts";
import { sourceFromManifest } from "../lib/sources.ts";
import { cacheFile, type CacheOptions } from "../lib/stream-download.ts";
import { MO_CATEGORY_RULES, moPayeeType } from "./categories.ts";
import { MO, MO_ACFR, MO_ACFR_EXPENSES, moAgencyName, MO_PRIVACY } from "./config.ts";
import {
  agencyPagePath,
  agencyPageUrl,
  cacheMoYear,
  fileUrl,
  moRows,
  parseAgencyPage,
} from "./fetch.ts";

/** Largest share of a year's dollars allowed to fall to the "unmapped" rule. */
const MAX_UNMAPPED_SHARE = 0.001;
const ACFR_SOURCE = "mo-acfr-fy2025";

export const MO_CENSUS_BAND: RatioBand = {
  low: 0.6,
  high: 0.95,
  maxDrift: 0.1,
  explanation:
    "Expected gap: Census general expenditure counts state payroll and fringe benefits, which are not in MAP's expenditure files, and the spending public universities and other units record from their own revenue (MAP shows only the State's payments to them); the checkbook includes debt principal, loans made, lottery prizes and distributions between state accounts, which Census leaves out.",
};

export const MO_ACFR_BAND: RatioBand = {
  low: 0.75,
  high: 1.1,
  maxDrift: 0.1,
  explanation:
    "Expected gap: the ACFR's governmental activities expenses are on the accrual basis and include payroll, fringe benefits and pension contributions, which are not in MAP's expenditure files, and depreciation; the checkbook holds cash paid out, including debt principal, loans made and capital purchases, which are not expenses in the ACFR.",
};

const sourceId = (fy: number) => `mo-map-expenditures-fy${fy}`;

interface YearData {
  fiscalYear: number;
  totalCents: number;
  lines: number;
  agencies: Map<string, number>;
  ledger: Map<
    string,
    { agency: string; category: string; detail: string; type: string; cents: number }
  >;
  /** The ledger's grant rows by vendor (data/checkbooks/grants/). */
  grants: GrantPayees;
  payees: Map<string, number>;
  /** Agency and payee, joined by "\u0000": who each agency paid, for the payee ledger. */
  pairs: Map<string, number>;
  page: { asOf: string; agencies: { name: string; cents: number }[] };
}

function moCategory(agency: string, category: string, detail: string, type: string) {
  return mapCategory(MO_CATEGORY_RULES, {
    code: detail,
    name: `${category}: ${detail}`,
    agency,
    payeeType: type,
  });
}

const grantKeys = new Map<string, boolean>();
/** Whether a ledger row maps to Grants to organizations, asked once per row key. */
function isGrant(agency: string, category: string, detail: string, type: string): boolean {
  const key = `${agency}|${category}|${detail}|${type}`;
  let g = grantKeys.get(key);
  if (g === undefined) {
    g = moCategory(agency, category, detail, type).category === "grants_to_organizations";
    grantKeys.set(key, g);
  }
  return g;
}

async function readYear(
  options: CacheOptions,
  fy: number,
  types: Map<string, string>,
): Promise<YearData> {
  await cacheMoYear(options, fy);
  const d: YearData = {
    fiscalYear: fy,
    totalCents: 0,
    lines: 0,
    agencies: new Map(),
    ledger: new Map(),
    grants: new GrantPayees(),
    payees: new Map(),
    pairs: new Map(),
    page: parseAgencyPage(readFileSync(join(REPO_ROOT, agencyPagePath(fy)), "utf8"), fy),
  };
  for await (const r of moRows(REPO_ROOT, fy)) {
    if (r.fiscalYear !== fy) throw new Error(`FY${fy}: a line for fiscal year ${r.fiscalYear}`);
    d.totalCents += r.cents;
    d.lines += 1;
    d.agencies.set(r.agency, (d.agencies.get(r.agency) ?? 0) + r.cents);
    let type = types.get(r.vendor);
    if (type === undefined) {
      type = moPayeeType(r.vendor);
      types.set(r.vendor, type);
    }
    const key = `${r.agency}|${r.category}|${r.detail}|${type}`;
    const prev = d.ledger.get(key);
    if (prev) prev.cents += r.cents;
    else
      d.ledger.set(key, {
        agency: r.agency,
        category: r.category,
        detail: r.detail,
        type,
        cents: r.cents,
      });
    if (isGrant(r.agency, r.category, r.detail, type))
      d.grants.add(key, r.agency, r.vendor, r.cents);
    d.payees.set(r.vendor, (d.payees.get(r.vendor) ?? 0) + r.cents);
    const pair = `${r.agency}\u0000${r.vendor}`;
    d.pairs.set(pair, (d.pairs.get(pair) ?? 0) + r.cents);
  }
  return d;
}

/** MAP's agency page against the file, agency by agency: the independent total. */
function pageCents(d: YearData): number {
  const page = new Map<string, number>();
  for (const a of d.page.agencies) page.set(a.name, (page.get(a.name) ?? 0) + a.cents);
  const names = new Set([...page.keys(), ...d.agencies.keys()]);
  for (const n of names)
    if ((page.get(n) ?? 0) !== (d.agencies.get(n) ?? 0))
      throw new Error(
        `FY${d.fiscalYear}: ${n} is ${page.get(n) ?? 0} cents on MAP's agency page and ${d.agencies.get(n) ?? 0} in the file`,
      );
  return [...page.values()].reduce((s, c) => s + c, 0);
}

function buildYear(d: YearData): {
  year: CheckbookYear;
  redaction: ReturnType<typeof assembleYear>["redaction"];
  pageCents: number;
} {
  const fy = d.fiscalYear;
  const independent = pageCents(d);
  const categories: CategoryInput[] = d.grants.split(
    [...d.ledger].map(([key, r]) => {
      const name = `${r.category}: ${r.detail}`;
      const mapped = moCategory(r.agency, r.category, r.detail, r.type);
      return { key, row: { code: r.detail, name, ...mapped, cents: r.cents } };
    }),
  );
  const unmapped = categories
    .filter((c) => c.rule === UNMAPPED_RULE)
    .reduce((s, c) => s + Math.abs(c.cents), 0);
  if (unmapped > MAX_UNMAPPED_SHARE * d.totalCents)
    throw new Error(
      `FY${fy}: ${(unmapped / d.totalCents).toFixed(4)} of dollars are in unmapped details`,
    );

  const payeeInputs: PayeeInput[] = [...d.payees].map(([name, cents]) => ({ name, cents }));
  const payees = buildPayees(
    payeeInputs,
    d.totalCents,
    MO_PRIVACY,
    MO.topPayees,
    (s) => s,
    [...d.pairs].map(([k, cents]) => {
      const [agency = "", name = ""] = k.split("\u0000");
      return { name, cents, agency };
    }),
  );
  printHeldForReview(fy, payees.heldForReview);

  const file = `${fileUrl(fy)} (Expenditures ${fy}.txt, served as EXP_${fy}.txt by the page's "Expenditures ${fy}" link)`;
  const receipt = (query: string, note?: string) => ({
    sourceId: sourceId(fy),
    query,
    ...(note ? { note } : {}),
  });
  const { year, redaction } = assembleYear({
    fiscalYear: fy,
    startMonth: MO.fiscalYearStartMonth,
    complete: fy <= MO.lastYear,
    precision: 1,
    totalCents: d.totalCents,
    paymentCount: null,
    agencies: [...d.agencies].map(([name, cents]) => ({ name, cents, count: null })),
    agencyName: moAgencyName,
    categories,
    payees,
    monthly: {
      note: "MAP's files give each vendor's total for the fiscal year, without payment dates, so payments cannot be split by month.",
    },
    receipts: {
      total: receipt(
        agencyPageUrl(fy),
        `Sum of the Payments Total column of MAP's Payments by Agency page for fiscal year ${fy} (as of ${d.page.asOf}); every agency equals the file's sum for that agency.`,
      ),
      byAgency: receipt(`${file}: every line, Payments Total summed by Agency Name`),
      byCategory: receipt(
        `${file}: every line, Payments Total summed by Agency Name, Category Description and Detail Description`,
        "Details mapped to categories by the rules in pipeline/checkbooks/mo/categories.ts; for grant-like details the payee kind is read from Vendor Name.",
      ),
      payees: receipt(`${file}: every line, Payments Total summed by Vendor Name`),
    },
    notes: [],
  });
  return { year, redaction, pageCents: independent };
}

const NOTES = [
  "Each line of MAP's files is one vendor's total for the fiscal year within an agency, category and detail, not a single payment, so the file has no payment counts and no payment dates.",
  "Payroll and fringe benefits are not in MAP's expenditure files (MAP's site information); state employee pay is published separately on MAP's Employees pages.",
  "Medicaid (MO HealthNet) claims are recorded under the label 'RECIPIENTS OF MEDICAL ASST' and the Department of Mental Health's purchases for its clients under 'RECIPIENTS OF MENTAL HLTH ASST', not by provider; with payments through the State Treasurer's accounts of the Departments of Social Services and of Health and Senior Services ('STO DSS' and the like), procurement-card bills and a miscellaneous-vendors line, they are shown as not itemized, under MAP's labels.",
  "MAP withholds the names of people paid public assistance, crime victims' compensation, workers' compensation and Second Injury Fund benefits, unemployment and other assistance ('RECIPIENTS OF PUBLIC ASST' and the like); these are counted with payments to individuals.",
  "Procurement-card purchases are recorded as payments to 'PROCUREMENT CARD PAYMENT' (the bank), not to the merchants (MAP's site information).",
  "Vendor names are the names on the checks, cut to 30 characters by MAP, and are shown as MAP records them.",
  "Agency names are MAP's current names for every year (for example 'COMMERCE AND INSURANCE' from FY2000).",
  "Distributions to other state agencies, which spend them again, are counted as transfers between state accounts.",
  "Negative lines (refunds and corrections within a year, a few dozen a year) are kept, as MAP publishes them; check cancellations after a year closes are in a separate MAP file and are not subtracted.",
];

const SCOPE = {
  includes: [
    "Every payment line in MAP's yearly expenditure files, FY2000 to FY2026: payments for goods, services and program disbursements made through the statewide financial system by the 16 executive departments, the six statewide elected officials' offices, the Legislature and the Judiciary.",
    "Medicaid (MO HealthNet) claims and the Department of Mental Health's purchases for its clients, recorded under MAP's labels, not by provider.",
    "State aid to school districts, colleges and universities, and local governments; debt service and loans made; lottery prizes MAP records; distributions to other state agencies.",
    "Procurement-card purchases, recorded as one payee (the bank).",
  ],
  excludes: [
    "State payroll and fringe benefits, which MAP's expenditure files do not hold.",
    "Spending that public universities and other units record from their own revenue in their own books: only the State's payments to them are here.",
    "Payments the State makes outside the statewide financial system that are not reported to MAP, such as most lottery prizes and unemployment benefits.",
    "Check cancellations after a fiscal year closes (MAP lists them in a separate file).",
    "FY2027, still in progress.",
    "Names of people and of payees MAP withholds: they are counted together as payments to individuals.",
  ],
};

async function main(): Promise<void> {
  checkRules(MO_CATEGORY_RULES);
  const options = runOptions(MO.st);
  const years: CheckbookYear[] = [];
  const redactions: ReturnType<typeof assembleYear>["redaction"][] = [];
  const reconciliation: CheckbookReconciliation[] = [];
  const sources: Source[] = [];
  const types = new Map<string, string>();
  for (let fy = MO.firstYear; fy <= MO.lastYear; fy++) {
    const data = await readYear(options, fy, types);
    const { year, redaction, pageCents } = buildYear(data);
    years.push(year);
    redactions.push(redaction);
    reconciliation.push(...internalChecks(year, sourceId(fy)));
    reconciliation.push(sourceTotalCheck(year, centsToDollars(pageCents), sourceId(fy)));
    sources.push(
      sourceFromManifest(options.manifest, `${MO.rawDir}/fy${fy}/`, {
        id: sourceId(fy),
        name: "Missouri Office of Administration, Missouri Accountability Portal expenditures",
        dataset: `Missouri Accountability Portal (MAP) Data Download "Expenditures ${fy}.txt" (pipe-delimited; each vendor's payments for fiscal year ${fy} by agency, category and detail, as of ${data.page.asOf}) and MAP's Payments by Agency page for fiscal year ${fy} (${agencyPageUrl(fy)}), summed as each figure's receipt says`,
        url: MO.downloadPage,
        coversYear: fy,
        terms:
          "Open record under the Missouri Sunshine Law (Chapter 610, RSMo), published by the Office of Administration on the Missouri Accountability Portal",
      }),
    );
    console.log(`FY${fy}: $${year.total.toLocaleString("en-US")} (${data.lines} lines)`);
  }

  await cacheFile(options, MO_ACFR.url, MO_ACFR.path, "ACFR FY2025");
  sources.push(
    sourceFromManifest(options.manifest, MO_ACFR.path, {
      id: ACFR_SOURCE,
      name: "Missouri Office of Administration, Annual Comprehensive Financial Report FY2025",
      dataset: `Statistical section, "Changes in Net Position, Fiscal Years 2016-2025" (printed pages ${MO_ACFR.printedPages}, PDF pages ${MO_ACFR.pdfPages}), row "Total Expenses" of Governmental Activities, FY2016-FY2025 (FY2024 as restated), in thousands`,
      url: MO_ACFR.url,
      coversYear: 2025,
      terms: "Public record of the State of Missouri",
    }),
  );
  reconciliation.push(
    ...ratioChecks("census_ratio", years, censusStateSpending(REPO_ROOT, MO.fips), MO_CENSUS_BAND),
    ...ratioChecks(
      "state_ledger_ratio",
      years,
      new Map(
        Object.entries(MO_ACFR_EXPENSES).map(([fy, thousands]) => [
          Number(fy),
          { amount: thousands * 1000, sourceId: ACFR_SOURCE },
        ]),
      ),
      MO_ACFR_BAND,
    ),
  );

  const census = reconciliation.filter((r) => r.check === "census_ratio");
  const ratios = census.map((r) => r.ratio ?? 0);
  const observed = `Observed FY${census[0]?.fiscalYear}-FY${census.at(-1)?.fiscalYear}: ${Math.min(...ratios).toFixed(2)}-${Math.max(...ratios).toFixed(2)}.`;
  const file: CheckbookFile = {
    schemaVersion: 1,
    placeId: MO.fips,
    state: MO.postal,
    name: MO.name,
    fiscalYearStartMonth: MO.fiscalYearStartMonth,
    basis: `Each vendor's yearly payments in the Missouri Accountability Portal's expenditure files (Expenditures ${MO.firstYear}.txt to Expenditures ${MO.lastYear}.txt, MAP Data Download), summed by fiscal year and checked against MAP's Payments by Agency pages.`,
    coverage: {
      firstYear: MO.firstYear,
      lastYear: MO.lastYear,
      latestCompleteYear: MO.lastYear,
      missingYears: [],
      scope: SCOPE,
      censusRatioBand: {
        min: MO_CENSUS_BAND.low,
        max: MO_CENSUS_BAND.high,
        justification: `${MO_CENSUS_BAND.explanation.replace(/^Expected gap: /, "")} ${observed} This is the band set in pipeline/checkbooks/mo/run.ts.`,
      },
    },
    years,
    redactionLog: { rules: PRIVACY_RULES, years: redactions },
    reconciliation,
    notes: NOTES,
  };
  await writeOutputs(MO.st, file, sources, options.manifest);
  const failed = reconciliation.filter((r) => r.status === "fail");
  console.log(
    `Wrote data/checkbooks/${MO.fips}.json: ${years.length} years, ${failed.length} failed checks`,
  );
}

await main();
