// San Francisco checkbook: npx tsx pipeline/checkbooks/sf/run.ts [--offline] [--review] [--rules]
// Reads the Controller's Vendor Payments (Vouchers) dataset (DataSF n9pm-xkyq) for FY2018 to the
// latest complete fiscal year, summed on the portal, checks each year against the portal's own
// total for the year, Census city-government general expenditure and the audited total expenses
// of the primary government in the FY2024 ACFR, and writes data/checkbooks/0667000.json. Field
// meanings are in config.ts.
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
import { printHeldForReview, REPO_ROOT, runOptions, writeOutputs } from "../lib/output.ts";
import { buildPayees, classifyPayee } from "../lib/privacy.ts";
import { internalChecks, ratioChecks, sourceTotalCheck } from "../lib/reconcile.ts";
import { PRIVACY_RULES } from "../lib/rules-text.ts";
import { sourceFromManifest } from "../lib/sources.ts";
import { SF_CATEGORY_RULES } from "./categories.ts";
import {
  SF,
  SF_ACFR,
  NO_DEPARTMENT,
  SF_MISSING_YEARS,
  SF_PRIVACY,
  SINGLE_PAYMENT_LABEL,
  payeeTypeOf,
  sfAgencyName,
} from "./config.ts";
import {
  GRANT_CHARACTER,
  acfrRelPath,
  fetchAcfr,
  fetchSfYear,
  politeFetch,
  unitsToCents,
  yearDir,
  type SfYearData,
} from "./fetch.ts";

/** Largest share of a year's dollars allowed to fall to the "unmapped" rule. */
const MAX_UNMAPPED_SHARE = 0.001;

export const paymentsSourceId = (fy: number) => `sf-vendor-payments-fy${fy}`;
export const ACFR_SOURCE = "sf-acfr-fy2024";

/** What a payee is, for the category rules only: person, government, organization, withheld or
 *  unknown. */
export function payeeKind(raw: string, nonprofit: string): string {
  const type = payeeTypeOf(nonprofit);
  const cls = classifyPayee(SF_PRIVACY.cleanName!(raw), type ? [type] : [], SF_PRIVACY);
  if (cls.bucket === "individual") return "person";
  if (cls.bucket === "not_itemized") return "withheld";
  return cls.kind === "government" ? "government" : cls.verified ? "organization" : "unknown";
}

interface Built {
  year: CheckbookYear;
  redaction: ReturnType<typeof assembleYear>["redaction"];
  portal: { cents: number; records: number };
}

const millions = (cents: number) =>
  `${cents < 0 ? "-" : ""}$${(Math.abs(cents) / 1e8).toLocaleString("en-US", { maximumFractionDigits: 1, minimumFractionDigits: 1 })} million`;
const billions = (cents: number) =>
  `$${(cents / 1e11).toLocaleString("en-US", { maximumFractionDigits: 2, minimumFractionDigits: 2 })} billion`;

const sumUnits = (rows: readonly { units: number }[]) => rows.reduce((s, r) => s + r.units, 0);
const sumRecords = (rows: readonly { records: number }[]) =>
  rows.reduce((s, r) => s + r.records, 0);

