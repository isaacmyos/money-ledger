// Texas: the Comptroller's Tax Exemptions and Tax Incidence report (January 2025), a PDF whose ten
// exemption tables give each exemption's value for fiscal 2025 to 2030 (the school property tax's
// for tax years 2025 to 2030) in millions of dollars. Read from pdftotext's layout text
// (./layout.ts); every subtotal and total the tables print, the two summary tables (1 and 5) and
// the overview's two grand totals are checked against the lines read.
import { execFileSync } from "node:child_process";
import type {
  TaxBreakCell,
  TaxBreakCheck,
  TaxBreakColumn,
  TaxBreakTable,
} from "../../../schema/tax-breaks.ts";
import { sumFigures } from "../lib/cells.ts";
import type { TaxBreaksBody, TaxBreaksPlace } from "../lib/place.ts";
import { type ReadTable, readTable, segments, YEARS } from "./layout.ts";
import { fetchPlaceFile, type PlaceContext } from "../../lib/place-layer.ts";
import { pdfLayoutText } from "../../lib/pdf.ts";
import { sourceOf } from "../../lib/receipts.ts";
import { entryOf, firstOf, itemAt, lastOf } from "../../../shared/must.ts";

const PAGE = "https://comptroller.texas.gov/transparency/reports/tax-exemptions-and-incidence/";
const FILE =
  "https://comptroller.texas.gov/transparency/reports/tax-exemptions-and-incidence/2025/96-463.pdf";
const PUBLISHER = "Texas Comptroller of Public Accounts";
const TERMS =
  "Published by the Texas Comptroller of Public Accounts. The Comptroller's Privacy and Security policy (https://comptroller.texas.gov/about/policies/privacy.php) says: “Information on CPA's sites is public domain and may be copied and used as permitted by law, with the exception of pictures, official symbols, and registered service marked names and logos.” robots.txt allows /transparency/. Nothing was clicked or submitted.";
const FIRST_YEAR = 2025;

/** The report's tables of exemptions, with the tax each reduces and whether it lists sections. */
const TABLES: readonly { n: number; id: string; tax: string; title: string; refs: boolean }[] = [
  {
    n: 2,
    id: "sales-exemptions",
    tax: "Limited Sales and Use Tax",
    title: "Table 2: Value of Sales Tax Exemptions",
    refs: true,
  },
  {
    n: 3,
    id: "sales-service-exclusions",
    tax: "Limited Sales and Use Tax",
    title: "Table 3: Value of Selected Service Exclusions from the Sales Tax",
    refs: false,
  },
  {
    n: 4,
    id: "sales-discounts",
    tax: "Limited Sales and Use Tax",
    title: "Table 4: Sales Tax Discounts",
    refs: false,
  },
  {
    n: 6,
    id: "franchise-exemptions",
    tax: "Franchise Tax",
    title: "Table 6: Value of Franchise Tax Exemptions",
    refs: true,
  },
  {
    n: 7,
    id: "franchise-deductions-credits",
    tax: "Franchise Tax",
    title:
      "Table 7: Value of Franchise Tax Deductions, Exclusions, Special Accounting Methods, and Credits and Refunds",
    refs: true,
  },
  {
    n: 8,
    id: "motor-vehicle-sales",
    tax: "Motor Vehicle Sales and Use Tax",
    title: "Table 8: Value of Motor Vehicle Sales Tax Exemptions",
    refs: true,
  },
  {
    n: 9,
    id: "oil-production",
    tax: "Oil Production Tax",
    title: "Table 9: Value of Oil Production Tax Exemptions",
    refs: true,
  },
  {
    n: 10,
    id: "school-property",
    tax: "School Property Tax",
    title: "Table 10: Cost of School Property Tax Exemptions or Special Appraisals",
    refs: true,
  },
];

const fiscal: TaxBreakColumn[] = Array.from({ length: YEARS }, (_, k) => {
  const y = FIRST_YEAR + k;
  return {
    key: String(y),
    label: `Fiscal year ${y} (September ${y - 1} to August ${y})`,
    forecast: true,
  };
});
const taxYears: TaxBreakColumn[] = Array.from({ length: YEARS }, (_, k) => {
  const y = FIRST_YEAR + k;
  return { key: String(y), label: `Tax year ${y} (calendar year ${y})`, forecast: true };
});

/** A quote must be in the report's text, spaces aside, or the run stops. */
function quoted(flat: string, quote: string): string {
  if (!flat.includes(quote)) throw new Error(`Not in the report: "${quote}"`);
  return quote;
}

