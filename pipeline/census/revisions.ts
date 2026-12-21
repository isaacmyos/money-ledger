// Census revises published figures between releases. For the years where a second release exists
// we compare totals and note every difference larger than rounding on the record:
// - 2017-2021: we use the October 2024 Table 1, which matches the item-level files; Census's
//   September 2026 time series (GS00LOCALFIN) revised some of these figures.
// - 2023: we use the September 2026 GS00LOCALFIN release; Census's earlier 2023 State Government
//   Finances table (ASFIN, last revised September 16, 2025) had different state figures.
import { thousandsToDollars, parseThousands } from "../lib/money.ts";
import { readFirstSheet } from "../lib/xlsx.ts";
import { LINES, type CensusScope } from "./mapping.ts";
import { stateByName } from "./states.ts";
import { parseGs00, publishedKey } from "./summary.ts";
import { must } from "../../shared/must.ts";

export interface Totals {
  generalRevenue: number | null;
  generalExpenditure: number | null;
  debt: number | null;
}

export interface OtherRelease {
  /** Describes the other release, e.g. "September 2026 GS00LOCALFIN release". */
  label: string;
  /** Describes the release our record uses. */
  ours: string;
  /** Whether the other release is newer than ours. */
  newer: boolean;
  /** "fips|scope" -> totals, in thousands. */
  totals: Map<string, Totals>;
}

export const ASFIN_2023_URL =
  "https://www2.census.gov/programs-surveys/state/tables/2023/2023%20ASFIN%20State%20Totals.xlsx";

/** General revenue, general expenditure and debt for every state and scope in one GS00 year. */
export function gs00Totals(text: string, year: number): Map<string, Totals> {
  const table = parseGs00(text, year);
  const out = new Map<string, Totals>();
  for (const [key, lines] of table.lines) {
    const get = (code: string) => {
      const v = lines.get(code);
      return v === undefined ? 0 : v === "missing" ? null : v;
    };
    const ig = get(LINES.intergovernmentalExpenditure.gs00);
    const direct = get(LINES.directGeneralExpenditure.gs00);
    out.set(key, {
      generalRevenue: get(LINES.generalRevenue.gs00),
      generalExpenditure: ig === null || direct === null ? null : ig + direct,
      debt: get(LINES.debtOutstanding.gs00),
    });
  }
  return out;
}

/** State government totals from Census's 2023 State Government Finances table ("X" = none). */
export function asfinStateTotals(bytes: Buffer): Map<string, Totals> {
  const rows = readFirstSheet(bytes);
  const header = rows.find((r) => r.cells.get("B") === "United States");
  if (!header) throw new Error("ASFIN table has no state header row");
  const label = (text: string | undefined) =>
    (text ?? "").replace(/\s+/g, " ").trim().toLowerCase();
  const line = (wanted: string) => {
    const row = rows.find((r) => label(r.cells.get("A")) === wanted);
    if (!row) throw new Error(`ASFIN table has no "${wanted}" row`);
    return row;
  };
  const revenue = line("general revenue");
  const expenditure = line("general expenditure");
  const debt = line("debt at end of fiscal year");
  const out = new Map<string, Totals>();
  for (const [column, name] of header.cells) {
    const fips = stateByName(name)?.fips;
    if (!fips) continue;
    out.set(publishedKey(fips, "state_government"), {
      generalRevenue: parseThousands(revenue.cells.get(column)),
      generalExpenditure: parseThousands(expenditure.cells.get(column)),
      debt: parseThousands(debt.cells.get(column)),
    });
  }
  return out;
}

const NAMES: Record<keyof Totals, string> = {
  generalRevenue: "general revenue",
  generalExpenditure: "general expenditure",
  debt: "debt outstanding",
};

const dollars = (thousands: number) => `$${thousandsToDollars(thousands).toLocaleString("en-US")}`;

/**
 * The note for a record whose totals differ from another release by more than rounding (more than
 * $1,000, since general expenditure adds two separately rounded lines), or null.
 */
export function revisionNote(
  other: OtherRelease,
  fips: string,
  scope: CensusScope,
  ours: Totals,
): string | null {
  const theirs = other.totals.get(publishedKey(fips, scope));
  if (!theirs) return null;
  const changed = (Object.keys(NAMES) as (keyof Totals)[]).filter((k) => {
    const a = ours[k];
    const b = theirs[k];
    return a !== null && b !== null && Math.abs(a - b) > 1;
  });
  if (changed.length === 0) return null;
  const list = changed.map((k) => `${NAMES[k]} ${dollars(must(theirs[k], NAMES[k]))}`).join(", ");
  return other.newer
    ? `Census revised this figure in the ${other.label} (${list}). We use the ${other.ours}, the latest release that matches Census's item-level detail for this year.`
    : `Census revised this figure in the ${other.ours}, which we use as the latest; its ${other.label} had ${list}.`;
}
