// Massachusetts: the Department of Revenue's Tax Expenditure Budget for fiscal 2027, published in
// the Governor's FY27 Budget Recommendation (budget.digital.mass.gov). The site's pages are built
// from data files the site itself serves (Gatsby page-data JSON), read here as the site's own
// tables: the summary by tax, each tax's categories for fiscal 2023 to 2027, and each category's
// items with their fiscal 2027 estimate. Every category's items are checked against its printed
// fiscal 2027 figure, every tax's categories against its printed total for each year, and the
// taxes against the budget's grand total.
import type {
  TaxBreakCell,
  TaxBreakCheck,
  TaxBreakRow,
  TaxBreakTable,
} from "../../../schema/tax-breaks.ts";
import { z } from "zod";
import { checkJson, parseJson } from "../../../shared/read-json.ts";
import { scaledDollars, sumFigures } from "../lib/cells.ts";
import type { TaxBreaksBody, TaxBreaksPlace } from "../lib/place.ts";
import { type Fetched } from "../../lib/fetch/index.ts";
import { fetchPlaceFile, type PlaceContext } from "../../lib/place-layer.ts";
import { sourceOf } from "../../lib/receipts.ts";
import { firstOf, itemAt, lastOf } from "../../../shared/must.ts";

const SITE = "https://budget.digital.mass.gov/govbudget/fy27";
const PAGE = `${SITE}/tax-expenditure-budget/`;
const PUBLISHER = "Massachusetts Department of Revenue (Governor's FY27 Budget Recommendation)";
const TERMS =
  "Published on the Governor's budget website (budget.digital.mass.gov), whose footer links the mass.gov Site Policies (https://www.mass.gov/massgov-site-policies), which ask nothing of the user (docs/data-terms.md). The figures were read from the data files the site's own pages load. Its robots.txt answers with the site's own “Not Found” page (HTTP 403), which RFC 9309 treats as no rules. Nothing was clicked or submitted.";
const MILLION = 1_000_000;
const YEARS = [
  "fyFourYearsAgo",
  "fyThreeYearsAgo",
  "fyTwoYearsAgo",
  "fyOneYearsAgo",
  "fyThisYear",
] as const;
const FISCAL = [2023, 2024, 2025, 2026, 2027];
const TAXES = [
  { slug: "personal-income-tax", tax: "Personal Income Tax", id: "personal-income-tax" },
  { slug: "corporate-excise-tax", tax: "Corporate Excise Tax", id: "corporate-excise-tax" },
  { slug: "sales-tax", tax: "Sales Tax", id: "sales-tax" },
] as const;

/**
 * Where the budget's own printed figure doesn't equal its own lines, by name and amount, so a new
 * difference still stops the run.
 */
const DIFFERS: Readonly<Record<string, { by: number; text: string }>> = {
  "Corporate Excise Tax, total of its categories, fiscal 2027": {
    by: 26_700_000,
    text: "The corporate excise's printed fiscal 2027 total ($3,840.3 million) leaves out its one negative category, Deferrals of Gross Income (−$26.7 million); its categories as printed add to $3,813.6 million.",
  },
};

/** The five fiscal-year columns of a table row; rows carry other fields too. */
const row5 = z.looseObject({
  fyFourYearsAgo: z.string(),
  fyThreeYearsAgo: z.string(),
  fyTwoYearsAgo: z.string(),
  fyOneYearsAgo: z.string(),
  fyThisYear: z.string(),
} satisfies Record<(typeof YEARS)[number], z.ZodString>);
const taxPage = z.object({
  content: z.object({
    summaryTable: z.object({
      total: row5,
      data: z.array(
        z.object({
          taxExpenditures: z.array(
            z.object({
              summaryTable: z.object({
                data: z.array(
                  row5.extend({ taxExpenditureName: z.string(), taxExpenditureNumber: z.string() }),
                ),
              }),
            }),
          ),
        }),
      ),
    }),
  }),
});
const categoryPage = z.object({
  content: z.object({
    title: z.string(),
    summaryTable: z.object({ data: z.array(row5) }),
    detailsTable: z.object({
      data: z.array(
        z.object({
          data: z.object({
            taxItemNumber: z.string(),
            taxItemName: z.string(),
            fyThisYear: z.string(),
          }),
        }),
      ),
    }),
  }),
});
const indexPage = z.object({
  content: z.object({
    totalTable: z.object({ total: row5 }),
    summaryTable: z.object({ data: z.array(z.object({ taxType: z.string(), total: row5 })) }),
  }),
});
/** Only the page's presence matters: its text is quoted from the PDF report. */
const textPage = z.object({
  introduction: z.unknown().optional(),
  content: z.unknown().optional(),
});

const slug = (s: string): string =>
  s
    .toLowerCase()
    .replace(/&/g, "and")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
const dataUrl = (path: string) => `${SITE}/page-data/tax-expenditure-budget/${path}page-data.json`;

