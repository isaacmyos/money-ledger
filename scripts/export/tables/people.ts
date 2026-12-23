// Consumer prices, public pensions and the public workforce (Census ASPEP): the national CPI-U
// the site adjusts with, each state's and city's pension systems, and each government's March
// employees and payroll by function.
import { validateCpi } from "../../../schema/prices.ts";
import {
  PENSION_COUNT_MEASURES,
  PENSION_DOLLAR_MEASURES,
  PENSION_LEVELS,
  validateCityPensionFile,
  validateStatePensionFile,
  type PensionAmount,
  type PensionCount,
} from "../../../schema/pensions.ts";
import {
  validateWorkforceFile,
  WORKFORCE_FUNCTION_INFO,
  WORKFORCE_FUNCTIONS,
  type Quantity,
  type Ratio,
} from "../../../schema/workforce.ts";
import { isOneOf, must, oneOf } from "../../../shared/must.ts";
import { int, num, text, type Missing } from "../columns.ts";
import { FileRows, monthEnd, monthWords, type Extractor, type Fact } from "../emit.ts";
import { cap, num as numWords, pct, usd, val, who } from "../facts.ts";

export const prices: Extractor = {
  def: {
    name: "prices",
    title: "Consumer prices (BLS CPI-U)",
    description:
      "The Consumer Price Index for All Urban Consumers (CPI-U), all items, US city average, not seasonally adjusted, by month: the one table the site uses to adjust for inflation (at display time; every dollar figure in this bundle is nominal).",
    method: "docs/operations.md",
    extra: [
      text("series", "BLS's series id."),
      text("note", "BLS's note for a month without a value."),
    ],
  },
  *rows(ctx) {
    const file = "data/prices/cpi-u.json";
    const c = ctx.read(file, validateCpi);
    const out = new FileRows(ctx, "prices", file, c.sourceIds);
    const us = ctx.addPlace({
      id: "us",
      name: "United States",
      kind: "national",
      stateId: null,
      slug: null,
      fyStart: 10,
    });
    for (const m of c.months) {
      const year = Number(m.month.slice(0, 4));
      yield out.row({
        place: us,
        scope: "us_city_average",
        measure: "cpi_u",
        label: c.title,
        year,
        yearLabel: monthWords(m.month),
        start: `${m.month}-01`,
        end: monthEnd(m.month),
        value: m.value,
        missing: m.value === null ? "not_reported" : null,
        unit: "index",
        status: "final",
        sourceId: out.pick(year <= 2018 ? /2009-2018/ : /2019-/),
        extra: { series: c.series, note: m.note ?? null },
      });
    }
  },
};

function pensionValue(a: PensionAmount | PensionCount): {
  value: number | null;
  missing: Missing | null;
} {
  if (a.kind === "value") return { value: "amount" in a ? a.amount : a.count, missing: null };
  return { value: null, missing: a.kind };
}

const PENSION_WORDS: Record<string, string> = {
  assets: "Assets (cash and investments)",
  employeeContributions: "Employee contributions",
  governmentContributions: "Government contributions",
  benefitsPaid: "Benefits paid",
  activeMembers: "Active members",
  beneficiaries: "Beneficiaries",
  systems: "Pension systems",
  fiduciaryNetPosition: "Fiduciary net position (GASB)",
  totalPensionLiability: "Total pension liability (GASB)",
  unfundedLiability: "Unfunded liability (GASB)",
  fundedRatio: "Funded ratio (GASB)",
};

