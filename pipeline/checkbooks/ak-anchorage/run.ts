// Anchorage checkbook: npx tsx pipeline/checkbooks/ak-anchorage/run.ts [--offline] [--review] [--rules]
// Reads the Municipality of Anchorage's Open Checkbook expenditure table (FY2023 to FY2025, the
// complete years published in one scope), summed on the server by statistics queries; checks each
// year against the table's own count and sum by year, the FY2023 duplicate file and Census, checks
// that the years built share one scope and that the years held back do not; and writes
// data/checkbooks/0203000.json.
//
// Field meanings, checked against the values (December 14, 2026):
// - A row is the month's total of unaudited non-payroll expenditure for one vendor in one fund,
//   business area and G/L account (a few combinations are split by the vendor's location): 28,044
//   to 31,834 rows a year in FY2023-FY2025, against 28,010 to 31,818 distinct combinations. There
//   are no check numbers, payment dates or invoice lines, so counts here are rows, not payments.
// - Fiscal_Year is the Municipality's fiscal year, the calendar year. Month_Fiscal_Period is the
//   month (1 = January); periods 13 to 16 are year-end adjustment periods.
// - Business_Area is the department (16 a year, "General Government" the largest); Fund the fund
//   ("101000 : Areawide General"); G_L_Account the account ("540120 : Contributions To School
//   Dist"), which drives the categories. Vendor_Name is the payee, empty for internal postings; the
//   table records no payee type.
// - Amount is dollars and cents; negative amounts are reversals and corrections, kept as recorded.
// - Duplicate = 'Yes' marks rows the Municipality flags as repeats: all of FY2023's full-year file
//   (the same rows as its year-to-date file) and 5,957 FY2026 rows. Only 'No' rows are read.
// - SourceFile names the export each row came from: full-year files to FY2022, year-to-date files
//   ("YTD") from FY2023. The change of scope between them is described in config.ts.
import type { CheckbookReconciliation, CheckbookYear } from "../../../schema/checkbook.ts";
import { centsToDollars } from "../lib/apportion.ts";
import { censusScopeFor, censusStateSpending } from "../lib/census.ts";
import { assembleYear, type AgencyInput, type CategoryInput } from "../lib/assemble.ts";
import { mapCategory, checkUnmapped } from "../lib/category-map.ts";
import { splitGrantRows } from "../lib/grant-rows.ts";
import { fiscalPeriodMonth, readableAgencyName } from "../lib/normalize.ts";
import { printHeldForReview, REPO_ROOT } from "../lib/output.ts";
import { buildPayees } from "../lib/privacy.ts";
import {
  ratioList,
  ratioChecks,
  sourceTotalCheck,
  type RatioBand,
  internalChecks,
} from "../lib/reconcile.ts";
import { sourceFromManifest } from "../lib/sources.ts";
import { ANC_CATEGORY_RULES } from "./categories.ts";
import {
  ANC,
  ANC_ACFR_NOTE,
  ANC_ACRONYMS,
  ANC_AGENCY_NAMES,
  ANC_HELD_YEARS,
  ANC_HELD_YEARS_NOTE,
  ANC_PARTIAL_YEAR_NOTE,
  ANC_PRIVACY,
  NO_VENDOR_LABEL,
  ancCleanName,
  ancPayeeType,
  experiencePage,
  layerInfoUrl,
} from "./config.ts";
import {
  fetchAnc,
  fetchGrantPayees,
  type GrantPayeeGroup,
  ledgerPageUrl,
  monthsUrl,
  payeePageUrl,
  scopeDir,
  scopeGlUrl,
  scopeVendorFundsUrl,
  totalUrl,
  yearDir,
  yearsPath,
  yearsUrl,
  type AncFiles,
  type LedgerGroup,
  type YearFiles,
} from "./fetch.ts";
import { capture, entryOf, firstOf, itemAt, must } from "../../../shared/must.ts";
import { isMain } from "../../lib/cli.ts";
import { agencyRange, runCheckbookPlace, yearRange } from "../lib/place-runner.ts";
import { addStats, checkNoLicense } from "../lib/arcgis.ts";

