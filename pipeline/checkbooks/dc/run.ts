// District of Columbia checkbook: npx tsx pipeline/checkbooks/dc/run.ts [--offline] [--review] [--rules]
// Reads the "Payments from PASS" table on Open Data DC (FY2017 to FY2022, the years it holds in
// one form), summed on the server by statistics queries; checks each year against the table's own
// count and sum and against the District's ACFR; and writes data/checkbooks/11.json.
//
// Field meanings, checked against the values (December 14, 2026):
// - One row per voucher line paid. In FY2017-FY2022 PAYMENTAMOUNT equals VOUCHERAMOUNT on every
//   row, and every figure here sums PAYMENTAMOUNT; PAYMENTNUMBER repeats on the lines of one
//   payment. No amount is negative; a few lines a year are $0.
// - FISCALYEAR is the District's fiscal year (October to September, named for the year it ends);
//   every PAYMENTDATE falls inside its row's fiscal year. Dates are midnight UTC.
// - AGENCYCODE is the paying agency's budget code and AGENCY_NAME its name, which the publisher
//   added from the budget code; the item's description says agencies sharing a budget code were
//   left blank. A code with no name in any row is shown as "Budget code <code>".
// - SUPPLIERNAME is the payee; no row lacks one. The table records no payee type and no object or
//   account code. TRANSACTION_CODE (222, 225, 231, 242) and PAYMENTTYPE (mail, direct deposit,
//   wire, "MEDICAID PAYMENT") are used by the category rules (categories.ts).
// - From FY2023 the table changes (see DC_LATER_YEARS and the coverage notes), so it is left out.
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
import { printHeldForReview, REPO_ROOT, runOptions, writeOutputs } from "../lib/output.ts";
import { buildPayees, classifyPayee } from "../lib/privacy.ts";
import { internalChecks, ratioChecks, sourceTotalCheck, type RatioBand } from "../lib/reconcile.ts";
import { PRIVACY_RULES } from "../lib/rules-text.ts";
import { sourceFromManifest } from "../lib/sources.ts";
import { DC_CATEGORY_RULES } from "./categories.ts";
import {
  DC,
  DC_ACFR,
  DC_ACFR_EXPENDITURES,
  DC_AGENCY_NAMES,
  DC_LATER_YEARS,
  DC_MISSING_YEARS,
  DC_PRIVACY,
  dcCleanName,
  itemPage,
  layerInfoUrl,
} from "./config.ts";
import {
  fetchDc,
  monthsUrl,
  totalUrl,
  yearDir,
  type DcFiles,
  type PayeeGroup,
  type YearFiles,
} from "./fetch.ts";

/** Largest share of a year's dollars allowed to fall to the "unmapped" rule. */
const MAX_UNMAPPED_SHARE = 0.001;

export const paymentsSourceId = (fy: number) => `dc-ocp-pass-payments-fy${fy}`;
export const ACFR_SOURCE = "dc-ocfo-acfr-fy2025";

/** The agency label for a row: its name, the name other rows give its code, or the code. */
export function agencyLabel(
  code: string,
  name: string | null,
  codeNames: ReadonlyMap<string, string>,
): string {
  const given = name?.replace(/\s+/g, " ").trim();
  if (given) return given;
  return codeNames.get(code) ?? `Budget code ${code}`;
}

/** A readable agency name: the District's names are readable already, but for a few apostrophes. */
export const agencyName = (raw: string): string => {
  const clean = raw.replace(/\s+/g, " ").trim();
  return DC_AGENCY_NAMES[clean] ?? clean.replace(/(\w)\?(s\b)/g, "$1'$2");
};

/** Each agency code's name, from the rows that give one (the name with the most dollars). */
export function codeNamesOf(years: readonly YearFiles[]): Map<string, string> {
  const by = new Map<string, Map<string, number>>();
  for (const y of years)
    for (const g of y.groups) {
      const name = g.agencyName?.replace(/\s+/g, " ").trim();
      if (!name) continue;
      const m = by.get(g.agencyCode) ?? new Map<string, number>();
      m.set(name, (m.get(name) ?? 0) + g.cents);
      by.set(g.agencyCode, m);
    }
  return new Map(
    [...by.entries()].map(([code, m]) => [
      code,
      [...m.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0]![0],
    ]),
  );
}

