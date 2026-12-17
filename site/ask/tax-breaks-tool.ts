// get_tax_breaks: a state's tax expenditure report, from its own words (site/ask/tax-breaks-facts.ts):
// the report, its definitions, and the tax breaks a reader asks about (by a word in their names or
// by tax), or each tax's largest in its lead year. Never a sum: a total only where the report
// prints one, with its caveat; reports of different states are never added or compared.
import type { TaxBreakCell } from "../../schema/tax-breaks.ts";
import type { AskTaxBreaks, AskTaxBreakTable } from "./tax-breaks-facts.ts";

/** Lines returned for a search, or per tax without one. */
const MATCHES = 25;
const PER_TAX = 8;

/** The column a table's lists lead with: its first forecast year, else its latest. */
const leadOf = (t: AskTaxBreakTable): number => {
  const i = t.columns.findIndex((c) => c[2]);
  return i < 0 ? t.columns.length - 1 : i;
};

const valueOf = (v: TaxBreakCell | undefined): number => (typeof v === "number" ? v : -Infinity);

function cellWords(v: TaxBreakCell, small: string | null, dollars: (n: number) => string): string {
  if (typeof v === "number") return dollars(v);
  if (v === "small") return (small ?? "below the report's floor").toLowerCase();
  if (v === "na") return "no estimate";
  if (v === "none") return "not in effect";
  return "counted in another line";
}

export function taxBreaksResult(
  name: string,
  t: AskTaxBreaks,
  search: string,
  tax: string,
  dollars: (n: number) => string,
): Record<string, unknown> & { summary: string[]; sources: { label: string; href: string }[] } {
  if (t.href === null)
    return {
      place: name,
      tax_breaks: "not on this site",
      why: t.why,
      see_for_yourself: t.links,
      summary: [`${name}'s tax expenditure report isn't on this site: ${t.why}`],
      sources: [],
    };
  const href = t.href;
  const words = search
    .toLowerCase()
    .split(/\s+/)
    .filter((w) => w.length > 1);
  const tables = t.tables.filter(
    (x) => tax === "" || x.tax.toLowerCase().includes(tax.toLowerCase()),
  );
  const line = (x: AskTaxBreakTable, r: AskTaxBreakTable["rows"][number]) => ({
    tax: x.tax,
    number: r[0],
    name: r[1],
    heading: r[2],
    estimates: Object.fromEntries(
      x.columns.map(([key, label], i) => [
        `${key} (${label})`,
        cellWords(r[3][i]!, t.small, dollars),
      ]),
    ),
    page: `${href}#${r[4]}`,
  });
  const found =
    words.length === 0
      ? []
      : tables.flatMap((x) =>
          x.rows
            .filter((r) => words.every((w) => `${r[1]} ${r[2] ?? ""}`.toLowerCase().includes(w)))
            .map((r) => line(x, r)),
        );
  const largest =
    words.length > 0
      ? []
      : tables.map((x) => {
          const k = leadOf(x);
          return {
            tax: x.tax,
            lines: x.rows.length,
            largest_in: `${x.columns[k]![0]} (${x.columns[k]![1]})`,
            largest: [...x.rows]
              .sort((a, b) => valueOf(b[3][k]) - valueOf(a[3][k]))
              .slice(0, PER_TAX)
              .map((r) => line(x, r)),
          };
        });
  const summary = [
    `${t.title} (${t.publisher}, ${t.edition} edition) lists ${t.tables.reduce((s, x) => s + x.rows.length, 0).toLocaleString("en-US")} tax breaks in ${t.tables.length} taxes.`,
    t.totalsStated
      ? `The report states a total only with this caveat: “${t.totalsQuote}”`
      : `The report's own words on adding: “${t.totalsQuote}” Never add its estimates.`,
  ];
  if (words.length > 0)
    summary.push(
      found.length === 0
        ? `No tax break in the report has “${search}” in its name.`
        : `${found.length} tax break${found.length === 1 ? "" : "s"} match “${search}”.`,
    );
  summary.push(
    "Never add or compare these estimates with another state's: each state defines tax breaks its own way.",
  );
  return {
    place: name,
    report: t.title,
    publisher: t.publisher,
    edition: t.edition,
    units: t.unit,
    definitions: Object.fromEntries(t.definitions),
    adding_estimates: t.totalsQuote,
    totals_the_report_states: t.statedTotals.map(([label, amount]) => ({ label, amount })),
    checked: `${t.checks} printed totals checked against the lines${t.differs.length === 0 ? "" : `; differences in the report's own arithmetic: ${t.differs.join(" ")}`}`,
    ...(words.length > 0
      ? { matches: found.slice(0, MATCHES), more_matches: Math.max(0, found.length - MATCHES) }
      : { by_tax: largest }),
    summary,
    sources: [{ label: t.title, href }],
  };
}
