// North Dakota checkbook: npx tsx pipeline/checkbooks/nd/run.ts [--offline] [--review]
// Reads OMB's Mass Download workbooks (one Excel file per fiscal year, FY2014 to the latest
// complete fiscal year), sums them by agency, account, payee and month, compares the totals with
// Census and the State's FY2025 ACFR, and writes data/checkbooks/38.json.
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
import type { CacheOptions } from "../lib/stream-download.ts";
import { ND_CATEGORY_RULES, ndPayeeType } from "./categories.ts";
import {
  EXEMPT_CITY,
  EXEMPT_TYPE,
  LEDGER_ENTRY_VENDOR,
  ND,
  ND_ACFR,
  ND_ACFR_EXPENDITURES,
  ND_MISSING_YEARS,
  ndAgencyName,
  ndCleanName,
  ndDisplayName,
  ndPrivacy,
  PERSON_FORM_TYPE,
  PUBLIC_BODY_TYPE,
  peopleSoftPersonForm,
  splitCategory,
  workbookPath,
  workbookUrl,
} from "./config.ts";
import { cacheNdAcfr, cacheNdYear, ndRows } from "./fetch.ts";

/** Largest share of a year's dollars allowed to fall to the "unmapped" rule. */
const MAX_UNMAPPED_SHARE = 0.001;
const ACFR_SOURCE = "nd-omb-acfr-fy2025";

export const ND_CENSUS_BAND: RatioBand = {
  low: 0.55,
  high: 0.9,
  maxDrift: 0.12,
  explanation:
    "Expected gap: Census general expenditure counts state payroll and fringe benefits, which are not in OMB's Mass Download, Medicaid and other claims Human Services pays through its own systems (not listed by payee), and the spending the universities record from their own revenue; the checkbook includes tax refunds, transfers to other state funds and debt principal, which Census leaves out, and the shared taxes the State distributes to local governments.",
};

export const ND_ACFR_BAND: RatioBand = {
  low: 0.65,
  high: 1.1,
  maxDrift: 0.2,
  explanation:
    "Expected gap: the ACFR's governmental funds expenditures include payroll, fringe benefits and Medicaid claims, which are not in OMB's Mass Download; the checkbook includes payments of the universities, Workforce Safety and Insurance and other units outside the governmental funds, tax refunds, and transfers to other funds. The two gaps run in opposite directions, so the ratio moves more from year to year than a ratio with Census (maxDrift 0.2).",
};

const sourceId = (fy: number) => `nd-omb-mass-download-fy${fy}`;

interface YearData {
  fiscalYear: number;
  totalCents: number;
  lines: number;
  agencies: Map<string, number>;
  ledger: Map<
    string,
    { code: string; category: string; detail: string; agency: string; type: string; cents: number }
  >;
  /** The ledger's grant rows by agency and payee (data/checkbooks/grants/). */
  grants: GrantPayees;
  /** Keyed by vendor and the state type the line gives it. */
  payees: Map<string, { name: string; stateType: string | null; cents: number }>;
  /** Agency and payee, joined by "\u0000": who each agency paid, for the payee ledger. */
  pairs: Map<string, number>;
  withheld: Set<string>;
  months: Map<string, number>;
  ledgerEntries: { lines: number; cents: number };
}

function ndCategory(code: string, category: string, detail: string, agency: string, type: string) {
  return mapCategory(ND_CATEGORY_RULES, {
    code,
    name: detail,
    agency,
    program: category,
    payeeType: type,
  });
}

const grantKeys = new Map<string, boolean>();
/** Whether a ledger row maps to Grants to organizations, asked once per row key. */
function isGrant(
  key: string,
  code: string,
  category: string,
  detail: string,
  agency: string,
  type: string,
): boolean {
  let g = grantKeys.get(key);
  if (g === undefined) {
    g = ndCategory(code, category, detail, agency, type).category === "grants_to_organizations";
    grantKeys.set(key, g);
  }
  return g;
}