export const paymentsSourceId = (fy: number) => `anchorage-open-checkbook-${fy}`;
export const YEARS_SOURCE = "anchorage-open-checkbook-years";
export const SCOPE_SOURCE = "anchorage-open-checkbook-scope";

/**
 * The account number and name of a G/L account label: "540120 : Contributions To School Dist" to
 * FY2025; a bare zero-padded number ("0000540120") in FY2026's layout.
 */
export function splitAccount(label: string): { code: string; name: string } {
  const m = /^\s*(\d+)\s*(?::\s*(.*?))?\s*$/.exec(label);
  if (!m) return { code: label.trim() || "none", name: label.trim() || "Account not recorded" };
  const code = capture(m, 1).replace(/^0+(?=\d{6})/, "");
  return { code, name: m[2] || `Account ${code}` };
}

/** A readable department name. */
export const agencyName = (raw: string): string => {
  const clean = raw.replace(/\s+/g, " ").trim();
  if (clean === "") return "Department not recorded";
  return ANC_AGENCY_NAMES[clean] ?? readableAgencyName(clean, ANC_ACRONYMS);
};

/** The shared category of one summed ledger group. */
export function categoryOf(g: Pick<LedgerGroup, "account" | "businessArea" | "fund">) {
  const { code, name } = splitAccount(g.account);
  return mapCategory(ANC_CATEGORY_RULES, { code, name, agency: g.businessArea, program: g.fund });
}

/** Calendar month of a period; the year-end adjustment periods 13 to 16 count with December. */
export function periodMonth(fy: number, period: number): string {
  if (!Number.isInteger(period) || period < 1 || period > 16)
    throw new Error(`${fy}: period ${period}`);
  return fiscalPeriodMonth(fy, Math.min(period, 12), ANC.fiscalYearStartMonth);
}

const oneDecimal = (cents: number) =>
  (Math.abs(cents) / 1e8).toLocaleString("en-US", {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  });
const millions = (cents: number) => `${cents < 0 ? "minus " : ""}$${oneDecimal(cents)} million`;
const signed = (cents: number) => `${cents < 0 ? "-" : "+"}$${oneDecimal(cents)} million`;

/** The year-to-year change in the total and the accounts that moved most, from the cached pages. */
export function changeNote(prev: YearFiles, next: YearFiles, top = 5): string {
  const byAccount = (y: YearFiles) => {
    const m = new Map<string, number>();
    for (const g of y.ledger) {
      const { code, name } = splitAccount(g.account);
      const key = `${name} (${code})`;
      m.set(key, (m.get(key) ?? 0) + g.cents);
    }
    return m;
  };
  const a = byAccount(prev);
  const b = byAccount(next);
  const changes = [...new Set([...a.keys(), ...b.keys()])]
    .map((k) => ({ k, d: (b.get(k) ?? 0) - (a.get(k) ?? 0) }))
    .sort((x, y) => Math.abs(y.d) - Math.abs(x.d) || x.k.localeCompare(y.k))
    .slice(0, top);
  const d = next.table.cents - prev.table.cents;
  return `From ${prev.fiscalYear} to ${next.fiscalYear} the total changed by ${signed(d)} (${((d / prev.table.cents) * 100).toFixed(0)}%); the accounts that moved most: ${changes.map((c) => `${c.k} ${signed(c.d)}`).join(", ")}.`;
}

interface Built {
  year: CheckbookYear;
  redaction: ReturnType<typeof assembleYear>["redaction"];
}

const ledgerKey = (g: Pick<LedgerGroup, "businessArea" | "fund" | "account">) =>
  `${g.businessArea}\u0000${g.fund}\u0000${g.account}`;

/** The accounts of the ledger groups mapped to Grants to organizations. */
function grantAccounts(y: YearFiles): string[] {
  return [
    ...new Set(
      y.ledger
        .filter((g) => categoryOf(g).category === "grants_to_organizations")
        .map((g) => g.account),
    ),
  ];
}

