// Washington's files: one vendor-payment workbook per biennium, cached under data/raw/checkbooks/53/
// by `cacheFile` (streamed to disk with its sha256) and read back one row at a time by the .xlsx
// row reader, so no workbook sits in memory.
// Run directly to fill the cache and write the manifest: npx tsx pipeline/checkbooks/wa/fetch.ts
import { join } from "node:path";
import { writeJsonIfChanged } from "../../lib/json.ts";
import { sortedManifest } from "../../lib/manifest.ts";
import { checkbookManifestPath, runOptions } from "../lib/output.ts";
import { cacheFile, type FetchContext } from "../../lib/fetch/index.ts";
// The streaming .xlsx reader written for North Dakota; a request to move it to lib/ is in
// docs/checkbooks-requests.md.
import { xlsxRows } from "../lib/xlsx.ts";
import {
  BIENNIA,
  bienniumCode,
  fiscalYearOfMonth,
  WA,
  workbookPath,
  workbookUrl,
} from "./config.ts";
import { parseCents } from "../../lib/money.ts";
import { isMain } from "../../lib/cli.ts";
import { must } from "../../../shared/must.ts";

export async function cacheWaBiennium(options: FetchContext, firstFy: number): Promise<void> {
  const code = bienniumCode(firstFy);
  await cacheFile(
    options,
    workbookUrl(firstFy),
    workbookPath(firstFy),
    `LEAP Fiscal Information, vendor payments, ${code.slice(0, 2)}-${code.slice(2)} biennium`,
  );
}

/** Whole cents of an Amount cell: Excel writes doubles, sometimes in exponent form. */
export function amountCents(text: string): number {
  const t = text.trim();
  if (/e/i.test(t)) {
    const n = Number(t);
    if (!Number.isFinite(n)) throw new Error(`Not an amount: "${text}"`);
    return parseCents(n.toFixed(6));
  }
  return parseCents(t);
}

/** One row of a vendor-payment workbook: payments summed by month, agency, sub-object, vendor. */
export interface WaRow {
  fiscalYear: number;
  /** Month of the biennium, 1-24. */
  fmonth: number;
  agencyCode: string;
  agency: string;
  object: string;
  objectName: string;
  subobject: string;
  subobjectName: string;
  /** The vendor as written, padding and all (the AFRS person form depends on its spaces). */
  vendor: string;
  cents: number;
}

/** Header labels by column (lowercase, spaces removed); they differ between biennia. */
const COLUMNS = {
  fy: ["fy", "fiscalyear"],
  fmonth: ["fmonth", "fiscalmonth"],
  agencyCode: ["agy", "agencycode"],
  agency: ["agency", "agencytitle"],
  object: ["object"],
  objectName: ["category"],
  subobject: ["subobj", "subobject"],
  subobjectName: ["subcategory"],
  vendor: ["vendor"],
  amount: ["amount"],
} as const;
type Column = keyof typeof COLUMNS;

function headerIndex(cells: readonly string[]): Record<Column, number> {
  const norm = cells.map((c) => c.trim().toLowerCase().replace(/\s+/g, ""));
  const out = {} as Record<Column, number>;
  for (const [col, names] of Object.entries(COLUMNS) as [Column, readonly string[]][]) {
    const i = names.map((n) => norm.indexOf(n)).find((x) => x >= 0);
    if (i === undefined) throw new Error(`No "${names[0]}" column in header ${cells.join("|")}`);
    out[col] = i;
  }
  return out;
}

/**
 * Stream the rows of a cached biennium workbook. Each sheet starts with its header row; empty rows
 * are skipped. Throws on a row whose fiscal year does not match its month.
 */
export async function* waRows(repoRoot: string, firstFy: number): AsyncGenerator<WaRow> {
  let index: Record<Column, number> | null = null;
  let sheet = "";
  for await (const r of xlsxRows(join(repoRoot, workbookPath(firstFy)))) {
    const cells = r.cells;
    if (r.sheet !== sheet) {
      sheet = r.sheet;
      index = null;
    }
    if (cells.every((c) => c.trim() === "")) continue;
    if (!index) {
      index = headerIndex(cells);
      continue;
    }
    const get = (c: Column) => cells[must(index, "index")[c]] ?? "";
    const fy = Number(get("fy").trim());
    const fmonth = Number(get("fmonth").trim());
    if (fiscalYearOfMonth(firstFy, fmonth) !== fy)
      throw new Error(
        `${workbookPath(firstFy)} ${r.sheet} row ${r.row}: FY ${fy}, month ${fmonth}`,
      );
    yield {
      fiscalYear: fy,
      fmonth,
      agencyCode: get("agencyCode").trim().padStart(3, "0"),
      agency: get("agency").replace(/\s+/g, " ").trim(),
      object: get("object").trim(),
      objectName: get("objectName").replace(/\s+/g, " ").trim(),
      subobject: get("subobject").trim(),
      subobjectName: get("subobjectName").replace(/\s+/g, " ").trim(),
      vendor: get("vendor").replace(/\s+$/, ""),
      cents: amountCents(get("amount")),
    };
  }
}

if (isMain(import.meta)) {
  const options = runOptions(WA);
  for (const b of BIENNIA) {
    await cacheWaBiennium(options, b);
    console.log(`cached ${workbookPath(b)}`);
  }
  await writeJsonIfChanged(checkbookManifestPath(WA), sortedManifest(options.manifest));
}
