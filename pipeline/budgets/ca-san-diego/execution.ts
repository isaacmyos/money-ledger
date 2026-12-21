// San Diego: the adopted operating budget against actual spending, by department, from the City's
// two open datasets, Operating Budget and Operating Actuals (Department of Finance, CSV files on
// seshat.datasd.org with data dictionaries). Both list amounts at the expense or revenue account
// level, with the same department names, fund types and account numbers; the dictionaries say
// expense accounts begin with a 5, and only those rows are counted. Two scopes: all funds in the
// files, and the General Fund (fund type "General Fund").
//
// The actuals file has no year after fiscal 2023 (its last update, July 31, 2026), so the tables
// are fiscal 2019 to 2023, all ended; fiscal 2024 to 2026 are listed as missing.
//
// Second figure: the adopted budget book's totals (the Budget tab): Schedule I's General Fund
// expenditures and Schedule II's operating funds, fiscal 2021 to 2023. The datasets' adopted
// expense rows equal both to the dollar in each of those years.
import {
  executionShare,
  type ExecutionColumn,
  type ExecutionLine,
  type ExecutionTable,
} from "../../../schema/budgets.ts";
import { csvRecords } from "../../lib/csv.ts";
import { MONTHS } from "../../../shared/months.ts";
import { adoptedBookTotal } from "../lib/execution-book.ts";
import {
  reconciliation,
  type ExecutionContext,
  type ExecutionDocSpec,
  type ExecutionPlaceSpec,
} from "../lib/execution.ts";
import { normalizeLabel } from "../lib/normalize.ts";
import { capture, entryOf, itemAt, lastOf, must } from "../../../shared/must.ts";

/** "2026-07-31" as "July 31, 2026": reader text never shows ISO dates. */
const inWords = (iso: string): string => {
  const [y, m, d] = iso.slice(0, 10).split("-").map(Number);
  return `${MONTHS[(m ?? 1) - 1]} ${d}, ${y}`;
};

const SESHAT = "https://seshat.datasd.org";
const PORTAL = "https://data.sandiego.gov/datasets";
const FIRST = 2019;
const LAST = 2023;
const NOT_IN_ACTUALS = [2024, 2025, 2026];

const TERMS =
  "Open Data Commons Public Domain Dedication and License (PDDL), the datasets' license on the City of San Diego's open data portal. The portal's Terms of Use (https://data.sandiego.gov/help/guides/terms/) say downloading or using the data is acceptance of an agreement with the City (warranty exclusion, limitation of liability, indemnity); terms that bind by use are accepted by the site owner's standing decision of December 17, 2026 (docs/data-terms.md). The files are served from seshat.datasd.org, whose robots.txt answers 403 (read as none). Nothing was clicked or submitted on the portal.";

const doc = (
  id: string,
  title: string,
  url: string,
  format: ExecutionDocSpec["format"],
  coversYear: number,
): ExecutionDocSpec => ({ id, title, url, format, file: lastOf(url.split("/")), coversYear });

const DOCUMENTS: ExecutionDocSpec[] = [
  doc(
    "operating-budget",
    "Operating Budget (City of San Diego open data, CSV): every budget row by fiscal year, budget cycle, fund, department and account",
    `${SESHAT}/operating_budget/budget_operating_datasd.csv`,
    "csv",
    2026,
  ),
  doc(
    "operating-actuals",
    "Operating Actuals (City of San Diego open data, CSV): every actuals row by fiscal year, fund, department and account",
    `${SESHAT}/operating_actuals/actuals_operating_datasd.csv`,
    "csv",
    LAST,
  ),
  doc(
    "budget-dictionary",
    "Operating Budget data dictionary (CSV)",
    `${SESHAT}/operating_budget/operating_budget_dictionary_datasd.csv`,
    "csv",
    2026,
  ),
  doc(
    "actuals-dictionary",
    "Operating Actuals data dictionary (CSV)",
    `${SESHAT}/operating_actuals/operating_actuals_dictionary_datasd.csv`,
    "csv",
    LAST,
  ),
  {
    ...doc(
      "actuals-page",
      'Operating Actuals, the dataset\'s page on the portal (its "Last Updated" date)',
      `${PORTAL}/operating-actuals/`,
      "html",
      LAST,
    ),
    file: "operating-actuals-page.html",
  },
];

const BUDGET: ExecutionColumn = {
  field: "amount (Operating Budget)",
  label: "Amount budgeted",
  definition: "Amount budgeted",
};
const SPENT: ExecutionColumn = {
  field: "amount (Operating Actuals)",
  label: "Amount spent",
  definition: "Amount spent",
};
const EXPENSE_RULE =
  "Uniquely identifies an expense or revenue account. Revenue accounts begin with a 4 while expense accounts begin with a 5.";