function buildYear(y: YearFiles, grantRows: readonly GrantPayeeGroup[]): Built {
  const fy = y.fiscalYear;
  for (const [what, s] of [
    ["ledger pages", addStats(y.ledger)],
    ["payee pages", addStats(y.payees)],
    ["months", addStats(y.months)],
  ] as const)
    if (s.lines !== y.table.lines || s.cents !== y.table.cents)
      throw new Error(
        `${fy}: ${what} hold ${s.lines} rows and ${s.cents} cents; the year ${y.table.lines} and ${y.table.cents}`,
      );
  const totalCents = y.table.cents;
  const keys = y.ledger.map(ledgerKey);
  if (new Set(keys).size !== keys.length) throw new Error(`${fy}: a ledger group repeats`);

  const byMonth = new Map<string, number>();
  for (const m of y.months) {
    const month = periodMonth(fy, m.period);
    byMonth.set(month, (byMonth.get(month) ?? 0) + m.cents);
  }
  const monthly = [...byMonth.entries()].map(([month, cents]) => ({ month, cents }));
  if (monthly.length !== 12) throw new Error(`${fy}: ${monthly.length} months`);
  const adjustments = y.months.filter((m) => m.period > 12);
  const adjustmentCents = adjustments.reduce((s, m) => s + m.cents, 0);

  const agencies: AgencyInput[] = [];
  const rows: { key: string; row: CategoryInput }[] = [];
  for (const g of y.ledger) {
    agencies.push({
      name: g.businessArea || "Department not recorded",
      cents: g.cents,
      count: null,
    });
    const { code, name } = splitAccount(g.account);
    rows.push({ key: ledgerKey(g), row: { code, name, ...categoryOf(g), cents: g.cents } });
  }
  // The grant rows by agency and payee (data/checkbooks/grants/); the categories still sum by code.
  const categories: CategoryInput[] = splitGrantRows(rows, grantRows, (g) => ({
    key: ledgerKey(g),
    agency: g.businessArea,
    payee: g.vendor,
    cents: g.cents,
  }));
  checkUnmapped(`${fy}`, categories, totalCents, (c) => c.code);

  const built = buildPayees(
    y.payees.map((g) => ({ name: g.vendor, cents: g.cents, stateType: ancPayeeType(g.vendor) })),
    totalCents,
    ANC_PRIVACY,
    ANC.topPayees,
    ancCleanName,
  );
  printHeldForReview(fy, built.heldForReview);
  const noVendor = y.payees
    .filter((g) => ancCleanName(g.vendor) === NO_VENDOR_LABEL)
    .reduce((s, g) => s + g.cents, 0);

  const receipt = (query: string, note?: string) => ({
    sourceId: paymentsSourceId(fy),
    query,
    ...(note ? { note } : {}),
  });
  const pages = (n: number, what: string) =>
    `The table's statistics query over rows with Duplicate='No' and Fiscal_Year='${fy}': count and sum of Amount by ${what}, read in ${n} page${n === 1 ? "" : "s"} of ${ANC.maxRecordCount} groups (resultOffset).`;
  const ledgerWhat = "Business_Area, Fund and G_L_Account";
  const { year, redaction } = assembleYear({
    fiscalYear: fy,
    startMonth: ANC.fiscalYearStartMonth,
    kind: "City",
    complete: true,
    precision: 1,
    totalCents,
    paymentCount: null,
    agencies,
    agencyName,
    categories,
    payees: built,
    monthly,
    receipts: {
      total: receipt(
        totalUrl(fy),
        `The table's own count and sum of Amount over rows with Duplicate='No' and Fiscal_Year='${fy}', with no grouping.`,
      ),
      byAgency: receipt(
        ledgerPageUrl(fy, 1),
        `${pages(y.ledgerPages, ledgerWhat)} Summed by Business_Area.`,
      ),
      byCategory: receipt(
        ledgerPageUrl(fy, 1),
        `${pages(y.ledgerPages, ledgerWhat)} Mapped by the G/L account number with the rules in pipeline/checkbooks/ak-anchorage/categories.ts.`,
      ),
      payees: receipt(
        payeePageUrl(fy, 1),
        `${pages(y.payeePages, "Vendor_Name")} Rows without a vendor are shown as not itemized.`,
      ),
      monthly: receipt(
        monthsUrl(fy),
        "Summed by Month_Fiscal_Period (1 = January); the year-end adjustment periods 13 to 16 are counted with December.",
      ),
    },
    notes: [
      `${y.table.lines.toLocaleString("en-US")} rows, each the month's total for one vendor in one fund, department and account; they are not single payments, so no payment count is given.`,
      `Rows without a vendor (contributions, debt service, transfers, benefits, claims and accounting entries): ${millions(noVendor)}, shown as not itemized.`,
      `The year-end adjustment periods (${adjustments.map((m) => m.period).join(", ")}) hold ${millions(adjustmentCents)} and are counted with December.`,
    ],
  });
  return { year, redaction };
}

