// Las Vegas checkbook: npx tsx pipeline/checkbooks/lasvegas/run.ts [--offline] [--review] [--rules]
// Reads the newest copy of the City's Open Checkbook table (FY2015 to FY2026, the complete years
// it holds), summed on the server by statistics queries; checks each year against the copy's own
// count and sum, against the two copies before it, and against the City's ACFR and Census; and
// writes data/checkbooks/3240000.json.
//
// Field meanings, checked against the values (December 14, 2026):
// - One row per payment line (about 30,000 a year), with its amount in TRANSACTION_AMOUNT. Every
//   amount in FY2015-FY2027 is above zero: no voids, reversals or credits are published.
// - FISCAL_YEAR is the City's fiscal year (July to June, named for the year it ends) and
//   FISCAL_MONTH its accounting period (1 = July). TRANSACTION_DATE falls in the period's month
//   for nearly every row; a few rows carry an earlier date. Months here are the periods.
// - DEPARTMENT is the paying department, spelled two ways for some ("Public Works", "PUBLIC
//   WORKS") and cut short for others (ending in " S"); "CITY WIDE" holds citywide accounts
//   (purchasing-card bills, room taxes paid on, refunds, payroll withholdings).
// - EXPENDITURE_ACTIVITY_TYPE is the account the line was charged to (471 names, no codes), and
//   FUND_TYPE the fund. VENDOR is the payee; the table records no payee type.
// - FY2027 (July 2026 onward) is in progress and left out.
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
import { censusScopeFor, censusStateSpending } from "../lib/census.ts";
import { assembleYear, type AgencyInput, type CategoryInput } from "../lib/assemble.ts";
import { checkRules, mapCategory, UNMAPPED_RULE } from "../lib/category-map.ts";
import { GrantPayees } from "../lib/grant-rows.ts";
import { fiscalPeriodMonth, readableAgencyName } from "../lib/normalize.ts";
import { printHeldForReview, REPO_ROOT, runOptions, writeOutputs } from "../lib/output.ts";
import { buildPayees } from "../lib/privacy.ts";
import { internalChecks, ratioChecks, sourceTotalCheck, type RatioBand } from "../lib/reconcile.ts";
import { PRIVACY_RULES } from "../lib/rules-text.ts";
import { sourceFromManifest } from "../lib/sources.ts";
import { LV_CATEGORY_RULES } from "./categories.ts";
import {
  LATEST_LOAD,
  LV,
  LV_ACFR,
  LV_ACFR_EXPENDITURES,
  LV_ACRONYMS,
  LV_AGENCY_NAMES,
  LV_MISSING_YEARS,
  PREVIOUS_LOADS,
  TABLE_WHEN_READ,
  itemPage,
  layerInfoUrl,
  lvCleanName,
  lvPrivacy,
} from "./config.ts";
import {
  extentUrl,
  fetchGrantPayees,
  fetchLv,
  ledgerPageUrl,
  loadUrl,
  monthsUrl,
  payeePageUrl,
  totalUrl,
  yearDir,
  type GrantPayeeGroup,
  type LedgerGroup,
  type LvFiles,
  type Sum,
  type YearFiles,
} from "./fetch.ts";

/** Largest share of a year's dollars allowed to fall to the "unmapped" rule. */
const MAX_UNMAPPED_SHARE = 0.001;

export const paymentsSourceId = (fy: number) => `lasvegas-open-checkbook-fy${fy}`;
export const COPIES_SOURCE = "lasvegas-open-checkbook-copies";
export const ACFR_SOURCE = "lasvegas-acfr-fy2025";

/** A readable department name: the City's labels, with case and cut-short names fixed. */
export const agencyName = (raw: string): string => {
  const clean = raw.replace(/\s+/g, " ").trim();
  if (clean === "") return "Department not recorded";
  return LV_AGENCY_NAMES[clean] ?? readableAgencyName(clean, LV_ACRONYMS);
};

/** The shared category of one summed ledger group. */
export function categoryOf(g: Pick<LedgerGroup, "activity" | "department" | "fund">) {
  return mapCategory(LV_CATEGORY_RULES, {
    code: g.activity,
    name: g.activity,
    agency: g.department,
    program: g.fund,
  });
}

/** The fiscal year's months, July to June. */
export const fiscalMonths = (fy: number): string[] =>
  Array.from({ length: 12 }, (_, i) => fiscalPeriodMonth(fy, i + 1, LV.fiscalYearStartMonth));

