// North Carolina: the Department of Revenue's Biennial Tax Expenditure Report 2025 (published
// January 2026), a PDF whose every provision carries its estimates for fiscal years 2025-26 and
// 2026-27 in millions of dollars. Read from pdftotext's layout text, chapter by chapter; each
// chapter's lines are checked against the report's own Table 1 (the number of provisions, those
// under $100,000, those unavailable, and the sum of the estimates of $100,000 and over).
import type {
  TaxBreakCell,
  TaxBreakCheck,
  TaxBreakRow,
  TaxBreakTable,
} from "../../../schema/tax-breaks.ts";
import { scaledDollars, sumFigures } from "../lib/cells.ts";
import type { TaxBreaksBody, TaxBreaksPlace } from "../lib/place.ts";
import { fetchPlaceFile, type PlaceContext } from "../../lib/place-layer.ts";
import { pdfLayoutText } from "../../lib/pdf.ts";
import { sourceOf } from "../../lib/receipts.ts";
import { capture, firstOf, itemAt, lastOf, must } from "../../../shared/must.ts";

const PAGE = "https://www.ncdor.gov/news/reports-and-statistics/biennial-tax-expenditure-report";
const FILE =
  "https://www.ncdor.gov/documents/reports/north-carolina-biennial-tax-expenditure-report-2025pdf/open";
const PUBLISHER = "North Carolina Department of Revenue, Tax Research & Equity Division";
const TERMS =
  "A public record of the State of North Carolina, published on the Department of Revenue's website. The site's footer links the State's Disclaimer & Terms of Use (https://www.nc.gov/disclaimer-terms-use), which set North Carolina law and allow non-commercial copying (docs/data-terms.md: State of North Carolina, class B, law only, accepted by the site owner on December 15, 2026). Nothing was clicked or submitted.";
const MILLION = 1_000_000;

/**
 * The report's chapters in order: the heading as printed, the tax as Table 1 names it, and how
 * many provisions Table 1 leaves out of its count (Individual Income Tax: the “Government
 * retirement income under Bailey decision” provision, its Note 1).
 */
const CHAPTERS: readonly { heading: string; tax: string; leftOut: number }[] = [
  { heading: "Privilege Taxes (Article 2)", tax: "Privilege Tax", leftOut: 0 },
  { heading: "Tobacco Products Tax (Article 2A)", tax: "Tobacco Products Tax", leftOut: 0 },
  {
    heading: "Alcoholic Beverage License and Excise Taxes (Article 2C)",
    tax: "Alcoholic Beverage Tax",
    leftOut: 0,
  },
  { heading: "Franchise Tax (Article 3)", tax: "Franchise Tax", leftOut: 0 },
  {
    heading: "Corporation Income Tax (Article 4, Part 1)",
    tax: "Corporation Income Tax",
    leftOut: 0,
  },
  {
    heading: "Various Incentive Tax Credits",
    tax: "Various Tax Incentives (Articles 3B through 3L)",
    leftOut: 0,
  },
  {
    heading: "Individual Income Tax (Article 4, Part 2)",
    tax: "Individual Income Tax",
    leftOut: 1,
  },
  { heading: "Sales and Use Tax (Article 5)", tax: "Sales and Use Tax", leftOut: 0 },
  { heading: "Highway Use Tax (Article 5A)", tax: "Highway Use Tax", leftOut: 0 },
  { heading: "Scrap Tire Disposal Tax (Article 5B)", tax: "Scrap Tire Disposal Tax", leftOut: 0 },
  { heading: "White Goods Disposal Tax (Article 5C)", tax: "White Goods Disposal Tax", leftOut: 0 },
  { heading: "Severance Tax (Article 5I)", tax: "Severance Tax", leftOut: 0 },
  {
    heading: "Transportation Commerce Tax (Article 5J)",
    tax: "Transportation Commerce Tax",
    leftOut: 0,
  },
  {
    heading: "Taxes on Insurance Companies (Article 8B)",
    tax: "Taxes on Insurance Companies",
    leftOut: 0,
  },
  {
    heading: "Excise Tax on Conveyances (Article 8E)",
    tax: "Excise Stamp Tax on Conveyances",
    leftOut: 0,
  },
  {
    heading: "Excise Tax on Motor Fuels (Article 36C) and Alternative Fuels (Article 36D)",
    tax: "Excise Taxes on Motor Fuels",
    leftOut: 0,
  },
];
const END = "Appendix A: Federal Tax Expenditure Flow-Through Items";

