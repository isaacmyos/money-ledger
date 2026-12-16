// Kansas City checkbook: npx tsx pipeline/checkbooks/kansascity/run.ts [--offline] [--review] [--rules]
// Reads the City's yearly Vendor Payments datasets (data.kcmo.org) for FY2017 to the latest
// complete fiscal year (May to April), summed on the portal, takes each payment's check total,
// checks each year against the check totals read by a separate query and against Census
// city-government general expenditure, and writes data/checkbooks/2938000.json. Field meanings
// are in config.ts.
//
// How a payment's amount is spread over its lines. The total of a year is the sum of its
// payments' check totals. A payment's lines (fund, cost center, account) carry their own amounts;
// when they add up to the check total (about 98% of payments) they are used as published. When
// they do not, the difference is spread over the payment's lines in proportion to the size of
// each line's amount (or, when every line is $0, to its number of rows), so the lines add up to
// the check. A payment whose check total is $0 adds nothing, whatever its lines say (they are
// accounting entries that net to zero, such as construction paid from bond money held by a
// trustee, or credits to revenue accounts).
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
import { millions } from "../lib/format.ts";
import { printHeldForReview, runOptions, saveManifest, writeOutputs } from "../lib/output.ts";
import { buildPayees, classifyPayee } from "../lib/privacy.ts";
import { internalChecks, sourceTotalCheck } from "../lib/reconcile.ts";
import { PRIVACY_RULES } from "../lib/rules-text.ts";
import { sourceFromManifest } from "../lib/sources.ts";
import { KC_CATEGORY_RULES } from "./categories.ts";
import {
  KC,
  KC_DATASETS,
  KC_MISSING_YEARS,
  KC_PRIVACY,
  datasetUrl,
  kcCleanName,
} from "./config.ts";
import {
  datasetSpanDir,
  fetchDatasetSpans,
  fetchSlice,
  politeFetch,
  slicesOf,
  yearDir,
  type LedgerRow,
  type SliceData,
} from "./fetch.ts";

/** Largest share of a year's dollars allowed to fall to the "unmapped" rule. */
const MAX_UNMAPPED_SHARE = 0.001;

export const paymentsSourceId = (fy: number) => `kansascity-vendor-payments-fy${fy}`;
export const SPANS_SOURCE_ID = "kansascity-vendor-payments-datasets";

/** The label for lines published without a cost center. */
export const NO_COST_CENTER = "Cost center not recorded";

export const agencyName = (raw: string): string => {
  const name = raw.replace(/\s+/g, " ").trim();
  return name === "" ? NO_COST_CENTER : name;
};

/** What a payee is, for the category rules only: person, government, organization or unknown. */
export function payeeKind(raw: string): string {
  const cls = classifyPayee(kcCleanName(raw), [], KC_PRIVACY);
  if (cls.bucket === "individual") return "person";
  if (cls.bucket === "candidate")
    return cls.kind === "government" ? "government" : cls.verified ? "organization" : "unknown";
  return "unknown";
}

/**
 * A payment's check total from the values its rows carry. From 2020 a few rows of about 1% of
 * payments carry two to six times the check (a repeated join); where a payment's lines add up to
 * one of its values, it is always the smallest. So the check total is the value smallest in size
 * (the lower one when two are equally large).
 */
export function checkTotal(values: readonly number[]): number {
  if (values.length === 0) throw new Error("A payment with no check total");
  return values.reduce((best, v) =>
    Math.abs(v) < Math.abs(best) || (Math.abs(v) === Math.abs(best) && v < best) ? v : best,
  );
}

/**
 * Spread `residual` cents over rows in proportion to `weights` (non-negative), in whole cents that
 * add up exactly: each row gets the floor of its share and the cents left go to the largest
 * remainders. BigInt keeps the products exact.
 */
export function spread(residual: number, weights: readonly number[]): number[] {
  const total = weights.reduce((a, b) => a + b, 0);
  if (total <= 0) throw new Error("spread: no weight");
  const sign = residual < 0 ? -1n : 1n;
  const r = BigInt(Math.abs(residual));
  const w = weights.map((x) => BigInt(x));
  const t = BigInt(total);
  const base = w.map((x) => (r * x) / t);
  let left = r - base.reduce((a, b) => a + b, 0n);
  const order = w
    .map((x, i) => ({ i, rem: (r * x) % t }))
    .sort((a, b) => (b.rem > a.rem ? 1 : b.rem < a.rem ? -1 : a.i - b.i));
  for (const { i } of order) {
    if (left === 0n) break;
    base[i]! += 1n;
    left -= 1n;
  }
  return base.map((x) => Number(x * sign));
}

