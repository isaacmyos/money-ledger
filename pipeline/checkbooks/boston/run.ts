// Boston checkbook: npx tsx pipeline/checkbooks/boston/run.ts [--offline] [--review] [--rules]
// Reads the City's Checkbook Explorer CSVs on Analyze Boston (one per fiscal year, FY2012 to the
// latest complete fiscal year), streams and sums them, checks each year against the portal's own
// datastore total, Census city-government general expenditure and the audited governmental-funds
// expenditures, and writes data/checkbooks/2507000.json. Field meanings are in config.ts.
import type {
  CheckbookFile,
  CheckbookReconciliation,
  CheckbookYear,
} from "../../../schema/checkbook.ts";
import type { Source } from "../../../schema/types.ts";
import { centsToDollars } from "../lib/apportion.ts";
import { assembleYear, type AgencyInput, type CategoryInput } from "../lib/assemble.ts";
import { censusStateSpending } from "../lib/census.ts";
import { checkRules, mapCategory, UNMAPPED_RULE } from "../lib/category-map.ts";
import { readableAgencyName } from "../lib/normalize.ts";
import { printHeldForReview, REPO_ROOT, runOptions, writeOutputs } from "../lib/output.ts";
import { buildPayees, classifyPayee } from "../lib/privacy.ts";
import { internalChecks, ratioChecks, sourceTotalCheck } from "../lib/reconcile.ts";
import { PRIVACY_RULES } from "../lib/rules-text.ts";
import { sourceFromManifest } from "../lib/sources.ts";
import { BOS_CATEGORY_RULES } from "./categories.ts";
import {
  BOS,
  BOS_ACFR,
  BOS_AGENCY_NAMES,
  BOS_MISSING_YEARS,
  BOS_PRIVACY,
  acfrPage,
  bosCleanName,
} from "./config.ts";
import {
  acfrRelPath,
  bosLines,
  fetchAcfr,
  fetchBosYear,
  type BosYearFiles,
  type PortalTotalRow,
} from "./fetch.ts";

/** Largest share of a year's dollars allowed to fall to the "unmapped" rule. */
const MAX_UNMAPPED_SHARE = 0.001;

export const paymentsSourceId = (fy: number) => `boston-checkbook-fy${fy}`;
export const ACFR_SOURCE = "boston-acfr-fy2025";

export const agencyName = (raw: string): string =>
  BOS_AGENCY_NAMES[raw.replace(/\s+/g, " ").trim().toUpperCase()] ?? readableAgencyName(raw);

/** What a payee is, for the category rules only: person, government, organization or unknown. */
export function payeeKind(name: string): string {
  const cls = classifyPayee(bosCleanName(name), [], BOS_PRIVACY);
  if (cls.bucket === "individual") return "person";
  if (cls.bucket === "candidate")
    return cls.kind === "government" ? "government" : cls.verified ? "organization" : "unknown";
  return "unknown";
}

/** The year's sums, read from the cached CSV. */
export interface BosYearSums {
  lines: number;
  cents: number;
  /** By department, account, account description and payee. */
  ledger: Map<
    string,
    { dept: string; code: string; name: string; payee: string; cents: number; lines: number }
  >;
  payees: Map<string, number>;
  /** By calendar month of the Entered date ("2024-07"). */
  months: Map<string, number>;
  negativeLines: number;
  negativeCents: number;
  /** Lines published in scientific notation, their dollars, and the most their sum can be off. */
  scientificLines: number;
  scientificCents: number;
  scientificBoundCents: number;
}

/** The first and last day of fiscal year `fy` (July to June). */
export const fiscalYearBounds = (fy: number) => ({ from: `${fy - 1}-07-01`, to: `${fy}-06-30` });

export async function sumYear(files: BosYearFiles): Promise<BosYearSums> {
  const fy = files.fiscalYear;
  const { from, to } = fiscalYearBounds(fy);
  const sums: BosYearSums = {
    lines: 0,
    cents: 0,
    ledger: new Map(),
    payees: new Map(),
    months: new Map(),
    negativeLines: 0,
    negativeCents: 0,
    scientificLines: 0,
    scientificCents: 0,
    scientificBoundCents: 0,
  };
  for await (const l of bosLines(files.csvPath, files.resource)) {
    if (l.entered < from || l.entered > to)
      throw new Error(`FY${fy}: a line entered ${l.entered}, outside ${from} to ${to}`);
    sums.lines += 1;
    sums.cents += l.cents;
    if (l.cents < 0) {
      sums.negativeLines += 1;
      sums.negativeCents += l.cents;
    }
    if (l.scientific) {
      sums.scientificLines += 1;
      sums.scientificCents += l.cents;
      sums.scientificBoundCents += l.halfStepCents;
    }
    const key = [l.deptName, l.account, l.accountDescr, l.vendor].join("\u0000");
    const row = sums.ledger.get(key) ?? {
      dept: l.deptName,
      code: l.account,
      name: l.accountDescr,
      payee: l.vendor,
      cents: 0,
      lines: 0,
    };
    row.cents += l.cents;
    row.lines += 1;
    sums.ledger.set(key, row);
    sums.payees.set(l.vendor, (sums.payees.get(l.vendor) ?? 0) + l.cents);
    const month = l.entered.slice(0, 7);
    sums.months.set(month, (sums.months.get(month) ?? 0) + l.cents);
  }
  return sums;
}

