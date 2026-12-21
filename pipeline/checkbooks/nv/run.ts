// Nevada checkbook: npx tsx pipeline/checkbooks/nv/run.ts [--offline] [--review]
// Reads Nevada Open Budget's yearly expenditure files (the Bulk CSV Expense Download of
// https://openbudget.nv.gov/OpenGov/ViewActualSummary.aep) for FY2006-FY2024 (FY2025 and FY2026 are held back), the complete years
// published; sums them by department, object code and payee; checks each year's total against the
// Statewide Expenditure Summary's own total; compares the years with Census and the FY2024 ACFR;
// and writes data/checkbooks/32.json.
import type {
  CheckbookFile,
  CheckbookReconciliation,
  CheckbookYear,
} from "../../../schema/checkbook.ts";
import type { Source } from "../../../schema/types.ts";
import { assembleYear } from "../lib/assemble.ts";
import { checkRules } from "../lib/category-map.ts";
import { censusStateSpending } from "../lib/census.ts";
import { readableAgencyName } from "../lib/normalize.ts";
import { nameKey } from "../../../shared/names.ts";
import { printHeldForReview, REPO_ROOT, runOptions, writeOutputs } from "../lib/output.ts";
import { buildPayees } from "../lib/privacy.ts";
import { internalChecks, ratioChecks, sourceTotalCheck, type RatioBand } from "../lib/reconcile.ts";
import { PRIVACY_RULES } from "../lib/rules-text.ts";
import { sourceFromManifest } from "../lib/sources.ts";
import { cacheFile } from "../../lib/fetch/index.ts";
import { NV_CATEGORY_RULES } from "./categories.ts";
import {
  NV,
  NV_ACFR,
  NV_ACFR_EXPENDITURES,
  NV_ACRONYMS,
  NV_AGENCY_NAMES,
  NV_BULK_LABELS,
  NV_NO_VENDOR_LABEL,
  NV_HELD_YEARS_NOTE,
  NV_PARTIAL_YEAR_NOTE,
  NV_PRIVACY,
  NV_WITHHELD_LABELS,
  nvCsvPath,
  nvSummaryPath,
} from "./config.ts";
import { fetchNvYear, type NvYearData } from "./fetch.ts";
import { must } from "../../../shared/must.ts";
import { isMain } from "../../lib/cli.ts";

const ACFR_SOURCE = "nv-controller-acfr-fy2024";
const sourceId = (fy: number) => `nv-openbudget-expenditures-fy${fy}`;
const summarySourceId = (fy: number) => `nv-openbudget-summary-fy${fy}`;

/** Largest share of unmapped dollars allowed in a year (docs/checkbooks-adding-a-state.md). */
const MAX_UNMAPPED_SHARE = 0.001;

/** A readable agency name for the state's department label. */
export function nvAgencyName(label: string): string {
  return NV_AGENCY_NAMES[label] ?? readableAgencyName(label, NV_ACRONYMS);
}

const billions = (cents: number) => `$${(cents / 1e11).toFixed(1)} billion`;
const millions = (cents: number) => `$${(cents / 1e8).toFixed(1)} million`;

const CHECKBOOK_GAP =
  "the expenditure files are the state's whole actual expenditure ledger by vendor and account, so they hold payroll and most of what Census counts, but they record the Nevada System of Higher Education only as the state's payments to its institutions (UNIVERSITY OPERATIONS, $0.7-1.1 billion a year in FY2012-FY2024), not the institutions' spending from their own funds, and they leave out the Public Employees' Retirement System's pension benefits. In turn they hold what Census leaves out: transfers and charges between budget accounts ($0.9-2.3 billion a year), redemptions and fees of the Treasurer's College Savings Program trust ($0.5-3.0 billion), bond principal, loans made, and the Public Employees' Benefits Program's claims on top of the agencies' insurance contributions that fund them. The two roughly offset, so the ratio stays near 1.";

/** Census FY2022: the one year far from the usual ratio, with what the figures show. */
const CENSUS_FY2022 =
  "FY2022 sits 0.2 above the usual ratio because the Census series, not the checkbook, lags: in FY2022 the files' payments to school districts and charter schools rose from $2.3 billion to $5.6 billion and their total from $15.9 billion to $22.2 billion, and the ACFR's governmental funds expenditures rose from $13.3 billion to $18.4 billion (ACFR ratio 1.21, as in other years), while Census general expenditure rose from $15.8 billion to $18.4 billion in FY2022 and to $23.7 billion only in FY2023.";

