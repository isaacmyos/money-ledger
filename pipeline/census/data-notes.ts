// Notes from the anomaly review (docs/data-anomalies.md), shown with the records. Census's numbers
// are never changed: where Census coded or estimated something oddly, or a real event would puzzle
// a reader of a trend chart, the record says so in a short note.
//
// Two kinds:
// - Series notes, worked out from a place's own records in every survey year (both pipelines call
//   annotateSeries after building a place's records): Census's 2022 drop of conduit debt, and
//   federal COVID-19 relief in federal aid.
// - Case notes for particular records, checked against the raw items and, where named, the
//   government's audited report (anomaly-findings.ts has the evidence).
import type { FinanceRecord, Scope } from "../../schema/types.ts";

/** A record with what the series notes need from its raw Census items. */
export interface SeriesEntry {
  record: FinanceRecord;
  /** Census survey year (equal to fiscalYear for states). */
  surveyYear: number;
  /** Debt issued for private borrowers (44T), thousands of dollars; 0 if none. */
  privatePurposeDebt: number;
}

/** A state's records in one scope, oldest first; a state's survey year is its fiscal year. */
export function stateSeries(
  records: readonly FinanceRecord[],
  privatePurposeDebt: (year: number) => number,
): SeriesEntry[] {
  return [...records]
    .sort((a, b) => a.fiscalYear - b.fiscalYear)
    .map((record) => ({
      record,
      surveyYear: record.fiscalYear,
      privatePurposeDebt: privatePurposeDebt(record.fiscalYear),
    }));
}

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

const value = (r: FinanceRecord, get: (r: FinanceRecord) => FinanceRecord["debtOutstanding"]) => {
  const a = get(r);
  return a.kind === "value" ? a.amount : null;
};

/** Add the series notes and case notes to one place's records in one scope, oldest first. */
export function annotateSeries(kind: "state" | "city", series: readonly SeriesEntry[]): void {
  series.forEach((entry, i) => {
    const r = entry.record;
    const notes: string[] = [];
    const prev = series[i - 1];
    if (prev && entry.surveyYear >= 2022 && prev.surveyYear < 2022 && prev.privatePurposeDebt > 0) {
      const debt = value(prev.record, (x) => x.debtOutstanding);
      const conduit = prev.privatePurposeDebt * 1000;
      if (debt !== null && conduit >= CONDUIT_DEBT_SHARE * debt) {
        notes.push(conduitDebtNote(conduit, debt));
      }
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
