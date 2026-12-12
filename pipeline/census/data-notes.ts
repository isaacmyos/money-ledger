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

export function conduitDebtNote(privatePurposeDollars: number, debtDollars: number): string {
  return `Census stopped counting debt issued for private borrowers (conduit bonds, which the borrowers repay) in its 2022 survey. In the year before, ${billions(privatePurposeDollars)} of this government's ${billions(debtDollars)} of debt was such debt, so debt drops from this year for that reason alone.`;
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

export function financialAdministrationNote(beforeDollars: number, afterDollars: number): string {
  return `Government administration includes financial administration (Census item E23), which goes from ${billions(beforeDollars)} to ${billions(afterDollars)} this year and stays near that level in later years. Many governments' financial administration rose at once in Census's 2022 survey and stayed up, and Census's own published total for all state and local governments rose from $59.3 billion to $98.6 billion that year, so this looks like a change in what Census counts as financial administration rather than new spending. Census hasn't said what changed, so earlier years aren't comparable.`;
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

/** Add the series notes and case notes to one place's records in one scope, oldest first. */
export function annotateSeries(kind: "state" | "city", series: readonly SeriesEntry[]): void {
  const lastBefore2022 = [...series].reverse().find((e) => e.surveyYear < CODES_2022);
  series.forEach((entry, i) => {
    const r = entry.record;
    const notes: string[] = [];
    const prev = series[i - 1];
    const first2022 =
      prev !== undefined && entry.surveyYear >= CODES_2022 && prev.surveyYear < CODES_2022;
    if (first2022 && prev.items.has("44T")) {
      const debt = value(prev.record, (x) => x.debtOutstanding);
      const conduit = dollarsOf(prev, "44T");
      if (debt !== null && conduit > 0 && conduit >= CONDUIT_DEBT_SHARE * debt) {
        notes.push(conduitDebtNote(conduit, debt));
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
        notes.push(financialAdministrationNote(before, before + rise));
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
    notes.push(...caseNotes(r.placeId, r.scope, r.fiscalYear));
    r.notes.push(...notes);
  });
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

export const CASE_NOTES: readonly CaseNote[] = [
  // States.
  {
    placeId: "06",
    fiscalYears: [2023],
    note: "Income tax is low this year because California postponed its 2023 filing and payment deadline to November 16, 2023 for most taxpayers after winter storms, so payments normally made by June 2023 arrived in fiscal 2024.",
  },
  {
    placeId: "06",
    fiscalYears: [2024],
    note: "Income tax includes payments California postponed from fiscal 2023 to November 16, 2023 after winter storms.",
  },
  {
    placeId: "06",
    fiscalYears: [2022],
    note: "Corporate income tax rises this year mainly because of California's new pass-through entity tax (from tax year 2021), which partnerships and S corporations may choose to pay; Census appears to count it as corporate income tax.",
  },
  {
    placeId: "36",
    fiscalYears: [2022],
    note: "Corporate income tax rises this year mainly because of New York's new pass-through entity tax (from tax year 2021), which partnerships and S corporations may choose to pay; Census appears to count it as corporate income tax.",
  },
  {
    placeId: "48",
    scopes: ["state_government"],
    fiscalYears: [2022, 2023, 2024],
    note: "Census's debt for the Texas state government in 2022-2024 doesn't follow from the borrowing Census itself records: it rises $21.1 billion in 2022, falls $11.6 billion in 2023 and rises $16.9 billion in 2024, while long-term debt issued minus debt retired was $2.0 billion, $3.2 billion and $4.3 billion. The cause has not been confirmed with Census.",
  },

  // Minneapolis (FAC 2020-12-CENSUS-0000186308 and 2024-12-GSAFAC-0000370997, Schedule 2).
  ...MINNEAPOLIS_SALES_TAX.map(([year, increment, local]): CaseNote => ({
    placeId: "2743000",
    fiscalYears: [year],
    note: `Census's sales tax for Minneapolis this year (${increment}) equals the City's property tax increment, which Census also counts in property tax. The City's audited local sales, entertainment and lodging taxes were ${local}.`,
  })),
  {
    placeId: "2743000",
    fiscalYears: [2020],
    note: "Census's property tax for Minneapolis this year ($427.8 million) is $50.2 million more than the City's audited property tax and tax increment combined ($377.6 million).",
  },
  {
    placeId: "2743000",
    fiscalYears: [2021],
    note: "Interest paid and interest earnings fall this year mostly because Census stopped counting the City's conduit bonds, and apparently the interest on them: Census's interest paid drops from $91.6 million to $19.0 million and its interest earnings from $97.0 million to $8.3 million. The City's audited interest on its own debt was $20.6 million in 2020 and $17.5 million in 2021.",
  },
  {
    placeId: "2743000",
    fiscalYears: [2021, 2022, 2023],
    note: "Census's housing and community development spending for Minneapolis from 2021 includes only construction, and in 2023 none. The City's audited community planning and economic development expenses were $194.2 million in 2021, $228.5 million in 2022 and $198.4 million in 2023.",
  },
  {
    placeId: "2743000",
    fiscalYears: [2021],
    note: "Census's charges for 2021 leave out the City's community development charges ($97.6 million in Census's 2020 figures; $62.5 million in the City's audited 2021 report).",
  },
  {
    placeId: "2743000",
    fiscalYears: [2023],
    note: "Census's interest earnings for Minneapolis this year ($1.1 million) match only the City's business-type activities; the City's audited governmental activities earned $47.9 million more.",
  },

  // Salt Lake City (FAC 2024-06-GSAFAC-0000357232).
  {
    placeId: "4967000",
    fiscalYears: [2016, 2017, 2018, 2019, 2020, 2021, 2022, 2023],
    note: "Spending includes construction of the new Salt Lake City International Airport (opened in 2020, final phases through 2024), paid for mostly with airport revenue bonds.",
  },
  {
    placeId: "4967000",
    fiscalYears: [2024],
    note: "Census estimated all of Salt Lake City's 2024 figures because the City did not report, and the estimate leaves out construction spending. The City's own audited report shows $522.6 million paid for airport construction, $231.4 million for sewer construction and $73.4 million of other capital outlay in fiscal 2024, so spending here is far too low.",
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

  // Anchorage (FAC 2020-12-CENSUS-0000129836).
  {
    placeId: "0203000",
    fiscalYears: [2020],
    note: "Census records $694.6 million of special assessments for Anchorage this year, against $1-4 million in other years. The Municipality sold its electric utility, Municipal Light & Power, to Chugach Electric Association on October 30, 2020, and Census appears to have counted the sale as revenue, so 2020 revenue is far higher than usual.",
  },

  // Chicago (FAC 2021-12-CENSUS-0000138815).
  {
    placeId: "1714000",
    fiscalYears: [2021],
    note: "From 2021 Census counts more of Chicago's funds: its property tax ($3.35 billion, up from $1.45 billion) equals the City's audited property tax plus its tax increment financing (special area) property tax plus its real estate transaction tax, and financial administration spending rises from $0.16 billion to $2.23 billion while the City's audited general government expenses rose from $2.26 billion to $2.59 billion. Earlier years aren't comparable.",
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
