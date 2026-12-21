import {
  type Amount,
  type FederalFunction,
  type FinanceRecord,
  type Place,
  type RevenueSource,
  type SourceRef,
  type SpendingFunction,
  REVENUE_SOURCES,
  SCHEMA_VERSION,
  SPENDING_FUNCTIONS,
  type PlaceFile,
} from "../../schema/types.ts";
import { OUTLAY_LINES, RECEIPT_LINES } from "./mapping.ts";
import { centsToDollars } from "./money.ts";
import type { Table1Year, Table9 } from "./parse.ts";
import { apportionDollars } from "./rounding.ts";
import type { FunctionsFile, YtdCategory, YtdMonth, YtdYear } from "./types.ts";
import { itemAt } from "../../shared/must.ts";

const value = (amount: number): Amount => ({ kind: "value", amount });

export const mtsSourceId = (fiscalYear: number): string => `treasury-mts-t9-fy${fiscalYear}`;
export const mspdSourceId = (fiscalYear: number): string => `treasury-mspd-t1-fy${fiscalYear}`;
/** A month-end Monthly Treasury Statement table used for the year to date: "treasury-mts-t1-2026-11". */
export const mtsMonthSourceId = (table: "t1" | "t9", recordDate: string): string =>
  `treasury-mts-${table}-${recordDate.slice(0, 7)}`;

const sumCents = (values: number[]): number => values.reduce((sum, cents) => sum + cents, 0);

function assertReconciles(table: Table9): void {
  const receipts = sumCents(table.receipts.map((line) => line.fytdCents));
  const outlays = sumCents(table.outlays.map((line) => line.fytdCents));
  if (receipts !== table.receiptsTotal.fytdCents) {
    throw new Error(
      `${table.recordDate}: receipt lines (${receipts}) do not equal Treasury's total (${table.receiptsTotal.fytdCents}) in cents`,
    );
  }
  if (outlays !== table.outlaysTotal.fytdCents) {
    throw new Error(
      `${table.recordDate}: outlay lines (${outlays}) do not equal Treasury's net outlays total (${table.outlaysTotal.fytdCents}) in cents`,
    );
  }
}

const NOTES = [
  "Outlays are net outlays, after offsetting receipts, which is the basis of the official budget totals. Gross outlays are larger.",
  "Receipts are net of refunds. Social insurance receipts include payroll taxes, unemployment insurance taxes and federal employee retirement contributions.",
  "Federal spending is not split into the state and local function list. Net interest is shown as interest on debt (it is net of interest the government earns, so smaller than gross interest paid) and General Government as government administration; every other federal function is in 'other'. Treasury's own 19 functions are in spending.byFederalFunction and data/federal/functions-<year>.json.",
  "Functions marked 'not reported' are not separate lines in the Monthly Treasury Statement; their amounts are inside 'other'.",
  "Debt outstanding is debt held by the public at September 30, not total public debt, which also counts what the government owes its own trust funds.",
  "Whole dollars. Where rounding would leave parts a dollar or two off their total, the difference is assigned to the parts rounded furthest the wrong way.",
];

export interface YearInputs {
  fiscalYear: number;
  table9: Table9;
  debt: { recordDate: string; dollars: number };
}

