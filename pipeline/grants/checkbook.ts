// Feeder 1: grants to organizations in a place's own checkbook, by the source's own codes.
//
// The checkbook layer maps every source code to a shared category, and "Grants to organizations"
// collects grants, aid and subsidies to non-government recipients; some places fill it by agency
// or by payee rather than by a code (Maryland's data has no object code, so its grant agencies are
// counted there). Here only the codes whose own name in the source says grant, aid, subsidy,
// contribution or subrecipient count (GRANT_WORDS), so every dollar traces to the source's own
// code list; the others are listed with the reason they are left out. Year totals are the
// checkbook file's own figures (data/checkbooks/<id>.json); recipients and agencies come from the
// grant rows the checkbook run wrote beside it (data/checkbooks/grants/<id>.json), where it did.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import {
  validateCheckbookGrants,
  type CheckbookGrantsFile,
} from "../../schema/checkbook-grants.ts";
import type { CheckbookFile } from "../../schema/checkbook.ts";
import {
  EXCLUDED_CODE_ROWS,
  GRANT_AGENCY_ROWS,
  GRANT_RECIPIENT_ROWS,
  type CheckbookGrantYear,
  type GrantsFile,
} from "../../schema/grants.ts";
import { parseJsonText } from "../../shared/read-json.ts";
import { ROOT } from "./config.ts";
import { itemAt, must } from "../../shared/must.ts";

/** A source code's own name that says the payment is a grant or aid to someone outside. */
export const GRANT_WORDS =
  /\b(grants?|grnts?|grnt|subventions?|subven|sub-?recipients?|subrecip\w*|subreceipt|sub-award|non-?profit|pass[ -]?thru|pass[ -]?through|contributions?|donations?|sponsorships?|subsid(y|ies|s)|incentives?|incen|delegate agency|dele agency|cdbg|chp ?380|section 380|awards?|aid +(to +)?(other +)?(organizations|orgs|non-?profit|private|institutions)|distributions? to (non|for-profit|contract|other|taxable)|other distributions? to|payments to non-?gov\w*|st(ate)? aid)\b/i;
/** Names that say the money goes to governments: aid to local governments is not a grant here. */
export const GOVERNMENT_WORDS =
  /\b(local gov\w*|to counties|to cities|school districts?)\b|pmts-local/i;

/** A class that mixes grants with other things: "Grants, Benefits & Claims", "State Aid/Grants/Loans". */
const MIXED_CLASS = /benefit|claim|loan|program distributions/i;

/** The words a code is judged by. A name that prefixes its class ("Grants, Benefits & Claims:
 *  Extended Coverage Losses") is judged by the detail after the colon, unless the class itself is
 *  a grant class ("City Grant Program: Community Based Org Srvcs"). */
function judgedName(name: string): string {
  const i = name.lastIndexOf(": ");
  if (i === -1) return name;
  const prefix = name.slice(0, i);
  if (GRANT_WORDS.test(prefix) && !MIXED_CLASS.test(prefix)) return name;
  return name.slice(i + 2);
}

export function grantCodeVerdict(name: string): { included: boolean; reason?: string } {
  const words = judgedName(name);
  if (GOVERNMENT_WORDS.test(words))
    return {
      included: false,
      reason:
        "Its name in the source says aid to local governments; the checkbook counts the organizations among its payees as grants.",
    };
  if (GRANT_WORDS.test(words)) return { included: true };
  return {
    included: false,
    reason:
      "Its name in the source doesn't say grant or aid; the checkbook counts it as grants to organizations by its agency, program or payee.",
  };
}

