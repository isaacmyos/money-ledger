// Ohio: the Department of Taxation's FY 2026-2027 Tax Expenditure Report (the Governor's
// executive budget appendix, published by the Office of Budget and Management), a PDF whose
// "FY 2026-2027 Tax Expenditure Estimates Table" gives every provision's revenue foregone to the
// General Revenue Fund for fiscal 2024 to 2027, in millions of dollars. Read from pdftotext's
// layout text; each tax's lines are checked against the table's printed total for the tax, the
// grand total, and the introduction's count of 177 tax expenditures.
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
import { capture, itemAt } from "../../../shared/must.ts";

const FILE =
  "https://archives.obm.ohio.gov/Files/Budget_and_Planning/Operating_Budget/Fiscal_Years_2026-2027/Tax%20Expenditure%20Report%202026-2027.pdf";
const PUBLISHER = "Ohio Department of Taxation, Tax Analysis Division";
const TERMS =
  "A State of Ohio public record, the tax expenditure appendix of the Governor's executive budget (R.C. 5703.48 and 107.03), served by the Office of Budget and Management's file archive (archives.obm.ohio.gov, whose robots.txt allows /Files/). The archive's footer links OBM's “Privacy Notice and Policies” on obm.ohio.gov, which answered every request from this site's agent with an error page on December 17, 2026, so no terms could be read (docs/data-terms.md, class C). Nothing was clicked or submitted.";
const MILLION = 1_000_000;
const YEARS = [2024, 2025, 2026, 2027];
const CELL = String.raw`(?:\$\s?-?[\d,]+\.\d|Minimal|N\/A)`;
const VALUES = new RegExp(String.raw`^(.*?)\s+(${CELL})\s+(${CELL})\s+(${CELL})\s+(${CELL})\s*$`);
const CODE = /\s{2,}[ABC](?:, [ABC])*\s*$/;
const ITEM = /^\s{0,3}(\d{1,2}\.\d{2})(?:\s+(.*))?$/;

/** The table's taxes in order: the heading the table prints, and its item number. */
const TAXES: readonly { n: number; tax: string; total: string }[] = [
  { n: 1, tax: "Sales & Use Tax", total: "Total Sales and Use Tax" },
  { n: 2, tax: "Individual Income Tax", total: "Total Income Tax" },
  { n: 3, tax: "Financial Institutions Tax", total: "Total Financial Institutions Tax" },
  { n: 4, tax: "Commercial Activity Tax", total: "Total Commercial Activity Tax" },
  { n: 5, tax: "Public Utility Excise Tax", total: "Total Public Utility Excise Tax" },
  { n: 6, tax: "Kilowatt Hour Tax", total: "Total Kilowatt Hour Tax" },
  { n: 7, tax: "Insurance Premium Taxes", total: "Total Insurance Premium Taxes" },
  {
    n: 8,
    tax: "Cigarette and Other Tobacco Products Taxes",
    total: "Total Cigarette and Other Tobacco Products Taxes",
  },
  { n: 9, tax: "Alcoholic Beverage Tax", total: "Total Alcoholic Beverage Tax" },
];

/** The report's marks: "Minimal" below its $1 million floor, "N/A" no estimate. */
function cell(text: string, where: string): TaxBreakCell {
  if (text === "Minimal") return "small";
  if (text === "N/A") return "na";
  const n = scaledDollars(text, MILLION);
  if (n === null) throw new Error(`${where}: not a figure: "${text}"`);
  return n;
}

interface Item {
  ref: string;
  name: string;
  group: string | null;
  cells: string[];
}

/** The estimates table's lines, from its heading to Appendix A. */
function tableLines(text: string): string[] {
  const lines = text.split("\n");
  const start = lines.findIndex(
    (l) => l.trim() === "FY 2026-2027 Tax Expenditure Estimates Table" && /^\S/.test(l),
  );
  const end = lines.findIndex(
    (l, i) => i > start && /^Appendix A: Property Tax Exemptions\s*$/.test(l),
  );
  if (start < 0 || end < 0) throw new Error("The estimates table wasn't found");
  return lines.slice(start + 1, end);
}