/** Cents from the files' amounts ("509410", "-12.5"), exactly. */
function cents(s: string, where: string): number {
  const t = s.trim();
  if (!/^-?\d+(\.\d{1,2})?$/.test(t)) throw new Error(`${where}: not an amount: "${s}"`);
  const neg = t.startsWith("-");
  const [w, f = ""] = t.replace(/^-/, "").split(".") as [string, string?];
  const c = Number(w) * 100 + Number(f.padEnd(2, "0"));
  return neg ? -c : c;
}

/**
 * The rows of a CSV whose every field is quoted (as both files are), by header, read line by line:
 * much faster than a general parser on files of 60 MB. A line that doesn't split into the header's
 * fields stops the run.
 */
function* quotedRows(text: string, docId: string): Generator<Record<string, string>> {
  const field = /"((?:[^"]|"")*)"(?:,|$)/g;
  const split = (line: string): string[] =>
    [...line.matchAll(field)].map((m) => capture(m, 1).replace(/""/g, '"'));
  const lines = text.split(/\r?\n/);
  const header = split(lines[0] ?? "");
  for (let i = 1; i < lines.length; i++) {
    const line = itemAt(lines, i);
    if (line === "") continue;
    const cells = split(line);
    if (cells.length !== header.length)
      throw new Error(`${docId}: line ${i + 1} has ${cells.length} fields`);
    yield Object.fromEntries(header.map((h, k) => [h, itemAt(cells, k)]));
  }
}

/** A dictionary's description of a field must be the quoted definition, word for word. */
function confirm(ctx: ExecutionContext, docId: string, field: string, quote: string): void {
  const row = csvRecords(ctx.text(docId)).find((r) => r.field === field);
  if (row?.description?.trim() !== quote)
    throw new Error(`${docId}: ${field} is "${row?.description ?? "(missing)"}", not "${quote}"`);
}

interface Sums {
  budget: Map<string, number>;
  spent: Map<string, number>;
}

/** Expense rows summed in cents by fiscal year, scope and department. */
function sums(ctx: ExecutionContext): Map<string, Sums> {
  const out = new Map<string, Sums>();
  const at = (fy: number, scope: string) => {
    const k = `${fy}|${scope}`;
    if (!out.has(k)) out.set(k, { budget: new Map(), spent: new Map() });
    return entryOf(out, k);
  };
  const add = (m: Map<string, number>, dept: string, c: number) =>
    m.set(dept, (m.get(dept) ?? 0) + c);
  const read = (docId: string, col: "budget" | "spent") => {
    for (const r of quotedRows(ctx.text(docId), docId)) {
      if (!r.account_number?.startsWith("5")) continue;
      if (col === "budget" && r.budget_cycle !== "adopted") continue;
      const fy = 2000 + Number(r.report_fy);
      if (fy < FIRST || fy > LAST) continue;
      const dept = (r.dept_name ?? "").trim();
      if (dept === "")
        throw new Error(`${docId}: an expense row with no department (fiscal ${fy})`);
      const c = cents(r.amount ?? "", docId);
      add(at(fy, "all_funds")[col], dept, c);
      if (r.fund_type === "General Fund") add(at(fy, "general_fund")[col], dept, c);
    }
  };
  read("operating-budget", "budget");
  read("operating-actuals", "spent");
  return out;
}

/** The portal page's "Last Updated" date, as an ISO date. */
function lastUpdated(ctx: ExecutionContext): string {
  const m = /Last Updated\s*(?:<[^>]+>\s*)*([A-Z][a-z]{2} \d{1,2}, \d{4})/.exec(
    ctx.text("actuals-page"),
  );
  if (m === null) throw new Error("actuals-page: no Last Updated date");
  const d = new Date(`${m[1]} UTC`);
  if (Number.isNaN(d.getTime())) throw new Error(`actuals-page: not a date: ${m[1]}`);
  return d.toISOString().slice(0, 10);
}

