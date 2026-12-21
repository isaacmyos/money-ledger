// Why each anomaly happened, read from Census's raw item codes (data/raw/...).
//
// Two kinds of explanation:
// - FINDINGS (anomaly-findings.ts): cases checked one by one, against the raw items and, where
//   named, the government's own audited report from the Federal Audit Clearinghouse.
// - RULES (below): every other case, assigned by which items moved. Each rule names the Census
//   codes behind the change, so a reader can check it, but no audited report was read.
// Used only by anomalies-run.ts to draft tests/anomalies/allowlist.json; the test itself reads
// the committed allowlist and needs no raw files.
import { existsSync, readFileSync } from "node:fs";
import { basename, join } from "node:path";
import type { PlaceFile } from "../../schema/types.ts";
import {
  REVENUE_FIELDS,
  SPENDING_FIELDS,
  isGeneralExpenditureItem,
  isGeneralRevenueItem,
} from "../cities/mapping.ts";
import { RAW_DIR as CITY_RAW_DIR } from "../cities/config.ts";
import { parseUnitItems } from "../cities/units.ts";
import { findEntry, readZip } from "../lib/zip.ts";
import { THRESHOLDS, type Anomaly, type Cause } from "./anomalies.ts";
import { DEBT_ITEMS, REVENUE_MAPPING, SPENDING_MAPPING, type CensusScope } from "./mapping.ts";
import { itemKey, parseStateType } from "./statetype.ts";
import { CENSUS_YEARS } from "./years.ts";
import { capture, entryOf, getOrInsert, itemAt } from "../../shared/must.ts";

export interface Item {
  /** Thousands of dollars. */
  amount: number;
  /** Census's flag for city items (R reported, I imputed, S other source, A analyst); "" for states. */
  flag: string;
}
export type Items = Map<string, Item>;

/** The raw items behind one record. */
export interface RecordItems {
  surveyYear: number;
  /** Census government ID (cities) or "" (states). */
  unitId: string;
  items: Items;
}

/** placeId|scope|fiscalYear -> the record's raw items. */
export type ItemIndex = Map<string, RecordItems>;
export const recordKey = (placeId: string, scope: string, fiscalYear: number) =>
  `${placeId}|${scope}|${fiscalYear}`;

const unitZipPath = (dir: string, url: string, year?: number) =>
  join(
    dir,
    ...(year === undefined ? [] : [String(year)]),
    decodeURIComponent(basename(new URL(url).pathname)),
  );

/** Read every record's items from the cached raw files. Returns null when they aren't cached. */
export function loadItemIndex(repo: string, places: readonly PlaceFile[]): ItemIndex | null {
  const index: ItemIndex = new Map();
  const cityRecords = new Map<number, Map<string, { placeId: string; fiscalYear: number }>>();
  for (const f of places) {
    if (f.place.kind !== "city") continue;
    for (const r of f.records) {
      const survey = r.notes.map((n) => /Census survey year (\d{4})/.exec(n)).find(Boolean);
      const unit = r.notes.map((n) => /Census government ID (\d+)/.exec(n)).find(Boolean);
      if (!survey || !unit) continue;
      const y = Number(survey[1]);
      getOrInsert(cityRecords, y, () => new Map()).set(capture(unit, 1), {
        placeId: f.place.id,
        fiscalYear: r.fiscalYear,
      });
    }
  }
  for (const y of CENSUS_YEARS) {
    const statePath = unitZipPath(join(repo, "data/raw/census"), y.unitZipUrl, y.year);
    const cityPath = unitZipPath(join(repo, CITY_RAW_DIR), y.unitZipUrl);
    if (!existsSync(statePath) || !existsSync(cityPath)) return null;
    const entries = readZip(readFileSync(statePath));
    const table = parseStateType(
      findEntry(entries, y.stateTypeFile).read().toString("latin1"),
      y.year,
      y.stateCodes,
    );
    for (const f of places) {
      if (f.place.kind !== "state") continue;
      for (const scope of ["state_government", "state_and_local"] as CensusScope[]) {
        const t = table.get(itemKey(f.place.id, scope));
        if (!t) continue;
        const items: Items = new Map([...t].map(([c, amount]) => [c, { amount, flag: "" }]));
        index.set(recordKey(f.place.id, scope, y.year), { surveyYear: y.year, unitId: "", items });
      }
    }
    const wanted =
      cityRecords.get(y.year) ?? new Map<string, { placeId: string; fiscalYear: number }>();
    const cityEntries = readZip(readFileSync(cityPath));
    const data = findEntry(cityEntries, new RegExp(`^${y.year}FinEstDAT.*\\.txt$`))
      .read()
      .toString("latin1");
    for (const [id, items] of parseUnitItems(data, y.year, new Set(wanted.keys()))) {
      const { placeId, fiscalYear } = entryOf(wanted, id);
      index.set(recordKey(placeId, "city_government", fiscalYear), {
        surveyYear: y.year,
        unitId: id,
        items,
      });
    }
  }
  return index;
}

