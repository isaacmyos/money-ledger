// Louisiana: the Office of State Procurement's annual report source data under Act 589 of 2016
// (checkbook.la.gov), one workbook a fiscal year. A row is a purchase order or contract number
// with the professional, personal, consulting and social services contracts and amendments the
// Office of State Procurement approved for it in the year: "Total Amount" is what they approved
// (a new contract's amount, or an amendment's change: zero for a no-cost amendment, negative where
// it reduces the contract) and "Total Count" how many contracts and amendments. Each year's rows
// must add up to the Overview of that year's annual report (La. R.S. 39:1567(B)), read from the
// report's PDF, to the contract and to the dollar, and to the workbook's own Sum row.
import { execFileSync } from "node:child_process";
import { readZip } from "../../lib/zip.ts";
import { readFirstSheet, type SheetRow } from "../../lib/xlsx.ts";
import type { ContractRow } from "../lib/aggregate.ts";
import { buildDataset, checkTotals, totalsOf } from "../lib/build.ts";
import type { ContractsPlace } from "../lib/place.ts";
import { TERMS } from "../lib/terms.ts";
import { fetchPlaceFile } from "../../lib/place-layer.ts";
import { toCents } from "../../lib/money.ts";
import { type Fetched } from "../../lib/fetch/index.ts";
import { capture, itemAt, lastOf, must } from "../../../shared/must.ts";

const BASE = "https://checkbook.la.gov/Reports";
/** The fiscal years whose source data adds up to the annual report (fiscal 2020's doesn't). */
export const LA_YEARS = [2021, 2022, 2023, 2024] as const;

const sourceUrl = (fy: number) =>
  `${BASE}/AnnualSource/FY${String(fy).slice(2)}AnnualReportSourceData.xlsx`;
/** AnnualReport2024.pdf is the report for fiscal year 2023-2024. */
const reportUrl = (fy: number) => `${BASE}/ContractAnnual/AnnualReport${fy}.pdf`;

/** The annual report's Overview: contracts and amendments approved, and their dollar amount. */
export function reportTotals(
  text: string,
  fy: number,
): { count: number; cents: number; page: number } {
  const pages = text.split("\f");
  const from = `07/01/${fy - 1}`;
  const to = `06/30/${fy}`;
  const page = pages.findIndex(
    (p) => p.includes(`${from} through ${to}`) && /^\s*Totals\s/m.test(p),
  );
  if (page < 0) throw new Error(`Annual report ${fy}: no Overview for ${from} through ${to}`);
  const m = /^\s*Totals\s+([\d,]+)\s+\$([\d,]+(?:\.\d{1,2})?)\s*$/m.exec(itemAt(pages, page));
  if (m === null) throw new Error(`Annual report ${fy}: no Totals line on its Overview`);
  return { count: Number(capture(m, 1).replace(/,/g, "")), cents: toCents(m[2]), page: page + 1 };
}

const HEADERS = {
  dept: "Department Name",
  type: "Service Type Name",
  amount: "Total Amount",
  count: "Total Count",
} as const;

/** The workbook's rows between its header ("PO Number") and its "Sum:" row, and that row. */
export function sourceRows(
  sheet: readonly SheetRow[],
  fy: number,
): { rows: ContractRow[]; sum: { cents: number; count: number } } {
  const head = sheet.find((r) => r.cells.get("A") === "PO Number");
  if (head === undefined) throw new Error(`FY${fy} source data: no header row`);
  const col = (name: string): string => {
    const hit = [...head.cells.entries()].find(([, v]) => v.trim() === name);
    if (hit === undefined) throw new Error(`FY${fy} source data: no column "${name}"`);
    return hit[0];
  };
  const vendorCol = [...head.cells.entries()].find(([, v]) =>
    /^(Full )?Vendor Name$/.test(v.trim()),
  );
  if (vendorCol === undefined) throw new Error(`FY${fy} source data: no vendor name column`);
  const c = {
    dept: col(HEADERS.dept),
    type: col(HEADERS.type),
    amount: col(HEADERS.amount),
    count: col(HEADERS.count),
    vendor: vendorCol[0],
  };
  const rows: ContractRow[] = [];
  for (const r of sheet.filter((x) => x.row > head.row)) {
    if ([...r.cells.values()].some((v) => v.trim() === "Sum:")) {
      return {
        rows,
        sum: {
          cents: toCents(r.cells.get(c.amount)),
          count: Number(r.cells.get(c.count)),
        },
      };
    }
    if (!r.cells.has("A") && !r.cells.has("B"))
      throw new Error(`FY${fy} source data row ${r.row}: no purchase order or contract number`);
    const count = Number(r.cells.get(c.count));
    if (!Number.isInteger(count)) throw new Error(`FY${fy} row ${r.row}: count ${count}`);
    rows.push({
      year: fy,
      // The workbook stores amounts as binary doubles; two decimals are the cents.
      cents: Math.round(Number(r.cells.get(c.amount) ?? "0") * 100),
      count,
      agency: r.cells.get(c.dept) ?? null,
      vendor: r.cells.get(c.vendor) ?? null,
      method: r.cells.get(c.type) ?? null,
    });
  }
  throw new Error(`FY${fy} source data: no Sum row`);
}

