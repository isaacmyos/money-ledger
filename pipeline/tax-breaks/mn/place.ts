// Minnesota: the Department of Revenue's 2026 Tax Expenditure Budget summary list, a spreadsheet
// of every provision with its estimate for fiscal years 2026 to 2029, in dollars. The 2026 report
// itself is behind a document link that answers automated requests with a block page, so its
// definitions are quoted from the 2024 edition, the latest one that could be read; the
// department's criteria and method come from the same statute (Minn. Stat. 270C.11) in both.
import type { TaxBreakCell, TaxBreakRow, TaxBreakTable } from "../../../schema/tax-breaks.ts";
import { readFirstSheet } from "../../lib/xlsx.ts";
import type { TaxBreaksBody, TaxBreaksPlace } from "../lib/place.ts";
import { fetchPlaceFile, type PlaceContext } from "../../lib/place-layer.ts";
import { pdfLayoutText } from "../../lib/pdf.ts";
import { sourceOf } from "../../lib/receipts.ts";
import { itemAt } from "../../../shared/must.ts";

const PAGE = "https://www.revenue.state.mn.us/tax-expenditure-reports";
const LIST = "https://www.revenue.state.mn.us/sites/default/files/2026-11/2026-summary-list.xlsx";
const REPORT_2024 =
  "https://www.revenue.state.mn.us/sites/default/files/2025-01/2024-tax-expenditure-budget-162024-revision.pdf";
const PUBLISHER = "Minnesota Department of Revenue, Tax Research Division";
const TERMS =
  "A public record of the State of Minnesota, published on the Department of Revenue's website with no license attached. The site's robots.txt allows the files read; its policies ask nothing of a reader. Nothing was clicked or submitted.";

const YEARS = [2026, 2027, 2028, 2029];
/** The list is dated October 2026: fiscal 2026 (to June 2026) had ended, the rest hadn't. */
const ENDED = 2026;

const slug = (s: string): string =>
  s
    .toLowerCase()
    .replace(/&/g, "and")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

function cell(text: string | undefined, where: string): TaxBreakCell {
  const t = (text ?? "").trim();
  if (t === "*") return "small";
  if (t === "N/A") return "na";
  if (/^Estimate in Item \d+\.\d+\.\d+$/.test(t)) return "incl";
  const n = Number(t);
  if (t === "" || !Number.isFinite(n))
    throw new Error(`${where}: not a figure or a known mark: "${t}"`);
  const whole = Math.round(n);
  if (Math.abs(n - whole) > 1e-6) throw new Error(`${where}: not whole dollars: ${t}`);
  return whole;
}

/** A quote must be found in the report's text, spaces aside, or the run stops. */
function quoted(text: string, quote: string): string {
  const flat = (s: string) => s.replace(/\s+/g, " ");
  if (!flat(text).includes(quote)) throw new Error(`Not in the 2024 report: "${quote}"`);
  return quote;
}

