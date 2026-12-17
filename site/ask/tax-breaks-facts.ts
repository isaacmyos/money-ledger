// A state's tax breaks for Ask AI's get_tax_breaks (site/ask/tax-breaks-tool.ts), from the same
// file as the Tax breaks page (data/tax-breaks/<fips>.json, site/pages/tax-breaks.ts): the report,
// its definitions and its words on adding, and every line with its estimates, compactly. Where the
// state's report isn't on the site, the reason from data/gaps.json.
import type { TaxBreakCell } from "../../schema/tax-breaks.ts";
import type { PlaceFile } from "../../schema/types.ts";
import type { SiteData } from "../pages/data.ts";
import { rowAnchor, taxBreaksFile, taxBreaksGap, taxBreaksHref } from "../pages/tax-breaks-data.ts";

export interface AskTaxBreakTable {
  tax: string;
  /** [the report's column head, its label in words, whether it is a year ahead]. */
  columns: [string, string, boolean][];
  /** [the report's number or null, name, heading or null, the estimates, the row's anchor]. */
  rows: [string | null, string, string | null, TaxBreakCell[], string][];
}

export type AskTaxBreaks =
  | {
      href: string;
      title: string;
      publisher: string;
      edition: number;
      url: string;
      unit: string;
      small: string | null;
      definitions: [string, string][];
      totalsStated: boolean;
      totalsQuote: string;
      statedTotals: [string, number][];
      checks: number;
      differs: string[];
      tables: AskTaxBreakTable[];
    }
  | { href: null; why: string; links: string[] };

export function askTaxBreaks(data: SiteData, file: PlaceFile): AskTaxBreaks | null {
  if (file.place.kind !== "state") return null;
  const f = taxBreaksFile(data, file.place.id);
  if (f === null) {
    const gap = taxBreaksGap(data, file.place.id);
    return gap === undefined
      ? null
      : { href: null, why: gap.text, links: gap.links.map((l) => l.url) };
  }
  const r = f.report;
  return {
    href: taxBreaksHref({ file }),
    title: r.title,
    publisher: r.publisher,
    edition: r.edition,
    url: r.pageUrl,
    unit: r.unit,
    small: r.small,
    definitions: r.definitions.map((d) => [d.term, d.quote]),
    totalsStated: r.totals.stated,
    totalsQuote: r.totals.quote,
    statedTotals: f.statedTotals.map((t) => [t.label, t.amount]),
    checks: f.checks.length,
    differs: f.checks.flatMap((c) => (c.differs === null ? [] : [c.differs])),
    tables: f.tables.map((t) => ({
      tax: t.tax,
      columns: t.columns.map((c) => [c.key, c.label, c.forecast]),
      rows: t.rows.map((x, i) => [x.ref, x.name, x.group, x.values, rowAnchor(t, i)]),
    })),
  };
}