/** The amounts of one payment's lines after spreading the difference from its check total. */
export function allocate(
  check: number,
  lines: readonly { cents: number; rows: number }[],
): number[] {
  if (check === 0) return lines.map(() => 0);
  const sum = lines.reduce((s, l) => s + l.cents, 0);
  const residual = check - sum;
  if (residual === 0) return lines.map((l) => l.cents);
  const byAmount = lines.map((l) => Math.abs(l.cents));
  const weights = byAmount.some((x) => x > 0) ? byAmount : lines.map((l) => l.rows);
  const extra = spread(residual, weights);
  return lines.map((l, i) => l.cents + extra[i]!);
}

interface Payment {
  paymentNo: string;
  date: string;
  method: string;
  vendor: string;
  check: number;
  lines: LedgerRow[];
}

/** The payments of one slice, from the ledger query. */
export function paymentsOf(d: SliceData): Payment[] {
  const byNo = new Map<string, LedgerRow[]>();
  for (const r of d.ledger) {
    const list = byNo.get(r.paymentNo);
    if (list) list.push(r);
    else byNo.set(r.paymentNo, [r]);
  }
  const out: Payment[] = [];
  for (const [paymentNo, rows] of byNo) {
    const first = rows[0]!;
    if (rows.some((r) => r.vendor !== first.vendor || r.date !== first.date))
      throw new Error(`Payment ${paymentNo} has more than one payee or date`);
    out.push({
      paymentNo,
      date: first.date,
      method: first.method,
      vendor: first.vendor,
      check: checkTotal(rows.map((r) => r.checkCents)),
      lines: rows,
    });
  }
  return out;
}

const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

/** "2024-10-01" → "October 1, 2024": dates a reader sees are written in words. */
export function dateInWords(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!m) throw new Error(`Not an ISO date: ${iso}`);
  return `${MONTHS[Number(m[2]) - 1]} ${Number(m[3])}, ${m[1]}`;
}

const count = (n: number) => n.toLocaleString("en-US");

interface Built {
  year: CheckbookYear;
  redaction: ReturnType<typeof assembleYear>["redaction"];
  /** The year's total from the checks query, read separately from the ledger. */
  checksCents: number;
}

