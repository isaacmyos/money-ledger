// Dallas checkbook: npx tsx pipeline/checkbooks/tx-dallas/run.ts [--offline] [--review] [--rules]
// Reads the City's Vendor Payments dataset (www.dallasopendata.com x5ih-idh7) for FY2016 to the
// latest complete fiscal year, summed on the portal, checks each year against the portal's own
// total for the year (by payment document type), Census city-government general expenditure and the
// audited governmental-funds expenditures in the City's Annual Comprehensive Financial Report, and
// writes data/checkbooks/4819000.json. Field meanings are in config.ts.
import type { CheckbookYear } from "../../../schema/checkbook.ts";
import { assembleYear, type AgencyInput, type CategoryInput } from "../lib/assemble.ts";
import { cityRatioChecks } from "../lib/city-ratios.ts";
import { mapCategory, checkUnmapped } from "../lib/category-map.ts";
import { millions } from "../lib/format.ts";
import { fiscalPeriodMonth } from "../lib/normalize.ts";
import { printHeldForReview } from "../lib/output.ts";
import { buildPayees, classifyPayee } from "../lib/privacy.ts";
import { yearChecks } from "../lib/reconcile.ts";
import { sourceFromManifest } from "../lib/sources.ts";
import { DALLAS_CATEGORY_RULES } from "./categories.ts";
import {
  DALLAS,
  DALLAS_ACFR,
  DALLAS_AGENCY_NAMES,
  DALLAS_MISSING_YEARS,
  DALLAS_PRIVACY,
  dallasCleanName,
  dallasPayeeType,
} from "./config.ts";
import { fetchDallasYear, yearDir, type DallasYearData } from "./fetch.ts";
import { dateInWords } from "../../../shared/months.ts";
import { entryOf, firstOf, lastOf } from "../../../shared/must.ts";
import { isMain } from "../../lib/cli.ts";
import { runCheckbookPlace } from "../lib/place-runner.ts";
import { acfrReportSources, acfrReportTotals, cacheAcfrReports } from "../lib/acfr.ts";

export const paymentsSourceId = (fy: number) => `dallas-vendor-payments-fy${fy}`;

/** The label for rows published without a department. */
export const NO_DEPARTMENT = "Department not recorded";

/** Payment document types: the first two letters of docid. */
export const DOC_TYPES: Readonly<Record<string, string>> = {
  AD: "automated disbursements (checks)",
  EF: "electronic funds transfers",
  MD: "manual disbursements",
  "": "lines without a document",
};

export const agencyName = (raw: string): string => {
  const name = raw.replace(/\s+/g, " ").trim();
  if (name === "") return NO_DEPARTMENT;
  return DALLAS_AGENCY_NAMES[name] ?? name;
};

/** What a payee is, for the category rules only: person, government, organization or unknown. */
export function payeeKind(raw: string, vcode: string): string {
  const type = dallasPayeeType(raw, vcode);
  const cls = classifyPayee(dallasCleanName(raw), type ? [type] : [], DALLAS_PRIVACY);
  if (cls.bucket === "individual") return "person";
  if (cls.bucket === "candidate")
    return cls.kind === "government" ? "government" : cls.verified ? "organization" : "unknown";
  return "unknown";
}

/** Calendar month of a fiscal month: 1 = October ... 12 = September; 13 (year-end adjustments) is
 *  counted in September. */
export const periodMonth = (fy: number, period: number): string =>
  fiscalPeriodMonth(fy, Math.min(period, 12), DALLAS.fiscalYearStartMonth);

interface Built {
  year: CheckbookYear;
  redaction: ReturnType<typeof assembleYear>["redaction"];
  portal: { cents: number; records: number; byDocType: Map<string, number> };
}

const dollarsText = (cents: number) =>
  `${cents < 0 ? "-" : ""}$${Math.round(Math.abs(cents) / 100).toLocaleString("en-US")}`;

