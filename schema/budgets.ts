// Shape of the budget files in data/budgets/<placeId>/<cycle>.json: what a government proposed and
// adopted for a fiscal year (or, where a state budgets only for two years at a time, for the
// biennium as a whole), read from its own budget book, with a receipt (book URL, sha256, page
// and table) for every number. The pipeline (pipeline/budgets/) writes only files that validate here
// and pass the arithmetic checks; docs/budgets-method.md explains the figures and
// docs/budgets-adding-a-place.md is the recipe for adding a place.
import { z } from "zod";
import { ValidationError } from "./validate.ts";

export const BUDGETS_SCHEMA_VERSION = 1;

/** Proposed: the executive's budget before the legislature acts. Adopted: what the legislature passed. */
export const BUDGET_STAGES = ["proposed", "adopted"] as const;
export type BudgetStage = (typeof BUDGET_STAGES)[number];

/**
 * Which money a table or total covers. "all_funds" is the book's own all-funds figure, whatever the
 * book counts as all funds (the table's `basis` says what that is); "general_fund" is the main
 * operating fund; "non_general_fund" is every other fund, where a book totals it separately.
 */
export const BUDGET_SCOPES = ["all_funds", "general_fund", "non_general_fund"] as const;
export type BudgetScope = (typeof BUDGET_SCOPES)[number];

/**
 * What a figure counts. "positions" is a count of full-time-equivalent positions (budgeted or
 * actual, as the table's basis says). "authorized_positions" is a legal ceiling on positions, which
 * the budget sets and the government may leave unfilled (Massachusetts's FTE cap, Texas's FTE
 * caps): it is its own measure and is never added to, compared with or shown as actual FTE.
 */
export const BUDGET_MEASURES = [
  "spending",
  "revenue",
  "positions",
  "authorized_positions",
] as const;
export type BudgetMeasure = (typeof BUDGET_MEASURES)[number];

/** How a measure is labeled wherever it is shown. */
export const MEASURE_LABELS: Record<BudgetMeasure, string> = {
  spending: "Spending",
  revenue: "Revenue",
  positions: "Positions (FTE)",
  authorized_positions: "Authorized positions (cap)",
};

/** Whether a measure counts positions (to the hundredth) and not dollars. */
export const isPositionsMeasure = (m: BudgetMeasure): boolean =>
  m === "positions" || m === "authorized_positions";

/** How a table splits its total: by department or agency, by fund, by revenue source, or by object category. */
export const BUDGET_DIMENSIONS = ["department", "fund", "source", "category"] as const;
export type BudgetDimension = (typeof BUDGET_DIMENSIONS)[number];

/**
 * Where a snapshot's fiscal year sits in the book it was read from.
 * - budget_year: the year the book proposes or adopts (an annual book's only year).
 * - biennium_year: one year of a two-year budget appropriated together (many states).
 * - planned_out_year: a later year a book shows as a plan but does not appropriate.
 * - prior_year_restated: an earlier year's adopted figures as the next book restates them,
 *   used only when that year's own book cannot be read; the snapshot's notes say why.
 */
export const SNAPSHOT_ROLES = [
  "budget_year",
  "biennium_year",
  "planned_out_year",
  "prior_year_restated",
] as const;
export type SnapshotRole = (typeof SNAPSHOT_ROLES)[number];

export const BUDGET_EVENT_KINDS = [
  "proposed_released",
  "proposed_filed",
  "notice_published",
  "hearing",
  /** A committee reports the budget bill to its chamber (Ways and Means, Appropriations, Finance). */
  "committee_report",
  /** A chamber votes on the budget bill (passage on third reading, concurrence). */
  "floor_vote",
  "adopted",
  "fiscal_year_start",
] as const;
export type BudgetEventKind = (typeof BUDGET_EVENT_KINDS)[number];

/** One file the figures were read from. Every receipt names one of these by `id`. */
export interface BudgetDocument {
  id: string;
  /** The document's own title, as on its cover or page. */
  title: string;
  publisher: string;
  /** The exact file (https). */
  url: string;
  format: "pdf" | "json" | "html" | "csv" | "xlsx" | "xls";
  /** Fingerprint of the bytes the figures were read from (also in data/raw-manifests/budgets/<placeId>.json). */
  sha256: string;
  bytes: number;
  retrieved: string;
  /** Page count of a PDF; null for other formats. */
  pages: number | null;
  /** The matching entry in data/sources/budgets/<placeId>.json. */
  sourceId: string;
}