/** The source's field the codes come from, in words, per place. */
const FIELDS: Readonly<Record<string, string>> = {
  "0203000": "Account (account number and name)",
  "04": "Expense object (object code and name)",
  "0446000": "Expense code and name",
  "0455000": "Item",
  "06": "Account and account description",
  "0644000": "Account name, by data source",
  "0667000": "Character and object",
  "0820000": "Expense category and subcategory",
  "09": "Account and expense category",
  "10": "Category (account name)",
  "1714000": "Contract type",
  "2148003": "Expenditure category, spend category and expenditure type",
  "2404000": "Spend category and description",
  "25": "Object class and object code",
  "2507000": "Account and account description",
  "2622000": "Object description",
  "27": "Category, as the Minnesota Money Ledger's export groups Minnesota Management and Budget's expense types",
  "29": "Category description and detail",
  "2938000": "Account and account description",
  "32": "General ledger code and description",
  "3240000": "Activity",
  "3345140": "Description",
  "34": "Expenditure category and description",
  "36": "Spending purpose of the voucher line",
  "37": "Account description and major category of spending",
  "38": "Expenditure category and detail",
  "40": "Account and account name",
  "41": "Expenditure class",
  "4459000": "Expense category",
  "4805000": "Object code and name",
  "4819000": "Object code and name",
  "4827000": "Account and account name",
  "4835000": "GL account number and description",
  "50": "Account and account name",
  "51": "Category name and expense",
  "53": "Object and sub-object",
};

/** Places whose "codes" in the grants category are agencies, not the source's spending codes. */
const NO_CODE_FIELD: Readonly<Record<string, string>> = {
  "24": "Maryland's payment data has no object or account code, only the paying agency, the payee and the amount; the checkbook counts grants to organizations by the paying agency, so they can't be separated by the state's own codes.",
  "11": "The District's payment table has no object or account code, only the paying agency and a transaction code for how the payment was made; the checkbook counts grants to organizations by agency, so they can't be separated by the District's own codes.",
};

export function readGrantRows(placeId: string): CheckbookGrantsFile | null {
  const path = join(ROOT, "data", "checkbooks", "grants", `${placeId}.json`);
  if (!existsSync(path)) return null;
  return validateCheckbookGrants(
    parseJsonText(readFileSync(path, "utf8"), path),
    `data/checkbooks/grants/${placeId}.json`,
  );
}

const codeKey = (code: string, name: string) => `${code}\u0000${name}`;

/** The checkbook feeder of a place's grants file. */
export function checkbookFeeder(
  file: CheckbookFile,
  rows: CheckbookGrantsFile | null,
  sourceIds: readonly string[],
): GrantsFile["checkbook"] {
  const ids = sourceIds.length > 0 ? [...sourceIds] : [`checkbook-${file.placeId}`];
  const noField = NO_CODE_FIELD[file.placeId];
  if (noField !== undefined) return { status: "no_field", reason: noField, sourceIds: ids };
  // Each year that breaks its spending down by category, with the category whose codes are read.
  const withCategories = file.years.flatMap((y) =>
    Array.isArray(y.byCategory)
      ? [
          {
            y,
            grants: must(
              y.byCategory.find((c) => c.category === "grants_to_organizations"),
              `${file.name} FY${y.fiscalYear}: grants to organizations`,
            ),
          },
        ]
      : [],
  );
  if (withCategories.length === 0) {
    const note = file.years
      .map((y) => (Array.isArray(y.byCategory) ? null : y.byCategory.note))
      .find((n) => n !== null);
    return {
      status: "no_field",
      reason: note ?? "The checkbook has no spending code to separate grants by.",
      sourceIds: ids,
    };
  }

  // Every code the checkbook counts as grants to organizations, judged by its own name.
  const codes = new Map<
    string,
    { code: string; name: string; included: boolean; reason?: string; amount: number }
  >();
  for (const { grants: g } of withCategories) {
    for (const s of g.stateCategories) {
      const k = codeKey(s.code, s.name);
      const c = codes.get(k) ?? {
        code: s.code,
        name: s.name,
        ...grantCodeVerdict(s.name),
        amount: 0,
      };
      c.amount += Math.abs(s.amount);
      codes.set(k, c);
    }
  }
  const included = new Set([...codes.entries()].filter(([, c]) => c.included).map(([k]) => k));
  const includedAmount = [...codes.values()]
    .filter((c) => c.included)
    .reduce((sum, c) => sum + c.amount, 0);
  if (included.size === 0 || includedAmount === 0)
    return {
      status: "no_field",
      reason:
        "None of the codes the checkbook counts as grants to organizations is named a grant, aid or subsidy in the source's own code list.",
      sourceIds: ids,
    };

  const rowYears = new Map((rows?.years ?? []).map((y) => [y.fiscalYear, y]));
  const years: CheckbookGrantYear[] = [];
  for (const { y, grants: g } of withCategories) {
    const fromCodes = g.stateCategories
      .filter((s) => included.has(codeKey(s.code, s.name)))
      .reduce((sum, s) => sum + s.amount, 0);
    const r = rowYears.get(y.fiscalYear);
    let total = fromCodes;
    let recipients: CheckbookGrantYear["recipients"] = null;
    let byAgency: CheckbookGrantYear["byAgency"] = null;
    if (r !== undefined) {
      const kept = r.rows.filter(([c]) =>
        included.has(codeKey(itemAt(r.codes, c)[0], itemAt(r.codes, c)[1])),
      );
      const rowsTotal = kept.reduce((s, x) => s + x[3], 0);
      // The rows are apportioned over code × agency × payee, the file's codes over codes alone:
      // the two roundings differ by at most a dollar a row.
      if (Math.abs(rowsTotal - fromCodes) > Math.max(kept.length, 1))
        throw new Error(
          `${file.name} FY${y.fiscalYear}: grant rows sum to ${rowsTotal}, the file's codes to ${fromCodes}`,
        );
      total = rowsTotal;
      recipients = recipientsOf(kept, must(rows, "the grant rows file").payees, total);
      byAgency = agenciesOf(kept, r.agencies, total);
    }
    years.push({
      fiscalYear: y.fiscalYear,
      label: y.label,
      complete: y.complete,
      total,
      categoryTotal: g.amount,
      checkbookTotal: y.total,
      recipients,
      byAgency,
    });
  }
  const excluded = [...codes.values()]
    .filter((c) => !c.included)
    .sort((a, b) => b.amount - a.amount || a.code.localeCompare(b.code));
  const notes = [
    "Counted here: payments under the codes whose own name in the source says grant, aid, subsidy, contribution or subrecipient. The checkbook's Grants to organizations category can hold more (codes counted by agency or payee); each such code is listed with why it is left out.",
  ];
  if (rows === null)
    notes.push(
      "Recipients and agencies aren't shown: the checkbook run sums these codes without payees.",
    );
  return {
    status: "built",
    field: FIELDS[file.placeId] ?? "The source's spending code",
    codes: [
      ...[...codes.values()]
        .filter((c) => c.included)
        .sort((a, b) => b.amount - a.amount || a.code.localeCompare(b.code)),
      ...excluded.slice(0, EXCLUDED_CODE_ROWS),
    ].map(({ amount: _amount, ...c }) => c),
    otherExcludedCodes: Math.max(0, excluded.length - EXCLUDED_CODE_ROWS),
    years,
    sourceIds: ids,
    notes,
  };
}

