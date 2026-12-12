// Shapes of the federal-only files in data/federal/. The schema has no home for
// these yet (see docs/requests.md); amounts here are whole dollars unless named "Cents".

export interface FunctionLine {
  code: string; // Treasury's line number in MTS Table 9, e.g. "2.14"
  name: string;
  amount: number; // whole dollars, rounded from cents
  cents: number; // exactly as Treasury reports, so sums can be checked without rounding
  /** Where the Ledger's standard SPENDING_FUNCTIONS puts this line in places/us.json. */
  mappedTo: string;
}

export type ReceiptLine = FunctionLine;

export interface FunctionsFile {
  fiscalYear: number;
  basis: "treasury_mts";
  outlaysBasis: "net";
  sourceId: string;
  totalOutlays: { amount: number; cents: number };
  totalReceipts: { amount: number; cents: number };
  outlays: FunctionLine[];
  receipts: ReceiptLine[];
  notes: string[];
}

export interface SummaryYear {
  fiscalYear: number;
  receipts: number;
  outlays: number; // net outlays
  /** Receipts minus outlays; negative means a deficit. */
  balance: number;
  debtHeldByPublic: { asOf: string; amount: number };
  population: number | null; // null when the Census has not published that July 1 estimate
}

export interface SummaryFile {
  basis: "treasury_mts";
  outlaysBasis: "net";
  years: SummaryYear[];
  latestDebtHeldByPublic: { asOf: string; amount: number };
  notes: string[];
}

export interface YtdMonth {
  month: number; // calendar month, 1-12
  receipts: number;
  outlays: number;
  balance: number;
}

export interface YtdCategory {
  code: string;
  name: string;
  amount: number;
}

export interface YtdYear {
  fiscalYear: number;
  months: YtdMonth[];
  total: { receipts: number; outlays: number; balance: number };
  receiptsBySource: YtdCategory[];
  outlaysByFunction: YtdCategory[];
}

export interface YtdFile {
  basis: "treasury_mts";
  outlaysBasis: "net";
  currentFiscalYear: number;
  dataThrough: string; // ISO date of the last month-end reported
  dataThroughLabel: string; // "November 2026"
  monthsReported: number;
  /** Current year first, then the same months of the two prior fiscal years. */
  years: YtdYear[];
  notes: string[];
}
