// Tables from the City and County of Honolulu's budget datasets on data.honolulu.gov (Socrata).
// The Department of Budget and Fiscal Services (BFS) publishes each year's executive operating
// budget twice, as one dataset per edition: "Proposed FY27 Budget" (the Mayor's proposal, March)
// and "Adopted FY25 Budget" (the budget as adopted, June or July). Each dataset has one row per
// department, division, fund and object code, with actuals for two earlier years, the current
// year's budget and the budget year's figure; it prints no totals.
//
// Most of the budget-year columns are stored as text ("$   8,063", "$   (21,000,000)" for a
// negative amount, "$   - 0" for zero), so data.honolulu.gov cannot sum them. The pipeline
// therefore downloads every row of a dataset (the budget-year column, the department and the fund)
// as one JSON document and adds the rows itself. Each figure is recorded as derived: the method
// names the rows it adds and the document holds every row, so anyone can redo the sum. The rows are
// checked as they are read: every amount must be in one of the formats above and in whole dollars,
// every row must name its department and fund, a department or fund code must always carry the same
// name, and the number of rows must equal the count the dataset's own column statistics give.
import type {
  BudgetCite,
  BudgetLine,
  BudgetReceipt,
  BudgetStage,
  BudgetTable,
  BudgetValue,
} from "../../../schema/budgets.ts";
import { normalizeLabel } from "../lib/normalize.ts";
import type { PlaceContext } from "../lib/place.ts";

export const HONOLULU_OPEN_DATA = "https://data.honolulu.gov";

/** One edition's dataset: its id, its fields and its name as BFS gives it. */
export interface Edition {
  fiscalYear: number;
  stage: BudgetStage;
  /** Four-by-four id of the dataset ("puaw-t6sa"). */
  dataset: string;
  /** API field of the budget year's column ("fy_2027_proposed_budget"). */
  field: string;
  /** API fields of the department code and fund code (named differently in FY 2022 proposed). */
  departmentCode: string;
  fundCode: string;
  /**
   * The year whose dataset holds the figures, when it is not `fiscalYear`: an adopted budget read
   * from the next year's dataset, which restates it (role prior_year_restated).
   */
  restatedIn?: number;
  /**
   * The dataset has one unlabeled row (no department, fund or codes) holding the total of the
   * other rows (Proposed FY21 Budget). It must equal their sum and is not added.
   */
  totalRow?: boolean;
}

/**
 * The stage a dataset's name gives: "Proposed FY27 Budget" is the Mayor's proposal and "Adopted
 * FY27 Budget" the adopted budget. Any other name stops the place: the stage is never read from a
 * column heading.
 */
export function editionStage(name: string): { stage: BudgetStage; fiscalYear: number } {
  const m = /^(Proposed|Adopted) FY(\d{2}) Budget$/.exec(name.trim());
  if (!m) throw new Error(`"${name}" is not a Proposed or Adopted FYnn Budget dataset`);
  return { stage: m[1] === "Adopted" ? "adopted" : "proposed", fiscalYear: 2000 + Number(m[2]) };
}

/** The dataset's name as BFS gives it, for an edition. */
export const datasetNameOf = (e: Edition): string =>
  `${e.stage === "adopted" ? "Adopted" : "Proposed"} FY${String(e.restatedIn ?? e.fiscalYear).slice(2)} Budget`;

/** Every row of the dataset, the four fields read, in the portal's row order (stable bytes). */
export function rowsUrl(e: Edition): string {
  const params: [string, string][] = [
    ["$select", ["department_name", e.departmentCode, "fund_name", e.fundCode, e.field].join(",")],
    ["$order", ":id"],
    ["$limit", "50000"],
  ];
  const query = params.map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join("&");
  return `${HONOLULU_OPEN_DATA}/resource/${e.dataset}.json?${query}`;
}