async function readYear(
  options: CacheOptions,
  fy: number,
  types: Map<string, string>,
): Promise<YearData> {
  await cacheNdYear(options, fy);
  const d: YearData = {
    fiscalYear: fy,
    totalCents: 0,
    lines: 0,
    agencies: new Map(),
    ledger: new Map(),
    grants: new GrantPayees(),
    payees: new Map(),
    pairs: new Map(),
    withheld: new Set(),
    months: new Map(),
    ledgerEntries: { lines: 0, cents: 0 },
  };
  for await (const r of ndRows(REPO_ROOT, fy)) {
    const vendor = ndCleanName(r.vendor);
    if (vendor === LEDGER_ENTRY_VENDOR) {
      d.ledgerEntries.lines += 1;
      d.ledgerEntries.cents += r.cents;
      continue;
    }
    d.totalCents += r.cents;
    d.lines += 1;
    d.agencies.set(r.agency, (d.agencies.get(r.agency) ?? 0) + r.cents);
    const month = r.date.slice(0, 7);
    d.months.set(month, (d.months.get(month) ?? 0) + r.cents);

    const withheld = vendor !== "" && vendor === r.detail;
    if (withheld) d.withheld.add(vendor);
    const typeKey = `${withheld ? 1 : 0}|${r.city === EXEMPT_CITY ? 1 : 0}|${vendor}`;
    let type = types.get(typeKey);
    if (type === undefined) {
      type = ndPayeeType(vendor, r.city, withheld);
      types.set(typeKey, type);
    }
    const { code, name } = splitCategory(r.category);
    const key = `${r.agency}|${code}|${name}|${r.detail}|${type}`;
    const prev = d.ledger.get(key);
    if (prev) prev.cents += r.cents;
    else
      d.ledger.set(key, {
        code,
        category: name,
        detail: r.detail,
        agency: r.agency,
        type,
        cents: r.cents,
      });
    if (isGrant(key, code, name, r.detail, r.agency, type))
      d.grants.add(key, r.agency, vendor, r.cents);

    const stateType =
      r.city === EXEMPT_CITY
        ? EXEMPT_TYPE
        : peopleSoftPersonForm(vendor)
          ? PERSON_FORM_TYPE
          : type === "school" || type === "government"
            ? PUBLIC_BODY_TYPE
            : null;
    const pkey = `${stateType ?? ""}|${vendor}`;
    const p = d.payees.get(pkey);
    if (p) p.cents += r.cents;
    else d.payees.set(pkey, { name: vendor, stateType, cents: r.cents });
    const pair = `${r.agency}\u0000${vendor}`;
    d.pairs.set(pair, (d.pairs.get(pair) ?? 0) + r.cents);
  }
  return d;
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
        name: `${r.category}: ${r.detail}`,
        ...ndCategory(r.code, r.category, r.detail, r.agency, r.type),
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
      `FY${fy}: ${(unmapped / d.totalCents).toFixed(4)} of dollars are in unmapped accounts: ${codes.join(", ")}`,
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
    ndPrivacy(d.withheld),
    ND.topPayees,
    ndDisplayName,
    // Who each agency paid, for the payee ledger.
    [...d.pairs].map(([k, cents]) => {
      const [agency = "", name = ""] = k.split("\u0000");
      return { name, cents, agency };
    }),
  );
  printHeldForReview(fy, payees.heldForReview);

  const yy = String(fy % 100).padStart(2, "0");
  const file = `${workbookUrl(fy)}: every sheet, rows with Fiscal Year "SFY-${yy}" and a Vendor other than "${LEDGER_ENTRY_VENDOR}"`;
  const receipt = (query: string, note?: string) => ({
    sourceId: sourceId(fy),
    query,
    ...(note ? { note } : {}),
  });
  const notes: string[] = [];
  if (d.ledgerEntries.lines > 0)
    notes.push(
      `The workbook also holds ${d.ledgerEntries.lines.toLocaleString("en-US")} ledger entries recorded without a payee (Vendor "N/A"; revenues, payroll, transfers between funds and payments made through other systems, $${Math.round(d.ledgerEntries.cents / 100).toLocaleString("en-US")} net), which earlier years' workbooks do not; they are not payments to a payee and are left out.`,
    );
  const unknown = d.agencies.get("Unknown");
  if (unknown !== undefined)
    notes.push(
      `$${Math.round(unknown / 100).toLocaleString("en-US")} is recorded under the agency "Unknown" (mostly purchasing-card lines), shown as "Agency not recorded".`,
    );
  const { year, redaction } = assembleYear({
    fiscalYear: fy,
    startMonth: ND.fiscalYearStartMonth,
    complete: fy <= ND.lastYear,
    precision: 1,
    totalCents: d.totalCents,
    paymentCount: null,
    agencies: [...d.agencies].map(([name, cents]) => ({ name, cents, count: null })),
    agencyName: ndAgencyName,
    categories,
    payees,
    monthly: [...d.months].map(([month, cents]) => ({ month, cents })),
    receipts: {
      total: receipt(`${file}, Amount summed`),
      byAgency: receipt(`${file}, Amount summed by Agency`),
      byCategory: receipt(
        `${file}, Amount summed by Agency, Expenditure Category and Detailed Expenditure Category`,
        "Accounts mapped to categories by the rules in pipeline/checkbooks/nd/categories.ts; for grant accounts the payee kind is read from Vendor and City.",
      ),
      payees: receipt(`${file}, Amount summed by Vendor`),
      monthly: receipt(`${file}, Amount summed by the calendar month of Date`),
    },
    notes,
  });
  return { year, redaction };
}

