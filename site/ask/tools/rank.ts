// rank_places: every state, or every city on the site, ranked by one measure in one fiscal year,
// in dollars or per resident.
import { z } from "zod";
import type { AskPlace } from "../facts.ts";
import { defineTool, oneOf, whole, within, type Facts, type ToolOutput } from "./define.ts";
import { MEASURES, measureLabel, scopeFor, valueOf, valuesOf, type Pick } from "./measures.ts";
import { capitalized, dollars, fy, perResidentText } from "./words.ts";

const input = {
  kind: oneOf(["state", "city"]),
  measure: oneOf(MEASURES),
  per_resident: z.boolean().optional(),
  fiscal_year: whole().optional(),
  scope: oneOf(["state_government", "state_and_local"]).optional(),
  order: oneOf(["desc", "asc"]).optional(),
  limit: whole().optional(),
};
type Input = z.output<z.ZodObject<typeof input>>;

function run(facts: Facts, input: Input): ToolOutput {
  const { kind, measure: m } = input;
  const perRes = input.per_resident === true;
  const wantScope = input.scope ?? "state_government";
  const order = input.order ?? "desc";
  const limit = within(input.limit, 1, 15, 10);
  const all = facts.index
    .filter((e) => e.kind === kind)
    .map((e) => facts.place(e.id))
    .filter((p): p is AskPlace => p !== null);
  // Only one level of government in a ranking: DC has no state government apart from its local one.
  const federal = m.startsWith("federal");
  const places = all.filter(
    (p) => federal || kind === "city" || p.scopes.some((s) => s.scope === wantScope),
  );
  const leftOut = all.filter((p) => !places.includes(p)).map((p) => p.name);
  const series = places.map((p) => valuesOf(p, scopeFor(p, wantScope), m));
  // The year most places have as their latest, unless one is asked for.
  const latestYears = series.map((s) => Math.max(0, ...s.keys())).filter((y) => y > 0);
  const counts = new Map<number, number>();
  for (const y of latestYears) counts.set(y, (counts.get(y) ?? 0) + 1);
  const common = [...counts.entries()].sort((a, b) => b[1] - a[1] || b[0] - a[0])[0]?.[0];
  const year = within(input.fiscal_year, 1900, 2100, common ?? 0);
  const rows = series
    .map((s) => s.get(year))
    .filter((p): p is Pick => p !== undefined)
    .map((p) => ({
      place: p.place.kind === "city" ? `${p.place.name}, ${p.place.code ?? ""}` : p.place.name,
      value: valueOf(p, perRes),
      href: p.place.href,
    }))
    .filter((r): r is { place: string; value: number; href: string } => r.value !== null)
    .sort((a, b) => (order === "desc" ? b.value - a.value : a.value - b.value));
  const missing = places.length - rows.length;
  const top = rows.slice(0, limit).map((r, i) => ({ rank: i + 1, place: r.place, value: r.value }));
  const label = measureLabel(m, places[0]?.scopes[0] ?? null) + (perRes ? " per resident" : "");
  const levelWord =
    kind === "city"
      ? "city governments"
      : wantScope === "state_and_local"
        ? "states, state and local governments together"
        : "state governments";
  const fmt = (v: number) => (perRes ? perResidentText(v) : dollars(v));
  return {
    measure: label,
    compared: levelWord,
    fiscal_year: year,
    order: order === "desc" ? "largest first" : "smallest first",
    places_ranked: rows.length,
    places_without_a_figure_that_year: missing,
    left_out_other_level_of_government: leftOut,
    unit: perRes ? "dollars per resident (same year's population)" : "dollars",
    rows: top,
    summary: [
      `${capitalized(label)} among ${rows.length} ${levelWord}, ${fy(year)}, ${order === "desc" ? "largest" : "smallest"} first: ${top.map((r) => `${r.rank}. ${r.place} ${fmt(r.value)}`).join("; ")}.`,
    ],
    sources: [
      { label: "Compare places", href: "/compare/" },
      ...rows.slice(0, Math.min(3, limit)).map((r) => ({ label: r.place, href: r.href })),
    ],
  };
}

export const rankPlaces = defineTool({
  name: "rank_places",
  description:
    "Rank every state, or every city on the site, by one measure in one fiscal year, in dollars or per resident.",
  prompt:
    "To rank every state, or every city on the site, on one measure in one fiscal year, call rank_places.",
  input,
  step: ({ kind }) => `Ranked ${kind === "city" ? "cities" : "states"}`,
  run,
});
