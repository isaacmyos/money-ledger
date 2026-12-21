// California: the Department of Finance's 2026-27 Tax Expenditure Report (released November
// 2026), a PDF whose "Major Identifiable Tax Expenditures of $5 Million or More" tables give each
// provision's revenue loss for fiscal 2024-25 to 2028-29 in millions of dollars. Read from
// pdftotext's layout text; each table's lines are checked against the table's printed total for
// every year (the sales and use tax's local columns too, though only its State General Fund
// columns are kept), and two totals against the report's own text.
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
import { capture, entryOf, itemAt } from "../../../shared/must.ts";

const PAGE = "https://dof.ca.gov/forecasting/revenue-and-taxation/tax-expenditure-reports/";
const FILE =
  "https://dof.ca.gov/media/docs/forecasting/revenue-and-taxation/tax-expenditure-reports/2026-27-Tax-Expenditure-Report.pdf";
const PUBLISHER = "California Department of Finance";
const TERMS =
  "Published by the California Department of Finance (dof.ca.gov, whose robots.txt allows everything). Its Conditions of Use (https://dof.ca.gov/conditions-of-use/), the State's Use Policy of December 7, 2000, say “By visiting this website, you are accepting the policies and practices described in this Notice” and “information presented on this website, unless otherwise indicated, is considered in the public domain. It may be distributed or copied as permitted by law.” Accepted under the owner's standing decision on terms that bind by use (docs/data-terms.md). Nothing was clicked or submitted.";
const MILLION = 1_000_000;
const FIRST = 2024;
const CELL = String.raw`(?:(?:\$\s?)?-?\d[\d,]*(?:\.\d+)?|\*|-{1,2}|Minor)`;

/**
 * The report's tables: the heading each starts with, how many figures a line holds, which of them
 * are kept, the total's label, and where a long name puts its figures (on its first line, or on
 * its last line with the start of the name above).
 */
const TABLES: readonly {
  heading: string;
  id: string;
  tax: string;
  fund: string;
  figures: number;
  keep: (k: number) => boolean;
  total: string;
  figuresOnLast: boolean;
}[] = [
  {
    heading: "Personal Income Tax",
    id: "personal-income-tax",
    tax: "Personal Income Tax",
    fund: "State General Fund revenue loss",
    figures: 5,
    keep: () => true,
    total: "Personal Income Tax Total",
    figuresOnLast: false,
  },
  {
    heading: "Corporation Tax",
    id: "corporation-tax",
    tax: "Corporation Tax",
    fund: "State General Fund revenue loss",
    figures: 5,
    keep: () => true,
    total: "Corporation Tax Total",
    figuresOnLast: false,
  },
  {
    heading: "Sales and Use Taxes",
    id: "sales-and-use-taxes",
    tax: "Sales and Use Taxes",
    fund: "State General Fund revenue loss (the report's local revenue loss columns are left out)",
    figures: 10,
    keep: (k) => k % 2 === 0,
    total: "Sales and Use Taxes Total",
    figuresOnLast: true,
  },
  {
    heading: "Fuel Taxes",
    id: "fuel-taxes",
    tax: "Fuel Taxes",
    fund: "State Special Fund revenue loss",
    figures: 5,
    keep: () => true,
    total: "Fuel Taxes Total",
    figuresOnLast: true,
  },
];

/** The report's marks: "*" withheld under state privacy rules, "-" and "--" no figure, "Minor". */
function cell(text: string, where: string): TaxBreakCell {
  const t = text.replace(/\s+/g, "");
  if (t === "*" || t === "-" || t === "--") return "na";
  if (t === "Minor") return "small";
  const n = scaledDollars(t, MILLION);
  if (n === null) throw new Error(`${where}: not a figure: "${text}"`);
  return n;
}

/** Each table's body lines, across its pages, up to its total line (included). */
function bodies(text: string): Map<string, string[]> {
  const lines = text.split("\n");
  const out = new Map<string, string[]>();
  let current: string | null = null;
  let inBody = false;
  for (const l of lines) {
    const s = l.trim();
    if (s.startsWith("Major Identifiable Tax Expenditures of $5 Million or More")) {
      inBody = false;
      current = null;
      continue;
    }
    const head = TABLES.find((t) => s === t.heading || s === `${t.heading} (continued)`);
    if (head && !inBody) {
      current = head.heading;
      if (!out.has(current)) out.set(current, []);
      continue;
    }
    if (current === null) continue;
    if (/\b2024-25(\/e)?\s+(State\s+)?(General\s+)?/.test(s) && s.includes("2028-29")) {
      inBody = true;
      continue;
    }
    if (!inBody) continue;
    // Column heads under the years (the sales tax's "State General Local1 ... Fund").
    if (/^(State\s+){2,}|^General\s+Local|^Provision\s+Fund|^Fund$/.test(s)) continue;
    // A page's footnotes, or its page number, end its part of the table.
    if (
      /^\d{1,2}\s{1,}\S/.test(s) &&
      /^\s{0,16}\d/.test(l) &&
      !new RegExp(`${CELL}\\s*$`).test(s)
    ) {
      inBody = false;
      continue;
    }
    if (s.startsWith("* Due to") || /^\d{1,3}$/.test(s)) {
      inBody = false;
      continue;
    }
    entryOf(out, current).push(l);
    if (TABLES.some((t) => s.startsWith(t.total))) {
      inBody = false;
      current = null;
    }
  }
  return out;
}