function buildYear(fy: number, slices: SliceData[]): Built {
  let totalCents = 0;
  let checksCents = 0;
  let lineCents = 0;
  let rows = 0;
  let paymentCount = 0;
  let adjusted = 0;
  let adjustedCents = 0;
  let zeroChecks = 0;
  let zeroChecksPositiveLines = 0;
  let first = "";
  let last = "";
  const byMethod = new Map<string, number>();
  const agencies: AgencyInput[] = [];
  const categories: CategoryInput[] = [];
  const payeeCents = new Map<string, number>();
  // Who each department paid, for the payee ledger.
  const pairs: { name: string; cents: number; agency: string }[] = [];
  const monthCents = new Map<string, number>();
  const kinds = new Map<string, string>();
  const kindOf = (payee: string) => {
    let k = kinds.get(payee);
    if (k === undefined) kinds.set(payee, (k = payeeKind(payee)));
    return k;
  };

  for (const d of slices) {
    const s = d.slice;
    const tag = `FY${fy} ${s.part} (${s.dataset.id})`;
    // Every query covers the same rows.
    const ledgerRows = d.ledger.reduce((a, r) => a + r.lines, 0);
    const checkRows = d.checks.reduce((a, r) => a + r.lines, 0);
    const ledgerLines = d.ledger.reduce((a, r) => a + r.lineCents, 0);
    if (ledgerRows !== d.span.lines || checkRows !== d.span.lines)
      throw new Error(
        `${tag}: ${ledgerRows} ledger rows, ${checkRows} check rows, ${d.span.lines} in all`,
      );
    if (ledgerLines !== d.span.lineCents)
      throw new Error(
        `${tag}: ledger lines sum to ${ledgerLines} cents, the dataset ${d.span.lineCents}`,
      );
    if (d.span.first < s.from.slice(0, 10) || d.span.last >= s.to.slice(0, 10))
      throw new Error(`${tag}: dates ${d.span.first} to ${d.span.last} outside the slice`);

    // The check totals, read by the separate checks query.
    const checkValues = new Map<string, number[]>();
    for (const c of d.checks) {
      const list = checkValues.get(c.paymentNo);
      if (list) list.push(c.checkCents);
      else checkValues.set(c.paymentNo, [c.checkCents]);
    }
    if (checkValues.size !== d.span.payments)
      throw new Error(
        `${tag}: ${checkValues.size} payments in the checks query, ${d.span.payments} in all`,
      );
    for (const values of checkValues.values()) checksCents += checkTotal(values);

    const payments = paymentsOf(d);
    if (payments.length !== d.span.payments)
      throw new Error(
        `${tag}: ${payments.length} payments in the ledger, ${d.span.payments} in all`,
      );
    rows += ledgerRows;
    lineCents += ledgerLines;
    paymentCount += payments.length;
    if (first === "" || d.span.first < first) first = d.span.first;
    if (d.span.last > last) last = d.span.last;

    for (const p of payments) {
      totalCents += p.check;
      const sum = p.lines.reduce((a, l) => a + l.lineCents, 0);
      if (p.check === 0 && p.lines.some((l) => l.lineCents !== 0)) {
        zeroChecks++;
        zeroChecksPositiveLines += p.lines
          .filter((l) => l.lineCents > 0)
          .reduce((a, l) => a + l.lineCents, 0);
      } else if (sum !== p.check) {
        adjusted++;
        adjustedCents += p.check - sum;
      }
      byMethod.set(p.method, (byMethod.get(p.method) ?? 0) + p.check);
      payeeCents.set(p.vendor, (payeeCents.get(p.vendor) ?? 0) + p.check);
      const month = p.date.slice(0, 7);
      monthCents.set(month, (monthCents.get(month) ?? 0) + p.check);
      const amounts = allocate(
        p.check,
        p.lines.map((l) => ({ cents: l.lineCents, rows: l.lines })),
      );
      p.lines.forEach((l, i) => {
        const cents = amounts[i]!;
        agencies.push({
          name: l.deptName === "" ? NO_COST_CENTER : l.deptName,
          cents,
          count: l.lines,
        });
        pairs.push({
          name: p.vendor,
          cents,
          agency: l.deptName === "" ? NO_COST_CENTER : l.deptName,
        });
        const mapped = mapCategory(KC_CATEGORY_RULES, {
          code: l.account,
          name: l.accountName,
          agency: agencyName(l.deptName),
          program: kcCleanName(p.vendor),
          payeeType: kindOf(p.vendor),
        });
        categories.push({
          code: l.account,
          name: l.accountName,
          ...mapped,
          cents,
          payee: kcCleanName(p.vendor),
          agency: l.deptName === "" ? NO_COST_CENTER : l.deptName,
        });
      });
    }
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
    [...payeeCents].map(([name, cents]) => ({ name, cents, stateType: null })),
    totalCents,
    KC_PRIVACY,
    KC.topPayees,
    (spelling) => kcCleanName(spelling),
    pairs,
  );
  printHeldForReview(fy, payees.heldForReview);

  const [early, late] = slices;
  const receipt = (query: string, note?: string) => ({
    sourceId: paymentsSourceId(fy),
    query: query,
    ...(note ? { note } : {}),
  });
  const methodText = [...byMethod]
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([m, c]) => `${METHOD_NAMES[m] ?? m} ${millions(c)}`)
    .join(", ");
  const notes: string[] = [
    `${count(paymentCount)} payments on ${count(rows)} published rows, paid from ${dateInWords(first)} to ${dateInWords(last)}: May to December from the ${early!.slice.dataset.calendarYear} dataset (${early!.slice.dataset.id}) and January to April from the ${late!.slice.dataset.calendarYear} dataset (${late!.slice.dataset.id}). Agency counts are rows.`,
    `By how they were paid: ${methodText}.`,
    `The total is the sum of each payment's check total. The rows' own amounts add up to ${millions(lineCents)}; for ${count(adjusted)} payments whose rows do not add up to the check (${millions(adjustedCents)} in all, mostly the City's contributions to its retirement systems and payments to the Tax Increment Financing Commission), the difference is spread over the payment's rows in proportion to their amounts.`,
    `${count(zeroChecks)} payments carry a check total of $0 while their rows do not (rows that net to zero, such as construction paid from bond money held by a trustee and offset against the trustee's cash, with ${millions(zeroChecksPositiveLines)} of positive rows): they add nothing to any figure.`,
  ];
  const ledgerReceipt = `${early!.receipts.ledger} and ${late!.receipts.ledger}`;
  const { year, redaction } = assembleYear({
    fiscalYear: fy,
    startMonth: KC.fiscalYearStartMonth,
    kind: "City",
    complete: fy <= KC.lastYear,
    precision: 1,
    totalCents,
    paymentCount,
    agencies,
    agencyName,
    categories,
    payees,
    monthly: [...monthCents].map(([month, cents]) => ({ month, cents })),
    receipts: {
      total: receipt(
        `${early!.receipts.checks} and ${late!.receipts.checks}`,
        "Summed by payment and check total; each payment counts once, at its check total (the smallest of the values its rows carry).",
      ),
      byAgency: receipt(
        ledgerReceipt,
        "Summed by payment, fund, cost center (deptid_descr) and account; a payment's rows are brought to its check total as pipeline/checkbooks/kansascity/run.ts describes.",
      ),
      byCategory: receipt(
        ledgerReceipt,
        "Accounts (account and account_descr) are mapped by the rules in pipeline/checkbooks/kansascity/categories.ts; pass-through money and contributions are split by payee.",
      ),
      payees: receipt(ledgerReceipt, "Each payment's check total, summed by vendor_name."),
      monthly: receipt(
        ledgerReceipt,
        "Each payment's check total, summed by the month of payment_date.",
      ),
    },
    notes,
  });
  return { year, redaction, checksCents };
}

