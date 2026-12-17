// A place's "Where it goes" and "Where it comes from" tabs (docs/redesign-2026-12.md §4.2): every
// spending function or revenue source in the latest year, per resident, its share and its change,
// with the trend over every year.
import type { Amount, FinanceRecord, RevenueSource, SpendingFunction } from "../../schema/types.ts";
import type { Part } from "../ui/categories.ts";
import { card, grid, mixBar, pageHead, sparkline, stack } from "../ui/components/kit.ts";
import { perHundredBar } from "../ui/components/per-hundred.ts";
import { sortTable } from "../ui/components/sort-table.ts";
import { figure } from "../ui/figure.ts";
import {
  money,
  percent,
  show,
  showPerPerson,
  surfaceText,
  wholeChange,
  type Display,
} from "../ui/format.ts";
import { esc } from "../ui/html.ts";
import { people, positive } from "./category-rows.ts";
import { population } from "./data.ts";
import { deflator, trendPair } from "./inflation.ts";
import { capitalFirst, possessive } from "./names.ts";
import { asof, frame } from "./place-frame.ts";
import {
  capital,
  estimated,
  federalAidPointer,
  fyOf,
  listWords,
  responsibilities,
  revenueEntries,
  spendingEntries,
  switcher,
  understated,
  yearNotes,
  type Context,
} from "./place.ts";
import { chip, chips } from "./receipts.ts";
import { scopeBase } from "./tabs.ts";
import { taxBreaksLine } from "./tax-breaks.ts";

/** Taxes, money from other governments, and charges and other: the three kinds of revenue. */
function revenueMix(c: Context): string {
  const by = c.latest.revenue.bySource;
  const sum = (keys: readonly string[]) =>
    keys.reduce((s, k) => {
      const a = by[k as keyof typeof by];
      return s + (a.kind === "value" && a.amount > 0 ? a.amount : 0);
    }, 0);
  const taxes = sum([
    "property_tax",
    "sales_tax",
    "individual_income_tax",
    "corporate_income_tax",
    "other_taxes",
  ]);
  const aid = sum(["federal_aid", "state_aid", "local_aid"]);
  const other = sum([
    "charges_fees",
    "utility_revenue",
    "insurance_trust_revenue",
    "other_revenue",
  ]);
  const all = taxes + aid + other;
  if (all <= 0) return "";
  const part = (label: string, amount: number) => ({
    label,
    amount,
    value: `${esc(money(amount))} (${esc(percent(amount / all))})`,
  });
  return card({
    id: "kinds",
    title: "Taxes, aid and charges",
    cap: `The ${esc(c.fy)} sources in three groups: taxes ${esc(c.their === "its" ? "it" : "they")} collected, money from other governments, and charges and everything else.`,
    body: mixBar(
      [part("Taxes", taxes), part("From other governments", aid), part("Charges and other", other)],
      `Taxes ${money(taxes)}, from other governments ${money(aid)}, charges and other ${money(other)}`,
    ),
  });
}

