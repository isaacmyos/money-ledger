// Federal awards by place of performance (USAspending): each state's and city's obligations by
// award type, grants by agency, program and recipient type, who in a city received them, the
// national file's rows by place, and the trend since 2019.
import {
  validateFlowsNationalFile,
  validateFlowsPlaceFile,
  validateFlowsTrendFile,
  FLOW_TYPES,
  RECIPIENT_GROUPS,
  RECIPIENT_SPLIT,
} from "../../../schema/flows.ts";
import { bool, text } from "../columns.ts";
import type { PlaceInfo } from "../context.ts";
import { FileRows, fiscalLabel, type Extractor } from "../emit.ts";
import { cap, inYear, statusWords, usd, val, who } from "../facts.ts";

const TYPE_WORDS: Record<string, string> = {
  grants: "grants",
  loans: "loans",
  contracts: "contracts",
  other_financial_assistance: "other financial assistance",
  direct_payments: "direct payments",
  total: "all award types",
};

export const flows: Extractor = {
  def: {
    name: "flows",
    title: "Federal awards (USAspending)",
    description:
      "Federal award obligations for work in each state and city (place of performance), by federal fiscal year: by award type, grants by agency, by program and by recipient type, who in a city received them (the city government, other local public bodies, state agencies, everyone else), the national file's rows by place, and the trend by year since 2019. Obligations, not cash; place of performance, not where the money went; direct payments (Medicare, Social Security) only in the national total; pass-through to local governments is invisible.",
    method: "docs/flows-spotchecks.md",
    extra: [
      text(
        "award_type",
        "grants, loans, contracts, other_financial_assistance, direct_payments, or total.",
      ),
      text(
        "item_code",
        "For a breakdown row: the agency code, Assistance Listing number, recipient group or UEI.",
      ),
      text(
        "item_name",
        "For a breakdown row: the agency, program or recipient's name (organizations only).",
      ),
      text(
        "matched_by",
        "For a city government recipient: how it was matched to the city (uei or name).",
      ),
      text(
        "basis",
        "Trend rows: state (apportioned like the state files) or city_all_recipients (every recipient whose award names the city as its place of performance).",
      ),
      bool(
        "state_capital",
        "City rows: the city is its state's capital, so state agencies there run statewide programs.",
      ),
    ],
  },
  fact(r) {
    if (r.value === null || r.unit !== "usd") return null;
    if (r.data_file === "data/flows/trend.json" || r.data_file === "data/flows/national.json")
      return null;
    const m = String(r.measure);
    if (m === "byType.total")
      return `Federal agencies obligated ${usd(val(r))} in awards for work in ${String(r.place_name)} ${inYear(r)}${statusWords(r)}, counting grants, loans, contracts and other assistance by place of performance.`;
    if (m === "headline")
      return `${cap(who({ ...r, scope: "city_government" }))} itself received ${usd(val(r))} of the federal awards for work in ${String(r.place_name)} ${inYear(r)}${statusWords(r)}.`;
    if (m === "grants.total")
      return `Federal grants obligated for work in ${String(r.place_name)} came to ${usd(val(r))} ${inYear(r)}${statusWords(r)}.`;
    return null;
  },
  *rows(ctx) {
    const trendFile = "data/flows/trend.json";
    const trend = ctx.read(trendFile, validateFlowsTrendFile);
    const yearStatus = new Map(trend.years.map((y) => [y.fiscalYear, y]));
    const statusOf = (year: number) => {
      const y = yearStatus.get(year);
      return y?.status === "reporting"
        ? { status: "in_progress" as const, asOf: y.asOf }
        : { status: "final" as const, asOf: null };
    };
    for (const file of ctx.files("data/flows", /^\d+\.json$/)) {
      const f = ctx.read(file, validateFlowsPlaceFile);
      const p = ctx.place(f.placeId);
      const out = new FileRows(ctx, "flows", file, f.sourceIds);
      const geo = out.pick(/geography/);
      const cat = out.pick(/category/);
      const scope =
        f.placeKind === "city" ? "place_of_performance_city" : "place_of_performance_state";
      const base = {
        place: p,
        scope,
        year: f.fiscalYear,
        yearLabel: fiscalLabel(f.fiscalYear, 10),
        start: f.period.start,
        end: f.period.end,
        unit: "usd" as const,
        ...statusOf(f.fiscalYear),
      };
      for (const t of [...FLOW_TYPES, "total"] as const)
        yield out.row({
          ...base,
          measure: `byType.${t}`,
          label: `Obligations: ${TYPE_WORDS[t]}`,
          value: f.byType[t],
          sourceId: geo,
          extra: { award_type: t },
        });
      if (f.population !== null)
        yield out.row({
          ...base,
          measure: "population",
          label: "Residents (the per-resident figures' population)",
          unit: "count",
          value: f.population.value,
          sourceId: out.pick(/popest/),
          extra: {},
        });
      yield out.row({
        ...base,
        measure: "grants.total",
        label: "Grants",
        value: f.grants.total,
        sourceId: cat,
        extra: { award_type: "grants" },
      });
      for (const [key, ranked] of [
        ["byAgency", f.grants.byAgency],
        ["byProgram", f.grants.byProgram],
      ] as const) {
        for (const r of ranked.rows)
          yield out.row({
            ...base,
            measure: `grants.${key}`,
            label: r.name,
            value: r.amount,
            sourceId: cat,
            extra: { award_type: "grants", item_code: r.code, item_name: r.name },
          });
        yield out.row({
          ...base,
          measure: `grants.${key}.other`,
          label: "All other",
          value: ranked.other,
          sourceId: cat,
          extra: { award_type: "grants" },
        });
      }
      const rt = f.grants.byRecipientType;
      for (const g of RECIPIENT_GROUPS)
        yield out.row({
          ...base,
          measure: `grants.byRecipientType.${g}`,
          label: g.replace(/_/g, " "),
          value: rt.rows[g],
          sourceId: cat,
          extra: { award_type: "grants", item_code: g },
        });
      yield out.row({
        ...base,
        measure: "grants.byRecipientType.memoPublicHigherEducation",
        label: "Memo: public universities (outside the rows above)",
        value: rt.memoPublicHigherEducation,
        sourceId: cat,
        extra: { award_type: "grants" },
      });
      for (const k of ["stateGovernmentShare", "localGovernmentShare"] as const)
        yield out.row({
          ...base,
          measure: `grants.byRecipientType.${k}`,
          label:
            k === "stateGovernmentShare"
              ? "Share of grant dollars to state governments"
              : "Share of grant dollars to local governments",
          unit: "ratio",
          value: rt[k],
          missing: rt[k] === null ? "not_applicable" : null,
          sourceId: cat,
          extra: { award_type: "grants" },
        });
      if (f.byRecipient !== undefined && f.headline !== undefined) {
        const b = f.byRecipient;
        const rec = out.pick(/recipient|geography-cities/);
        const capital = { state_capital: b.stateCapital };
        yield out.row({
          ...base,
          measure: "headline",
          label: "Awards to the city government",
          value: f.headline,
          sourceId: rec,
          extra: { award_type: "total", ...capital },
        });
        for (const s of RECIPIENT_SPLIT)
          yield out.row({
            ...base,
            measure: `byRecipient.${s}`,
            label: s.replace(/_/g, " "),
            value: b.rows[s],
            sourceId: rec,
            extra: { award_type: "total", item_code: s, ...capital },
          });
        yield out.row({
          ...base,
          measure: "byRecipient.stateGovernmentShare",
          label: "Share to state agencies located in the city",
          unit: "ratio",
          value: b.stateGovernmentShare,
          missing: b.stateGovernmentShare === null ? "not_applicable" : null,
          sourceId: rec,
          extra: capital,
        });
        for (const r of b.cityGovernmentRecipients)
          yield out.row({
            ...base,
            measure: "byRecipient.cityGovernmentRecipient",
            label: r.name,
            value: r.amount,
            sourceId: rec,
            extra: {
              award_type: "total",
              item_code: r.uei,
              item_name: r.name,
              matched_by: r.matchedBy,
              ...capital,
            },
          });
      }
    }
    // The national file: USAspending's own totals, and every place's row (territories, abroad).
    const natFile = "data/flows/national.json";
    if (ctx.exists(natFile)) {
      const n = ctx.read(natFile, validateFlowsNationalFile);
      const out = new FileRows(ctx, "flows", natFile, n.sourceIds);
      const us = ctx.addPlace({
        id: "us",
        name: "United States",
        kind: "national",
        stateId: null,
        slug: null,
        fyStart: 10,
      });
      const base = {
        year: n.fiscalYear,
        yearLabel: fiscalLabel(n.fiscalYear, 10),
        start: n.period.start,
        end: n.period.end,
        unit: "usd" as const,
        ...statusOf(n.fiscalYear),
        sourceId: out.pick(/geography/),
      };
      for (const [t, v] of Object.entries(n.nationalTotals))
        yield out.row({
          ...base,
          place: us,
          scope: "national",
          measure: `national.${t}`,
          label: `National total: ${TYPE_WORDS[t] ?? t}`,
          value: v,
          extra: { award_type: t },
        });
      for (const t of FLOW_TYPES)
        for (const r of n.byType[t]) {
          const p: PlaceInfo =
            r.kind === "state"
              ? ctx.place(r.id)
              : ctx.addPlace({
                  id: r.id,
                  name: r.name,
                  kind: r.kind === "territory" ? "territory" : "other",
                  stateId: null,
                  slug: null,
                  fyStart: null,
                });
          yield out.row({
            ...base,
            place: p,
            scope: "place_of_performance_state",
            measure: `national.byPlace.${t}`,
            label: `Obligations: ${TYPE_WORDS[t]}`,
            value: r.amount,
            extra: { award_type: t },
          });
        }
    }
    const out = new FileRows(ctx, "flows", trendFile, trend.sourceIds);
    const us = ctx.addPlace({
      id: "us",
      name: "United States",
      kind: "national",
      stateId: null,
      slug: null,
      fyStart: 10,
    });
    for (const [i, y] of trend.years.entries()) {
      const base = {
        year: y.fiscalYear,
        yearLabel: fiscalLabel(y.fiscalYear, 10),
        start: y.period.start,
        end: y.period.end,
        unit: "usd" as const,
        status: y.status === "reporting" ? ("in_progress" as const) : ("final" as const),
        asOf: y.asOf,
        sourceId: out.pick(new RegExp(`fy${y.fiscalYear}$`)),
      };
      for (const [t, series] of Object.entries(trend.national))
        yield out.row({
          ...base,
          place: us,
          scope: "national",
          measure: `trend.national.${t}`,
          label: `National total: ${TYPE_WORDS[t] ?? t}`,
          value: series[i] ?? null,
          missing: series[i] === undefined ? "not_reported" : null,
          extra: { award_type: t },
        });
      for (const p of trend.places)
        for (const [t, series] of Object.entries(p.amounts))
          yield out.row({
            ...base,
            place: ctx.place(p.placeId),
            scope:
              p.basis === "state"
                ? "place_of_performance_state"
                : "place_of_performance_city_all_recipients",
            measure: `trend.${t}`,
            label: `Obligations: ${TYPE_WORDS[t] ?? t}`,
            value: series[i] ?? null,
            missing: series[i] === undefined ? "not_reported" : null,
            extra: { award_type: t, basis: p.basis },
          });
    }
  },
};