const METHOD_NAMES: Readonly<Record<string, string>> = {
  ACH: "electronic transfer (ACH)",
  CHK: "check",
  WIR: "wire",
};

async function main(): Promise<void> {
  checkRules(KC_CATEGORY_RULES);
  const options = runOptions(KC.code);
  options.fetchImpl = politeFetch(KC.crawlDelayMs);
  // Keep the crawl delay from any request made just before this run (robots.txt is read first).
  if (!options.offline) await new Promise((resolve) => setTimeout(resolve, KC.crawlDelayMs));
  const years: CheckbookYear[] = [];
  const redactions: ReturnType<typeof assembleYear>["redaction"][] = [];
  const reconciliation: CheckbookReconciliation[] = [];
  const sources: Source[] = [];

  // Each dataset holds only its own calendar year.
  const spans = await fetchDatasetSpans(options);
  for (const s of spans)
    if (
      !s.first.startsWith(String(s.dataset.calendarYear)) ||
      !s.last.startsWith(String(s.dataset.calendarYear))
    )
      throw new Error(`${s.dataset.id}: payments from ${s.first} to ${s.last}`);
  sources.push(
    sourceFromManifest(options.manifest, `${datasetSpanDir}/`, {
      id: SPANS_SOURCE_ID,
      name: "City of Kansas City, Missouri, Vendor Payments",
      dataset: `Vendor Payments Calendar Year 2016-2026 (data.kcmo.org ${KC_DATASETS.map((d) => d.id).join(", ")}): each dataset's row count and first and last payment dates, ${spans.map((s) => `${s.dataset.calendarYear} ${count(s.lines)} rows`).join(", ")}`,
      url: `https://${KC.domain}/browse?q=vendor+payments`,
      coversYear: KC.lastYear,
      terms: KC.terms,
    }),
  );
  if (!options.offline) await saveManifest(KC.code, options.manifest);

  for (let fy = KC.firstYear; fy <= KC.lastYear; fy++) {
    const slices: SliceData[] = [];
    for (const s of slicesOf(fy)) slices.push(await fetchSlice(options, fy, s));
    if (!options.offline) await saveManifest(KC.code, options.manifest);
    const built = buildYear(fy, slices);
    years.push(built.year);
    redactions.push(built.redaction);
    reconciliation.push(...internalChecks(built.year, paymentsSourceId(fy)));
    const check = sourceTotalCheck(
      built.year,
      centsToDollars(built.checksCents),
      paymentsSourceId(fy),
    );
    reconciliation.push({
      ...check,
      note: `${check.note} The check totals read by a separate query (each payment and the check totals its rows carry; the same payments and rows as the ledger query): ${slices.map((d) => d.receipts.checks).join(" and ")}`,
    });
    const [early, late] = slices;
    sources.push(
      sourceFromManifest(options.manifest, `${yearDir(fy)}/`, {
        id: paymentsSourceId(fy),
        name: "City of Kansas City, Missouri, Vendor Payments",
        dataset: `Vendor Payments Calendar Year ${early!.slice.dataset.calendarYear} (data.kcmo.org ${early!.slice.dataset.id}), payments of May to December, and Calendar Year ${late!.slice.dataset.calendarYear} (${late!.slice.dataset.id}), payments of January to April: summed on the portal by payment, fund, cost center, account and check total, by payment and check total, and in all (SoQL queries; the receipts give each URL)`,
        url: datasetUrl(late!.slice.dataset.id),
        coversYear: fy,
        terms: KC.terms,
      }),
    );
    console.log(
      `FY${fy}: $${built.year.total.toLocaleString("en-US")} from ${count(built.year.paymentCount ?? 0)} payments`,
    );
  }

  reconciliation.push(
    ...cityRatioChecks(KC.placeId, years, {
      census: {
        ...CENSUS_BAND,
        maxDrift: 0.15,
        explanation: CENSUS_JUSTIFICATION,
        explainedYears: CENSUS_EXPLAINED,
      },
    }),
  );

  const file: CheckbookFile = {
    schemaVersion: 1,
    placeId: KC.placeId,
    state: KC.state,
    name: KC.name,
    fiscalYearStartMonth: KC.fiscalYearStartMonth,
    basis: `The City of Kansas City, Missouri's Vendor Payments Calendar Year datasets on data.kcmo.org (2016-2026), every payment of fiscal years FY${KC.firstYear}-FY${KC.lastYear} (May to April), summed on the portal.`,
    agencyUnit: KC_AGENCY_UNIT,
    coverage: {
      firstYear: KC.firstYear,
      lastYear: KC.lastYear,
      latestCompleteYear: KC.lastYear,
      missingYears: KC_MISSING_YEARS,
      scope: {
        includes: [
          "Checks, electronic (ACH) payments and wires to payees recorded in the City's Vendor Payments datasets, which the Finance Department publishes under Ordinance 970032, by the City's fiscal year (May to April), from FY2017 (May 2016).",
          "Enterprise departments: Aviation (Kansas City International Airport), Water Services, and the convention and parking facilities, with their construction and equipment.",
          "Payroll withholdings and contributions sent on: federal and state income tax, FICA, deferred compensation, insurance withholdings, and the City's and employees' contributions to its retirement systems.",
          "Debt service paid to bond trustees and paying agents, lease-purchase payments, and money sent to trustees and escrow agents.",
          "Pass-through money and contracts with outside agencies: the Kansas City Area Transportation Authority, Truman Medical Centers (University Health), the Convention and Visitors Bureau, the Streetcar Authority, the Tax Increment Financing Commission and nonprofits.",
        ],
        excludes: [
          "Net pay to City employees: the datasets list payments to payees, and wages appear only as amounts sent to banks, tax authorities and plans.",
          "Spending paid directly by bond trustees, such as most construction of the new airport terminal: the City records those payments with a check total of $0, so they add nothing here.",
          "Fiscal years before FY2017 (the datasets start in January 2016) and FY2027, still in progress.",
          "Names of people paid refunds, reimbursements, settlements and small contracts: they are counted only as payments to individuals.",
        ],
      },
      censusRatioBand: {
        min: CENSUS_BAND.min,
        max: CENSUS_BAND.max,
        justification: `${CENSUS_JUSTIFICATION} This is the band set in pipeline/checkbooks/kansascity/run.ts.`,
      },
    },
    years,
    redactionLog: { rules: PRIVACY_RULES, years: redactions },
    reconciliation,
    notes: KC_NOTES,
  };
  await writeOutputs(KC.code, file, sources, options.manifest);
  const failed = reconciliation.filter((r) => r.status === "fail");
  console.log(
    `Wrote data/checkbooks/${KC.placeId}.json: ${years.length} years, ${failed.length} failed checks`,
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

const CENSUS_BAND = { min: 0.65, max: 1.1 } as const;
const CENSUS_JUSTIFICATION =
  "Census city-government general expenditure counts City payroll, whose net pay is not in the vendor payments, and construction paid directly by bond trustees (recorded here at $0); the checkbook holds what general expenditure leaves out: Water Services' and Aviation's payments, debt principal, payroll withholdings sent on and the City's pension contributions. Net pay and trustee-paid construction are the larger, so the checkbook sits below Census.";

/** Census years whose ratio is known to move for a reason on the Census side. */
const CENSUS_EXPLAINED: Readonly<Record<number, string>> = {
  2021: "Construction of the new airport terminal paid from bond money held by trustees, which the City records at a check total of $0 and Census counts, peaked this year: $455.6 million of construction rows sit in $0 payments in FY2021, against $16.6 million in FY2019 and $54.4 million in FY2024. With them the ratio would be 0.93, near the usual level.",
};

/** The datasets' deptid_descr is a cost center, not a department; the pages say so (UX review 2, L1). */
const KC_AGENCY_UNIT = {
  one: "cost center",
  many: "cost centers",
  why: "The City's file names a cost center for each payment, not a department: a division, program, grant or account group such as 'Snow And Ice Removal', 'City Council In Dist 1' or 'Finance Revenues'. It doesn't say which department each cost center belongs to, so payments are listed by cost center, as the City publishes them.",
};

const KC_NOTES: string[] = [
  "The City's fiscal year runs May 1 to April 30. The City names it for both years (FY2025-26 is May 2025 to April 2026); here it is named for the year it ends, so that year is FY2026.",
  "The City publishes one Vendor Payments dataset per calendar year, so each fiscal year takes May to December from one dataset and January to April from the next, by payment date.",
  "Each row is one voucher line of a payment: the payee, payment number, date and method, the fund, the cost center (deptid_descr) and the account. Agencies here are the City's cost centers as published (divisions and programs such as 'Snow And Ice Removal'), not departments; names cut off at 30 characters are kept as written.",
  "The datasets carry two amounts. Their description says payment_amount is the check total and sum_amount the voucher's amount; that holds for 2016-2019, and from January 2020 the two columns are the other way round. Each year here uses the column that is the same on every row of a payment as the check total.",
  "From 2020, a few rows of about 1% of payments carry two to six times the check total, as if repeated by a join; each payment counts once, at the smallest value its rows carry, which is the value its lines add up to whenever they add up to any.",
  "Payroll itself is not in the datasets: employees' net pay does not appear, but payroll funding, taxes and other withholdings sent to banks, the Treasury, the Missouri Department of Revenue, deferred-compensation plans and the retirement systems do, under payable accounts.",
  "Construction of the new airport terminal by Edgemoor Infrastructure & Real Estate was largely paid from bond money held by trustees: the City records those payments with a check total of $0 and rows that charge construction (about $1.3 billion over FY2019-FY2026) and credit the trustee's cash, so they add nothing here. Cash sent to trustees and escrow agents is counted as debt payments.",
  "Payments to the Tax Increment Financing Commission (most recorded under 'Wages-Reg Full Time Employees' with rows of $0) are counted as transfers between government accounts: the Commission is a public body created by the City that passes tax increment on to TIF projects.",
  "People are listed by name as payees in the City's data (refunds, reimbursements, settlements, small contractors); they are counted only in payments to individuals. The detector errs toward privacy: some organizations whose names read as a person's, such as car dealers, landfills, builders and law firms named for people or places, are counted there too.",
  "No check against the City's Annual Comprehensive Financial Report is made: the City publishes its reports on www.kcmo.gov, which answers this project's automated requests with an Akamai bot block (HTTP 403), so they were not read. The only annual financial report on data.kcmo.org (ct7u-gwmh, read on December 14, 2026) is the Aviation Department's, for one enterprise fund, not the City's.",
  "Amounts are dollars and cents, summed exactly on the portal; negative rows (credits) are netted.",
];

if (import.meta.url === `file://${process.argv[1]}`) await main();
