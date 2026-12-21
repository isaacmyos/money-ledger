// Washington checkbook: npx tsx pipeline/checkbooks/wa/run.ts [--offline] [--review]
// Reads the Open Checkbook's vendor-payment workbooks (one Excel file per biennium, 2013-15 to
// 2025-27) from the Legislature's Fiscal Information site, sums them by fiscal year, agency,
// sub-object, payee and month, compares the totals with Census and the State's FY2026 ACFR, and
// writes data/checkbooks/53.json.
import type { Source } from "../../../schema/types.ts";
import type {
  CheckbookFile,
  CheckbookReconciliation,
  CheckbookYear,
} from "../../../schema/checkbook.ts";
import { assembleYear, type CategoryInput } from "../lib/assemble.ts";
import { checkRules, mapCategory, UNMAPPED_RULE } from "../lib/category-map.ts";
import { censusStateSpending } from "../lib/census.ts";
import { printHeldForReview, REPO_ROOT, runOptions, writeOutputs } from "../lib/output.ts";
import { GrantPayees } from "../lib/grant-rows.ts";
import { buildPayees, type PayeeInput } from "../lib/privacy.ts";
import { PRIVACY_RULES } from "../lib/rules-text.ts";
import { internalChecks, ratioChecks, type RatioBand } from "../lib/reconcile.ts";
import { sourceFromManifest } from "../lib/sources.ts";
import type { FetchContext } from "../../lib/fetch/index.ts";
import { WA_CATEGORY_RULES, waPayeeType } from "./categories.ts";
import {
  afrsPersonForm,
  BIENNIA,
  bienniumCode,
  bienniumOf,
  calendarMonth,
  PERSON_FORM_TYPE,
  PUBLIC_BODY_TYPE,
  WA,
  WA_PRIVACY,
  WA_TERMS,
  waAgencyName,
  waDisplayName,
  workbookPath,
  workbookUrl,
} from "./config.ts";
import { cacheWaBiennium, waRows } from "./fetch.ts";
import { WA_ACFR, WA_ACFR_EXPENDITURES } from "./acfr.ts";
import { entryOf } from "../../../shared/must.ts";

/** Largest share of a year's dollars allowed to fall to the "unmapped" rule. */
const MAX_UNMAPPED_SHARE = 0.001;
const ACFR_SOURCE = "wa-ofm-acfr-fy2026";

export const WA_CENSUS_BAND: RatioBand = {
  low: 0.3,
  high: 0.6,
  maxDrift: 0.1,
  explanation:
    "Expected gap: the Open Checkbook leaves out, by LEAP's own disclaimer, state employee salaries and benefits, state apportionment payments to school districts (the largest item of state aid), debt service, revenue refunds, and payments made through other systems: the universities' and colleges' own payments, workers' compensation and lottery prizes, and some DSHS client payments. Census general expenditure counts all of these except refunds, so the checkbook is about two-fifths to a half of it. The checkbook includes payments one state agency makes to another, which Census nets out.",
};

export const WA_ACFR_BAND: RatioBand = {
  low: 0.35,
  high: 0.65,
  maxDrift: 0.1,
  explanation:
    "Expected gap: the ACFR's governmental funds expenditures include payroll and benefits, state apportionment to school districts, debt service and the universities' own spending, none of which are in the Open Checkbook; the checkbook includes payments from proprietary funds and payments between state agencies, which the governmental funds statement does not count as expenditures.",
};

const sourceId = (fy: number) => `wa-leap-vendor-payments-fy${fy}`;

interface YearData {
  fiscalYear: number;
  totalCents: number;
  lines: number;
  negativeLines: number;
  agencies: Map<string, number>;
  ledger: Map<
    string,
    {
      agencyCode: string;
      object: string;
      code: string;
      name: string;
      type: string;
      cents: number;
    }
  >;
  /** The ledger's grant rows by agency and payee (data/checkbooks/grants/). */
  grants: GrantPayees;
  /** Keyed by the state type the row gives the vendor and the vendor as written. */
  payees: Map<string, { name: string; stateType: string | null; cents: number }>;
  /** Agency and payee, joined by "\u0000": who each agency paid, for the payee ledger. */
  pairs: Map<string, number>;
  months: Map<string, number>;
}

function emptyYear(fy: number): YearData {
  return {
    fiscalYear: fy,
    totalCents: 0,
    lines: 0,
    negativeLines: 0,
    agencies: new Map(),
    ledger: new Map(),
    grants: new GrantPayees(),
    payees: new Map(),
    pairs: new Map(),
    months: new Map(),
  };
}

function waCategory(code: string, name: string, agencyCode: string, object: string, type: string) {
  return mapCategory(WA_CATEGORY_RULES, {
    code,
    name,
    agency: agencyCode,
    program: object,
    payeeType: type,
  });
}