/** Each year's figure of a printed line, or a mark (which can't be checked). */
const figureAt = (v: readonly TaxBreakCell[], k: number): number => {
  const x = v[k];
  if (typeof x !== "number") throw new Error(`A printed total without a figure: ${String(x)}`);
  return x;
};

/**
 * A check per year: the printed figure against the sum of the figures it adds up. Each printed
 * figure is rounded to its last decimal, so the sum may differ by half a unit per line added and
 * half a unit for the total itself.
 */
function yearChecks(
  what: string,
  printed: readonly TaxBreakCell[],
  parts: readonly (readonly TaxBreakCell[])[],
  unit = 100_000,
): TaxBreakCheck[] {
  return printed.map((_, k) => {
    const cells = parts.map((p) => itemAt(p, k));
    const lines = cells.filter((c) => typeof c === "number").length;
    return {
      what: `${what}, ${FIRST_YEAR + k}`,
      printed: figureAt(printed, k),
      extracted: sumFigures(cells),
      tolerance: (unit / 2) * (lines + 1),
      differs: null,
    };
  });
}

function subtotalChecks(t: ReadTable, title: string): TaxBreakCheck[] {
  return t.subtotals
    .filter((s) => s.of.length > 0)
    .flatMap((s) =>
      yearChecks(`${title}, ${s.label}`, s.values, [
        ...s.of.map((i) => itemAt(t.rows, i).values),
        ...s.plus,
      ]),
    );
}

/** A summary table's lines by their first words ("Exemptions", "Total"). */
function summary(t: ReadTable, label: RegExp): TaxBreakCell[] {
  const hits = [...t.rows, ...t.subtotals.map((s) => ({ name: s.label, values: s.values }))].filter(
    (r) => label.test(r.name),
  );
  if (hits.length !== 1) throw new Error(`Table ${t.table}: ${hits.length} lines match ${label}`);
  return firstOf(hits).values;
}

const finalTotal = (t: ReadTable): TaxBreakCell[] => {
  const s = t.subtotals.filter((x) => /^Total\b/.test(x.label));
  return lastOf(s).values;
};