/** The site's own data file for a page; only `result.data` is used. */
function pageData<S extends z.ZodType>(f: Fetched, schema: S): z.output<S> {
  const where = f.path;
  const page = parseJson(
    f.bytes.toString("utf8"),
    z.object({ result: z.object({ data: z.unknown() }) }),
    where,
  );
  return checkJson(page.result.data, schema, where);
}

/** A printed figure in millions, or one of the budget's marks. */
function cell(text: string, where: string): TaxBreakCell {
  const t = text.replace(/<[^>]+>/g, "").trim();
  if (t === "Negligible") return "small";
  if (t === "N.A." || t === "") return "na";
  if (t === "Expired" || t === "Not Active") return "none";
  if (/^included in /i.test(t)) return "incl";
  const n = scaledDollars(t, MILLION);
  if (n === null) throw new Error(`${where}: not a figure: "${text}"`);
  return n;
}

/** Every paragraph of text in a page's data. */
function paragraphs(o: unknown): string[] {
  if (typeof o === "string") return [];
  if (Array.isArray(o)) return o.flatMap(paragraphs);
  if (o !== null && typeof o === "object") {
    const r = o as Record<string, unknown>;
    const own =
      typeof r.content === "string"
        ? [
            r.content
              .replace(/<[^>]+>/g, "")
              .replace(/\s+/g, " ")
              .trim(),
          ]
        : [];
    return [...own, ...Object.values(r).flatMap(paragraphs)];
  }
  return [];
}

function quoted(text: string, quote: string): string {
  if (!text.includes(quote)) throw new Error(`Not in the budget: "${quote}"`);
  return quote;
}

