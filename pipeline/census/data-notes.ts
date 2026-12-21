// Notes from the anomaly review (docs/data-anomalies.md), shown with the records. Census's numbers
// are never changed: where Census coded or estimated something oddly, or a real event would puzzle
// a reader of a trend chart, the record says so in a short note.
//
// Two kinds:
// - Series notes, worked out from a place's own records and raw Census items in every survey year
//   (both pipelines call annotateSeries after building a place's records): Census's 2022 changes
//   (conduit debt, payments to other governments by purpose, financial administration), debt that
//   Census estimated for a city that didn't report it, and federal COVID-19 relief in federal aid.
// - Case notes for particular records, checked against the raw items and, where named, the
//   government's audited report (anomaly-findings.ts has the evidence).
import {
  SPENDING_FUNCTIONS,
  type FinanceRecord,
  type Scope,
  type SpendingFunction,
} from "../../schema/types.ts";
import { SPENDING_FIELDS } from "../cities/mapping.ts";
import { isLargeChange } from "./anomalies.ts";
import { FINDINGS, matches } from "./anomaly-findings.ts";
import { SPENDING_MAPPING } from "./mapping.ts";
import { itemAt, must } from "../../shared/must.ts";

/** One raw Census item: thousands of dollars, and Census's flag for city items ("I" imputed) or "". */
export interface RawItem {
  amount: number;
  flag: string;
}

/** A record with the raw Census items behind it. */
export interface SeriesEntry {
  record: FinanceRecord;
  /** Census survey year (equal to fiscalYear for states). */
  surveyYear: number;
  /** The record's raw items by Census code; empty where they aren't known. */
  items: ReadonlyMap<string, RawItem>;
}

/** A state's records in one scope, oldest first; a state's survey year is its fiscal year. */
export function stateSeries(
  records: readonly FinanceRecord[],
  itemsOf: (year: number) => ReadonlyMap<string, number> | undefined,
): SeriesEntry[] {
  return [...records]
    .sort((a, b) => a.fiscalYear - b.fiscalYear)
    .map((record) => ({
      record,
      surveyYear: record.fiscalYear,
      items: new Map(
        [...(itemsOf(record.fiscalYear) ?? [])].map(([code, amount]) => [
          code,
          { amount, flag: "" },
        ]),
      ),
    }));
}

/** An item's amount in dollars (Census publishes thousands); 0 if the record doesn't have it. */
const dollarsOf = (e: SeriesEntry, code: string): number => (e.items.get(code)?.amount ?? 0) * 1000;

export const CONDUIT_DEBT_SHARE = 0.1;

const billions = (dollars: number) =>
  dollars >= 1e9
    ? `$${(dollars / 1e9).toFixed(2)} billion`
    : `$${(dollars / 1e6).toFixed(1)} million`;

/**
 * Census's 2022 survey dropped its item for debt issued for private borrowers (44T, conduit bonds).
 * For many governments the debt left the record; for others Census's 2022 long-term debt (49U)
 * appears to include it: 49U rose by about the old 44T more than the year's borrowing (29U) less
 * repayment (39U) explains (West Virginia, North Carolina, Oregon: all of it). The note says which,
 * with the fiscal years, so it reads the same on the record after (QA states-c 1 and 2).
 */
export function conduitDebtNote(
  privatePurposeDollars: number,
  debtDollars: number,
  keptDollars = 0,
  years: { before: number; after: number } | null = null,
): string {
  const at = years === null ? "In the year before" : `At the end of fiscal ${years.before}`;
  const from = years === null ? "from this year" : `in fiscal ${years.after}`;
  const share = privatePurposeDollars > 0 ? keptDollars / privatePurposeDollars : 0;
  const was = `${at}, ${billions(privatePurposeDollars)} of this government's ${billions(debtDollars)} of debt was such debt`;
  if (share < 0.25)
    return `Census stopped counting debt issued for private borrowers (conduit bonds, which the borrowers repay) in its 2022 survey. ${was}, so debt drops ${from} for that reason alone.`;
  if (share >= 0.75)
    return `Census stopped listing debt issued for private borrowers (conduit bonds, which the borrowers repay) separately in its 2022 survey. ${was}, and Census appears to have kept it in this government's long-term debt ${from}: long-term debt rose about ${billions(keptDollars)} more than that year's borrowing less repayment. So debt doesn't drop for that reason here, as it does for many other governments, and this government's debt still includes such bonds.`;
  return `Census stopped listing debt issued for private borrowers (conduit bonds, which the borrowers repay) separately in its 2022 survey. ${was}; about ${billions(keptDollars)} of it appears to stay in long-term debt ${from} and about ${billions(privatePurposeDollars - keptDollars)} is left out, so debt drops by about that much for that reason.`;
}