/** What a payee is, for the category rules only: person, government, organization or unknown. */
export function payeeKind(name: string): string {
  const cls = classifyPayee(dcCleanName(name), [], DC_PRIVACY);
  if (cls.bucket === "individual") return "person";
  if (cls.bucket === "candidate")
    return cls.kind === "government" ? "government" : cls.verified ? "organization" : "unknown";
  return "unknown";
}

/** The shared category of one summed group. */
export function categoryOf(g: Pick<PayeeGroup, "agencyCode" | "transactionCode" | "supplier">) {
  return mapCategory(DC_CATEGORY_RULES, {
    code: g.agencyCode,
    name: g.transactionCode,
    program: dcCleanName(g.supplier),
    payeeType: payeeKind(g.supplier),
  });
}

/** The fiscal year's months, October to September. */
export function fiscalMonths(fy: number): string[] {
  return Array.from({ length: 12 }, (_, i) => {
    const m = ((9 + i) % 12) + 1;
    return `${m >= 10 ? fy - 1 : fy}-${String(m).padStart(2, "0")}`;
  });
}

const billions = (cents: number) => `$${(cents / 1e11).toFixed(1)} billion`;

interface Built {
  year: CheckbookYear;
  redaction: ReturnType<typeof assembleYear>["redaction"];
}

function buildYear(y: YearFiles, codeNames: ReadonlyMap<string, string>): Built {
  const fy = y.fiscalYear;
  const totalCents = y.groups.reduce((s, g) => s + g.cents, 0);
  const lines = y.groups.reduce((s, g) => s + g.lines, 0);
  if (lines !== y.table.lines || totalCents !== y.table.cents)
    throw new Error(
      `FY${fy}: pages hold ${lines} lines and ${totalCents} cents; the table ${y.table.lines} and ${y.table.cents}`,
    );
  if (y.table.voucherCents !== y.table.cents)
    throw new Error(`FY${fy}: payment and voucher amounts differ`);
  const months = new Map<string, number>();
  let dayLines = 0;
  const valid = new Set(fiscalMonths(fy));
  for (const d of y.days) {
    const month = d.date.slice(0, 7);
    if (!valid.has(month)) throw new Error(`FY${fy}: a payment dated ${d.date}`);
    months.set(month, (months.get(month) ?? 0) + d.cents);
    dayLines += d.lines;
  }
  const monthCents = [...months.values()].reduce((s, c) => s + c, 0);
  if (dayLines !== lines || monthCents !== totalCents)
    throw new Error(`FY${fy}: payment dates hold ${dayLines} lines and ${monthCents} cents`);

  const agencies: AgencyInput[] = [];
  const categories: CategoryInput[] = [];
  const payees = new Map<string, number>();
  // Who each agency paid, for the payee ledger.
  const pairs: { name: string; cents: number; agency: string }[] = [];
  let zeroLines = 0;
  for (const g of y.groups) {
    const label = agencyLabel(g.agencyCode, g.agencyName, codeNames);
    agencies.push({ name: label, cents: g.cents, count: g.lines });
    const mapped = categoryOf(g);
    categories.push({
      code: `${g.agencyCode}-${g.transactionCode}`,
      name: `${agencyName(label)}, transaction code ${g.transactionCode}`,
      ...mapped,
      cents: g.cents,
      payee: g.supplier,
      agency: label,
    });
    payees.set(g.supplier, (payees.get(g.supplier) ?? 0) + g.cents);
    pairs.push({ name: g.supplier, cents: g.cents, agency: label });
    if (g.cents === 0) zeroLines += g.lines;
  }
  const unmapped = categories
    .filter((c) => c.rule === UNMAPPED_RULE)
    .reduce((s, c) => s + Math.abs(c.cents), 0);
  if (unmapped > MAX_UNMAPPED_SHARE * totalCents)
    throw new Error(`FY${fy}: ${(unmapped / totalCents).toFixed(4)} of dollars are unmapped`);

  const built = buildPayees(
    [...payees.entries()].map(([name, cents]) => ({ name, cents })),
    totalCents,
    DC_PRIVACY,
    DC.topPayees,
    dcCleanName,
    pairs,
  );
  printHeldForReview(fy, built.heldForReview);

  const receipt = (query: string, note?: string) => ({
    sourceId: paymentsSourceId(fy),
    query,
    ...(note ? { note } : {}),
  });
  const pagesNote = `The table's statistics query, count and sum of PAYMENTAMOUNT by SUPPLIERNAME, AGENCYCODE, AGENCY_NAME, TRANSACTION_CODE and PAYMENTTYPE, read in ${y.pages} keyset pages (each page after the first adds SUPPLIERNAME >= the last name of the page before; the service ignores resultOffset on statistics queries).`;
  const notes = [
    `Counts are voucher lines as published (${lines.toLocaleString("en-US")} this year), not checks: a payment covering several vouchers has a line for each.`,
  ];
  if (zeroLines > 0)
    notes.push(`${zeroLines.toLocaleString("en-US")} lines are for $0; no line is negative.`);
  const { year, redaction } = assembleYear({
    fiscalYear: fy,
    startMonth: DC.fiscalYearStartMonth,
    complete: true,
    precision: 1,
    totalCents,
    paymentCount: lines,
    agencies,
    agencyName,
    categories,
    payees: built,
    monthly: [...months.entries()].map(([month, cents]) => ({ month, cents })),
    receipts: {
      total: receipt(y.firstPageUrl, pagesNote),
      byAgency: receipt(y.firstPageUrl, `${pagesNote} Summed by AGENCYCODE and AGENCY_NAME.`),
      byCategory: receipt(
        y.firstPageUrl,
        `${pagesNote} Summed by AGENCYCODE and TRANSACTION_CODE and mapped by the rules in pipeline/checkbooks/dc/categories.ts.`,
      ),
      payees: receipt(y.firstPageUrl, `${pagesNote} Summed by SUPPLIERNAME.`),
      monthly: receipt(monthsUrl(fy), "Summed by the month of PAYMENTDATE."),
    },
    notes,
  });
  return {
    year: {
      ...year,
      label: `District fiscal year ${fy} (October ${fy - 1} to September ${fy})`,
    },
    redaction,
  };
}