/** The dataset's metadata (name, publisher, dates). */
export const metadataUrl = (e: Edition): string =>
  `${HONOLULU_OPEN_DATA}/api/views/metadata/v1/${e.dataset}`;

/** The dataset's columns (names as shown on the portal, API field names, row statistics). */
export const columnsUrl = (e: Edition): string =>
  `${HONOLULU_OPEN_DATA}/api/views/${e.dataset}/columns.json`;

/**
 * An amount as the dataset stores it, in whole dollars. Text columns print "$   8,063",
 * "$   (21,000,000)" (negative) and "$   - 0" (zero); number columns come from the API as plain
 * strings ("42569", "-1200"). Cents, or anything else, stop the place.
 */
export function parseAmount(value: unknown, where: string): number {
  if (typeof value !== "string")
    throw new Error(`${where}: expected an amount, got ${String(value)}`);
  const v = value.trim();
  let amount: number | null = null;
  let m: RegExpExecArray | null;
  if (/^\$\s*-\s*0$/.test(v) || /^\$\s*-$/.test(v)) amount = 0;
  else if ((m = /^\$\s*(\d{1,3}(?:,\d{3})*)$/.exec(v))) amount = Number(m[1]?.replace(/,/g, ""));
  else if ((m = /^\$\s*\((\d{1,3}(?:,\d{3})*)\)$/.exec(v)))
    amount = -Number(m[1]?.replace(/,/g, ""));
  else if ((m = /^(-?\d+)(?:\.0+)?$/.exec(v))) amount = Number(m[1]);
  if (amount === null || !Number.isSafeInteger(amount))
    throw new Error(`${where}: ${JSON.stringify(value)} is not a whole-dollar amount`);
  return amount === 0 ? 0 : amount;
}

/** One group of rows: their sum and how many rows it adds. */
export interface Group {
  amount: number;
  rows: number;
}

/** What a dataset's rows add up to, by department, by fund, and for the General Fund. */
export interface DatasetSums {
  rows: number;
  /** The unlabeled total row's amount, where the edition has one (checked against the sum). */
  totalRow: number | null;
  total: Group;
  generalFund: Group;
  otherFunds: Group;
  byDepartment: Map<string, Group>;
  generalFundByDepartment: Map<string, Group>;
  byFund: Map<string, Group>;
}

/** The General Fund's code and name, as every dataset gives them. */
export const GENERAL_FUND = { code: "110", name: "General Fund" } as const;

function add(map: Map<string, Group>, key: string, amount: number): void {
  const g = map.get(key) ?? { amount: 0, rows: 0 };
  g.amount += amount;
  g.rows += 1;
  map.set(key, g);
}

function text(row: Record<string, unknown>, field: string, where: string): string {
  const value = row[field];
  if (typeof value !== "string" || value.trim() === "")
    throw new Error(`${where}: the row has no ${field}`);
  return value.trim();
}