const slug = (s: string): string =>
  s
    .toLowerCase()
    .replace(/\(.*?\)/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

/** An estimate as printed after "Estimate (in $millions):". */
function estimate(text: string, where: string): TaxBreakCell {
  const t = text.trim();
  if (/^less than 0\.1$/i.test(t)) return "small";
  if (
    /^(unavailable )?[–-]? ?included in item #\d+$/i.test(t.replace(/^Unavailable\s*[–-]\s*/i, ""))
  )
    return "incl";
  if (/^unavailable$/i.test(t)) return "na";
  if (/^no net negative impact(; see note)?$/i.test(t)) return "none";
  const n = scaledDollars(t, MILLION);
  if (n === null) throw new Error(`${where}: not an estimate: "${t}"`);
  return n;
}

/** A line that stands alone at the left margin, as chapter headings do. */
const headingAt = (lines: readonly string[], heading: string, from: number): number => {
  // A long heading may wrap onto a second line.
  const i = lines.findIndex(
    (l, n) =>
      n >= from &&
      /^\S/.test(l) &&
      (l.trim() === heading || `${l.trim()} ${(lines[n + 1] ?? "").trim()}` === heading),
  );
  if (i < 0) throw new Error(`Chapter heading not found: ${heading}`);
  return i;
};

interface Item {
  ref: string;
  name: string;
  group: string | null;
  values: [TaxBreakCell, TaxBreakCell];
}

/** The provisions of one chapter's lines. */
function items(lines: readonly string[], chapter: string): Item[] {
  const out: Item[] = [];
  let group: string | null = null;
  let i = 0;
  const groupWords =
    /^(Exemptions|Exclusions|Deductions|Tax Credits|Credits|Refunds|Caps|Preferential tax rates|Preferential Rates|Discounts|Other|Exemptions and Exclusions)$/;
  while (i < lines.length) {
    const line = itemAt(lines, i);
    if (groupWords.test(line.trim()) && /^\S/.test(line)) group = line.trim();
    const start = /^\s{0,6}(\d{1,3})\.\s+(\S.*)$/.exec(line);
    // An item's number and name, then its citation within a few lines.
    const cite = start ? lines.slice(i + 1, i + 6).findIndex((l) => /^\s*Citations?:/.test(l)) : -1;
    if (start === null || cite < 0) {
      i++;
      continue;
    }
    const name = [capture(start, 2), ...lines.slice(i + 1, i + 1 + cite).map((l) => l.trim())]
      .filter((s) => s !== "")
      .join(" ")
      .replace(/\s+/g, " ");
    let j = i + 1 + cite;
    const found: string[] = [];
    while (j < lines.length && found.length < 2) {
      const l = itemAt(lines, j);
      if (
        /^\s{0,6}\d{1,3}\.\s+\S/.test(l) &&
        lines.slice(j + 1, j + 6).some((x) => /^\s*Citations?:/.test(x))
      )
        break;
      const m = /FY2[56]-2[67] Estimate \(in \$millions\):\s*(.*)$/.exec(l);
      if (m) {
        let v = capture(m, 1).trim();
        // A mark that wraps onto the next line ("no net negative impact; see" / "note").
        if (/;\s*see$/.test(v)) v = `${v} ${itemAt(lines, j + 1).trim()}`;
        found.push(v);
      }
      j++;
    }
    if (found.length !== 2)
      throw new Error(`${chapter} ${start[1]}. ${name}: ${found.length} estimates`);
    out.push({
      ref: capture(start, 1),
      name,
      group,
      values: [
        estimate(firstOf(found), `${chapter} ${start[1]}`),
        estimate(itemAt(found, 1), `${chapter} ${start[1]}`),
      ],
    });
    i = j;
  }
  const refs = out.map((x) => Number(x.ref));
  if (refs.some((r, n) => r !== n + 1))
    throw new Error(`${chapter}: item numbers skip: ${refs.join(",")}`);
  return out;
}

interface SummaryRow {
  count: number;
  sum: number;
  small: number;
  unavailable: number;
}

/** Table 1's rows in the report's order, and its totals. */
function tableOne(text: string): { rows: SummaryRow[]; totals: SummaryRow } {
  const start = text.indexOf(
    "Table 1. Summary of tax expenditure estimates for FY2025-26 by tax type\n\n",
  );
  const end = text.indexOf("Table 1 Notes", start);
  if (start < 0 || end < 0) throw new Error("Table 1 not found");
  const lines = text.slice(start, end).split("\n");
  const rows: SummaryRow[] = [];
  let totals: SummaryRow | null = null;
  lines.forEach((l, n) => {
    const t = /^\s*Totals\s+(\d+)\s+(\d+)\s+(\d+)\s*$/.exec(l);
    if (t) {
      const sum = /^\s*([\d,]+\.\d)\s*$/.exec(itemAt(lines, n - 1));
      if (!sum) throw new Error("Table 1's sum isn't above its Totals line");
      totals = {
        count: Number(t[1]),
        sum: must(scaledDollars(capture(sum, 1), MILLION), "Table 1's sum"),
        small: Number(t[2]),
        unavailable: Number(t[3]),
      };
      return;
    }
    const m = /\s(\d+)\s+([\d,]+\.\d|0)\s+(\d+)\s+(\d+)\s*$/.exec(l);
    if (m)
      rows.push({
        count: Number(m[1]),
        sum: must(scaledDollars(capture(m, 2), MILLION), `the sum in "${l}"`),
        small: Number(m[3]),
        unavailable: Number(m[4]),
      });
  });
  if (totals === null) throw new Error("Table 1's totals not found");
  if (rows.length !== CHAPTERS.length) throw new Error(`Table 1 has ${rows.length} rows`);
  return { rows, totals };
}

/** A quote must be in the report's text, spaces aside, or the run stops. */
function quoted(text: string, quote: string): string {
  const flat = (s: string) => s.replace(/\s+/g, " ");
  if (!flat(text).includes(quote)) throw new Error(`Not in the report: "${quote}"`);
  return quote;
}

export const northCarolina: TaxBreaksPlace = {
  placeId: "37",
  name: "North Carolina",
  folder: "nc",
  async build(ctx: PlaceContext) {
    const pdf = await fetchPlaceFile(
      ctx,
      "nc",
      "biennial-tax-expenditure-report-2025.pdf",
      FILE,
      "Biennial Tax Expenditure Report 2025",
    );
    const text = pdfLayoutText(pdf.path);
    if (!/North Carolina\s+Biennial Tax\s+Expenditure Report\s+2025/.test(text))
      throw new Error("Not the 2025 report");
    const lines = text.split("\n");
    const toc = lines.findIndex(
      (l) => /^\s*Introduction\s*$/.test(l) && l.startsWith("Introduction"),
    );
    const starts = CHAPTERS.map((c) => headingAt(lines, c.heading, toc));
    const end = headingAt(lines, END, lastOf(starts));
    const summary = tableOne(text);

    const columns = [2025, 2026].map((y) => ({
      key: `FY${String(y).slice(2)}-${String(y + 1).slice(2)}`,
      label: `Fiscal year ${y}-${String(y + 1).slice(2)} (July ${y} to June ${y + 1})`,
      forecast: true,
    }));
    const tables: TaxBreakTable[] = [];
    const checks: TaxBreakCheck[] = [];
    CHAPTERS.forEach((c, n) => {
      const its = items(
        lines.slice(starts[n], n + 1 < starts.length ? itemAt(starts, n + 1) : end),
        c.tax,
      );
      const want = itemAt(summary.rows, n);
      const first = its.map((x) => x.values[0]);
      // Table 1 adds the estimates of $100,000 and over, and counts the rest.
      const counted = its.length - c.leftOut;
      const kept =
        c.leftOut === 0 ? first : first.filter((_, k) => !itemAt(its, k).name.includes("Bailey"));
      if (kept.length !== counted) throw new Error(`${c.tax}: the left-out provision wasn't found`);
      const at = `Table 1, ${c.tax}`;
      checks.push(
        {
          what: `${at}, number of tax expenditures`,
          printed: want.count,
          extracted: counted,
          tolerance: 0,
          differs: null,
        },
        {
          what: `${at}, sum of estimates of $100,000 and over, FY2025-26`,
          printed: want.sum,
          extracted: sumFigures(kept),
          // The printed sum is the sum of the printed, rounded estimates.
          tolerance: 0,
          differs: null,
        },
      );
      if (its.length === 0) return;
      const rows: TaxBreakRow[] = its.map((x) => ({
        ref: x.ref,
        name: x.name,
        group: x.group,
        values: [...x.values],
      }));
      tables.push({ id: slug(c.tax), tax: c.tax, title: c.heading, columns, rows, printed: [] });
    });
    const all = tables.flatMap((t) => t.rows);
    checks.push({
      what: "Table 1, Totals, sum of estimates of $100,000 and over, FY2025-26",
      printed: summary.totals.sum,
      extracted: sumFigures(
        all.filter((r) => !r.name.includes("Bailey")).map((r) => firstOf(r.values)),
      ),
      tolerance: 0,
      differs: null,
    });
    checks.push({
      what: "Table 1, Totals, number of tax expenditures",
      printed: summary.totals.count,
      extracted: all.length - 1,
      tolerance: 0,
      differs: null,
    });

    const note2 =
      "The sum of the estimates is provided for comparative purposes only. It should not be interpreted as the total gain to state revenue from eliminating all tax expenditures listed in this report. The total impact may be larger or smaller than this amount, depending on the interactions of the various tax expenditures.";
    const body: TaxBreaksBody = {
      report: {
        title: "North Carolina Biennial Tax Expenditure Report 2025",
        publisher: PUBLISHER,
        edition: 2025,
        published: null,
        pageUrl: PAGE,
        fileUrl: FILE,
        reading: "pdf",
        unit: "The report gives each estimate in millions of dollars, to one decimal; this page shows them in dollars.",
        small: "Less than $100,000 (the report's “less than 0.1” million)",
        definitions: [
          {
            term: "Tax expenditure",
            quote: quoted(
              text,
              "A tax expenditure is defined as an exemption, exclusion, deduction, allowance, credit, refund, preferential tax rate or other device that reduces the amount of tax revenue which otherwise would be collected.",
            ),
            where: "Introduction, “Defining Tax Expenditures for this Study”, page 1",
          },
          {
            term: "Estimates",
            quote: quoted(
              text,
              "Estimates of the cost of tax expenditures are provided for Fiscal Year 2025-26 and Fiscal Year 2026-27.",
            ),
            where: "Introduction, page 1",
          },
          {
            term: "Unavailable",
            quote: quoted(
              text,
              "In some cases, sufficient data were not available to allow estimation of the value of an expenditure. In these cases, the expenditure estimate is designated as “unavailable.”",
            ),
            where: "Introduction, “Measuring the Fiscal Effects of Tax Expenditures”",
          },
        ],
        totals: { stated: true, quote: quoted(text, note2), where: "Table 1, Note 2, page 3" },
      },
      tables,
      statedTotals: [
        {
          label: "Sum of the estimates of $100,000 and over, fiscal year 2025-26 (Table 1)",
          amount: summary.totals.sum,
          quote: note2,
          where: "Table 1, page 3",
        },
      ],
      checks,
      notes: [
        "Table 1 leaves one Individual Income Tax provision out of its count, as its Note 1 says: “Government retirement income under Bailey decision”. It is listed here with the others.",
        "The report's federal provisions that flow through to North Carolina's income taxes (its Appendix A) are not in its Table 1 and are not listed here.",
        "Provisions the report says have “no net negative impact” are shown without a figure, as not applicable; those “included in” another item's estimate say so.",
      ],
    };
    const sources = [
      sourceOf(
        "tax-breaks-nc-2025-report",
        {
          publisher: PUBLISHER,
          dataset: "North Carolina Biennial Tax Expenditure Report 2025 (PDF, January 2026)",
          url: FILE,
          coversYear: 2026,
          terms: TERMS,
        },
        pdf.entry,
      ),
    ];
    return { body, sources };
  },
};
