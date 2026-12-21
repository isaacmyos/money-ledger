// New York: the Annual Report on New York State Tax Expenditures for fiscal year 2027, by the
// Department of Taxation and Finance and the Division of the Budget, which the department
// publishes as web pages with one table per tax (and as a PDF). Each page's table is read cell by
// cell from its HTML: estimates in millions of dollars to one decimal, for five historical years
// and a forecast year. The report prints totals only in its cross-article credits table (each
// credit's total across the taxes it is claimed under); every one is checked against its lines.
import type {
  TaxBreakCheck,
  TaxBreakColumn,
  TaxBreakRow,
  TaxBreakTable,
} from "../../../schema/tax-breaks.ts";
import { cellOf, sumFigures } from "../lib/cells.ts";
import type { TaxBreaksBody, TaxBreaksPlace } from "../lib/place.ts";
import { fetchPlaceFile, type PlaceContext } from "../../lib/place-layer.ts";
import { sourceOf } from "../../lib/receipts.ts";
import { capture, firstOf, itemAt } from "../../../shared/must.ts";

const BASE = "https://www.tax.ny.gov/data/stats/ter/fiscal-year27/";
const PUBLISHER = "New York State Department of Taxation and Finance and Division of the Budget";
const TERMS =
  "A public record of the State of New York, published on the Department of Taxation and Finance's website with no license attached. The site's disclaimer (https://www.tax.ny.gov/help/tech/disclaimer.htm) is a notice about accuracy and links and asks nothing of a reader. The robots.txt allows the pages read. Nothing was clicked or submitted.";
const MILLION = 1_000_000;
// "D/": the Tax Law prohibits disclosing individual taxpayer information (Table 7's legend).
const MARKS = { "*": "small", "--": "none", "N/A": "na", "D/": "na", "": "na" } as const;

type YearKind = "tax" | "calendar" | "fiscal" | "column";

/** The report's eight tables, each on its own page. */
const PAGES: readonly { page: string; table: number; tax: string; years: YearKind }[] = [
  { page: "personal-income-tax", table: 1, tax: "Personal income tax", years: "tax" },
  {
    page: "corporate-franchise-tax",
    table: 2,
    tax: "Corporate franchise tax (Article 9-A)",
    years: "tax",
  },
  { page: "insurance-tax", table: 3, tax: "Insurance tax (Article 33)", years: "tax" },
  {
    page: "corporation-tax",
    table: 4,
    tax: "Corporation and utilities taxes (Article 9)",
    years: "tax",
  },
  {
    page: "sales-and-use-tax",
    table: 5,
    tax: "Sales and use tax (State portion)",
    years: "calendar",
  },
  { page: "petroleum-business-tax", table: 6, tax: "Petroleum business tax", years: "calendar" },
  { page: "real-estate-transfer-tax", table: 7, tax: "Real estate transfer tax", years: "fiscal" },
  {
    page: "cross-article-tax-credits",
    table: 8,
    tax: "Credits under more than one tax",
    years: "column",
  },
];