/** Where a printed figure is: document, page, table, row and column, as a reader would find them. */
export interface BudgetCite {
  doc: string;
  /** 1-based page index within the PDF (what a PDF viewer shows); null for JSON, HTML and spreadsheets. */
  page: number | null;
  /** How to find the page: "printed page 151", or "ClearGov page 1133398". */
  pageLabel: string;
  /** A spreadsheet document (xlsx, xls) only: the sheet's name as in the workbook's tab. */
  sheet?: string | undefined;
  /** A spreadsheet document only: the cell or cell range, A1 style ("F455" or "B455:F455"). */
  range?: string | undefined;
  /** The table's title as printed. */
  table: string;
  /** Row label as printed (null for a single figure). */
  row: string | null;
  /** Column header as printed. */
  column: string | null;
}

/** A cite, plus how a figure was computed when the book does not print it directly. */
export interface BudgetReceipt extends BudgetCite {
  derived?: { method: string; inputs: BudgetCite[] } | undefined;
}

/** Whole dollars (or FTE for positions), with where the figure is. */
export interface BudgetValue {
  amount: number;
  receipt: BudgetReceipt;
}

export interface BudgetLine {
  /** Normalized key, stable across a place's tables and years: "parks-and-recreation". */
  key: string;
  /** Normalized display name: "Parks and Recreation". */
  name: string;
  /** The row label exactly as printed: "PARKS & RECREATION". */
  original: string;
  amount: number;
  receipt: BudgetReceipt;
}

/** A headline figure for one measure and scope, on a stated basis. */
export interface BudgetTotal {
  measure: BudgetMeasure;
  scope: BudgetScope;
  /** Short id of what the total includes; totals and tables with the same key must agree. */
  basisKey: string;
  /** Plain-English basis: "all appropriated funds, including interfund transfers". */
  basis: string;
  value: BudgetValue;
}

/** One printed table, split by one dimension, with the book's stated total. */
export interface BudgetTable {
  /** Unique within the snapshot. */
  id: string;
  measure: BudgetMeasure;
  scope: BudgetScope;
  dimension: BudgetDimension;
  basisKey: string;
  /** The printed precision: 1 for whole dollars, 0.01 for FTE to hundredths. */
  precision: number;
  title: string;
  total: BudgetValue;
  lines: BudgetLine[];
}

export interface BudgetSnapshot {
  /** Unique within the cycle: "fy2027-adopted". */
  id: string;
  /** The year the fiscal year ends. */
  fiscalYear: number;
  stage: BudgetStage;
  /** The book's own name for this version: "Adopted", "Mayor's Recommended", "Preliminary". */
  stageLabel: string;
  role: SnapshotRole;
  /** The header of the column the figures come from, as printed: "FY 2027 ADOPTED". */
  columnLabel: string;
  totals: BudgetTotal[];
  tables: BudgetTable[];
  notes: string[];
}

/**
 * One version of a two-year budget's figures for the whole biennium, kept apart from the fiscal
 * years: Washington appropriates every account except the General Fund-State for the two years
 * together, so its totals by fund/account and by section are two-year figures. A snapshot here has
 * no fiscal year and no role: its figures are never split into years, halved or added to a
 * year's.
 */
export interface BudgetBienniumSnapshot {
  /** Unique within the cycle, among year snapshots too: "biennium-2025-27-adopted". */
  id: string;
  stage: BudgetStage;
  stageLabel: string;
  /** The header of the column the figures come from, as printed. */
  columnLabel: string;
  totals: BudgetTotal[];
  tables: BudgetTable[];
  notes: string[];
}

export interface BudgetBiennium {
  /** The two years, as the state names them: "2025-27". */
  label: string;
  snapshots: BudgetBienniumSnapshot[];
}

export interface BudgetEvent {
  kind: BudgetEventKind;
  /** YYYY-MM-DD, or YYYY-MM when the source gives only a month. */
  date: string;
  label: string;
  /** "held" once the source says it happened; "scheduled" for a date announced ahead. */
  status: "held" | "scheduled";
  receipt: BudgetCite & { quote: string };
}

