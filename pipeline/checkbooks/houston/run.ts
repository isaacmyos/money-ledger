// Houston checkbook: npx tsx pipeline/checkbooks/houston/run.ts [--offline] [--review] [--rules]
// Reads the City's Checkbook CSVs on data.houstontx.gov (one per fiscal year, FY2018 to the latest
// complete fiscal year), streams and sums them, folds vendor-account lines into the invoices they
// belong to, checks each year against the portal's own datastore total, Census city-government
// general expenditure and the audited governmental-funds expenditures, and writes
// data/checkbooks/4835000.json. Field meanings are in config.ts.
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
import { readableAgencyName } from "../lib/normalize.ts";
import { printHeldForReview, REPO_ROOT, runOptions, writeOutputs } from "../lib/output.ts";
import { buildPayees, classifyPayee } from "../lib/privacy.ts";
import { internalChecks, ratioChecks, sourceTotalCheck } from "../lib/reconcile.ts";
import { PRIVACY_RULES } from "../lib/rules-text.ts";
import { sourceFromManifest } from "../lib/sources.ts";
import { HOU_CATEGORY_RULES } from "./categories.ts";
import {
  CLEARING_ACCOUNTS,
  HOU,
  HOU_ACFR,
  HOU_AGENCY_NAMES,
  HOU_MISSING_YEARS,
  HOU_PRIVACY,
  acfrPage,
  glLabel,
  houCleanName,
} from "./config.ts";
import {
  acfrRelPath,
  fetchAcfr,
  fetchHouYear,
  houLines,
  yearDir,
  type HouYearFiles,
} from "./fetch.ts";

/** Largest share of a year's dollars allowed to fall to the "unmapped" rule. */
const MAX_UNMAPPED_SHARE = 0.001;

export const paymentsSourceId = (fy: number) => `houston-checkbook-fy${fy}`;
export const ACFR_SOURCE = "houston-acfr-fy2025";

export const agencyName = (raw: string): string =>
  HOU_AGENCY_NAMES[raw.replace(/\s+/g, " ").trim().toUpperCase()] ?? readableAgencyName(raw);

/** What a payee is, for the category rules only: person, government, organization or unknown. */
export function payeeKind(name: string): string {
  const cls = classifyPayee(houCleanName(name), [], HOU_PRIVACY);
  if (cls.bucket === "individual") return "person";
  if (cls.bucket === "candidate")
    return cls.kind === "government" ? "government" : cls.verified ? "organization" : "unknown";
  return "unknown";
}

/** The first and last day of fiscal year `fy` (July to June). */
export const fiscalYearBounds = (fy: number) => ({ from: `${fy - 1}-07-01`, to: `${fy}-06-30` });

const SEP = "\u0000";

/** Department, GL account and its description: where a line's dollars are counted. */
interface Slot {
  dept: string;
  gl: string;
  glName: string;
}
const slotKey = (s: Slot) => [s.dept, s.gl, s.glName].join(SEP);

/** The lines of one invoice within one payment: same document, payee and invoice reference. */
interface Invoice {
  document: string;
  vendor: string;
  expense: Map<string, { slot: Slot; cents: number; lines: number }>;
  clearing: Map<string, { slot: Slot; cents: number; lines: number }>;
}

/**
 * Split `cents` over `weights` in proportion; the remainder from rounding goes to the largest
 * weight, so the parts add up exactly. Weights may have mixed signs but must not sum to zero.
 */
export function prorate(cents: number, weights: readonly number[]): number[] {
  const total = weights.reduce((s, w) => s + w, 0);
  if (total === 0) throw new Error("prorate: weights sum to zero");
  const parts = weights.map((w) => Math.round((cents * w) / total));
  let largest = 0;
  for (let i = 1; i < weights.length; i++)
    if (Math.abs(weights[i]!) > Math.abs(weights[largest]!)) largest = i;
  parts[largest]! += cents - parts.reduce((s, p) => s + p, 0);
  return parts;
}

