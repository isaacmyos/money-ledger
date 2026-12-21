// North Carolina: cache OpenBudget's vendor payment and budget files for a fiscal year and sum
// them, streaming one record at a time. Every file goes through cacheFile, so `--offline` rebuilds
// from data/raw/checkbooks/37/ with verified sha256s.
import { join } from "node:path";
import { mapCategory } from "../lib/category-map.ts";
import { csvFileRecords } from "../lib/csv-stream.ts";
import { GrantPayees } from "../lib/grant-rows.ts";
import { cacheFile, type FetchContext } from "../../lib/fetch/index.ts";
import { NC_CATEGORY_RULES, ncPayeeKind } from "./categories.ts";
import {
  NC_BUDGET_FILES,
  NC_BUDGET_HEADER,
  NC_LEDGER_NON_VENDOR_GROUPS,
  NC_NO_AGENCY,
  NC_VENDOR_FILES,
  NC_VENDOR_HEADER,
  ncBudgetPath,
  ncVendorPath,
} from "./config.ts";
import { parseCents } from "../../lib/money.ts";
import { capture, must } from "../../../shared/must.ts";

export interface NcCategoryRow {
  code: string;
  name: string;
  category: ReturnType<typeof mapCategory>["category"];
  rule: string;
  cents: number;
}

export interface NcYearData {
  fiscalYear: number;
  totalCents: number;
  /** Rows: one vendor's yearly total from one budget code, fund and account. */
  rows: number;
  negative: { rows: number; cents: number };
  /** Rows holding floating-point residue in scientific notation, read as zero. */
  residueRows: number;
  /** By the state's agency label (rows without one: "_Not Specified_ (<budget code>)"). */
  agencies: Map<string, number>;
  /** By payee name as recorded. */
  vendors: Map<string, number>;
  /** Agency and payee, joined by "\u0000": who each agency paid, for the payee ledger. */
  pairs: Map<string, number>;
  /** By account title, account group and mapped category. */
  categories: Map<string, NcCategoryRow>;
  /** The categories' grant rows by agency and payee (data/checkbooks/grants/). */
  grants: GrantPayees;
  /** By budget code title, for the cross-check with the budget files. */
  budgetCodes: Map<string, number>;
  file: { url: string; path: string };
}

/** Whole cents from a vendor file amount; floating-point residue ("1.136868E-13") is zero. */
export function ncAmountCents(text: string): { cents: number; residue: boolean } {
  const t = text.trim();
  if (/^-?\d(?:\.\d+)?E-\d+$/i.test(t)) {
    if (Math.abs(Number(t)) >= 0.005) throw new Error(`Not a residue amount: "${text}"`);
    return { cents: 0, residue: true };
  }
  return { cents: parseCents(t), residue: false };
}

/** Whole cents from a budget file amount ("$1,234.56", "-$12.00", "($12.00)"). */
export function ncLedgerCents(text: string): number {
  const t = text.trim();
  const paren = /^\((.*)\)$/.exec(t);
  return paren ? -parseCents(capture(paren, 1)) : parseCents(t);
}

function checkHeader(path: string, keys: string[], expected: readonly string[]): void {
  if (keys.join(",") !== expected.join(","))
    throw new Error(`${path}: unexpected columns ${keys.join(",")}`);
}

