// Census finances for states (census) and cities (cities), and the federal government's records
// (federal): one row per field of each record (data/places/<id>.json), the receipts naming the
// Census lines or Treasury table behind it, plus Treasury's summary, functions and year to date.
import {
  validateFederalFunctions,
  validateFederalSummary,
  validateFederalYtd,
} from "../../../schema/federal.ts";
import {
  FEDERAL_FUNCTIONS,
  REVENUE_SOURCES,
  SPENDING_FUNCTIONS,
  type FinanceRecord,
  type PlaceFile,
  type SourceRef,
} from "../../../schema/types.ts";
import { oneOf } from "../../../shared/must.ts";
import { validatePlaceFile } from "../../../schema/validate.ts";
import {
  FEDERAL_FUNCTION_LABELS,
  revenueLabel,
  spendingLabel,
} from "../../../site/pages/labels.ts";
import { bool, int, num, text, type Row, type TableDef } from "../columns.ts";
import type { Context, PlaceInfo } from "../context.ts";
import {
  amount,
  FileRows,
  fiscalLabel,
  fiscalPeriod,
  monthEnd,
  monthWords,
  type Extractor,
} from "../emit.ts";
import { cap, day, inYear, usd, val, who, yearShort } from "../facts.ts";

const FINANCE_EXTRA = [
  text(
    "basis",
    "The accounting basis: census_general (Census general revenue and spending), treasury_mts (Monthly Treasury Statement).",
  ),
  text(
    "items",
    "The source's own line or item codes added into this figure, separated by semicolons; empty when a mapping table lists them.",
  ),
  text(
    "mapping",
    "The mapping table (data/mappings/<id>.json) that lists the items, where the receipt uses one.",
  ),
  text("receipt_note", "The receipt's note on what the figure is."),
  bool(
    "estimated",
    "True when every item behind the figure is Census's own estimate (flag I) in this record.",
  ),
  num(
    "imputed_dollar_share",
    "City records: the share of the record's dollars Census estimated for want of a response, 0 to 1.",
  ),
  bool(
    "mostly_estimated",
    "City records: half or more of the record's items or dollars are Census's estimate.",
  ),
  text(
    "understated",
    "Where Census is known to understate this figure (checked against the government's audited report): the site's note.",
  ),
  text(
    "debt_kind",
    "For debtOutstanding: held_by_public (federal) or gross_outstanding (states and cities). Only the same kind is ever compared.",
  ),
  text("notes", "The record's plain-English caveats, as the site shows them, separated by ' | '."),
];

function financeDef(name: string, title: string, description: string, method: string): TableDef {
  return { name, title, description, method, extra: FINANCE_EXTRA };
}

const POP_SOURCES = (ctx: Context, p: PlaceInfo, year: number): string | null => {
  const ids =
    p.kind === "state"
      ? [`census-popest-state-${year}`]
      : p.kind === "city"
        ? [year < 2020 ? "cities-census-popest-sub-est2020int" : "cities-census-popest-sub-est2025"]
        : [year < 2020 ? "census-popest-intercensal-2020" : "census-popest-2025"];
  return ids.find((id) => ctx.sources.has(id)) ?? null;
};

/** Every field path of a record, with its label. */
function fieldsOf(r: FinanceRecord, kind: "state" | "city" | "federal") {
  const out: { path: string; label: string; a: FinanceRecord["revenue"]["total"] }[] = [
    { path: "revenue.total", label: "Total revenue", a: r.revenue.total },
    { path: "spending.total", label: "Total spending", a: r.spending.total },
    { path: "debtOutstanding", label: "Debt outstanding", a: r.debtOutstanding },
  ];
  for (const k of REVENUE_SOURCES)
    out.push({
      path: `revenue.bySource.${k}`,
      label: revenueLabel(k, kind).list,
      a: r.revenue.bySource[k],
    });
  for (const k of SPENDING_FUNCTIONS)
    out.push({
      path: `spending.byFunction.${k}`,
      label: spendingLabel(k, kind).list,
      a: r.spending.byFunction[k],
    });
  const federal = r.spending.byFederalFunction;
  if (federal !== undefined)
    for (const k of FEDERAL_FUNCTIONS)
      out.push({
        path: `spending.byFederalFunction.${k}`,
        label: FEDERAL_FUNCTION_LABELS[k],
        a: federal[k],
      });
  return out;
}

