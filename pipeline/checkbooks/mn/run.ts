// Minnesota checkbook: npx tsx pipeline/checkbooks/mn/run.ts [--offline]
// Reads the Minnesota site's published summaries of MMB's Open Checkbook (see config.ts for why)
// for FY2015 to the latest complete fiscal year, and writes data/checkbooks/27.json.
import type {
  CheckbookFile,
  CheckbookReconciliation,
  CheckbookYear,
} from "../../../schema/checkbook.ts";
import type { Source } from "../../../schema/types.ts";
import { assembleYear, type CategoryInput } from "../lib/assemble.ts";
import { censusStateSpending } from "../lib/census.ts";
import { millionsToDollars, readableAgencyName } from "../lib/normalize.ts";
import { printHeldForReview, REPO_ROOT, runOptions, writeOutputs } from "../lib/output.ts";
import { buildPayees } from "../lib/privacy.ts";
import { internalChecks, ratioChecks } from "../lib/reconcile.ts";
import { PRIVACY_RULES } from "../lib/rules-text.ts";
import {
  MN,
  MN_ACRONYMS,
  MN_AGENCY_NAMES,
  MN_CATEGORY_MAP,
  MN_PRIVACY,
  mnAgencyLabel,
} from "./config.ts";
import { fetchMn, type MnData } from "./fetch.ts";

const SOURCE = {
  mmb: "mn-mmb-open-checkbook-payments",
  page: "mn-site-checkbook-summary",
  payees: "mn-site-checkbook-payees",
  agencyPayees: "mn-site-checkbook-agency-payees-2026",
} as const;

const agencyName = (raw: string) =>
  MN_AGENCY_NAMES[raw] ?? readableAgencyName(mnAgencyLabel(raw), MN_ACRONYMS);

function yearValue(values: readonly number[], index: number, what: string): number {
  const v = values[index];
  if (v === undefined) throw new Error(`${what}: no value at ${index}`);
  return v;
}

function buildYear(d: MnData, fy: number) {
  const page = d.page;
  const totalMillions = page.tot[String(fy)];
  if (totalMillions === undefined) throw new Error(`FY${fy}: no total`);
  const totalCents = millionsToDollars(totalMillions) * 100;
  const ay = page.AY.indexOf(fy);
  if (ay < 0) throw new Error(`FY${fy}: not among the agency years`);
  const fileQuery = (file: string, selector: string) => `${MN.siteBase}/${file}: ${selector}`;

  const agencies = page.agencies
    .map(([name, values]) => ({
      name,
      cents: millionsToDollars(yearValue(values, ay, name)) * 100,
      count: null,
    }))
    .filter((a) => a.cents !== 0);

  const ci = fy - MN.firstCategoryYear;
  const categories: CategoryInput[] | { note: string } =
    ci >= 0
      ? page.cats.map(([label, values]) => {
          const category = MN_CATEGORY_MAP[label];
          if (!category) throw new Error(`Unmapped Minnesota category "${label}"`);
          return {
            code: label,
            name: label,
            category,
            rule: "mn-site-category",
            cents: millionsToDollars(yearValue(values, ci, label)) * 100,
          };
        })
      : { note: `The Minnesota site's spending categories start in FY${MN.firstCategoryYear}.` };

  const pi = d.payeeYears.indexOf(fy);
  const payees =
    pi >= 0
      ? buildPayees(
          d.payees
            .map((p) => ({ name: p.name, cents: yearValue(p.dollars, pi, p.name) * 100 }))
            .filter((p) => p.cents !== 0),
          totalCents,
          MN_PRIVACY,
          MN.topPayees,
          (s) => s.replace(/\s+/g, " ").trim(),
          // Who each agency paid: the site publishes it for FY2026 only, as its own file.
          fy === 2026
            ? [...d.agencyPayees2026].flatMap(([agency, list]) =>
                list.map((p) => ({ name: p.name, cents: p.dollars * 100, agency })),
              )
            : undefined,
        )
      : { note: `The Minnesota site's payee file starts in FY${MN.firstPayeeYear}.` };
  if ("rows" in payees) printHeldForReview(fy, payees.heldForReview);

  return assembleYear({
    fiscalYear: fy,
    startMonth: MN.fiscalYearStartMonth,
    complete: fy <= MN.lastYear,
    precision: MN.precision,
    totalCents,
    paymentCount: null,
    agencies,
    agencyName,
    categories,
    payees,
    monthly: {
      note: "Not available: the Minnesota site's summaries are by fiscal year, and MMB publishes no bulk payment file.",
    },
    receipts: {
      total: {
        sourceId: SOURCE.page,
        query: fileQuery(
          MN.pageFile,
          `data object D, tot["${fy}"] (millions of dollars, one decimal)`,
        ),
      },
      byAgency: {
        sourceId: SOURCE.page,
        query: fileQuery(MN.pageFile, `data object D, agencies[*][1][${ay}] (fiscal year ${fy})`),
      },
      ...(ci >= 0
        ? {
            byCategory: {
              sourceId: SOURCE.page,
              query: fileQuery(MN.pageFile, `data object D, cats[*][1][${ci}] (fiscal year ${fy})`),
              note: "The Minnesota site's categories, built from MMB expense types; mapped one to one onto ours (pipeline/checkbooks/mn/config.ts).",
            },
          }
        : {}),
      ...(pi >= 0
        ? {
            payees: {
              sourceId: SOURCE.payees,
              query: fileQuery(
                MN.payeesFile,
                `rows[*][${pi + 1}] (fiscal year ${fy}, whole dollars)`,
              ),
              note: "The file lists every payee paid $5,000 or more in a year; smaller payees are in 'other'.",
            },
          }
        : {}),
    },
    notes: [],
  });
}