type Row = readonly [number, number, number, number];

function recipientsOf(
  rows: readonly Row[],
  payees: readonly (readonly [string, "o" | "g"])[],
  total: number,
): NonNullable<CheckbookGrantYear["recipients"]> {
  const by = new Map<number, number>();
  let notNamed = 0;
  for (const [, , p, amount] of rows) {
    if (p < 0) notNamed += amount;
    else by.set(p, (by.get(p) ?? 0) + amount);
  }
  const sorted = [...by.entries()]
    .filter(([, a]) => a > 0)
    .sort((a, b) => b[1] - a[1] || itemAt(payees, a[0])[0].localeCompare(itemAt(payees, b[0])[0]));
  const top = sorted.slice(0, GRANT_RECIPIENT_ROWS).map(([p, amount]) => ({
    name: itemAt(payees, p)[0],
    amount,
    kind: itemAt(payees, p)[1],
  }));
  const topSum = top.reduce((s, x) => s + x.amount, 0);
  return { rows: top, otherNamed: total - topSum - notNamed, notNamed };
}

function agenciesOf(
  rows: readonly Row[],
  agencies: readonly string[],
  total: number,
): NonNullable<CheckbookGrantYear["byAgency"]> {
  const by = new Map<number, number>();
  for (const [, a, , amount] of rows) by.set(a, (by.get(a) ?? 0) + amount);
  const sorted = [...by.entries()]
    .filter(([, x]) => x > 0)
    .sort((a, b) => b[1] - a[1] || itemAt(agencies, a[0]).localeCompare(itemAt(agencies, b[0])));
  const top = sorted
    .slice(0, GRANT_AGENCY_ROWS)
    .map(([a, amount]) => ({ name: itemAt(agencies, a), amount }));
  return { rows: top, other: total - top.reduce((s, x) => s + x.amount, 0) };
}