const grantKeys = new Map<string, boolean>();
/** Whether a ledger row maps to Grants to organizations, asked once per row key. */
function isGrant(
  key: string,
  code: string,
  name: string,
  agencyCode: string,
  object: string,
  type: string,
): boolean {
  let g = grantKeys.get(key);
  if (g === undefined) {
    g = waCategory(code, name, agencyCode, object, type).category === "grants_to_organizations";
    grantKeys.set(key, g);
  }
  return g;
}

/** Read one biennium's workbook into its two fiscal years. */
async function readBiennium(
  options: FetchContext,
  firstFy: number,
  types: Map<string, { type: string; stateType: string | null }>,
): Promise<Map<number, YearData>> {
  await cacheWaBiennium(options, firstFy);
  const years = new Map<number, YearData>();
  for await (const r of waRows(REPO_ROOT, firstFy)) {
    if (r.fiscalYear > WA.lastYear) continue; // the year in progress
    let d = years.get(r.fiscalYear);
    if (!d) {
      d = emptyYear(r.fiscalYear);
      years.set(r.fiscalYear, d);
    }
    d.totalCents += r.cents;
    d.lines += 1;
    if (r.cents < 0) d.negativeLines += 1;
    d.agencies.set(r.agency, (d.agencies.get(r.agency) ?? 0) + r.cents);
    const month = calendarMonth(firstFy, r.fmonth);
    d.months.set(month, (d.months.get(month) ?? 0) + r.cents);

    let kind = types.get(r.vendor);
    if (kind === undefined) {
      const type = waPayeeType(r.vendor);
      // The AFRS person form is the state's own mark of a person; a name that only reads as a
      // person's is withheld by lib/privacy.ts on its own.
      const stateType = afrsPersonForm(r.vendor)
        ? PERSON_FORM_TYPE
        : ["college", "school", "state_agency", "government"].includes(type)
          ? PUBLIC_BODY_TYPE
          : null;
      kind = { type, stateType };
      types.set(r.vendor, kind);
    }
    const { type, stateType } = kind;
    const key = `${r.agencyCode}|${r.subobject}|${r.subobjectName}|${type}`;
    const prev = d.ledger.get(key);
    if (prev) prev.cents += r.cents;
    else
      d.ledger.set(key, {
        agencyCode: r.agencyCode,
        object: r.object,
        code: r.subobject,
        name: r.subobjectName,
        type,
        cents: r.cents,
      });
    if (isGrant(key, r.subobject, r.subobjectName, r.agencyCode, r.object, type))
      d.grants.add(key, r.agency, r.vendor, r.cents);

    const pkey = `${stateType ?? ""}|${r.vendor}`;
    const p = d.payees.get(pkey);
    if (p) p.cents += r.cents;
    else d.payees.set(pkey, { name: r.vendor, stateType, cents: r.cents });
    const pair = `${r.agency}\u0000${r.vendor}`;
    d.pairs.set(pair, (d.pairs.get(pair) ?? 0) + r.cents);
  }
  return years;
}