function buildYear(d: DallasYearData): Built {
  const fy = d.fiscalYear;
  const totalCents = d.ledger.reduce((s, r) => s + r.cents, 0);
  const records = d.ledger.reduce((s, r) => s + r.records, 0);

  // The portal's own total: one fiscal year, summed by payment document type.
  if (
    d.total.length === 0 ||
    d.total.some((t) => t.label !== String(fy) || !(t.docType in DOC_TYPES))
  )
    throw new Error(`FY${fy}: the total query returned ${JSON.stringify(d.total)}`);
  const byDocType = new Map(d.total.map((t) => [t.docType, t.cents]));
  const portal = {
    cents: d.total.reduce((s, t) => s + t.cents, 0),
    records: d.total.reduce((s, t) => s + t.records, 0),
    byDocType,
  };
  if (portal.records !== records)
    throw new Error(`FY${fy}: ${records} rows in the ledger query, ${portal.records} in the total`);
  const payeeCents = d.payees.reduce((s, p) => s + p.cents, 0);
  const payeeRecords = d.payees.reduce((s, p) => s + p.records, 0);
  if (payeeCents !== totalCents || payeeRecords !== records)
    throw new Error(
      `FY${fy}: the payee query sums to ${payeeCents} cents, the ledger ${totalCents}`,
    );
  const monthCents = d.monthly.reduce((s, m) => s + m.cents, 0);
  const monthRecords = d.monthly.reduce((s, m) => s + m.records, 0);
  if (monthCents !== totalCents || monthRecords !== records)
    throw new Error(`FY${fy}: fiscal months sum to ${monthCents} cents, total ${totalCents}`);
  if (d.monthly.some((m) => m.period < 1 || m.period > 13))
    throw new Error(`FY${fy}: fiscal months ${d.monthly.map((m) => m.period).join(", ")}`);

  const kinds = new Map<string, string>();
  const kindOf = (payee: string, vcode: string) => {
    const key = `${payee}\u0000${vcode}`;
    let k = kinds.get(key);
    if (k === undefined) kinds.set(key, (k = payeeKind(payee, vcode)));
    return k;
  };
  const agencies: AgencyInput[] = [];
  const categories: CategoryInput[] = [];
  for (const r of d.ledger) {
    agencies.push({
      name: r.dept === "" ? NO_DEPARTMENT : r.dept,
      cents: r.cents,
      count: r.records,
    });
    const code = r.code === "" ? "(none)" : r.code;
    const codeName = r.codeName === "" ? "(none)" : r.codeName;
    const mapped = mapCategory(DALLAS_CATEGORY_RULES, {
      code,
      name: codeName,
      agency: agencyName(r.dept),
      program: r.group,
      payeeType: kindOf(r.payee, r.payeeCode),
    });
    categories.push({
      code,
      name: codeName,
      ...mapped,
      cents: r.cents,
      payee: r.payee,
      agency: r.dept === "" ? NO_DEPARTMENT : r.dept,
    });
  }
  checkUnmapped(`FY${fy}`, categories, totalCents);

  const payees = buildPayees(
    d.payees.map((p) => ({
      name: p.payee,
      cents: p.cents,
      stateType: dallasPayeeType(p.payee, p.payeeCode),
    })),
    totalCents,
    DALLAS_PRIVACY,
    DALLAS.topPayees,
    (spelling) => dallasCleanName(spelling),
  );
  printHeldForReview(fy, payees.heldForReview);

  const monthCentsBy = new Map<string, number>();
  for (const m of d.monthly) {
    const month = periodMonth(fy, m.period);
    monthCentsBy.set(month, (monthCentsBy.get(month) ?? 0) + m.cents);
  }
  const monthly = [...monthCentsBy.entries()]
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([month, cents]) => ({ month, cents }));
  const first = firstOf(d.monthly.map((m) => m.firstRun).sort());
  const last = lastOf(d.monthly.map((m) => m.lastRun).sort());
  const period13 = d.monthly.find((m) => m.period === 13);

  const negative = d.ledger.filter((r) => r.cents < 0).reduce((s, r) => s + r.cents, 0);
  const receipt = (query: string, note?: string) => ({
    sourceId: paymentsSourceId(fy),
    query,
    ...(note ? { note } : {}),
  });
  const docText = Object.keys(DOC_TYPES)
    .filter((t) => byDocType.has(t))
    .map((t) => `${DOC_TYPES[t]} ${millions(entryOf(byDocType, t))}`)
    .join(", ");
  const notes: string[] = [
    `Counts are accounting lines as published (${records.toLocaleString("en-US")} this year), not payments: a payment charged to several objects or departments is one line for each.`,
    `By payment document: ${docText}.`,
    `Lines with a negative amount (credits and reversals) are netted in every figure; summed by department, object and payee they come to ${millions(negative)}.`,
    `Months are the City's fiscal months (month 1 is October). Payment run dates run from ${dateInWords(first)} to ${dateInWords(last)}.`,
  ];
  if (period13)
    notes.push(
      `Fiscal month 13 (year-end adjustments, ${period13.records.toLocaleString("en-US")} lines, ${dollarsText(period13.cents)}) is counted in September.`,
    );
  const { year, redaction } = assembleYear({
    fiscalYear: fy,
    startMonth: DALLAS.fiscalYearStartMonth,
    kind: "City",
    complete: fy <= DALLAS.lastYear,
    precision: 1,
    totalCents,
    paymentCount: records,
    agencies,
    agencyName,
    categories,
    payees,
    monthly,
    receipts: {
      total: receipt(
        d.receipts.total,
        `Every line with fy ${fy}, chksubtot summed by payment document type (the first two letters of docid).`,
      ),
      byAgency: receipt(
        d.receipts.ledger,
        "Summed by department (dpt and department), object group, object and payee (vendor and vcode).",
      ),
      byCategory: receipt(
        d.receipts.ledger,
        "Objects (obj and object) are mapped by the rules in pipeline/checkbooks/tx-dallas/categories.ts, with the object group (ogrp); grants are split by payee.",
      ),
      payees: receipt(d.receipts.payees, "Summed by vendor and vcode."),
      monthly: receipt(
        d.receipts.monthly,
        "Summed by fiscal month (fm; 1 = October, 13 = year-end adjustments, counted in September).",
      ),
    },
    notes,
  });
  return { year, redaction, portal };
}