// Which items make up a field.

function fieldCodes(field: string, isCity: boolean): (code: string) => boolean {
  if (field === "revenue.total") return isGeneralRevenueItem;
  if (field === "spending.total") return isGeneralExpenditureItem;
  if (field === "debtOutstanding") return (c) => DEBT_ITEMS.includes(c);
  const parts = field.split(".");
  const [kind, key] = [parts[0], itemAt(parts, 2)];
  const list =
    kind === "revenue"
      ? isCity
        ? REVENUE_FIELDS[key as keyof typeof REVENUE_FIELDS].items
        : REVENUE_MAPPING[key as keyof typeof REVENUE_MAPPING].items
      : isCity
        ? SPENDING_FIELDS[key as keyof typeof SPENDING_FIELDS].items
        : SPENDING_MAPPING[key as keyof typeof SPENDING_MAPPING].items;
  const set = new Set(list);
  return (c) => set.has(c);
}

export interface Delta {
  code: string;
  before: number;
  after: number;
  change: number;
  flags: string;
}

/** Item-level changes behind a swing, largest first. */
export function deltasFor(a: Anomaly, before: RecordItems, after: RecordItems): Delta[] {
  const keep = fieldCodes(a.field, a.placeKind === "city");
  const codes = new Set([...before.items.keys(), ...after.items.keys()].filter(keep));
  return [...codes]
    .map((code) => {
      const b = before.items.get(code);
      const n = after.items.get(code);
      return {
        code,
        before: b?.amount ?? 0,
        after: n?.amount ?? 0,
        change: (n?.amount ?? 0) - (b?.amount ?? 0),
        flags: `${b?.flag ?? ""}${n?.flag ?? ""}`,
      };
    })
    .filter((d) => d.change !== 0)
    .sort((x, y) => Math.abs(y.change) - Math.abs(x.change) || x.code.localeCompare(y.code));
}

/** "$12.3M" from thousands of dollars. */
export function money(thousands: number): string {
  const sign = thousands < 0 ? "-" : "+";
  const abs = Math.abs(thousands);
  if (abs >= 1_000_000) return `${sign}$${(abs / 1_000_000).toFixed(1)}B`;
  if (abs >= 1_000) return `${sign}$${(abs / 1_000).toFixed(1)}M`;
  return `${sign}$${abs}K`;
}

export const evidenceOf = (deltas: readonly Delta[], n = 3): string =>
  deltas
    .slice(0, n)
    .map((d) => `${d.code} ${money(d.change)}${d.flags.includes("I") ? " (imputed)" : ""}`)
    .join("; ");

// The rules.

export interface RuleGroup {
  id: string;
  cause: Cause;
  reason: string;
  /** The rule's mechanism was checked in every year's raw files (not each case's cause). */
  checked?: boolean;
}

/** Codes Census stopped using in survey 2022 whose amounts moved to a code in another field. */
const DISCONTINUED_2022_CROSS_FIELD = (code: string, isCity: boolean): boolean =>
  ["44T", "S67", "J85"].includes(code) ||
  (isCity && /^[LM]\d\d$/.test(code) && !["L89", "M89"].includes(code));
const CATCHALL_2022 = new Set(["L89", "M89", "S89"]);