export function buildYear(input: YearInputs): { record: FinanceRecord; functions: FunctionsFile } {
  const { fiscalYear, table9 } = input;
  assertReconciles(table9);
  const mts = mtsSourceId(fiscalYear);

  const receiptDollars = apportionDollars(
    table9.receipts.map((line) => line.fytdCents),
    table9.receiptsTotal.fytdCents,
  );
  const outlayDollars = apportionDollars(
    table9.outlays.map((line) => line.fytdCents),
    table9.outlaysTotal.fytdCents,
  );

  const bySource = Object.fromEntries(
    REVENUE_SOURCES.map((source): [RevenueSource, Amount] => [source, unusedRevenue(source)]),
  ) as Record<RevenueSource, Amount>;
  const revenueCodes: Partial<Record<RevenueSource, string[]>> = {};
  const revenueTotals: Partial<Record<RevenueSource, number>> = {};
  RECEIPT_LINES.forEach((line, index) => {
    revenueTotals[line.source] = (revenueTotals[line.source] ?? 0) + itemAt(receiptDollars, index);
    (revenueCodes[line.source] ??= []).push(line.code);
  });
  for (const [source, amount] of Object.entries(revenueTotals) as [RevenueSource, number][]) {
    bySource[source] = value(amount);
  }

  const byFunction = Object.fromEntries(
    SPENDING_FUNCTIONS.map((fn): [SpendingFunction, Amount] => [fn, { kind: "not_reported" }]),
  ) as Record<SpendingFunction, Amount>;
  const spendingCodes: Partial<Record<SpendingFunction, string[]>> = {};
  const spendingTotals: Partial<Record<SpendingFunction, number>> = {};
  OUTLAY_LINES.forEach((line, index) => {
    spendingTotals[line.function] =
      (spendingTotals[line.function] ?? 0) + itemAt(outlayDollars, index);
    (spendingCodes[line.function] ??= []).push(line.code);
  });
  for (const [fn, amount] of Object.entries(spendingTotals) as [SpendingFunction, number][]) {
    byFunction[fn] = value(amount);
  }

  const receipts: Record<string, SourceRef> = {
    "revenue.total": { sourceId: mts, items: [table9.receiptsTotal.code] },
    "spending.total": { sourceId: mts, items: [table9.outlaysTotal.code], note: "Net outlays" },
    debtOutstanding: {
      sourceId: mspdSourceId(fiscalYear),
      items: ["Total Public Debt Outstanding: debt held by the public"],
      note: `As of ${input.debt.recordDate}`,
    },
  };
  const federalFunctions = Object.fromEntries(
    OUTLAY_LINES.map((line, index): [FederalFunction, Amount] => [
      line.federalFunction,
      value(itemAt(outlayDollars, index)),
    ]),
  ) as Record<FederalFunction, Amount>;
  for (const line of OUTLAY_LINES) {
    receipts[`spending.byFederalFunction.${line.federalFunction}`] = {
      sourceId: mts,
      items: [line.code],
    };
  }
  for (const [source, codes] of Object.entries(revenueCodes)) {
    receipts[`revenue.bySource.${source}`] = { sourceId: mts, items: codes };
  }
  for (const [fn, codes] of Object.entries(spendingCodes)) {
    receipts[`spending.byFunction.${fn}`] = { sourceId: mts, items: codes };
  }

  const record: FinanceRecord = {
    placeId: "us",
    scope: "federal",
    fiscalYear,
    basis: "treasury_mts",
    revenue: { total: value(centsToDollars(table9.receiptsTotal.fytdCents)), bySource },
    spending: {
      total: value(centsToDollars(table9.outlaysTotal.fytdCents)),
      byFunction,
      byFederalFunction: federalFunctions,
    },
    debtOutstanding: value(input.debt.dollars),
    debtKind: "held_by_public",
    receipts,
    notes: NOTES,
  };

  const functions: FunctionsFile = {
    fiscalYear,
    basis: "treasury_mts",
    outlaysBasis: "net",
    sourceId: mts,
    totalOutlays: {
      amount: centsToDollars(table9.outlaysTotal.fytdCents),
      cents: table9.outlaysTotal.fytdCents,
    },
    totalReceipts: {
      amount: centsToDollars(table9.receiptsTotal.fytdCents),
      cents: table9.receiptsTotal.fytdCents,
    },
    outlays: table9.outlays.map((line, index) => ({
      code: line.code,
      name: line.name,
      amount: itemAt(outlayDollars, index),
      cents: line.fytdCents,
      mappedTo: itemAt(OUTLAY_LINES, index).function,
    })),
    receipts: table9.receipts.map((line, index) => ({
      code: line.code,
      name: line.name,
      amount: itemAt(receiptDollars, index),
      cents: line.fytdCents,
      mappedTo: itemAt(RECEIPT_LINES, index).source,
    })),
    notes: [
      "Treasury's own function and source lines, unmapped. Outlays are net outlays; the lines add up to Treasury's reported total exactly, in cents.",
      "Undistributed Offsetting Receipts and Commerce and Housing Credit can be negative.",
    ],
  };
  return { record, functions };
}