export const massachusetts: TaxBreaksPlace = {
  placeId: "25",
  name: "Massachusetts",
  folder: "ma",
  async build(ctx: PlaceContext) {
    const files: Fetched[] = [];
    const fetchPage = async <S extends z.ZodType>(
      path: string,
      name: string,
      schema: S,
    ): Promise<z.output<S>> => {
      const f = await fetchPlaceFile(
        ctx,
        "ma",
        `${name}.json`,
        dataUrl(path),
        `FY27 Tax Expenditure Budget page data: ${name}`,
      );
      files.push(f);
      return pageData(f, schema);
    };
    const index = await fetchPage("", "index", indexPage);
    const intro = await fetchPage("introduction/", "introduction", textPage);
    const text = paragraphs(intro).join(" ");

    const checks: TaxBreakCheck[] = [];
    const tables: TaxBreakTable[] = [];
    const taxTotals: TaxBreakCell[][] = [];
    for (const t of TAXES) {
      const page = await fetchPage(`${t.slug}/`, t.slug, taxPage);
      const cats = page.content.summaryTable.data.flatMap((d) =>
        d.taxExpenditures.flatMap((e) => e.summaryTable.data),
      );
      const total = YEARS.map((y) => cell(page.content.summaryTable.total[y], `${t.tax} total`));
      const listed = index.content.summaryTable.data.find((d) => d.taxType === t.tax);
      if (listed === undefined) throw new Error(`${t.tax} isn't in the budget's summary`);
      YEARS.forEach((y, k) => {
        const cells = cats.map((c) => cell(c[y], `${t.tax} ${c.taxExpenditureName}`));
        checks.push({
          what: `${t.tax}, total of its categories, fiscal ${FISCAL[k]}`,
          printed: total[k] as number,
          extracted: sumFigures(cells),
          tolerance: 50_000 * (cells.length + 1),
          differs: null,
        });
        checks.push({
          what: `${t.tax}, the budget's summary table against the tax's own page, fiscal ${FISCAL[k]}`,
          printed: cell(listed.total[y], t.tax) as number,
          extracted: total[k] as number,
          tolerance: 0,
          differs: null,
        });
      });
      taxTotals.push(total);
      const rows: TaxBreakRow[] = [];
      const printed: TaxBreakTable["printed"] = [];
      for (const c of cats) {
        const cat = await fetchPage(
          `${t.slug}/${slug(c.taxExpenditureName)}/`,
          `${t.slug}--${slug(c.taxExpenditureName)}`,
          categoryPage,
        );
        if (cat.content.title !== c.taxExpenditureName)
          throw new Error(`${c.taxExpenditureName}: the page is "${cat.content.title}"`);
        const items = cat.content.detailsTable.data.map((d) => d.data);
        const own = cell(firstOf(cat.content.summaryTable.data).fyThisYear, c.taxExpenditureName);
        if (own !== cell(c.fyThisYear, c.taxExpenditureName))
          throw new Error(`${c.taxExpenditureName}: its page and its tax's page differ`);
        const values = items.map((i) =>
          cell(i.fyThisYear, `${c.taxExpenditureName} ${i.taxItemNumber}`),
        );
        checks.push({
          what: `${t.tax}, ${c.taxExpenditureNumber} ${c.taxExpenditureName}, fiscal 2027`,
          printed: own as number,
          extracted: sumFigures(values),
          tolerance: 50_000 * (values.filter((v) => typeof v === "number").length + 1),
          differs: null,
        });
        items.forEach((i, k) =>
          rows.push({
            ref: i.taxItemNumber,
            name: i.taxItemName
              .replace(/<[^>]+>/g, "")
              .replace(/\s+/g, " ")
              .trim(),
            group: c.taxExpenditureName,
            values: [itemAt(values, k)],
          }),
        );
        printed.push({ label: `${c.taxExpenditureNumber} ${c.taxExpenditureName}`, values: [own] });
      }
      printed.push({ label: `Total ${t.tax}`, values: [itemAt(total, 4)] });
      tables.push({
        id: t.id,
        tax: t.tax,
        title: `Fiscal Year 2027 Tax Expenditure Budget: ${t.tax} (in millions)`,
        columns: [
          { key: "FY2027", label: "Fiscal year 2027 (July 2026 to June 2027)", forecast: true },
        ],
        rows,
        printed,
      });
    }
    const grand = YEARS.map((y) => cell(index.content.totalTable.total[y], "grand total"));
    YEARS.forEach((_, k) =>
      checks.push({
        what: `Tax Expenditure Budget Summary, Total, fiscal ${FISCAL[k]} (the three taxes' totals)`,
        printed: grand[k] as number,
        extracted: sumFigures(taxTotals.map((x) => itemAt(x, k))),
        tolerance: 50_000 * 4,
        differs: null,
      }),
    );
    for (const c of checks) {
      if (Math.abs(c.printed - c.extracted) <= c.tolerance) continue;
      const known = DIFFERS[c.what];
      if (known === undefined || c.printed - c.extracted !== known.by)
        throw new Error(`${c.what}: printed ${c.printed}, read ${c.extracted}`);
      c.differs = known.text;
    }

    const caveat = quoted(
      text,
      "Therefore, the combined cost of several tax expenditure items may be different from the total of the cost of the separate tax expenditure items.",
    );
    const body: TaxBreaksBody = {
      report: {
        title: "Fiscal Year 2027 Tax Expenditure Budget",
        publisher: PUBLISHER,
        edition: 2027,
        published: null,
        pageUrl: PAGE,
        fileUrl: PAGE,
        reading: "html",
        unit: "The budget gives each estimate in millions of dollars, to one decimal; this page shows them in dollars.",
        small: "“Negligible”, which the budget doesn't define further",
        definitions: [
          {
            term: "Tax expenditure (the law's definition)",
            quote: quoted(
              text,
              "“state tax revenue foregone as a direct result of any general or special law which allows exemptions, deferrals, deductions from or credits against taxes imposed on income, businesses and corporations, financial institutions, insurance and sales but excluding revenue foregone as a direct result of any general or special law which allows a personal income tax exemption. Sales that do not involve tangible personal property shall not result in tax expenditures under this definition.”",
            ),
            where: "Part I, Introduction (MGL Ch. 29, Sec. 1)",
          },
          {
            term: "What an estimate leaves out",
            quote: quoted(
              text,
              "First, most revenue loss estimates have been made without taking into account how repeal of a provision might change taxpayer behavior.",
            ),
            where: "Part I, Introduction, caveats",
          },
          {
            term: "The totals",
            quote: quoted(
              text,
              "particular caution is appropriate with respect to the tax expenditure budget's totals for expenditures for particular taxes. Not only do these totals reflect the imprecision of the specific estimates, but they also omit those items for which no estimates were available.",
            ),
            where: "Part I, Introduction, caveats",
          },
        ],
        totals: { stated: true, quote: caveat, where: "Part I, Introduction, caveats" },
      },
      tables,
      statedTotals: [
        {
          label: "Tax Expenditure Budget Summary, total of the three taxes, fiscal year 2027",
          amount: grand[4] as number,
          quote: caveat,
          where: "Tax Expenditure Budget Summary",
        },
      ],
      checks,
      notes: [
        "The budget lists each tax break's estimate for fiscal 2027 on its category's page; its figures for fiscal 2023 to 2026 are given here only as the categories' and taxes' printed totals, which are checked against each other.",
        "Lines the budget marks “included in” another item are shown as counted in another line; “N.A.” as no estimate; “Expired” as not in effect.",
        "The corporate excise section also covers the other business excises (financial institutions, insurance companies, security corporations), as the budget's introduction says.",
        "The personal income tax estimates don't reflect the federal law of July 2025 (the budget says so: “due to time constraints”); some corporate excise items do.",
      ],
    };
    const sources = files.map((f) => {
      const name = lastOf(f.entry.path.split("/")).replace(/\.json$/, "");
      return sourceOf(
        `tax-breaks-ma-fy2027-${name}`,
        {
          publisher: PUBLISHER,
          dataset: `Fiscal Year 2027 Tax Expenditure Budget, the website's page data: ${name.replace("--", ", ")}`,
          url: f.entry.url,
          coversYear: 2027,
          terms: TERMS,
        },
        f.entry,
      );
    });
    return { body, sources };
  },
};