/** A check the pipeline ran on the figures, kept with them so a reader can see what was verified. */
export interface BudgetCheck {
  id: string;
  description: string;
  passed: true;
  /**
   * The second reading only, for a place that keeps a fingerprint: the sha256 of every PDF figure
   * (document sha256, page, amount) that pdfplumber confirmed when the pipeline ran. A test can
   * recompute it from the data, without pdfplumber, to see that no figure has changed since.
   */
  fingerprint?: string;
}

/** One budget cycle of one place: data/budgets/<placeId>/<cycle>.json */
export interface BudgetCycleFile {
  schemaVersion: typeof BUDGETS_SCHEMA_VERSION;
  placeId: string;
  placeName: string;
  /** "fy2027", or "fy2026-2027" for a biennium. */
  cycle: string;
  /** "Fiscal year 2027 (September 1, 2026 to August 31, 2027)". */
  cycleLabel: string;
  fiscalYearStartMonth: number;
  /** annual: one year per book; biennial: two years appropriated together. */
  cadence: "annual" | "biennial";
  documents: BudgetDocument[];
  events: BudgetEvent[];
  /**
   * The fiscal years' figures: at least one, except in a biennium-only cycle (a biennial cycle
   * whose `biennium` has a spending total and whose state prints no fiscal-year figure).
   */
  snapshots: BudgetSnapshot[];
  /** Two-year figures of a biennial cycle, where the book appropriates for the biennium as a whole. */
  biennium?: BudgetBiennium;
  checks: BudgetCheck[];
  notes: string[];
}

/** One comparison of an adopted all-funds budget with Census general expenditure for the same year. */
export interface BudgetCensusComparison {
  fiscalYear: number;
  budget: { amount: number; snapshot: string; cycle: string; basis: string };
  census: { amount: number; sourceId: string; basis: string };
  /** budget / census, to 3 decimals. */
  ratio: number;
  differences: string[];
}

/** data/budgets/<placeId>/census-crosscheck.json */
export interface BudgetCensusCrosscheck {
  schemaVersion: typeof BUDGETS_SCHEMA_VERSION;
  placeId: string;
  comparisons: BudgetCensusComparison[];
  /** Why a comparison could not be made, when none was. */
  unavailable: string | null;
}

// ---- runtime validation ----

const id = z.string().regex(/^[a-z0-9][a-z0-9-]*$/);
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

/** A1-style cell or range: "F455", "B455:F455", "$B$2:$F$40". */
export const CELL_RANGE = /^\$?[A-Z]{1,3}\$?[1-9]\d*(:\$?[A-Z]{1,3}\$?[1-9]\d*)?$/;

/** The document formats whose receipts name a sheet and cell range instead of a page. */
export const SPREADSHEET_FORMATS = ["xlsx", "xls"] as const;

const cite = z.strictObject({
  doc: id,
  page: z.number().int().positive().nullable(),
  pageLabel: z.string().min(1),
  sheet: z.string().min(1).max(31).optional(),
  range: z.string().regex(CELL_RANGE).optional(),
  table: z.string().min(1),
  row: z.string().min(1).nullable(),
  column: z.string().min(1).nullable(),
});

const receipt = cite.extend({
  derived: z.strictObject({ method: z.string().min(1), inputs: z.array(cite).min(1) }).optional(),
});

const value = z.strictObject({ amount: z.number().finite(), receipt });

const line = z.strictObject({
  key: id,
  name: z.string().min(1),
  original: z.string().min(1),
  amount: z.number().finite(),
  receipt,
});

const measure = z.enum(BUDGET_MEASURES);
const scope = z.enum(BUDGET_SCOPES);

const total = z.strictObject({
  measure,
  scope,
  basisKey: id,
  basis: z.string().min(1),
  value,
});

const table = z.strictObject({
  id,
  measure,
  scope,
  dimension: z.enum(BUDGET_DIMENSIONS),
  basisKey: id,
  precision: z.number().positive(),
  title: z.string().min(1),
  total: value,
  lines: z.array(line).min(1),
});