export const RULES = {
  imputed: {
    id: "rule:census-imputed",
    cause: "census_imputation",
    reason:
      "Most of the change is in items Census estimated (flag I) because the government did not report them that year, or the record is mostly estimated. The jump compares an estimate with reported figures.",
  },
  reclass2022: {
    id: "rule:census-2022-codes",
    cause: "census_reclassification",
    checked: true,
    reason:
      "Survey year 2022 (Census of Governments): Census stopped using several item codes, which appear in no 2022-2024 file for any state or city. Debt issued for private borrowers (44T) is no longer collected, cities' payments to other governments by purpose (L and M codes) became one code (L89, M89) in 'other', and states' Medicare drug payments to the federal government (S67, public welfare) moved to S89 ('other'). Most of this change is those codes.",
  },
  privateDebt: {
    id: "rule:conduit-debt",
    cause: "real_event",
    reason:
      "Most of the change is debt issued for private borrowers (Census item 44T, conduit or industrial revenue bonds), which Census counted in total debt through 2021. It rises and falls with conduit deals, and the borrowers, not the government, repay it.",
  },
  borrowing: {
    id: "rule:borrowing",
    cause: "real_event",
    reason:
      "New long-term borrowing, refunding or repayment (Census items 49U long-term and 64V short-term debt outstanding at year end).",
  },
  capital: {
    id: "rule:capital-outlay",
    cause: "real_event",
    reason:
      "Most of the change is construction or other capital outlay (Census F and G codes), which rises and falls as large projects start and finish.",
  },
  covidAid: {
    id: "rule:federal-relief-2020-2024",
    cause: "real_event",
    reason:
      "Most of the change is federal aid (B codes) in fiscal 2020-2024: CARES Act and American Rescue Plan relief and enhanced Medicaid matching rising, then ending.",
  },
  federalAid: {
    id: "rule:federal-aid",
    cause: "real_event",
    reason:
      "Most of the change is federal aid (B codes), for example the Medicaid expansion of 2014-2016 or a large one-time grant.",
  },
  stateAid: {
    id: "rule:state-local-aid",
    cause: "real_event",
    reason:
      "Most of the change is aid from the state or from other local governments (C and D codes), including federal relief passed through the state in 2020-2023.",
  },
  incomeTax: {
    id: "rule:income-taxes",
    cause: "real_event",
    reason:
      "Most of the change is individual or corporate income tax (T40, T41). These swing with capital gains and profits: the 2020 filing deadline moved from April to July (lower fiscal 2020, higher fiscal 2021), receipts boomed in 2021-2022 and fell back in 2023, and some states changed rates or business tax structure.",
  },
  otherTaxes: {
    id: "rule:taxes",
    cause: "real_event",
    reason:
      "Most of the change is taxes (T codes): a rate or base change, a new tax, or a swing in collections.",
  },
  interestEarnings: {
    id: "rule:interest-earnings",
    cause: "real_event",
    reason:
      "Most of the change is interest earnings (U20), which fell with interest rates in 2020-2021 and rose with them in 2023-2024 (some governments also record investment losses or gains).",
  },
  miscRevenue: {
    id: "rule:misc-revenue",
    cause: "real_event",
    reason:
      "Most of the change is miscellaneous general revenue (U codes other than interest: special assessments, sale of property, settlements, donations and other).",
  },
  charges: {
    id: "rule:charges",
    cause: "real_event",
    reason:
      "Most of the change is current charges (A codes): fees, tuition, hospital or airport charges and similar.",
  },
  welfare: {
    id: "rule:medicaid-welfare",
    cause: "real_event",
    reason:
      "Most of the change is public welfare, mostly Medicaid (E74, E77, E79, M79 and related codes): the 2014-2016 Medicaid expansion and the 2020-2023 continuous-enrollment rule grew it, and the end of continuous enrollment in 2023-2024 shrank it.",
  },
  financialAdministration2022: {
    id: "rule:census-2022-financial-administration",
    cause: "census_reclassification",
    reason:
      "Most of the change is financial administration (E23) rising in Census's 2022 survey and staying up in every later year (at least half the rise is kept), so it is not relief that ended. Many governments' E23 rose at once that year (New York City $0.57B to $10.12B, Philadelphia $0.08B to $1.03B, the states' total $31.7B to $57.4B), with no matching fall in the cities' other functions, and Census's own published financial administration for all state and local governments rose from $59.3B (2021) to $98.6B (2022), then $98.1B and $101.0B (GS00LOCALFIN line LF0180). That points to a change in what Census counts as financial administration in its 2022 survey; Census's technical documentation doesn't describe it, and the cases were not checked one by one against audited reports (Chicago's, which was, is the finding chicago-2021-census-coverage). The first record of each case carries a note.",
  },
  pandemicPrograms: {
    id: "rule:pandemic-programs",
    cause: "real_event",
    reason:
      "Most of the change is current spending or aid to other governments (E, J, M, Q codes) in fiscal 2020-2024 in a function that pandemic relief money was largely spent through: public health and hospitals (testing, vaccination), housing and community development (emergency rental assistance), and administration or 'other' (relief payments and grants), and the value rose and fell back: a rise is at least half undone by the latest record, and a fall comes after the value had risen more than 25% above its last pre-2020 level. Likely relief spending rising and then ending; not checked case by case.",
  },
  operations: {
    id: "rule:current-operations",
    cause: "unexplained",
    reason:
      "Most of the change is current spending or aid paid to other governments (E, J, L, M, Q, S codes) in this function: a new or ended program, a one-time payment, or a change in how the government reports the function to Census. Not checked case by case.",
  },
  interest: {
    id: "rule:interest-paid",
    cause: "real_event",
    reason:
      "Interest on general debt (I89) changed with borrowing, refunding or one-time payments.",
  },
  basisRatio: {
    id: "rule:ratio-outside-basis",
    cause: "census_basis",
    reason:
      "Revenue is well above spending because the government runs utilities or transit whose spending (Census E, F and I codes 91-94) is outside general expenditure, and part of that spending is paid for with general revenue such as a transit sales tax: the utilities' and transit's spending beyond their own revenue (A91-A94) is at least as large as the gap.",
  },
  capitalRatio: {
    id: "rule:ratio-capital",
    cause: "real_event",
    reason:
      "Spending is well above revenue because of a large construction program (Census F and G codes) paid for with borrowing or savings; the capital outlay is at least as large as the gap.",
  },
  surplusRatio: {
    id: "rule:ratio-surplus",
    cause: "unexplained",
    reason:
      "Revenue is well above spending and neither utility or transit spending nor capital outlay accounts for the gap. Possible causes are savings, transfers to funds outside the general basis (pensions, utilities) or Census leaving out spending; not checked case by case.",
  },
  deficitRatio: {
    id: "rule:ratio-deficit",
    cause: "unexplained",
    reason:
      "Spending is well above revenue and capital outlay doesn't account for the gap. Possible causes are spending of reserves or borrowed money and revenue counted outside the general basis; not checked case by case.",
  },
  unexplained: {
    id: "rule:unexplained",
    cause: "unexplained",
    reason:
      "No single kind of item accounts for most of the change; the largest item changes are listed. Not checked case by case.",
  },
} as const satisfies Record<string, RuleGroup>;