/** Fund of a capital project: governmental capital funds (4xxxxx) and enterprise CIP or capital funds. */
export const isCapitalProjectFund = (fund: string): boolean =>
  /^\s*4\d{5}\b/.test(fund) || /\b(CIP|Capital)\b/i.test(fund);

export interface ScopeYear {
  fiscalYear: number;
  total: number;
  vendorNamed: number;
  capitalVendorNamed: number;
  balanceSheet: number;
  opebAccrual: number;
  leaseEntries: number;
  sourceFile: string;
}

/** Per year, from the cached scope queries: the figures that show which scope a year is in. */
export function scopeYears(files: AncFiles): ScopeYear[] {
  const out: ScopeYear[] = [];
  for (const fy of yearRange(ANC.tableFirstYear, ANC.tableLastYear)) {
    const gl = files.scopeGl.filter((r) => r.fiscalYear === fy);
    const vf = files.scopeVendorFunds.filter((r) => r.fiscalYear === fy);
    const acct = (re: RegExp) =>
      gl.filter((r) => re.test(splitAccount(r.key).code)).reduce((s, r) => s + r.cents, 0);
    const own = files.files.filter((f) => f.fiscalYear === fy && f.duplicate === "No");
    if (own.length !== 1) throw new Error(`${fy}: ${own.length} source files not marked duplicate`);
    out.push({
      fiscalYear: fy,
      total: gl.reduce((s, r) => s + r.cents, 0),
      vendorNamed: vf.reduce((s, r) => s + r.cents, 0),
      capitalVendorNamed: vf
        .filter((r) => isCapitalProjectFund(r.key))
        .reduce((s, r) => s + r.cents, 0),
      balanceSheet: acct(/^2\d{5}$/),
      opebAccrual: acct(/^501901$/),
      leaseEntries: acct(/^571240$/),
      sourceFile: firstOf(own).sourceFile,
    });
  }
  return out;
}

/**
 * The years built share one scope (year-to-date exports with no capital project payments to vendors
 * and no balance-sheet postings), the years held back are in the other (full-year files holding
 * them), and FY2023's full-year file, flagged as duplicate, equals its year-to-date file. Throws if
 * the cached figures say otherwise; returns the reader-facing note with the figures.
 */
export function checkScope(files: AncFiles): { note: string; scope: ScopeYear[] } {
  const scope = scopeYears(files);
  const at = (fy: number) =>
    must(
      scope.find((s) => s.fiscalYear === fy),
      "scope.find(…)",
    );
  for (const fy of yearRange(ANC.firstYear, ANC.lastYear)) {
    const s = at(fy);
    if (!s.sourceFile.includes(" YTD.")) throw new Error(`${fy}: not a year-to-date file`);
    if (Math.abs(s.capitalVendorNamed) > 100_000_000)
      throw new Error(
        `${fy}: capital project funds paid vendors ${millions(s.capitalVendorNamed)}`,
      );
    if (Math.abs(s.balanceSheet) > 200_000_000)
      throw new Error(`${fy}: balance-sheet postings of ${millions(s.balanceSheet)}`);
  }
  for (const fy of ANC_HELD_YEARS) {
    const s = at(fy);
    if (s.sourceFile.includes(" YTD."))
      throw new Error(`${fy}: held back, but a year-to-date file`);
    if (s.capitalVendorNamed < 5_000_000_000 && s.balanceSheet < 5_000_000_000)
      throw new Error(`${fy}: held back, but in the newer scope`);
  }
  // The figures the held-years note gives, to the million.
  const near = (cents: number, m: number) => Math.round(cents / 1e8) === m;
  if (!near(at(2018).opebAccrual, 206) || !near(at(2022).leaseEntries, 73))
    throw new Error("The figures in ANC_HELD_YEARS_NOTE no longer match the table");
  // "Fell by a third in 2023" (the held-years note).
  const fall = at(2023).total / at(2022).total;
  if (fall < 0.6 || fall > 0.72) throw new Error(`2023 is ${fall.toFixed(2)} of 2022`);
  const dup = files.files.filter((f) => f.fiscalYear === 2023);
  const yes = dup.find((f) => f.duplicate === "Yes");
  const no = dup.find((f) => f.duplicate === "No");
  if (!yes || !no || yes.lines !== no.lines || yes.cents !== no.cents)
    throw new Error("2023: the duplicate full-year file differs from the year-to-date file");
  const row = (fy: number) => {
    const s = at(fy);
    return `${fy}: ${millions(s.total)} in all, ${millions(s.vendorNamed)} to named vendors, of which ${millions(s.capitalVendorNamed)} from capital project funds; ${millions(s.balanceSheet)} of balance-sheet postings`;
  };
  const note = `How the table's scope changes, from its own sums (rows not marked duplicate): ${[2020, 2021, 2022, 2023, 2024, 2025].map(row).join("; ")}. The years from 2023 come from year-to-date exports and the earlier ones from full-year files; 2023's full-year file is also in the table, marked as a duplicate, and holds exactly the same rows as its year-to-date file (${no.lines.toLocaleString("en-US")} rows, ${millions(no.cents)}), so the change is in what is exported, not in the file type.`;
  return { note, scope };
}

