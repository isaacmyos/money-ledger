// South Dakota checkbook: npx tsx pipeline/checkbooks/sd/run.ts [--offline] [--review]
// Reads BFM's checkbook-level detail files linked from Open SD (https://open.sd.gov/vendor.aspx)
// for FY2025 and FY2026, the complete years published; sums payments by agency, payee and month of
// payment; compares each year with the Open Checkbook app's own total, Census and the FY2025 ACFR;
// and writes data/checkbooks/46.json.
import type {
  CheckbookFile,
  CheckbookReconciliation,
  CheckbookYear,
} from "../../../schema/checkbook.ts";
import type { Source } from "../../../schema/types.ts";
import { centsToDollars } from "../lib/apportion.ts";
import { assembleYear } from "../lib/assemble.ts";
import { censusStateSpending } from "../lib/census.ts";
import { printHeldForReview, REPO_ROOT, runOptions, writeOutputs } from "../lib/output.ts";
import { buildPayees } from "../lib/privacy.ts";
import { internalChecks, ratioChecks, type RatioBand } from "../lib/reconcile.ts";
import { PRIVACY_RULES } from "../lib/rules-text.ts";
import { sourceFromManifest } from "../lib/sources.ts";
import { cacheFile } from "../../lib/fetch/index.ts";
import {
  SD,
  SD_ACFR,
  SD_ACFR_EXPENDITURES,
  SD_AGENCY_NAMES,
  SD_MISSING_YEARS,
  SD_OPEN_CHECKBOOK,
  SD_PRIVACY,
  sdYearDir,
} from "./config.ts";
import { fetchOpenCheckbookTotal, fetchSdYear, type SdYearData } from "./fetch.ts";
import { entryOf, must } from "../../../shared/must.ts";
import { isMain } from "../../lib/cli.ts";

const ACFR_SOURCE = "sd-bfm-acfr-fy2025";
const OPEN_CHECKBOOK_SOURCE = "sd-bfm-open-checkbook";
const sourceId = (fy: number) => `sd-bfm-checkbook-detail-fy${fy}`;

export function sdAgencyName(code: string): string {
  const name = SD_AGENCY_NAMES[code];
  if (!name) throw new Error(`Agency code "${code}" has no name in SD_AGENCY_NAMES`);
  return name;
}

const millions = (cents: number) => `$${(cents / 1e8).toFixed(1)} million`;

const CATEGORIES_NOTE =
  "Not published: BFM's checkbook detail files have no account, object or expense code (only agency, payee, invoice and voucher numbers, dates and amounts), so what was bought cannot be mapped to the shared categories from the state's own codes.";

const CENSUS_EXPLANATION =
  "the checkbook holds only payments to registered vendors through the state's accounts payable system, which Open SD says are 82.5% of all contract and non-contract expenditures. Census state general expenditure also counts state payroll, the Board of Regents' universities and the authorities Open SD excludes (they keep their own financial systems), most of Medicaid (the Department of Social Services' payments in the checkbook are $0.23-0.25 billion a year, against $2.74 billion of health, human and social services expenditures in the FY2025 ACFR), pension benefits and debt interest. In the ACFR's ten-year schedule, governmental funds expenditures were 0.87-0.90 of Census general expenditure in FY2022-FY2024, and this checkbook was 0.61 of the FY2025 ACFR figure, so the expected ratio is about 0.5-0.6.";

/** Census general expenditure: no year overlaps yet (Census ends at FY2024, the checkbook starts at FY2025). */
export const SD_CENSUS_BAND: RatioBand = {
  low: 0.35,
  high: 0.75,
  maxDrift: 0.1,
  explanation: `Expected gap: ${CENSUS_EXPLANATION}`,
};

export const SD_ACFR_BAND: RatioBand = {
  low: 0.45,
  high: 0.8,
  maxDrift: 0.1,
  explanation:
    "Expected gap: the ACFR's governmental funds expenditures (modified accrual basis) count state payroll, payments made outside the accounts payable system (most of Medicaid) and debt service, which the checkbook does not hold; the checkbook, in turn, has no fund code, so any payments it holds from funds outside the governmental funds (enterprise, internal service and custodial funds) cannot be separated from the rest.",
};