const millions = (cents: number) => `$${(cents / 1e8).toFixed(1)} million`;
const sumBy = <T extends Sum>(rows: readonly T[]): Sum => ({
  lines: rows.reduce((s, r) => s + r.lines, 0),
  cents: rows.reduce((s, r) => s + r.cents, 0),
});

interface Built {
  year: CheckbookYear;
  redaction: ReturnType<typeof assembleYear>["redaction"];
}

const ledgerKey = (g: Pick<LedgerGroup, "department" | "activity" | "fund">) =>
  `${g.department}\u0000${g.activity}\u0000${g.fund}`;

/** The activity types of the ledger groups mapped to Grants to organizations. */
function grantActivities(y: YearFiles): string[] {
  return [
    ...new Set(
      y.ledger
        .filter((g) => categoryOf(g).category === "grants_to_organizations")
        .map((g) => g.activity),
    ),
  ];
}

function buildYear(y: YearFiles, grantRows: readonly GrantPayeeGroup[]): Built {
  const fy = y.fiscalYear;
  for (const [what, s] of [
    ["ledger pages", sumBy(y.ledger)],
    ["payee pages", sumBy(y.payees)],
    ["fiscal months", sumBy(y.months)],
  ] as const)
    if (s.lines !== y.table.lines || s.cents !== y.table.cents)
      throw new Error(
        `FY${fy}: ${what} hold ${s.lines} lines and ${s.cents} cents; the copy ${y.table.lines} and ${y.table.cents}`,
      );
  const totalCents = y.table.cents;
  for (const [what, keys] of [
    ["ledger", y.ledger.map(ledgerKey)],
    ["payee", y.payees.map((g) => g.vendor)],
  ] as const)
    if (new Set(keys).size !== keys.length) throw new Error(`FY${fy}: a ${what} group repeats`);
  if ([...y.ledger, ...y.payees].some((g) => g.cents <= 0))
    throw new Error(`FY${fy}: a group sums to zero or less`);

  const valid = fiscalMonths(fy);
  const monthly = y.months.map((m) => {
    const month = fiscalPeriodMonth(fy, m.period, LV.fiscalYearStartMonth);
    if (!valid.includes(month)) throw new Error(`FY${fy}: period ${m.period}`);
    return { month, cents: m.cents };
  });

  const agencies: AgencyInput[] = [];
  const rows: { key: string; row: CategoryInput }[] = [];
  for (const g of y.ledger) {
    agencies.push({
      name: g.department || "Department not recorded",
      cents: g.cents,
      count: g.lines,
    });
    rows.push({
      key: ledgerKey(g),
      row: { code: g.activity, name: g.activity, ...categoryOf(g), cents: g.cents },
    });
  }
  // The grant rows by agency and payee (data/checkbooks/grants/); the categories still sum by code.
  const grantKeys = new Set(
    rows.filter((r) => r.row.category === "grants_to_organizations").map((r) => r.key),
  );
  const grants = new GrantPayees();
  for (const g of grantRows)
    if (grantKeys.has(ledgerKey(g))) grants.add(ledgerKey(g), g.department, g.vendor, g.cents);
  const categories: CategoryInput[] = grants.split(rows);
  const unmapped = categories
    .filter((c) => c.rule === UNMAPPED_RULE)
    .reduce((s, c) => s + c.cents, 0);
  if (unmapped > MAX_UNMAPPED_SHARE * totalCents)
    throw new Error(
      `FY${fy}: ${(unmapped / totalCents).toFixed(4)} of dollars are unmapped: ${[
        ...new Set(categories.filter((c) => c.rule === UNMAPPED_RULE).map((c) => c.code)),
      ].join("; ")}`,
    );

  const built = buildPayees(
    y.payees.map((g) => ({ name: g.vendor, cents: g.cents })),
    totalCents,
    lvPrivacy(y.payees.map((g) => g.vendor)),
    LV.topPayees,
    lvCleanName,
  );
  printHeldForReview(fy, built.heldForReview);

  const receipt = (query: string, note?: string) => ({
    sourceId: paymentsSourceId(fy),
    query,
    ...(note ? { note } : {}),
  });
  const copy = `OBJECTID ${LATEST_LOAD.first} to ${LATEST_LOAD.last} (the newest copy of the checkbook in the table)`;
  const pages = (n: number, what: string) =>
    `The table's statistics query over ${copy}, rows with FISCAL_YEAR='${fy}': count and sum of TRANSACTION_AMOUNT by ${what}, read in ${n} page${n === 1 ? "" : "s"} of ${LV.maxRecordCount} groups (resultOffset).`;
  const { year, redaction } = assembleYear({
    fiscalYear: fy,
    startMonth: LV.fiscalYearStartMonth,
    kind: "City",
    complete: true,
    precision: 1,
    totalCents,
    paymentCount: y.table.lines,
    agencies,
    agencyName,
    categories,
    payees: built,
    monthly,
    receipts: {
      total: receipt(
        totalUrl(fy),
        `The table's own count and sum of TRANSACTION_AMOUNT over ${copy}, rows with FISCAL_YEAR='${fy}', with no grouping.`,
      ),
      byAgency: receipt(
        ledgerPageUrl(fy, 1),
        `${pages(y.ledgerPages, "DEPARTMENT, EXPENDITURE_ACTIVITY_TYPE and FUND_TYPE")} Summed by DEPARTMENT.`,
      ),
      byCategory: receipt(
        ledgerPageUrl(fy, 1),
        `${pages(y.ledgerPages, "DEPARTMENT, EXPENDITURE_ACTIVITY_TYPE and FUND_TYPE")} Mapped by EXPENDITURE_ACTIVITY_TYPE (and fund) with the rules in pipeline/checkbooks/lasvegas/categories.ts.`,
      ),
      payees: receipt(payeePageUrl(fy, 1), pages(y.payeePages, "VENDOR")),
      monthly: receipt(monthsUrl(fy), `Summed by FISCAL_MONTH over ${copy}; period 1 is July.`),
    },
    notes: [
      `Counts are payment lines as published (${y.table.lines.toLocaleString("en-US")} this year): a check paying several invoices or accounts has a line for each.`,
    ],
  });
  return { year, redaction };
}