const footnoted = (name: string): string =>
  name
    .replace(/\s+/g, " ")
    .trim()
    .replace(/(?<=[A-Za-z)])\/?(\d(?:,\d)*)$/, (_, n: string) => ` (note ${n})`);

function quoted(flat: string, quote: string): string {
  if (!flat.includes(quote)) throw new Error(`Not in the report: "${quote}"`);
  return quote;
}

export const california: TaxBreaksPlace = {
  placeId: "06",
  name: "California",
  folder: "ca",
  async build(ctx: PlaceContext) {
    const pdf = await fetchPlaceFile(
      ctx,
      "ca",
      "2026-27-tax-expenditure-report.pdf",
      FILE,
      "2026-27 Tax Expenditure Report",
    );
    const text = pdfLayoutText(pdf.path);
    if (!text.includes("2026-27 Tax Expenditure Report")) throw new Error("Not the 2026-27 report");
    const flat = text.replace(/\s+/g, " ");
    const found = bodies(text);
    const columns = Array.from({ length: 5 }, (_, k) => {
      const y = FIRST + k;
      const key = `${y}-${String(y + 1).slice(2)}`;
      // Released in November 2026: fiscal 2026-27 and later hadn't ended.
      return { key, label: `Fiscal year ${key} (July ${y} to June ${y + 1})`, forecast: y >= 2026 };
    });
    const tables: TaxBreakTable[] = [];
    const checks: TaxBreakCheck[] = [];
    const totals = new Map<string, TaxBreakCell[]>();
    for (const spec of TABLES) {
      const lines = found.get(spec.heading);
      if (lines === undefined || lines.length === 0)
        throw new Error(`${spec.heading}: table not found`);
      const tail = new RegExp(String.raw`^(.*?)((?:\s+${CELL}){${spec.figures}})\s*$`);
      const rows: { name: string; cells: string[] }[] = [];
      let pending = "";
      let total: string[] | null = null;
      for (const l of lines) {
        const m = tail.exec(l);
        const name = (m ? capture(m, 1) : l).trim().replace(/^\d\s{2,}/, "");
        if (m) {
          const cells = [
            ...capture(m, 2).matchAll(new RegExp(`(?<=\\s|^)${CELL}(?=\\s|$)`, "g")),
          ].map((c) => c[0]);
          if (cells.length !== spec.figures)
            throw new Error(`${spec.tax}: ${cells.length} figures in "${l}"`);
          if (name.startsWith(spec.total)) {
            total = cells;
            continue;
          }
          rows.push({ name: `${pending} ${name}`.trim(), cells });
          pending = "";
        } else if (name !== "") {
          if (spec.figuresOnLast) pending = `${pending} ${name}`.trim();
          else {
            const last = rows.at(-1);
            if (last === undefined) throw new Error(`${spec.tax}: stray text "${name}"`);
            last.name = `${last.name} ${name}`;
          }
        }
      }
      if (pending !== "") throw new Error(`${spec.tax}: text left over: ${pending}`);
      if (total === null) throw new Error(`${spec.total} not found`);
      // Every printed column is checked, kept or not, so a misread line can't hide in either.
      for (let k = 0; k < spec.figures; k++) {
        const cells = rows.map((r) => cell(itemAt(r.cells, k), spec.tax));
        const year = Math.floor(spec.figures === 10 ? k / 2 : k);
        const which = spec.figures === 10 ? (k % 2 === 0 ? ", State General Fund" : ", local") : "";
        checks.push({
          what: `${spec.total}${which}, ${itemAt(columns, year).key}`,
          printed: cell(itemAt(total, k), spec.total) as number,
          extracted: sumFigures(cells),
          // Each estimate is printed to the nearest million or coarser; half a million per line.
          tolerance: 500_000 * (cells.filter((c) => typeof c === "number").length + 1),
          differs: null,
        });
      }
      const kept = (cells: string[]) =>
        cells.filter((_, k) => spec.keep(k)).map((c) => cell(c, spec.tax));
      totals.set(spec.id, kept(total));
      const out: TaxBreakRow[] = rows.map((r) => ({
        ref: null,
        name: footnoted(r.name),
        group: null,
        values: kept(r.cells),
      }));
      tables.push({
        id: spec.id,
        tax: spec.tax,
        title: `Major Identifiable Tax Expenditures of $5 Million or More: ${spec.tax}, ${spec.fund} (dollars in millions)`,
        columns,
        rows: out,
        printed: [{ label: spec.total, values: kept(total) }],
      });
    }
    // The report's text states two of the totals, in billions.
    const at = (id: string, k: number) => entryOf(totals, id)[k] as number;
    checks.push(
      {
        what: "State Revenue Losses: personal income tax expenditures costing over $5 million, 2026-27 ($74.8 billion)",
        printed: 74_800_000_000,
        extracted: at("personal-income-tax", 2),
        // The text gives the figure to $0.1 billion.
        tolerance: 100_000_000,
        differs: null,
      },
      {
        what: "State Revenue Losses: sales and use tax expenditures costing over $5 million, 2026-27 ($15.7 billion)",
        printed: 15_700_000_000,
        extracted: at("sales-and-use-taxes", 2),
        // The text gives the figure to $0.1 billion.
        tolerance: 100_000_000,
        differs: null,
      },
    );
    for (const c of checks)
      if (Math.abs(c.printed - c.extracted) > c.tolerance)
        throw new Error(`${c.what}: printed ${c.printed}, read ${c.extracted}`);
    quoted(flat, "reduce 2026-27 Personal Income Tax General Fund revenues by $74.8 billion");
    quoted(flat, "totaling $15.7 billion in 2026-27");

    const adding = quoted(
      flat,
      "Since each tax expenditure is measured separately and independently of other tax provisions, the fiscal impact of individual tax expenditures when added together may significantly overstate the fiscal impact to the state if all the tax expenditures were repealed.",
    );
    const body: TaxBreaksBody = {
      report: {
        title: "2026-27 Tax Expenditure Report",
        publisher: PUBLISHER,
        edition: 2026,
        published: null,
        pageUrl: PAGE,
        fileUrl: FILE,
        reading: "pdf",
        unit: "The report gives each estimate in millions of dollars, mostly rounded to the nearest million or coarser; this page shows them in dollars.",
        small: "“Minor”, which the report uses once and doesn’t define",
        definitions: [
          {
            term: "Tax expenditure (the law's definition)",
            quote: quoted(
              flat,
              'Section 13305 defines tax expenditure as "a credit, deduction, exclusion, exemption, or any other tax benefit as provided for by the state."',
            ),
            where: "Definitions, page 7",
          },
          {
            term: "What the estimates are",
            quote: quoted(
              flat,
              "The estimates listed in this report are intended as a general indication of revenue losses from tax expenditure programs.",
            ),
            where: "Revenue Estimates, page 8",
          },
          {
            term: "Which tax expenditures are listed",
            quote: quoted(
              flat,
              "A comprehensive list of tax expenditures with an annual cost exceeding $5 million.",
            ),
            where: "Introduction, page 6",
          },
        ],
        totals: { stated: true, quote: adding, where: "Revenue Estimates, page 9" },
      },
      tables,
      statedTotals: [
        {
          label:
            "Personal income tax expenditures costing over $5 million, General Fund, fiscal 2026-27",
          amount: at("personal-income-tax", 2),
          quote: adding,
          where: "Expenditure Tables, Personal Income Tax Total, page 17",
        },
        {
          label:
            "Sales and use tax expenditures costing over $5 million, State General Fund, fiscal 2026-27",
          amount: at("sales-and-use-taxes", 2),
          quote: adding,
          where: "Expenditure Tables, Sales and Use Taxes Total, page 20",
        },
      ],
      checks,
      notes: [
        "The report lists only tax expenditures costing $5 million or more a year. Its figures for 2024-25 and later are all marked as estimates.",
        "The sales and use tax table also gives the revenue loss of local governments for each year; only the State General Fund's columns are shown here, so the table keeps one measure. The local columns were checked against their printed totals too.",
        "The fuel taxes' figures are losses to state special funds, not the General Fund.",
        "Figures the report withholds under state privacy rules (“*”), and dashes, are shown as no estimate; two sales tax lines are marked “Unknown losses”. The report's property tax table gives no figures at all and isn't listed.",
        "A provision in both the personal income and corporation taxes is listed under the tax with the greater loss, except five shown in both (the charitable contribution deduction, the research and development credit, like-kind exchanges, life insurance contract proceeds and wildfire settlements); a footnote says where a line includes the other tax.",
      ],
    };
    const sources = [
      sourceOf(
        "tax-breaks-ca-2026-27-report",
        {
          publisher: PUBLISHER,
          dataset: "2026-27 Tax Expenditure Report (PDF)",
          url: FILE,
          coversYear: 2027,
          terms: TERMS,
        },
        pdf.entry,
      ),
    ];
    return { body, sources };
  },
};