/** The Minnesota site's own figures for the same years, against ours. */
function crossChecks(d: MnData, years: readonly CheckbookYear[]): CheckbookReconciliation[] {
  const out: CheckbookReconciliation[] = [];
  const add = (
    fy: number,
    ours: number,
    theirs: number,
    ok: boolean,
    note: string,
    sourceId: string,
  ) => {
    // Within rounding: pass. Within 0.01%: the site's separately built summaries disagree by a hair;
    // recorded with the gap, and the site does not document why. Beyond that: fail.
    const gap = ours - theirs;
    const small = Math.abs(gap) <= Math.abs(ours) * 0.0001;
    out.push({
      check: "published_crosscheck",
      fiscalYear: fy,
      ours,
      theirs,
      ratio: Math.round((ours / theirs) * 10_000) / 10_000,
      status: ok ? "pass" : small ? "explained" : "fail",
      note: ok
        ? note
        : `${note} It differs by $${gap.toLocaleString("en-US")} (${((Math.abs(gap) / ours) * 100).toFixed(4)}%), within the 0.01% allowed between the site's separately built summaries; the site does not say why they differ.`,
      sourceId,
    });
  };
  for (const y of years) {
    const pi = d.payeeYears.indexOf(y.fiscalYear);
    if (pi >= 0) {
      const payeeSum = d.payees.reduce((s, p) => s + yearValue(p.dollars, pi, p.name), 0);
      const share = payeeSum / y.total;
      add(
        y.fiscalYear,
        y.total,
        payeeSum,
        share >= 0.999 && share <= 1.0005,
        `The site's payee file (payees paid $5,000+ in a year) sums to ${(share * 100).toFixed(2)}% of the total; expected 99.9% to 100%.`,
        SOURCE.payees,
      );
    }
    const s = d.page.S[String(y.fiscalYear)];
    if (s) {
      const theirs = s.tot * 1000;
      add(
        y.fiscalYear,
        y.total,
        theirs,
        Math.abs(y.total - theirs) <= MN.precision / 2 + 1000,
        "The site's payee statistics total (thousands of dollars) is compared with the total, within rounding.",
        SOURCE.page,
      );
    }
  }
  const fy26 = years.find((y) => y.fiscalYear === 2026);
  if (fy26) {
    let theirs = 0;
    let matched = 0;
    for (const [agency, list] of d.agencyPayees2026) {
      const sum = list.reduce((a, p) => a + p.dollars, 0);
      theirs += sum;
      const ours = fy26.byAgency.find((a) => a.originalNames.includes(agency));
      if (ours && Math.abs(ours.amount - sum) <= MN.precision / 2 + 1) matched++;
    }
    const n = d.agencyPayees2026.size;
    add(
      2026,
      fy26.total,
      theirs,
      Math.abs(fy26.total - theirs) <= MN.precision / 2 && matched >= n * 0.98,
      `The site's FY2026 agency-to-payee file sums to the total within rounding; ${matched} of ${n} agencies match ours within $50,000.`,
      SOURCE.agencyPayees,
    );
  }
  return out;
}

function sources(d: MnData): Source[] {
  const site = (id: string, file: { url: string; sha256: string }, what: string): Source => ({
    id,
    name: "Minnesota Management and Budget, Open Checkbook: State Payments",
    dataset: `${what}, as exported from the checkbook on ${MN.exported} and published by the Minnesota Money Ledger (the file at this address; sha256 is of it)`,
    url: file.url,
    coversYear: MN.lastYear,
    retrieved: MN.exported,
    sha256: file.sha256,
    terms:
      "Public data (Minnesota Government Data Practices Act); summaries by the Minnesota Money Ledger",
  });
  return [
    {
      id: SOURCE.mmb,
      name: "Minnesota Management and Budget, Open Checkbook: State Payments",
      dataset:
        "State payments by agency, payee and expense type (the original source; a dashboard with per-view exports, no bulk file or API)",
      url: MN.checkbookUrl,
      coversYear: MN.lastYear,
      retrieved: MN.exported,
      sha256: null,
      terms: "Public data (Minnesota Government Data Practices Act)",
    },
    site(
      SOURCE.page,
      d.files.page,
      "Totals, agencies and spending categories by fiscal year (the page's embedded data object)",
    ),
    site(
      SOURCE.payees,
      d.files.payees,
      "Every payee paid $5,000 or more in a fiscal year, FY2019 to FY2026",
    ),
    site(SOURCE.agencyPayees, d.files.agencyPayees, "Every agency-to-payee total for FY2026"),
  ];
}