export const pensions: Extractor = {
  def: {
    name: "pensions",
    title: "Public pensions (Census)",
    description:
      "Public-employee pension systems from Census's Annual Survey of Public Pensions, by survey year: for each state, the systems of the state and of its local governments (level state_and_local, state or local) and each system; for each city, its own systems; with GASB funding (net position, liability, funded ratio) where systems report it. Survey years are Census's, not fiscal years (period says which years ending they cover).",
    method: "docs/pensions-method.md",
    extra: [
      text(
        "level",
        "state_and_local, state or local (state files); city (city files); system (one system).",
      ),
      text("system_id", "Census's six-digit id of a pension system."),
      text("system_name", "The system's name, as Census lists it."),
      text("government_type", "The kind of government that sponsors the system."),
      num(
        "cv_percent",
        "Census's coefficient of variation for the estimate, in percent, where it publishes one.",
      ),
      int("systems_reporting", "Funded rows: systems that reported both GASB figures."),
      int("systems_total", "Funded rows: systems in the group."),
      num(
        "assets_covered",
        "Funded rows: the share of the group's assets in the systems that reported.",
      ),
      text("survey_period", "Which fiscal years the survey year covers, in Census's words."),
    ],
  },
  fact(r) {
    if (r.value === null) return null;
    if (r.measure === "assets" && (r.level === "state_and_local" || r.level === "city"))
      return `Public pension systems ${r.level === "city" ? `of ${String(r.place_name)}'s city government` : `of ${String(r.place_name)}'s state and local governments`} held ${usd(val(r))} in cash and investments in Census's ${String(r.fiscal_year)} pension survey.`;
    if (r.measure === "fundedRatio" && (r.level === "state_and_local" || r.level === "city"))
      return `The pension systems ${r.level === "city" ? `of ${String(r.place_name)}'s city government` : `in ${String(r.place_name)}`} that report GASB figures were ${pct(val(r))} funded in Census's ${String(r.fiscal_year)} pension survey.`;
    return null;
  },
  *rows(ctx) {
    for (const file of ctx.files("data/pensions", /^\d+\.json$/)) {
      const city = /\d{7}\.json$/.test(file);
      const sf = city ? null : ctx.read(file, validateStatePensionFile);
      const cf = city ? ctx.read(file, validateCityPensionFile) : null;
      const f = sf ?? must(cf, `${file} as a city pension file`);
      const p = ctx.place(f.place.id);
      const out = new FileRows(ctx, "pensions", file, f.sourceIds);
      const units = (y: number) => out.pick(new RegExp(`units-${y}$`));
      const fact = (x: Omit<Fact, "place" | "status" | "yearLabel">): Fact => ({
        place: p,
        status: "final",
        yearLabel: `Census pension survey ${x.year ?? ""}`,
        ...x,
      });
      const fundedRows = function* (
        fy: {
          surveyYear: number;
          systemsReporting: number;
          systemsTotal: number;
          assetsCovered: number | null;
          fiduciaryNetPosition: PensionAmount;
          totalPensionLiability: PensionAmount;
          unfundedLiability: PensionAmount;
          fundedRatio: number | null;
        },
        level: string,
        scope: string,
      ) {
        const extra = {
          level,
          systems_reporting: fy.systemsReporting,
          systems_total: fy.systemsTotal,
          assets_covered: fy.assetsCovered,
        };
        for (const k of [
          "fiduciaryNetPosition",
          "totalPensionLiability",
          "unfundedLiability",
        ] as const)
          yield out.row(
            fact({
              scope,
              measure: k,
              label: PENSION_WORDS[k] ?? k,
              year: fy.surveyYear,
              unit: "usd",
              ...pensionValue(fy[k]),
              sourceId: units(fy.surveyYear),
              extra,
            }),
          );
        yield out.row(
          fact({
            scope,
            measure: "fundedRatio",
            label: PENSION_WORDS.fundedRatio ?? "",
            year: fy.surveyYear,
            unit: "ratio",
            value: fy.fundedRatio,
            missing: fy.fundedRatio === null ? "not_reported" : null,
            sourceId: units(fy.surveyYear),
            extra,
          }),
        );
      };
      if (sf !== null) {
        for (const y of sf.years)
          for (const level of PENSION_LEVELS) {
            const L = y.levels[level];
            for (const k of [
              ...PENSION_DOLLAR_MEASURES,
              ...PENSION_COUNT_MEASURES,
              "systems",
            ] as const)
              yield out.row(
                fact({
                  scope:
                    level === "state"
                      ? "state_government_systems"
                      : level === "local"
                        ? "local_government_systems"
                        : "state_and_local_systems",
                  measure: k,
                  label: PENSION_WORDS[k] ?? k,
                  year: y.surveyYear,
                  unit: k === "systems" || isOneOf(PENSION_COUNT_MEASURES, k) ? "count" : "usd",
                  ...pensionValue(L[k]),
                  sourceId: y.sourceId,
                  extra: {
                    level,
                    cv_percent: k === "systems" ? null : L.cvPercent[k],
                    survey_period: y.period,
                  },
                }),
              );
          }
        for (const fy of sf.funded)
          yield* fundedRows(fy, "state_and_local", "state_and_local_systems");
      } else if (cf !== null) {
        for (const y of cf.years) {
          for (const k of [...PENSION_DOLLAR_MEASURES, ...PENSION_COUNT_MEASURES] as const)
            yield out.row(
              fact({
                scope: "city_government_systems",
                measure: k,
                label: PENSION_WORDS[k] ?? k,
                year: y.surveyYear,
                unit: isOneOf(PENSION_COUNT_MEASURES, k) ? "count" : "usd",
                ...pensionValue(y[k]),
                sourceId: units(y.surveyYear),
                extra: {
                  level: "city",
                  systems_total: y.systemsExpected,
                  systems_reporting: y.systemsInFile,
                },
              }),
            );
          yield* fundedRows(y.funded, "city", "city_government_systems");
        }
      }
      for (const s of f.systems)
        for (const y of s.years) {
          const extra = {
            level: "system",
            system_id: s.censusId,
            system_name: s.name,
            government_type: s.governmentType,
          };
          for (const k of [...PENSION_DOLLAR_MEASURES, ...PENSION_COUNT_MEASURES] as const)
            yield out.row(
              fact({
                scope: `system_${s.administeredBy}_administered`,
                measure: k,
                label: PENSION_WORDS[k] ?? k,
                year: y.surveyYear,
                unit: isOneOf(PENSION_COUNT_MEASURES, k) ? "count" : "usd",
                ...pensionValue(y[k]),
                sourceId: units(y.surveyYear),
                extra,
              }),
            );
          for (const k of ["fiduciaryNetPosition", "totalPensionLiability"] as const)
            yield out.row(
              fact({
                scope: `system_${s.administeredBy}_administered`,
                measure: k,
                label: PENSION_WORDS[k] ?? k,
                year: y.surveyYear,
                unit: "usd",
                ...pensionValue(y.gasb[k]),
                sourceId: units(y.surveyYear),
                extra,
              }),
            );
        }
    }
  },
};

function quantity(q: Quantity | Ratio): { value: number | null; missing: Missing | null } {
  return q.kind === "value" ? { value: q.amount, missing: null } : { value: null, missing: q.kind };
}

const TOTAL_WORDS: Record<string, string> = {
  fullTimeEmployees: "Full-time employees",
  partTimeEmployees: "Part-time employees",
  fullTimeEquivalent: "Full-time equivalent employees",
  fullTimeMarchPayroll: "Full-time March payroll",
  partTimeMarchPayroll: "Part-time March payroll",
  totalEmployees: "Employees",
  totalMarchPayroll: "March payroll",
  employeesPer10kResidents: "Employees per 10,000 residents",
  fullTimeEquivalentPer10kResidents: "Full-time equivalents per 10,000 residents",
  averageFullTimeMarchPay: "Average full-time March pay",
};

export const workforce: Extractor = {
  def: {
    name: "workforce",
    title: "Public workforce (Census ASPEP)",
    description:
      "Employees and one month's payroll (the pay period that includes March 12) of each state government, each state with its local governments, and each city government, by year and by function, from Census's Annual Survey of Public Employment & Payroll. Payroll is one month's, not a year's: never compare it with annual wages.",
    method: "docs/workforce-method.md",
    extra: [
      text("function", "The ASPEP function, for a by-function row."),
      text("census_item", "Census's item code for the function."),
      text("census_unit_id", "City rows: Census's unit id of the government."),
      text("pay_period", "The pay period: March of the year."),
    ],
  },
  fact(r) {
    if (r.value === null || (r.function ?? null) !== null) return null;
    if (r.measure === "totals.totalEmployees")
      return `${cap(who(r))} had ${numWords(val(r))} employees in ${String(r.pay_period)}, by Census's count.`;
    if (r.measure === "totals.totalMarchPayroll")
      return `${cap(who(r))} paid ${usd(val(r))} in payroll for ${String(r.pay_period)} (one month), by Census's count.`;
    return null;
  },
  *rows(ctx) {
    for (const file of ctx.files("data/workforce", /^\d+\.json$/)) {
      const f = ctx.read(file, validateWorkforceFile);
      const p = ctx.place(f.place.id);
      const ids = f.records.flatMap((r) => [
        r.receipts.totals.sourceId,
        r.receipts.byFunction.sourceId,
        ...(r.receipts.population ? [r.receipts.population.sourceId] : []),
      ]);
      const out = new FileRows(ctx, "workforce", file, ids);
      for (const r of f.records) {
        const base = {
          place: p,
          scope: r.scope,
          year: r.year,
          yearLabel: r.payPeriod,
          start: `${r.year}-03-01`,
          end: `${r.year}-03-31`,
          status: "final" as const,
        };
        const extra = { pay_period: r.payPeriod, census_unit_id: r.censusUnit?.id ?? null };
        for (const [k, q] of Object.entries(r.totals))
          yield out.row({
            ...base,
            measure: `totals.${k}`,
            label: TOTAL_WORDS[k] ?? k,
            unit: k.includes("Payroll") ? "usd" : k === "fullTimeEquivalent" ? "fte" : "count",
            ...quantity(q),
            sourceId: r.receipts.totals.sourceId,
            extra,
          });
        for (const [k, q] of Object.entries(r.derived))
          yield out.row({
            ...base,
            measure: `derived.${k}`,
            label: TOTAL_WORDS[k] ?? k,
            unit: k === "averageFullTimeMarchPay" ? "usd" : "ratio",
            ...quantity(q),
            sourceId: r.receipts.population?.sourceId ?? r.receipts.totals.sourceId,
            extra,
          });
        if (r.population !== null && r.receipts.population !== null)
          yield out.row({
            ...base,
            measure: "population",
            label: `Residents (${r.population.area})`,
            unit: "count",
            value: r.population.count,
            sourceId: r.receipts.population.sourceId,
            extra,
          });
        if (r.byFunction.kind !== "value") {
          yield out.row({
            ...base,
            measure: "byFunction",
            label: "By function",
            unit: "count",
            value: null,
            missing: r.byFunction.kind,
            sourceId: r.receipts.byFunction.sourceId,
            extra,
          });
          continue;
        }
        for (const [fn, line] of Object.entries(r.byFunction.lines)) {
          const info =
            WORKFORCE_FUNCTION_INFO[oneOf(fn, WORKFORCE_FUNCTIONS, "a workforce function")];
          const fx = { ...extra, function: fn, census_item: info.item };
          const sid = r.receipts.byFunction.sourceId;
          yield out.row({
            ...base,
            measure: "byFunction.fullTimeEmployees",
            label: `${info.label}: full-time employees`,
            unit: "count",
            value: line.ft,
            sourceId: sid,
            extra: fx,
          });
          yield out.row({
            ...base,
            measure: "byFunction.partTimeEmployees",
            label: `${info.label}: part-time employees`,
            unit: "count",
            value: line.pt,
            sourceId: sid,
            extra: fx,
          });
          yield out.row({
            ...base,
            measure: "byFunction.fullTimeEquivalent",
            label: `${info.label}: full-time equivalents`,
            unit: "fte",
            value: line.fte,
            missing: line.fte === null ? "not_reported" : null,
            sourceId: sid,
            extra: fx,
          });
          yield out.row({
            ...base,
            measure: "byFunction.fullTimeMarchPayroll",
            label: `${info.label}: full-time March payroll`,
            unit: "usd",
            value: line.ftPay,
            sourceId: sid,
            extra: fx,
          });
          yield out.row({
            ...base,
            measure: "byFunction.partTimeMarchPayroll",
            label: `${info.label}: part-time March payroll`,
            unit: "usd",
            value: line.ptPay,
            sourceId: sid,
            extra: fx,
          });
        }
      }
    }
  },
};