export const NV_CENSUS_BAND: RatioBand = {
  low: 0.88,
  high: 1.25,
  maxDrift: 0.15,
  explanation: `Expected gap: Census state general expenditure counts the whole state government, while ${CHECKBOOK_GAP}`,
  explainedYears: {
    2022: CENSUS_FY2022,
  },
};

export const NV_ACFR_BAND: RatioBand = {
  low: 1.0,
  high: 1.45,
  maxDrift: 0.12,
  explanation:
    "Expected gap: the ACFR's governmental funds expenditures (modified accrual basis) leave out the enterprise, internal service and trust funds that the files include (the Public Employees' Benefits Program's health plan, the College Savings Program trust, the Colorado River Commission's power purchases), and transfers between funds are not expenditures there, while the files count transfers and charges between budget accounts. So the files run above the ACFR, by a steady margin.",
};

function buildYear(d: NvYearData) {
  const fy = d.fiscalYear;
  const payees = buildPayees(
    [...d.payees.values()].map((p) => ({ name: p.name, cents: p.cents, stateType: p.type })),
    d.totalCents,
    NV_PRIVACY,
    NV.topPayees,
    (s) => s,
    // Who each agency paid, for the payee ledger.
    [...d.pairs].map(([k, cents]) => {
      const [agency = "", name = ""] = k.split("\u0000");
      return { name, cents, agency };
    }),
  );
  printHeldForReview(fy, payees.heldForReview);

  const categories = [...d.categories.values()];
  const unmapped = categories
    .filter((c) => c.rule === "unmapped")
    .reduce((s, c) => s + Math.abs(c.cents), 0);
  for (const c of categories.filter((x) => x.rule === "unmapped"))
    console.log(`FY${fy} unmapped: ${c.code} | ${c.name}: ${millions(c.cents)}`);
  if (unmapped > d.totalCents * MAX_UNMAPPED_SHARE)
    throw new Error(`FY${fy}: unmapped codes hold ${millions(unmapped)}`);

  const url = d.csv.url;
  const receipt = (query: string, note?: string) => ({
    sourceId: sourceId(fy),
    query,
    ...(note ? { note } : {}),
  });
  const pooled = (label: string) =>
    [...d.payees.values()]
      .filter((p) => nameKey(p.name) === nameKey(label))
      .reduce((s, p) => s + p.cents, 0);
  const { year, redaction } = assembleYear({
    fiscalYear: fy,
    startMonth: NV.fiscalYearStartMonth,
    complete: true,
    precision: 1,
    totalCents: d.totalCents,
    // A row is a vendor's yearly total per budget account, category and object code.
    paymentCount: null,
    agencies: [...d.agencies.entries()].map(([name, cents]) => ({ name, cents, count: null })),
    agencyName: nvAgencyName,
    categories: d.grants.split([...d.categories].map(([key, row]) => ({ key, row }))),
    payees,
    monthly: {
      note: "Not published: the expenditure files give each vendor's total for the fiscal year by budget account, category and object code, with no payment dates.",
    },
    receipts: {
      total: receipt(
        `${url}: every row after the header, column "Amount" summed`,
        `The file's "Fiscal Year:" line reads ${fy}; file as downloaded on December 14, 2026.`,
      ),
      byAgency: receipt(
        `${url}: every row, column "Amount" summed by column "Department Description"`,
      ),
      byCategory: receipt(
        `${url}: every row, column "Amount" summed by columns "General Ledger Code" and "General Ledger Description", each row mapped by the first matching rule in pipeline/checkbooks/nv/categories.ts (which also reads "Category Code", "Category Description", "Budget Account Code", "Budget Account Description" and "Vendor Name")`,
      ),
      payees: receipt(
        `${url}: every row, column "Amount" summed by column "Vendor Name" (rows with no name, or "NONE", as one not-itemized line), with the first letter of column "Vendor Code" for the privacy rules`,
      ),
    },
    notes: [
      `${d.rows.toLocaleString("en-US")} rows, each one vendor's total for the year in one budget account, category and object code; ${d.payees.size.toLocaleString("en-US")} payee names and vendor types.`,
      `Rows with no vendor named (payroll, Medicaid claims, debt service, transfers and adjustments): ${d.noVendor.rows.toLocaleString("en-US")} rows, ${billions(d.noVendor.cents)}, shown as not itemized.`,
      `${d.negative.rows.toLocaleString("en-US")} rows carry negative amounts (refunds, reversals and corrections, ${millions(-d.negative.cents)} in all); they are kept as recorded.`,
      `Other pooled lines under the state's accounting-system names, shown as not itemized: ${NV_BULK_LABELS.filter(
        (l) => l !== NV_NO_VENDOR_LABEL,
      )
        .map((l) => `"${l}" ${millions(pooled(l))}`)
        .join(", ")}.`,
    ],
  });
  return { year, redaction };
}