const ACFR_PUBLISHER = {
  city: "City of Dallas",
  office: "Financial Transparency",
  row: "Total expenditures",
};

const CENSUS_BAND = { min: 0.2, max: 0.5 } as const;
const CENSUS_JUSTIFICATION =
  "Census city-government general expenditure counts City payroll and benefits, debt interest and the City's pension contributions, none of which is in the vendor payments (payroll is not in the dataset, and debt service and pension contributions are paid by wire), as well as transactions withheld for vendor anonymity; the checkbook holds what general expenditure leaves out (Dallas Water Utilities' purchases and construction, loans made). Payroll, benefits and debt service are the larger, so the checkbook sits at about a third of Census.";

const ACFR_BAND = { min: 0.4, max: 0.8 } as const;
const ACFR_JUSTIFICATION =
  "Expected gap: the governmental funds' expenditures hold City payroll and benefits (police, fire and the general government), debt service and pension contributions, which are not in the vendor payments; the checkbook holds the enterprise funds' payments (Dallas Water Utilities, Aviation, Convention and Event Services, Sanitation), which are outside the governmental funds. Payroll and debt service are the larger, so the checkbook sits below the governmental funds.";

const DALLAS_NOTES: string[] = [
  "The City's fiscal year runs October to September and is named for the year it ends: FY2025 is October 2024 to September 2025, published as fy 2025. Each year is every line with that fiscal year.",
  "Each line is the part of a payment charged to one object of one department and fund. The dataset describes itself as point-in-time raw data from the City's financial system that may change, and says certain transactions are withheld for vendor anonymity, so its totals will not match the budget or the Annual Comprehensive Financial Report, which holds the audited figures.",
  'Despite its title ("Fiscal Year 2019 - Present"), the dataset holds every fiscal year from FY2016. The City\'s archived dataset for FY2016-FY2018 (awax-wfz9, last updated in June 2020) holds the same years with slightly smaller totals; this file uses the current dataset for every year.',
  "Wages and salaries are not in the dataset. Debt service and the City's pension contributions are mostly paid by wire, outside this register; the few debt lines in it are loan payments, arbitrage rebates, bond fees and master-lease payments.",
  "Inventory Purchase is the central stores account: supplies and parts bought for the warehouse before departments draw them, recorded as its own department.",
  "Public Improvement District management fees are paid to the nonprofit corporations that run the districts (such as Downtown Dallas, Inc.) and counted as contracted services.",
  "People are listed by name as payees in the City's data (employee reimbursements, purchasing-card holders, claims, refunds and settlements); they are counted only in payments to individuals, as are settlements paid to a law firm or insurer for, in trust for or jointly with a named person.",
  "Amounts are dollars and cents, summed exactly on the portal; negative lines (credits and reversals) are netted.",
];