export const RELIEF_NOTE =
  "Federal aid includes federal COVID-19 relief (the CARES Act of 2020 and the American Rescue Plan of 2021).";

/** Relief years and the rise in federal aid, over the last pre-2020 record, that earns the note. */
export const RELIEF = {
  years: { state: [2020, 2021, 2022, 2023], city: [2020, 2021, 2022, 2023, 2024] },
  share: 0.25,
  dollars: { state: 50_000_000, city: 10_000_000 },
} as const;

/** Census's first survey with its new item codes (a Census of Governments year). */
export const CODES_2022 = 2022;

// Financial administration (E23). In Census's 2022 survey it jumps for many governments at once and
// stays up (New York City $0.57 billion to $10.12 billion, the states' total from $31.7 billion to
// $57.4 billion), and Census's own published total for all state and local governments rises from
// $59.3 billion to $98.6 billion (GS00LOCALFIN line LF0180, 2021 and 2022; $98.1 billion and
// $101.0 billion in 2023-2024). It is not relief that ends; Census hasn't said what changed.
/** E23's share of the rise in government administration, and the share of E23's rise every later
 *  record keeps, for the note. */
export const FINANCIAL_ADMINISTRATION_KEPT = 0.5;
const ADMIN_FIELD = "spending.byFunction.government_administration";

export function financialAdministrationNote(
  beforeDollars: number,
  afterDollars: number,
  years: { before: number; after: number },
): string {
  return `Government administration includes financial administration (Census item E23), which goes from ${billions(beforeDollars)} in fiscal ${years.before} to ${billions(afterDollars)} in fiscal ${years.after} and stays near that level in later years. Many governments' financial administration rose at once in Census's 2022 survey and stayed up, and Census's own published total for all state and local governments rose from $59.3 billion to $98.6 billion that year, so this looks like a change in what Census counts as financial administration rather than new spending. Census hasn't said what changed, so years before ${years.after} aren't comparable.`;
}

// Payments to other governments by purpose. Census's 2022 survey dropped the codes that split a
// city's payments to the state (L) and to other local governments (M) by function; from 2022 they
// are all L89 and M89, which count in "other". States lost S67 (Medicare drug payments to the
// federal government, public welfare) and J85. Under 1% of a state's spending everywhere
// (California 0.73%), so in practice only cities get the note.
const DISCONTINUED_BY_PURPOSE = (code: string, kind: "state" | "city"): boolean =>
  kind === "city"
    ? /^[LM]\d\d$/.test(code) && code !== "L89" && code !== "M89"
    : ["S67", "J85"].includes(code);
/** Share of the last pre-2022 record's spending that such payments must reach to earn the note. */
export const BY_PURPOSE_SHARE = 0.01;

const FUNCTION_WORDS: Partial<Record<SpendingFunction, string>> = {
  k12_education: "K-12 education",
  housing_community_development: "housing and community development",
  sewerage_solid_waste: "sewerage and solid waste",
  parks_recreation: "parks and recreation",
};
const functionWords = (f: SpendingFunction) => FUNCTION_WORDS[f] ?? f.replace(/_/g, " ");

function functionOf(code: string, kind: "state" | "city"): SpendingFunction | undefined {
  return SPENDING_FUNCTIONS.find((f) =>
    (kind === "city" ? SPENDING_FIELDS[f] : SPENDING_MAPPING[f]).items.includes(code),
  );
}

export function byPurposeNote(
  kind: "state" | "city",
  surveyYear: number,
  moved: readonly [SpendingFunction, number][],
): string {
  const parts = moved.map(([f, dollars]) => `${functionWords(f)} (${billions(dollars)})`);
  const list =
    parts.length === 1 ? parts[0] : `${parts.slice(0, -1).join(", ")} and ${parts.at(-1)}`;
  return `From its 2022 survey on, Census no longer splits the ${kind}'s payments to other governments by purpose: all of them are counted in "other". In survey ${surveyYear} such payments were counted in ${list}; from 2022 that money counts in "other" instead, which lowers ${parts.length === 1 ? "that function" : "those functions"} and raises "other".`;
}

/** The by-purpose payments in a pre-2022 record that the 2022 codes move into "other", largest first. */
function movedByPurpose(kind: "state" | "city", base: SeriesEntry): [SpendingFunction, number][] {
  const byFunction = new Map<SpendingFunction, number>();
  for (const [code, item] of base.items) {
    if (!DISCONTINUED_BY_PURPOSE(code, kind)) continue;
    const f = functionOf(code, kind);
    if (f === undefined || f === "other") continue;
    byFunction.set(f, (byFunction.get(f) ?? 0) + item.amount * 1000);
  }
  return [...byFunction].filter(([, d]) => d > 0).sort((a, b) => b[1] - a[1]);
}

