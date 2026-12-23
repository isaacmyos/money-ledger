// Payroll aggregates: each government's own payroll files, as the site shows them. Only totals,
// medians and counts of people, for groups of MIN_GROUP (3) or more: no person's name, ID or pay.
// Every group row carries its size (group_n); a folded "other" group under 3 people keeps its
// count and loses its wages (missing = suppressed), as the site's remainders do.
import { MIN_GROUP, validatePayrollFile, type PayrollFolded } from "../../../schema/payroll.ts";
import { int, text, type Cell, type Row } from "../columns.ts";
import type { Context } from "../context.ts";
import { FileRows, type Extractor, type Fact } from "../emit.ts";
import { cap, day, num, usd, val, who } from "../facts.ts";

interface GroupFigures {
  n: number;
  wages: number | null;
  overtime?: number | null;
  medianSalary?: number | null;
  averageSalary?: number | null;
  salaryCount?: number | null;
  averageTenure?: number | null;
}

export const payroll: Extractor = {
  def: {
    name: "payroll",
    title: "Payroll (governments' own files)",
    description:
      "Each government's payroll, from its own published files, as aggregates only: by year, the headcount on the headcount date, people paid, wages paid (regular, overtime, other), full-time salaries, and each agency's headcount and wages; for the latest year, agencies, divisions and job titles with their headcount, wages and median salary, and breakdowns (county, union, tier) where published. Groups under 3 people are never listed: they are folded into an Other row, whose wages are withheld when it holds fewer than 3 people. No names.",
    method: "docs/agents/payroll-place.md",
    extra: [
      text(
        "group_level",
        "place, agency, agency_other, division, division_other, job, job_other, or breakdown_<kind> and breakdown_<kind>_other / _unknown: what the row's group is.",
      ),
      text("group_id", "The group's id (an agency, division or job title slug)."),
      text(
        "group_name",
        "The group's name: an agency, division, job title, county, union or tier. Never a person.",
      ),
      text(
        "parent_name",
        "For a division or a job within an agency or division: that agency or division.",
      ),
      int(
        "group_n",
        "People in the group (the headcount the row describes); every listed group has 3 or more.",
      ),
      int("folded_groups", "For an Other row: how many groups it folds together."),
      { name: "headcount_date", type: "DATE", description: "The day the headcount is taken." },
      text("publisher", "Who publishes the payroll files."),
    ],
  },
  fact(r) {
    if (r.value === null || r.group_level !== "place") return null;
    const so = r.status === "so_far" ? ` (so far, as of ${day(String(r.as_of))})` : "";
    const when = String(r.year_label);
    if (r.measure === "headcount")
      return `${cap(who(r))} had ${num(val(r))} people on its payroll on ${day(String(r.headcount_date))}, by its own payroll files.`;
    if (r.measure === "wages.total")
      return `${cap(who(r))} paid ${usd(val(r))} in wages in ${when}${so}, by its own payroll files.`;
    if (r.measure === "fullTimeSalary.median")
      return `The median full-time salary in ${String(r.place_name)}'s ${r.place_kind === "state" ? "state" : "city"} government payroll was ${usd(val(r))} in ${when}${so}.`;
    return null;
  },
  *rows(ctx) {
    for (const file of ctx.files("data/payroll", /^\d+\.json$/)) yield* payrollRows(ctx, file);
  },
};

