// Map a state's own spending codes onto the shared "what they bought" categories with an ordered
// rule list: the first rule that matches wins, and every row records the id of its rule. A state's
// rules live in pipeline/checkbooks/<st>/categories.ts; guidance is in
// docs/checkbooks-adding-a-state.md ("Mapping categories").
import type { CheckbookCategory } from "../../../schema/checkbook.ts";

export interface CategoryRule {
  /** Stable id, recorded on every mapped row ("ct-55070-medicaid"). */
  id: string;
  category: CheckbookCategory;
  /** All given conditions must hold. */
  when: {
    /** Exact codes. */
    codes?: readonly string[];
    /** Inclusive numeric code ranges, compared as numbers. */
    codeRanges?: readonly (readonly [number, number])[];
    /** Code or category name matches. */
    name?: RegExp;
    /** The paying agency matches. */
    agency?: RegExp;
    /** The program, appropriation or sub-account matches. */
    program?: RegExp;
    /** The payee's entity type, as the state records it, matches ("" when it records none). */
    payeeType?: RegExp;
  };
  /** Why this rule exists, for reviewers. */
  note?: string;
}

export interface CodedRow {
  code: string;
  name: string;
  agency?: string;
  program?: string;
  payeeType?: string;
}

export const UNMAPPED_RULE = "unmapped";

function matches(rule: CategoryRule, row: CodedRow): boolean {
  const w = rule.when;
  if (w.codes && !w.codes.includes(row.code)) return false;
  if (w.codeRanges) {
    const n = Number(row.code);
    if (!Number.isFinite(n) || !w.codeRanges.some(([lo, hi]) => n >= lo && n <= hi)) return false;
  }
  if (w.name && !w.name.test(row.name)) return false;
  if (w.agency && !w.agency.test(row.agency ?? "")) return false;
  if (w.program && !w.program.test(row.program ?? "")) return false;
  if (w.payeeType && !w.payeeType.test(row.payeeType ?? "")) return false;
  return true;
}

/** The first matching rule, or the catch-all "other" with rule id "unmapped". */
export function mapCategory(
  rules: readonly CategoryRule[],
  row: CodedRow,
): { category: CheckbookCategory; rule: string } {
  for (const rule of rules)
    if (matches(rule, row)) return { category: rule.category, rule: rule.id };
  return { category: "other", rule: UNMAPPED_RULE };
}

/** Rule ids must be unique, and every rule needs at least one condition. */
export function checkRules(rules: readonly CategoryRule[]): void {
  const seen = new Set<string>();
  for (const r of rules) {
    if (seen.has(r.id)) throw new Error(`Duplicate category rule id ${r.id}`);
    seen.add(r.id);
    if (Object.keys(r.when).length === 0) throw new Error(`Category rule ${r.id} has no condition`);
  }
}

/** The largest share of a year's dollars (absolute amounts) allowed to fall to the catch-all rule. */
export const MAX_UNMAPPED_SHARE = 0.001;

/**
 * Fails a year when more than MAX_UNMAPPED_SHARE of its dollars (absolute amounts) fell to the
 * catch-all rule, naming the codes left unmapped so a rule can be written for them.
 */
export function checkUnmapped(
  where: string,
  rows: readonly { rule: string; cents: number; code: string; name: string }[],
  totalCents: number,
  label: (row: { code: string; name: string }) => string = (r) => `${r.code} ${r.name}`,
): void {
  const unmapped = rows.filter((r) => r.rule === UNMAPPED_RULE);
  const cents = unmapped.reduce((s, r) => s + Math.abs(r.cents), 0);
  if (cents <= MAX_UNMAPPED_SHARE * Math.abs(totalCents)) return;
  const share = (cents / totalCents).toFixed(4);
  const codes = [...new Set(unmapped.map(label))].join(", ");
  throw new Error(`${where}: ${share} of dollars are in unmapped codes: ${codes}`);
}
