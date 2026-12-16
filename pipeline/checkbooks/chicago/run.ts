// Chicago checkbook: npx tsx pipeline/checkbooks/chicago/run.ts [--offline] [--review]
// Reads the City's Payments dataset (data.cityofchicago.org s4vu-giwb) for fiscal 2022 to the
// latest complete fiscal year, summed on the server, with the Contracts dataset (rsxa-ify5) for each
// contract's department and type and the budget ordinances for department numbers, and writes
// data/checkbooks/1714000.json. Field meanings and their checks are in config.ts.
import type {
  CheckbookFile,
  CheckbookReconciliation,
  CheckbookYear,
} from "../../../schema/checkbook.ts";
import type { Source } from "../../../schema/types.ts";
import { centsToDollars } from "../lib/apportion.ts";
import { assembleYear, type AgencyInput, type CategoryInput } from "../lib/assemble.ts";
import { cityRatioChecks } from "../lib/city-ratios.ts";
import { checkRules, mapCategory, UNMAPPED_RULE } from "../lib/category-map.ts";
import { readableAgencyName } from "../lib/normalize.ts";
import { printHeldForReview, runOptions, writeOutputs } from "../lib/output.ts";
import { buildPayees, classifyPayee } from "../lib/privacy.ts";
import { internalChecks, sourceTotalCheck } from "../lib/reconcile.ts";
import { PRIVACY_RULES } from "../lib/rules-text.ts";
import { sourceFromManifest } from "../lib/sources.ts";
import { CHI_CATEGORY_RULES, DV, NOT_LISTED } from "./categories.ts";
import {
  CHI,
  CHI_ACFR,
  CHI_AGENCY_NAMES,
  CHI_BUDGET_DATASETS,
  CHI_BUDGET_NAMES_FROM,
  CHI_MISSING_YEARS,
  CHI_PRIVACY,
  NO_DEPARTMENT,
  chiCleanName,
} from "./config.ts";
import {
  acfrRawPath,
  checkAcfrTotal,
  contractDepartment,
  contractType,
  fetchAcfrReports,
  fetchBudgetDepartments,
  fetchChiYear,
  fetchContracts,
  type ChiYearData,
  type ContractInfo,
} from "./fetch.ts";

/** Largest share of a year's dollars allowed to fall to the "unmapped" rule. */
const MAX_UNMAPPED_SHARE = 0.001;

export const paymentsSourceId = (fy: number) => `chicago-payments-fy${fy}`;
export const acfrSourceId = (fy: number) => `chicago-acfr-fy${fy}`;
const CONTRACTS_SOURCE = "chicago-contracts";
const budgetSourceId = (fy: number) => `chicago-budget-ordinance-fy${fy}`;

export const agencyName = (raw: string): string =>
  raw === NO_DEPARTMENT
    ? NO_DEPARTMENT
    : (CHI_AGENCY_NAMES[raw.trim().toUpperCase()] ?? readableAgencyName(raw));

/** The department number in a voucher number ("PV27..." → "27"), or "" when it has none. */
export function voucherDepartment(prefix: string): string {
  const m = /^PV(\d{2})$/.exec(prefix);
  return m ? m[1]! : "";
}

export type DeptSource = "payment" | "contract" | "voucher" | "none";

/** Which department a ledger row is counted under, and where that came from. */
export function resolveDepartment(
  row: { dept: string; contract: string; voucherPrefix: string },
  contracts: ReadonlyMap<string, ContractInfo>,
  budget: ReadonlyMap<string, string>,
): { label: string; from: DeptSource } {
  if (row.dept !== "") return { label: row.dept, from: "payment" };
  if (row.contract !== DV && row.contract !== "") {
    const dept = contractDepartment(contracts.get(row.contract));
    if (dept !== "") return { label: dept, from: "contract" };
  }
  const no = voucherDepartment(row.voucherPrefix);
  const named = no === "" ? undefined : budget.get(no);
  if (named) return { label: named, from: "voucher" };
  return { label: NO_DEPARTMENT, from: "none" };
}