function* payrollRows(ctx: Context, file: string): Generator<Row> {
  const f = ctx.read(file, validatePayrollFile);
  const p = ctx.place(f.placeId);
  const ids = f.years.flatMap((y) => [y.receipts.headcount.sourceId, y.receipts.wages.sourceId]);
  const out = new FileRows(ctx, "payroll", file, ids);
  const scope = f.kind === "state" ? "state_government" : "city_government";
  for (const y of f.years) {
    const wagesSource = ctx.sources.get(y.receipts.wages.sourceId);
    const retrieved = wagesSource?.retrieved ?? null;
    const soFar = retrieved !== null && y.periodEnd > retrieved;
    const base: Omit<Fact, "measure" | "value" | "unit"> = {
      place: p,
      scope,
      year: y.year,
      yearLabel: y.label,
      start: y.periodStart,
      end: y.periodEnd,
      status: soFar ? "so_far" : "final",
      asOf: soFar ? retrieved : null,
      sourceId: y.receipts.wages.sourceId,
    };
    const placeExtra = {
      group_level: "place",
      group_n: y.headcount,
      headcount_date: y.headcountDate,
      publisher: f.publisher,
    };
    const hc = { ...base, sourceId: y.receipts.headcount.sourceId, extra: placeExtra };
    yield out.row({
      ...hc,
      measure: "headcount",
      label: "People on the payroll on the headcount date",
      value: y.headcount,
      unit: "count",
    });
    yield out.row({
      ...hc,
      measure: "fte",
      label: "Full-time equivalents",
      value: y.fte,
      unit: "fte",
      missing: y.fte === null ? "not_reported" : null,
    });
    for (const [k, v] of Object.entries(y.schedule))
      yield out.row({
        ...hc,
        measure: `schedule.${k}`,
        label: `Schedule: ${k}`,
        value: v,
        unit: "count",
      });
    if (f.fields.temporary)
      yield out.row({
        ...hc,
        measure: "temporary",
        label: "Temporary appointments",
        value: y.temporary,
        unit: "count",
      });
    if (f.fields.wages) {
      const w = { ...base, extra: placeExtra };
      yield out.row({
        ...w,
        measure: "peoplePaid",
        label: "People paid during the year",
        value: y.peoplePaid,
        unit: "count",
      });
      for (const [k, v] of Object.entries(y.wages))
        if (k === "total" || f.fields.payTypes)
          yield out.row({
            ...w,
            measure: `wages.${k}`,
            label: `Wages paid: ${k}`,
            value: v,
            unit: "usd",
          });
      yield out.row({
        ...w,
        measure: "medianWagesPaid",
        label: "Median wages paid per person",
        value: y.medianWagesPaid,
        unit: "usd",
      });
      yield out.row({
        ...w,
        measure: "paid100k",
        label: "People paid $100,000 or more",
        value: y.paid100k,
        unit: "count",
      });
      yield out.row({
        ...w,
        measure: "paid150k",
        label: "People paid $150,000 or more",
        value: y.paid150k,
        unit: "count",
      });
    }
    if (y.fullTimeSalary !== null) {
      const s = { ...hc };
      yield out.row({
        ...s,
        measure: "fullTimeSalary.count",
        label: "Full-time people with a salary",
        value: y.fullTimeSalary.count,
        unit: "count",
      });
      yield out.row({
        ...s,
        measure: "fullTimeSalary.average",
        label: "Average full-time salary",
        value: y.fullTimeSalary.average,
        unit: "usd",
      });
      yield out.row({
        ...s,
        measure: "fullTimeSalary.median",
        label: "Median full-time salary",
        value: y.fullTimeSalary.median,
        unit: "usd",
      });
    }
    for (const a of y.agencies)
      yield* group(
        out,
        base,
        f.fields.wages,
        "agency",
        a.id,
        a.name,
        null,
        {
          n: a.n,
          wages: a.wages,
          overtime: f.fields.payTypes ? a.overtime : null,
          medianSalary: a.medianSalary,
        },
        f.publisher,
      );
    if (y.otherAgencies !== null)
      yield* folded(out, base, f.fields.wages, "agency_other", null, y.otherAgencies, f.publisher);
  }
  // The latest year in depth: agencies, divisions, job titles, breakdowns.
  const L = f.latest;
  const y = f.years.find((x) => x.year === L.year);
  if (y === undefined) return;
  const wagesSource = ctx.sources.get(y.receipts.wages.sourceId);
  const soFar = wagesSource !== undefined && y.periodEnd > (wagesSource.retrieved ?? "");
  const base: Omit<Fact, "measure" | "value" | "unit"> = {
    place: p,
    scope,
    year: y.year,
    yearLabel: y.label,
    start: y.periodStart,
    end: y.periodEnd,
    status: soFar ? "so_far" : "final",
    asOf: soFar ? wagesSource.retrieved : null,
    sourceId: y.receipts.wages.sourceId,
  };
  const figures = (g: {
    n: number;
    wages: number;
    overtime: number;
    salary: { count: number; average: number; median: number } | null;
    averageTenure: number | null;
  }): GroupFigures => ({
    n: g.n,
    wages: g.wages,
    overtime: f.fields.payTypes ? g.overtime : null,
    medianSalary: g.salary?.median ?? null,
    averageSalary: g.salary?.average ?? null,
    salaryCount: g.salary?.count ?? null,
    averageTenure: g.averageTenure,
  });
  for (const a of L.agencies) {
    yield* group(
      out,
      base,
      f.fields.wages,
      "latest_agency",
      a.id,
      a.name,
      null,
      figures(a),
      f.publisher,
    );
    for (const d of a.divisions ?? []) {
      yield* group(
        out,
        base,
        f.fields.wages,
        "division",
        d.id,
        d.name,
        a.name,
        figures(d),
        f.publisher,
      );
      for (const j of d.jobs)
        yield* group(
          out,
          base,
          f.fields.wages,
          "division_job",
          j.id,
          j.name,
          `${a.name} / ${d.name}`,
          figures(j),
          f.publisher,
        );
      if (d.otherJobs !== null)
        yield* folded(
          out,
          base,
          f.fields.wages,
          "division_job_other",
          `${a.name} / ${d.name}`,
          d.otherJobs,
          f.publisher,
        );
    }
    if (a.otherDivisions !== null)
      yield* folded(
        out,
        base,
        f.fields.wages,
        "division_other",
        a.name,
        a.otherDivisions,
        f.publisher,
      );
    for (const j of a.jobs)
      yield* group(
        out,
        base,
        f.fields.wages,
        "agency_job",
        j.id,
        j.name,
        a.name,
        figures(j),
        f.publisher,
      );
    if (a.otherJobs !== null)
      yield* folded(
        out,
        base,
        f.fields.wages,
        "agency_job_other",
        a.name,
        a.otherJobs,
        f.publisher,
      );
  }
  if (L.otherAgencies !== null)
    yield* folded(
      out,
      base,
      f.fields.wages,
      "latest_agency_other",
      null,
      L.otherAgencies,
      f.publisher,
    );
  for (const j of L.jobs)
    yield* group(out, base, f.fields.wages, "job", j.id, j.name, null, figures(j), f.publisher);
  if (L.otherJobs !== null)
    yield* folded(out, base, f.fields.wages, "job_other", null, L.otherJobs, f.publisher);
  for (const [kind, b] of Object.entries(L.breakdowns ?? {})) {
    if (b === undefined) continue;
    for (const r of b.rows)
      yield* group(
        out,
        base,
        f.fields.wages,
        `breakdown_${kind}`,
        null,
        r.name,
        null,
        { n: r.n, wages: r.wages, medianSalary: r.medianSalary },
        f.publisher,
      );
    for (const [which, rest] of [
      ["other", b.other],
      ["unknown", b.unknown],
    ] as const) {
      if (rest === null) continue;
      yield* group(
        out,
        base,
        f.fields.wages,
        `breakdown_${kind}_${which}`,
        null,
        which === "other" ? `Other ${b.label.many}` : `${cap(b.label.one)} not recorded`,
        null,
        { n: rest.n, wages: rest.wages },
        f.publisher,
        rest.groups,
      );
    }
  }
}