async function main(): Promise<void> {
  const options = runOptions(MN.st);
  const d = await fetchMn(options);
  const years: CheckbookYear[] = [];
  const redactions = [];
  const reconciliation: CheckbookReconciliation[] = [];
  for (let fy = MN.firstYear; fy <= MN.lastYear; fy++) {
    const { year, redaction } = buildYear(d, fy);
    years.push(year);
    redactions.push(redaction);
    reconciliation.push(...internalChecks(year, SOURCE.page));
    console.log(`FY${fy}: $${year.total.toLocaleString("en-US")}`);
  }
  reconciliation.push(...crossChecks(d, years));
  reconciliation.push(
    ...ratioChecks("census_ratio", years, censusStateSpending(REPO_ROOT, MN.fips), {
      low: 0.9,
      high: 1.3,
      maxDrift: 0.1,
      explanation:
        "Expected gap: Census general expenditure counts state payroll (paid outside the checkbook), and leaves out pension benefits (PERA, MSRS and TRA payments, over $4 billion a year in this checkbook), debt principal, loans and money moved between state funds, which the checkbook includes.",
    }),
  );
  const file: CheckbookFile = {
    schemaVersion: 1,
    placeId: MN.fips,
    state: MN.postal,
    name: MN.name,
    fiscalYearStartMonth: MN.fiscalYearStartMonth,
    basis: `Payments in Minnesota Management and Budget's Open Checkbook (State Payments), as exported on ${MN.exported} and published by the Minnesota Money Ledger; totals, agencies and categories are rounded to $0.1 million.`,
    coverage: {
      firstYear: MN.firstYear,
      lastYear: MN.lastYear,
      latestCompleteYear: MN.lastYear,
      missingYears: [],
      scope: {
        includes: [
          "Payments in Minnesota Management and Budget's Open Checkbook (State Payments), as exported on 2026-12-02 and published by the Minnesota Money Ledger.",
          "Agency sub-system payments, Medicaid claims (MMIS) and pension benefits (PERA, MSRS, TRA), each recorded as one line, shown as not itemized.",
          "Debt principal, loans and money moved between state funds.",
        ],
        excludes: [
          "State payroll, which is paid outside the checkbook.",
          "Monthly totals, which the export does not have.",
          "Categories and payees for FY2015 to FY2018 (totals and agencies only).",
          "Names of payees MMB masks as not public data and payees the Minnesota site judged to be private individuals: they are counted together as payments to individuals.",
        ],
      },
      censusRatioBand: {
        min: 0.9,
        max: 1.3,
        justification:
          "Census general expenditure counts state payroll (paid outside the checkbook), and leaves out pension benefits (PERA, MSRS and TRA payments, over $4 billion a year in this checkbook), debt principal, loans and money moved between state funds, which the checkbook includes. Observed FY2015-FY2024: 1.04-1.12. This is the band set in pipeline/checkbooks/mn/run.ts.",
      },
    },
    years,
    redactionLog: { rules: PRIVACY_RULES, years: redactions },
    reconciliation,
    notes: [
      "MMB's checkbook is a dashboard behind bot protection with no bulk file or API, so these figures come from the Minnesota Money Ledger's export of it (2026-12-02). Monthly totals are not available.",
      "Categories and payees start in FY2019; FY2015 to FY2018 have totals and agencies only.",
      "Some agencies pay through their own systems, which report to the checkbook as one line ('Payments from Agency Sub-systems'); Medicaid claims (MMIS) and pension benefits (PERA, MSRS, TRA) are also sent as one line each. These are shown as not itemized.",
      "Payees MMB masks as not public data are counted with payments to individuals, as is the Minnesota site's own combined row of payees it judged to be private individuals (one row in its file, so the count of withheld payees is a floor).",
    ],
  };
  await writeOutputs(MN.st, file, sources(d), options.manifest, {
    sourceThreshold: 5_000,
    basisNote:
      "Payees by year come from the Minnesota site's file of every payee paid $5,000 or more in a fiscal year (FY2019 to FY2026); who each agency paid comes from its FY2026 agency-to-payee file.",
  });
  const failed = reconciliation.filter((r) => r.status === "fail");
  console.log(
    `Wrote data/checkbooks/${MN.fips}.json: ${years.length} years, ${failed.length} failed checks`,
  );
}

await main();