/** The workbook's own last-saved date (docProps/core.xml), the date of the data. */
export function savedDate(bytes: Buffer): string {
  const core = readZip(bytes).find((e) => e.name === "docProps/core.xml");
  const m = core && /<dcterms:modified[^>]*>(\d{4}-\d{2}-\d{2})/.exec(core.read().toString("utf8"));
  if (!m) throw new Error("Workbook without a saved date");
  return capture(m, 1);
}

export const louisiana: ContractsPlace = {
  placeId: "22",
  name: "Louisiana",
  kind: "state",
  build: async (ctx) => {
    const rows: ContractRow[] = [];
    const checked: string[] = [];
    let last: Fetched | undefined;
    for (const fy of LA_YEARS) {
      const book = await fetchPlaceFile(
        ctx,
        "louisiana",
        `FY${fy}AnnualReportSourceData.xlsx`,
        sourceUrl(fy),
        `Act 589 annual report source data, fiscal year ${fy}`,
      );
      const report = await fetchPlaceFile(
        ctx,
        "louisiana",
        `AnnualReport${fy}.pdf`,
        reportUrl(fy),
        `Professional service contracts annual report, fiscal year ${fy}`,
      );
      const text = execFileSync("pdftotext", ["-layout", "-l", "12", report.path, "-"], {
        encoding: "utf8",
        maxBuffer: 64 * 1024 * 1024,
      });
      const want = reportTotals(text, fy);
      const { rows: yearRows, sum } = sourceRows(readFirstSheet(book.bytes), fy);
      const one = (cents: number, count: number) =>
        totalsOf([{ year: fy, cents, count, agency: null, vendor: null, method: null }]);
      checkTotals(`Louisiana FY${fy} annual report`, yearRows, one(want.cents, want.count));
      checkTotals(`Louisiana FY${fy} Sum row`, yearRows, one(sum.cents, sum.count));
      checked.push(
        `fiscal ${fy}: ${want.count.toLocaleString("en-US")} contracts and amendments, $${Math.round(want.cents / 100).toLocaleString("en-US")} (${reportUrl(fy)}, PDF page ${want.page})`,
      );
      rows.push(...yearRows);
      last = book;
    }
    const newest = must(last, "the newest year's workbook");
    const asOf = savedDate(newest.bytes);
    return [
      buildDataset({
        rows,
        asOf,
        startMonth: 7,
        firstYear: LA_YEARS[0],
        rowWord: "contracts",
        words: {
          id: "louisiana-osp-approved-contracts",
          name: "Annual Report Source Data, per Act 589 of 2016",
          publisher: "State of Louisiana, Division of Administration, Office of State Procurement",
          url: "https://checkbook.la.gov/contracts/index.cfm",
          record: "contracts",
          basis: "awarded",
          yearKind: "fiscal",
          yearDefinition:
            "Contracts and amendments counted in the State fiscal year (July to June) in which the Office of State Procurement approved them. The annual report notes that the services may be performed in the year before or after, and that the approval date depends largely on when an agency submits the contract.",
          value: "award",
          valueDefinition:
            "The dollar amount of the contracts and amendments the Office of State Procurement approved in the year, as the annual report counts them: a new contract's amount, or an amendment's change (zero for a no-cost amendment, below zero where an amendment reduces a contract), summed by purchase order or contract number. What was approved, not money paid.",
          coverage:
            "Professional, personal, consulting and social services contracts, interagency and intergovernmental agreements, and cooperative endeavor agreements of Executive Branch agencies, boards and commissions that the Office of State Procurement reviewed and approved. Contracts agencies approve under their own delegated authority are not in it, and neither are purchases of goods or construction.",
          agencyField: "Department",
          methodField: "Type of service",
          terms: TERMS.louisiana,
          notes: [
            `Every year's rows add up to the Overview of that year's annual report, to the contract and to the dollar: ${checked.join("; ")}.`,
            "A row's count is the number of contracts and amendments approved for one purchase order or contract number in the year, so a vendor's count can be more than its number of contracts.",
            "The Department of Health's Medicaid managed care contracts are counted as consulting contracts, and they make up most of fiscal 2023's total.",
            'The names of the types of service changed in fiscal 2024\'s file ("Consulting Contract" for "Consulting", "Agency Contract" and "Governmental Contract" for the interagency and intergovernmental agreements).',
            "Fiscal 2020's source data doesn't add up to that year's annual report, so it isn't shown; the files for fiscal 2018 and 2019 aren't posted, and fiscal 2025's annual report is published without its source data.",
          ],
        },
        receipt: {
          url: sourceUrl(lastOf(LA_YEARS)),
          dataset: `the Act 589 annual report source data workbooks for fiscal ${LA_YEARS[0]} to ${LA_YEARS.at(-1)} (${LA_YEARS.map(sourceUrl).join(", ")}), each checked against its annual report's Overview (${LA_YEARS.map(reportUrl).join(", ")}) and its own Sum row`,
          entry: newest.entry,
        },
      }),
    ];
  },
};