/** The row's code for the category rules: the contract type, "DV", or "CONTRACT NOT LISTED". */
export function rowCode(contract: string, contracts: ReadonlyMap<string, ContractInfo>): string {
  if (contract === DV) return DV;
  return contractType(contracts.get(contract)) || NOT_LISTED;
}

const CODE_NAMES: Readonly<Record<string, string>> = {
  [DV]: "Direct voucher (payment without a contract)",
  [NOT_LISTED]: "Contract not in the Contracts dataset",
};
const codeName = (code: string) => CODE_NAMES[code] ?? `Contract type ${code}`;

/** What a payee is, for the category rules only: person, government, organization or unknown. */
export function payeeKind(name: string): string {
  const cls = classifyPayee(chiCleanName(name), [], CHI_PRIVACY);
  if (cls.bucket === "individual") return "person";
  if (cls.bucket === "candidate")
    return cls.kind === "government" ? "government" : cls.verified ? "organization" : "unknown";
  return "unknown";
}

interface Built {
  year: CheckbookYear;
  redaction: ReturnType<typeof assembleYear>["redaction"];
  sourceCents: number;
  departmentFrom: Record<DeptSource, number>;
}

function buildYear(
  d: ChiYearData,
  contracts: ReadonlyMap<string, ContractInfo>,
  budget: ReadonlyMap<string, string>,
  budgetReceipt: string,
  contractsReceipt: string,
): Built {
  const fy = d.fiscalYear;
  const sourceCents = d.total.reduce((s, t) => s + t.cents, 0);
  const sourceRecords = d.total.reduce((s, t) => s + t.records, 0);
  const unknownFormat = d.total.filter((t) => t.dateLength !== 4 && t.dateLength !== 10);
  if (unknownFormat.length > 0)
    throw new Error(`FY${fy}: check_date of length ${unknownFormat[0]!.dateLength}`);
  const rollups = d.total.find((t) => t.dateLength === 4);
  const itemized = d.total.find((t) => t.dateLength === 10);

  const totalCents = d.ledger.reduce((s, r) => s + r.cents, 0);
  if (totalCents !== sourceCents)
    throw new Error(
      `FY${fy}: ledger sums to ${totalCents} cents, the total query to ${sourceCents}`,
    );
  const payeeCents = d.payees.reduce((s, p) => s + p.cents, 0);
  if (payeeCents !== sourceCents)
    throw new Error(
      `FY${fy}: payees sum to ${payeeCents} cents, the total query to ${sourceCents}`,
    );
  if (d.ledger.reduce((s, r) => s + r.records, 0) !== sourceRecords)
    throw new Error(`FY${fy}: ledger records differ from the total query`);

  const departmentFrom: Record<DeptSource, number> = {
    payment: 0,
    contract: 0,
    voucher: 0,
    none: 0,
  };
  const agencies: AgencyInput[] = [];
  const categories: CategoryInput[] = [];
  for (const r of d.ledger) {
    const dept = resolveDepartment(r, contracts, budget);
    departmentFrom[dept.from] += r.cents;
    agencies.push({ name: dept.label, cents: r.cents, count: rollups ? null : r.records });
    const code = rowCode(r.contract, contracts);
    const mapped = mapCategory(CHI_CATEGORY_RULES, {
      code,
      name: codeName(code),
      agency: agencyName(dept.label),
      program: chiCleanName(r.payee),
      payeeType: payeeKind(r.payee),
    });
    categories.push({
      code,
      name: codeName(code),
      ...mapped,
      cents: r.cents,
      payee: chiCleanName(r.payee),
      agency: dept.label,
    });
  }
  const unmapped = categories
    .filter((c) => c.rule === UNMAPPED_RULE)
    .reduce((s, c) => s + Math.abs(c.cents), 0);
  if (unmapped > MAX_UNMAPPED_SHARE * totalCents)
    throw new Error(
      `FY${fy}: ${(unmapped / totalCents).toFixed(4)} of dollars are in unmapped codes: ${[
        ...new Set(categories.filter((c) => c.rule === UNMAPPED_RULE).map((c) => c.code)),
      ].join(", ")}`,
    );

  const payees = buildPayees(
    d.payees.map((p) => ({ name: p.payee, cents: p.cents })),
    totalCents,
    CHI_PRIVACY,
    CHI.topPayees,
    chiCleanName,
  );
  printHeldForReview(fy, payees.heldForReview);

  let monthly: { month: string; cents: number }[] | { note: string };
  if (rollups) {
    monthly = {
      note: `Contract payments of ${fy} are published only as yearly totals by vendor and contract number, without dates, so months are not reported.`,
    };
  } else {
    monthly = d.monthly.map((m) => ({
      month: `${fy}-${String(m.month).padStart(2, "0")}`,
      cents: m.cents,
    }));
    const monthCents = d.monthly.reduce((s, m) => s + m.cents, 0);
    if (monthCents !== totalCents || d.monthly.some((m) => m.month < 1 || m.month > 12))
      throw new Error(`FY${fy}: months sum to ${monthCents} cents, total ${totalCents}`);
  }

  const receipt = (query: string, note?: string) => ({
    sourceId: paymentsSourceId(fy),
    query,
    ...(note ? { note } : {}),
  });
  const notes: string[] = [];
  if (rollups)
    notes.push(
      `Contract payments ($${Math.round(rollups.cents / 100).toLocaleString("en-US")}) are published as yearly totals by vendor and contract number; direct vouchers ($${Math.round((itemized?.cents ?? 0) / 100).toLocaleString("en-US")}) are itemized. Payment counts are not given because the rollups do not count payments.`,
    );
  const { year, redaction } = assembleYear({
    fiscalYear: fy,
    startMonth: CHI.fiscalYearStartMonth,
    kind: "City",
    complete: fy <= CHI.lastYear,
    precision: 1,
    totalCents,
    paymentCount: rollups ? null : sourceRecords,
    agencies,
    agencyName,
    categories,
    payees,
    monthly,
    receipts: {
      total: receipt(d.receipts.total, "Summed over both rows (itemized and yearly rollups)."),
      byAgency: receipt(
        d.receipts.ledger,
        `Department is department_name; where it is blank, a contract payment takes its contract's single department in the Contracts dataset (${contractsReceipt}), and otherwise a payment takes the department whose number follows "PV" in its voucher number, named from the ${fy} budget ordinance (${budgetReceipt}).`,
      ),
      byCategory: receipt(
        d.receipts.ledger,
        "Each contract's type comes from the Contracts dataset; contract types, direct vouchers and payees are mapped by the rules in pipeline/checkbooks/chicago/categories.ts.",
      ),
      payees: receipt(d.receipts.payees),
      ...(rollups
        ? {}
        : { monthly: receipt(d.receipts.monthly, "month_no is the month of check_date.") }),
    },
    notes,
  });
  return { year, redaction, sourceCents, departmentFrom };
}

