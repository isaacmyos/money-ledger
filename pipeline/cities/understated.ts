// Figures Census is known to understate for a city, found by checking Census's items against the
// city's own audited annual report or against Census's own items in the years around them
// (docs/data-anomalies.md). Each one is stored on the record as FinanceRecord.understates, so a page
// says so next to its headline and doesn't lead with a change that the gap made (site review round
// 2, I1), as it does for a record Census mostly estimated. Census's own numbers are never changed;
// the record's notes keep the longer explanation (census/data-notes.ts, CASE_NOTES).
import type { Amount, FinanceRecord, Understatement } from "../../schema/types.ts";
import { must } from "../../shared/must.ts";

interface AgainstAudit {
  placeId: string;
  /** Field path, as in receipts. */
  field: string;
  /** What the field holds, in words. */
  what: string;
  /** How Census's figure falls short, when it is not simply missing. */
  censusCounts: string;
  /** The audited line it is set against, in words. */
  audited: string;
  /** The audited amount for each fiscal year it applies to, in dollars. */
  auditedDollars: Readonly<Record<number, number>>;
  /** Where the audited figures come from. */
  evidence: string;
}

/** A gap whose first-screen sentence can't be built from one audited line. */
interface Stated {
  placeId: string;
  field: string;
  /** The first-screen sentence for each fiscal year it applies to. */
  sentences: Readonly<Record<number, string>>;
  /** Census's figure for each year must be at most this, or the flag is stale. */
  censusAtMost: Readonly<Record<number, number>>;
  evidence: string;
}

type KnownUnderstatement = AgainstAudit | Stated;

const KNOWN_UNDERSTATEMENTS: readonly KnownUnderstatement[] = [
  {
    // docs/data-anomalies.md, "Minneapolis, fiscal 2017-2023": from fiscal 2021 Census has no
    // current housing and community development spending (E50) for Minneapolis, only construction
    // (F50), after $144-200 million a year of E50 in 2015-2020.
    placeId: "2743000",
    field: "spending.byFunction.housing_community_development",
    what: "housing and community development spending",
    censusCounts: "only construction",
    audited: "community planning and economic development expenses",
    auditedDollars: { 2021: 194_200_000, 2022: 228_500_000, 2023: 198_400_000 },
    evidence:
      "the City's ACFRs on the Federal Audit Clearinghouse, 2024-12-GSAFAC-0000370997, Schedule 2",
  },
  {
    // QA cities-a I6: finding:huntsville-2022-2023-spending.
    placeId: "0137000",
    field: "spending.total",
    sentences: {
      2022: "Census counts $90.9 million of capital outlay for fiscal 2022, where the City's audited reports show $157.3 million, and none of its $33.9 million of payments to Huntsville City Schools.",
      2023: "Census counts $87.1 million of capital outlay for fiscal 2023, where the City's audited reports show $196.1 million, and none of its $36.6 million of payments to Huntsville City Schools.",
    },
    censusAtMost: { 2022: 520_000_000, 2023: 520_000_000 },
    evidence: "FAC 2024-09-GSAFAC-0000373984, Schedule D",
  },
  {
    // QA cities-a I4: Census's own opening and closing debt, surveys 2021-2024 (19U, 49U).
    placeId: "2148003",
    field: "debtOutstanding",
    sentences: {
      2022: "Census's debt for fiscal 2022 leaves out about $3 billion of long-term debt that it counts at the end of fiscal 2021 and again from fiscal 2024.",
      2023: "Census's debt for fiscal 2023 leaves out about $3.8 billion of long-term debt that it counts at the end of fiscal 2021 and again from fiscal 2024.",
    },
    censusAtMost: { 2022: 1_000_000_000, 2023: 1_000_000_000 },
    evidence: "Census items 19U and 49U, surveys 2021-2024 (docs/data-anomalies.md, QA round)",
  },
  {
    // QA cities-b, Salt Lake City row: finding:salt-lake-city-2024-imputed.
    placeId: "4967000",
    field: "spending.total",
    sentences: {
      2024: "Census's estimate of $704 million for fiscal 2024 leaves out construction: the City's audited report shows $827.4 million of airport and sewer construction and other capital outlay.",
    },
    censusAtMost: { 2024: 827_400_000 },
    evidence: "FAC 2024-06-GSAFAC-0000357232",
  },
];

const millions = (dollars: number): string => `$${(dollars / 1e6).toFixed(1)} million`;

function amountAt(record: FinanceRecord, path: string): Amount {
  if (path === "debtOutstanding") return record.debtOutstanding;
  const [part, group, key] = path.split(".");
  const found =
    part === "spending"
      ? group === "total"
        ? record.spending.total
        : record.spending.byFunction[key as keyof FinanceRecord["spending"]["byFunction"]]
      : group === "total"
        ? record.revenue.total
        : record.revenue.bySource[key as keyof FinanceRecord["revenue"]["bySource"]];
  if (found === undefined) throw new Error(`understated.ts: no field ${path}`);
  return found;
}

/**
 * The known understatements for one record, each with its first-screen sentence. Throws if Census's
 * figure is not in fact below the audited one, so a later Census revision can't leave a stale flag.
 */
export function understatementsFor(record: FinanceRecord): Understatement[] {
  return KNOWN_UNDERSTATEMENTS.flatMap((k) => {
    if (k.placeId !== record.placeId) return [];
    const census = amountAt(record, k.field);
    const counted = census.kind === "value" ? census.amount : 0;
    if ("sentences" in k) {
      const sentence = k.sentences[record.fiscalYear];
      if (sentence === undefined) return [];
      const most = must(k.censusAtMost[record.fiscalYear], `k.censusAtMost[${record.fiscalYear}]`);
      if (counted > most)
        throw new Error(
          `${record.placeId} ${record.fiscalYear}: Census's ${k.field} (${counted}) is above ${most}; check ${k.evidence}`,
        );
      return [{ field: k.field, note: sentence }];
    }
    const audited = k.auditedDollars[record.fiscalYear];
    if (audited === undefined) return [];
    if (counted >= audited)
      throw new Error(
        `${record.placeId} ${record.fiscalYear}: Census's ${k.field} (${counted}) is not below the audited ${audited}; check ${k.evidence}`,
      );
    const counts =
      counted === 0
        ? `Census counts none of the City's ${k.what} for fiscal ${record.fiscalYear}`
        : `Census counts ${millions(counted)} of the City's ${k.what} for fiscal ${record.fiscalYear}, ${k.censusCounts}`;
    return [
      {
        field: k.field,
        note: `${counts}; the City's audited ${k.audited} were ${millions(audited)}.`,
      },
    ];
  });
}