/** The year's sums, read from the cached CSV. */
export interface HouYearSums {
  lines: number;
  cents: number;
  /** By department, GL account, its description and payee, after folding vendor-account lines. */
  ledger: Map<
    string,
    { dept: string; code: string; name: string; payee: string; cents: number; lines: number }
  >;
  payees: Map<string, number>;
  /** By calendar month of the Clearing Date ("2024-07"). */
  months: Map<string, number>;
  negativeLines: number;
  negativeCents: number;
  /** Vendor-account lines (211010, 101061): all, folded into their invoice, folded into their
   *  payment, and left as they are. */
  clearing: { lines: number; cents: number; invoice: number; payment: number; unmatched: number };
}

export async function sumYear(files: HouYearFiles): Promise<HouYearSums> {
  const fy = files.fiscalYear;
  const { from, to } = fiscalYearBounds(fy);
  const sums: HouYearSums = {
    lines: 0,
    cents: 0,
    ledger: new Map(),
    payees: new Map(),
    months: new Map(),
    negativeLines: 0,
    negativeCents: 0,
    clearing: { lines: 0, cents: 0, invoice: 0, payment: 0, unmatched: 0 },
  };
  const invoices = new Map<string, Invoice>();
  for await (const l of houLines(files.csvPath)) {
    if (l.fiscalYear !== fy) throw new Error(`FY${fy}: a line with Fiscal Year ${l.fiscalYear}`);
    if (l.cleared < from || l.cleared > to)
      throw new Error(`FY${fy}: a line cleared ${l.cleared}, outside ${from} to ${to}`);
    sums.lines += 1;
    sums.cents += l.cents;
    if (l.cents < 0) {
      sums.negativeLines += 1;
      sums.negativeCents += l.cents;
    }
    sums.payees.set(l.vendor, (sums.payees.get(l.vendor) ?? 0) + l.cents);
    const month = l.cleared.slice(0, 7);
    sums.months.set(month, (sums.months.get(month) ?? 0) + l.cents);

    const key = [l.document, l.vendor, l.invoice].join(SEP);
    let inv = invoices.get(key);
    if (!inv) {
      inv = { document: l.document, vendor: l.vendor, expense: new Map(), clearing: new Map() };
      invoices.set(key, inv);
    }
    const isClearing = CLEARING_ACCOUNTS.has(l.gl);
    if (isClearing) {
      sums.clearing.lines += 1;
      sums.clearing.cents += l.cents;
    }
    const slot: Slot = { dept: l.deptName, gl: l.gl, glName: glLabel(l.gl, l.glName) };
    const target = isClearing ? inv.clearing : inv.expense;
    const s = target.get(slotKey(slot)) ?? { slot, cents: 0, lines: 0 };
    s.cents += l.cents;
    s.lines += 1;
    target.set(slotKey(slot), s);
  }

  const add = (slot: Slot, payee: string, cents: number, lines: number) => {
    const key = [slotKey(slot), payee].join(SEP);
    const row = sums.ledger.get(key) ?? {
      dept: slot.dept,
      code: slot.gl,
      name: slot.glName,
      payee,
      cents: 0,
      lines: 0,
    };
    row.cents += cents;
    row.lines += lines;
    sums.ledger.set(key, row);
  };
  /** Fold `cents` (and `lines`, counted with the largest share) into the given expense slots. */
  const fold = (
    payee: string,
    targets: readonly { slot: Slot; cents: number }[],
    cents: number,
    lines: number,
  ) => {
    const parts = prorate(
      cents,
      targets.map((t) => t.cents),
    );
    let largest = 0;
    targets.forEach((t, i) => {
      if (Math.abs(t.cents) > Math.abs(targets[largest]!.cents)) largest = i;
    });
    targets.forEach((t, i) => add(t.slot, payee, parts[i]!, i === largest ? lines : 0));
  };

  // A payment's expense slots, for vendor-account lines whose own invoice has none.
  const byPayment = new Map<string, Map<string, { slot: Slot; cents: number }>>();
  for (const inv of invoices.values())
    for (const e of inv.expense.values()) {
      const key = [inv.document, inv.vendor].join(SEP);
      const m = byPayment.get(key) ?? new Map<string, { slot: Slot; cents: number }>();
      const s = m.get(slotKey(e.slot)) ?? { slot: e.slot, cents: 0 };
      s.cents += e.cents;
      m.set(slotKey(e.slot), s);
      byPayment.set(key, m);
    }

  for (const inv of invoices.values()) {
    for (const e of inv.expense.values()) add(e.slot, inv.vendor, e.cents, e.lines);
    if (inv.clearing.size === 0) continue;
    const clearingCents = [...inv.clearing.values()].reduce((s, c) => s + c.cents, 0);
    const clearingLines = [...inv.clearing.values()].reduce((s, c) => s + c.lines, 0);
    const own = [...inv.expense.values()];
    if (own.length > 0 && own.reduce((s, e) => s + e.cents, 0) !== 0) {
      fold(inv.vendor, own, clearingCents, clearingLines);
      sums.clearing.invoice += clearingCents;
      continue;
    }
    const payment = [...(byPayment.get([inv.document, inv.vendor].join(SEP))?.values() ?? [])];
    if (payment.length > 0 && payment.reduce((s, e) => s + e.cents, 0) !== 0) {
      fold(inv.vendor, payment, clearingCents, clearingLines);
      sums.clearing.payment += clearingCents;
      continue;
    }
    for (const c of inv.clearing.values()) add(c.slot, inv.vendor, c.cents, c.lines);
    sums.clearing.unmatched += clearingCents;
  }
  const ledgerCents = [...sums.ledger.values()].reduce((s, r) => s + r.cents, 0);
  if (ledgerCents !== sums.cents) throw new Error(`FY${fy}: folding changed the total`);
  return sums;
}