/**
 * The table holds many copies of the checkbook; the file reads the newest. Check, from the cached
 * queries, that the copy read is whole: the table is as it was when the copy was found, the copy
 * before it ends right before it, and the two copies before it give the same count and sum for
 * every year read.
 */
export function checkCopies(files: LvFiles): string {
  const e = files.extent;
  if (
    e.lines !== TABLE_WHEN_READ.rows ||
    e.first !== TABLE_WHEN_READ.firstObjectId ||
    e.last !== TABLE_WHEN_READ.lastObjectId ||
    e.last !== LATEST_LOAD.last
  )
    throw new Error(`The table changed since the newest copy was found: ${JSON.stringify(e)}`);
  const before = files.boundaryIds.filter((id) => id < LATEST_LOAD.first);
  const after = files.boundaryIds.filter((id) => id >= LATEST_LOAD.first);
  if (before.at(-1) !== LATEST_LOAD.first - 1 || (after[0] ?? Infinity) < LATEST_LOAD.first + 1000)
    throw new Error("The copy before the newest does not end right before it");
  const [latest, ...previous] = files.loads;
  for (const fy of files.years.map((y) => y.fiscalYear)) {
    const mine = latest!.byYear.get(fy);
    for (const p of previous) {
      const theirs = p.byYear.get(fy);
      if (!mine || !theirs || mine.lines !== theirs.lines || mine.cents !== theirs.cents)
        throw new Error(`FY${fy}: copies ${latest!.range.first} and ${p.range.first} differ`);
    }
  }
  const copySize = LATEST_LOAD.last - LATEST_LOAD.first + 1;
  return `The City's table holds its checkbook many times over: on December 14, 2026 it had ${e.lines.toLocaleString("en-US")} rows, while one copy is ${copySize.toLocaleString("en-US")} rows, because the table is refreshed by appending a full new copy without removing the old ones (the same payments recur about every 384,000 rows). This file reads only the newest copy, OBJECTID ${LATEST_LOAD.first.toLocaleString("en-US")} to ${LATEST_LOAD.last.toLocaleString("en-US")}: the copy before it ends with a run of payments dated December 10 and 11, 2026 at OBJECTID ${(LATEST_LOAD.first - 1).toLocaleString("en-US")}, and the two copies before it (OBJECTID ${PREVIOUS_LOADS[1].first.toLocaleString("en-US")} to ${PREVIOUS_LOADS[0].last.toLocaleString("en-US")}) give the same count and sum for every fiscal year FY${LV.firstYear}-FY${LV.lastYear}, to the cent. Summing the whole table would count each payment dozens of times.`;
}