function buildYear(d: SdYearData) {
  const fy = d.fiscalYear;
  const payees = buildPayees(
    [...d.vendors.entries()].map(([name, cents]) => ({ name, cents })),
    d.totalCents,
    SD_PRIVACY,
    SD.topPayees,
    (s) => s,
    // Who each agency paid, for the payee ledger.
    [...d.pairs].map(([k, cents]) => {
      const [agency = "", name = ""] = k.split("\u0000");
      return { name, cents, agency };
    }),
  );
  printHeldForReview(fy, payees.heldForReview);

  const url = d.file.url;
  const receipt = (query: string, note?: string) => ({
    sourceId: sourceId(fy),
    query,
    ...(note ? { note } : {}),
  });
  const { year, redaction } = assembleYear({
    fiscalYear: fy,
    startMonth: SD.fiscalYearStartMonth,
    complete: fy <= SD.lastYear,
    precision: 1,
    totalCents: d.totalCents,
    paymentCount: d.rows,
    agencies: [...d.agencies.entries()].map(([code, a]) => ({
      name: code,
      cents: a.cents,
      count: a.rows,
    })),
    agencyName: sdAgencyName,
    categories: { note: CATEGORIES_NOTE },
    payees,
    monthly: [...d.months.entries()]
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([month, cents]) => ({ month, cents })),
    receipts: {
      total: receipt(
        `${url}: every row, column "amt" summed`,
        `Every row's ap_payment_date falls in FY${fy} (July ${fy - 1} to June ${fy}); file as published on 2026-12-12.`,
      ),
      byAgency: receipt(
        `${url}: every row, column "amt" summed by column "agency" (agency code; names from ${SD.agencyCodesPage})`,
      ),
      payees: receipt(`${url}: every row, column "amt" summed by column "vendor_name"`),
      monthly: receipt(
        `${url}: every row, column "amt" summed by the year and month of column "ap_payment_date"`,
      ),
    },
    notes: [
      `${d.rows.toLocaleString("en-US")} rows (invoices paid, one per paying agency) on ${d.vouchers.toLocaleString("en-US")} vouchers, paid between ${d.paymentDates.first.slice(0, 4)}-${d.paymentDates.first.slice(4, 6)}-${d.paymentDates.first.slice(6)} and ${d.paymentDates.last.slice(0, 4)}-${d.paymentDates.last.slice(4, 6)}-${d.paymentDates.last.slice(6)}. Payment counts are rows: an invoice charged to several agencies counts once for each.`,
      `${d.negative.rows.toLocaleString("en-US")} rows carry negative amounts (credits, ${millions(-d.negative.cents)} in all); they are kept as recorded. The files mark no payment as canceled or voided.`,
    ],
  });
  return { year, redaction };
}