interface Built {
  year: CheckbookYear;
  redaction: ReturnType<typeof assembleYear>["redaction"];
  portal: { cents: number; lines: number };
}

const dollars = (cents: number) =>
  `${cents < 0 ? "-" : ""}$${Math.abs(Math.round(cents / 100)).toLocaleString("en-US")}`;
const millions = (cents: number) =>
  `${cents < 0 ? "-" : ""}$${(Math.abs(cents) / 1e8).toLocaleString("en-US", { maximumFractionDigits: 1, minimumFractionDigits: 1 })} million`;

function buildYear(files: HouYearFiles, sums: HouYearSums): Built {
  const fy = files.fiscalYear;
  const totalCents = sums.cents;
  if (files.portalTotal.length !== 1 || files.portalTotal[0]!.fiscalYear !== fy)
    throw new Error(`FY${fy}: the datastore holds other fiscal years`);
  const portal = { cents: files.portalTotal[0]!.cents, lines: files.portalTotal[0]!.lines };
  if (portal.lines !== sums.lines)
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
    const mapped = mapCategory(HOU_CATEGORY_RULES, {
      code: r.code,
      name: r.name,
      agency: agencyName(r.dept),
      program: houCleanName(r.payee),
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

  const payees = buildPayees(
    [...sums.payees.entries()].map(([name, cents]) => ({ name, cents })),
    totalCents,
    HOU_PRIVACY,
    HOU.topPayees,
    houCleanName,
  );
  printHeldForReview(fy, payees.heldForReview);

  const monthly = [...sums.months.entries()].map(([month, cents]) => ({ month, cents }));

  const receipt = (query: string, note?: string) => ({
    sourceId: paymentsSourceId(fy),
    query,
    ...(note ? { note } : {}),
  });
  const c = sums.clearing;
  const notes: string[] = [
    `Counts are payment document lines as published (${sums.lines.toLocaleString("en-US")} this year), not checks.`,
    `${c.lines.toLocaleString("en-US")} lines are vendor-account lines (GL 211010 and 101061), ${millions(c.cents)} net: retainage withheld from contractors, and the parts of an invoice paid before when its balance is paid. Each is folded into the expense lines of its own invoice (${millions(c.invoice)}) or, when that invoice has none, of the same payment (${millions(c.payment)}), in proportion; ${millions(c.unmatched)} on payments with no expense line stays with the vendor account, under "Other".`,
    `${sums.negativeLines.toLocaleString("en-US")} lines are negative (retainage, credits and corrections), ${dollars(sums.negativeCents)} in all; they are netted in every figure.`,
  ];
  const { year, redaction } = assembleYear({
    fiscalYear: fy,
    startMonth: HOU.fiscalYearStartMonth,
    kind: "City",
    complete: fy <= HOU.lastYear,
    precision: 1,
    totalCents,
    paymentCount: sums.lines,
    agencies,
    agencyName,
    categories,
    payees,
    monthly,
    receipts: {
      total: receipt(`${files.csvUrl}: every row, Amount summed`),
      byAgency: receipt(
        `${files.csvUrl}: rows summed by Department Name, vendor-account lines (GL 211010, 101061) folded into their invoice's lines`,
        "An invoice is the lines with the same Payment Document Number, Vendor Name and Vendor Invoice.",
      ),
      byCategory: receipt(
        `${files.csvUrl}: rows summed by GL Account Number and GL Account Description, vendor-account lines folded into their invoice's lines`,
        "Accounts are mapped by the rules in pipeline/checkbooks/houston/categories.ts; grant accounts are split by payee.",
      ),
      payees: receipt(`${files.csvUrl}: rows summed by Vendor Name`),
      monthly: receipt(
        `${files.csvUrl}: rows summed by the month of Clearing Date`,
        "The month the payment cleared.",
      ),
    },
    notes,
  });
  return { year, redaction, portal };
}

const saveManifest = (manifest: Parameters<typeof sortedManifest>[0]) =>
  writeJsonIfChanged(
    join(REPO_ROOT, "data", "raw-manifests", `checkbooks-${HOU.code}.json`),
    sortedManifest(manifest),
  );

async function main(): Promise<void> {
  checkRules(HOU_CATEGORY_RULES);
  const options = runOptions(HOU.code);
  const years: CheckbookYear[] = [];
  const redactions: ReturnType<typeof assembleYear>["redaction"][] = [];
  const reconciliation: CheckbookReconciliation[] = [];
  const sources: Source[] = [];
  for (let fy = HOU.firstYear; fy <= HOU.lastYear; fy++) {
    const files = await fetchHouYear(options, fy);
    // Keep what is downloaded so far: a connection lost later in the run then costs one file.
    if (!options.offline) await saveManifest(options.manifest);
    const sums = await sumYear(files);
    const built = buildYear(files, sums);
    years.push(built.year);
    redactions.push(built.redaction);
    reconciliation.push(...internalChecks(built.year, paymentsSourceId(fy)));
    const check = sourceTotalCheck(
      built.year,
      centsToDollars(built.portal.cents),
      paymentsSourceId(fy),
    );
    reconciliation.push({
      ...check,
      note: `${check.note} The portal's datastore total for the same resource (${built.portal.lines.toLocaleString("en-US")} lines, the same count as the file), summed by its own SQL query.`,
    });
    sources.push(
      sourceFromManifest(options.manifest, yearDir(fy), {
        id: paymentsSourceId(fy),
        name: "City of Houston, Checkbook",
        dataset: `Checkbook (data.houstontx.gov checkbook), "Checkbook ${fy}" CSV (resource ${files.resourceId}), every line summed; the portal's total for the year from its datastore (${files.totalUrl})`,
        url: files.csvUrl,
        coversYear: fy,
        terms: HOU.terms,
      }),
    );
    console.log(
      `FY${fy}: $${built.year.total.toLocaleString("en-US")} from ${sums.lines.toLocaleString("en-US")} lines; vendor-account lines ${millions(sums.clearing.cents)} (unmatched ${millions(sums.clearing.unmatched)})`,
    );
  }

  await fetchAcfr(options);
  const acfr = new Map<number, { amount: number; sourceId: string }>();
  for (const [key, thousands] of Object.entries(HOU_ACFR.totalExpendituresThousands))
    acfr.set(Number(key), { amount: thousands * 1000, sourceId: ACFR_SOURCE });
  sources.push(
    sourceFromManifest(options.manifest, acfrRelPath(), {
      id: ACFR_SOURCE,
      name: "City of Houston, Annual Comprehensive Financial Report",
      dataset: `FY2025 ACFR, Statistical Section, "Changes in Fund Balances in Governmental Funds, Last Ten Fiscal Years", Total expenditures, FY2016-FY2025 (PDF pages ${acfrPage(2016)}-${acfrPage(2025)}, printed pages 260-261), in thousands: ${Object.entries(
        HOU_ACFR.totalExpendituresThousands,
      )
        .map(([fy, t]) => `FY${fy} $${t.toLocaleString("en-US")}`)
        .join(", ")}`,
      url: HOU_ACFR.url,
      coversYear: 2025,
      terms: "Public record (City of Houston, Office of the City Controller)",
    }),
  );

  const censusExplanation = CENSUS_JUSTIFICATION;
  const census = censusStateSpending(REPO_ROOT, HOU.placeId, "city_government");
  reconciliation.push(
    ...ratioChecks("census_ratio", years, census, {
      low: CENSUS_BAND.min,
      high: CENSUS_BAND.max,
      maxDrift: 0.2,
      explanation: censusExplanation,
    }),
    ...ratioChecks("state_ledger_ratio", years, acfr, {
      low: 1.2,
      high: 1.7,
      maxDrift: 0.2,
      explanation:
        "Expected gap: the checkbook holds the water and sewer system's, the airports' and the convention facilities' payments (enterprise funds, outside the governmental funds), and their revenue-bond principal and interest; the governmental funds' expenditures hold City payroll, which is not in the checkbook.",
      explainedYears: {
        2018: "FY2018: the City issued $1,005 million of Pension Obligation Bonds on December 22, 2017, to fund part of the police and municipal pension systems' unfunded liability ($750 million and $250 million, FY2018 CAFR, notes on long-term debt and pensions); the governmental funds' FY2018 expenditures include the contribution (public safety $2,249 million against $1,502 million in FY2019, retiree benefits $167 million against $11 million), and the checkbook does not (its pension contributions stay at their usual $0.5 billion). Otherwise the gap is the usual one: enterprise-fund payments in the checkbook, payroll outside it.",
      },
    }),
  );

  const file: CheckbookFile = {
    schemaVersion: 1,
    placeId: HOU.placeId,
    state: HOU.state,
    name: HOU.name,
    fiscalYearStartMonth: HOU.fiscalYearStartMonth,
    basis: `Every line of the City of Houston's Checkbook CSVs on data.houstontx.gov (dataset checkbook), one file per fiscal year, FY${HOU.firstYear}-FY${HOU.lastYear}.`,
    coverage: {
      firstYear: HOU.firstYear,
      lastYear: HOU.lastYear,
      latestCompleteYear: HOU.lastYear,
      missingYears: HOU_MISSING_YEARS,
      scope: {
        includes: [
          "Payments City departments make to vendors, contractors, grantees and others, as published in the Checkbook dataset, by the fiscal year of the file (July to June), from FY2018 (July 2017).",
          "Enterprise funds: the water and sewer system (Houston Public Works), the Houston Airport System and the convention and entertainment facilities, with their construction contracts and revenue-bond principal and interest.",
          "Contributions to the City's three pension systems, payroll deductions passed on to banks, insurers and unions, and employee health plan claims and premiums.",
          "Payments to tax increment reinvestment zones, school districts, municipal utility districts and other public bodies, and refunds of fees and water bills.",
        ],
        excludes: [
          "Net pay to City employees: payroll is not in the Checkbook dataset (only the amounts withheld from pay and passed on, and benefit contributions, are).",
          "Fiscal years before FY2018: the portal says it holds checkbook information from 2018 to the present.",
          "FY2027 (July 2026 to June 2027), still in progress.",
          "Payee names the City does not publish: lines recorded as '*' and under its one-time vendor labels are shown as not itemized.",
          "Names of people paid refunds, garnishments, reimbursements, settlements and small contracts: they are counted only as payments to individuals.",
        ],
      },
      censusRatioBand: {
        min: CENSUS_BAND.min,
        max: CENSUS_BAND.max,
        justification: `${CENSUS_JUSTIFICATION} This is the band set in pipeline/checkbooks/houston/run.ts.`,
      },
    },
    years,
    redactionLog: { rules: PRIVACY_RULES, years: redactions },
    reconciliation,
    notes: [
      "The City's fiscal year runs July to June and is named for the year it ends: FY2025 is July 2024 to June 2025. Each year is one file of the Checkbook dataset; every line's Clearing Date falls in that year.",
      "Each line is a line of a payment document: the invoice lines it paid, with the City's GL account. Vendor-account lines (GL 211010 and 101061) net against the invoice lines they belong to (retainage withheld, or the part of an invoice paid before), so the lines of a year add up to what was paid. For the department and category figures they are folded into their invoice's expense lines in proportion.",
      "Net pay to employees is not in the Checkbook dataset; the amounts withheld from pay and passed on (taxes, deferred compensation, insurance, union dues), pension contributions and health plan claims are, under their payable accounts.",
      "Payments to tax increment reinvestment zones and their redevelopment authorities, and to school districts, are recorded by the Mayor's Office under the account Management Consulting Services; they are counted as aid to local governments and aid to schools.",
      "The City publishes some lines with the payee '*' (mostly Houston Police Department purchases of technology, wireless service and vehicle leases) and others under collective one-time vendor labels; both are shown as not itemized.",
      "People are listed by name as payees in the City's data (refunds, garnishments, reimbursements and settlements); they are counted only in payments to individuals.",
      "The name detector reads 'Houston' as a given name, so some organizations whose names hold it are counted with payments to individuals. The largest is the Houston Waterworks Team, paid for engineering services by Houston Public Works: about $60 million in FY2018, $92 million in FY2019, $293 million in FY2020, $460 million in FY2021, $297 million in FY2022, $248 million in FY2023, $170 million in FY2024, $55 million in FY2025 and $30 million in FY2026. Public bodies are read the same way and counted there too: nine tax increment zones' redevelopment authorities (among them Upper Kirby, Southwest Houston, Lake Houston, and the Fourth, Fifth and Old Sixth Ward authorities), Humble ISD, Weston MUD and the Harris-Galveston Subsidence District, $16-127 million a year; their payments are still counted as aid to local governments and schools in the categories. Changes to the shared detector are requested (docs/checkbooks-requests.md).",
      "Amounts are dollars and cents, summed exactly; negative lines are netted.",
    ],
  };
  await writeOutputs(HOU.code, file, sources, options.manifest);
  const failed = reconciliation.filter((r) => r.status === "fail");
  console.log(
    `Wrote data/checkbooks/${HOU.placeId}.json: ${years.length} years, ${failed.length} failed checks`,
  );
  if (process.argv.includes("--rules")) {
    // Console only: dollars by rule and code, to check the mapping by hand.
    for (const y of years)
      if (Array.isArray(y.byCategory))
        for (const cat of y.byCategory)
          for (const s of cat.stateCategories)
            console.log(
              `FY${y.fiscalYear}\t${cat.category}\t${s.rule}\t${s.code}\t${s.name}\t${s.amount}`,
            );
  }
}

const CENSUS_BAND = { min: 0.8, max: 1.3 } as const;
const CENSUS_JUSTIFICATION =
  "Census city-government general expenditure counts City payroll, which is not in the checkbook; the checkbook holds what Census leaves out of general expenditure or counts as pay: the water and sewer utility, debt principal and short-term note repayments, payroll withholdings passed on, and refunds. The two roughly offset. Observed FY2018-FY2023: 1.09-1.21; FY2024: 0.95, the year Census's fire spending rose from $0.51 billion to $1.20 billion while checkbook payments rose 1%. The drift allowed from the usual ratio is 0.2 for that year.";

if (import.meta.url === `file://${process.argv[1]}`) await main();
