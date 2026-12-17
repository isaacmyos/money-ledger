// compare_places: two to six places on one measure in the same fiscal year, in dollars or per
// resident. Code computes the differences and percentages; figures from different years are
// never compared.
import { z } from "zod";
import type { AskPlace } from "../facts.ts";
import { findPlace } from "../places.ts";
import { defineTool, oneOf, text, whole, within, type Facts, type ToolOutput } from "./define.ts";
import { MEASURES, measureLabel, scopeFor, valueOf, valuesOf, type Pick } from "./measures.ts";
import { capitalized, dollars, fy, pctText, perResidentText, round1 } from "./words.ts";

const input = {
  places: z.array(text()),
  measure: oneOf(MEASURES),
  per_resident: z.boolean().optional(),
  fiscal_year: whole().optional(),
  scope: oneOf(["state_government", "state_and_local"]).optional(),
};
type Input = z.output<z.ZodObject<typeof input>>;

function run(facts: Facts, input: Input): ToolOutput {
  const names = input.places.slice(0, 6);
  if (names.length < 2) return { error: "Give two to six places to compare." };
  const m = input.measure;
  const perRes = input.per_resident === true;
  const wantScope = input.scope ?? "state_government";
  const places: AskPlace[] = [];
  for (const n of names) {
    const p = findPlace(facts, n);
    if ("error" in p) return p;
    places.push(p);
  }
  const series = places.map((p) => valuesOf(p, scopeFor(p, wantScope), m));
  const asked = within(input.fiscal_year, 1900, 2100, 0);
  const common = [...(series[0]?.keys() ?? [])]
    .filter((y) => series.every((s) => s.has(y)))
    .sort((a, b) => a - b);
  const year = asked !== 0 ? (common.includes(asked) ? asked : null) : (common.at(-1) ?? null);
  const label = measureLabel(m, places[0]?.scopes[0] ?? null) + (perRes ? " per resident" : "");
  const levels = places.map((p) => scopeFor(p, wantScope)?.label ?? "");
  const mixed = new Set(levels).size > 1;
  const sources = places.flatMap((p) => {
    const s = scopeFor(p, wantScope);
    const href = m.startsWith("federal")
      ? p.federalMoney?.href
      : m.startsWith("revenue")
        ? s?.pages["revenue"]
        : m === "debt"
          ? s?.pages["debt"]
          : s?.pages["spending"];
    return href === undefined ? [] : [{ label: `${p.name}: ${label}`, href }];
  });

  if (year === null) {
    // No year that every place has: each one's latest, side by side, never subtracted or divided.
    const rows = series.map((s, i) => {
      const latest = [...s.values()].sort((a, b) => a.year - b.year).at(-1);
      return {
        place: places[i]?.name,
        fiscal_year: latest?.year ?? null,
        value: latest === undefined ? null : valueOf(latest, perRes),
      };
    });
    return {
      measure: label,
      same_year: false,
      note:
        asked !== 0
          ? `Not every place has ${fy(asked)}. Figures from different years are shown side by side and never compared.`
          : "These places have no year in common. Figures from different years are shown side by side and never compared.",
      rows,
      summary: rows.map((r) =>
        r.value === null
          ? `${r.place}: not reported.`
          : `${r.place}, ${fy(r.fiscal_year ?? 0)}: ${perRes ? perResidentText(r.value) : dollars(r.value)}.`,
      ),
      sources,
    };
  }

  const picks = series.map((s) => s.get(year) as Pick);
  const rows = picks.map((p, i) => ({
    place: p.place.name,
    level_of_government: levels[i],
    fiscal_year: year,
    value: valueOf(p, perRes),
    population: p.population,
  }));
  const base = rows[0];
  const comparisons = rows.slice(1).flatMap((r) => {
    if (base === undefined || base.value === null || r.value === null || base.value === 0)
      return [];
    return [
      {
        place: r.place,
        compared_with: base.place,
        difference: r.value - base.value,
        ratio: Math.round((r.value / base.value) * 100) / 100,
        percent_more_or_less: round1((r.value / base.value - 1) * 100),
      },
    ];
  });
  const ranked = [...rows]
    .filter((r) => r.value !== null)
    .sort((a, b) => (b.value as number) - (a.value as number))
    .map((r, i) => ({ rank: i + 1, place: r.place, value: r.value }));
  const fmt = (v: number) => (perRes ? perResidentText(v) : dollars(v));
  return {
    measure: label,
    fiscal_year: year,
    same_year: true,
    unit: perRes ? "dollars per resident (same year's population)" : "dollars",
    mixed_levels_of_government: mixed,
    rows,
    comparisons,
    ranked,
    summary: [
      `${capitalized(label)}, ${m.startsWith("federal") ? "federal " : ""}${fy(year)}: ${rows.map((r) => `${r.place} ${r.value === null ? "not reported" : fmt(r.value)}`).join("; ")}.`,
      ...comparisons.map(
        (c) =>
          `${c.place} is ${pctText(Math.abs(c.percent_more_or_less))} ${c.percent_more_or_less >= 0 ? "more" : "less"} than ${c.compared_with}.`,
      ),
      ...(mixed ? ["These are different levels of government, so they do different things."] : []),
    ],
    sources,
  };
}

export const comparePlaces = defineTool({
  name: "compare_places",
  description:
    "Compare two to six places on one measure in the same fiscal year, in dollars or per resident. Code computes the differences and percentages; figures from different years are never compared.",
  prompt:
    "To compare two to six places on one measure in the same fiscal year, in dollars or per resident, call compare_places.",
  input,
  step: () => "Compared places",
  run,
});