const NOTES = [
  "Each line of OMB's Mass Download is a payment line by date, agency, payee, account and fund; lines are not payments, so no payment counts are given.",
  'Payroll is not in the Mass Download for FY2014-FY2025; from FY2026 the workbooks add payroll and other ledger entries under Vendor "N/A", which are left out so every year counts the same payments.',
  "Medicaid claims and other benefits Human Services pays through its own systems are not listed by payee (FY2026's ledger entries show $2.0 billion of such 'Grants To Individuals' under Vendor \"N/A\"), so they are not in these totals.",
  "Where OMB withholds a payee's name it writes the line's expense description instead ('Grants To Individuals', 'Individual Tax Refund', 'Scholarships', 'Legal'). Labels for people are counted with payments to individuals; labels for refunds of taxes, fees and commodity assessments, unclaimed property and credit payments, which go to companies as well as people, are shown as not itemized.",
  "Payees whose address OMB records as 'Exempt' (state employees reimbursed for travel, and others) and names in PeopleSoft's person form ('LAST,FIRST') are counted with payments to individuals.",
  "The Bank of North Dakota, the state-owned bank, receives the State Treasurer's distributions of shared taxes and some grants and credits for local governments; those payments are counted by what they pay for (aid to local governments), and the bank is listed as a government payee.",
  "Transfers to other state funds and agencies (accounts 722000 and 722001) are counted as transfers between state accounts.",
  "Negative lines (refunds, reversals and credits within the year) are kept, as OMB publishes them, including lines booked to revenue accounts against a payee (in FY2022, a $149 million federal revenue correction by Human Services).",
  "Agency names are OMB's, with the relabelings of FY2021 combined ('Treasurer's Office' and 'State Treasurer'); renamed agencies such as the State Water Commission and the Department of Water Resources keep their own names.",
];

const SCOPE = {
  includes: [
    "Every line with a payee in OMB's Mass Download workbooks, FY2014 to FY2026: payments by state agencies and the university system for goods, services, grants, aid and refunds (NDCC 54-44.1-18).",
    "State aid to school districts, shared taxes distributed to counties, cities and tribes, and grants to local governments and organizations.",
    "Tax refunds, transfers to other state funds, bond payments and capital construction.",
    "Payments to people, counted only as one total, never by name.",
  ],
  excludes: [
    "State payroll and fringe benefits (FY2026's workbook lists them only as ledger entries without a payee, which are left out).",
    "Medicaid claims and other benefits Human Services pays through its own systems, which are not listed by payee.",
    'Ledger entries without a payee (Vendor "N/A") in the FY2026 workbook: revenues, payroll, transfers between funds.',
    "FY2010-FY2013: OMB's workbooks for those years hold only part of the checkbook.",
    "FY2027, still in progress.",
    "Names of people and of payees OMB withholds: they are counted together as payments to individuals.",
  ],
};