async function main(): Promise<void> {
  const options = runOptions(SD);
  const years: CheckbookYear[] = [];
  const redactions: ReturnType<typeof assembleYear>["redaction"][] = [];
  const reconciliation: CheckbookReconciliation[] = [];
  const sources: Source[] = [];
  const data = new Map<number, SdYearData>();
  for (let fy = SD.firstYear; fy <= SD.lastYear; fy++) {
    const d = await fetchSdYear(options, fy);
    data.set(fy, d);
    const { year, redaction } = buildYear(d);
    years.push(year);
    redactions.push(redaction);
    reconciliation.push(...internalChecks(year, sourceId(fy)));
    sources.push(
      sourceFromManifest(options.manifest, `${sdYearDir(fy)}/`, {
        id: sourceId(fy),
        name: "South Dakota Bureau of Finance and Management, Open SD checkbook detail",
        dataset: `Checkbook-level detail for fiscal year ${fy} (${d.file.url}), payments to vendors from the state's accounts payable system, as linked from Open SD's Vendor Payments page on 2026-12-12`,
        url: SD.page,
        coversYear: fy,
        terms: SD.terms,
      }),
    );
    console.log(`FY${fy}: $${year.total.toLocaleString("en-US")}`);
  }

  // The Open Checkbook app's own yearly total: a cross-check on a different basis.
  for (const fy of SD_OPEN_CHECKBOOK.years) {
    const y = years.find((x) => x.fiscalYear === fy);
    if (!y) continue;
    const app = await fetchOpenCheckbookTotal(options, fy);
    const theirs = centsToDollars(app.cents);
    const gap = y.total - theirs;
    const share = Math.abs(gap) / theirs;
    if (share > 0.001)
      throw new Error(`FY${fy}: Open Checkbook total differs by ${(share * 100).toFixed(3)}%`);
    reconciliation.push({
      check: "published_crosscheck",
      fiscalYear: fy,
      ours: y.total,
      theirs,
      ratio: Math.round((y.total / theirs) * 10_000) / 10_000,
      status: "explained",
      note: `BFM's interactive Open Checkbook reports $${theirs.toLocaleString("en-US")} in ${app.count.toLocaleString("en-US")} transactions for FY${fy}; the detail file sums to $${gap.toLocaleString("en-US")} more (${(share * 100).toFixed(3)}%). The app files payments by accounting period and expense category, the detail file by payment date, and its transactions are accounting lines (${app.count.toLocaleString("en-US")} against ${entryOf(data, fy).rows.toLocaleString("en-US")} rows); BFM does not document the difference.`,
      sourceId: OPEN_CHECKBOOK_SOURCE,
    });
  }
  sources.push(
    sourceFromManifest(options.manifest, `${SD.rawDir}/open-checkbook/`, {
      id: OPEN_CHECKBOOK_SOURCE,
      name: "South Dakota Bureau of Finance and Management, Open Checkbook",
      dataset: `Open Checkbook (${SD_OPEN_CHECKBOOK.app}) yearly totals from the app's public totals endpoint, ${SD_OPEN_CHECKBOOK.years.map((fy) => SD_OPEN_CHECKBOOK.totalsUrl(fy)).join(", ")}`,
      url: SD_OPEN_CHECKBOOK.app,
      coversYear: Math.max(...SD_OPEN_CHECKBOOK.years),
      terms: SD.terms,
    }),
  );

  await cacheFile(options, SD_ACFR.url, SD_ACFR.path, "ACFR FY2025");
  sources.push(
    sourceFromManifest(options.manifest, SD_ACFR.path, {
      id: ACFR_SOURCE,
      name: "South Dakota Bureau of Finance and Management, Annual Comprehensive Financial Report",
      dataset: `State of South Dakota FY2025 ACFR, statistical section, "Changes in Fund Balances, All Governmental Funds, Last Ten Fiscal Years" (printed page ${SD_ACFR.printedPage}, PDF page ${SD_ACFR.pdfPage}), row "Total Expenditures, as restated", in thousands (modified accrual basis)`,
      url: SD_ACFR.url,
      coversYear: 2025,
      terms: "Public record of the State of South Dakota",
    }),
  );

  const census = ratioChecks(
    "census_ratio",
    years,
    censusStateSpending(REPO_ROOT, SD.fips),
    SD_CENSUS_BAND,
  );
  const acfr = ratioChecks(
    "state_ledger_ratio",
    years,
    new Map(
      Object.entries(SD_ACFR_EXPENDITURES).map(([fy, thousands]) => [
        Number(fy),
        { amount: thousands * 1000, sourceId: ACFR_SOURCE },
      ]),
    ),
    SD_ACFR_BAND,
  );
  reconciliation.push(...census, ...acfr);
  const acfrRatios = acfr
    .map((r) => `FY${r.fiscalYear} ${must(r.ratio, "r.ratio").toFixed(2)}`)
    .join(", ");

  const file: CheckbookFile = {
    schemaVersion: 1,
    placeId: SD.fips,
    state: SD.postal,
    name: SD.name,
    fiscalYearStartMonth: SD.fiscalYearStartMonth,
    basis: `Payments in BFM's checkbook-level detail files linked from Open SD (${SD.page}), FY${SD.firstYear}-FY${SD.lastYear}, summed by agency code, payee and month of payment from the cached files.`,
    coverage: {
      firstYear: SD.firstYear,
      lastYear: SD.lastYear,
      latestCompleteYear: SD.lastYear,
      missingYears: SD_MISSING_YEARS,
      sourceTotal: {
        kind: "none",
        reason:
          "BFM publishes no total beside the detail files that covers the same lines: the Open Checkbook app's total is on a different basis (accounting period, accounting lines; $1.9 million below the FY2026 file and recorded as a cross-check), and the Vendor Payments listing (VendorPmts.csv, described as the current vendor database) has yearly columns that sum to less than the detail files. Yearly totals are checked by hand in tests/checkbooks/sd.test.ts.",
      },
      scope: {
        includes: [
          `Every payment in BFM's checkbook-level detail files for FY${SD.firstYear} and FY${SD.lastYear}: payments to registered vendors from the state's central accounts payable system, by 32-33 agency codes a year, from the Department of Transportation to the State Auditor.`,
          "Payments to cities, counties, school districts and other public bodies made through accounts payable, such as the Department of Revenue's payments to cities and the Department of Education's payments to school districts.",
          "Credits recorded as negative amounts, as published.",
        ],
        excludes: [
          "Expenditures outside the vendor checkbook: Open SD says the amounts are 82.5% of all contract and non-contract expenditures.",
          "Agencies that keep their own financial systems, which Open SD lists as excluded: the SD Housing Development Authority, SD Science and Technology Authority, SD Energy Infrastructure Authority, SD Ellsworth Development Authority, and the Board of Regents and the university system.",
          "State payroll: employees' pay is not a vendor payment (Open SD lists salaries separately).",
          "Most Medicaid spending and pension benefits: the Department of Social Services' payments in the files are $0.23-0.25 billion a year, and the South Dakota Retirement System's $2.4-3.0 million (its own suppliers, not benefits to retirees).",
          `Fiscal years before FY${SD.firstYear}, which Open SD does not publish as payment records, and FY2027, which is in progress.`,
          "What was bought (categories): the files have no account or expense code.",
          "Names of people: payees whose names read as a person's are counted together as payments to individuals.",
        ],
      },
      censusRatioBand: {
        min: SD_CENSUS_BAND.low,
        max: SD_CENSUS_BAND.high,
        justification: `Expected, not yet observed: Census state general expenditure ends at FY2024 and the checkbook detail starts at FY2025, so no year can be compared yet. The band is ${SD_CENSUS_BAND.low}-${SD_CENSUS_BAND.high} because ${CENSUS_EXPLANATION} Against the ACFR: ${acfrRatios}. This is the band set in pipeline/checkbooks/sd/run.ts.`,
      },
    },
    years,
    redactionLog: { rules: PRIVACY_RULES, years: redactions },
    reconciliation,
    notes: [
      "South Dakota's checkbook detail lists payments to registered vendors from the state's central accounts payable system. Open SD says these are 82.5% of all contract and non-contract expenditures; payroll, most Medicaid spending, pension benefits and the agencies with their own financial systems (the Board of Regents' universities and four authorities) are not in it, so its totals are well below the state's spending.",
      "Open SD publishes the detail only for the current fiscal year and the two before it, so this file starts at FY2025; FY2027 is in progress and left out. Fiscal years are July to June, by the payment date (ap_payment_date).",
      "Agencies are recorded as codes. Names come from Open SD's list of agency codes; codes 028, 032 and 320 are not on that list. Their totals sit inside the Department of Revenue, the Department of Agriculture and Natural Resources and the State Treasurer in the Open Checkbook app's FY2026 department totals, so they are named for those departments with the code. Code 028's largest payees are lottery and gaming suppliers; code 032's are conservation and water development districts.",
      "The largest payees are cities, counties and school districts: most of the Department of Revenue's payments ($0.80-0.82 billion a year) go to cities and counties, and most of the Department of Education's ($0.98-1.07 billion) to school districts.",
      "The files record no payee type and never withhold a name, so people (written 'LAST, FIRST M') are found by their names (pipeline/checkbooks/lib/person.ts) and counted together as payments to individuals.",
      "The name detector errs toward privacy, so some organizations are counted among individuals. The largest is 'BRANDON VALLEY', the Brandon Valley School District 49-2, paid by the Department of Education ($30.1 million in FY2025 and $31.4 million in FY2026, about two-fifths of the individuals total); others are companies named for a person, such as construction firms, law offices and clinics.",
      "BFM's interactive Open Checkbook (southdakota.spending.socrata.com) shows FY2026 and FY2027 by department, program and expense category, filed by accounting period; its expense categories are not in the detail files and cannot be joined to their rows, so this file does not use them.",
    ],
  };
  await writeOutputs(SD, file, sources, options.manifest);
  const failed = reconciliation.filter((r) => r.status === "fail");
  console.log(
    `Wrote data/checkbooks/${SD.fips}.json: ${years.length} years, ${failed.length} failed checks`,
  );
}

if (isMain(import.meta)) await main();