const GAP =
  "Census counts the Anchorage School District as part of the city government, so its general expenditure holds the District's own spending ($848 million of $1,699 million in 2023), city payroll and capital outlay, none of which this checkbook lists (it holds only the Municipality's contribution to the District, about $260 million a year, and no capital project payments). In turn the checkbook holds what Census leaves out: transfers between the Municipality's funds, bond principal, Police and Fire retirement benefits paid from trust funds, the self-insured health plan's claims on top of the departments' premiums, and accounting entries.";

const CENSUS_BAND = { min: 0.3, max: 0.7 } as const;

export const ANC_CENSUS_BAND: RatioBand = {
  low: CENSUS_BAND.min,
  high: CENSUS_BAND.max,
  maxDrift: 0.15,
  explanation: `Expected gap: ${GAP}`,
};

/** "$12.3 million to $15.6 million a year": the range of one category rule's yearly dollars. */
function ruleRange(files: AncFiles, years: readonly CheckbookYear[], rule: string): string {
  const v = years.map((y) =>
    must(
      files.years.find((x) => x.fiscalYear === y.fiscalYear),
      `FY${y.fiscalYear} in the files`,
    )
      .ledger.filter((g) => categoryOf(g).rule === rule)
      .reduce((s, g) => s + g.cents, 0),
  );
  return `${millions(Math.min(...v))} to ${millions(Math.max(...v))} a year`;
}