// Debt Census estimated for a city that didn't report it (flag I on 49U). Census carries the debt
// forward: the year's opening debt is the year before's closing debt, minus the last reported
// retirement, with no new borrowing, so the estimate runs down every year (Austin fiscal 2016-2020:
// -$1.04 billion a year) and jumps when the city reports again.
export function estimatedDebtNote(repaidDollars: number | null): string {
  return repaidDollars === null
    ? "Census estimated this year's debt, for want of a survey response from the city, so the change from the year before may come from the estimate rather than from the city's borrowing or repayment."
    : `Census estimated this year's debt, for want of a survey response from the city: the estimate starts from the debt at the end of the year before and subtracts ${billions(repaidDollars)} of debt repaid, with no new borrowing. Estimated debt therefore falls in every estimated year and can jump when the city reports again; the change isn't the city's own borrowing or repayment.`;
}
export const AFTER_ESTIMATED_DEBT_NOTE =
  "Debt changes from the year before partly because the year before was a Census estimate (it had no survey response from the city for its debt that year).";

const isEstimatedDebt = (e: SeriesEntry | undefined) => e?.items.get("49U")?.flag === "I";

/** Whether an estimate is Census's run-off: opening debt carried from the year before, less retirement. */
function isRunOff(e: SeriesEntry, prev: SeriesEntry | undefined): boolean {
  const opening = e.items.get("19U")?.amount;
  const retired = e.items.get("39U")?.amount;
  const closing = e.items.get("49U")?.amount;
  return (
    prev !== undefined &&
    opening !== undefined &&
    retired !== undefined &&
    closing !== undefined &&
    (e.items.get("29U")?.amount ?? 0) === 0 &&
    opening === prev.items.get("49U")?.amount &&
    closing === opening - retired
  );
}

const value = (r: FinanceRecord, get: (r: FinanceRecord) => FinanceRecord["debtOutstanding"]) => {
  const a = get(r);
  return a.kind === "value" ? a.amount : null;
};

/**
 * Add the series notes and case notes to one place's records in one scope, oldest first. A note
 * about a jump between two records goes on the record of the jump and on the one after it: a
 * page whose latest year is the one after still shows the jump in its charts and compares with
 * the jump year in its change line (QA round, December 2026). Such notes name their years.
 */