const decode = (s: string): string =>
  s
    .replace(/<sup\b[\s\S]*?<\/sup>/gi, "")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&rsquo;|&#8217;/g, "’")
    .replace(/&ndash;|&#8211;/g, "–")
    .replace(/&mdash;/g, "—")
    .replace(/&sect;/g, "§")
    .replace(/&#(\d+);/g, (_, d: string) => String.fromCodePoint(Number(d)))
    .replace(/\s+/g, " ")
    .trim();

/** A row's cells, header or data, in order. */
const cellsOf = (row: string): { th: boolean; text: string }[] =>
  [...row.matchAll(/<(t[hd])\b[^>]*>([\s\S]*?)<\/t[hd]>/gi)].map((m) => ({
    th: capture(m, 1).toLowerCase() === "th",
    text: decode(capture(m, 2)),
  }));

function columnOf(head: string, kind: YearKind): TaxBreakColumn {
  const forecast = head.startsWith("Forecast ");
  const y = head.replace(/^Forecast /, "");
  const label =
    kind === "fiscal"
      ? `State fiscal year ${y} (April to March)`
      : kind === "tax"
        ? `Tax year ${y}`
        : kind === "calendar"
          ? `Calendar year ${y}`
          : `Year ${y}, as the table heads it`;
  return { key: head, label: forecast ? `${label}, forecast` : label, forecast };
}

/** The page's numbered table: its caption, columns kept, and rows. */
function tableOf(html: string, n: number): { caption: string; heads: string[]; rows: string[] } {
  const table = [...html.matchAll(/<table\b[\s\S]*?<\/table>/gi)]
    .map((m) => m[0])
    .find((t) =>
      new RegExp(`<caption[^>]*>\\s*Table ${n}:`).test(
        t.replace(/<(?!caption|\/caption)[^>]+>/g, ""),
      ),
    );
  if (table === undefined) throw new Error(`Table ${n} not found`);
  const captioned = /<caption[^>]*>([\s\S]*?)<\/caption>/i.exec(table);
  if (captioned === null) throw new Error(`Table ${n} has no caption`);
  const caption = decode(capture(captioned, 1));
  const rows = [...table.matchAll(/<tr\b[\s\S]*?<\/tr>/gi)].map((m) => m[0]);
  const heads = cellsOf(firstOf(rows)).map((c) => c.text);
  return { caption, heads, rows: rows.slice(1) };
}

/**
 * Printed totals that differ from the report's own lines beyond rounding, by table, item and
 * column: the lines are kept as printed, and the difference is said.
 */
const DIFFERS: Readonly<Record<string, string>> = {
  "8 12 2018":
    "The report's 2018 total for the Empire State film and commercial credits is $1.4 million less than its lines add to (the film post-production credit's personal income tax line is $1.4 million).",
};

const differs = (table: number, ref: string, head: string, gap: number, tolerance: number) => {
  const known = DIFFERS[`${table} ${ref} ${head}`] ?? null;
  if (Math.abs(gap) > tolerance !== (known !== null))
    throw new Error(
      `Table ${table} item ${ref} ${head}: a printed total ${known === null ? "differs from" : "now matches"} its lines`,
    );
  return known;
};

const YEAR_HEAD = /^(Forecast )?\d{4}(–\d{4})?$/;

/**
 * Tables 1 to 7: numbered tax items under section headings. A numbered item may head lettered
 * parts: with no figures of its own it is their heading; with figures, it is their printed
 * subtotal, kept as printed and checked against them.
 */
function mainTable(
  html: string,
  p: (typeof PAGES)[number],
): { table: TaxBreakTable; checks: TaxBreakCheck[] } {
  const { caption, heads, rows } = tableOf(html, p.table);
  if (heads[0] !== "Tax item") throw new Error(`Table ${p.table}: first column is ${heads[0]}`);
  const keep = heads.map((h, i) => (YEAR_HEAD.test(h) ? i : -1)).filter((i) => i >= 0);
  const extra = heads.filter((h, i) => i > 0 && !keep.includes(i));
  if (extra.some((h) => !["Reliability level", "Data source year(s)"].includes(h)))
    throw new Error(`Table ${p.table}: unexpected columns ${extra.join(", ")}`);
  let group: string | null = null;
  let parent: { ref: string; name: string; row: TaxBreakRow | null; parts: TaxBreakRow[] } | null =
    null;
  const out: TaxBreakRow[] = [];
  const printed: TaxBreakTable["printed"] = [];
  const checks: TaxBreakCheck[] = [];
  const close = () => {
    const open = parent;
    if (open?.row == null || open.parts.length === 0) return;
    // The parent's figures are the parts' subtotal: printed, not a tax break of its own.
    out.splice(out.indexOf(open.row), 1);
    const label = `${open.ref}. ${open.name} (subtotal of its parts)`;
    printed.push({ label, values: open.row.values });
    open.row.values.forEach((v, k) => {
      if (typeof v !== "number") return;
      const parts = open.parts.map((x) => itemAt(x.values, k));
      const extracted = sumFigures(parts);
      const tolerance = 100_000 * parts.length;
      const head = itemAt(heads, itemAt(keep, k));
      checks.push({
        what: `Table ${p.table}, ${open.ref}. ${open.name}, ${head}`,
        printed: v,
        extracted,
        tolerance,
        differs: differs(p.table, open.ref, head, v - extracted, tolerance),
      });
    });
  };
  for (const r of rows) {
    const cells = cellsOf(r);
    const label = cells[0]?.text ?? "";
    const empty = cells.slice(1).every((c) => c.text === "");
    const numbered = /^(\d+)\.\s+(.+)$/.exec(label);
    const lettered = /^([a-z])\.\s+(.+)$/.exec(label);
    if (numbered || (empty && !lettered)) {
      close();
      parent = null;
    }
    if (empty && numbered) {
      parent = { ref: capture(numbered, 1), name: capture(numbered, 2), row: null, parts: [] };
      continue;
    }
    if (empty) {
      group = label;
      continue;
    }
    if (numbered === null && (lettered === null || parent === null))
      throw new Error(`Table ${p.table}: not an item: ${cells.map((c) => c.text).join(" | ")}`);
    if (cells.length !== heads.length)
      throw new Error(`Table ${p.table} ${label}: ${cells.length} cells`);
    const values = keep.map((i) => cellOf(itemAt(cells, i).text, MILLION, MARKS));
    if (numbered !== null) {
      const row: TaxBreakRow = {
        ref: capture(numbered, 1),
        name: capture(numbered, 2),
        group,
        values,
      };
      out.push(row);
      parent = { ref: capture(numbered, 1), name: capture(numbered, 2), row, parts: [] };
    } else if (lettered !== null && parent !== null) {
      // A lettered line is a part of the numbered item above it.
      const row: TaxBreakRow = {
        ref: `${parent.ref}${capture(lettered, 1)}`,
        name: capture(lettered, 2),
        group: parent.name,
        values,
      };
      out.push(row);
      parent.parts.push(row);
    }
  }
  close();
  return {
    table: {
      id: p.page,
      tax: p.tax,
      title: caption,
      columns: keep.map((i) => columnOf(itemAt(heads, i), p.years)),
      rows: out,
      printed,
    },
    checks,
  };
}

/**
 * Table 8: each numbered credit (and its lettered parts), a line per tax it is claimed under, and
 * the credit's printed total, checked against its lines.
 */
function crossArticle(
  html: string,
  p: (typeof PAGES)[number],
): { table: TaxBreakTable; checks: TaxBreakCheck[] } {
  const { caption, heads, rows } = tableOf(html, p.table);
  const keep = heads.map((h, i) => (YEAR_HEAD.test(h) ? i : -1)).filter((i) => i >= 0);
  if (keep.length !== heads.length - 1)
    throw new Error(`Table 8: unexpected columns ${heads.join(", ")}`);
  const out: TaxBreakRow[] = [];
  const checks: TaxBreakCheck[] = [];
  let credit: { ref: string; name: string; first: number } | null = null;
  let part: string | null = null;
  for (const r of rows) {
    const cells = cellsOf(r);
    const label = cells[0]?.text ?? "";
    const values = cells.slice(1);
    const numbered = /^(\d+)\.\s+(.+)$/.exec(label);
    const lettered = /^([a-z])\.\s+(.+)$/.exec(label);
    if (numbered && values.every((v) => v.text === "")) {
      credit = { ref: capture(numbered, 1), name: capture(numbered, 2), first: out.length };
      part = null;
      continue;
    }
    if (credit === null) throw new Error(`Table 8: a line before any credit: ${label}`);
    if (lettered && values.every((v) => v.text === "")) {
      part = `${lettered[1]}. ${lettered[2]}`;
      continue;
    }
    if (values.length !== keep.length)
      throw new Error(`Table 8 ${credit.ref} ${label}: ${values.length} values`);
    const cellsIn = values.map((v) => cellOf(v.text, MILLION, MARKS));
    if (label === "Total") {
      const { ref, name, first } = credit;
      const lines = out.slice(first);
      keep.forEach((_, k) => {
        const printed = itemAt(cellsIn, k);
        if (typeof printed !== "number") return;
        const parts = lines.map((l) => itemAt(l.values, k));
        const extracted = sumFigures(parts);
        // Each line is rounded to $0.1 million, and "*" lines are under it.
        const tolerance = 100_000 * parts.length;
        const head = itemAt(heads, itemAt(keep, k));
        checks.push({
          what: `Table 8, ${ref}. ${name}, total, ${head}`,
          printed,
          extracted,
          tolerance,
          differs: differs(8, ref, head, printed - extracted, tolerance),
        });
      });
      continue;
    }
    const sub = part === null ? "" : `, ${part.replace(/^[a-z]\.\s+/, "")}`;
    out.push({
      ref: part === null ? credit.ref : `${credit.ref}${part.slice(0, 1)}`,
      name: `${credit.name}${sub}: ${label.charAt(0).toLowerCase()}${label.slice(1)}`,
      group: `${credit.ref}. ${credit.name}`,
      values: cellsIn,
    });
  }
  return {
    table: {
      id: p.page,
      tax: p.tax,
      title: caption,
      columns: keep.map((i) => columnOf(itemAt(heads, i), p.years)),
      rows: out,
      printed: [],
    },
    checks,
  };
}

/** A quote must be on the page, spaces aside, or the run stops. */
function quoted(html: string, quote: string): string {
  if (!decode(html).includes(quote)) throw new Error(`Not on the page: "${quote}"`);
  return quote;
}

export const newYork: TaxBreaksPlace = {
  placeId: "36",
  name: "New York",
  folder: "ny",
  async build(ctx: PlaceContext) {
    const index = await fetchPlaceFile(
      ctx,
      "ny",
      "index.htm",
      BASE,
      "Tax expenditure report, fiscal year 2027: contents",
    );
    const use = await fetchPlaceFile(
      ctx,
      "ny",
      "use-of-this-report.htm",
      `${BASE}use-of-this-report.htm`,
      "Use of this report and data limitations",
    );
    const indexHtml = index.bytes.toString("utf8");
    const useHtml = use.bytes.toString("utf8");
    if (!decode(indexHtml).includes("Updated: February 17, 2026"))
      throw new Error("The report's date has changed");
    const tables: TaxBreakTable[] = [];
    const checks: TaxBreakCheck[] = [];
    const fetched = [index, use];
    for (const p of PAGES) {
      const f = await fetchPlaceFile(
        ctx,
        "ny",
        `${p.page}.htm`,
        `${BASE}${p.page}.htm`,
        `Tax expenditure estimates: ${p.tax}`,
      );
      fetched.push(f);
      const html = f.bytes.toString("utf8");
      const x = p.table === 8 ? crossArticle(html, p) : mainTable(html, p);
      tables.push(x.table);
      checks.push(...x.checks);
    }
    if (checks.length < 50) throw new Error(`Only ${checks.length} printed totals checked`);

    const where = "Use of this report and data limitations";
    const body: TaxBreaksBody = {
      report: {
        title: "Annual Report on New York State Tax Expenditures, Fiscal Year 2027",
        publisher: PUBLISHER,
        edition: 2027,
        published: "2026-02-17",
        pageUrl: BASE,
        fileUrl: BASE,
        reading: "html",
        unit: "The report gives each estimate in millions of dollars, to one decimal; this page shows them in dollars.",
        small: "Less than $0.1 million",
        definitions: [
          {
            term: "Tax expenditure",
            quote: quoted(
              useHtml,
              "tax expenditures in this report are defined as features of the Tax Law that by exemption, exclusion, deduction, allowance, credit, preferential tax rate, deferral, or other statutory device, reduce the amount of taxpayers’ liabilities to the State by providing either economic incentives or tax relief to particular classes of persons or entities, to achieve a public purpose",
            ),
            where: `${where} (as defined by the Executive Law)`,
          },
          {
            term: "What an estimate measures",
            quote: quoted(
              useHtml,
              "The cost of a tax expenditure, or the tax expenditure revenue estimate, is the amount by which a tax expenditure reduces taxpayers’ liability to the state for a taxable year or on a calendar year basis if a taxable year basis is not appropriate.",
            ),
            where,
          },
          {
            term: "Forecast years",
            quote: quoted(
              useHtml,
              "Forecasted estimates project the cost of a tax expenditure as reflected in the Tax Law as it was in effect on January 1, 2026. The forecasted estimates do not reflect changes proposed in the Executive Budget.",
            ),
            where,
          },
        ],
        totals: {
          stated: false,
          quote: quoted(
            useHtml,
            "because the expenditure estimates are measured separately and independently, individual tax expenditures cannot be summed",
          ),
          where,
        },
      },
      tables,
      statedTotals: [],
      checks,
      notes: [
        "The report's tables hold historical years and a forecast; the years are tax years, calendar years or State fiscal years depending on the tax, as each column says.",
        "Credits claimed under more than one tax are listed once per tax; the report's total for each such credit is checked against its lines and not repeated here.",
        "A blank cell in the report (the cross-article credits' 2023 column, where only personal income tax data were available) is shown as no estimate.",
      ],
    };
    const sources = fetched.map((f) => {
      const page = f.entry.url.slice(BASE.length).replace(/\.htm$/, "") || "contents";
      return sourceOf(
        `tax-breaks-ny-fy2027-${page}`,
        {
          publisher: PUBLISHER,
          dataset: `Annual Report on New York State Tax Expenditures, Fiscal Year 2027 (web edition, updated February 17, 2026): ${f.entry.label}`,
          url: f.entry.url,
          coversYear: 2026,
          terms: TERMS,
        },
        f.entry,
      );
    });
    return { body, sources };
  },
};