const furniture = (s: string): boolean =>
  s === "" ||
  /^Page \d+ of \d+/.test(s) ||
  s === "Tax Expenditure Report" ||
  s.startsWith("General Revenue Fund Revenue Foregone") ||
  s.startsWith("(dollars in millions)") ||
  /^FY 2024\s+FY 2025/.test(s) ||
  s === "Code";

/** Every item, its heading and figures, and the totals the table prints, by tax. */
function read(text: string): { items: Item[]; totals: Map<string, string[]>; grand: string[] } {
  const items: Item[] = [];
  const totals = new Map<string, string[]>();
  let grand: string[] | null = null;
  let group: string | null = null;
  let groupOpen = false;
  let orphan: { name: string; cells: string[] } | null = null;
  let pendingTotal: { label: string; cells: string[] } | null = null;
  const titles = new Set([
    "Sales and Use Tax",
    "Personal Income Tax",
    "Financial Institutions Tax",
    "Commercial Activity Tax",
    "Public Utilities Excise Tax",
    "Kilowatt Hour Tax",
    "Insurance Premium Taxes",
    "Cigarette and Other Tobacco Products Taxes",
    "Alcoholic Beverage Tax",
    "Grand Total All Taxes",
  ]);
  let footnote = false;
  const join = (a: string, b: string): string => (a.endsWith("-") ? `${a}${b}` : `${a} ${b}`);
  for (const raw of tableLines(text)) {
    // A page's footnotes run from their number, alone at the margin, to the page's footer.
    if (/^\d{1,2}$/.test(raw.trim()) && /^\s{0,2}\d/.test(raw)) footnote = true;
    if (/^Page \d+ of \d+/.test(raw.trim())) footnote = false;
    if (footnote) continue;
    const s = raw.replace(CODE, "").trim();
    if (furniture(s) || (/^\S/.test(raw) && titles.has(s))) continue;
    if (pendingTotal !== null) {
      // "Total Cigarette and Other Tobacco Products" / "Taxes".
      totals.set(join(pendingTotal.label, s), pendingTotal.cells);
      pendingTotal = null;
      continue;
    }
    const line = raw.replace(CODE, "");
    if (/^\s*[ABC](?:, [ABC])*\s*$/.test(raw)) continue;
    const v = VALUES.exec(line);
    const lead = line.trimStart();
    if (/^(Total |GRAND TOTAL)/.test(lead)) {
      if (!v) throw new Error(`A total without figures: ${s}`);
      const label = capture(v, 1).trim();
      const cells = [capture(v, 2), capture(v, 3), capture(v, 4), capture(v, 5)];
      if (label === "GRAND TOTAL ALL TAXES") grand = cells;
      else if (TAXES.some((t) => t.total === label)) totals.set(label, cells);
      else pendingTotal = { label, cells };
      group = null;
      continue;
    }
    if (TAXES.some((t) => lead.startsWith(t.tax)) && /^\s{0,2}\S/.test(raw) && !v) {
      // The tax's own line, and "-- continued" on later pages.
      group = lead.includes("continued") ? group : null;
      groupOpen = false;
      continue;
    }
    const m = ITEM.exec(v ? capture(v, 1) : line);
    if (m) {
      groupOpen = false;
      if (v) {
        if (orphan !== null) throw new Error(`Figures above ${m[1]} with its own figures`);
        items.push({
          ref: capture(m, 1),
          name: (m[2] ?? "").trim(),
          group,
          cells: [capture(v, 2), capture(v, 3), capture(v, 4), capture(v, 5)],
        });
      } else {
        // The figures and the first words sit on the line above the number (2.35).
        if (orphan === null) throw new Error(`Item ${m[1]} without figures`);
        items.push({
          ref: capture(m, 1),
          name: `${orphan.name} ${(m[2] ?? "").trim()}`.trim(),
          group,
          cells: orphan.cells,
        });
        orphan = null;
      }
      continue;
    }
    if (v) {
      if (orphan !== null) throw new Error(`Two lines of figures without an item: ${s}`);
      orphan = {
        name: capture(v, 1).trim(),
        cells: [capture(v, 2), capture(v, 3), capture(v, 4), capture(v, 5)],
      };
      continue;
    }
    const indent = line.length - lead.length;
    if (indent <= 2) {
      // A heading, perhaps over two lines.
      group = groupOpen && group !== null ? `${group} ${s}` : s;
      groupOpen = true;
      continue;
    }
    groupOpen = false;
    const last = items.at(-1);
    if (last === undefined) throw new Error(`Stray text: ${s}`);
    if (orphan !== null) orphan.name = join(orphan.name, s);
    else last.name = join(last.name, s);
  }
  if (orphan !== null) throw new Error(`Figures without an item: ${orphan.name}`);
  if (grand === null) throw new Error("The grand total wasn't found");
  return { items, totals, grand };
}