function buildYear(d: YearData): {
  year: CheckbookYear;
  redaction: ReturnType<typeof assembleYear>["redaction"];
} {
  const fy = d.fiscalYear;
  const categories: CategoryInput[] = d.grants.split(
    [...d.ledger].map(([key, r]) => ({
      key,
      row: {
        code: r.code,
        name: r.name,
        ...waCategory(r.code, r.name, r.agencyCode, r.object, r.type),
        cents: r.cents,
      },
    })),
  );
  const unmapped = categories
    .filter((c) => c.rule === UNMAPPED_RULE)
    .reduce((s, c) => s + Math.abs(c.cents), 0);
  if (unmapped > MAX_UNMAPPED_SHARE * d.totalCents) {
    const codes = [
      ...new Set(categories.filter((c) => c.rule === UNMAPPED_RULE).map((c) => c.code)),
    ];
    throw new Error(
      `FY${fy}: ${(unmapped / d.totalCents).toFixed(4)} of dollars are in unmapped sub-objects: ${codes.join(", ")}`,
    );
  }

  const payeeInputs: PayeeInput[] = [...d.payees.values()].map((p) => ({
    name: p.name,
    cents: p.cents,
    stateType: p.stateType,
  }));
  const payees = buildPayees(
    payeeInputs,
    d.totalCents,
    WA_PRIVACY,
    WA.topPayees,
    waDisplayName,
    // Who each agency paid, for the payee ledger.
    [...d.pairs].map(([k, cents]) => {
      const [agency = "", name = ""] = k.split("\u0000");
      return { name, cents, agency };
    }),
  );
  printHeldForReview(fy, payees.heldForReview);

  const url = workbookUrl(bienniumOf(fy));
  const file = `${url}: the sheet of fiscal year ${fy} (every row with FY ${fy})`;
  const receipt = (query: string, note?: string) => ({
    sourceId: sourceId(fy),
    query,
    ...(note ? { note } : {}),
  });
  const notes: string[] = [];
  if (d.negativeLines > 0)
    notes.push(
      `${d.negativeLines.toLocaleString("en-US")} rows are negative (refunds and corrections) and are kept as published.`,
    );
  const { year, redaction } = assembleYear({
    fiscalYear: fy,
    startMonth: WA.fiscalYearStartMonth,
    complete: fy <= WA.lastYear,
    precision: 1,
    totalCents: d.totalCents,
    paymentCount: null,
    agencies: [...d.agencies].map(([name, cents]) => ({ name, cents, count: null })),
    agencyName: waAgencyName,
    categories,
    payees,
    monthly: [...d.months].map(([month, cents]) => ({ month, cents })),
    receipts: {
      total: receipt(`${file}, Amount summed`),
      byAgency: receipt(`${file}, Amount summed by Agency`),
      byCategory: receipt(
        `${file}, Amount summed by Agy, Object and Subobj`,
        "Sub-objects mapped to categories by the rules in pipeline/checkbooks/wa/categories.ts; for grants and payments to other agencies the payee kind is read from Vendor.",
      ),
      payees: receipt(`${file}, Amount summed by Vendor`),
      monthly: receipt(
        `${file}, Amount summed by FMonth (month 1 is July of the biennium's first year)`,
      ),
    },
    notes,
  });
  return { year, redaction };
}

const NOTES = [
  "Each row of LEAP's vendor-payment workbooks is the sum of one agency's payments to one vendor under one sub-object in one month, not a single payment, so no payment counts are given.",
  "Per LEAP's disclaimer, the Open Checkbook leaves out state employee salaries and benefits, payments exempt from disclosure, state apportionment payments to school districts, state debt service payments, revenue refunds, and payments made through other state payment systems (lottery prizes, workers' compensation, the universities' and colleges' own payments, and some DSHS client payments).",
  "LEAP does not withhold names within the checkbook. Payees written in AFRS's person form ('LAST  FIRST', 'LAST, FIRST') and names that read as a person's are counted with payments to individuals and never named.",
  "Payments from one state agency to another (central service charges for facilities, data processing, legal services and the like, and grants passed to another agency) are counted as transfers between state accounts; the receiving agency's own payments may appear again.",
  "The Health Care Authority's payments to managed-care plans and providers are counted as people's medical care. Other agencies' payments to providers for services to clients (DSHS long-term care and developmental disability services, DCYF child care) are counted as aid to individuals.",
  "Six agencies changed their label between biennia while keeping their agency code (for example Consolidated Technology Services, now Washington Technology Solutions); each is shown under its latest label.",
  "Negative rows (refunds and corrections within the year) are kept, as LEAP publishes them.",
  "The name detector errs toward privacy: a few organizations whose names hold a given name are counted with payments to individuals, the largest being the University of Washington's grant and contract accounting office ('UW-GRANT & CONTRACT ACCOUNTING', about $500 million over FY2014-FY2026 and FY2027 to date), whose payments are still counted as money sent to colleges in the categories.",
];

const SCOPE = {
  includes: [
    "Every row of LEAP's Open Checkbook vendor-payment workbooks for FY2014 to FY2026: payments state agencies make through AFRS, the state's accounting system, to vendors, providers, local governments, tribes, nonprofits and people.",
    "Medicaid payments by the Health Care Authority to managed-care plans and providers.",
    "Client services paid to providers by DSHS and DCYF, grants to local governments and organizations, capital construction, contracts, goods and services.",
    "Payments one state agency makes to another, counted as transfers between state accounts.",
    "Payments to people, counted only as one total, never by name.",
  ],
  excludes: [
    "State employee salaries and benefits.",
    "State apportionment payments to school districts.",
    "State debt service payments and revenue refunds.",
    "Payments made through other state payment systems: the universities' and colleges' own payments, workers' compensation, lottery prizes, and some DSHS client payments.",
    "Payments exempt from disclosure under state and federal law.",
    "FY2012-FY2013: LEAP publishes no workbook before the 2013-15 biennium.",
    "FY2027, still in progress.",
    "Names of people: they are counted together as payments to individuals.",
  ],
};