const GAP =
  "the table holds what District agencies paid to vendors and other payees through the District's financial system: Medicaid, per-pupil payments to public charter schools, the WMATA subsidy, pension contributions, construction and contracts. It leaves out District payroll, debt service on the District's bonds (no debt service agency appears in the table) and the spending of independent bodies with their own books (the University of the District of Columbia, DC Water, the Housing Authority), so it sits well below both comparators.";

export const DC_ACFR_BAND: RatioBand = {
  low: 0.45,
  high: 0.85,
  maxDrift: 0.1,
  explanation: `Expected gap: the ACFR's governmental funds expenditures (modified accrual basis) count payroll, debt service and capital outlay paid from bond proceeds, while ${GAP} The table, in turn, holds payments from enterprise and other funds that are not governmental funds.`,
};

const CENSUS_BAND = { min: 0.45, max: 0.85 } as const;

/** Census reports the District only as state and local government combined, so its census_ratio
 *  checks compare with that record (`censusScopeFor`), and their notes say so. */
export const DC_CENSUS_BAND: RatioBand = {
  low: CENSUS_BAND.min,
  high: CENSUS_BAND.max,
  maxDrift: 0.1,
  explanation: `Compared with Census state and local government general expenditure, not state government: Census publishes the District's finances only as state and local government combined (it has no state government record for the District). Expected gap: ${GAP}`,
};

