// North Dakota's files: OMB's Mass Download page links one Excel workbook per fiscal year. Each is
// cached under data/raw/checkbooks/38/ by `cacheFile` (streamed to disk with its sha256) and read
// back one row at a time by `xlsxRows`, so no workbook sits in memory.
import { join } from "node:path";
import { cacheFile, type FetchContext } from "../../lib/fetch/index.ts";
import { workbookPath, workbookUrl, ND_ACFR } from "./config.ts";
import { excelDate, xlsxRows } from "../lib/xlsx.ts";
import { parseCents } from "../../lib/money.ts";
import { must } from "../../../shared/must.ts";

export async function cacheNdYear(options: FetchContext, fy: number): Promise<void> {
  await cacheFile(
    options,
    workbookUrl(fy),
    workbookPath(fy),
    `OMB Mass Download, fiscal year ${fy}`,
  );
}

export async function cacheNdAcfr(options: FetchContext): Promise<void> {
  await cacheFile(options, ND_ACFR.url, ND_ACFR.path, "North Dakota ACFR FY2025");
}

/** Whole cents of an Amount cell: Excel writes doubles, sometimes in exponent form
 *  ("7.0000000000000007E-2"), which is first written out in fixed notation. */
export function amountCents(text: string): number {
  const t = text.trim();
  if (/e/i.test(t)) {
    const n = Number(t);
    if (!Number.isFinite(n)) throw new Error(`Not an amount: "${text}"`);
    return parseCents(n.toFixed(6));
  }
  return parseCents(t);
}

/** One line of a Mass Download workbook. */
export interface NdRow {
  fiscalYear: number;
  /** Payment date, YYYY-MM-DD. */
  date: string;
  agency: string;
  vendor: string;
  city: string;
  category: string;
  detail: string;
  fund: string;
  cents: number;
}

/** The columns read, by header text (case and spacing ignored); "fund" was "Fund" until FY2018. */
const COLUMNS = {
  fiscalYear: ["fiscal year"],
  date: ["date"],
  agency: ["agency"],
  vendor: ["vendor"],
  city: ["city"],
  category: ["expenditure category"],
  detail: ["detailed expenditure category"],
  fund: ["fund description", "fund"],
  amount: ["amount"],
} as const;

type Column = keyof typeof COLUMNS;

function headerIndex(cells: readonly string[]): Record<Column, number> {
  const norm = cells.map((c) => c.trim().toLowerCase().replace(/\s+/g, " "));
  const out = {} as Record<Column, number>;
  for (const [col, names] of Object.entries(COLUMNS) as [Column, readonly string[]][]) {
    const i = names.map((n) => norm.indexOf(n)).find((x) => x >= 0);
    if (i === undefined) throw new Error(`No "${names[0]}" column in header ${cells.join("|")}`);
    out[col] = i;
  }
  return out;
}

/**
 * Stream the lines of a cached year workbook. Each sheet starts with the header row; empty rows
 * (the merged footer cell of a sheet) are skipped. Throws on a line of another fiscal year.
 */
export async function* ndRows(repoRoot: string, fy: number): AsyncGenerator<NdRow> {
  let index: Record<Column, number> | null = null;
  const label = `SFY-${String(fy % 100).padStart(2, "0")}`;
  for await (const r of xlsxRows(join(repoRoot, workbookPath(fy)))) {
    const cells = r.cells;
    if (cells.every((c) => c.trim() === "")) continue;
    if ((cells[0] ?? "").trim() === "Biennium") {
      index = headerIndex(cells);
      continue;
    }
    if (!index) throw new Error(`FY${fy}: ${r.sheet} row ${r.row} comes before a header`);
    const get = (c: Column) => cells[must(index, "index")[c]] ?? "";
    if (get("fiscalYear").trim() !== label)
      throw new Error(`FY${fy}: ${r.sheet} row ${r.row} is for "${get("fiscalYear")}"`);
    yield {
      fiscalYear: fy,
      date: excelDate(get("date")),
      agency: get("agency").trim(),
      vendor: get("vendor"),
      city: get("city").trim(),
      category: get("category"),
      detail: get("detail").trim(),
      fund: get("fund").trim(),
      cents: amountCents(get("amount")),
    };
  }
}
