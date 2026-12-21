// Census's state totals (GS00PENSION, the data.census.gov time series): one row per year, state,
// line and level, in whole dollars or persons, with Census's flag and coefficient of variation.
import { findEntry, readZip } from "../lib/zip.ts";
import { itemAt } from "../../shared/must.ts";

export interface BulkCell {
  /** null when Census gives no number (flag N: not available; flag X: not applicable). */
  amount: number | null;
  flag: string;
  cvPercent: number | null;
}

/** Key: "year|state fips|line|govtype" ("2025|27|PP0017|002"). The US is state "00". */
export type Bulk = ReadonlyMap<string, BulkCell>;

export const bulkKey = (year: number, fips: string, line: string, level: string) =>
  `${year}|${fips}|${line}|${level}`;

const HEADER =
  "#YEAR|GEOTYPE|ST|GEO_ID|GEO_LABEL|GEO_ID_F|AGG_DESC|AGG_DESC_LABEL|GOVTYPE|GOVTYPE_LABEL|AMOUNT|AMOUNT_F|AMOUNT_CV|AMOUNT_CV_F";

export function parseBulk(zip: Buffer): Bulk {
  const text = findEntry(readZip(zip), /^GS00PENSION\.dat$/)
    .read()
    .toString("utf8");
  const lines = text.split(/\r?\n/);
  if (lines[0]?.trim() !== HEADER) throw new Error(`Unexpected GS00PENSION header: ${lines[0]}`);
  const out = new Map<string, BulkCell>();
  for (const line of lines.slice(1)) {
    if (line.trim() === "") continue;
    const f = line.split("|");
    if (f.length !== 14) throw new Error(`GS00PENSION row has ${f.length} fields: ${line}`);
    const field = (i: number) => itemAt(f, i).trim();
    const value = field(10) === "" ? null : Number(field(10));
    if (value !== null && !Number.isSafeInteger(value))
      throw new Error(`GS00PENSION amount is not a whole number: ${line}`);
    const cv = field(12) === "" ? null : Number(field(12));
    out.set(bulkKey(Number(field(0)), field(2), field(6), field(8)), {
      amount: value,
      flag: field(11),
      cvPercent: cv !== null && Number.isFinite(cv) ? cv : null,
    });
  }
  return out;
}