/** Ratios to Census state-and-local general expenditure, for the notes and the band. */
function laterYearsNote(files: DcFiles): string {
  const rows = files.byYearAndCode.filter((r) => r.fiscalYear >= DC_LATER_YEARS.firstYear);
  const byYear = new Map<number, { all: number; po: number }>();
  for (const r of rows) {
    const t = byYear.get(r.fiscalYear) ?? { all: 0, po: 0 };
    t.all += r.lines;
    if ((DC_LATER_YEARS.transactionCodes as readonly string[]).includes(r.code)) t.po += r.lines;
    byYear.set(r.fiscalYear, t);
  }
  const years = [...byYear.keys()].sort((a, b) => a - b);
  const first = byYear.get(DC_LATER_YEARS.firstYear)!;
  for (const fy of years.slice(1))
    if (byYear.get(fy)!.po !== byYear.get(fy)!.all)
      throw new Error(`FY${fy}: lines other than transaction code 225`);
  const before = files.byYearAndCode.filter(
    (r) => r.fiscalYear <= DC.lastYear && r.fiscalYear >= DC.firstYear,
  );
  if (!["222", "231", "242"].every((c) => before.some((r) => r.code === c)))
    throw new Error("FY2017-FY2022 lack a transaction code they had when checked");
  return `From FY${DC_LATER_YEARS.firstYear} the table changes: ${((first.po / first.all) * 100).toFixed(0)}% of FY${DC_LATER_YEARS.firstYear}'s lines and all lines of FY${years[1]}-FY${years.at(-1)} are transaction code 225 (payments against purchase orders), so Medicaid, charter school, WMATA and other payments without a purchase order no longer appear; the payment types change to "Check" and "Electronic"; and PAYMENTAMOUNT becomes the whole payment, repeated on each voucher line, while the voucher lines shown cover only part of each payment. FY${DC_LATER_YEARS.firstYear} onward is therefore left out (checked by query on December 14, 2026).`;
}