function quoted(flat: string, quote: string): string {
  if (!flat.includes(quote)) throw new Error(`Not in the report: "${quote}"`);
  return quote;
}

export const ohio: TaxBreaksPlace = {
  placeId: "39",
  name: "Ohio",
  folder: "oh",
  async build(ctx: PlaceContext) {
    const pdf = await fetchPlaceFile(
      ctx,
      "oh",
      "tax-expenditure-report-2026-2027.pdf",
      FILE,
      "FY 2026-2027 Tax Expenditure Report",
    );
    const text = pdfLayoutText(pdf.path);
    if (!text.includes("FY 2026-2027 Tax Expenditure Estimates Table"))
      throw new Error("Not the FY 2026-2027 report");
    const flat = text.replace(/\s+/g, " ");
    const { items, totals, grand } = read(text);
    const columns = YEARS.map((y) => ({
      key: `FY ${y}`,
      label: `Fiscal year ${y} (July ${y - 1} to June ${y})`,
      // The report was finished in October 2024: fiscal 2024 had ended, the rest are estimates ahead.
      forecast: y > 2024,
    }));
    const checks: TaxBreakCheck[] = [];
    const tables: TaxBreakTable[] = [];
    const grandParts: TaxBreakCell[][] = [];
    for (const t of TAXES) {
      const its = items.filter((x) => x.ref.startsWith(`${t.n}.`));
      its.forEach((x, k) => {
        if (Number(x.ref.split(".")[1]) !== k + 1)
          throw new Error(`${t.tax}: item ${x.ref} out of order`);
      });
      const printed = totals.get(t.total);
      if (printed === undefined) throw new Error(`${t.total} not found`);
      const rows: TaxBreakRow[] = its.map((x) => ({
        ref: x.ref,
        name: x.name.replace(/\s+/g, " ").replace(/ (\d{1,2})$/, (_, n: string) => ` (note ${n})`),
        group: x.group,
        values: x.cells.map((c) => cell(c, `${t.tax} ${x.ref}`)),
      }));
      const total = printed.map((c) => cell(c, t.total));
      YEARS.forEach((y, k) => {
        const cells = rows.map((r) => itemAt(r.values, k));
        const lines = cells.filter((c) => typeof c === "number").length;
        checks.push({
          what: `${t.total}, fiscal ${y}`,
          printed: total[k] as number,
          extracted: sumFigures(cells),
          // Each estimate is rounded to $100,000; half of it per line added, and the total's own.
          tolerance: 50_000 * (lines + 1),
          differs: null,
        });
      });
      grandParts.push(total);
      tables.push({
        id: t.tax
          .toLowerCase()
          .replace(/&/g, "and")
          .replace(/[^a-z0-9]+/g, "-")
          .replace(/-$/, ""),
        tax: t.tax === "Sales & Use Tax" ? "Sales and Use Tax" : t.tax,
        title: `FY 2026-2027 Tax Expenditure Estimates Table: ${t.tax} (General Revenue Fund revenue foregone, dollars in millions)`,
        columns,
        rows,
        printed: [{ label: t.total, values: total }],
      });
    }
    const grandCells = grand.map((c) => cell(c, "Grand total"));
    YEARS.forEach((y, k) =>
      checks.push({
        what: `Grand Total All Taxes, fiscal ${y} (the nine taxes' printed totals)`,
        printed: grandCells[k] as number,
        extracted: sumFigures(grandParts.map((p) => itemAt(p, k))),
        tolerance: 50_000 * (grandParts.length + 1),
        differs: null,
      }),
    );
    const count = Number(
      /This edition includes (\d+) different state tax expenditures/.exec(flat)?.[1],
    );
    checks.push({
      what: "Introduction, the number of state tax expenditures in this edition",
      printed: count,
      extracted: tables.reduce((s, t) => s + t.rows.length, 0),
      tolerance: 0,
      differs: null,
    });
    for (const c of checks)
      if (Math.abs(c.printed - c.extracted) > c.tolerance)
        throw new Error(`${c.what}: printed ${c.printed}, read ${c.extracted}`);

    const caveat = quoted(
      flat,
      "summing the tax expenditures by tax type and in total, the totals do not represent the revenues that would be gained by the GRF from repealing all the tax expenditures simultaneously.",
    );
    const body: TaxBreaksBody = {
      report: {
        title: "FY 2026-2027 Biennial Tax Expenditure Report",
        publisher: PUBLISHER,
        edition: 2026,
        published: null,
        pageUrl: FILE,
        fileUrl: FILE,
        reading: "pdf",
        unit: "The report gives each estimate in millions of dollars, rounded to the nearest $100,000; this page shows them in dollars.",
        small:
          "“Minimal”: the report rounds “estimates of $1 million or more” and lists smaller ones under “Tax expenditures with revenue impact below $1 million”",
        definitions: [
          {
            term: "Tax expenditure",
            quote: quoted(
              flat,
              "A “tax expenditure” means “a tax provision in the Revised Code that exempts, either in whole or in part, certain persons, income, goods, services, or property from the effect of taxes levied by the state, including but not limited to, tax deductions, exemptions, deferrals, exclusions, allowances, credits, reimbursements, and preferential tax rates” provided certain statutory criteria are met.",
            ),
            where: "Introduction, “Tax Expenditures in This Report”, page 7",
          },
          {
            term: "What an estimate measures",
            quote: quoted(
              flat,
              "the figures in this report do not represent the estimated revenue gain from repeal of each tax expenditure. Instead, the figures reflect reasonable estimates (rounded to the nearest $100,000 for estimates of $1 million or more) of the tax benefits realized by recipients of the tax expenditure’s benefits – what has been referred to as the “revenue foregone.”",
            ),
            where: "Introduction, “Quantifying Tax Expenditures”, page 9",
          },
          {
            term: "Only the General Revenue Fund",
            quote: quoted(
              flat,
              "By law, the Tax Expenditure Report includes only taxes the revenue from which are allocated in whole or in part to the GRF. Therefore, locally levied taxes are excluded from this report.",
            ),
            where: "Introduction, criterion 1, page 7",
          },
        ],
        totals: {
          stated: true,
          quote: caveat,
          where: "Introduction, “Quantifying Tax Expenditures”, page 10",
        },
      },
      tables,
      statedTotals: YEARS.slice(2).map((y) => ({
        label: `Grand total, all taxes, fiscal year ${y}`,
        amount: grandCells[YEARS.indexOf(y)] as number,
        quote: caveat,
        where: "Estimates table, Grand Total All Taxes, page 22",
      })),
      checks,
      notes: [
        "Estimates are of revenue foregone to the General Revenue Fund only, the state's main operating fund: the share of a tax that goes to other funds or to local governments isn't counted, and taxes that don't go to it (the motor fuel tax, for one) aren't in the report.",
        `A credit claimed against several taxes is listed once, under one tax, with all of them counted: “${quoted(flat, "Some tax expenditures apply to more than one tax. In most of these instances, the effects are combined and reported under a single tax so as not to be repetitive.")}”`,
        "“N/A” in the table is shown as no estimate. It is printed for the deductions for venture capital gains and for capital gains from the sale of business interests before fiscal 2027 (the report says each was first effective for tax year 2026), and for the expanded sales tax holiday (item 1.64) in fiscal 2024.",
        "Item 1.55's note 10 says the three-day sales tax holiday doesn't occur in a year when the expanded holiday (item 1.64) does.",
        "The report's Appendix A (the true value of real property exempted from property tax, and the State's reimbursements to local governments for three property tax exemptions) measures something else, by calendar year, and isn't listed here.",
        "Each line's data source code (A, B or C: the Department's returns, other government agencies, other sources) is in the report, not here.",
      ],
    };
    const sources = [
      sourceOf(
        "tax-breaks-oh-fy2026-2027-report",
        {
          publisher: PUBLISHER,
          dataset: "FY 2026-2027 Tax Expenditure Report (PDF, executive budget appendix)",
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