function unusedRevenue(source: RevenueSource): Amount {
  switch (source) {
    case "charges_fees":
    case "utility_revenue":
      return { kind: "not_reported" }; // inside Miscellaneous Receipts or netted against outlays
    default:
      return { kind: "not_applicable" }; // no property or sales tax, and no aid from another government
  }
}

export function buildPlace(population: Record<string, number>): Place {
  return {
    id: "us",
    kind: "federal",
    name: "United States",
    stateId: null,
    slug: "federal",
    population,
    fiscalYear: { startMonth: 10, endMonth: 9 },
  };
}

export function buildPlaceFile(place: Place, records: FinanceRecord[]): PlaceFile {
  return { schemaVersion: SCHEMA_VERSION, place, records, responsibilities: null };
}

export function ytdCategories(
  table: Table9,
  which: "current" | "prior",
  kind: "receipts" | "outlays",
): YtdCategory[] {
  const lines = kind === "receipts" ? table.receipts : table.outlays;
  const total = kind === "receipts" ? table.receiptsTotal : table.outlaysTotal;
  const field = which === "current" ? "fytdCents" : "priorFytdCents";
  const dollars = apportionDollars(
    lines.map((line) => line[field]),
    total[field],
  );
  return lines.map((line, index) => ({
    code: line.code,
    name: line.name,
    amount: itemAt(dollars, index),
  }));
}

/**
 * One fiscal year's months for the year-over-year overlay. The months must add up, in cents,
 * to the year-to-date total in Table 9 (same report), or the run stops.
 */
export function buildYtdYear(
  year: Table1Year,
  months: number[],
  table9: Table9,
  which: "current" | "prior",
): YtdYear {
  const rows = months.map((month) => {
    const row = year.months.find((candidate) => candidate.month === month);
    if (!row) throw new Error(`FY${year.fiscalYear} has no month ${month} in MTS Table 1`);
    if (row.receiptsCents - row.outlaysCents !== -row.reportedDeficitCents) {
      throw new Error(
        `FY${year.fiscalYear} month ${month}: receipts minus outlays disagrees with Treasury's deficit line`,
      );
    }
    return row;
  });
  const field = which === "current" ? "fytdCents" : "priorFytdCents";
  const receiptsCents = sumCents(rows.map((row) => row.receiptsCents));
  const outlaysCents = sumCents(rows.map((row) => row.outlaysCents));
  if (
    receiptsCents !== table9.receiptsTotal[field] ||
    outlaysCents !== table9.outlaysTotal[field]
  ) {
    throw new Error(
      `FY${year.fiscalYear}: monthly totals do not add up to the year-to-date totals in MTS Table 9`,
    );
  }
  const receipts = apportionDollars(
    rows.map((row) => row.receiptsCents),
    receiptsCents,
  );
  const outlays = apportionDollars(
    rows.map((row) => row.outlaysCents),
    outlaysCents,
  );
  const monthly: YtdMonth[] = rows.map((row, index) => ({
    month: row.month,
    receipts: itemAt(receipts, index),
    outlays: itemAt(outlays, index),
    balance: itemAt(receipts, index) - itemAt(outlays, index),
  }));
  const totalReceipts = receipts.reduce((sum, dollars) => sum + dollars, 0);
  const totalOutlays = outlays.reduce((sum, dollars) => sum + dollars, 0);
  return {
    fiscalYear: year.fiscalYear,
    months: monthly,
    total: {
      receipts: totalReceipts,
      outlays: totalOutlays,
      balance: totalReceipts - totalOutlays,
    },
    receiptsBySource: ytdCategories(table9, which, "receipts"),
    outlaysByFunction: ytdCategories(table9, which, "outlays"),
  };
}
