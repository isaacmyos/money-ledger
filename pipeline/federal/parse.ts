import { parseCents, millionsToDollars } from "./money.ts";
import { OUTLAYS_TOTAL_CODE, OUTLAY_LINES, RECEIPTS_TOTAL_CODE, RECEIPT_LINES } from "./mapping.ts";

type Row = Record<string, string>;

export interface Table9Line {
  code: string;
  name: string;
  monthCents: number;
  fytdCents: number;
  priorFytdCents: number;
}

export interface Table9 {
  recordDate: string;
  receipts: Table9Line[];
  receiptsTotal: Table9Line;
  outlays: Table9Line[];
  outlaysTotal: Table9Line;
}

const clean = (name: string): string => name.replace(/:$/, "").trim();

function requireCents(row: Row, field: string): number {
  const cents = parseCents(row[field] ?? "null");
  if (cents === null) throw new Error(`Missing ${field} on ${row.classification_desc}`);
  return cents;
}

function table9Line(byCode: Map<string, Row>, code: string, name: string): Table9Line {
  const row = byCode.get(code);
  if (!row) throw new Error(`MTS Table 9 line ${code} (${name}) is missing`);
  if (clean(row.classification_desc ?? "") !== name && name !== "Total") {
    throw new Error(`MTS Table 9 line ${code} is "${row.classification_desc}", expected "${name}"`);
  }
  return {
    code,
    name,
    monthCents: requireCents(row, "current_month_rcpt_outly_amt"),
    fytdCents: requireCents(row, "current_fytd_rcpt_outly_amt"),
    priorFytdCents: requireCents(row, "prior_fytd_rcpt_outly_amt"),
  };
}

/** One month's MTS Table 9 (receipts by source, net outlays by function). Checks Treasury's line names. */
export function parseTable9(rows: Row[]): Table9 {
  const byCode = new Map(rows.map((row) => [row.sequence_number_cd ?? "", row]));
  const recordDate = rows[0]?.record_date;
  if (!recordDate) throw new Error("MTS Table 9 response is empty");
  return {
    recordDate,
    receipts: RECEIPT_LINES.map((line) => table9Line(byCode, line.code, line.name)),
    receiptsTotal: table9Line(byCode, RECEIPTS_TOTAL_CODE, "Total"),
    outlays: OUTLAY_LINES.map((line) => table9Line(byCode, line.code, line.name)),
    outlaysTotal: table9Line(byCode, OUTLAYS_TOTAL_CODE, "Total"),
  };
}

export interface MonthlyTotals {
  fiscalYear: number;
  /** Calendar month number, 1-12. */
  month: number;
  receiptsCents: number;
  outlaysCents: number;
  /** Treasury publishes deficits as positive numbers; this is receipts minus outlays. */
  reportedDeficitCents: number;
}

export interface Table1Year {
  fiscalYear: number;
  months: MonthlyTotals[];
  yearToDate: { receiptsCents: number; outlaysCents: number; reportedDeficitCents: number };
}

const MONTH_NUMBERS: Record<string, number> = {
  January: 1,
  February: 2,
  March: 3,
  April: 4,
  May: 5,
  June: 6,
  July: 7,
  August: 8,
  September: 9,
  October: 10,
  November: 11,
  December: 12,
};

/** MTS Table 1: for each fiscal year in the response, its months and year-to-date row. */
export function parseTable1(rows: Row[]): Map<number, Table1Year> {
  const years = new Map<string, Table1Year>();
  for (const row of rows) {
    const match = /^FY (\d{4})$/.exec(row.classification_desc ?? "");
    if (match)
      years.set(row.classification_id ?? "", {
        fiscalYear: Number(match[1]),
        months: [],
        yearToDate: { receiptsCents: 0, outlaysCents: 0, reportedDeficitCents: 0 },
      });
  }
  for (const row of rows) {
    const year = years.get(row.parent_id ?? "");
    if (!year) continue;
    const receiptsCents = parseCents(row.current_month_gross_rcpt_amt ?? "null");
    if (receiptsCents === null) continue; // a month Treasury has not yet reported
    const totals = {
      receiptsCents,
      outlaysCents: requireCents(row, "current_month_gross_outly_amt"),
      reportedDeficitCents: requireCents(row, "current_month_dfct_sur_amt"),
    };
    if (row.classification_desc === "Year-to-Date") {
      year.yearToDate = totals;
    } else {
      const month = MONTH_NUMBERS[row.classification_desc ?? ""];
      if (!month) throw new Error(`Unknown MTS Table 1 row: ${row.classification_desc}`);
      year.months.push({ fiscalYear: year.fiscalYear, month, ...totals });
    }
  }
  return new Map([...years.values()].map((year) => [year.fiscalYear, year]));
}

/** Debt held by the public from MSPD Table 1, in whole dollars. */
export function parseDebtHeldByPublic(rows: Row[]): { recordDate: string; dollars: number } {
  const total = rows.find((row) => row.security_type_desc === "Total Public Debt Outstanding");
  if (!total?.record_date || !total.debt_held_public_mil_amt) {
    throw new Error("MSPD Table 1 has no Total Public Debt Outstanding row");
  }
  return {
    recordDate: total.record_date,
    dollars: millionsToDollars(total.debt_held_public_mil_amt),
  };
}

/** Census national estimate for July 1 of each year in a Population Estimates "alldata" CSV. */
export function parseCensusNational(csv: string): Map<number, number> {
  const lines = csv.split(/\r?\n/);
  const header = (lines[0] ?? "").split(",");
  if (!header.includes("NAME"))
    throw new Error("Census file has no header; the download is not the expected CSV");
  const nameColumn = header.indexOf("NAME");
  const row = lines
    .slice(1)
    .map((line) => line.split(","))
    .find((cells) => cells[nameColumn] === "United States");
  if (!row) throw new Error("Census file has no United States row");
  const population = new Map<number, number>();
  header.forEach((column, index) => {
    const match = /^POPESTIMATE(\d{4})$/.exec(column);
    if (match) population.set(Number(match[1]), Number(row[index]));
  });
  return population;
}