/** The full table of sources or categories: latest, per resident, share, long change, trend. */
function everyRow(c: Context, kind: "spending" | "revenue"): string {
  const pop = people(c);
  const first = c.records.find((r) => r.spending.total.kind === "value") ?? c.records[0];
  const d = deflator(c.data, c.file.place.fiscalYear, c.latest.fiscalYear);
  const entries = (r: FinanceRecord) =>
    kind === "spending" ? spendingEntries(c, r) : revenueEntries(c, r);
  const latest = entries(c.latest);
  const total = kind === "spending" ? c.latest.spending.total : c.latest.revenue.total;
  const totalAmount = total.kind === "value" ? total.amount : null;
  // Earlier years need only their amounts, not their receipts.
  const amountOf = (r: FinanceRecord, key: string): Amount | undefined =>
    kind === "spending"
      ? r.spending.byFunction[key as SpendingFunction]
      : r.revenue.bySource[key as RevenueSource];
  const byYear = c.records.map((r) => ({
    r,
    map: { get: (key: string) => amountOf(r, key) },
  }));
  const clean =
    first !== undefined &&
    !estimated(first) &&
    !estimated(c.latest) &&
    !understated(first, kind) &&
    !understated(c.latest, kind);
  // A real zero is named once under the table, never listed as "$0" (review M4).
  const isZero = (e: { part: Part }) =>
    e.part.amount.kind === "value" && e.part.amount.amount === 0;
  const zeros = latest.filter(isZero).map((e) => e.part.label);
  const rows = latest
    .filter((e) => e.part.amount.kind !== "not_applicable" && !isZero(e))
    .map((e) => {
      const a = e.part.amount;
      const perRes =
        a.kind === "value" && pop !== null
          ? showPerPerson(a, pop)
          : a.kind === "value"
            ? { kind: "not_reported" as const }
            : show(a);
      const share =
        a.kind === "value" && totalAmount !== null && totalAmount > 0
          ? a.amount / totalAmount
          : null;
      // Per resident after inflation, from the first year to the latest, only between clean years.
      const firstAmt =
        first === undefined ? undefined : byYear.find((y) => y.r === first)?.map.get(e.key);
      const firstPop = first === undefined ? null : population(c.file, first.fiscalYear);
      let change: number | null = null;
      if (
        clean &&
        d !== null &&
        first !== undefined &&
        firstAmt?.kind === "value" &&
        a.kind === "value" &&
        firstPop !== null &&
        pop !== null &&
        firstAmt.amount > 0
      ) {
        const then = d.adjust(
          { kind: "value", amount: firstAmt.amount / firstPop },
          first.fiscalYear,
        );
        if (then.kind === "value" && then.amount > 0) change = a.amount / pop / then.amount - 1;
      }
      const spark = sparkline(
        byYear.map((y) => {
          const v = y.map.get(e.key);
          const p = population(c.file, y.r.fiscalYear);
          if (v?.kind !== "value" || p === null || d === null) return null;
          const adj = d.adjust({ kind: "value", amount: v.amount / p }, y.r.fiscalYear);
          return adj.kind === "value" ? adj.amount : null;
        }),
      );
      const words = (disp: Display) =>
        disp.kind === "value"
          ? esc(disp.text)
          : `<span class="muted">${esc(surfaceText(disp))}</span>`;
      return {
        name: e.part.label,
        cells: [
          esc(e.part.label),
          figure({
            display: show(a),
            label: `${e.part.label}, ${c.fy}`,
            size: "small",
            receipt: e.part.receipt,
            whyHref: "/methods/#missing",
          }),
          words(perRes),
          share === null ? `<span class="muted">—</span>` : esc(percent(share)),
          change === null ? `<span class="muted">Not compared</span>` : esc(wholeChange(change)),
          spark === "" ? "" : spark,
        ],
        values: { amount: a.kind === "value" ? a.amount : null, change },
      };
    });
  const firstLabel = first === undefined ? "" : fyOf(c, first.fiscalYear);
  const table = sortTable({
    id: `every-${kind}`,
    caption: kind === "spending" ? `Every category, ${c.fy}` : `Every source, ${c.fy}`,
    columns: [
      { label: kind === "spending" ? "Category" : "Source" },
      { label: capital(c.fy), numeric: true },
      { label: "Per resident", numeric: true },
      { label: "Share", numeric: true },
      { label: `Since ${firstLabel}, per resident after inflation`, numeric: true },
      { label: "Trend" },
    ],
    rows,
    sorts: [
      { id: "amount", label: "Largest" },
      { id: "name", label: "Name" },
      { id: "change", label: "Change" },
    ],
  });
  const why = clean
    ? `The change compares per-resident amounts in ${d?.label ?? "each year's dollars"} between ${esc(firstLabel)} and ${esc(c.fy)}. The trend line shows that per-resident amount in every year.`
    : `No change is shown: ${esc(firstLabel)} or ${esc(c.fy)} is mostly Census's estimate or known to be understated, so a change would be the estimate's as much as the government's.`;
  return card({
    id: kind === "spending" ? "every-category" : "every-source",
    title: kind === "spending" ? "Every category" : "Every source",
    cap: why,
    body: `${table}${zeros.length === 0 ? "" : `<p class="cap">None recorded in ${esc(c.fy)}: ${esc(listWords(zeros))}.</p>`}`,
  });
}