/** A field with no receipt (a figure the source doesn't have) cites its block's total. */
function receiptFor(r: FinanceRecord, path: string): SourceRef {
  const own = r.receipts[path];
  if (own !== undefined) return own;
  const block = path.startsWith("revenue")
    ? "revenue.total"
    : path.startsWith("spending")
      ? "spending.total"
      : "spending.total";
  const fallback = r.receipts[block] ?? Object.values(r.receipts)[0];
  if (fallback === undefined)
    throw new Error(`export: record ${r.placeId} ${r.fiscalYear} has no receipts`);
  return fallback;
}

/** Each place and scope's latest year, so facts give the breakdowns for that year only. */
const latest = new Map<string, number>();

function* placeRows(ctx: Context, dataset: string, dataFile: string): Generator<Row> {
  const file: PlaceFile = ctx.read(dataFile, validatePlaceFile);
  for (const r of file.records) {
    const key = `${r.placeId}|${r.scope}`;
    latest.set(key, Math.max(latest.get(key) ?? 0, r.fiscalYear));
  }
  const p = ctx.place(file.place.id);
  const kind = file.place.kind;
  const start = file.place.fiscalYear.startMonth;
  const ids = file.records.flatMap((r) => Object.values(r.receipts).map((x) => x.sourceId));
  const out = new FileRows(ctx, dataset, dataFile, ids);
  for (const r of file.records) {
    // Each record's rows list that record's receipts, not the whole file's.
    const recOut = new FileRows(
      ctx,
      dataset,
      dataFile,
      Object.values(r.receipts).map((x) => x.sourceId),
    );
    const period = fiscalPeriod(r.fiscalYear, start);
    const yearLabel = fiscalLabel(r.fiscalYear, start);
    const notes = r.notes.join(" | ") || null;
    for (const f of fieldsOf(r, kind)) {
      const ref = receiptFor(r, f.path);
      const { value, missing } = amount(f.a);
      const understated = r.understates?.find((u) => u.field === f.path)?.note ?? null;
      yield recOut.row({
        place: p,
        scope: r.scope,
        measure: f.path,
        label: f.label,
        year: r.fiscalYear,
        yearLabel,
        ...period,
        value,
        missing,
        unit: "usd",
        status: "final",
        sourceId: ref.sourceId,
        extra: {
          basis: r.basis,
          items: ref.items.join(";") || null,
          mapping: ref.mapping ?? null,
          receipt_note: ref.note ?? null,
          estimated:
            f.path === "debtOutstanding"
              ? (r.estimated?.includes("debtOutstanding") ?? false)
              : false,
          imputed_dollar_share: r.imputedShare?.dollarShare ?? null,
          mostly_estimated: r.imputedShare?.mostlyEstimated ?? null,
          understated,
          debt_kind: f.path === "debtOutstanding" ? (r.debtKind ?? "gross_outstanding") : null,
          notes,
        },
      });
    }
  }
  // Population of the same fiscal year, as the per-resident figures use it.
  for (const [y, n] of Object.entries(file.place.population)) {
    const year = Number(y);
    const sourceId = POP_SOURCES(ctx, p, year);
    if (sourceId === null) continue;
    yield out.row({
      place: p,
      scope: null,
      measure: "population",
      label: "Residents (Census estimate within the fiscal year)",
      year,
      yearLabel: fiscalLabel(year, start),
      ...fiscalPeriod(year, start),
      value: n,
      unit: "count",
      status: "final",
      sourceId,
    });
  }
}

/** Census and Treasury records' headline sentences. */
function financeFact(r: Row): string | null {
  if (r.value === null) return null;
  const m = String(r.measure);
  const v = val(r);
  const w = who(r);
  const when = inYear(r);
  if (m === "spending.total")
    return `${cap(w)} spent ${usd(v)} ${when}, counted as ${r.basis === "census_general" ? "Census general spending" : "net outlays"}.`;
  if (m === "revenue.total")
    return `${cap(w)} took in ${usd(v)} ${when}, counted as ${r.basis === "census_general" ? "Census general revenue" : "receipts"}.`;
  if (m === "debtOutstanding")
    return `${cap(w)} had ${usd(v)} of debt outstanding at the end of ${yearShort(r)}${r.debt_kind === "held_by_public" ? " (debt held by the public)" : ""}.`;
  if (m === "population") return null;
  const last = latest.get(`${String(r.place_id)}|${String(r.scope)}`);
  if (last !== r.fiscal_year) return null;
  if (v < 0) return null;
  const kind = r.place_kind === "city" ? "city" : r.place_kind === "federal" ? "federal" : "state";
  if (m.startsWith("spending.byFederalFunction.")) {
    const label = String(r.measure_label);
    const phrase = /^(Medicare|Social Security)/.test(label)
      ? label
      : label.charAt(0).toLowerCase() + label.slice(1);
    return `${cap(w)} spent ${usd(v)} on ${phrase} ${when}, by Treasury's budget functions.`;
  }
  // The federal record's standard lists hold only the lines that match state and local ones; its
  // sentences come from Treasury's own functions above.
  if (kind === "federal") return null;
  if (m.startsWith("spending.byFunction."))
    return `${cap(w)} spent ${usd(v)} on ${spendingLabel(oneOf(m.slice(20), SPENDING_FUNCTIONS, "a spending function"), kind).phrase} ${when}.`;
  if (m.startsWith("revenue.bySource."))
    return `${cap(w)} took in ${usd(v)} from ${revenueLabel(oneOf(m.slice(17), REVENUE_SOURCES, "a revenue source"), kind).phrase} ${when}.`;
  return null;
}