export function annotateSeries(kind: "state" | "city", series: readonly SeriesEntry[]): void {
  const lastBefore2022 = [...series].reverse().find((e) => e.surveyYear < CODES_2022);
  let carried: string[] = [];
  series.forEach((entry, i) => {
    const r = entry.record;
    const notes: string[] = [...carried];
    const jump: string[] = [];
    const prev = series[i - 1];
    const years =
      prev === undefined ? null : { before: prev.record.fiscalYear, after: r.fiscalYear };
    const first2022 =
      prev !== undefined && entry.surveyYear >= CODES_2022 && prev.surveyYear < CODES_2022;
    if (first2022 && prev.items.has("44T")) {
      const debt = value(prev.record, (x) => x.debtOutstanding);
      const conduit = dollarsOf(prev, "44T");
      if (debt !== null && conduit > 0 && conduit >= CONDUIT_DEBT_SHARE * debt) {
        const expected = dollarsOf(prev, "49U") + dollarsOf(entry, "29U") - dollarsOf(entry, "39U");
        const kept = Math.min(conduit, Math.max(0, dollarsOf(entry, "49U") - expected));
        jump.push(conduitDebtNote(conduit, debt, kept, years));
      }
    }
    if (first2022 && entry.items.has("E23")) {
      const before = dollarsOf(prev, "E23");
      const rise = dollarsOf(entry, "E23") - before;
      const admin0 = value(prev.record, (x) => x.spending.byFunction.government_administration);
      const admin1 = value(r, (x) => x.spending.byFunction.government_administration);
      const later = series.slice(i + 1);
      // The same test as the anomaly rule (anomaly-causes.ts, census-2022-financial-administration):
      // a flagged rise in government administration, at least half of it E23, at least half of
      // that kept in every later record, and no checked finding that explains it otherwise.
      if (
        admin0 !== null &&
        admin1 !== null &&
        admin1 > admin0 &&
        isLargeChange(admin0, admin1, kind) &&
        rise >= FINANCIAL_ADMINISTRATION_KEPT * (admin1 - admin0) &&
        later.length > 0 &&
        later.every((e) => dollarsOf(e, "E23") >= before + FINANCIAL_ADMINISTRATION_KEPT * rise) &&
        !FINDINGS.some((f) =>
          f.match.some((m) =>
            matches(m, {
              placeId: r.placeId,
              scope: r.scope,
              fiscalYear: r.fiscalYear,
              field: ADMIN_FIELD,
            }),
          ),
        )
      ) {
        jump.push(
          financialAdministrationNote(before, before + rise, must(years, "the year before")),
        );
      }
    }
    if (entry.surveyYear >= CODES_2022 && lastBefore2022 !== undefined) {
      const moved = movedByPurpose(kind, lastBefore2022);
      const total = moved.reduce((s, [, d]) => s + d, 0);
      const spending = total > 0 ? value(lastBefore2022.record, (x) => x.spending.total) : null;
      if (spending !== null && total >= BY_PURPOSE_SHARE * spending) {
        notes.push(byPurposeNote(kind, lastBefore2022.surveyYear, moved));
      }
    }
    if (isEstimatedDebt(entry)) {
      notes.push(estimatedDebtNote(isRunOff(entry, prev) ? dollarsOf(entry, "39U") : null));
      r.estimated = ["debtOutstanding"];
    } else if (isEstimatedDebt(prev) && entry.items.has("49U")) {
      notes.push(AFTER_ESTIMATED_DEBT_NOTE);
    }
    if ((RELIEF.years[kind] as readonly number[]).includes(r.fiscalYear)) {
      const base = [...series].reverse().find((e) => e.record.fiscalYear <= 2019);
      const before = base && value(base.record, (x) => x.revenue.bySource.federal_aid);
      const now = value(r, (x) => x.revenue.bySource.federal_aid);
      if (
        before != null &&
        now !== null &&
        now - before > RELIEF.dollars[kind] &&
        now - before > RELIEF.share * before
      ) {
        notes.push(RELIEF_NOTE);
      }
    }
    if (kind === "state") jump.push(...passThroughEntityNotes(series, i));
    notes.push(...caseNotes(r.placeId, r.scope, r.fiscalYear));
    const own = [...jump, ...notes.filter((n) => !jump.includes(n))];
    r.notes.push(...own.filter((n, k) => own.indexOf(n) === k));
    carried = jump;
  });
}

// Elective pass-through entity (PTE) taxes. From tax year 2018 most states let partnerships and
// S corporations pay state income tax for their owners, a response to the federal cap on deducting
// state and local taxes. Census's survey has two income tax items, individual (T40) and corporate
// (T41, "Corporation Net Income Tax" in the 2024 technical documentation), and none for these taxes;
// its documentation doesn't mention them. In each state below T41 jumps in one year, by 45% or more
// and more than T40 moves, and stays up, which is what counting the PTE tax as corporate tax would
// do. Minnesota's own books (Minnesota Management and Budget) show corporate franchise tax of
// $3.19 billion and individual income tax of $16.66 billion for fiscal 2025, against Census's
// $5.88 billion and $13.27 billion for fiscal 2024; the sums are close. So Census appears to count
// these taxes as corporate income tax; Census hasn't said so. docs/data-anomalies.md has the table.
/** State FIPS -> the fiscal year corporate income tax jumps. */
export const PASS_THROUGH_ENTITY_TAX: Readonly<Record<string, number>> = {
  "01": 2022, // Alabama
  "04": 2023, // Arizona
  "06": 2022, // California
  "08": 2023, // Colorado
  "13": 2023, // Georgia
  "16": 2022, // Idaho
  "17": 2022, // Illinois
  "19": 2024, // Iowa
  "20": 2023, // Kansas
  "21": 2024, // Kentucky
  "24": 2022, // Maryland
  "25": 2022, // Massachusetts
  "26": 2022, // Michigan
  "27": 2022, // Minnesota
  "29": 2024, // Missouri
  "31": 2024, // Nebraska
  "34": 2021, // New Jersey
  "36": 2022, // New York
  "44": 2023, // Rhode Island
  "49": 2023, // Utah
  "51": 2023, // Virginia
};

const STATE_NAMES_FOR_PTE: Readonly<Record<string, string>> = {
  "01": "Alabama",
  "04": "Arizona",
  "06": "California",
  "08": "Colorado",
  "13": "Georgia",
  "16": "Idaho",
  "17": "Illinois",
  "19": "Iowa",
  "20": "Kansas",
  "21": "Kentucky",
  "24": "Maryland",
  "25": "Massachusetts",
  "26": "Michigan",
  "27": "Minnesota",
  "29": "Missouri",
  "31": "Nebraska",
  "34": "New Jersey",
  "36": "New York",
  "44": "Rhode Island",
  "49": "Utah",
  "51": "Virginia",
};