function trendCard(c: Context, kind: "spending" | "revenue"): string {
  if (c.records.length < 2) return "";
  const chart = trendPair(c.data, {
    id: `trend-${kind}`,
    title: kind === "spending" ? "Spending" : "Revenue",
    description: "Total each fiscal year.",
    points: c.records.map((r) => ({
      year: r.fiscalYear,
      amount: kind === "spending" ? r.spending.total : r.revenue.total,
    })),
    valueLabel: kind === "spending" ? "Spending" : "Revenue",
    fy: c.file.place.fiscalYear,
    notes: yearNotes(c, kind),
  });
  return card({
    id: `how-${kind}-changed`,
    title: kind === "spending" ? "How spending has changed" : "How revenue has changed",
    cap: `Fiscal ${c.records[0]?.fiscalYear ?? ""} to ${c.latest.fiscalYear}. After inflation by default; each year's own dollars a tap away.`,
    body: chart,
  });
}

export function renderCategoryTab(c: Context, kind: "spending" | "revenue"): string {
  const who = capitalFirst(possessive(c.who));
  const title = kind === "spending" ? `Where ${who} money goes` : `Where ${who} money comes from`;
  const head = pageHead({
    above: asof(c),
    title,
    sub:
      kind === "spending"
        ? `${esc(capital(c.fy))} spending by category, from Census. <a href="/${esc(scopeBase(c.file, c.scope))}/#where-it-goes">Your household's share →</a>`
        : `${esc(capital(c.fy))} revenue by source, from Census.`,
    control: switcher(c),
  });
  const parts = (
    kind === "spending" ? spendingEntries(c, c.latest) : revenueEntries(c, c.latest)
  ).map((e) => e.part);
  const hundred = parts.some((p) => p.amount.kind === "value" && p.amount.amount > 0)
    ? card({
        id: "of-every-100",
        title:
          kind === "spending"
            ? `Of every $100 ${c.their === "its" ? "it" : "they"} spent`
            : `Of every $100 ${c.their === "its" ? "it" : "they"} took in`,
        className: "per100-card",
        body: perHundredBar({
          title:
            kind === "spending"
              ? `Of every $100 ${c.their === "its" ? "it" : "they"} spent`
              : `Of every $100 ${c.their === "its" ? "it" : "they"} took in`,
          parts: positive(parts),
          level: 3,
        }),
        foot: chips(
          chip(
            c.data,
            c.latest,
            `${kind}.total`,
            `${kind === "spending" ? "Spending" : "Revenue"}, ${c.fy}`,
            kind,
          ),
        ),
      })
    : "";
  // The year's breakdown beside its trend (two columns on wide screens, as the federal tabs),
  // so both sit in the first screen; then the groups and the full table.
  const body = `${head}${stack(
    grid(2, hundred, trendCard(c, kind)),
    kind === "revenue" ? revenueMix(c) : responsibilities(c),
    kind === "revenue" ? taxBreaksLine(c) : "",
    everyRow(c, kind),
    kind === "revenue" ? federalAidPointer(c) : "",
  )}`;
  return frame(
    c,
    kind,
    kind === "spending" ? "Where it goes" : "Where it comes from",
    `${title}: every ${kind === "spending" ? "category" : "source"} in ${c.fy}, per resident, its share and how it has changed, with each figure linked to Census.`,
    body,
  );
}