const snapshot = z.strictObject({
  id,
  fiscalYear: z.number().int().min(1990).max(2100),
  stage: z.enum(BUDGET_STAGES),
  stageLabel: z.string().min(1),
  role: z.enum(SNAPSHOT_ROLES),
  columnLabel: z.string().min(1),
  totals: z.array(total).min(1),
  tables: z.array(table),
  notes: z.array(z.string().min(1)),
});

const document = z.strictObject({
  id,
  title: z.string().min(1),
  publisher: z.string().min(1),
  url: z.string().url().startsWith("https://"),
  format: z.enum(["pdf", "json", "html", "csv", ...SPREADSHEET_FORMATS]),
  sha256: z.string().regex(/^[0-9a-f]{64}$/),
  bytes: z.number().int().positive(),
  retrieved: isoDate,
  pages: z.number().int().positive().nullable(),
  sourceId: id,
});

const event = z.strictObject({
  kind: z.enum(BUDGET_EVENT_KINDS),
  date: z.string().regex(/^\d{4}-\d{2}(-\d{2})?$/),
  label: z.string().min(1),
  status: z.enum(["held", "scheduled"]),
  receipt: cite.extend({ quote: z.string().min(1) }),
});

const check = z
  .strictObject({
    id,
    description: z.string().min(1),
    passed: z.literal(true),
    fingerprint: z
      .string()
      .regex(/^[0-9a-f]{64}$/)
      .optional(),
  })
  .refine((c) => c.fingerprint === undefined || c.id === "second-reading", {
    message: "only the second reading has a fingerprint",
  });

const bienniumSnapshot = z.strictObject({
  id,
  stage: z.enum(BUDGET_STAGES),
  stageLabel: z.string().min(1),
  columnLabel: z.string().min(1),
  totals: z.array(total).min(1),
  tables: z.array(table),
  notes: z.array(z.string().min(1)),
});

const biennium = z.strictObject({
  label: z.string().regex(/^(19|20)\d{2}-\d{2}$/),
  snapshots: z.array(bienniumSnapshot).min(1),
});

/**
 * Whether a cycle may have no fiscal-year snapshots: only a biennial cycle whose `biennium` table
 * has at least one stage with a spending total. Such a state appropriates for the two years as a
 * whole and prints no fiscal-year figure (Wyoming, North Dakota, Oregon); its figures are never
 * halved or assigned to a year.
 */
function bienniumOnlyAllowed(file: {
  cadence: string;
  biennium?: { snapshots: { totals: { measure: string }[] }[] } | undefined;
}): boolean {
  return (
    file.cadence === "biennial" &&
    (file.biennium?.snapshots ?? []).some((s) => s.totals.some((t) => t.measure === "spending"))
  );
}

/**
 * A biennium-only cycle: no fiscal-year snapshots, every figure a two-year total in its `biennium`.
 * Nothing on the site or in the checks may show or compare a fiscal-year figure for it.
 */
export function isBienniumOnly<T extends Pick<BudgetCycleFile, "snapshots" | "biennium">>(
  file: T,
): file is T & { biennium: BudgetBiennium } {
  return file.snapshots.length === 0 && file.biennium !== undefined;
}

