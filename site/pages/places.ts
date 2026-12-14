// /places/: every state and city, filtered as the reader types. The site header's search sends
// readers here (?q=), and a search that matches exactly one place goes straight to it.
import { page } from "../ui/components/frame.ts";
import { card, grid, pageHead, stack } from "../ui/components/kit.ts";
import { linkList, searchField } from "../ui/components/layout.ts";
import { emptyState } from "../ui/components/notices.ts";
import { rankList, type RankRow } from "../ui/components/rank-list.ts";
import type { PlaceFile, Scope } from "../../schema/types.ts";
import { fiscalYear, money } from "../ui/format.ts";
import { cities, states, type SiteData } from "./data.ts";
import { headline } from "./place.ts";

/** The year most rows share, said once in the heading; a row in another year says its own. */
function commonYear(files: readonly PlaceFile[], scope: Scope): number | null {
  const counts = new Map<number, number>();
  for (const f of files) {
    const y = headline(f, scope)?.year;
    if (y !== undefined) counts.set(y, (counts.get(y) ?? 0) + 1);
  }
  return [...counts].sort((a, b) => b[1] - a[1] || b[0] - a[0])[0]?.[0] ?? null;
}

/** A place's row: spending per resident in its latest year, flagged when estimated. */
function rowOf(file: PlaceFile, scope: Scope, year: number | null, state?: string): RankRow {
  const lead = headline(file, scope);
  const per = lead?.perResident ?? null;
  const notes = [
    state,
    lead !== null && lead.year !== year ? fiscalYear(lead.year, file.place.fiscalYear) : undefined,
    lead?.estimated === true
      ? "Census estimate"
      : lead?.understated === true
        ? "as Census counts it"
        : undefined,
  ].filter((n): n is string => n !== undefined);
  return {
    name: file.place.name,
    href: `/${file.place.slug}/`,
    value: per,
    text: per === null ? "Not reported" : money(per),
    sub: notes.length === 0 ? undefined : notes.join(" · "),
    fips: file.place.kind === "state" ? file.place.id : undefined,
    // A city and a state at once: compared with states it would set every bar's scale.
    outlier: file.place.kind === "state" && file.place.id === "11",
  };
}

const yearWords = (y: number | null): string => (y === null ? "the latest year" : `fiscal ${y}`);

export function renderPlaces(data: SiteData): string {
  const stateFiles = states(data);
  const cityFiles = cities(data);
  const hasCities = cityFiles.length > 0;
  const stateYear = commonYear(stateFiles, "state_and_local");
  const cityYear = commonYear(cityFiles, "city_government");
  const nameOf = new Map(stateFiles.map((s) => [s.place.id, s.place.name]));
  const stateList = rankList({
    id: "places",
    label: `States, state and local spending per resident, ${yearWords(stateYear)}`,
    nameLabel: "State",
    valueLabel: "Per resident",
    rows: stateFiles.map((s) => rowOf(s, "state_and_local", stateYear)),
    outlierNote:
      "The District of Columbia is a city and a state at once, so it sits apart; the bars are scaled to the highest state.",
  });
  const cityList = rankList({
    id: "places-cities",
    label: `Cities, city government spending per resident, ${yearWords(cityYear)}`,
    nameLabel: "City",
    valueLabel: "Per resident",
    rows: cityFiles.map((c) =>
      rowOf(c, "city_government", cityYear, nameOf.get(c.place.stateId ?? "")),
    ),
  });
  const body = `${pageHead({
    above: `<p class="eyebrow"><span class="dot" aria-hidden="true"></span>Places</p>`,
    title: hasCities ? "Every state and city" : "Every state",
    sub: hasCities
      ? "The federal government, all 50 states and DC, and the largest city in each state plus every city of 500,000 people or more."
      : "The federal government, all 50 states and DC.",
  })}
${searchField({ id: "places-search", label: "Search", placeholder: hasCities ? "Type a state or city" : "Type a state", action: "/places/", filters: "places places-cities" })}
<p class="sr" id="places-status" aria-live="polite"></p>
<noscript><p class="block-note">Search filters these lists when JavaScript is on. Without it, every place is listed below.</p></noscript>
${stack(
  linkList({
    items: [
      {
        label: "Federal government",
        href: "/federal/",
        meta: "What it took in and spent, the deficit, debt and money to states",
      },
    ],
  }),
  grid(
    2,
    card({
      id: "states",
      title: `States, ${yearWords(stateYear)}`,
      cap: "State and local governments together, spending per resident.",
      body: stateList,
    }),
    hasCities
      ? card({
          id: "cities",
          title: `Cities, ${yearWords(cityYear)}`,
          cap: "City governments only, spending per resident.",
          body: cityList,
        })
      : "",
  ),
  `<div id="places-empty" hidden>${emptyState({ title: "No place by that name", body: "Check the spelling, or try the state's full name. Cities with fewer than 500,000 people are included only when they are their state's largest.", level: 3 })}</div>`,
)}`;
  return page({
    title: "Places",
    description: "Every state and city on the site, with spending per resident.",
    body,
    current: "places",
  });
}