/** The portal's own total for the year, or null when its datastore does not hold the whole file. */
export function portalTotal(
  files: BosYearFiles,
): { cents: number; lines: number; note: string } | null {
  const r = files.resource;
  const rows: PortalTotalRow[] = files.portalTotal;
  if (r.datastore === "partial") return null;
  if (r.datastore === "twice") {
    const first = rows.filter((x) => x.firstCopy === true);
    const second = rows.filter((x) => x.firstCopy === false);
    const total = (xs: PortalTotalRow[]) => ({
      cents: xs.reduce((s, x) => s + x.cents, 0),
      lines: xs.reduce((s, x) => s + x.lines, 0),
    });
    const a = total(first);
    const b = total(second);
    if (a.cents !== b.cents || a.lines !== b.lines || a.lines !== r.lines)
      throw new Error(`FY${files.fiscalYear}: the datastore's two copies differ`);
    return {
      ...a,
      note: `The portal's datastore holds this file twice (rows 1-${r.lines} and ${r.lines! + 1}-${2 * r.lines!}, identical totals); the first copy is compared.`,
    };
  }
  return {
    cents: rows.reduce((s, x) => s + x.cents, 0),
    lines: rows.reduce((s, x) => s + x.lines, 0),
    note: "The portal's datastore total for the same resource, summed by its own SQL query.",
  };
}

interface Built {
  year: CheckbookYear;
  redaction: ReturnType<typeof assembleYear>["redaction"];
  portal: ReturnType<typeof portalTotal>;
}

const dollars = (cents: number) =>
  `${cents < 0 ? "-" : ""}$${Math.abs(Math.round(cents / 100)).toLocaleString("en-US")}`;

function buildYear(files: BosYearFiles, sums: BosYearSums): Built {
  const fy = files.fiscalYear;
  const totalCents = sums.cents;
  const portal = portalTotal(files);
  if (portal && portal.lines !== sums.lines)
    throw new Error(`FY${fy}: ${sums.lines} lines in the file, ${portal.lines} in the datastore`);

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
    const mapped = mapCategory(BOS_CATEGORY_RULES, {
      code: r.code,
      name: r.name,
      agency: agencyName(r.dept),
      program: bosCleanName(r.payee),
      payeeType: kindOf(r.payee),
    });
    categories.push({ code: r.code, name: r.name, ...mapped, cents: r.cents });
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

  // Every ledger row names its department and payee, so the payee ledger gets who paid whom.
  const payees = buildPayees(
    [...sums.ledger.values()].map((r) => ({ name: r.payee, cents: r.cents, agency: r.dept })),
    totalCents,
    BOS_PRIVACY,
    BOS.topPayees,
    bosCleanName,
  );
  printHeldForReview(fy, payees.heldForReview);

  const monthly = [...sums.months.entries()].map(([month, cents]) => ({ month, cents }));

  const selection = `${files.csvUrl}: every row, summed`;
  const receipt = (query: string, note?: string) => ({
    sourceId: paymentsSourceId(fy),
    query,
    ...(note ? { note } : {}),
  });
  const notes: string[] = [
    `Counts are voucher distribution lines as published (${sums.lines.toLocaleString("en-US")} this year), not checks.`,
  ];
  if (sums.negativeLines > 0)
    notes.push(
      `${sums.negativeLines.toLocaleString("en-US")} lines are negative (corrections), ${dollars(sums.negativeCents)} in all; they are netted in every figure.`,
    );
  if (sums.scientificLines > 0)
    notes.push(
      `${sums.scientificLines} lines of $10 million or more (${dollars(sums.scientificCents)} in all) are published in scientific notation with three significant digits ("1.53E+07"), so each is exact only to $100,000. They are read as written; the year's true total can differ from the published one by up to ${dollars(sums.scientificBoundCents)}.`,
    );
  if (fy === 2021)
    notes.push(
      "The file has no lines entered in July 2020: its first is dated August 1, 2020, and the FY2020 file ends June 29, 2020. July 2020's payments are not in the published data.",
    );
  if (fy === 2023)
    notes.push(
      "The file's Fiscal Year column says 2022 on the lines entered July to October 2022 (34,293 lines); they are counted in FY2023, the year of the file and of their dates, and none repeats a line of the FY2022 file.",
    );
  if (!portal)
    notes.push(
      `The portal's datastore copy of this file holds only ${files.portalTotal.reduce((s, x) => s + x.lines, 0).toLocaleString("en-US")} of its ${sums.lines.toLocaleString("en-US")} lines, so there is no independent total; the total is checked against a separate recount of the cached file in tests/checkbooks/boston.test.ts.`,
    );
  const { year, redaction } = assembleYear({
    fiscalYear: fy,
    startMonth: BOS.fiscalYearStartMonth,
    kind: "City",
    complete: fy <= BOS.lastYear,
    precision: 1,
    totalCents,
    paymentCount: sums.lines,
    agencies,
    agencyName,
    categories,
    payees,
    monthly,
    receipts: {
      total: receipt(selection, "Monetary Amount over every line of the year's file."),
      byAgency: receipt(`${files.csvUrl}: rows summed by Dept Name`),
      byCategory: receipt(
        `${files.csvUrl}: rows summed by Account and Account Descr`,
        "Accounts are mapped by the rules in pipeline/checkbooks/boston/categories.ts; grant accounts and special appropriations are split by payee.",
      ),
      payees: receipt(`${files.csvUrl}: rows summed by Vendor Name`),
      monthly: receipt(
        `${files.csvUrl}: rows summed by the month of Entered`,
        "The month the voucher line was entered.",
      ),
    },
    notes,
  });
  return { year, redaction, portal };
}

