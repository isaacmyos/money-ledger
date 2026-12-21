// New Mexico: cache the Sunshine Portal's purchase-order files for a fiscal year (the all-branches
// file and the three branch files) and sum them, streaming one record at a time. Every file goes
// through cacheFile, so `--offline` rebuilds from data/raw/checkbooks/35/ with verified sha256s.
import { join } from "node:path";
import { csvFileRecords } from "../lib/csv-stream.ts";
import { cacheFile, type FetchContext } from "../../lib/fetch/index.ts";
import {
  NM,
  NM_BRANCHES,
  NM_FIELDS,
  NM_PURCHASE_FILES,
  nmFileUrl,
  nmYearDir,
  type NmBranch,
} from "./config.ts";
import { parseCents } from "../../lib/money.ts";
import { must } from "../../../shared/must.ts";

export interface NmYearData {
  fiscalYear: number;
  /** Sum of `Expended` over every line of the all-branches file, in cents. */
  totalCents: number;
  /** Purchase-order lines in the all-branches file. */
  lines: number;
  /** Distinct purchase orders (PO number within agency). */
  orders: number;
  /** Sum of `PO Amount` (what was ordered), in cents, for the notes. */
  orderedCents: number;
  negative: { lines: number; cents: number };
  agencies: Map<string, { cents: number; lines: number }>;
  /** Expended by payee name as recorded. */
  vendors: Map<string, number>;
  /** Agency and payee, joined by "\u0000": who each agency paid, for the payee ledger. */
  pairs: Map<string, number>;
  /** Expended and lines in each branch file: the independent total. */
  branches: Record<NmBranch, { cents: number; lines: number }>;
  /** PO dates outside the fiscal year (expected none). */
  datesOutsideYear: number;
  files: Record<"all" | NmBranch, { url: string; path: string }>;
}

/** "07-08-2024" (MM-DD-YYYY) → the July-June fiscal year it falls in. */
export function nmFiscalYearOfDate(text: string): number {
  const m = /^(\d{2})-(\d{2})-(\d{4})$/.exec(text.trim());
  if (!m) throw new Error(`Not a PO date: "${text}"`);
  const month = Number(m[1]);
  const year = Number(m[3]);
  return month >= NM.fiscalYearStartMonth ? year + 1 : year;
}

export async function fetchNmYear(options: FetchContext, fy: number): Promise<NmYearData> {
  const names = NM_PURCHASE_FILES[fy];
  if (!names) throw new Error(`No Sunshine Portal purchase files listed for FY${fy}`);
  const files = {} as NmYearData["files"];
  for (const part of ["all", ...NM_BRANCHES] as const) {
    const url = nmFileUrl(names[part]);
    const path = `${nmYearDir(fy)}/${names[part]}`;
    await cacheFile(options, url, path, `Sunshine Portal purchases FY${fy} (${part})`);
    files[part] = { url, path };
  }

  const data: NmYearData = {
    fiscalYear: fy,
    totalCents: 0,
    lines: 0,
    orders: 0,
    orderedCents: 0,
    negative: { lines: 0, cents: 0 },
    agencies: new Map(),
    vendors: new Map(),
    pairs: new Map(),
    branches: {
      executive: { cents: 0, lines: 0 },
      judicial: { cents: 0, lines: 0 },
      legislative: { cents: 0, lines: 0 },
    },
    datesOutsideYear: 0,
    files,
  };
  const orders = new Set<string>();
  for await (const r of csvFileRecords(join(options.repoRoot, files.all.path))) {
    const cents = parseCents(r[NM_FIELDS.expended] || "0");
    const agency = must(r[NM_FIELDS.agency], `r[${NM_FIELDS.agency}]`).trim();
    data.totalCents += cents;
    data.lines += 1;
    data.orderedCents += parseCents(r[NM_FIELDS.poAmount] || "0");
    if (cents < 0) {
      data.negative.lines += 1;
      data.negative.cents += cents;
    }
    orders.add(`${agency}\u0000${r[NM_FIELDS.po]}`);
    const a = data.agencies.get(agency) ?? { cents: 0, lines: 0 };
    a.cents += cents;
    a.lines += 1;
    data.agencies.set(agency, a);
    const vendor = must(r[NM_FIELDS.vendor], `r[${NM_FIELDS.vendor}]`);
    data.vendors.set(vendor, (data.vendors.get(vendor) ?? 0) + cents);
    const pair = `${agency}\u0000${vendor}`;
    data.pairs.set(pair, (data.pairs.get(pair) ?? 0) + cents);
    if (nmFiscalYearOfDate(must(r[NM_FIELDS.poDate], `r[${NM_FIELDS.poDate}]`)) !== fy)
      data.datesOutsideYear += 1;
  }
  data.orders = orders.size;

  for (const branch of NM_BRANCHES) {
    const b = data.branches[branch];
    for await (const r of csvFileRecords(join(options.repoRoot, files[branch].path))) {
      b.cents += parseCents(r[NM_FIELDS.expended] || "0");
      b.lines += 1;
    }
  }
  return data;
}
