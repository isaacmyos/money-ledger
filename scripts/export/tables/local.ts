// Local governments: every county, city or town, township, special district and school district
// Census lists in each state, with its finances, employees and (school districts) school finances
// by year, and each state's totals by type with Census's own published totals for its local
// governments, which the units match within a quarter of a percent in every complete year.
import {
  E,
  F,
  functionsAt,
  LOCAL_REVENUE_KEYS,
  LOCAL_SPENDING_KEYS,
  LOCAL_TYPES,
  S,
  T,
  TYPE_WORDS,
  validateLocalFile,
} from "../../../schema/local.ts";
import { validatePlaceFile } from "../../../schema/validate.ts";
import { MONTHS } from "../../../shared/months.ts";
import { itemAt, recordEntry } from "../../../shared/must.ts";
import { revenueLabel, spendingLabel } from "../../../site/pages/labels.ts";
import { text, type Row } from "../columns.ts";
import type { Context, PlaceInfo } from "../context.ts";
import { FileRows, type Extractor, type Fact } from "../emit.ts";
import { usd, val } from "../facts.ts";
import { possessiveName } from "../../../site/pages/names.ts";

const FINANCE_WORDS: Record<string, string> = {
  population: "Residents, as Census lists them for the government",
  estimated: "Share of the row's dollars Census estimated (flag I), in percent",
  revenue: "General revenue",
  spending: "General spending",
  debt: "Debt outstanding",
  fromLocal: "Revenue from other local governments",
  toLocal: "Spending paid to other local governments",
};

const SCHOOL_WORDS: Record<string, string> = {
  enrollment: "Enrollment",
  revenue: "School revenue",
  federal: "Revenue from federal sources",
  state: "Revenue from state sources",
  local: "Revenue from local sources",
  spending: "School spending",
  current: "Current spending",
  salaries: "Salaries",
  benefits: "Employee benefits",
  capital: "Capital outlay",
  debt: "Debt outstanding",
  perPupil: "Current spending per pupil",
};

export const local: Extractor = {
  def: {
    name: "local",
    title: "Local governments (Census unit files)",
    description:
      "Every local government Census lists in each state, by Census survey year: finances (general revenue by source, general spending by function, debt, money to and from other local governments; Census's individual unit files), employees and March payroll (ASPEP unit files) and, for school districts, school finances (F-33). Census of Governments years (ending in 2 and 7) list every government; the years between list a sample. Census publishes finances in thousands of dollars (precision 1000), multiplied out here. Each state's rows by type (place_kind state, scope local_governments_<type>) add the units up, and its published rows are Census's own totals for the state's local governments, which the units match within 0.25% in every complete year.",
    method: "docs/agents/local-place.md",
    extra: [
      text("part", "finance, employees, schools, type_total or published_total."),
      text("local_type", "county, municipality, township, special_district or school_district."),
      text("county", "The county area Census files the government under."),
      text("fy_end_month", "The month the government's fiscal year ends, as Census lists it."),
      text("special_function", "Special districts: the function Census lists for it."),
      text("city_place_id", "Where the unit is one of the site's cities: that city's place id."),
      text("nces_id", "School districts: the NCES district id."),
    ],
  },
  fact(r) {
    if (r.value === null || r.part !== "published_total" || r.status !== "final") return null;
    const what =
      r.measure === "published.spending"
        ? "general spending"
        : r.measure === "published.revenue"
          ? "general revenue"
          : "debt outstanding";
    return `Census counts ${usd(val(r))} of ${what} by ${possessiveName(String(r.place_name))} local governments together in its ${String(r.fiscal_year)} survey of government finances${r.measure === "published.debt" ? "" : ", net of money passed between them"}.`;
  },
  *rows(ctx) {
    for (const file of ctx.files("data/local", /^\d{2}\.json$/)) yield* stateRows(ctx, file);
  },
};