if (isMain(import.meta))
  await runCheckbookPlace({
    place: ANC,
    rules: ANC_CATEGORY_RULES,
    async read(ctx) {
      const files = await fetchAnc(ctx);
      checkNoLicense(files.item, "ANC.terms");
      return {
        files,
        years: new Map(files.years.map((y) => [y.fiscalYear, y])),
        scopeNote: checkScope(files).note,
      };
    },
    async year(fy, { files, years }, ctx) {
      const y = entryOf(years, fy);
      const built = buildYear(y, await fetchGrantPayees(ctx, fy, grantAccounts(y)));
      // The table's sum by year, flag and source file (a separate query over the whole table).
      const own = must(
        files.files.find((f) => f.fiscalYear === fy && f.duplicate === "No"),
        `FY${fy}'s own file`,
      );
      if (own.lines !== y.table.lines) throw new Error(`${fy}: the yearly rows disagree`);
      const check = sourceTotalCheck(built.year, centsToDollars(own.cents), YEARS_SOURCE);
      // The year's full-year file, kept again in the same table, where there is one.
      const copy = files.files.find((f) => f.fiscalYear === fy && f.duplicate === "Yes");
      const crosschecks: CheckbookReconciliation[] =
        copy === undefined
          ? []
          : [
              {
                check: "published_crosscheck",
                fiscalYear: fy,
                ours: built.year.total,
                theirs: centsToDollars(copy.cents),
                ratio: null,
                status:
                  built.year.total === centsToDollars(copy.cents) && copy.lines === y.table.lines
                    ? "pass"
                    : "fail",
                note: `The year's full-year file, kept in the same table with Duplicate='Yes' ("${copy.sourceFile}", ${copy.lines.toLocaleString("en-US")} rows), gives the same total: the rows read are the year once, and the flagged copy is left out (${yearsUrl}).`,
                sourceId: YEARS_SOURCE,
              },
            ];
      return {
        year: built.year,
        redaction: built.redaction,
        checks: [
          ...internalChecks(built.year, paymentsSourceId(fy)),
          {
            ...check,
            note: `${check.note} The table's own count and sum of Amount by Fiscal_Year, Duplicate and SourceFile over the whole table, row Duplicate='No' ("${own.sourceFile}", ${own.lines.toLocaleString("en-US")} rows, the same count as the pages) (${yearsUrl}).`,
          },
          ...crosschecks,
        ],
        sources: [
          sourceFromManifest(ctx.manifest, yearDir(fy), {
            id: paymentsSourceId(fy),
            name: "Municipality of Anchorage, Open Checkbook",
            dataset: `Municipality of Anchorage, Anchorage Open Checkbook (${experiencePage}), expenditure table "${files.layer.name}" (${layerInfoUrl}; ArcGIS item ${ANC.serviceItem}), rows with Duplicate='No' and Fiscal_Year='${fy}': count and sum of Amount in all, by Month_Fiscal_Period, by Business_Area, Fund and G_L_Account (${y.ledgerPages} page${y.ledgerPages === 1 ? "" : "s"}) and by Vendor_Name (${y.payeePages} page${y.payeePages === 1 ? "" : "s"}), from the table's statistics queries`,
            url: totalUrl(fy),
            coversYear: fy,
            terms: ANC.terms,
          }),
        ],
        log: `(${millions(y.table.cents)} from ${y.table.lines.toLocaleString("en-US")} rows)`,
      };
    },
    compare(years, { files }, ctx) {
      const censusScope = censusScopeFor(REPO_ROOT, ANC.placeId);
      const censusTotals = censusStateSpending(REPO_ROOT, ANC.placeId, censusScope);
      // "Census shows no fall" in 2023 (the held-years note).
      if (entryOf(censusTotals, 2023).amount < entryOf(censusTotals, 2022).amount)
        throw new Error("Census general expenditure fell in 2023: check ANC_HELD_YEARS_NOTE");
      const checks = ratioChecks("census_ratio", years, censusTotals, ANC_CENSUS_BAND);
      console.log(`Census ratios: ${ratioList(checks, "census_ratio", "")}`);
      return {
        checks,
        sources: [
          sourceFromManifest(ctx.manifest, yearsPath, {
            id: YEARS_SOURCE,
            name: "Municipality of Anchorage, Open Checkbook",
            dataset: `Municipality of Anchorage, Anchorage Open Checkbook, expenditure table "${files.layer.name}" (ArcGIS item ${ANC.serviceItem}): count and sum of Amount by Fiscal_Year, Duplicate and SourceFile over the whole table, from the table's statistics query`,
            url: yearsUrl,
            coversYear: ANC.lastYear,
            terms: ANC.terms,
          }),
          sourceFromManifest(ctx.manifest, scopeDir, {
            id: SCOPE_SOURCE,
            name: "Municipality of Anchorage, Open Checkbook",
            dataset: `Municipality of Anchorage, Anchorage Open Checkbook, expenditure table "${files.layer.name}" (ArcGIS item ${ANC.serviceItem}), rows with Duplicate='No', ${ANC.tableFirstYear}-${ANC.tableLastYear}: count and sum of Amount by Fiscal_Year and G_L_Account (${scopeGlUrl(1)}), and by Fiscal_Year and Fund for rows with a vendor name (${scopeVendorFundsUrl(1)}), from the table's statistics queries`,
            url: scopeGlUrl(1),
            coversYear: ANC.lastYear,
            terms: ANC.terms,
          }),
        ],
      };
    },
    describe: (years, { files, scopeNote }, checks) => ({
      basis: `Every row not marked duplicate of the Municipality of Anchorage Open Checkbook's non-payroll expenditure table (ArcGIS item ${ANC.serviceItem}, table 0) for ${ANC.firstYear}-${ANC.lastYear}, summed on the server by statistics queries and cached.`,
      coverage: {
        scope: {
          includes: [
            `The Municipality of Anchorage's unaudited non-payroll expenditure as published in its Open Checkbook, by calendar year, ${ANC.firstYear} to ${ANC.lastYear}: each row is one month's total for one vendor in one fund, department and account, not a single payment (${agencyRange(years)} departments a year).`,
            `Rows with no vendor: the Municipality's contribution to the Anchorage School District (${ruleRange(files, years, "anc-school-district")}), bond principal and interest, transfers between its funds, Police and Fire retirement benefits paid from trust funds, and accounting entries; they are shown as not itemized.`,
            "Contracted and professional services, supplies, fuel, utilities and rentals, grants and donations to nonprofit organizations, the self-insured employee health plan's medical, pharmacy and dental claims, insurance premiums and workers' compensation claims.",
            "Reversals and corrections, as negative amounts, and the year-end adjustment periods (counted with December).",
          ],
          excludes: [
            "Payroll: wages and benefits are published in a separate table; only a few pay and benefit lines appear here.",
            "Payments from capital project funds to contractors and other vendors, and balance-sheet postings, which the year-to-date exports used from 2023 do not hold.",
            ANC_HELD_YEARS_NOTE,
            ANC_PARTIAL_YEAR_NOTE,
            "Single payments, check numbers and payment dates: the table gives monthly totals by vendor and account.",
            "The Anchorage School District's own spending and the Municipality's component units, which keep their own books.",
            "Names of people: payees whose names read as a person's are counted together as payments to individuals; the table records no payee type.",
          ],
        },
        censusRatioBand: {
          min: CENSUS_BAND.min,
          max: CENSUS_BAND.max,
          justification: `Against Census city government general expenditure (data/places/0203000.json); the one year that overlaps gives ${ratioList(checks, "census_ratio", "")}. ${GAP} ${ANC_ACFR_NOTE} This is the band set in pipeline/checkbooks/ak-anchorage/run.ts.`,
        },
      },
      notes: [
        "The Municipality of Anchorage's fiscal year is the calendar year. Months are the table's accounting months; the year-end adjustment periods 13 to 16 are counted with December.",
        "The Open Checkbook publishes unaudited general-ledger expenditure, summed by month, vendor, fund, department and account. A row is not a check or an invoice: a vendor paid several times in a month on one account has one row, and a row can hold reversals or be negative. Payee totals are sums of these rows.",
        `About two thirds of the dollars carry no vendor name: the contribution to the Anchorage School District, debt service, transfers between funds, retirement benefits, claims and accounting entries. They are shown as not itemized under "${NO_VENDOR_LABEL}".`,
        "Accounting entries that are not payments (pension and retiree health adjustments, lease and subscription right-to-use entries, capital asset contra accounts, amortization) are counted as other, with settlements and miscellaneous lines; transfers between the Municipality's own funds, its utilities' service assessments and dividends, and fleet rental charges between funds are counted as transfers between government accounts.",
        `Some vendors appear under two spellings: a full name for invoices paid by the Municipality and an 18-character merchant name for purchase-card charges ("CHUGACH ELECTRIC A"); they are not combined.`,
        ...files.years.slice(1).map((y, i) => changeNote(itemAt(files.years, i), y)),
        ANC_HELD_YEARS_NOTE,
        scopeNote,
        ANC_PARTIAL_YEAR_NOTE,
        ANC_ACFR_NOTE,
        "The ArcGIS items state no license (checked December 14, 2026); the checkbook is a public record of the Municipality.",
        'The table records no payee type, so people are found by their names (pipeline/checkbooks/lib/person.ts) and counted together as payments to individuals. A vendor name that joins a business and a person ("<name> DBA <trade name>", "<firm> LLC <name>") is read part by part and counted among individuals when a part reads as a person\'s name. Names among the largest payees that cannot be confirmed as organizations, among them a law office named for a person, are held back and counted with other payees. The rules err toward privacy, so some businesses are withheld too.',
        "Amounts are dollars and cents, summed exactly: every year's rows and dollars equal the table's own count and sum for the year.",
      ],
    }),
  });