const GAP =
  "the checkbook holds what the City paid to vendors and other payees from all its funds. It has no payroll (no wage or salary payments appear, apart from a few small lines), no bond principal and little debt interest, and no transfers between funds. It does hold payments outside governmental funds: the employee health plan and other internal service funds (insurance premiums and claims), the sanitation enterprise, and room taxes and court assessments the City collects for other governments and pays on, which Census and the governmental funds count as someone else's spending or not at all.";

export const LV_ACFR_BAND: RatioBand = {
  low: 0.28,
  high: 0.58,
  maxDrift: 0.15,
  explanation: `Expected gap: the ACFR's governmental funds expenditures (modified accrual basis) count payroll, debt service and capital outlay, while ${GAP}`,
  explainedYears: {},
};

const CENSUS_BAND = { min: 0.2, max: 0.5 } as const;

export const LV_CENSUS_BAND: RatioBand = {
  low: CENSUS_BAND.min,
  high: CENSUS_BAND.max,
  maxDrift: 0.1,
  explanation: `Expected gap: Census city government general expenditure counts payroll, debt interest and capital outlay, while ${GAP}`,
};

async function main(): Promise<void> {
  checkRules(LV_CATEGORY_RULES);
  const options = runOptions(LV.code);
  let files: LvFiles;
  try {
    files = await fetchLv(options);
  } finally {
    // Keep what was downloaded even when a later step fails.
    if (!options.offline)
      await writeJsonIfChanged(
        join(REPO_ROOT, "data", "raw-manifests", `checkbooks-${LV.code}.json`),
        sortedManifest(options.manifest),
      );
  }
  if (
    (files.item.licenseInfo ?? "").trim() !== "" ||
    (files.item.accessInformation ?? "").trim() !== ""
  )
    throw new Error("The item now states a license or credit: check LV.terms");
  const copies = checkCopies(files);

  const years: CheckbookYear[] = [];
  const redactions: Built["redaction"][] = [];
  const reconciliation: CheckbookReconciliation[] = [];
  const sources: Source[] = [];
  const latest = files.loads[0]!;
  const previous = files.loads[1]!;
  for (const y of files.years) {
    const fy = y.fiscalYear;
    const built = buildYear(y, await fetchGrantPayees(options, fy, grantActivities(y)));
    years.push(built.year);
    redactions.push(built.redaction);
    reconciliation.push(...internalChecks(built.year, paymentsSourceId(fy)));
    // The copy's sum by fiscal year (a separate query, grouped by FISCAL_YEAR) is the source total.
    const own = latest.byYear.get(fy)!;
    if (own.lines !== y.table.lines || own.cents !== y.table.cents)
      throw new Error(`FY${fy}: the copy's yearly sums disagree with its year total`);
    const check = sourceTotalCheck(built.year, centsToDollars(own.cents), paymentsSourceId(fy));
    reconciliation.push({
      ...check,
      note: `${check.note} The table's own count and sum of TRANSACTION_AMOUNT over the newest copy (OBJECTID ${LATEST_LOAD.first} to ${LATEST_LOAD.last}) by FISCAL_YEAR (${own.lines.toLocaleString("en-US")} lines, the same count as the pages), by a statistics query grouped by year (${loadUrl(LATEST_LOAD)}).`,
    });
    const prior = previous.byYear.get(fy)!;
    reconciliation.push({
      check: "published_crosscheck",
      fiscalYear: fy,
      ours: built.year.total,
      theirs: centsToDollars(prior.cents),
      ratio: null,
      status: built.year.total === centsToDollars(prior.cents) ? "pass" : "fail",
      note: `The copy of the checkbook before the newest one in the same table (OBJECTID ${PREVIOUS_LOADS[0].first} to ${PREVIOUS_LOADS[0].last}) gives the same total (${prior.lines.toLocaleString("en-US")} lines), so the copy read is whole and read once (${loadUrl(PREVIOUS_LOADS[0])}).`,
      sourceId: COPIES_SOURCE,
    });
    sources.push(
      sourceFromManifest(options.manifest, yearDir(fy), {
        id: paymentsSourceId(fy),
        name: "City of Las Vegas, Open Checkbook",
        dataset: `City of Las Vegas open data, "${files.item.title.trim()}" (ArcGIS item ${LV.item}, ${itemPage}; table "${files.layer.name}", ${layerInfoUrl}), the newest copy of the checkbook in the table (OBJECTID ${LATEST_LOAD.first} to ${LATEST_LOAD.last}), rows with FISCAL_YEAR='${fy}': count and sum of TRANSACTION_AMOUNT in all, by FISCAL_MONTH, by DEPARTMENT, EXPENDITURE_ACTIVITY_TYPE and FUND_TYPE (${y.ledgerPages} page${y.ledgerPages === 1 ? "" : "s"}) and by VENDOR (${y.payeePages} pages), from the table's statistics queries`,
        url: totalUrl(fy),
        coversYear: fy,
        terms: LV.terms,
      }),
    );
    console.log(
      `FY${fy}: ${millions(y.table.cents)} from ${y.table.lines.toLocaleString("en-US")} lines`,
    );
  }
  sources.push(
    sourceFromManifest(options.manifest, `${LV.rawDir}/loads/`, {
      id: COPIES_SOURCE,
      name: "City of Las Vegas, Open Checkbook",
      dataset: `City of Las Vegas open data, "${files.item.title.trim()}" (ArcGIS item ${LV.item}): count and sum of TRANSACTION_AMOUNT by FISCAL_YEAR for the newest copy of the checkbook in the table (OBJECTID ${LATEST_LOAD.first} to ${LATEST_LOAD.last}) and the two copies before it (${PREVIOUS_LOADS.map((r) => `${r.first} to ${r.last}`).join("; ")}), from the table's statistics queries; with the table's row count and OBJECTID range (${extentUrl}) and the OBJECTIDs of rows dated December 10, 2026 or later around the newest copy's start, in the same cache`,
      url: loadUrl(LATEST_LOAD),
      coversYear: LV.lastYear,
      terms: LV.terms,
    }),
  );
  sources.push(
    sourceFromManifest(options.manifest, LV_ACFR.path, {
      id: ACFR_SOURCE,
      name: "City of Las Vegas, Annual Comprehensive Financial Report",
      dataset: `City of Las Vegas, Nevada, Annual Comprehensive Financial Report for the fiscal year ended June 30, 2025, statistical section, "Changes in Fund Balances of Governmental Funds, Last Ten Fiscal Years" (PDF page ${LV_ACFR.pdfPage}, printed page ${LV_ACFR.printedPage}), row "Total expenditures", in thousands (modified accrual basis)`,
      url: LV_ACFR.url,
      coversYear: 2025,
      terms: "Public record of the City of Las Vegas, Nevada",
    }),
  );
  const acfr = ratioChecks(
    "state_ledger_ratio",
    years,
    new Map(
      Object.entries(LV_ACFR_EXPENDITURES).map(([fy, thousands]) => [
        Number(fy),
        { amount: thousands * 1000, sourceId: ACFR_SOURCE },
      ]),
    ),
    LV_ACFR_BAND,
  );
  reconciliation.push(...acfr);
  const censusScope = censusScopeFor(REPO_ROOT, LV.placeId);
  const census = ratioChecks(
    "census_ratio",
    years,
    censusStateSpending(REPO_ROOT, LV.placeId, censusScope),
    LV_CENSUS_BAND,
  );
  reconciliation.push(...census);
  const ratioText = (rs: { fiscalYear: number; ratio: number | null }[]) =>
    rs.map((r) => `FY${r.fiscalYear} ${r.ratio!.toFixed(2)}`).join(", ");
  const counts = years.map((y) => y.byAgency.length);
  const sumRule = (fy: number, rule: string) =>
    files.years
      .find((y) => y.fiscalYear === fy)!
      .ledger.filter((g) => categoryOf(g).rule === rule)
      .reduce((s, g) => s + g.cents, 0);
  const roomTaxes = years.map((y) => sumRule(y.fiscalYear, "lv-room-taxes-for-others"));

  const file: CheckbookFile = {
    schemaVersion: 1,
    placeId: LV.placeId,
    state: LV.state,
    name: LV.name,
    fiscalYearStartMonth: LV.fiscalYearStartMonth,
    basis: `Every line of the newest copy of the City of Las Vegas Open Checkbook table (ArcGIS item ${LV.item}) for FY${LV.firstYear}-FY${LV.lastYear}, summed on the server by statistics queries and cached.`,
    coverage: {
      firstYear: LV.firstYear,
      lastYear: LV.lastYear,
      latestCompleteYear: LV.lastYear,
      missingYears: LV_MISSING_YEARS,
      scope: {
        includes: [
          `Payments the City of Las Vegas made to vendors and other payees from all its funds, as published in its Open Checkbook, by the City's fiscal year (July to June), FY${LV.firstYear} to FY${LV.lastYear}: one line per payment line, from ${Math.min(...counts)}-${Math.max(...counts)} departments a year.`,
          "Construction and capital purchases, contracted and professional services, utilities, supplies and repairs, purchasing-card bills (as payments to the card bank), and federal housing and community development grants paid to the organizations that carry them out.",
          "Employee health, dental, vision and life insurance premiums and self-insured health, workers' compensation and heart-lung claims, paid from the City's internal service funds, and amounts withheld from pay and paid on for employees (union dues, retirement, child support).",
          `Room taxes the City collects and pays on to other bodies (${millions(Math.min(...roomTaxes))} to ${millions(Math.max(...roomTaxes))} a year), court assessments paid on to the State, refunds and returned deposits.`,
        ],
        excludes: [
          "City payroll: no wage or salary payments appear, apart from a few small lines (accrued payroll, hourly wages).",
          "Bond principal and interest on the City's bonds: the debt service funds' lines hold only interest on the Redevelopment Agency's tax increment notes and paying-agent fees.",
          "Transfers between the City's funds, apart from a few small lines named for transfers (counted as other).",
          `Fiscal years before FY${LV.firstYear}, which the table does not hold, and FY2027, which is in progress.`,
          "Voided and reversed payments: every published amount is above zero, so the checkbook shows payments as made.",
          "Names of people: payees whose names read as a person's are counted together as payments to individuals; the table records no payee type.",
        ],
      },
      censusRatioBand: {
        min: CENSUS_BAND.min,
        max: CENSUS_BAND.max,
        justification: `Against Census city government general expenditure (data/places/3240000.json). The checkbook's ratios are ${ratioText(census)}, inside this band: ${GAP} ACFR ratios: ${ratioText(acfr)}. This is the band set in pipeline/checkbooks/lasvegas/run.ts.`,
      },
    },
    years,
    redactionLog: { rules: PRIVACY_RULES, years: redactions },
    reconciliation,
    notes: [
      "The City of Las Vegas's fiscal year runs from July 1 to June 30 and is named for the year it ends (FY2026 is July 2025 to June 2026). Each line carries its fiscal year and accounting period; months here are the periods (period 1 is July).",
      copies,
      `The item on the City's open data site states no license (checked December 14, 2026); the checkbook is a public record of the City.`,
      "The table has no numeric account code: categories are mapped from each line's expenditure activity type (the account it was charged to) and, for non-capital project spending, its fund (pipeline/checkbooks/lasvegas/categories.ts). Room taxes, court assessments and other money the City collects for other governments and pays on, refunds and returned deposits, settlements and lines recorded only as miscellaneous are counted as other.",
      "Department names are the City's, with capitals fixed; the table spells some departments two ways (combined here) and cuts some names short.",
      "Medical services are mostly the contracted medical care of people held in the City's detention center (Department of Public Safety), counted as people's medical care.",
      "The table records no payee type, so people are found by their names (pipeline/checkbooks/lib/person.ts) and counted together as payments to individuals. Among them are employees reimbursed for mileage and expenses, people refunded deposits, fees and bail, and people paid settlements; the detector errs toward privacy, so some organizations named for a person are counted among individuals too.",
      "Amounts are dollars and cents, summed exactly: every year's lines and dollars equal the copy's own count and sum, and the copy before it.",
    ],
  };
  await writeOutputs(LV.code, file, sources, options.manifest);
  const failed = reconciliation.filter((r) => r.status === "fail");
  console.log(
    `Wrote data/checkbooks/${LV.placeId}.json: ${years.length} years, ${failed.length} failed checks`,
  );
  console.log(`Census ratios: ${ratioText(census)}; ACFR ratios: ${ratioText(acfr)}`);
  if (process.argv.includes("--rules")) {
    // Console only: dollars by rule and code, to check the mapping by hand.
    for (const y of years)
      if (Array.isArray(y.byCategory))
        for (const cat of y.byCategory)
          for (const s of cat.stateCategories)
            console.log(`${y.fiscalYear}\t${cat.category}\t${s.rule}\t${s.code}\t${s.amount}`);
    for (const y of years)
      for (const a of y.byAgency) console.log(`${y.fiscalYear}\tagency\t${a.name}\t${a.amount}`);
  }
}

if (import.meta.url === `file://${process.argv[1]}`) await main();