/** Add up a dataset's rows (the rows document's JSON). */
export function sumRows(json: unknown, e: Edition, where: string): DatasetSums {
  if (!Array.isArray(json)) throw new Error(`${where} is not a list of Socrata rows`);
  const sums: DatasetSums = {
    rows: 0,
    totalRow: null,
    total: { amount: 0, rows: 0 },
    generalFund: { amount: 0, rows: 0 },
    otherFunds: { amount: 0, rows: 0 },
    byDepartment: new Map(),
    generalFundByDepartment: new Map(),
    byFund: new Map(),
  };
  const deptNames = new Map<string, string>();
  const fundNames = new Map<string, string>();
  const same = (names: Map<string, string>, code: string, name: string, what: string) => {
    const known = names.get(code);
    if (known !== undefined && known !== name)
      throw new Error(`${where}: ${what} ${code} is named both "${known}" and "${name}"`);
    names.set(code, name);
  };
  for (const [i, raw] of json.entries()) {
    if (typeof raw !== "object" || raw === null) throw new Error(`${where}: row ${i} is not a row`);
    const row = raw as Record<string, unknown>;
    const at = `${where} row ${i}`;
    const labels = ["department_name", "fund_name", e.departmentCode, e.fundCode];
    if (e.totalRow && labels.every((f) => row[f] === undefined || row[f] === "")) {
      if (sums.totalRow !== null) throw new Error(`${at}: a second unlabeled row`);
      sums.totalRow = parseAmount(row[e.field], at);
      continue;
    }
    const dept = text(row, "department_name", at);
    const fund = text(row, "fund_name", at);
    const deptCode = text(row, e.departmentCode, at);
    const fundCode = text(row, e.fundCode, at);
    same(deptNames, deptCode, dept, "department");
    same(fundNames, fundCode, fund, "fund");
    if ((fundCode === GENERAL_FUND.code) !== (fund === GENERAL_FUND.name))
      throw new Error(`${at}: fund ${fundCode} "${fund}" breaks the General Fund's code and name`);
    const amount = parseAmount(row[e.field], at);
    const general = fundCode === GENERAL_FUND.code;
    sums.rows += 1;
    sums.total.amount += amount;
    sums.total.rows += 1;
    const side = general ? sums.generalFund : sums.otherFunds;
    side.amount += amount;
    side.rows += 1;
    add(sums.byDepartment, dept, amount);
    add(sums.byFund, fund, amount);
    if (general) add(sums.generalFundByDepartment, dept, amount);
  }
  if (e.totalRow && sums.totalRow !== sums.total.amount)
    throw new Error(
      `${where}: the unlabeled total row holds ${String(sums.totalRow)}, the rows add to ${sums.total.amount}`,
    );
  const names = [...deptNames.values()];
  if (new Set(names).size !== names.length)
    throw new Error(`${where}: two department codes share a name`);
  const funds = [...fundNames.values()];
  if (new Set(funds).size !== funds.length)
    throw new Error(`${where}: two fund codes share a name`);
  return sums;
}

/** The dataset's column for an API field, from its columns document. */
export function columnOf(
  json: unknown,
  field: string,
  where: string,
): { name: string; nonNull: number | null } {
  if (!Array.isArray(json)) throw new Error(`${where} is not a list of columns`);
  const col = (json as { fieldName?: unknown; name?: unknown; cachedContents?: unknown }[]).find(
    (c) => c.fieldName === field,
  );
  if (!col || typeof col.name !== "string") throw new Error(`${where}: no column ${field}`);
  const cached = col.cachedContents as { non_null?: unknown; null?: unknown } | undefined;
  const nonNull =
    typeof cached?.non_null === "string" && /^\d+$/.test(cached.non_null)
      ? Number(cached.non_null) + (typeof cached.null === "string" ? Number(cached.null) : 0)
      : null;
  return { name: col.name, nonNull };
}

/** Where a sum is: the rows document, the rows added, and the column. */
export interface SumCite {
  doc: string;
  /** The dataset's name ("Proposed FY27 Budget"). */
  dataset: string;
  /** The column's header as data.honolulu.gov shows it ("FY 2027 Proposed Budget"). */
  header: string;
  /** The column label recorded on every figure: "<dataset>: <header>". */
  column: string;
  stage: BudgetStage;
  /** The table's title. */
  table: string;
}

const fmtRows = (n: number) => `${n.toLocaleString("en-US")} row${n === 1 ? "" : "s"}`;

/**
 * A derived figure: the sum of the rows a filter selects. The receipt names the rows document and
 * the filter; the method says which stage the figure is and how it was added.
 */