async function main(): Promise<void> {
  checkRules(NV_CATEGORY_RULES);
  const options = runOptions(NV);
  const years: CheckbookYear[] = [];
  const redactions: ReturnType<typeof assembleYear>["redaction"][] = [];
  const reconciliation: CheckbookReconciliation[] = [];
  const sources: Source[] = [];
  for (let fy = NV.firstYear; fy <= NV.lastYear; fy++) {
    const d = await fetchNvYear(options, fy);
    const { year, redaction } = buildYear(d);
    years.push(year);
    redactions.push(redaction);
    reconciliation.push(...internalChecks(year, sourceId(fy)));
    reconciliation.push(
      sourceTotalCheck(year, Math.round(d.summaryCents / 100), summarySourceId(fy)),
    );
    sources.push(
      sourceFromManifest(options.manifest, nvCsvPath(fy), {
        id: sourceId(fy),
        name: "Nevada Department of Administration, Budget Division, Nevada Open Budget expenditures",
        dataset: `Total Year to Date Expenditures, Fiscal Year ${fy} (${d.csv.url}), the Bulk CSV Expense Download linked from ${NV.page}, downloaded on December 14, 2026: each vendor's total for the fiscal year by function, department, division, budget account, category and general ledger code`,
        url: NV.page,
        coversYear: fy,
        terms: NV.terms,
      }),
      sourceFromManifest(options.manifest, nvSummaryPath(fy), {
        id: summarySourceId(fy),
        name: "Nevada Department of Administration, Budget Division, Nevada Open Budget statewide expenditure summary",
        dataset: `Statewide Expenditure Summary by Function, Fiscal Year ${fy} (${d.summary.url}), as served on December 14, 2026: the "expTotalAmount" of the grid's "totals" record`,
        url: d.summary.url,
        coversYear: fy,
        terms: NV.terms,
      }),
    );
    console.log(`FY${fy}: $${year.total.toLocaleString("en-US")}`);
  }

  await cacheFile(options, NV_ACFR.url, NV_ACFR.path, "Nevada ACFR FY2024");
  sources.push(
    sourceFromManifest(options.manifest, NV_ACFR.path, {
      id: ACFR_SOURCE,
      name: "Nevada State Controller, Annual Comprehensive Financial Report",
      dataset: `State of Nevada FY2024 ACFR, statistical section, "Table 4 - Changes in Fund Balances of Governmental Funds, Last Ten Fiscal Years" (PDF page ${NV_ACFR.pdfPage}, printed page ${NV_ACFR.printedPage}), row "Total expenditures", in thousands (modified accrual basis)`,
      url: NV_ACFR.page,
      coversYear: 2024,
      terms: "Public record of the State of Nevada",
    }),
  );

  const census = ratioChecks(
    "census_ratio",
    years,
    censusStateSpending(REPO_ROOT, NV.fips),
    NV_CENSUS_BAND,
  );
  const acfr = ratioChecks(
    "state_ledger_ratio",
    years,
    new Map(
      Object.entries(NV_ACFR_EXPENDITURES).map(([fy, thousands]) => [
        Number(fy),
        { amount: thousands * 1000, sourceId: ACFR_SOURCE },
      ]),
    ),
    NV_ACFR_BAND,
  );
  reconciliation.push(...census, ...acfr);
  const ratios = (rs: CheckbookReconciliation[]) =>
    rs.map((r) => `FY${r.fiscalYear} ${must(r.ratio, "r.ratio").toFixed(2)}`).join(", ");
  console.log(`Census: ${ratios(census)}`);
  console.log(`ACFR: ${ratios(acfr)}`);
  const counts = years.map((y) => y.byAgency.length);

  const file: CheckbookFile = {
    schemaVersion: 1,
    placeId: NV.fips,
    state: NV.postal,
    name: NV.name,
    fiscalYearStartMonth: NV.fiscalYearStartMonth,
    basis: `Nevada Open Budget's yearly expenditure files (Bulk CSV Expense Download on ${NV.page}), FY${NV.firstYear}-FY${NV.lastYear}: each vendor's yearly total by department, budget account and object code, summed by department, object code and payee from the cached files.`,
    coverage: {
      firstYear: NV.firstYear,
      lastYear: NV.lastYear,
      latestCompleteYear: NV.lastYear,
      missingYears: [],
      scope: {
        includes: [
          `Every row of Open Budget's yearly expenditure files for FY${NV.firstYear}-FY${NV.lastYear}: the state's actual expenditures as yearly totals by vendor (payee name) and account (department, budget account, category and general ledger object code), for ${Math.min(...counts)}-${Math.max(...counts)} departments a year. These are payee-year totals, not individual payments.`,
          "Payroll, employer benefit costs, debt service, Medicaid claims and transfers between budget accounts, which the files record with no vendor named; they are shown as not itemized.",
          "The Treasurer's college savings and prepaid tuition trusts, the Public Employees' Benefits Program's health plan claims, and the state's payments to the Nevada System of Higher Education's institutions.",
          "Refunds, reversals and corrections recorded as negative amounts, as published.",
        ],
        excludes: [
          NV_HELD_YEARS_NOTE,
          `${NV_PARTIAL_YEAR_NOTE} Fiscal years before FY2006 are not published as files.`,
          "Payment dates, payment counts and individual payments: the files give each vendor's yearly total per account, so there are no months.",
          "Spending the universities and colleges make from their own funds, and the Public Employees' Retirement System's pension benefits, which are not paid through the state's accounting system.",
          'Names of people: payees whose names read as a person\'s, the state\'s own employees (vendor codes starting with "A") and the state\'s generic "STATE EMPLOYEE" payee are counted together as payments to individuals.',
        ],
      },
      censusRatioBand: {
        min: NV_CENSUS_BAND.low,
        max: NV_CENSUS_BAND.high,
        justification: `A full ledger, so near Census: ${CHECKBOOK_GAP} Census ratios: ${ratios(census)}; ACFR ratios: ${ratios(acfr)}. ${CENSUS_FY2022} This is the band set in pipeline/checkbooks/nv/run.ts.`,
      },
    },
    years,
    redactionLog: { rules: PRIVACY_RULES, years: redactions },
    reconciliation,
    notes: [
      "Nevada Open Budget's yearly expenditure files list the state's actual expenditures as each vendor's total for the fiscal year in each budget account, budget category and general ledger (object) code. They are payee-year totals by vendor and account, not individual payments, so there are no dates, months or payment counts. Fiscal years are July to June.",
      `The files are the whole expenditure ledger, so about half of the dollars (49-60% a year, counting the pooled vendors below) carry no vendor name: payroll, employer benefit costs, Medicaid claims, debt service, transfers between budget accounts and adjustments. They are shown as not itemized under "${NV_NO_VENDOR_LABEL}", with the accounting system's pooled vendors ("Intragovernmental", "EXPENDITURE OFFSET", "VENDOR FOR DRUG CO REBATES", "VENDOR FOR PAYROLL OVERPAYMENT", "Vendor for Refunds").`,
      "Each year's total equals the total of Open Budget's Statewide Expenditure Summary by Function for the same year, to the cent (the source_total check).",
      `The files record no payee type. Vendor codes are masked, but those starting with "A" are used for the state's own employees (travel and per diem reimbursements, uniform allowances, pay adjustments), so every payee with such a code is counted among individuals unless its name reads as a public body; FY2006-FY2008 pool employee reimbursements under the generic payee ${NV_WITHHELD_LABELS.map((l) => `"${l}"`).join(", ")}, also counted among individuals. Other people are found by their names (pipeline/checkbooks/lib/person.ts). The detector errs toward privacy, so some organizations are counted among individuals, among them sole proprietors doing business under a trade name, construction and engineering firms named for their founders, and a few districts and nonprofits whose names hold a given name.`,
      "Budget account 1093, the Treasurer's Nevada College Savings Program, pays out redemptions from savings plan accounts (9807 PRINCIPAL REDEEMED) and plan fees: $0.2 billion in FY2008, rising to $3.0 billion in FY2024. They are trust fund payments for account owners, counted under Other.",
      "Payments to the Public Employees' Benefits Program appear twice: as the agencies' group insurance contributions (5500 GROUP INSURANCE) and the program's pass-through of them between its own accounts (9186 and 9172, shown as transfers), and again as the claims the program pays (insurance and claims). Medicaid likewise appears as transfers to the Medicaid account and as the provider payments made from it.",
      NV_HELD_YEARS_NOTE,
      `Nevada Open Budget offers the files from FY2006. ${NV_PARTIAL_YEAR_NOTE}`,
    ],
  };
  await writeOutputs(NV, file, sources, options.manifest);
  const failed = reconciliation.filter((r) => r.status === "fail");
  console.log(
    `Wrote data/checkbooks/${NV.fips}.json: ${years.length} years, ${failed.length} failed checks`,
  );
}

if (isMain(import.meta)) await main();