/** A listed group's rows: its headcount, and its wages and salaries where the files have them. */
function* group(
  out: FileRows,
  base: Omit<Fact, "measure" | "value" | "unit">,
  hasWages: boolean,
  level: string,
  id: string | null,
  name: string,
  parent: string | null,
  g: GroupFigures,
  publisher: string,
  foldedGroups: number | null = null,
): Generator<Row> {
  const small = g.n < MIN_GROUP;
  const extra: Record<string, Cell> = {
    group_level: level,
    group_id: id,
    group_name: name,
    parent_name: parent,
    group_n: g.n,
    folded_groups: foldedGroups,
    publisher,
  };
  const row = (
    measure: string,
    label: string,
    value: number | null | undefined,
    unit: "usd" | "count" | "years",
  ) =>
    out.row({
      ...base,
      measure,
      label,
      value: small && unit !== "count" ? null : (value ?? null),
      missing:
        small && unit !== "count"
          ? "suppressed"
          : value === null || value === undefined
            ? "not_reported"
            : null,
      unit,
      extra,
    });
  yield row("n", "People", g.n, "count");
  if (hasWages) yield row("wages", "Wages paid", g.wages, "usd");
  if (g.overtime !== undefined && g.overtime !== null)
    yield row("overtime", "Overtime paid", g.overtime, "usd");
  if (g.medianSalary !== undefined && g.medianSalary !== null)
    yield row("salary.median", "Median salary", g.medianSalary, "usd");
  if (g.averageSalary !== undefined && g.averageSalary !== null)
    yield row("salary.average", "Average salary", g.averageSalary, "usd");
  if (g.salaryCount !== undefined && g.salaryCount !== null)
    yield row("salary.count", "People with a salary", g.salaryCount, "count");
  if (g.averageTenure !== undefined && g.averageTenure !== null)
    yield row("averageTenure", "Average years since hire", g.averageTenure, "years");
}

/** An Other row: groups too small to list, together. */
function* folded(
  out: FileRows,
  base: Omit<Fact, "measure" | "value" | "unit">,
  hasWages: boolean,
  level: string,
  parent: string | null,
  o: PayrollFolded,
  publisher: string,
): Generator<Row> {
  yield* group(
    out,
    base,
    hasWages,
    level,
    null,
    `Other (${o.groups} groups under ${o.under} people each)`,
    parent,
    { n: o.n, wages: o.wages },
    publisher,
    o.groups,
  );
}