function* stateRows(ctx: Context, file: string): Generator<Row> {
  const f = ctx.read(file, validateLocalFile);
  const state = ctx.place(f.stateId);
  const out = new FileRows(ctx, "local", file, f.sourceIds);
  const finSrc = (y: number) => out.pick(new RegExp(`aslgf-units-${y}$`));
  const empSrc = (y: number) => out.pick(new RegExp(`aspep-units-${y}$`));
  const schSrc = (y: number) => out.pick(new RegExp(`f33-${y}$`));
  const complete = new Set(f.censusYears);
  const placeFile = ctx.read(`data/places/${f.stateId}.json`, validatePlaceFile);
  const published = new Map(
    placeFile.records
      .filter((r) => r.scope === "state_and_local")
      .flatMap((r) => {
        const id = r.receipts["spending.total"]?.sourceId;
        return id === undefined ? [] : [[r.fiscalYear, id] as const];
      }),
  );
  for (const u of f.units) {
    const p: PlaceInfo = ctx.addPlace({
      id: u.id,
      name: u.name,
      kind: "local_unit",
      stateId: f.stateId,
      slug: null,
      fyStart: u.fyEnd === null ? null : (u.fyEnd % 12) + 1,
      type: u.type,
      county: u.county,
    });
    const ux = {
      local_type: u.type,
      county: u.county,
      fy_end_month: u.fyEnd === null ? null : (MONTHS[u.fyEnd - 1] ?? null),
      special_function: u.function ?? null,
      city_place_id: u.placeId ?? null,
      nces_id: u.ncesId ?? null,
    };
    const base = (year: number, label: string): Omit<Fact, "measure" | "value" | "unit"> => ({
      place: p,
      scope: "local_unit",
      year,
      yearLabel: label,
      status: "final",
    });
    for (const r of u.f) {
      const year = itemAt(r, F.year);
      const b = {
        ...base(
          year,
          `Census ${year} survey of government finances${complete.has(year) ? " (Census of Governments)" : ""}`,
        ),
        sourceId: finSrc(year),
      };
      const x = { ...ux, part: "finance" };
      const k = (i: number) => itemAt(r, i);
      yield out.row({
        ...b,
        measure: "population",
        label: FINANCE_WORDS.population,
        value: k(F.population) === 0 ? null : k(F.population),
        missing: k(F.population) === 0 ? "not_stated" : null,
        unit: "count",
        extra: x,
      });
      yield out.row({
        ...b,
        measure: "estimatedShare",
        label: FINANCE_WORDS.estimated,
        value: k(F.estimated),
        unit: "percent",
        extra: x,
      });
      for (const m of ["revenue", "spending", "debt", "fromLocal", "toLocal"] as const)
        yield out.row({
          ...b,
          measure: m,
          label: FINANCE_WORDS[m],
          value: k(F[m]) * 1000,
          unit: "usd",
          precision: 1000,
          extra: x,
        });
      for (const [i, key] of LOCAL_REVENUE_KEYS.entries())
        yield out.row({
          ...b,
          measure: `revenue.${key}`,
          label: revenueLabel(key, "city").list,
          value: k(F.sources + i) * 1000,
          unit: "usd",
          precision: 1000,
          extra: x,
        });
      for (const [i, key] of LOCAL_SPENDING_KEYS.entries())
        yield out.row({
          ...b,
          measure: `spending.${key}`,
          label: spendingLabel(key, "city").list,
          value: k(functionsAt + i) * 1000,
          unit: "usd",
          precision: 1000,
          extra: x,
        });
    }
    for (const r of u.e) {
      const year = itemAt(r, E.year);
      const b = {
        ...base(year, `March ${year}`),
        start: `${year}-03-01`,
        end: `${year}-03-31`,
        sourceId: empSrc(year),
      };
      const x = { ...ux, part: "employees" };
      yield out.row({
        ...b,
        measure: "employees.fullTime",
        label: "Full-time employees",
        value: itemAt(r, E.fullTime),
        unit: "count",
        extra: x,
      });
      yield out.row({
        ...b,
        measure: "employees.partTime",
        label: "Part-time employees",
        value: itemAt(r, E.partTime),
        unit: "count",
        extra: x,
      });
      yield out.row({
        ...b,
        measure: "employees.marchPayroll",
        label: "March payroll (one month)",
        value: itemAt(r, E.marchPayroll),
        unit: "usd",
        extra: x,
      });
    }
    for (const r of u.s) {
      const year = itemAt(r, S.year);
      const b = {
        ...base(year, `School year ending in ${year} (Census F-33)`),
        sourceId: schSrc(year),
      };
      const x = { ...ux, part: "schools" };
      for (const [m, i] of Object.entries(S)) {
        if (m === "year") continue;
        const v = itemAt(r, i);
        const unit = m === "enrollment" ? ("count" as const) : ("usd" as const);
        const thousands = m !== "enrollment" && m !== "perPupil";
        yield out.row({
          ...b,
          measure: `schools.${m}`,
          label: SCHOOL_WORDS[m] ?? m,
          value: thousands ? v * 1000 : v,
          unit,
          precision: thousands ? 1000 : null,
          extra: x,
        });
      }
    }
  }
  for (const t of f.totals) {
    const b = {
      place: state,
      year: t.year,
      yearLabel: `Census ${t.year} survey of government finances${t.complete ? " (Census of Governments)" : " (a sample year: only the governments Census surveyed)"}`,
      status: t.complete ? ("final" as const) : ("in_progress" as const),
      sourceId: finSrc(t.year),
      precision: 1000,
      unit: "usd" as const,
    };
    for (const type of LOCAL_TYPES) {
      if (!(type in t.byType)) continue;
      const v = recordEntry(t.byType, type);
      const x = { part: "type_total", local_type: type };
      const scope = `local_governments_${type}`;
      yield out.row({
        ...b,
        scope,
        measure: "type.units",
        label: `${TYPE_WORDS[type].many} in the file`,
        value: itemAt(v, T.units),
        unit: "count",
        precision: null,
        extra: x,
      });
      for (const m of ["revenue", "spending", "debt", "fromLocal", "toLocal"] as const)
        yield out.row({
          ...b,
          scope,
          measure: `type.${m}`,
          label: `${FINANCE_WORDS[m]}, ${TYPE_WORDS[type].many}`,
          value: itemAt(v, T[m]) * 1000,
          extra: x,
        });
    }
    // Census's published totals are read from the same file as the state's state-and-local record.
    const pub = published.get(t.year) ?? finSrc(t.year);
    for (const m of ["revenue", "spending", "debt"] as const)
      yield out.row({
        ...b,
        scope: "local_governments",
        sourceId: pub,
        measure: `published.${m}`,
        label: `Census's published total: ${FINANCE_WORDS[m]?.toLowerCase()}`,
        value: t.published[m] * 1000,
        extra: { part: "published_total" },
      });
  }
}