export const census: Extractor = {
  fact: financeFact,
  def: financeDef(
    "census",
    "State finances (Census)",
    "One row per figure of each state's Census record: total revenue, revenue by source, total spending, spending by function and debt, for the state government alone (scope state_government) and for the state with all its local governments (state_and_local), each fiscal year; plus each year's population.",
    "docs/census-mapping.md",
  ),
  *rows(ctx) {
    for (const f of ctx.files("data/places", /^\d{2}\.json$/)) yield* placeRows(ctx, "census", f);
  },
};

export const cities: Extractor = {
  fact: financeFact,
  def: financeDef(
    "cities",
    "City finances (Census)",
    "One row per figure of each city government's Census record (scope city_government), each fiscal year, from Census's individual unit files; plus each year's population. Some city records are mostly Census's estimate (mostly_estimated).",
    "docs/cities-method.md",
  ),
  *rows(ctx) {
    for (const f of ctx.files("data/places", /^\d{7}\.json$/)) yield* placeRows(ctx, "cities", f);
  },
};

export const federal: Extractor = {
  fact(r) {
    if (r.data_file === "data/places/us.json") return financeFact(r);
    if (r.value === null) return null;
    if (r.measure === "summary.debtHeldByPublic")
      return `Federal debt held by the public was ${usd(val(r))} on ${day(String(r.as_of))}.`;
    if (r.measure === "ytd.total.outlays" && r.status === "so_far")
      return `The federal government's net outlays were ${usd(val(r))} in ${String(r.year_label)} (so far in the fiscal year, through ${day(String(r.as_of))}).`;
    if (r.measure === "ytd.total.receipts" && r.status === "so_far")
      return `The federal government's receipts were ${usd(val(r))} in ${String(r.year_label)} (so far in the fiscal year, through ${day(String(r.as_of))}).`;
    return null;
  },
  def: {
    name: "federal",
    title: "Federal budget (Treasury)",
    description:
      "The federal government's receipts, net outlays, outlays by Treasury budget function and debt held by the public, by federal fiscal year (October to September), from the Monthly Treasury Statement; plus the current fiscal year to date (status so_far) and the same months of the two years before it.",
    method: "docs/federal-spot-checks.md",
    extra: [
      ...FINANCE_EXTRA,
      text(
        "line_code",
        "Treasury's line number in Monthly Treasury Statement Table 9, for function lines.",
      ),
      text("mapped_to", "Where the site's standard lists put the Treasury line."),
      int(
        "cents",
        "The line's amount in cents, as Treasury prints it, so sums can be checked without rounding.",
      ),
      int("month", "For year-to-date rows by month: the calendar month (1 to 12)."),
    ],
  },
  *rows(ctx) {
    yield* placeRows(ctx, "federal", "data/places/us.json");
    const us = ctx.place("us");
    for (const file of ctx.files("data/federal", /^functions-\d{4}\.json$/)) {
      const f = ctx.read(file, validateFederalFunctions);
      const out = new FileRows(ctx, "federal", file, [f.sourceId]);
      const base = {
        place: us,
        scope: "federal",
        year: f.fiscalYear,
        yearLabel: fiscalLabel(f.fiscalYear, 10),
        ...fiscalPeriod(f.fiscalYear, 10),
        unit: "usd" as const,
        status: "final" as const,
      };
      yield out.row({
        ...base,
        measure: "functions.totalOutlays",
        label: "Total net outlays",
        value: f.totalOutlays.amount,
        extra: { basis: f.basis, cents: f.totalOutlays.cents },
      });
      yield out.row({
        ...base,
        measure: "functions.totalReceipts",
        label: "Total receipts",
        value: f.totalReceipts.amount,
        extra: { basis: f.basis, cents: f.totalReceipts.cents },
      });
      for (const [side, lines] of [
        ["outlays", f.outlays],
        ["receipts", f.receipts],
      ] as const)
        for (const l of lines)
          yield out.row({
            ...base,
            measure: `functions.${side}.${l.code}`,
            label: l.name,
            value: l.amount,
            extra: { basis: f.basis, line_code: l.code, mapped_to: l.mappedTo, cents: l.cents },
          });
    }
    // Treasury's summary repeats the records' totals; its debt held by the public is dated.
    const summaryFile = "data/federal/summary.json";
    const s = ctx.read(summaryFile, validateFederalSummary);
    const us_ = ctx.read("data/places/us.json", validatePlaceFile);
    const debtRef = (year: number) =>
      us_.records.find((r) => r.fiscalYear === year)?.receipts.debtOutstanding?.sourceId;
    const ids = us_.records.flatMap((r) => Object.values(r.receipts).map((x) => x.sourceId));
    const out = new FileRows(ctx, "federal", summaryFile, ids);
    for (const y of s.years) {
      const sid = debtRef(y.fiscalYear);
      if (sid === undefined) continue;
      yield out.row({
        place: us,
        scope: "federal",
        measure: "summary.debtHeldByPublic",
        label: "Debt held by the public",
        year: y.fiscalYear,
        yearLabel: fiscalLabel(y.fiscalYear, 10),
        ...fiscalPeriod(y.fiscalYear, 10),
        asOf: y.debtHeldByPublic.asOf,
        value: y.debtHeldByPublic.amount,
        unit: "usd",
        status: "final",
        sourceId: sid,
        extra: { basis: s.basis, debt_kind: "held_by_public" },
      });
    }
    const ytdFile = "data/federal/ytd.json";
    const ytd = ctx.read(ytdFile, validateFederalYtd);
    const yOut = new FileRows(ctx, "federal", ytdFile, ytd.sourceIds ?? ids);
    const asOf = ytd.dataThrough;
    for (const y of ytd.years) {
      const current = y.fiscalYear === ytd.currentFiscalYear;
      const startYear = y.fiscalYear - 1;
      const lastMonth = y.months.at(-1)?.month ?? 10;
      const endYm = `${lastMonth >= 10 ? startYear : y.fiscalYear}-${String(lastMonth).padStart(2, "0")}`;
      const sid = yOut.pick(new RegExp(`t1-${current ? asOf.slice(0, 7) : endYm}`));
      const sid9 = yOut.pick(new RegExp(`t9-${current ? asOf.slice(0, 7) : endYm}`));
      const base = {
        place: us,
        scope: "federal",
        year: y.fiscalYear,
        yearLabel: `fiscal ${y.fiscalYear}, October ${startYear} through ${monthWords(endYm)}`,
        start: `${startYear}-10-01`,
        end: monthEnd(endYm),
        asOf: current ? asOf : monthEnd(endYm),
        unit: "usd" as const,
        status: current ? ("so_far" as const) : ("final" as const),
      };
      for (const k of ["receipts", "outlays", "balance"] as const)
        yield yOut.row({
          ...base,
          measure: `ytd.total.${k}`,
          label: `Year to date: ${k}`,
          value: y.total[k],
          sourceId: sid,
          extra: { basis: ytd.basis },
        });
      for (const m of y.months) {
        const ym = `${m.month >= 10 ? startYear : y.fiscalYear}-${String(m.month).padStart(2, "0")}`;
        for (const k of ["receipts", "outlays", "balance"] as const)
          yield yOut.row({
            ...base,
            measure: `ytd.month.${k}`,
            label: `${monthWords(ym)}: ${k}`,
            start: `${ym}-01`,
            end: monthEnd(ym),
            asOf: null,
            status: "final",
            value: m[k],
            sourceId: sid,
            extra: { basis: ytd.basis, month: m.month },
          });
      }
      for (const c of y.receiptsBySource)
        yield yOut.row({
          ...base,
          measure: `ytd.receiptsBySource.${c.code}`,
          label: c.name,
          value: c.amount,
          sourceId: sid,
          extra: { basis: ytd.basis, line_code: c.code },
        });
      for (const c of y.outlaysByFunction)
        yield yOut.row({
          ...base,
          measure: `ytd.outlaysByFunction.${c.code}`,
          label: c.name,
          value: c.amount,
          sourceId: sid9,
          extra: { basis: ytd.basis, line_code: c.code },
        });
    }
  },
};