async function main(): Promise<void> {
  checkRules(DC_CATEGORY_RULES);
  const options = runOptions(DC.code);
  let files: DcFiles;
  try {
    files = await fetchDc(options);
  } finally {
    // Keep what was downloaded even when a later step fails.
    if (!options.offline)
      await writeJsonIfChanged(
        join(REPO_ROOT, "data", "raw-manifests", `checkbooks-${DC.code}.json`),
        sortedManifest(options.manifest),
      );
  }
  if (!/creativecommons\.org[:\d]*\/licenses\/by\/4\.0/.test(files.item.licenseInfo ?? ""))
    throw new Error("The item's license is no longer CC BY 4.0: check DC.terms");
  const later = laterYearsNote(files);
  const codeNames = codeNamesOf(files.years);

  const years: CheckbookYear[] = [];
  const redactions: Built["redaction"][] = [];
  const reconciliation: CheckbookReconciliation[] = [];
  const sources: Source[] = [];
  for (const y of files.years) {
    const fy = y.fiscalYear;
    const built = buildYear(y, codeNames);
    years.push(built.year);
    redactions.push(built.redaction);
    reconciliation.push(...internalChecks(built.year, paymentsSourceId(fy)));
    const check = sourceTotalCheck(built.year, centsToDollars(y.table.cents), paymentsSourceId(fy));
    reconciliation.push({
      ...check,
      note: `${check.note} The table's own count and sum of PAYMENTAMOUNT for FISCALYEAR ${fy} (${y.table.lines.toLocaleString("en-US")} lines, the same count as the pages), by a statistics query with no grouping (${totalUrl(fy)}).`,
    });
    sources.push(
      sourceFromManifest(options.manifest, yearDir(fy), {
        id: paymentsSourceId(fy),
        name: "District of Columbia Office of Contracting and Procurement, Payments from PASS",
        dataset: `Open Data DC, "${files.item.title}" (ArcGIS item ${DC.item}, ${itemPage}; table "${files.layer.name}", ${layerInfoUrl}), rows with FISCALYEAR='${fy}': count and sum of PAYMENTAMOUNT by SUPPLIERNAME, AGENCYCODE, AGENCY_NAME, TRANSACTION_CODE and PAYMENTTYPE (${y.pages} keyset pages), by PAYMENTDATE, and in all, from the table's statistics queries`,
        url: y.firstPageUrl,
        coversYear: fy,
        terms: DC.terms,
      }),
    );
    console.log(
      `FY${fy}: ${billions(y.table.cents)} from ${y.table.lines.toLocaleString("en-US")} lines`,
    );
  }

  sources.push(
    sourceFromManifest(options.manifest, DC_ACFR.path, {
      id: ACFR_SOURCE,
      name: "District of Columbia Office of the Chief Financial Officer, Annual Comprehensive Financial Report",
      dataset: `District of Columbia FY2025 ACFR (${DC_ACFR.page}), statistical section file "Financial Trends", Exhibit S-1D "Changes in Fund Balances - Governmental Funds - Last Ten Fiscal Years" (PDF page ${DC_ACFR.pdfPage}, printed page ${DC_ACFR.printedPage}), row "Total expenditures", in thousands (modified accrual basis)`,
      url: DC_ACFR.url,
      coversYear: 2025,
      terms: "Public record of the District of Columbia",
    }),
  );
  const acfr = ratioChecks(
    "state_ledger_ratio",
    years,
    new Map(
      Object.entries(DC_ACFR_EXPENDITURES).map(([fy, thousands]) => [
        Number(fy),
        { amount: thousands * 1000, sourceId: ACFR_SOURCE },
      ]),
    ),
    DC_ACFR_BAND,
  );
  reconciliation.push(...acfr);
  const censusScope = censusScopeFor(REPO_ROOT, DC.placeId);
  if (censusScope !== "state_and_local")
    throw new Error(
      `data/places/${DC.placeId}.json: expected only a state-and-local Census record`,
    );
  const census = ratioChecks(
    "census_ratio",
    years,
    censusStateSpending(REPO_ROOT, DC.placeId, censusScope),
    DC_CENSUS_BAND,
  );
  for (const c of census)
    if (c.status !== "explained")
      throw new Error(`FY${c.fiscalYear}: Census ratio ${c.ratio} outside the band`);
  reconciliation.push(...census);
  const ratioText = (rs: { fiscalYear: number; ratio: number | null }[]) =>
    rs.map((r) => `FY${r.fiscalYear} ${r.ratio!.toFixed(2)}`).join(", ");
  const counts = years.map((y) => y.byAgency.length);
  const medicaid = files.years.map((y) =>
    y.groups
      .filter((g) => g.agencyCode === "HT0" && g.transactionCode === "242")
      .reduce((s, g) => s + g.cents, 0),
  );

  const file: CheckbookFile = {
    schemaVersion: 1,
    placeId: DC.placeId,
    state: DC.state,
    name: DC.name,
    fiscalYearStartMonth: DC.fiscalYearStartMonth,
    basis: `Every line of the "Payments from PASS" table on Open Data DC (ArcGIS item ${DC.item}) for FY${DC.firstYear}-FY${DC.lastYear}, summed on the server by statistics queries and cached.`,
    coverage: {
      firstYear: DC.firstYear,
      lastYear: DC.lastYear,
      latestCompleteYear: DC.lastYear,
      missingYears: DC_MISSING_YEARS,
      scope: {
        includes: [
          `Payments the District of Columbia government made to vendors and other payees, as published in the Payments from PASS table, by the District's fiscal year (October to September), FY${DC.firstYear} to FY${DC.lastYear}: one line per voucher paid, from ${Math.min(...counts)}-${Math.max(...counts)} agencies a year.`,
          "Payments against purchase orders (transaction code 225), payments without one (222), wire transfers (231) and payments from agencies' own payment systems (242).",
          `Medicaid payments by the Department of Health Care Finance to providers and managed-care organizations from its own payment system (${billions(Math.min(...medicaid))} to ${billions(Math.max(...medicaid))} a year), per-pupil payments to public charter schools, the District's subsidy to WMATA and its contributions to the police, fire fighters' and teachers' retirement funds.`,
          "Purchase-card spending, as the District's payments to the card-issuing bank (one payee).",
        ],
        excludes: [
          "District payroll: the table's description says it holds payments the District made to vendors, and no payroll run appears in it.",
          "Debt service on the District's bonds: no debt service agency appears among the paying agencies.",
          "The University of the District of Columbia and independent bodies with their own books (DC Water, the DC Housing Authority, Events DC, the Not-for-Profit Hospital Corporation): only the District's payments to them appear.",
          `Fiscal years before FY${DC.firstYear}, which the table does not hold. ${later}`,
          "Names of people: payees whose names read as a person's are counted together as payments to individuals; the table records no payee type.",
        ],
      },
      censusRatioBand: {
        min: CENSUS_BAND.min,
        max: CENSUS_BAND.max,
        justification: `Against Census state and local government general expenditure, not state government: Census publishes the District's finances only as state and local government combined (data/places/11.json has no state government record), so the census_ratio checks compare with that record and their notes say so. The checkbook's ratios are ${ratioText(census)}, inside this band: ${GAP} ACFR ratios: ${ratioText(acfr)}. This is the band set in pipeline/checkbooks/dc/run.ts.`,
      },
    },
    years,
    redactionLog: { rules: PRIVACY_RULES, years: redactions },
    reconciliation,
    notes: [
      "The District of Columbia's fiscal year runs from October 1 to September 30 and is named for the year it ends (FY2022 is October 2021 to September 2022). Each line carries its fiscal year, and every payment date falls inside it.",
      `The Office of Contracting and Procurement publishes the table on Open Data DC under the Creative Commons Attribution 4.0 license. ${later}`,
      "The table has no object or account code, so categories are mapped by the paying agency, the transaction code and the payee (pipeline/checkbooks/dc/categories.ts). Payments against purchase orders by the Department of General Services and the District Department of Transportation are counted as construction (most are building, school and road construction), and other agencies' purchase-order payments as contracts, since the table cannot tell supplies from services.",
      "Agency names are the publisher's, added from each line's budget code; the item's description says agencies sharing a budget code were left blank. Codes with no name in any line are shown as 'Budget code <code>'.",
      "Transfers between District accounts here are payments to District instrumentalities that spend the money again (the Not-for-Profit Hospital Corporation, Events DC, the DC Health Benefit Exchange Authority, the DC Green Bank).",
      "The table records no payee type, so people are found by their names (pipeline/checkbooks/lib/person.ts) and counted together as payments to individuals. Among them are poll workers paid by the Board of Elections, people paid settlements, and candidates' committees named for the candidate; the detector errs toward privacy, so some organizations are counted among individuals too. 'DC' in a name is read as the District, not a chiropractor's credential, unless the name also holds a given name ('ROBERT FOR DC' stays among individuals): 'KIPP DC' (a public charter school network, $935.7 million over FY2017-FY2022), 'ROCKETSHIP ED DC PUB CHARTER' and other payees named for the District are not counted as individuals, but their names carry no legal form or institution word, so the largest are held back unnamed until reviewed. Charter schools written with 'PCS' are read with the abbreviation written out ('PUBLIC CHARTER SCHOOL'), so they are named.",
      "Census publishes the District's finances only as state and local government combined, so the Census checks (census_ratio) compare each year with Census state and local government general expenditure, not state government spending as for the states; each check's note says so. The ACFR check compares each year with governmental funds expenditures in the FY2025 ACFR.",
      "Amounts are dollars and cents, summed exactly: every year's lines and dollars equal the table's own count and sum.",
    ],
  };
  await writeOutputs(DC.code, file, sources, options.manifest);
  const failed = reconciliation.filter((r) => r.status === "fail");
  console.log(
    `Wrote data/checkbooks/${DC.placeId}.json: ${years.length} years, ${failed.length} failed checks`,
  );
  console.log(`Census ratios: ${ratioText(census)}; ACFR ratios: ${ratioText(acfr)}`);
  if (process.argv.includes("--rules")) {
    // Console only: dollars by rule and code, to check the mapping by hand.
    for (const y of years)
      if (Array.isArray(y.byCategory))
        for (const cat of y.byCategory)
          for (const s of cat.stateCategories)
            console.log(
              `${y.fiscalYear}\t${cat.category}\t${s.rule}\t${s.code}\t${s.name}\t${s.amount}`,
            );
    for (const y of years)
      for (const a of y.byAgency) console.log(`${y.fiscalYear}\tagency\t${a.name}\t${a.amount}`);
  }
}

if (import.meta.url === `file://${process.argv[1]}`) await main();