export async function fetchNcYear(options: FetchContext, fy: number): Promise<NcYearData> {
  const spec = NC_VENDOR_FILES[fy];
  if (!spec) throw new Error(`No vendor payment file listed for FY${fy}`);
  const path = ncVendorPath(fy);
  await cacheFile(options, spec.url, path, `NC OpenBudget vendor payments FY${fy}`);

  const data: NcYearData = {
    fiscalYear: fy,
    totalCents: 0,
    rows: 0,
    negative: { rows: 0, cents: 0 },
    residueRows: 0,
    agencies: new Map(),
    vendors: new Map(),
    pairs: new Map(),
    categories: new Map(),
    grants: new GrantPayees(),
    budgetCodes: new Map(),
    file: { url: spec.url, path },
  };
  let headerChecked = false;
  for await (const r of csvFileRecords(join(options.repoRoot, path))) {
    if (!headerChecked) {
      checkHeader(path, Object.keys(r), NC_VENDOR_HEADER);
      headerChecked = true;
    }
    if (must(r.fiscal_year, "r.fiscal_year").trim() !== String(fy))
      throw new Error(`${path}: a row of fiscal year ${r.fiscal_year} in the FY${fy} file`);
    const { cents, residue } = ncAmountCents(must(r.payment_amount, "r.payment_amount"));
    if (residue) data.residueRows += 1;
    data.totalCents += cents;
    data.rows += 1;
    if (cents < 0) {
      data.negative.rows += 1;
      data.negative.cents += cents;
    }
    const budgetCode = must(r.Budget_code_description, "r.Budget_code_description").trim();
    const rawAgency = must(r.agency, "r.agency").trim();
    const agency = rawAgency === NC_NO_AGENCY ? `${NC_NO_AGENCY} (${budgetCode})` : rawAgency;
    data.agencies.set(agency, (data.agencies.get(agency) ?? 0) + cents);
    const vendor = must(r.vendor, "r.vendor");
    data.vendors.set(vendor, (data.vendors.get(vendor) ?? 0) + cents);
    const pair = `${agency}\u0000${vendor}`;
    data.pairs.set(pair, (data.pairs.get(pair) ?? 0) + cents);
    data.budgetCodes.set(budgetCode, (data.budgetCodes.get(budgetCode) ?? 0) + cents);

    const code = must(r.account_description, "r.account_description").trim();
    const name = must(r.Major_Category_of_spending, "r.Major_Category_of_spending").trim();
    const { category, rule } = mapCategory(NC_CATEGORY_RULES, {
      code,
      name,
      agency: rawAgency,
      program: `${budgetCode} / ${must(r.Funds, "r.Funds").trim()}`,
      payeeType: ncPayeeKind(vendor),
    });
    const key = `${code}\u0000${name}\u0000${rule}`;
    const c = data.categories.get(key) ?? { code, name, category, rule, cents: 0 };
    c.cents += cents;
    data.categories.set(key, c);
    if (category === "grants_to_organizations") data.grants.add(key, agency, vendor, cents);
  }
  return data;
}

export interface NcLedgerYear {
  fiscalYear: number;
  /** Every "Actual" row's Requirement, in cents: the General Fund and Highway Fund ledger. */
  actualCents: number;
  /** Actual requirements by budget code title, leaving out personal services, intragovernmental
   *  transactions and reserves (not payments to vendors). */
  vendorLikeByCode: Map<string, number>;
  file: { url: string; path: string };
}

export async function fetchNcLedger(options: FetchContext, fy: number): Promise<NcLedgerYear> {
  const spec = NC_BUDGET_FILES[fy];
  if (!spec) throw new Error(`No budget data file listed for FY${fy}`);
  const path = ncBudgetPath(fy);
  await cacheFile(options, spec.url, path, `NC OpenBudget budget data FY${fy}`);
  const out: NcLedgerYear = {
    fiscalYear: fy,
    actualCents: 0,
    vendorLikeByCode: new Map(),
    file: { url: spec.url, path },
  };
  let headerChecked = false;
  for await (const r of csvFileRecords(join(options.repoRoot, path))) {
    if (!headerChecked) {
      checkHeader(path, Object.keys(r), NC_BUDGET_HEADER);
      headerChecked = true;
    }
    if (must(r.FISCAL_YEAR, "r.FISCAL_YEAR").trim() !== String(fy))
      throw new Error(`${path}: a row of fiscal year ${r.FISCAL_YEAR} in the FY${fy} file`);
    if (must(r.budget_type, "r.budget_type").trim() !== "Actual") continue;
    const cents = ncLedgerCents(must(r.Requirement, "r.Requirement"));
    out.actualCents += cents;
    if (
      NC_LEDGER_NON_VENDOR_GROUPS.has(must(r.ACCOUNT_GROUP_TITLE, "r.ACCOUNT_GROUP_TITLE").trim())
    )
      continue;
    const title = must(r.BUD_LONG_TITLE, "r.BUD_LONG_TITLE").trim();
    out.vendorLikeByCode.set(title, (out.vendorLikeByCode.get(title) ?? 0) + cents);
  }
  return out;
}