export function sumValue(at: SumCite, g: Group, row: string | null, filter: string): BudgetValue {
  const cite: BudgetCite = {
    doc: at.doc,
    page: null,
    pageLabel: `${at.dataset} (data.honolulu.gov), ${filter}`,
    table: at.dataset,
    row,
    column: at.header,
  };
  const receipt: BudgetReceipt = {
    ...cite,
    table: at.table,
    column: at.column,
    derived: {
      method: `${at.stage === "adopted" ? "Adopted" : "Proposed"} budget figure = the sum of the ${fmtRows(g.rows)} of the ${at.dataset} dataset (${filter}) in the column "${at.header}"; the dataset prints its rows and no totals, so the pipeline adds them`,
      inputs: [cite],
    },
  };
  return { amount: g.amount, receipt };
}

/**
 * A table of groups (departments or funds), one line per group with a non-zero sum, and its total
 * over the same rows. A group summing to zero is left out (the dataset lists rows with nothing
 * budgeted that year); it changes no sum.
 */
export function sumTable(
  at: SumCite,
  meta: Pick<BudgetTable, "id" | "measure" | "scope" | "dimension" | "basisKey"> & {
    groups: Map<string, Group>;
    /** The column grouped by, as the portal names it ("Department Name"). */
    groupLabel: string;
    /** The rows the table covers, in words ("all rows"). */
    filter: string;
    total: Group;
    aliases?: Readonly<Record<string, string>>;
  },
): BudgetTable {
  const lines: BudgetLine[] = [];
  let rows = 0;
  for (const [label, g] of [...meta.groups.entries()].sort(([a], [b]) => a.localeCompare(b))) {
    rows += g.rows;
    if (g.amount === 0) continue;
    const { name, key } = normalizeLabel(label, meta.aliases);
    const value = sumValue(at, g, label, `${meta.filter}, ${meta.groupLabel} "${label}"`);
    lines.push({ key, name, original: label, amount: value.amount, receipt: value.receipt });
  }
  if (rows !== meta.total.rows)
    throw new Error(`${meta.id}: the groups hold ${rows} rows, the total ${meta.total.rows}`);
  return {
    id: meta.id,
    measure: meta.measure,
    scope: meta.scope,
    dimension: meta.dimension,
    basisKey: meta.basisKey,
    precision: 1,
    title: at.table,
    total: sumValue(at, meta.total, null, meta.filter),
    lines,
  };
}

/** Sums of each rows document, kept so a dataset is parsed once per run. */
const CACHE = new Map<string, DatasetSums>();

/** A dataset's sums, after checking its rows against its metadata and column statistics. */
export function datasetSums(
  ctx: PlaceContext,
  e: Edition,
  docs: { rows: string; metadata: string; columns: string },
): { sums: DatasetSums; dataset: string; header: string } {
  const meta = ctx.json(docs.metadata) as { name?: unknown; id?: unknown } | null;
  if (!meta || typeof meta.name !== "string" || meta.id !== e.dataset)
    throw new Error(`${docs.metadata} is not the metadata of ${e.dataset}`);
  const found = editionStage(meta.name);
  const year = e.restatedIn ?? e.fiscalYear;
  if (found.stage !== e.stage || found.fiscalYear !== year)
    throw new Error(`${e.dataset} is named "${meta.name}", not the FY ${year} ${e.stage} edition`);
  const column = columnOf(ctx.json(docs.columns), e.field, docs.columns);
  const sha = ctx.doc(docs.rows).document.sha256;
  const cacheKey = `${docs.rows}#${sha}`;
  let sums = CACHE.get(cacheKey);
  if (!sums) {
    sums = sumRows(ctx.json(docs.rows), e, docs.rows);
    CACHE.set(cacheKey, sums);
  }
  if (column.nonNull === null)
    throw new Error(`${docs.columns}: no row count for ${e.field} to check the download against`);
  const read = sums.rows + (sums.totalRow === null ? 0 : 1);
  if (column.nonNull !== read)
    throw new Error(
      `${docs.rows}: ${read} rows downloaded, the dataset's column statistics count ${column.nonNull}`,
    );
  return { sums, dataset: meta.name, header: column.name };
}