async function main(): Promise<void> {
  checkRules(WA_CATEGORY_RULES);
  const options = runOptions(WA);
  const years: CheckbookYear[] = [];
  const redactions: ReturnType<typeof assembleYear>["redaction"][] = [];
  const reconciliation: CheckbookReconciliation[] = [];
  const sources: Source[] = [];
  const types = new Map<string, { type: string; stateType: string | null }>();
  for (const firstFy of BIENNIA) {
    const data = await readBiennium(options, firstFy, types);
    for (const fy of [...data.keys()].sort()) {
      const d = entryOf(data, fy);
      const { year, redaction } = buildYear(d);
      years.push(year);
      redactions.push(redaction);
      reconciliation.push(...internalChecks(year, sourceId(fy)));
      const code = bienniumCode(firstFy);
      sources.push(
        sourceFromManifest(options.manifest, workbookPath(firstFy), {
          id: sourceId(fy),
          name: "Washington State Legislature LEAP Committee, Fiscal Information Open Checkbook",
          dataset: `Vendor payments workbook for the ${code.slice(0, 2)}-${code.slice(2)} biennium (VendorPayments${code}.xlsx: payments summed by month, agency, object, sub-object and vendor), fiscal year ${fy}, summed as each figure's receipt says`,
          url: workbookUrl(firstFy),
          coversYear: fy,
          terms: WA_TERMS,
        }),
      );
      console.log(
        `FY${fy}: $${year.total.toLocaleString("en-US")} (${d.lines} rows, ${d.negativeLines} negative)`,
      );
    }
  }

  sources.push({
    id: ACFR_SOURCE,
    name: "Washington State Office of Financial Management, Annual Comprehensive Financial Report FY2026",
    dataset: `Statistical Section, Schedule 4 "Revenues, Expenditures, and Other Financing Sources (Uses), All Governmental Fund Types, Last Ten Fiscal Years" (printed page ${WA_ACFR.printedPage}, PDF page ${WA_ACFR.pdfPage}), row "Total Expenditures", FY2017-FY2026, in millions of dollars. Read in a browser: ofm.wa.gov refuses requests from our workspace (HTTP 403), so the PDF is not cached; sha256 and size were computed in the browser.`,
    url: WA_ACFR.url,
    coversYear: 2026,
    retrieved: WA_ACFR.retrieved,
    sha256: WA_ACFR.sha256,
    terms: "Public record of the State of Washington",
  });
  reconciliation.push(
    ...ratioChecks("census_ratio", years, censusStateSpending(REPO_ROOT, WA.fips), WA_CENSUS_BAND),
    ...ratioChecks(
      "state_ledger_ratio",
      years,
      new Map(
        Object.entries(WA_ACFR_EXPENDITURES).map(([fy, millions]) => [
          Number(fy),
          { amount: millions * 1_000_000, sourceId: ACFR_SOURCE },
        ]),
      ),
      WA_ACFR_BAND,
    ),
  );

  const census = reconciliation.filter((r) => r.check === "census_ratio");
  const ratios = census.map((r) => r.ratio ?? 0);
  const observed = `Observed FY${census[0]?.fiscalYear}-FY${census.at(-1)?.fiscalYear}: ${Math.min(...ratios).toFixed(2)}-${Math.max(...ratios).toFixed(2)}.`;
  const file: CheckbookFile = {
    schemaVersion: 1,
    placeId: WA.fips,
    state: WA.postal,
    name: WA.name,
    fiscalYearStartMonth: WA.fiscalYearStartMonth,
    basis: `Every row of LEAP's Open Checkbook vendor-payment workbooks (VendorPayments${bienniumCode(BIENNIA[0])}.xlsx to VendorPayments${bienniumCode(BIENNIA.at(-1)!)}.xlsx), summed by fiscal year.`,
    coverage: {
      firstYear: WA.firstYear,
      lastYear: WA.lastYear,
      latestCompleteYear: WA.lastYear,
      missingYears: [],
      sourceTotal: {
        kind: "none",
        reason:
          "LEAP publishes no total beside the workbooks other than its Power BI charts of the same data, which cannot be read as data from our workspace. Yearly totals are checked by hand in tests/checkbooks/wa.test.ts.",
      },
      scope: SCOPE,
      censusRatioBand: {
        min: WA_CENSUS_BAND.low,
        max: WA_CENSUS_BAND.high,
        justification: `${WA_CENSUS_BAND.explanation.replace(/^Expected gap: /, "")} ${observed} This is the band set in pipeline/checkbooks/wa/run.ts.`,
      },
    },
    years,
    redactionLog: { rules: PRIVACY_RULES, years: redactions },
    reconciliation,
    notes: NOTES,
  };
  await writeOutputs(WA, file, sources, options.manifest);
  const failed = reconciliation.filter((r) => r.status === "fail");
  console.log(
    `Wrote data/checkbooks/${WA.fips}.json: ${years.length} years, ${failed.length} failed checks`,
  );
}

await main();