const cycleFile = z
  .strictObject({
    schemaVersion: z.literal(BUDGETS_SCHEMA_VERSION),
    placeId: z.string().regex(/^(us|\d{2}|\d{7})$/),
    placeName: z.string().min(1),
    cycle: z.string().regex(/^fy\d{4}(-\d{4})?$/),
    cycleLabel: z.string().min(1),
    fiscalYearStartMonth: z.number().int().min(1).max(12),
    cadence: z.enum(["annual", "biennial"]),
    documents: z.array(document).min(1),
    events: z.array(event),
    // At least one fiscal-year snapshot, except in a biennium-only cycle (see isBienniumOnly and
    // the refinement below).
    snapshots: z.array(snapshot),
    biennium: biennium.optional(),
    checks: z.array(check).min(1),
    notes: z.array(z.string().min(1)),
  })
  .superRefine((file, ctx) => {
    if (file.snapshots.length === 0 && !bienniumOnlyAllowed(file))
      ctx.addIssue({
        code: "custom",
        path: ["snapshots"],
        message:
          "snapshots: a cycle needs at least one fiscal-year snapshot; only a biennial cycle whose biennium table has a spending total may have none",
      });
    const docs = new Set(file.documents.map((d) => d.id));
    const unknown = (where: string, doc: string) =>
      ctx.addIssue({ code: "custom", message: `${where}: unknown document "${doc}"` });
    const formats = new Map(file.documents.map((d) => [d.id, d.format as string]));
    // A spreadsheet receipt names a sheet and cells and no page; any other receipt names no sheet.
    const sheetRule = (where: string, c: BudgetCite) => {
      const spreadsheet = (SPREADSHEET_FORMATS as readonly string[]).includes(
        formats.get(c.doc) ?? "",
      );
      if (spreadsheet && (c.page !== null || !c.sheet || !c.range))
        ctx.addIssue({
          code: "custom",
          message: `${where}: a receipt for the spreadsheet "${c.doc}" needs a sheet and a cell range, and no page`,
        });
      if (!spreadsheet && (c.sheet !== undefined || c.range !== undefined))
        ctx.addIssue({
          code: "custom",
          message: `${where}: a sheet or cell range is only for spreadsheet documents ("${c.doc}" is not one)`,
        });
    };
    for (const e of file.events) {
      if (!docs.has(e.receipt.doc)) unknown(e.label, e.receipt.doc);
      else sheetRule(e.label, e.receipt);
    }
    const snapshotIds = new Set<string>();
    if (file.biennium) {
      const b = file.biennium;
      const years = /^fy(\d{4})-(\d{4})$/.exec(file.cycle);
      const first = Number(years?.[1]);
      const second = Number(years?.[2]);
      const label = `${first - 1}-${String(second).slice(2)}`;
      if (file.cadence !== "biennial" || !years || second !== first + 1)
        ctx.addIssue({
          code: "custom",
          message: "a biennium table belongs to a biennial cycle named for its two years",
        });
      else if (b.label !== label)
        ctx.addIssue({
          code: "custom",
          message: `the biennium "${b.label}" is not the cycle ${file.cycle}'s (${label})`,
        });
      for (const s of b.snapshots) {
        if (snapshotIds.has(s.id))
          ctx.addIssue({ code: "custom", message: `duplicate snapshot ${s.id}` });
        snapshotIds.add(s.id);
        const tableIds = new Set<string>();
        for (const t of s.tables) {
          if (tableIds.has(t.id))
            ctx.addIssue({ code: "custom", message: `${s.id}: duplicate table ${t.id}` });
          tableIds.add(t.id);
        }
        const counted = [...s.totals, ...s.tables].filter((x) => isPositionsMeasure(x.measure));
        if (counted.length > 0)
          ctx.addIssue({
            code: "custom",
            message: `${s.id}: a two-year table records money, not positions`,
          });
        for (const r of snapshotReceipts(s)) {
          if (!docs.has(r.doc)) unknown(s.id, r.doc);
          else sheetRule(s.id, r);
          for (const input of r.derived?.inputs ?? []) {
            if (!docs.has(input.doc)) unknown(s.id, input.doc);
            else sheetRule(s.id, input);
          }
        }
      }
    }
    for (const s of file.snapshots) {
      if (snapshotIds.has(s.id))
        ctx.addIssue({ code: "custom", message: `duplicate snapshot ${s.id}` });
      snapshotIds.add(s.id);
      const tableIds = new Set<string>();
      for (const t of s.tables) {
        if (tableIds.has(t.id))
          ctx.addIssue({ code: "custom", message: `${s.id}: duplicate table ${t.id}` });
        tableIds.add(t.id);
      }
      for (const r of snapshotReceipts(s)) {
        if (!docs.has(r.doc)) unknown(s.id, r.doc);
        else sheetRule(s.id, r);
        for (const input of r.derived?.inputs ?? []) {
          if (!docs.has(input.doc)) unknown(s.id, input.doc);
          else sheetRule(s.id, input);
        }
      }
    }
  });

const crosscheckFile = z.strictObject({
  schemaVersion: z.literal(BUDGETS_SCHEMA_VERSION),
  placeId: z.string().regex(/^(us|\d{2}|\d{7})$/),
  comparisons: z.array(
    z.strictObject({
      fiscalYear: z.number().int(),
      budget: z.strictObject({
        amount: z.number().finite(),
        snapshot: id,
        cycle: z.string().min(1),
        basis: z.string().min(1),
      }),
      census: z.strictObject({
        amount: z.number().finite(),
        sourceId: z.string().min(1),
        basis: z.string().min(1),
      }),
      ratio: z.number().finite(),
      differences: z.array(z.string().min(1)).min(1),
    }),
  ),
  unavailable: z.string().min(1).nullable(),
});

