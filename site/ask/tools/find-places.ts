// find_places: which places the site covers, by name, or a state's cities.
import { z } from "zod";
import { norm, placeLabel, resolvePlace } from "../places.ts";
import { clip, defineTool, text, type Facts, type ToolOutput } from "./define.ts";

const input = { query: text() };
type Input = z.output<z.ZodObject<typeof input>>;

function run(facts: Facts, input: Input): ToolOutput {
  const q = input.query;
  const found = resolvePlace(facts, q);
  const n = norm(q);
  const matches =
    "place" in found
      ? [found.place]
      : facts.index.filter(
          (p) => n.length >= 2 && (norm(p.name).includes(n) || norm(p.state ?? "") === n),
        );
  const list = matches.slice(0, 12).map((p) => ({
    name: placeLabel(p),
    kind: p.kind,
    state: p.state,
    page: `/${p.slug}/`,
  }));
  return {
    matches: list,
    coverage: "The federal government, all 50 states and DC, and about 65 large cities.",
    summary:
      list.length === 0
        ? [`No place on this site matches "${q}".`]
        : [`Places matching "${q}": ${list.map((p) => p.name).join(", ")}.`],
    sources: list.slice(0, 3).map((p) => ({ label: p.name, href: p.page })),
  };
}

export const findPlaces = defineTool({
  name: "find_places",
  description: "Find which places the site covers by name, or list a state's cities.",
  prompt: "To find which places the site covers, or list a state's cities, call find_places.",
  input,
  step: ({ query }) => `Searched places for “${clip(query, 30)}”`,
  run,
});
