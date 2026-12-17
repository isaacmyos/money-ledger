// why_missing: why the site has no checkbook, no budget, or (for a state) no General Fund and
// rainy-day fund balances for a place, in plain words, with the official pages to look at and
// when it was checked (data/gaps.json).
import { z } from "zod";
import type { AskPlace } from "../facts.ts";
import { findPlace } from "../places.ts";
import {
  clip,
  defineTool,
  oneOf,
  placeName,
  type Facts,
  type ToolOutput,
  type ToolResult,
} from "./define.ts";

const input = {
  place: placeName,
  dataset: oneOf(["checkbook", "budget", "fiscal_condition", "any"]).optional(),
};
type Input = z.output<z.ZodObject<typeof input>>;

/** Why the place has no checkbook or no budget, from data/gaps.json, or that none was read yet. */
export function gapResult(place: AskPlace, dataset: "checkbook" | "budget"): ToolResult {
  const gap = place.gaps.find((g) => g.dataset === dataset);
  const what = dataset === "checkbook" ? "payment records (checkbook)" : "budget";
  const page =
    place.gapPages === null
      ? place.href
      : dataset === "checkbook"
        ? place.gapPages.checkbook
        : place.gapPages.budget;
  const summary =
    gap === undefined
      ? [
          `The site doesn't have ${place.name}'s ${what} yet: it hasn't been read and checked so far.`,
        ]
      : [
          `The site has no ${what} for ${place.name}. ${gap.reason}: ${gap.text} Checked ${gap.checked}.`,
        ];
  return {
    place: place.name,
    dataset,
    available: false,
    reason: gap?.reason ?? "Not added to this site yet",
    explanation: gap?.text ?? null,
    official_pages: gap?.links ?? [],
    checked: gap?.checked ?? null,
    summary,
    sources: [
      { label: `${place.name}: ${dataset === "checkbook" ? "payees" : "budget"}`, href: page },
    ],
  };
}

function run(facts: Facts, input: Input): ToolOutput {
  const place = findPlace(facts, input.place);
  if ("error" in place) return place;
  if (place.kind === "federal")
    return { error: "The federal government has no checkbook or budget tab on this site." };
  const wanted = input.dataset ?? "any";
  const datasets = (["checkbook", "budget"] as const).filter(
    (d) => wanted === "any" || wanted === d,
  );
  const have = {
    checkbook: place.checkbook !== null,
    budget: place.budget !== null,
    federal_money: place.federalMoney !== null,
    census_finances: place.scopes.length > 0,
  };
  const results = datasets.map((d) => (have[d] ? null : gapResult(place, d)));
  const missing = results.filter((r): r is ToolResult => r !== null);
  // General Fund and rainy-day fund balances: no usable national source (docs/fiscal-method.md).
  const fiscal = place.gaps.find((g) => g.dataset === "fiscal");
  if (fiscal !== undefined && (wanted === "any" || wanted === "fiscal_condition"))
    missing.push({
      place: place.name,
      dataset: "fiscal_condition",
      available: false,
      reason: fiscal.reason,
      explanation: fiscal.text,
      official_pages: fiscal.links,
      checked: fiscal.checked,
      summary: [
        `The site has no General Fund or rainy-day fund balances for ${place.name}. ${fiscal.reason}: ${fiscal.text} Checked ${fiscal.checked}.`,
      ],
      sources: [{ label: `${place.name}: sources`, href: place.sourcesPage }],
    });
  const present = datasets.filter((d) => have[d]);
  return {
    place: place.name,
    has: have,
    missing: missing.map(({ summary: _s, sources: _l, ...rest }) => rest),
    summary: [
      ...present.map(
        (d) =>
          `The site does have ${place.name}'s ${d === "checkbook" ? "payment records" : "budget"}.`,
      ),
      ...missing.flatMap((m) => m.summary),
    ],
    sources: [
      ...missing.flatMap((m) => m.sources),
      { label: `${place.name}: sources`, href: place.sourcesPage },
    ],
  };
}

export const whyMissing = defineTool({
  name: "why_missing",
  description:
    "Why the site has no checkbook, no budget, or (for a state) no General Fund and rainy-day fund balances for a place: the reason in plain words, the official pages to look at, and when it was checked.",
  prompt:
    "For why the site has no checkbook, budget or fund balances for a place, call why_missing and give its reason.",
  input,
  step: ({ place }) => `Checked what's missing for ${clip(place)}`,
  run,
});