const CORPORATE = (r: FinanceRecord) => r.revenue.bySource.corporate_income_tax;
const INDIVIDUAL = (r: FinanceRecord) => r.revenue.bySource.individual_income_tax;

export function passThroughEntityNote(
  state: string,
  years: { before: number; after: number },
  corporate: [number, number],
  individual: [number, number],
): string {
  const moved = individual[1] < individual[0] ? "fell" : "rose";
  return `Corporate income tax from fiscal ${years.after} likely includes ${state}'s elective pass-through entity tax, which partnerships and S corporations may choose to pay for their owners: corporate income tax went from ${billions(corporate[0])} in fiscal ${years.before} to ${billions(corporate[1])} in fiscal ${years.after}, while individual income tax ${moved} from ${billions(individual[0])} to ${billions(individual[1])}. Census's survey has one item for corporate and one for individual income tax and appears to count the entity tax as corporate, so the state's own books may show less corporate and more individual income tax than these figures.`;
}

/** The pass-through entity note for every record from the jump year on, numbers from this scope. */
function passThroughEntityNotes(series: readonly SeriesEntry[], i: number): string[] {
  const r = itemAt(series, i).record;
  const year = PASS_THROUGH_ENTITY_TAX[r.placeId];
  if (year === undefined || r.fiscalYear < year) return [];
  const at = series.findIndex((e) => e.record.fiscalYear === year);
  const before = series[at - 1]?.record;
  const after = series[at]?.record;
  if (before === undefined || after === undefined) return [];
  const c0 = value(before, CORPORATE);
  const c1 = value(after, CORPORATE);
  const i0 = value(before, INDIVIDUAL);
  const i1 = value(after, INDIVIDUAL);
  if (c0 === null || c1 === null || i0 === null || i1 === null) return [];
  return [
    passThroughEntityNote(
      must(STATE_NAMES_FOR_PTE[r.placeId], `STATE_NAMES_FOR_PTE[${r.placeId}]`),
      { before: before.fiscalYear, after: after.fiscalYear },
      [c0, c1],
      [i0, i1],
    ),
  ];
}

interface CaseNote {
  placeId: string;
  /** Default: every scope. */
  scopes?: readonly Scope[];
  fiscalYears: readonly number[];
  note: string;
}

const MINNEAPOLIS_SALES_TAX: [number, string, string][] = [
  [2017, "$55.7 million", "$83.3 million"],
  [2018, "$62.1 million", "$89.8 million"],
  [2019, "$66.3 million", "$89.2 million"],
  [2020, "$69.4 million", "$49.3 million"],
];

/** Fiscal years first to last, inclusive. */
const range = (first: number, last: number): number[] =>
  Array.from({ length: last - first + 1 }, (_, k) => first + k);

const ZERO_FEDERAL_AID = (city: string, years: string, audit: string): string =>
  `Census records no federal aid paid directly to ${city}'s city government in ${years}, though the City's single audits show federal money every year (${audit}). Census's figure leaves out federal money the City receives, or counts it with aid from the state; Census hasn't said which.`;