async function main(): Promise<void> {
  checkRules(CHI_CATEGORY_RULES);
  const options = runOptions(CHI.code);
  const { contracts, receipt: contractsReceipt } = await fetchContracts(options);
  const years: CheckbookYear[] = [];
  const redactions: ReturnType<typeof assembleYear>["redaction"][] = [];
  const reconciliation: CheckbookReconciliation[] = [];
  const sources: Source[] = [];
  for (let fy = CHI.firstYear; fy <= CHI.lastYear; fy++) {
    const budget = await fetchBudgetDepartments(options, fy);
    const namesFrom = CHI_BUDGET_NAMES_FROM[fy];
    if (namesFrom !== undefined) {
      const named = await fetchBudgetDepartments(options, namesFrom);
      for (const no of budget.departments.keys()) {
        const name = named.departments.get(no);
        if (!name)
          throw new Error(`Budget ${fy}: department ${no} is not in the ${namesFrom} ordinance`);
        budget.departments.set(no, name);
      }
      budget.receipt = `${budget.receipt}, named from ${named.receipt}`;
    }
    const data = await fetchChiYear(options, fy);
    const built = buildYear(data, contracts, budget.departments, budget.receipt, contractsReceipt);
    years.push(built.year);
    redactions.push(built.redaction);
    reconciliation.push(...internalChecks(built.year, paymentsSourceId(fy)));
    reconciliation.push(
      sourceTotalCheck(built.year, centsToDollars(built.sourceCents), paymentsSourceId(fy)),
    );
    sources.push(
      sourceFromManifest(options.manifest, `${CHI.rawDir}/fy${fy}/`, {
        id: paymentsSourceId(fy),
        name: "City of Chicago, Payments",
        dataset: `Payments (data.cityofchicago.org ${CHI.dataset}), checks dated in ${fy}, summed by the SoQL queries in each figure's receipt`,
        url: CHI.datasetUrl,
        coversYear: fy,
        terms: CHI.terms,
      }),
      sourceFromManifest(options.manifest, `${CHI.rawDir}/budget/departments-fy${fy}`, {
        id: budgetSourceId(fy),
        name: "City of Chicago, Budget Ordinance - Appropriations",
        dataset: `${fy} Budget Ordinance - Appropriations (data.cityofchicago.org ${CHI_BUDGET_DATASETS[fy]}): department numbers and names (query: ${budget.receipt})`,
        url: `https://data.cityofchicago.org/d/${CHI_BUDGET_DATASETS[fy]}`,
        coversYear: fy,
        terms: CHI.terms,
      }),
    );
    const from = built.departmentFrom;
    const share = (c: number) => `${((100 * c) / built.sourceCents).toFixed(1)}%`;
    console.log(
      `FY${fy}: $${built.year.total.toLocaleString("en-US")}; department from payment ${share(from.payment)}, contract ${share(from.contract)}, voucher ${share(from.voucher)}, none ${share(from.none)}`,
    );
  }
  sources.push(
    sourceFromManifest(options.manifest, `${CHI.rawDir}/contracts/`, {
      id: CONTRACTS_SOURCE,
      name: "City of Chicago, Contracts",
      dataset: `Contracts (data.cityofchicago.org ${CHI.contractsDataset}): department and contract type of each contract number (query: ${contractsReceipt})`,
      url: CHI.contractsUrl,
      coversYear: CHI.lastYear,
      terms: CHI.terms,
    }),
  );

  const acfr = new Map<number, { amount: number; sourceId: string }>();
  const acfrMissing: number[] = [];
  for (const report of await fetchAcfrReports(options)) {
    const fy = report.fiscalYear;
    const r = CHI_ACFR[fy]!;
    if (report.path === null) {
      acfrMissing.push(fy);
      continue;
    }
    checkAcfrTotal(fy, report.path);
    acfr.set(fy, { amount: r.totalExpendituresThousands * 1000, sourceId: acfrSourceId(fy) });
    sources.push(
      sourceFromManifest(options.manifest, acfrRawPath(fy), {
        id: acfrSourceId(fy),
        name: "City of Chicago, Annual Comprehensive Financial Report",
        dataset: `Annual Comprehensive Financial Report for the year ended December 31, ${fy}, published by the Comptroller on chicago.gov (${r.page}): Statement of Revenues, Expenditures and Changes in Fund Balances, Governmental Funds (Exhibit 4), Total Governmental Funds column, Total Expenditures, $${r.totalExpendituresThousands.toLocaleString("en-US")} thousand`,
        url: r.url,
        coversYear: fy,
        terms: "Public record of the City of Chicago",
      }),
    );
  }
  const acfrNote =
    acfrMissing.length === 0
      ? []
      : [
          `No comparison with the City's audited financial statements (ACFR) for ${acfrMissing.join(", ")}: the City publishes its ACFRs on chicago.gov, but the site did not serve the PDFs to our pipeline, and we do not use copies from sites whose robots.txt disallows automated access.`,
        ];

  reconciliation.push(
    ...cityRatioChecks(CHI.placeId, years, {
      census: {
        min: 0.5,
        max: 0.9,
        maxDrift: 0.1,
        explanation:
          "Expected gap: Census general expenditure counts City payroll, which is paid outside the Payments dataset, and leaves out the water and sewer utilities, debt principal, the City's contributions to its own pension funds and payroll deductions forwarded to third parties, which the Payments dataset includes.",
      },
      acfr: {
        totals: acfr,
        band: {
          min: 0.65,
          max: 1.0,
          maxDrift: 0.1,
          explanation:
            "Expected gap: the audited governmental funds' expenditures include City payroll, which is paid outside the Payments dataset; the Payments dataset includes the airports, water and sewer enterprise funds (outside governmental funds) and payroll deductions forwarded to third parties.",
        },
      },
    }),
  );

  const file: CheckbookFile = {
    schemaVersion: 1,
    placeId: CHI.placeId,
    state: CHI.state,
    name: CHI.name,
    fiscalYearStartMonth: CHI.fiscalYearStartMonth,
    basis: `Payments in the City of Chicago's Payments dataset (data.cityofchicago.org ${CHI.dataset}), by the year of the check date, with each contract's department and type from the Contracts dataset (${CHI.contractsDataset}).`,
    coverage: {
      firstYear: CHI.firstYear,
      lastYear: CHI.lastYear,
      latestCompleteYear: CHI.lastYear,
      missingYears: CHI_MISSING_YEARS,
      scope: {
        includes: [
          "Payments in the City's Payments dataset, by the year of the check date (the City's fiscal year is the calendar year), from 2022: contract payments and direct vouchers.",
          "Direct vouchers: debt service, pension contributions, utilities, third-party payroll, court and legal settlements, refunds and small purchases.",
          "Payroll deductions the City forwards (deferred compensation, credit unions, union dues) and its contributions to the four City pension funds.",
          "The airports and the water and sewer enterprise funds.",
        ],
        excludes: [
          "City payroll, which is paid outside the Payments dataset.",
          "2015 to 2021: the dataset holds no direct vouchers before 2022, about half of what the City paid in 2022-2025, so a total for those years would not be comparable.",
          "A department for direct vouchers, which the dataset does not record.",
          "Names of people paid refunds, settlements and reimbursements: they are counted only as payments to individuals.",
        ],
      },
      censusRatioBand: {
        min: 0.5,
        max: 0.9,
        justification:
          "Census general expenditure counts City payroll, which is paid outside the Payments dataset, and leaves out the water and sewer utilities, debt principal, the City's contributions to its own pension funds and payroll deductions forwarded to third parties, which the Payments dataset includes. Observed 2022-2023: 0.65-0.67. This is the band set in pipeline/checkbooks/chicago/run.ts.",
      },
    },
    years,
    redactionLog: { rules: PRIVACY_RULES, years: redactions },
    reconciliation,
    notes: [
      "The City's fiscal year is the calendar year; a payment is counted in the year of its check date.",
      "City payroll is not in the Payments dataset. Payroll deductions the City forwards (deferred compensation, credit unions, union dues) and its contributions to the four City pension funds are.",
      "Direct vouchers are payments without a contract: debt service, pension contributions, utilities, third-party payroll, court and legal settlements, refunds and small purchases. The dataset records no department for them; the department is taken from the voucher number where it has one.",
      "The Payments dataset has no expense code. Categories come from each contract's type in the Contracts dataset and, for direct vouchers and ordinance agreements, from what the payee is (an employee health plan, a pension fund, a bond trustee, another government).",
      "Refunds, settlements and reimbursements are paid to people by name in the City's data; they are counted only in payments to individuals.",
      "Payments to other governments (the CTA, the Park District, Cook County's offices, the Board of Education) are listed as payments; the records do not say what for.",
      ...acfrNote,
    ],
  };
  await writeOutputs(CHI.code, file, sources, options.manifest);
  const failed = reconciliation.filter((r) => r.status === "fail");
  console.log(
    `Wrote data/checkbooks/${CHI.placeId}.json: ${years.length} years, ${failed.length} failed checks`,
  );
  if (process.argv.includes("--rules")) {
    // Console only: dollars by rule, to check the mapping by hand.
    for (const y of years)
      if (Array.isArray(y.byCategory))
        for (const c of y.byCategory)
          for (const s of c.stateCategories)
            console.log(`FY${y.fiscalYear}\t${c.category}\t${s.rule}\t${s.code}\t${s.amount}`);
  }
}

if (import.meta.url === `file://${process.argv[1]}`) await main();