/** Share of a swing's net change that comes from items passing `test` (can exceed 1). */
const shareOf = (deltas: readonly Delta[], test: (d: Delta) => boolean): number => {
  const total = deltas.reduce((s, d) => s + d.change, 0);
  if (total === 0) return 0;
  return deltas.filter(test).reduce((s, d) => s + d.change, 0) / total;
};

const imputedShare = (items: Items) =>
  items.size === 0 ? 0 : [...items.values()].filter((i) => i.flag === "I").length / items.size;

const letter =
  (...letters: string[]) =>
  (d: Delta) =>
    letters.includes(d.code.charAt(0));

/** What the rules need from the rest of a case's series. */
export interface SeriesContext {
  /** The field's values in the records after this one, oldest first (null: not a value). */
  later: readonly (number | null)[];
  /** The field's value in the last record before fiscal 2020, or null. */
  preRelief: number | null;
  /** The raw items of the records after this one, oldest first. */
  laterItems: readonly RecordItems[];
}

/** A pandemic-era swing that rose and fell back: a rise mostly undone by the latest record, or a
 *  fall from a level well above the last pre-2020 one. Anything else isn't relief "ending". */
function roseAndFell(a: Anomaly & { kind: "change" }, ctx: SeriesContext): boolean {
  if (a.change > 0) {
    const last = ctx.later.at(-1);
    return last !== undefined && last !== null && last <= a.before + a.change / 2;
  }
  return ctx.preRelief !== null && a.before > ctx.preRelief * (1 + THRESHOLDS.share);
}