// Each note names its years, so it reads the same on every record it is attached to; a note about
// a jump is attached to the jump year and the year after (QA round, December 2026). The evidence
// is in anomaly-findings.ts and docs/data-anomalies.md.
export const CASE_NOTES: readonly CaseNote[] = [
  // States.
  {
    placeId: "06",
    fiscalYears: [2023],
    note: "Income tax is low in fiscal 2023 because California postponed its 2023 filing and payment deadline to November 16, 2023 for most taxpayers after winter storms, so payments normally made by June 2023 arrived in fiscal 2024.",
  },
  {
    placeId: "06",
    fiscalYears: [2024],
    note: "Income tax in fiscal 2024 includes payments California postponed from fiscal 2023 to November 16, 2023 after winter storms.",
  },
  {
    placeId: "48",
    scopes: ["state_government"],
    fiscalYears: [2022, 2023, 2024],
    note: "Census's debt for the Texas state government in 2022-2024 doesn't follow from the borrowing Census itself records: it rises $21.1 billion in 2022, falls $11.6 billion in 2023 and rises $16.9 billion in 2024, while long-term debt issued minus debt retired was $2.0 billion, $3.2 billion and $4.3 billion. The cause has not been confirmed with Census.",
  },
  {
    // QA states-c 2: items 49U, 29U and 39U, 2021-2024.
    placeId: "54",
    fiscalYears: [2022, 2023],
    note: "Census records $7.0 billion of new long-term debt issued by West Virginia's state government in fiscal 2022 (item 29U), against $1.0-1.4 billion in other years, on top of keeping its former conduit bonds in long-term debt (see the conduit note), so debt rises from $13.4 billion to $20.0 billion that year. The cause of the large issue hasn't been confirmed with Census.",
  },
  {
    placeId: "54",
    fiscalYears: [2024],
    note: "Debt falls from $20.2 billion to $15.1 billion in fiscal 2024 because Census records $6.7 billion of long-term debt retired that year (item 39U), against $0.3-0.6 billion a year in 2021-2023. The cause hasn't been confirmed with Census.",
  },
  {
    // QA states-a, Alabama row: the 2024 unit file, Townley Water Authority (Census ID
    // 014127218273): 19U, 49U and 61V are 364 (thousand dollars) and 64V is 364,000.
    placeId: "01",
    scopes: ["state_and_local"],
    fiscalYears: [2024],
    note: "Debt rises in fiscal 2024 because Census's estimate of local governments' short-term debt goes from $0.51 billion to $13.06 billion (item 64V). In Census's sample of local governments, the Townley Water Authority reports $364 million of short-term debt at year end, a thousand times its $364,000 at the start of the year and of its long-term debt, which looks like a keying error; Census's estimate counts each sampled government for others like it, so this one figure makes most of the jump. It hasn't been confirmed with Census.",
  },
  {
    // QA states-a, Idaho row: the Kootenai Hospital District (164055189897) is in the 2022 and
    // 2023 unit files (E36 $754.5 million and $828.5 million) and not in the 2024 file or directory.
    placeId: "16",
    scopes: ["state_and_local"],
    fiscalYears: [2024],
    note: "Local hospital spending falls from $1.19 billion in fiscal 2023 to $333 million in fiscal 2024 because the Kootenai Hospital District, $828 million of it in 2023, is no longer in Census's list of local governments for 2024.",
  },
  {
    // QA states-c 11: Washington's capital gains tax, first collected in fiscal 2023 (T40).
    placeId: "53",
    fiscalYears: [2023, 2024],
    note: "Washington has no tax on wages or salaries. Its individual income tax here is its tax on long-term capital gains, collected from fiscal 2023, which Census counts as an individual income tax.",
  },

  // Minneapolis (FAC 2020-12-CENSUS-0000186308 and 2024-12-GSAFAC-0000370997, Schedule 2).
  ...MINNEAPOLIS_SALES_TAX.map(([year, increment, local]): CaseNote => ({
    placeId: "2743000",
    fiscalYears: [year],
    note: `Census's sales tax for Minneapolis in fiscal ${year} (${increment}) equals the City's property tax increment, which Census also counts in property tax. The City's audited local sales, entertainment and lodging taxes were ${local}.`,
  })),
  {
    placeId: "2743000",
    fiscalYears: [2020, 2021],
    note: "Census's property tax for Minneapolis in fiscal 2020 ($427.8 million) is $50.2 million more than the City's audited property tax and tax increment combined ($377.6 million).",
  },
  {
    placeId: "2743000",
    fiscalYears: [2021, 2022],
    note: "Interest paid and interest earnings fall in fiscal 2021 mostly because Census stopped counting the City's conduit bonds, and apparently the interest on them: Census's interest paid drops from $91.6 million to $19.0 million and its interest earnings from $97.0 million to $8.3 million. The City's audited interest on its own debt was $20.6 million in 2020 and $17.5 million in 2021.",
  },
  {
    placeId: "2743000",
    fiscalYears: [2021, 2022, 2023],
    note: "Census's housing and community development spending for Minneapolis from fiscal 2021 includes only construction. The City's audited community planning and economic development expenses were $194.2 million in 2021, $228.5 million in 2022 and $198.4 million in 2023.",
  },
  {
    placeId: "2743000",
    fiscalYears: [2021, 2022],
    note: "Census's charges for fiscal 2021 leave out the City's community development charges ($97.6 million in Census's 2020 figures; $62.5 million in the City's audited 2021 report); they are back in fiscal 2022.",
  },
  {
    placeId: "2743000",
    fiscalYears: [2023],
    note: "Census's interest earnings for Minneapolis in fiscal 2023 ($1.1 million) match only the City's business-type activities; the City's audited governmental activities earned $47.9 million more.",
  },

  // Salt Lake City (FAC 2024-06-GSAFAC-0000357232).
  {
    placeId: "4967000",
    fiscalYears: range(2016, 2023),
    note: "Spending includes construction of the new Salt Lake City International Airport (opened in 2020, final phases through 2024), paid for mostly with airport revenue bonds.",
  },
  {
    placeId: "4967000",
    fiscalYears: [2024],
    note: "Census's estimate for fiscal 2024 leaves out construction: the City's audited report shows $522.6 million paid for airport construction, $231.4 million for sewer construction and $73.4 million of other capital outlay, $827.4 million in all, more than the $704 million of spending shown here.",
  },

  // Huntsville (FAC 2024-09-GSAFAC-0000373984).
  {
    placeId: "0137000",
    fiscalYears: [2022, 2023],
    note: "Census's spending for Huntsville in fiscal 2022 and 2023 is well below the City's audited spending: it counts $90.9 million and $87.1 million of capital outlay where the City's audited reports show $157.3 million and $196.1 million, and none of the City's payments to Huntsville City Schools ($33.9 million and $36.6 million). That is why revenue is so far above spending.",
  },
  {
    placeId: "0137000",
    fiscalYears: [2023],
    note: "Census's fiscal 2023 tax figures for Huntsville repeat fiscal 2022's: sales tax is $303.1 million in both, while the City's audited sales tax for 2023 was $325.5 million.",
  },
  {
    placeId: "0137000",
    fiscalYears: [2021, 2022, 2023],
    note: ZERO_FEDERAL_AID(
      "Huntsville",
      "fiscal 2021-2023",
      "$22.0 million of federal spending in fiscal 2025",
    ),
  },

  // Anchorage (FAC 2020-12-CENSUS-0000129836).
  {
    placeId: "0203000",
    fiscalYears: [2020, 2021],
    note: "Census records $694.6 million of special assessments for Anchorage in fiscal 2020, against $1-4 million in other years. The Municipality sold its electric utility, Municipal Light & Power, to Chugach Electric Association on October 30, 2020, and Census appears to have counted the sale as revenue, so 2020 revenue is far higher than usual.",
  },

  // Chicago (FAC 2021-12-CENSUS-0000138815).
  {
    placeId: "1714000",
    fiscalYears: [2021, 2022],
    note: "From fiscal 2021 Census counts more of Chicago's funds: its property tax ($3.35 billion, up from $1.45 billion) equals the City's audited property tax plus its tax increment financing (special area) property tax plus its real estate transaction tax, and financial administration spending rises from $0.16 billion to $2.23 billion while the City's audited general government expenses rose from $2.26 billion to $2.59 billion. Years before 2021 aren't comparable.",
  },

  // Cities in the QA round (raw items in docs/data-anomalies.md, "QA round").
  {
    // T40 $57.6 million in survey 2016; T99 $60.3 million from survey 2017.
    placeId: "1077580",
    fiscalYears: range(2017, 2024),
    note: "Census counts Wilmington's wage tax (its earned income tax, the City's largest tax) in other taxes from fiscal 2017 (item T99), not in individual income tax as before, so income taxes show none here.",
  },
  {
    placeId: "1077580",
    fiscalYears: [2023, 2024],
    note: ZERO_FEDERAL_AID(
      "Wilmington",
      "fiscal 2023 and 2024",
      "$39.1 million of federal spending in fiscal 2025",
    ),
  },
  {
    placeId: "2079000",
    fiscalYears: [2022, 2023],
    note: `${ZERO_FEDERAL_AID("Wichita", "fiscal 2022 and 2023", "$406 million of federal spending in fiscal 2024")} Aid from the state (item C89) doubles in each of those years, to $154.6 million in fiscal 2023.`,
  },
  {
    // 19U, 49U and I89, surveys 2021-2024.
    placeId: "2148003",
    fiscalYears: [2022, 2023, 2024],
    note: "Census's debt for Louisville Metro leaves out about $3-4 billion of long-term debt in fiscal 2022 and 2023 that it counts in 2021 and 2024: it starts fiscal 2022 at $1.32 billion though it ended 2021 at $3.75 billion, and starts fiscal 2024 at $4.31 billion though it ended 2023 at $0.47 billion, while interest paid stays at $126-141 million a year. The swing is in what Census counts, most likely the Metropolitan Sewer District's debt (its sewer construction is in this record every year), not new borrowing or repayment.",
  },
  {
    placeId: "2148003",
    fiscalYears: [2023, 2024],
    note: "Census's police spending for Louisville Metro falls from $207.6 million in fiscal 2022 to $153.4 million in 2023 and $105.7 million in 2024 (item E62), while total spending barely changes; in 2023, current spending on highways and roads rises by about as much ($67.3 million, item E44). Cuts of this size would be unusual, so the change is probably in how Metro's spending was reported to Census; Metro's audited report hasn't been checked.",
  },
  {
    placeId: "0908000",
    fiscalYears: [2024],
    note: "Census's police spending for Bridgeport falls from $101.4 million in fiscal 2023 to $28.8 million in fiscal 2024 (item E62), while spending Census can't assign to a function rises $44.8 million (items E89 and F89). A cut of this size in one year would be unusual, so the change is probably in how the spending was reported; the City's audited report hasn't been checked.",
  },
  {
    placeId: "4752004",
    fiscalYears: [2024],
    note: "Census's property tax for Nashville falls from $1.68 billion in fiscal 2023 to $1.09 billion in fiscal 2024 (item T01, as reported by Metro), and no other revenue rises to match, so revenue falls 15%. Metro's audited report hasn't been checked; the change may be in what was reported to Census rather than in taxes collected.",
  },
  {
    placeId: "4748000",
    fiscalYears: [2024],
    note: "In Census's fiscal 2024 figures for Memphis, aid from the state (item C89) rises from $169.7 million to $479.6 million and property tax (item T01) falls from $412.9 million to $287.3 million, both as reported by the City. The City's audited report hasn't been checked, so part of the change may be in how revenue was classified.",
  },
  {
    placeId: "4835000",
    fiscalYears: [2024],
    note: "Fire spending rises from $497 million in fiscal 2023 to $1.19 billion in fiscal 2024 (item E24), about the size of the City's one-time back-pay settlement with its firefighters (about $650 million, paid with judgment bonds in June 2024); long-term debt issued that year is $1.92 billion (item 29U). The City's audited report hasn't been checked.",
  },
  {
    placeId: "3240000",
    fiscalYears: range(2022, 2024),
    note: "Policing in Las Vegas is the Las Vegas Metropolitan Police Department, run jointly with Clark County. The City's payment to it is counted in payments to other governments (item M89, $174.3 million in fiscal 2024), which are in 'other', so police spending here is small.",
  },
  {
    placeId: "3240000",
    fiscalYears: range(2012, 2024),
    note: "Aid from the state is mostly the City's share of Nevada's consolidated tax, which the state collects and shares with local governments; that is why the City records no general sales tax of its own.",
  },
  {
    placeId: "5613900",
    fiscalYears: range(2012, 2024),
    note: "Cheyenne records no sales tax of its own: Wyoming's sales tax that the state shares with cities counts as aid from the state, and Laramie County's optional sales taxes shared with the City are most likely its payments from local governments.",
  },
  {
    // 19U, 29U, 39U and 49U, surveys 2023-2024.
    placeId: "2255000",
    fiscalYears: [2023],
    note: "Census's debt for New Orleans falls from $1.00 billion to $619 million in fiscal 2023, while the debt it records as repaid that year is $55 million (item 39U) and none was issued; the rest of the fall, about $331 million, isn't explained by Census's own items and hasn't been confirmed.",
  },
  {
    placeId: "0820000",
    fiscalYears: range(2011, 2023),
    note: "Interest on debt includes interest on the debt of Denver International Airport, which the City and County owns; Census counts airports in general government, not as a utility, so their interest is in this figure.",
  },
  {
    placeId: "1304000",
    fiscalYears: range(2012, 2024),
    note: "Interest on debt includes interest on the debt of Hartsfield-Jackson Atlanta International Airport, which the City owns; Census counts airports in general government, not as a utility, so their interest is in this figure.",
  },
  {
    placeId: "1304000",
    fiscalYears: [2024],
    note: "Interest on debt rises from $168.9 million in fiscal 2023 to $440.3 million in fiscal 2024 (item I89); the rise hasn't been checked against the City's audited report.",
  },
  {
    placeId: "1304000",
    fiscalYears: range(2012, 2024),
    note: "Atlanta levies a 1% municipal option sales tax, but Census's items for the City show no general sales tax in any year, so Census counts it elsewhere (perhaps in payments from local governments, item D89) or leaves it out; Census hasn't said which.",
  },
  {
    // The tax took effect in July 2014, in Jackson's fiscal 2015.
    placeId: "2836000",
    fiscalYears: range(2015, 2023),
    note: "Jackson levies a 1% special sales tax for infrastructure, but Census's items for the City show no general sales tax in any year, so Census counts it elsewhere (perhaps in aid from the state, item C89) or leaves it out; Census hasn't said which.",
  },
];

export function caseNotes(placeId: string, scope: Scope, fiscalYear: number): string[] {
  return CASE_NOTES.filter(
    (n) =>
      n.placeId === placeId &&
      n.fiscalYears.includes(fiscalYear) &&
      (n.scopes === undefined || n.scopes.includes(scope)),
  ).map((n) => n.note);
}