export const texas: TaxBreaksPlace = {
  placeId: "48",
  name: "Texas",
  folder: "tx",
  async build(ctx: PlaceContext) {
    const pdf = await fetchPlaceFile(
      ctx,
      "tx",
      "tax-exemptions-and-incidence-2025.pdf",
      FILE,
      "Tax Exemptions and Tax Incidence, January 2025",
    );
    const text = pdfLayoutText(pdf.path);
    if (!text.includes("Tax Exemptions & Tax Incidence January 2025"))
      throw new Error("Not the January 2025 report");
    // Quotes are checked against the plain text, where two-column pages read in order.
    const flat = execFileSync("pdftotext", [pdf.path, "-"], {
      encoding: "utf8",
      maxBuffer: 64 * 1024 * 1024,
    }).replace(/\s+/g, " ");
    const segs = segments(text);
    const read = new Map<number, ReadTable>();
    for (const n of [1, 2, 3, 4, 5, 6, 7, 8, 9, 10])
      read.set(
        n,
        readTable(
          n,
          segs.filter((s) => s.table === n),
          ![1, 3, 4, 5].includes(n),
        ),
      );
    const t = (n: number) => entryOf(read, n);

    const checks: TaxBreakCheck[] = [];
    const tables: TaxBreakTable[] = [];
    for (const spec of TABLES) {
      const r = t(spec.n);
      checks.push(...subtotalChecks(r, `Table ${spec.n}`));
      tables.push({
        id: spec.id,
        tax: spec.tax,
        title: `${spec.title}, ${spec.n === 10 ? "tax year" : "fiscal"} 2025 to 2030 (in millions of dollars)`,
        columns: spec.n === 10 ? taxYears : fiscal,
        rows: r.rows.map((x) => ({ ref: x.ref, name: x.name, group: x.group, values: x.values })),
        printed: r.subtotals.map((s) => ({ label: s.label, values: s.values })),
      });
    }
    // Table 1 sums the sales tax's three tables, Table 5 the franchise tax's.
    const t1 = t(1);
    const t5 = t(5);
    const t7 = t(7).subtotals;
    const section = (label: RegExp) => {
      const s = t7.filter((x) => label.test(x.label));
      if (s.length !== 1) throw new Error(`Table 7: ${s.length} totals match ${label}`);
      return firstOf(s).values;
    };
    const pairs: [string, TaxBreakCell[], TaxBreakCell[][]][] = [
      ["Table 1, Exemptions (Table 2's total)", summary(t1, /^Exemptions$/), [finalTotal(t(2))]],
      ["Table 1, Exclusions (Table 3's total)", summary(t1, /^Exclusions$/), [finalTotal(t(3))]],
      ["Table 1, Discounts (Table 4's total)", summary(t1, /^Discounts$/), [finalTotal(t(4))]],
      [
        "Table 1, Total",
        summary(t1, /^Total$/),
        [summary(t1, /^Exemptions$/), summary(t1, /^Exclusions$/), summary(t1, /^Discounts$/)],
      ],
      [
        "Table 5, Exemptions for for-profit and nonprofit entities (Table 6's total)",
        finalTotal(t(6)),
        [summary(t5, /For-Profit/), summary(t5, /Nonprofit/)],
      ],
      [
        "Table 5, Deductions (Table 7's deductions, discounts and exclusions)",
        summary(t5, /^Deductions$/),
        [section(/Deductions, Discounts and Exclusions/)],
      ],
      [
        "Table 5, Special Accounting Methods (Table 7's)",
        summary(t5, /^Special Accounting Methods$/),
        [section(/: Special Accounting Methods/)],
      ],
      [
        "Table 5, Credits and Refunds (Table 7's)",
        summary(t5, /^Credits and Refunds$/),
        [section(/: Credits and Refunds/)],
      ],
      [
        "Table 5, Total",
        summary(t5, /^Total$/),
        [
          "Exemptions: For-Profit",
          "Exemptions: Nonprofit",
          "^Deductions$",
          "^Special Accounting",
          "^Credits and Refunds$",
        ].map((l) => summary(t5, new RegExp(l))),
      ],
    ];
    for (const [what, printed, parts] of pairs) checks.push(...yearChecks(what, printed, parts));

    // The overview's two grand totals, in billions to two decimals.
    const overview = sumFigures([
      firstOf(finalTotal(t1)),
      firstOf(summary(t5, /^Total$/)),
      firstOf(finalTotal(t(8))),
      firstOf(finalTotal(t(9))),
    ]);
    checks.push(
      {
        what: "Overview, exemptions from the sales, franchise, motor vehicle sales and oil production taxes, fiscal 2025 (Tables 1, 5, 8 and 9)",
        printed: 71_220_000_000,
        extracted: overview,
        tolerance: 5_000_000 + 4 * 50_000,
        differs: null,
      },
      {
        what: "Overview, school district property tax exemptions or special appraisals, tax year 2025 (Table 10)",
        printed: 26_920_000_000,
        extracted: figureAt(finalTotal(t(10)), 0),
        tolerance: 5_000_000 + 50_000,
        differs: null,
      },
    );
    for (const c of checks)
      if (Math.abs(c.printed - c.extracted) > c.tolerance)
        throw new Error(`${c.what}: printed ${c.printed}, read ${c.extracted}`);

    const blankRefs = tables
      .flatMap((x) => x.rows)
      .filter(
        (r) =>
          r.values.every((v) => v === "na") && ["151.325", "171.1011(k)"].includes(r.ref ?? ""),
      );
    if (blankRefs.length !== 2)
      throw new Error(`Expected the report's two blank lines, found ${blankRefs.length}`);
    const marks = [...read.values()].flatMap((r) =>
      r.marks.map((m) => `${itemAt(r.rows, m.row).ref}${m.mark}`),
    );
    if (
      marks.join(" ") !==
      "171.002(b)** 171.651-171.665 - Subchapter M*** Subchapter O carryforward****"
    )
      throw new Error(`Table 7's footnote marks changed: ${marks.join(" ")}`);

    const unadjusted = quoted(
      flat,
      "The exemption estimates are unadjusted amounts, meaning that elimination or repeal of a specific exemption would not necessarily produce the dollar amounts cited in this report.",
    );
    const body: TaxBreaksBody = {
      report: {
        title: "Tax Exemptions & Tax Incidence, January 2025",
        publisher: PUBLISHER,
        edition: 2025,
        published: null,
        pageUrl: PAGE,
        fileUrl: FILE,
        reading: "pdf",
        unit: "The report gives each estimate in millions of dollars, to one decimal (a few lines of Table 3 to two); this page shows them in dollars.",
        small:
          "Negligible (the report's “*”: “Amount is negligible”; in Table 9, “Amount is either zero or negligible”)",
        definitions: [
          {
            term: "Exemptions, the report’s word for its tax expenditures",
            quote: quoted(
              flat,
              "The term “exemptions” as used in this overview includes exemptions, exclusions, discounts, deductions, special accounting methods, credits, refunds and special appraisals.",
            ),
            where: "Overview, note 1, page 1",
          },
          {
            term: "What an estimate measures",
            quote: quoted(
              flat,
              "Estimates of their values — that is, the cost to the state government in lower sales tax revenue collections — are provided in Table 1.",
            ),
            where: "Limited Sales and Use Tax, “Classifying Sales Tax Exemptions”, page 3",
          },
          {
            term: "Unadjusted amounts",
            quote: unadjusted,
            where: "Overview, “About the Estimates”, page 1",
          },
          {
            term: "Cannot be estimated",
            quote: quoted(
              flat,
              "Exemptions for which the value cannot be estimated due to insufficient data are marked “cbe.”",
            ),
            where: "Limited Sales and Use Tax, page 3",
          },
        ],
        totals: {
          stated: true,
          quote: unadjusted,
          where: "Overview, “About the Estimates”, page 1",
        },
      },
      tables,
      statedTotals: [
        {
          label:
            "Exemptions from the sales, franchise, motor vehicle sales and oil production taxes, fiscal year 2025",
          amount: 71_220_000_000,
          quote: quoted(
            flat,
            "franchise, motor vehicle sales and oil production taxes will amount to an estimated $71.22 billion.",
          ),
          where: "Overview, page 1",
        },
        {
          label:
            "Local school district property tax exemptions or special appraisals, tax year 2025",
          amount: 26_920_000_000,
          quote: quoted(
            flat,
            "Exemptions or special appraisals for local school district property taxes will amount to an estimated $26.92 billion in tax year 2025.",
          ),
          where: "Overview, page 1",
        },
      ],
      checks,
      notes: [
        "Texas's fiscal year runs from September 1 to August 31; the school property tax's figures are for tax years, which the report says are calendar years. Every year is an estimate made in January 2025.",
        "A section with parts (Table 2's “Items taxed by other law”, Table 6's federal exemptions under Section 171.063) is listed by its parts, under the section's name; the report's “Total for” lines are its subtotals, checked against the parts and not repeated in the table.",
        "Table 6 marks many nonprofit exemptions “Included with IRC 501(c)(3)” (or another part of Section 171.063): their value is counted in that line, and they are shown as counted in another line. Table 2's “**” says the same of Section 151.3595, counted with Section 151.359.",
        `Two lines are printed with no figure or mark, and are shown as no estimate: Section 151.325, whose description says “${quoted(flat, "This exemption is of no consequence as of June 30, 2020, as federal law prohibits state sales taxation of internet access service.")}”, and Section 171.1011(k).`,
        "Table 10 prints a dash, which it doesn't explain, for Section 23.231 (the circuit breaker limitation) in tax years 2027 to 2030; it is shown as no estimate.",
        `Table 7's notes: Section 171.002(b), “${quoted(flat, "Amount is reduced by amounts listed for other definitions of retail.")}” Subchapter M: “${quoted(flat, "Subchapter M expires Dec. 31, 2026.")}” The amounts for fiscal 2027 and after are for the carryforward of credits established before then. The Subchapter O line is likewise a carryforward of credits established before its repeal in 2008.`,
        "Table 10's notes 1 to 3 say those exemptions are optional or need local approval, that their state cost comes partly or only through the tax ceiling and the school funding formulas, and that the table shows their total local values.",
        "Table 10 adds the exemptions it can estimate separately and a figure for “Exemptions that cannot be separately estimated”; both lines are printed under the table, not listed as tax breaks.",
        `Table 8 lists the exemption for vehicles used for religious purposes under “182.088”; the report describes it under “${quoted(flat, "Section 152.088.")}”`,
        "Tables 1 and 5 summarize the sales and franchise taxes' tables; they are checked against them and not repeated.",
      ],
    };
    const sources = [
      sourceOf(
        "tax-breaks-tx-2025-report",
        {
          publisher: PUBLISHER,
          dataset: "Tax Exemptions & Tax Incidence, January 2025 (PDF, publication 96-463)",
          url: FILE,
          coversYear: 2025,
          terms: TERMS,
        },
        pdf.entry,
      ),
    ];
    return { body, sources };
  },
};