/** Classify one change, given its record's and the previous record's items. */
export function classifyChange(
  a: Anomaly & { kind: "change" },
  before: RecordItems,
  after: RecordItems,
  ctx: SeriesContext,
): { rule: RuleGroup; evidence: string } {
  const isCity = a.placeKind === "city";
  const deltas = deltasFor(a, before, after);
  const evidence = evidenceOf(deltas);
  const pick = (rule: RuleGroup) => ({ rule, evidence });
  const field = a.field;

  if (
    isCity &&
    (shareOf(deltas, (d) => d.flags.includes("I")) >= 0.5 ||
      imputedShare(before.items) >= 0.5 ||
      imputedShare(after.items) >= 0.5)
  )
    return pick(RULES.imputed);
  if (
    after.surveyYear === 2022 &&
    before.surveyYear < 2022 &&
    shareOf(
      deltas,
      (d) =>
        (d.after === 0 && DISCONTINUED_2022_CROSS_FIELD(d.code, isCity)) ||
        (d.before === 0 && CATCHALL_2022.has(d.code)),
    ) >= 0.5
  )
    return pick(RULES.reclass2022);
  if (after.surveyYear === 2022 && before.surveyYear < 2022 && a.change > 0) {
    const e23 = (r: RecordItems) => r.items.get("E23")?.amount ?? 0;
    const rise = e23(after) - e23(before);
    if (
      shareOf(deltas, (d) => d.code === "E23") >= 0.5 &&
      ctx.laterItems.length > 0 &&
      ctx.laterItems.every((r) => e23(r) >= e23(before) + rise / 2)
    )
      return pick(RULES.financialAdministration2022);
  }
  if (field === "debtOutstanding") {
    return pick(
      shareOf(deltas, (d) => d.code === "44T") >= 0.5 ? RULES.privateDebt : RULES.borrowing,
    );
  }
  if (shareOf(deltas, letter("F", "G")) >= 0.5) return pick(RULES.capital);
  if (shareOf(deltas, letter("B")) >= 0.5) {
    return pick(a.fiscalYear >= 2020 && a.fiscalYear <= 2024 ? RULES.covidAid : RULES.federalAid);
  }
  if (shareOf(deltas, letter("C", "D")) >= 0.5) return pick(RULES.stateAid);
  if (shareOf(deltas, (d) => d.code === "T40" || d.code === "T41") >= 0.5)
    return pick(RULES.incomeTax);
  if (shareOf(deltas, letter("T")) >= 0.5) return pick(RULES.otherTaxes);
  if (shareOf(deltas, (d) => d.code === "U20") >= 0.5) return pick(RULES.interestEarnings);
  if (shareOf(deltas, letter("U")) >= 0.5) return pick(RULES.miscRevenue);
  if (shareOf(deltas, letter("A")) >= 0.5) return pick(RULES.charges);
  if (shareOf(deltas, (d) => /^(E7[4579]|[FG]7[79]|J6[78]|M6[78]|M79|S67)$/.test(d.code)) >= 0.5)
    return pick(RULES.welfare);
  if (shareOf(deltas, (d) => d.code === "I89") >= 0.5) return pick(RULES.interest);
  if (shareOf(deltas, letter("E", "J", "M", "Q", "L", "S")) >= 0.5) {
    const pandemic =
      a.fiscalYear >= 2020 &&
      a.fiscalYear <= 2024 &&
      PANDEMIC_FUNCTIONS.some((f) => field === `spending.byFunction.${f}`) &&
      roseAndFell(a, ctx);
    return pick(pandemic ? RULES.pandemicPrograms : RULES.operations);
  }
  return pick(RULES.unexplained);
}

const PANDEMIC_FUNCTIONS = [
  "health",
  "hospitals",
  "housing_community_development",
  "government_administration",
  "other",
];

const OUTSIDE_BASIS_SPENDING = /^[EFGI]9[1-4]$/;
const OUTSIDE_BASIS_REVENUE = /^A9[1-4]$/;

/** Classify a revenue/spending ratio flag from the record's own items. */
export function classifyRatio(
  a: Anomaly & { kind: "ratio" },
  items: RecordItems,
): { rule: RuleGroup; evidence: string } {
  const sum = (test: (c: string) => boolean) =>
    [...items.items].filter(([c]) => test(c)).reduce((s, [, i]) => s + i.amount, 0);
  const gap = (a.revenue - a.spending) / 1000;
  // Utility and transit spending beyond their own revenue: what general revenue may be paying for.
  const utility = Math.max(
    0,
    sum((c) => OUTSIDE_BASIS_SPENDING.test(c)) - sum((c) => OUTSIDE_BASIS_REVENUE.test(c)),
  );
  const capital = sum((c) => /^[FG]/.test(c) && isGeneralExpenditureItem(c));
  const imputed = imputedShare(items.items);
  const facts = `gap ${money(gap)}; utility and transit spending above their revenue ${money(utility).slice(1)}; general capital outlay ${money(capital).slice(1)}${imputed > 0 ? `; ${Math.round(imputed * 100)}% of items imputed` : ""}`;
  if (a.placeKind === "city" && imputed >= 0.5) return { rule: RULES.imputed, evidence: facts };
  if (gap > 0) {
    return { rule: utility >= gap ? RULES.basisRatio : RULES.surplusRatio, evidence: facts };
  }
  return { rule: capital >= -gap ? RULES.capitalRatio : RULES.deficitRatio, evidence: facts };
}

/** The raw items behind an anomaly's record and, for a change, the record before it. */
export function itemsFor(
  index: ItemIndex,
  a: Anomaly,
): { before?: RecordItems | undefined; after: RecordItems | undefined } {
  const after = index.get(recordKey(a.placeId, a.scope, a.fiscalYear));
  if (a.kind === "ratio") return { after };
  return { before: index.get(recordKey(a.placeId, a.scope, a.previousYear)), after };
}