function table(
  fy: number,
  scope: "all_funds" | "general_fund",
  s: Sums,
  asOf: string,
): ExecutionTable {
  const dollars = (c: number | undefined) => (c === undefined ? null : Math.round(c / 100));
  const depts = [...new Set([...s.budget.keys(), ...s.spent.keys()])].sort();
  const lines: ExecutionLine[] = [];
  for (const d of depts) {
    const budget = dollars(s.budget.get(d));
    const spent = dollars(s.spent.get(d));
    if ([budget, spent].every((x) => x === null || x === 0)) continue;
    const own = normalizeLabel(d);
    if (lines.some((l) => l.key === own.key))
      throw new Error(`fiscal ${fy}: two departments key to ${own.key}`);
    lines.push({
      key: own.key,
      name: own.name,
      original: d,
      budget,
      spent,
      encumbered: null,
      share: executionShare(budget, spent),
      doc: "operating-actuals",
    });
  }
  const total = (m: Map<string, number>) =>
    Math.round([...m.values()].reduce((a, b) => a + b, 0) / 100);
  const tb = total(s.budget);
  const ts = total(s.spent);
  const gf = scope === "general_fund";
  return {
    id: `fy${fy}-${gf ? "general-fund" : "all-funds"}`,
    fiscalYear: fy,
    status: "ended",
    asOf,
    asOfBasis: "the date the portal last updated the Operating Actuals dataset",
    scope,
    basisKey: gf ? "san-diego-operating-general-fund" : "san-diego-operating-all-funds",
    basis: gf
      ? "The expense accounts (account numbers beginning with 5) of the General Fund's rows in both files; the adopted budget only."
      : "The expense accounts (account numbers beginning with 5) of every operating fund in both files (General, Special Revenue, Enterprise, Internal Service and other funds); the adopted budget only. Capital projects have datasets of their own and aren't here.",
    dimension: "department",
    title: gf
      ? "Adopted budget and spending by department, General Fund"
      : "Adopted budget and spending by department, all funds",
    budgetKind: "adopted",
    columns: { budget: BUDGET, spent: SPENT, encumbered: null },
    total: {
      budget: tb,
      spent: ts,
      encumbered: null,
      share: executionShare(tb, ts),
      doc: "operating-budget",
    },
    lines,
    notes: [],
  };
}

export const sanDiegoExecution: ExecutionPlaceSpec = {
  placeId: "0666000",
  placeName: "San Diego",
  fiscalYearStartMonth: 7,
  publisher: "City of San Diego, Department of Finance",
  dataset: {
    title: "Operating Budget and Operating Actuals (City of San Diego open data)",
    url: `${PORTAL}/operating-actuals/`,
    terms: TERMS,
  },
  documents: DOCUMENTS,
  build(ctx) {
    confirm(ctx, "budget-dictionary", "amount", must(BUDGET.definition, "BUDGET.definition"));
    confirm(ctx, "actuals-dictionary", "amount", must(SPENT.definition, "SPENT.definition"));
    confirm(ctx, "budget-dictionary", "account_number", EXPENSE_RULE);
    confirm(ctx, "actuals-dictionary", "account_number", EXPENSE_RULE);
    const asOf = lastUpdated(ctx);
    const all = sums(ctx);
    const tables: ExecutionTable[] = [];
    for (let fy = FIRST; fy <= LAST; fy++)
      for (const scope of ["all_funds", "general_fund"] as const) {
        const s = all.get(`${fy}|${scope}`);
        if (s === undefined || s.budget.size === 0 || s.spent.size === 0)
          throw new Error(`fiscal ${fy} ${scope}: budget and actuals not both in the files`);
        tables.push(table(fy, scope, s, asOf));
      }
    const reconciliations = tables
      .filter((t) => t.fiscalYear >= 2021)
      .map((t) => {
        const gf = t.scope === "general_fund";
        const book = adoptedBookTotal(
          "0666000",
          `fy${t.fiscalYear}`,
          t.fiscalYear,
          gf ? "general-fund" : "operating-funds",
          gf ? "general_fund" : "all_funds",
        );
        return reconciliation(t, {
          id: `fy${t.fiscalYear}-adopted-${gf ? "general-fund" : "operating-funds"}`,
          measure: "budget",
          withEncumbered: false,
          other: {
            amount: book.amount,
            label: gf
              ? `The adopted budget book's General Fund expenditures, fiscal ${t.fiscalYear} (Schedule I, the Budget tab's figure)`
              : `The adopted budget book's operating fund expenditures, fiscal ${t.fiscalYear} (Schedule II, the Budget tab's figure)`,
            sourceId: book.sourceId,
            where: book.where,
          },
          explanation: [
            "The dataset's adopted expense rows and the book's schedule are the same budget: the Department of Finance publishes both.",
          ],
        });
      });
    return {
      tables,
      reconciliations,
      missing: NOT_IN_ACTUALS.flatMap((fy) =>
        (["all_funds", "general_fund"] as const).map((scope) => ({
          fiscalYear: fy,
          scope,
          what: "year",
          reason: `The Operating Actuals dataset, last updated ${inWords(asOf)}, has no year after fiscal ${LAST}, so fiscal ${fy}'s spending isn't published as data yet (its budget is).`,
        })),
      ),
      notes: [
        "Budget and spending come from two datasets of the City's Department of Finance with the same departments, funds and accounts; their rows are matched by fiscal year, department and fund type. Revenue accounts (beginning with 4) are left out.",
        "The budget is the adopted one (the budget file's “adopted” cycle), not the budget as amended during the year, so a department can spend more than its adopted budget.",
        "The audited spending figures are in the City's annual comprehensive financial reports, which aren't read here, so the dataset's spending has no second figure.",
      ],
    };
  },
};
