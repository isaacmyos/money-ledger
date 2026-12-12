// Figures Census is known to understate for a city, found by checking Census's items against the
// city's own audited annual report (docs/data-anomalies.md). Each one is stored on the record as
// FinanceRecord.understates, so a page says so next to its headline and doesn't lead with a change
// that the gap made (site review round 2, I1), as it does for a record Census mostly estimated.
// Census's own numbers are never changed; the record's notes keep the longer explanation
// (census/data-notes.ts, CASE_NOTES).
import type { Amount, FinanceRecord, Understatement } from "../../schema/types.ts";

interface KnownUnderstatement {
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
];

const millions = (dollars: number): string => `$${(dollars / 1e6).toFixed(1)} million`;

function amountAt(record: FinanceRecord, path: string): Amount {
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
    const audited = k.auditedDollars[record.fiscalYear];
    if (k.placeId !== record.placeId || audited === undefined) return [];
    const census = amountAt(record, k.field);
    const counted = census.kind === "value" ? census.amount : 0;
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