if (isMain(import.meta))
  await runCheckbookPlace({
    place: DALLAS,
    rules: DALLAS_CATEGORY_RULES,
    crawlDelayMs: DALLAS.crawlDelayMs,
    async year(fy, _data, ctx) {
      const d = await fetchDallasYear(ctx, fy);
      const built = buildYear(d);
      return {
        year: built.year,
        redaction: built.redaction,
        checks: yearChecks(
          built.year,
          paymentsSourceId(fy),
          built.portal.cents,
          `The portal's own total for fy ${fy}, summed by payment document type (${built.portal.records.toLocaleString("en-US")} lines, the same count as the department, object and payee query), from its own SoQL sum: ${d.receipts.total}`,
        ),
        sources: [
          sourceFromManifest(ctx.manifest, `${yearDir(fy)}/`, {
            id: paymentsSourceId(fy),
            name: "City of Dallas, Vendor Payments",
            dataset: `Vendor Payments for Fiscal Year 2019 - Present (www.dallasopendata.com x5ih-idh7), fy ${fy}, summed on the portal by department, object and payee, by payee, by fiscal month, and by payment document type (SoQL queries; the receipts give each URL)`,
            url: DALLAS.datasetUrl,
            coversYear: fy,
            terms: DALLAS.terms,
          }),
        ],
        log: `from ${built.portal.records.toLocaleString("en-US")} lines`,
      };
    },
    async compare(years, _data, ctx) {
      await cacheAcfrReports(ctx, DALLAS_ACFR, DALLAS.rawDir, ACFR_PUBLISHER);
      const checks = cityRatioChecks(DALLAS.placeId, years, {
        census: { ...CENSUS_BAND, maxDrift: 0.15, explanation: CENSUS_JUSTIFICATION },
        acfr: {
          totals: acfrReportTotals(DALLAS_ACFR),
          band: { ...ACFR_BAND, maxDrift: 0.15, explanation: ACFR_JUSTIFICATION },
        },
      });
      return {
        sources: acfrReportSources(ctx.manifest, DALLAS_ACFR, DALLAS.rawDir, ACFR_PUBLISHER),
        checks,
      };
    },
    describe: () => ({
      basis: `The City of Dallas's Vendor Payments dataset on Dallas OpenData (x5ih-idh7), every line of fiscal years FY${DALLAS.firstYear}-FY${DALLAS.lastYear}, summed on the portal.`,
      coverage: {
        missingYears: DALLAS_MISSING_YEARS,
        scope: {
          includes: [
            "Checks, electronic funds transfers and manual disbursements to vendors recorded in the City's financial system, by the City's fiscal year (October to September), from FY2016 (October 2015), with the department, fund, object and payee.",
            "Enterprise departments: Dallas Water Utilities, Aviation, Convention and Event Services, Sanitation Services and Stormwater Drainage Management, with their construction, land and equipment.",
            "Economic development grants and incentives, housing loans and assistance, Public Improvement District payments, and payments to the appraisal districts and Dallas Area Rapid Transit.",
            "Employee reimbursements and purchasing-card purchases, and employee and retiree insurance premiums paid to insurers.",
          ],
          excludes: [
            "Wages, salaries and the City's payroll: the dataset holds payments to vendors only.",
            "Transactions the dataset's description says are withheld because vendors must stay anonymous.",
            "Most debt service and the City's contributions to its pension systems, which are paid by wire; the City publishes wire payments separately, for FY2024 and FY2025 only and without payees, and they are not included.",
            "Fiscal years before FY2016 (the dataset starts in October 2015) and FY2027, still in progress.",
            "Names of people paid reimbursements, refunds, claims and settlements, of purchasing-card holders, and of firms paid for a named person: they are counted only as payments to individuals.",
          ],
        },
        censusRatioBand: {
          min: CENSUS_BAND.min,
          max: CENSUS_BAND.max,
          justification: `${CENSUS_JUSTIFICATION} This is the band set in pipeline/checkbooks/tx-dallas/run.ts.`,
        },
      },
      notes: DALLAS_NOTES,
    }),
  });
