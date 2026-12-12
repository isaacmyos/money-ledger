// Reader for the summary pages of the Ohio Legislative Service Commission's "Appropriation
// Spreadsheet" for a main operating budget bill (www.lsc.ohio.gov, Budget Central). Each edition
// of the bill (As Introduced, As Enacted) has its own spreadsheet, and each spreadsheet opens with
// two summaries by agency, each a few pages long:
//
//   General Revenue Fund (- Summary)   pages 2-4, ending "General Revenue Fund Total" (FY 2026-27)
//                                      or "Main Operating Appropriations Bill Total" (earlier)
//   All Fund Groups (- Summary)        pages 5-8, ending "All Fund Groups Total" (FY 2026-27) or
//                                      "Main Operating Appropriations Bill Total" (earlier)
//
// Each row is an agency ("ADJ   Adjutant General's Department") with eight figures: two earlier
// years, the bill's two fiscal years and their dollar and percent changes. The FY 2026-27 books
// print the four years first and the changes after; earlier books print each budget year followed
// by its own changes. The Department of Medicaid's row is followed, in the General Revenue Fund
// summary, by two indented rows splitting it into its state and federal shares ("MCD - State",
// "MCD - Federal"); they are parts of the agency's row, not agencies, and are passed over. The
// General Revenue Fund summary also prints the fund's state and federal shares ("GRF - State",
// "GRF - Federal") next to its total; those are read separately.
//
// The page text is pdftotext -layout output. Some books print the minus sign of a percent change
// as a Unicode hyphen (U+2010), and a percent change from zero as "N/A"; they are read as "-" and
// as a dash, so the percent columns are recognised as figures. Percent columns are never recorded,
// and a dash in a dollar column leaves the agency out of that year, as everywhere in the pipeline.
import { parseLayoutTable, type LayoutRow, type LayoutTableSpec } from "../lib/layout.ts";

export type PageText = (page: number) => string;

/** Which summary: the General Revenue Fund, or all fund groups. */
export type SummaryKind = "grf" | "afg";

/** One printed row, with the page it is on. */
export interface SheetRow extends LayoutRow {
  page: number;
}

/** An agency row: the agency code and name as printed, and the row. */
export interface AgencyRow {
  code: string;
  agency: string;
  row: SheetRow;
}

export interface Summary {
  kind: SummaryKind;
  agencies: AgencyRow[];
  total: SheetRow;
}

/** The column header line just above the first row: "Agency   FY 2024   FY 2025 ..." */
const HEADER = /^\s*(Agency|Totals by Agency)\s+FY \d{4}\s+FY \d{4}\s/;

const END: Record<SummaryKind, RegExp> = {
  grf: /^(General Revenue Fund Total|Main Operating Appropriations Bill Total)$/,
  afg: /^(All Fund Groups Total|Main Operating Appropriations Bill Total)$/,
};

/** Lines inside the tables that are not rows: the report line, the page footer, Medicaid's parts. */
const NOISE =
  /Report For:|Legislative Budget Office of the Legislative Service Commission|^\s+MCD - (State|Federal)\s/;
const SHARE = /^\s*GRF - (State|Federal)\s/;

const COLUMNS = 8;

/** Page text with Unicode hyphens and minus signs read as "-", and "N/A" read as a dash. */
export function plainText(text: string): string {
  return text.replace(/[\u2010\u2011\u2012\u2212]/g, "-").replace(/(?<=\s)N\/A(?=\s|$)/gm, "-");
}

const AGENCY = /^([A-Z]{3})\s+(\S.*)$/;

/** "ADJ Adjutant General's Department" -> code and name. Throws on a row without a code. */
export function splitAgency(label: string): { code: string; agency: string } {
  const m = AGENCY.exec(label);
  if (!m?.[1] || !m[2]) throw new Error(`not an agency row: "${label}"`);
  return { code: m[1], agency: m[2] };
}

/**
 * A summary from its pages (first to last, inclusive). Every page repeats the column header; the
 * last page holds the total row. The fund shares ("GRF - State", "GRF - Federal") are skipped
 * here.
 */
export function readSummary(
  pageText: PageText,
  kind: SummaryKind,
  pages: [number, number],
): Summary {
  const [first, last] = pages;
  const agencies: AgencyRow[] = [];
  let total: SheetRow | null = null;
  for (let page = first; page <= last; page++) {
    const spec: LayoutTableSpec = {
      start: HEADER,
      end: END[kind],
      columns: COLUMNS,
      skip: new RegExp(`${NOISE.source}|${SHARE.source}`),
      continues: page < last,
    };
    const rows = parseLayoutTable(plainText(pageText(page)), spec);
    for (const r of rows) {
      const row: SheetRow = { ...r, page };
      if (END[kind].test(r.label)) {
        if (page !== last)
          throw new Error(`${kind} summary: total row on page ${page}, not ${last}`);
        total = row;
        continue;
      }
      agencies.push({ ...splitAgency(r.label), row });
    }
  }
  if (!total) throw new Error(`${kind} summary: no total row on page ${last}`);
  const codes = agencies.map((a) => a.code);
  if (new Set(codes).size !== codes.length)
    throw new Error(`${kind} summary: an agency code is printed twice`);
  return { kind, agencies, total };
}

/**
 * The General Revenue Fund's state-share row ("GRF - State") on the summary's last page, or null
 * when the book does not print it.
 */
export function readStateShare(pageText: PageText, page: number): SheetRow | null {
  const text = plainText(pageText(page));
  if (!text.split("\n").some((l) => /^\s*GRF - State\s/.test(l))) return null;
  const rows = parseLayoutTable(text, {
    start: HEADER,
    end: /^GRF - State$/,
    columns: COLUMNS,
    skip: new RegExp(`${NOISE.source}|^\\s*GRF - Federal\\s`),
  });
  const row = rows.at(-1);
  if (!row) throw new Error(`page ${page}: no GRF - State row`);
  return { ...row, page };
}

/** The edition named on the spreadsheet's cover: "As Introduced" or "As Enacted". */
export function coverEdition(coverText: string): "As Introduced" | "As Enacted" {
  const found = [...coverText.matchAll(/^\s*As (Introduced|Enacted)\b/gm)].map((m) => m[1]);
  if (found.length !== 1) throw new Error(`cover names ${found.length} editions, expected 1`);
  return found[0] === "Introduced" ? "As Introduced" : "As Enacted";
}

/** A bill's edition decides the stage: the bill as introduced carries the Governor's executive budget. */
export function editionStage(edition: "As Introduced" | "As Enacted"): "proposed" | "adopted" {
  return edition === "As Introduced" ? "proposed" : "adopted";
}