function buildYear(d: SfYearData): Built {
  const fy = d.fiscalYear;
  const units = sumUnits(d.ledger);
  const records = sumRecords(d.ledger);
  if (units !== d.total.units || records !== d.total.records)
    throw new Error(
      `FY${fy}: the ledger query sums to ${units} (${records} records), the total query to ${d.total.units} (${d.total.records})`,
    );
  if (sumUnits(d.payees) !== units || sumRecords(d.payees) !== records)
    throw new Error(`FY${fy}: the payee query does not sum to the ledger`);
  const grantLedger = d.ledger.filter((r) => r.charNo === GRANT_CHARACTER);
  if (
    sumUnits(d.grants) !== sumUnits(grantLedger) ||
    sumRecords(d.grants) !== sumRecords(grantLedger)
  )
    throw new Error(`FY${fy}: the City Grant Program query does not sum to the ledger's`);
  const totalCents = unitsToCents(units);

  const kinds = new Map<string, string>();
  const kindOf = (payee: string, nonprofit: string) => {
    const key = `${payee}\u0000${nonprofit}`;
    let k = kinds.get(key);
    if (k === undefined) kinds.set(key, (k = payeeKind(payee, nonprofit)));
    return k;
  };
  const agencies: AgencyInput[] = d.ledger.map((r) => ({
    name: r.dept === "" ? NO_DEPARTMENT : r.dept,
    cents: unitsToCents(r.units),
    count: r.records,
  }));
  const categories: CategoryInput[] = [];
  for (const r of d.ledger) {
    if (r.charNo === GRANT_CHARACTER) continue;
    const name = `${r.charName}: ${r.objName}`;
    const mapped = mapCategory(SF_CATEGORY_RULES, {
      code: r.objNo,
      name,
      agency: sfAgencyName(r.dept),
      program: r.charNo,
      payeeType: payeeTypeOf(r.nonprofit) ? "organization" : "",
    });
    categories.push({ code: r.objNo, name, ...mapped, cents: unitsToCents(r.units) });
  }
  for (const r of d.grants) {
    const name = `City Grant Program: ${r.objName}`;
    const mapped = mapCategory(SF_CATEGORY_RULES, {
      code: r.objNo,
      name,
      agency: sfAgencyName(r.dept),
      program: r.payee,
      payeeType: kindOf(r.payee, r.nonprofit),
    });
    categories.push({ code: r.objNo, name, ...mapped, cents: unitsToCents(r.units) });
  }
  const unmapped = categories
    .filter((c) => c.rule === UNMAPPED_RULE)
    .reduce((s, c) => s + Math.abs(c.cents), 0);
  if (unmapped > MAX_UNMAPPED_SHARE * totalCents)
    throw new Error(
      `FY${fy}: ${(unmapped / totalCents).toFixed(4)} of dollars are in unmapped accounts: ${[
        ...new Set(
          categories.filter((c) => c.rule === UNMAPPED_RULE).map((c) => `${c.code} ${c.name}`),
        ),
      ].join(", ")}`,
    );

  const payees = buildPayees(
    d.payees.map((p) => ({
      name: p.payee,
      cents: unitsToCents(p.units),
      stateType: payeeTypeOf(p.nonprofit),
    })),
    totalCents,
    SF_PRIVACY,
    SF.topPayees,
    (spelling) => spelling,
  );
  printHeldForReview(fy, payees.heldForReview);

  const related = d.ledger.filter((r) => r.related === "YES");
  const negative = d.ledger.filter((r) => r.units < 0).reduce((s, r) => s + r.units, 0);
  const receipt = (query: string, note?: string) => ({
    sourceId: paymentsSourceId(fy),
    query,
    ...(note ? { note } : {}),
  });
  const notes: string[] = [
    `Counts are voucher records as published (${records.toLocaleString("en-US")} this year), not checks: a voucher charged to several accounts is one record per account line.`,
    `Payments of fiduciary funds and component units that the City's financial statements include (related_govt_units "YES": the Retirement System, the Health Service System, the Community College District, the County Education Office and the Successor Agency) are ${billions(unitsToCents(sumUnits(related)))} of this year's total.`,
    `Records with a negative amount (corrections) are netted in every figure; summed by department and account they come to ${millions(unitsToCents(negative))}.`,
    `Payments requested but not yet paid when the data was published (vouchers_pending ${millions(unitsToCents(d.total.pendingUnits))}, retainage ${millions(unitsToCents(d.total.retainageUnits))}) are not counted.`,
  ];
  const { year, redaction } = assembleYear({
    fiscalYear: fy,
    startMonth: SF.fiscalYearStartMonth,
    kind: "City",
    complete: fy <= SF.lastYear,
    precision: 1,
    totalCents,
    paymentCount: records,
    agencies,
    agencyName: sfAgencyName,
    categories,
    payees,
    monthly: {
      note: "The dataset gives each payment's fiscal year only, with no payment date, so months are not reported.",
    },
    receipts: {
      total: receipt(
        d.receipts.total,
        `Every record with fiscal_year '${fy}', vouchers_paid summed.`,
      ),
      byAgency: receipt(
        d.receipts.ledger,
        "Summed by department, character, object and nonprofit flag; departments are the paying department.",
      ),
      byCategory: receipt(
        d.receipts.ledger,
        `Characters and objects are mapped by the rules in pipeline/checkbooks/sf/categories.ts; City Grant Program payments are split by payee with ${d.receipts.grants}`,
      ),
      payees: receipt(d.receipts.payees, "Summed by vendor and nonprofit flag."),
    },
    notes,
  });
  return { year, redaction, portal: { cents: totalCents, records: d.total.records } };
}

const saveManifest = (manifest: Parameters<typeof sortedManifest>[0]) =>
  writeJsonIfChanged(
    join(REPO_ROOT, "data", "raw-manifests", `checkbooks-${SF.code}.json`),
    sortedManifest(manifest),
  );