export const minnesota: TaxBreaksPlace = {
  placeId: "27",
  name: "Minnesota",
  folder: "mn",
  async build(ctx: PlaceContext) {
    const list = await fetchPlaceFile(
      ctx,
      "mn",
      "2026-summary-list.xlsx",
      LIST,
      "2026 Tax Expenditure Summary List",
    );
    const r24 = await fetchPlaceFile(
      ctx,
      "mn",
      "2024-tax-expenditure-budget.pdf",
      REPORT_2024,
      "2024 Tax Expenditure Budget",
    );
    const text24 = pdfLayoutText(r24.path);
    const rows = readFirstSheet(list.bytes);

    const title = rows[0]?.cells.get("A") ?? "";
    if (!title.startsWith("2026 Tax Expenditure Summary List"))
      throw new Error(`Unexpected title: ${title}`);
    const head = itemAt(rows, 1).cells;
    const want = [
      "Provision",
      "Tax Type",
      "New Number",
      "Detail",
      "Enacted",
      ...YEARS.map((y) => `FY ${y}`),
    ];
    const got = ["A", "B", "C", "D", "E", "F", "G", "H", "I"].map((c) => head.get(c) ?? "");
    if (got.join("|") !== want.join("|")) throw new Error(`Unexpected columns: ${got.join(" | ")}`);
    const foot = rows.map((r) => r.cells.get("A") ?? "");
    if (!foot.includes("*Less Than $50,000")) throw new Error("The list's note on * has changed");

    const byTax = new Map<string, TaxBreakRow[]>();
    let count = 0;
    for (const r of rows.slice(2)) {
      const ref = r.cells.get("C");
      if (ref === undefined) continue;
      if (!/^\d+\.\d+\.\d+$/.test(ref)) throw new Error(`Row ${r.row}: not an item number: ${ref}`);
      const tax = r.cells.get("B");
      const name = r.cells.get("D");
      if (tax === undefined || name === undefined) throw new Error(`Row ${r.row}: no tax or name`);
      const values = ["F", "G", "H", "I"].map((c) => cell(r.cells.get(c), `row ${r.row} ${c}`));
      const group = r.cells.get("A")?.replace(/ - /g, "—") ?? null;
      const list2 = byTax.get(tax) ?? [];
      list2.push({ ref, name: name.trim(), group, values });
      byTax.set(tax, list2);
      count++;
    }
    if (count < 300) throw new Error(`Only ${count} provisions read`);

    const columns = YEARS.map((y) => ({
      key: `FY ${y}`,
      label: `Fiscal year ${y} (July ${y - 1} to June ${y})`,
      forecast: y > ENDED,
    }));
    const tables: TaxBreakTable[] = [...byTax].map(([tax, lines]) => ({
      id: slug(tax),
      tax,
      title: `${tax}: tax expenditures, fiscal years 2026 to 2029`,
      columns,
      rows: lines,
      printed: [],
    }));

    const where24 = "2024 Tax Expenditure Budget, Introduction, pages 1 to 3";
    const body: TaxBreaksBody = {
      report: {
        title: "2026 Tax Expenditure Budget: Summary List",
        publisher: PUBLISHER,
        edition: 2026,
        published: "2026-11-02",
        pageUrl: PAGE,
        fileUrl: LIST,
        reading: "spreadsheet",
        unit: "The list gives each estimate in dollars, rounded by the department; this page shows them as listed.",
        small: "Less than $50,000",
        definitions: [
          {
            term: "Tax expenditure",
            quote: quoted(
              text24,
              "“Tax expenditure” means a tax provision which provides a gross income definition, deduction, exemption, credit, or rate for certain persons, types of income, transactions, or property that results in reduced tax revenue…",
            ),
            where: `${where24} (quoting Minnesota Statutes, section 270C.11)`,
          },
          {
            term: "What an estimate measures",
            quote: quoted(
              text24,
              "The fiscal impact of a tax expenditure measures the revenue loss from that one provision under current law. Each provision is estimated in isolation, and all other tax provisions are held constant.",
            ),
            where: where24,
          },
        ],
        totals: {
          stated: false,
          quote: quoted(
            text24,
            "The methodology used to estimate tax expenditures can produce misleading results if the estimates for two or more provisions are totaled. Depending upon the situation, the combined impact of two or more provisions could be more or less than the total of the provisions estimated separately.",
          ),
          where: where24,
        },
      },
      tables,
      statedTotals: [],
      checks: [],
      notes: [
        "The 2026 report itself couldn't be read: the department's link to it answers automated requests with a page that blocks them. Its summary list, a spreadsheet on the same page, gives every provision and estimate; the definitions are quoted from the 2024 edition, the latest report that could be read.",
        "Some provisions are estimated together: their lines say “counted in another line” and point to it in the report's numbering.",
      ],
    };
    const sources = [
      sourceOf(
        "tax-breaks-mn-2026-list",
        {
          publisher: PUBLISHER,
          dataset: "2026 Tax Expenditure Summary List, revised November 2, 2026 (spreadsheet)",
          url: LIST,
          coversYear: 2026,
          terms: TERMS,
        },
        list.entry,
      ),
      sourceOf(
        "tax-breaks-mn-2024-report",
        {
          publisher: PUBLISHER,
          dataset: "2024 Tax Expenditure Budget (PDF), for its definitions",
          url: REPORT_2024,
          coversYear: 2024,
          terms: TERMS,
        },
        r24.entry,
      ),
    ];
    return { body, sources };
  },
};