async function main(): Promise<void> {
  checkRules(ND_CATEGORY_RULES);
  const options = runOptions(ND.st);
  const years: CheckbookYear[] = [];
  const redactions: ReturnType<typeof assembleYear>["redaction"][] = [];
  const reconciliation: CheckbookReconciliation[] = [];
  const sources: Source[] = [];
  const types = new Map<string, string>();
  for (let fy = ND.firstYear; fy <= ND.lastYear; fy++) {
    const data = await readYear(options, fy, types);
    const { year, redaction } = buildYear(data);
    years.push(year);
    redactions.push(redaction);
    reconciliation.push(...internalChecks(year, sourceId(fy)));
    sources.push(
      sourceFromManifest(options.manifest, workbookPath(fy), {
        id: sourceId(fy),
        name: "North Dakota Office of Management and Budget, Financial Transparency Mass Download",
        dataset: `Mass Download workbook for fiscal year ${fy} (mass_download_fy${String(fy % 100).padStart(2, "0")}.xlsx: checkbook lines by date, agency, vendor, expenditure category and fund), summed as each figure's receipt says`,
        url: ND.page,
        coversYear: fy,
        terms:
          "Public record of the State of North Dakota, published by the Office of Management and Budget on its Financial Transparency site under NDCC 54-44.1-18; no license is stated",
      }),
    );
    console.log(
      `FY${fy}: $${year.total.toLocaleString("en-US")} (${data.lines} lines; ${data.ledgerEntries.lines} ledger entries left out)`,
    );
  }

  await cacheNdAcfr(options);
  sources.push(
    sourceFromManifest(options.manifest, ND_ACFR.path, {
      id: ACFR_SOURCE,
      name: "North Dakota Office of Management and Budget, Annual Comprehensive Financial Report FY2025",
      dataset: `Statistical Section, Schedule 4 "Changes in Fund Balances, Governmental Funds, Last Ten Fiscal Years" (printed pages ${ND_ACFR.printedPages}, PDF pages ${ND_ACFR.pdfPages}), row "Total Expenditures", FY2016-FY2025, in dollars`,
      url: ND_ACFR.url,
      coversYear: 2025,
      terms: "Public record of the State of North Dakota",
    }),
  );
  reconciliation.push(
    ...ratioChecks("census_ratio", years, censusStateSpending(REPO_ROOT, ND.fips), ND_CENSUS_BAND),
    ...ratioChecks(
      "state_ledger_ratio",
      years,
      new Map(
        Object.entries(ND_ACFR_EXPENDITURES).map(([fy, amount]) => [
          Number(fy),
          { amount, sourceId: ACFR_SOURCE },
        ]),
      ),
      ND_ACFR_BAND,
    ),
  );

  const census = reconciliation.filter((r) => r.check === "census_ratio");
  const ratios = census.map((r) => r.ratio ?? 0);
  const observed = `Observed FY${census[0]?.fiscalYear}-FY${census.at(-1)?.fiscalYear}: ${Math.min(...ratios).toFixed(2)}-${Math.max(...ratios).toFixed(2)}.`;
  const file: CheckbookFile = {
    schemaVersion: 1,
    placeId: ND.fips,
    state: ND.postal,
    name: ND.name,
    fiscalYearStartMonth: ND.fiscalYearStartMonth,
    basis: `Every line with a payee in OMB's Financial Transparency Mass Download workbooks (mass_download_fy${String(ND.firstYear % 100)}.xlsx to mass_download_fy${String(ND.lastYear % 100)}.xlsx), summed by fiscal year.`,
    coverage: {
      firstYear: ND.firstYear,
      lastYear: ND.lastYear,
      latestCompleteYear: ND.lastYear,
      missingYears: ND_MISSING_YEARS,
      sourceTotal: {
        kind: "none",
        reason:
          "OMB publishes no total beside the workbooks that covers the same lines: its Cognos checkbook dashboard counts the whole ledger (payroll, transfers, revenues), for example about $16 billion for FY2025 against $6.8 billion of payee lines. Yearly totals are checked by hand in tests/checkbooks/nd.test.ts.",
      },
      scope: SCOPE,
      censusRatioBand: {
        min: ND_CENSUS_BAND.low,
        max: ND_CENSUS_BAND.high,
        justification: `${ND_CENSUS_BAND.explanation.replace(/^Expected gap: /, "")} ${observed} This is the band set in pipeline/checkbooks/nd/run.ts.`,
      },
    },
    years,
    redactionLog: { rules: PRIVACY_RULES, years: redactions },
    reconciliation,
    notes: NOTES,
  };
  await writeOutputs(ND.st, file, sources, options.manifest);
  const failed = reconciliation.filter((r) => r.status === "fail");
  console.log(
    `Wrote data/checkbooks/${ND.fips}.json: ${years.length} years, ${failed.length} failed checks`,
  );
}

await main();