/** Every receipt in a snapshot: its totals, its tables' totals and every line. */
export function snapshotReceipts<R = BudgetReceipt>(s: {
  totals: { value: { receipt: R } }[];
  tables: { total: { receipt: R }; lines: { receipt: R }[] }[];
}): R[] {
  return [
    ...s.totals.map((t) => t.value.receipt),
    ...s.tables.flatMap((t) => [t.total.receipt, ...t.lines.map((l) => l.receipt)]),
  ];
}

export function validateBudgetCycle(input: unknown, label = "budget cycle"): BudgetCycleFile {
  const result = cycleFile.safeParse(input);
  if (!result.success) throw new ValidationError(label, result.error);
  return result.data as BudgetCycleFile;
}

export function validateBudgetCrosscheck(
  input: unknown,
  label = "budget census crosscheck",
): BudgetCensusCrosscheck {
  const result = crosscheckFile.safeParse(input);
  if (!result.success) throw new ValidationError(label, result.error);
  return result.data as BudgetCensusCrosscheck;
}

// ---- execution: budget against actual, and budgets by program ----
//
// data/budgets/<placeId>/execution.json: how much of a budget has been spent, by agency or fund
// and fiscal year, where the government publishes its budget and its actual spending side by side
// in one machine-readable dataset (pipeline/budgets/run-execution.ts; docs/budgets-method.md,
// "Budget and spending so far"). Every figure is a sum the publisher's own portal computed, with
// the query's URL and sha256 as its receipt. The budget figure is the one the source states, under
// the source's own name and definition; nothing here is compared with the budget books' figures.
// A program table splits the same figures (or, where the source publishes no actuals by program,
// the budget alone) by program within each agency.

export const EXECUTION_SCHEMA_VERSION = 1;

/** How an execution table splits its total. Program lines name the agency they belong to. */
export const EXECUTION_DIMENSIONS = ["department", "fund", "program"] as const;
export type ExecutionDimension = (typeof EXECUTION_DIMENSIONS)[number];

/**
 * Which budget figure the source states: "adopted" is the budget as adopted, unchanged;
 * "revised" is the adopted budget with the year's amendments and transfers; "available" is all
 * the spending authority the year has (revised budget plus carried-forward and other authority);
 * "unstated" is a budget column the source names without saying which of these it is.
 */
export const EXECUTION_BUDGET_KINDS = ["adopted", "revised", "available", "unstated"] as const;
export type ExecutionBudgetKind = (typeof EXECUTION_BUDGET_KINDS)[number];

/**
 * in_progress: the data runs to a date before the fiscal year ended, so the spending is the year
 * so far. ended: the data runs past the year's last day (the publisher may still post closing
 * entries; the audited figure is the annual report's).
 */
export const EXECUTION_STATUSES = ["in_progress", "ended"] as const;
export type ExecutionStatus = (typeof EXECUTION_STATUSES)[number];

/** One of the source's amount columns, under its own name and definition. */
export interface ExecutionColumn {
  /** The column (field) the publisher's dataset names: "total_budget". */
  field: string;
  /** Its name as the publisher labels it: "Total Budget". */
  label: string;
  /** The publisher's definition, quoted; null where the publisher defines no such column. */
  definition: string | null;
}

/**
 * Whole dollars. A null amount is one the source doesn't state for that row (never zero); `share`
 * is spent divided by budget to four decimals, null where either is null or the budget isn't
 * positive.
 */
export interface ExecutionAmounts {
  budget: number | null;
  spent: number | null;
  encumbered: number | null;
  share: number | null;
  /** The receipt: the query document whose answer holds the figure (a line's row is its `original`). */
  doc: string;
}

export interface ExecutionLine extends ExecutionAmounts {
  /** Unique within the table; a program's key starts with its agency's key. */
  key: string;
  name: string;
  /** The label exactly as the source writes it. */
  original: string;
  /** Program lines only: the agency the program belongs to. */
  parent?: { key: string; name: string; original: string } | undefined;
}