async function main(): Promise<void> {
  checkRules(BOS_CATEGORY_RULES);
  const options = runOptions(BOS.code);
  const years: CheckbookYear[] = [];
  const redactions: ReturnType<typeof assembleYear>["redaction"][] = [];
  const reconciliation: CheckbookReconciliation[] = [];
  const sources: Source[] = [];
  for (let fy = BOS.firstYear; fy <= BOS.lastYear; fy++) {
    const files = await fetchBosYear(options, fy);
    const sums = await sumYear(files);
    const built = buildYear(files, sums);
    years.push(built.year);
    redactions.push(built.redaction);
    reconciliation.push(...internalChecks(built.year, paymentsSourceId(fy)));
    if (built.portal) {
      const check = sourceTotalCheck(
        built.year,
        centsToDollars(built.portal.cents),
        paymentsSourceId(fy),
      );
      reconciliation.push({ ...check, note: `${check.note} ${built.portal.note}` });
    }
    sources.push(
      sourceFromManifest(options.manifest, `${BOS.rawDir}/fy${fy}/`, {
        id: paymentsSourceId(fy),
        name: "City of Boston, Checkbook Explorer",
        dataset: `Checkbook Explorer (data.boston.gov checkbook-explorer), FY${fy} CSV (resource ${files.resource.id}), every line summed; the portal's total for the year from its datastore (${files.totalUrl})`,
        url: files.csvUrl,
        coversYear: fy,
        terms: BOS.terms,
      }),
    );
    console.log(
      `FY${fy}: $${built.year.total.toLocaleString("en-US")} from ${sums.lines.toLocaleString("en-US")} lines${built.portal ? "" : " (no portal total)"}`,
    );
  }

  await fetchAcfr(options);
  const acfr = new Map<number, { amount: number; sourceId: string }>();
  for (const [key, thousands] of Object.entries(BOS_ACFR.totalExpendituresThousands))
    acfr.set(Number(key), { amount: thousands * 1000, sourceId: ACFR_SOURCE });
  sources.push(
    sourceFromManifest(options.manifest, acfrRelPath(), {
      id: ACFR_SOURCE,
      name: "City of Boston, Annual Comprehensive Financial Report",
      dataset: `FY2025 ACFR, Statistical Section, "Changes in Fund Balances of Governmental Funds, Last Ten Fiscal Years", Total Expenditures, FY2016-FY2025 (PDF pages ${acfrPage(2025)}-${acfrPage(2016)}, printed pages 137-138), in thousands: ${Object.entries(
        BOS_ACFR.totalExpendituresThousands,
      )
        .map(([fy, t]) => `FY${fy} $${t.toLocaleString("en-US")}`)
        .join(", ")}`,
      url: BOS_ACFR.url,
      coversYear: 2025,
      terms: "Public record (City of Boston Auditing Department)",
    }),
  );

  const censusExplanation =
    "Expected gap: Census city-government general expenditure counts City payroll (including the Boston Public Schools), pension contributions, state assessments and most debt service, none of which is paid through the Checkbook Explorer; the checkbook holds what departments pay to vendors, grantees and people: contracts, supplies, health insurance premiums, grants and loans.";
  const census = censusStateSpending(REPO_ROOT, BOS.placeId, "city_government");
  reconciliation.push(
    ...ratioChecks("census_ratio", years, census, {
      low: 0.15,
      high: 0.45,
      maxDrift: 0.1,
      explanation: censusExplanation,
    }),
    ...ratioChecks("state_ledger_ratio", years, acfr, {
      low: 0.15,
      high: 0.45,
      maxDrift: 0.1,
      explanation:
        "Expected gap: the audited governmental funds' expenditures include City payroll, retirement costs, state and district assessments and debt service, which are not paid through the Checkbook Explorer.",
    }),
  );

  const file: CheckbookFile = {
    schemaVersion: 1,
    placeId: BOS.placeId,
    state: BOS.state,
    name: BOS.name,
    fiscalYearStartMonth: BOS.fiscalYearStartMonth,
    basis: `Every line of the City of Boston's Checkbook Explorer CSVs on Analyze Boston (data.boston.gov checkbook-explorer), one file per fiscal year, FY${BOS.firstYear}-FY${BOS.lastYear}.`,
    coverage: {
      firstYear: BOS.firstYear,
      lastYear: BOS.lastYear,
      latestCompleteYear: BOS.lastYear,
      missingYears: BOS_MISSING_YEARS,
      scope: {
        includes: [
          "Payments City departments make to vendors, grantees and others, as published in the Checkbook Explorer, by the fiscal year of the file (July to June), from FY2012 (July 2011).",
          "The Boston Public Schools' purchases: contracted transportation, special education tuition, supplies and equipment.",
          "Employee and retiree health insurance paid to the insurers: $0.22-0.33 billion a year in FY2012-FY2021, $0.04-0.13 billion in FY2022-FY2025 and $7 million in FY2026.",
          "Capital construction contracts, grants, housing loans, trust-fund awards, lease-purchase payments, and bond refunding and issuance costs in the years they were paid this way (FY2012-FY2013, FY2015-FY2016, FY2018, FY2020-FY2021).",
        ],
        excludes: [
          "City payroll, which the dataset page says is not in the Checkbook Explorer (it is in the Employee Earnings Report).",
          "Independent City agencies, which the dataset page says are not included.",
          "Pension contributions and state and district assessments: no payments to the retirement system or for assessments appear in the files. Regular bond principal and interest appear only as listed above.",
          "July 2020: the FY2021 file has no lines entered that month.",
          "FY2027 (July 2026 to June 2027), still in progress.",
          "Names of people paid refunds, settlements, stipends and small contracts: they are counted only as payments to individuals.",
        ],
      },
      censusRatioBand: {
        min: 0.15,
        max: 0.45,
        justification:
          "Census city-government general expenditure counts City payroll (including the Boston Public Schools), pension contributions, state assessments and most debt service, none of which is paid through the Checkbook Explorer. Observed FY2012-FY2024: 0.21-0.36 (about 0.30 to FY2021, about 0.22 from FY2022 as Census spending grew faster than vendor payments). This is the band set in pipeline/checkbooks/boston/run.ts.",
      },
    },
    years,
    redactionLog: { rules: PRIVACY_RULES, years: redactions },
    reconciliation,
    notes: [
      "The City's fiscal year runs July to June and is named for the year it ends: FY2025 is July 2024 to June 2025. Each year is one file of the Checkbook Explorer; every line's Entered date falls in that year.",
      "Payroll is not in the Checkbook Explorer, and neither are the City's independent agencies. No payments for pensions or state assessments appear in it, and bond payments only in some years, so its total is about a quarter of the City's governmental-funds expenditures.",
      "Payments to health insurers for employee and retiree plans, recorded under the Health Insurance department, were the largest item to FY2021 ($0.22-0.33 billion a year); they fall to $0.04-0.13 billion in FY2022-FY2025 and $7 million in FY2026. The records do not say why.",
      "Payments to the Boston Public Library from trust funds are counted as transfers between City accounts, since the library is a City department and spends the money again.",
      "People are listed by name as payees in the City's data (refunds, settlements, stipends and small contracts); they are counted only in payments to individuals.",
      "Amounts are dollars and cents, summed exactly; negative lines are corrections and are netted.",
    ],
  };
  await writeOutputs(BOS.code, file, sources, options.manifest);
  const failed = reconciliation.filter((r) => r.status === "fail");
  console.log(
    `Wrote data/checkbooks/${BOS.placeId}.json: ${years.length} years, ${failed.length} failed checks`,
  );
  if (process.argv.includes("--rules")) {
    // Console only: dollars by rule and code, to check the mapping by hand.
    for (const y of years)
      if (Array.isArray(y.byCategory))
        for (const c of y.byCategory)
          for (const s of c.stateCategories)
            console.log(
              `FY${y.fiscalYear}\t${c.category}\t${s.rule}\t${s.code}\t${s.name}\t${s.amount}`,
            );
  }
}

if (import.meta.url === `file://${process.argv[1]}`) await main();