async function main(): Promise<void> {
  checkRules(SF_CATEGORY_RULES);
  const options = runOptions(SF.code);
  options.fetchImpl = politeFetch(SF.crawlDelayMs);
  const years: CheckbookYear[] = [];
  const redactions: ReturnType<typeof assembleYear>["redaction"][] = [];
  const reconciliation: CheckbookReconciliation[] = [];
  const sources: Source[] = [];
  for (let fy = SF.firstYear; fy <= SF.lastYear; fy++) {
    const d = await fetchSfYear(options, fy);
    if (!options.offline) await saveManifest(options.manifest);
    const built = buildYear(d);
    years.push(built.year);
    redactions.push(built.redaction);
    reconciliation.push(...internalChecks(built.year, paymentsSourceId(fy)));
    const check = sourceTotalCheck(
      built.year,
      centsToDollars(unitsToCents(d.total.units)),
      paymentsSourceId(fy),
    );
    reconciliation.push({
      ...check,
      note: `${check.note} The portal's own sum of vouchers_paid for fiscal_year '${fy}' with no grouping (${built.portal.records.toLocaleString("en-US")} records, the same count as the department and account query): ${d.receipts.total}`,
    });
    sources.push(
      sourceFromManifest(options.manifest, `${yearDir(fy)}/`, {
        id: paymentsSourceId(fy),
        name: "San Francisco Controller's Office, Vendor Payments (Vouchers)",
        dataset: `Vendor Payments (Vouchers) (DataSF n9pm-xkyq), fiscal_year '${fy}', vouchers_paid summed on the portal by department, character, object and nonprofit flag, City Grant Program payments by payee, by vendor, and in total (SoQL queries; the receipts give each URL)`,
        url: SF.datasetUrl,
        coversYear: fy,
        terms: SF.terms,
      }),
    );
    console.log(
      `FY${fy}: $${built.year.total.toLocaleString("en-US")} from ${built.portal.records.toLocaleString("en-US")} records`,
    );
  }

  await fetchAcfr(options);
  const acfr = new Map<number, { amount: number; sourceId: string }>();
  for (const [key, thousands] of Object.entries(SF_ACFR.totalExpensesThousands))
    acfr.set(Number(key), { amount: thousands * 1000, sourceId: ACFR_SOURCE });
  sources.push(
    sourceFromManifest(options.manifest, acfrRelPath(), {
      id: ACFR_SOURCE,
      name: "City and County of San Francisco, Annual Comprehensive Financial Report",
      dataset: `FY2024 ACFR, Statistical Section, "Changes in Net Position, Last Ten Fiscal Years" (accrual basis), Total primary government expenses (governmental and business-type activities), FY2018-FY2024 (${SF_ACFR.pages}), in thousands: ${Object.entries(
        SF_ACFR.totalExpensesThousands,
      )
        .map(([fy, t]) => `FY${fy} $${t.toLocaleString("en-US")}`)
        .join(", ")}`,
      url: SF_ACFR.url,
      coversYear: 2024,
      terms: `Public record (City and County of San Francisco, Office of the Controller, ${SF_ACFR.pageUrl})`,
    }),
  );

  const census = censusStateSpending(REPO_ROOT, SF.placeId, "city_government");
  reconciliation.push(
    ...ratioChecks("census_ratio", years, census, {
      low: CENSUS_BAND.min,
      high: CENSUS_BAND.max,
      maxDrift: 0.15,
      explanation: CENSUS_JUSTIFICATION,
    }),
    ...ratioChecks("state_ledger_ratio", years, acfr, {
      low: ACFR_BAND.min,
      high: ACFR_BAND.max,
      maxDrift: 0.15,
      explanation: ACFR_JUSTIFICATION,
    }),
  );

  const file: CheckbookFile = {
    schemaVersion: 1,
    placeId: SF.placeId,
    state: SF.state,
    name: SF.name,
    fiscalYearStartMonth: SF.fiscalYearStartMonth,
    basis: `The San Francisco Controller's Office's Vendor Payments (Vouchers) dataset on DataSF (n9pm-xkyq), every record of fiscal years FY${SF.firstYear}-FY${SF.lastYear}, completed payments (vouchers_paid) summed on the portal.`,
    coverage: {
      firstYear: SF.firstYear,
      lastYear: SF.lastYear,
      latestCompleteYear: SF.lastYear,
      missingYears: SF_MISSING_YEARS,
      scope: {
        includes: [
          "Completed payments (vouchers) to vendors and other payees recorded in the Controller's Vendor Payments dataset, by the City's fiscal year (July to June), from FY2018, with the paying department and the account charged.",
          "The enterprise departments: the Airport, the Municipal Transportation Agency, the Public Utilities Commission (water, power and sewer), the Port and the public hospitals, with their construction and their revenue-bond principal and interest.",
          "Payroll taxes, deferred compensation and other amounts withheld from pay or charged as the City's share, passed on to the tax deposit bank and plan administrators (recorded to liability accounts, never by person).",
          "Payments of the fiduciary funds and component units the City's financial statements include: the Retirement System, the Health Service System's health plan premiums and claims, the Community College District, the County Education Office and the Successor Agency.",
          "Grants to community-based organizations, aid payments (In-Home Supportive Services, CalWORKs, foster care), affordable-housing loans, refunds of taxes and fees, money held for others and passed on, and judgments and claims.",
        ],
        excludes: [
          "Wages and salaries paid to employees: the dataset holds payments to vendors and other payees.",
          "Payments the Controller removed to protect individuals, as the dataset's description says: payments to employees (reimbursements, garnishments), jury members and witnesses, some revenue refunds and judgments and claims, relocation and rehousing payments and a variety of human services payments.",
          "Payments requested but not yet paid (pending vouchers and retainage).",
          "Fiscal years before FY2018, published from the City's former accounting system with expenditure accounts only, and FY2027, still in progress.",
          "Names of one-time payees, which the City publishes as 'Single Payment Payees' (tax refunds, claims, poll workers and other one-time payments): they are counted as payments not itemized by payee.",
        ],
      },
      censusRatioBand: {
        min: CENSUS_BAND.min,
        max: CENSUS_BAND.max,
        justification: `${CENSUS_JUSTIFICATION} This is the band set in pipeline/checkbooks/sf/run.ts.`,
      },
    },
    years,
    redactionLog: { rules: PRIVACY_RULES, years: redactions },
    reconciliation,
    notes: SF_NOTES,
  };
  await writeOutputs(SF.code, file, sources, options.manifest);
  const failed = reconciliation.filter((r) => r.status === "fail");
  console.log(
    `Wrote data/checkbooks/${SF.placeId}.json: ${years.length} years, ${failed.length} failed checks`,
  );
  if (process.argv.includes("--rules")) {
    // Console only: dollars by rule and account, to check the mapping by hand.
    for (const y of years)
      if (Array.isArray(y.byCategory))
        for (const cat of y.byCategory)
          for (const s of cat.stateCategories)
            console.log(
              `FY${y.fiscalYear}\t${cat.category}\t${s.rule}\t${s.code}\t${s.name}\t${s.amount}`,
            );
  }
}