export interface ExecutionTable {
  /** Unique within the file: "fy2026-general-fund-department". */
  id: string;
  /** The year the fiscal year ends. */
  fiscalYear: number;
  status: ExecutionStatus;
  /** YYYY-MM-DD: the date the data runs to, as the publisher states it. */
  asOf: string;
  /** How that date is known: "the portal's last update of the dataset's data". */
  asOfBasis: string;
  scope: BudgetScope;
  basisKey: string;
  /** Plain English: which funds and which rows the sums cover. */
  basis: string;
  dimension: ExecutionDimension;
  title: string;
  budgetKind: ExecutionBudgetKind;
  columns: {
    budget: ExecutionColumn;
    /** Null where the source publishes no actual spending for this split (a budget-only program table). */
    spent: ExecutionColumn | null;
    encumbered: ExecutionColumn | null;
  };
  total: ExecutionAmounts;
  lines: ExecutionLine[];
  notes: string[];
}

/** A table's total set against a second published figure for the same year. */
export interface ExecutionReconciliation {
  id: string;
  fiscalYear: number;
  /** The execution table whose total is compared. */
  table: string;
  measure: "budget" | "spent";
  /** The table's figure (for "spent" plus encumbered, where `withEncumbered`). */
  ours: number;
  withEncumbered: boolean;
  other: {
    amount: number;
    /** What the other figure is: "ACFR, General Fund budgetary comparison, actual expenditures and transfers out". */
    label: string;
    sourceId: string;
    /** Where it is printed or computed: page, table, row, column, or the query. */
    where: string;
  };
  /** ours minus other. */
  difference: number;
  /** difference / other, to four decimals. */
  share: number;
  /** Why the two differ, in the publishers' own terms. */
  explanation: string[];
}

/** A year, scope or agency the source doesn't cover, said so instead of shown as zero. */
export interface ExecutionGap {
  fiscalYear: number;
  scope: BudgetScope;
  /** "year", or the agency's name. */
  what: string;
  reason: string;
}

/** data/budgets/<placeId>/execution.json */
export interface BudgetExecutionFile {
  schemaVersion: typeof EXECUTION_SCHEMA_VERSION;
  placeId: string;
  placeName: string;
  fiscalYearStartMonth: number;
  publisher: string;
  /** The dataset's own page, for readers. */
  dataset: { title: string; url: string };
  documents: BudgetDocument[];
  tables: ExecutionTable[];
  reconciliations: ExecutionReconciliation[];
  missing: ExecutionGap[];
  checks: BudgetCheck[];
  notes: string[];
}

/** The last day of a fiscal year, YYYY-MM-DD. */
export function fiscalYearEnd(fiscalYear: number, startMonth: number): string {
  // A year is named for the calendar year it ends in, so it ends in the month before it starts.
  const month = startMonth === 1 ? 12 : startMonth - 1;
  const last = new Date(Date.UTC(fiscalYear, month, 0)).getUTCDate();
  return `${fiscalYear}-${String(month).padStart(2, "0")}-${String(last).padStart(2, "0")}`;
}

/** spent / budget to four decimals, or null. */
export function executionShare(budget: number | null, spent: number | null): number | null {
  if (budget === null || spent === null || budget <= 0) return null;
  return Math.round((spent / budget) * 10000) / 10000;
}

const executionColumn = z.strictObject({
  field: z.string().min(1),
  label: z.string().min(1),
  definition: z.string().min(1).nullable(),
});

const executionAmounts = {
  budget: z.number().int().nullable(),
  spent: z.number().int().nullable(),
  encumbered: z.number().int().nullable(),
  share: z.number().finite().nullable(),
  doc: id,
};

const executionLine = z.strictObject({
  ...executionAmounts,
  key: id,
  name: z.string().min(1),
  original: z.string().min(1),
  parent: z
    .strictObject({ key: id, name: z.string().min(1), original: z.string().min(1) })
    .optional(),
});

const executionTable = z.strictObject({
  id,
  fiscalYear: z.number().int().min(1990).max(2100),
  status: z.enum(EXECUTION_STATUSES),
  asOf: isoDate,
  asOfBasis: z.string().min(1),
  scope,
  basisKey: id,
  basis: z.string().min(1),
  dimension: z.enum(EXECUTION_DIMENSIONS),
  title: z.string().min(1),
  budgetKind: z.enum(EXECUTION_BUDGET_KINDS),
  columns: z.strictObject({
    budget: executionColumn,
    spent: executionColumn.nullable(),
    encumbered: executionColumn.nullable(),
  }),
  total: z.strictObject(executionAmounts),
  lines: z.array(executionLine).min(1),
  notes: z.array(z.string().min(1)),
});

const executionFile = z
  .strictObject({
    schemaVersion: z.literal(EXECUTION_SCHEMA_VERSION),
    placeId: z.string().regex(/^(\d{2}|\d{7})$/),
    placeName: z.string().min(1),
    fiscalYearStartMonth: z.number().int().min(1).max(12),
    publisher: z.string().min(1),
    dataset: z.strictObject({
      title: z.string().min(1),
      url: z.string().url().startsWith("https://"),
    }),
    documents: z.array(document).min(1),
    tables: z.array(executionTable).min(1),
    reconciliations: z.array(
      z.strictObject({
        id,
        fiscalYear: z.number().int(),
        table: id,
        measure: z.enum(["budget", "spent"]),
        ours: z.number().int(),
        withEncumbered: z.boolean(),
        other: z.strictObject({
          amount: z.number().int(),
          label: z.string().min(1),
          sourceId: z.string().min(1),
          where: z.string().min(1),
        }),
        difference: z.number().int(),
        share: z.number().finite(),
        explanation: z.array(z.string().min(1)).min(1),
      }),
    ),
    missing: z.array(
      z.strictObject({
        fiscalYear: z.number().int(),
        scope,
        what: z.string().min(1),
        reason: z.string().min(1),
      }),
    ),
    checks: z.array(check).min(1),
    notes: z.array(z.string().min(1)),
  })
  .superRefine((file, ctx) => {
    const issue = (message: string) => ctx.addIssue({ code: "custom", message });
    const docs = new Set(file.documents.map((d) => d.id));
    const ids = new Set<string>();
    for (const t of file.tables) {
      const where = `table ${t.id}`;
      if (ids.has(t.id)) issue(`${where}: duplicate id`);
      ids.add(t.id);
      const end = fiscalYearEnd(t.fiscalYear, file.fiscalYearStartMonth);
      if (t.asOf <= end !== (t.status === "in_progress"))
        issue(
          `${where}: status ${t.status} but the data runs to ${t.asOf} and the year ends ${end}`,
        );
      const keys = new Set<string>();
      for (const row of [t.total, ...t.lines]) {
        if (!docs.has(row.doc)) issue(`${where}: unknown document "${row.doc}"`);
        if (t.columns.spent === null && row.spent !== null)
          issue(`${where}: spent without a column`);
        if (t.columns.encumbered === null && row.encumbered !== null)
          issue(`${where}: encumbered without a column`);
        if (row.share !== executionShare(row.budget, row.spent))
          issue(`${where}: share ${row.share} is not spent / budget`);
      }
      for (const l of t.lines) {
        if (keys.has(l.key)) issue(`${where}: duplicate line ${l.key}`);
        keys.add(l.key);
        if ((t.dimension === "program") !== (l.parent !== undefined))
          issue(`${where}: ${l.key}: only program lines name an agency`);
        if (l.parent !== undefined && !l.key.startsWith(`${l.parent.key}--`))
          issue(`${where}: ${l.key}: a program's key starts with its agency's`);
      }
    }
    for (const r of file.reconciliations) {
      if (!ids.has(r.table)) issue(`reconciliation ${r.id}: unknown table ${r.table}`);
      if (r.difference !== r.ours - r.other.amount) issue(`reconciliation ${r.id}: difference`);
    }
    for (const g of file.missing)
      if (
        file.tables.some(
          (t) => t.fiscalYear === g.fiscalYear && t.scope === g.scope && g.what === "year",
        )
      )
        issue(`missing ${g.fiscalYear} ${g.scope}: the year has a table`);
  });

export function validateBudgetExecution(
  input: unknown,
  label = "budget execution",
): BudgetExecutionFile {
  const result = executionFile.safeParse(input);
  if (!result.success) throw new ValidationError(label, result.error);
  return result.data as BudgetExecutionFile;
}