const CENSUS_BAND = { min: 0.7, max: 1.2 } as const;
const CENSUS_JUSTIFICATION =
  "Census city-government general expenditure counts City payroll, which is not in the vendor payments, and leaves out much of what the checkbook holds: payroll taxes and deferred compensation passed on, the Retirement System's and Health Service System's fiduciary payments, money held for others and passed on, refunds, loans and debt principal. The checkbook sits somewhat below Census.";

const ACFR_BAND = { min: 0.8, max: 1.3 } as const;
const ACFR_JUSTIFICATION =
  "Expected gap: the ACFR's total primary government expenses (accrual basis) count payroll, depreciation and accrued costs, none of which are vendor payments; the checkbook holds what the ACFR does not count as expenses of the primary government: payments of fiduciary funds and component units, payroll withholdings passed on, money held for others, refunds, capital outlay, loans and debt principal.";

const SF_NOTES: string[] = [
  "The City's fiscal year runs July to June and is named for the year it ends: FY2025 is July 2024 to June 2025. Each year is every record with that fiscal_year.",
  "Each record is a voucher line: a completed payment charged to one department, fund and account (character, object and sub-object). Departments are the paying department, as the dataset names them.",
  "Wages and salaries are not in the dataset. Payroll taxes, deferred compensation and other deductions passed on are, recorded to liability accounts and paid to the tax deposit bank and plan administrators; they are counted with running agencies, never by person, and income tax withheld from retirement benefits is counted with pensions.",
  `The City publishes one-time payees as '${SINGLE_PAYMENT_LABEL}' with no name: tax and fee refunds, claims, poll workers and other one-time payments, to people and businesses alike. They are counted as payments not itemized by payee.`,
  "The Controller removed payments that identify individuals before publishing (payments to employees, jury members and witnesses, some refunds, judgments and claims, relocation and rehousing and a variety of human services payments). Names of people that remain are counted only in payments to individuals.",
  "Payments charged to balance-sheet and revenue accounts (money held for others and passed on, deposits held by trustees, refunds of taxes and fees, and the Retirement System's payments to its custodian bank recorded to Other Non-Operating Revenues, $0.59-0.80 billion a year) are counted as other.",
  "The name detector reads some organizations as people, so they are counted with payments to individuals: organizations whose names contain 'San Francisco' with no legal form or institution word (the word 'Francisco' is read as a given name), such as the San Francisco Symphony and Boys & Girls Clubs of San Francisco, about $223 million over FY2018-FY2026, and a few nonprofits with abbreviated names.",
  "Affordable-housing and other loans issued by the City are counted with debt payments and loans.",
  "Amounts are dollars with up to four decimals, summed exactly on the portal and rounded to the dollar once per figure; negative records (corrections) are netted.",
];

if (import.meta.url === `file://${process.argv[1]}`) await main();
