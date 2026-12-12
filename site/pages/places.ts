// /places/: every state and city, filtered as the reader types. The site header's search sends
// readers here (?q=), and a search that matches exactly one place goes straight to it.
import { page } from "../ui/components/frame.ts";
import { areaCard, card, grid, linkCard, pageHead, stack } from "../ui/components/kit.ts";
import { searchField } from "../ui/components/layout.ts";
import { emptyState } from "../ui/components/notices.ts";
import type { PlaceFile, Scope } from "../../schema/types.ts";
import { fiscalYear, money } from "../ui/format.ts";
import { esc } from "../ui/html.ts";
import { cities, states, type SiteData } from "./data.ts";
import { headline } from "./place.ts";

/** An area card's figure: spending per resident in its latest year, flagged when estimated. */
function cardOf(file: PlaceFile, scope: Scope, max: number, sub: string): string {
  const lead = headline(file, scope);
  const per = lead?.perResident ?? null;
  return areaCard({
    href: `/${file.place.slug}/`,
    name: file.place.name,
    sub:
      per === null || lead === null
        ? `${sub} · not reported`
        : `${money(per)} per resident · ${fiscalYear(lead.year, file.place.fiscalYear)}${lead.estimated ? " (Census estimate)" : lead.understated ? " (as Census counts it)" : ""}`,
    bar: per === null || max <= 0 ? null : per / max,
  });
}

export function renderPlaces(data: SiteData): string {
  const stateFiles = states(data);
  const cityFiles = cities(data);
  const hasCities = cityFiles.length > 0;
  const maxOf = (files: PlaceFile[], scope: Scope) =>
    Math.max(0, ...files.map((f) => headline(f, scope)?.perResident ?? 0));
  const stateMax = maxOf(stateFiles, "state_and_local");
  const cityMax = maxOf(cityFiles, "city_government");
  const stateCards = stateFiles.map((s) => cardOf(s, "state_and_local", stateMax, "State"));
  // Cities grouped by state, in state order, each named with its state for the filter.
  const byState = stateFiles
    .map((s) => ({ s, list: cityFiles.filter((c) => c.place.stateId === s.place.id) }))
    .filter((g) => g.list.length > 0);
  const cityCards = byState.flatMap((g) =>
    g.list.map((c) =>
      cardOf(c, "city_government", cityMax, `City · ${g.s.place.name}`).replace(
        `<span class="kid-name">${esc(c.place.name)}</span>`,
        `<span class="kid-name">${esc(c.place.name)}</span><span class="kid-sub kid-state">${esc(g.s.place.name)}</span>`,
      ),
    ),
  );
  const body = `${pageHead({
    above: `<p class="eyebrow"><span class="dot" aria-hidden="true"></span>Places</p>`,
    title: hasCities ? "Every state and city" : "Every state",
    sub: hasCities
      ? "The federal government, all 50 states and DC, and the largest city in each state plus every city of 500,000 people or more."
      : "The federal government, all 50 states and DC.",
  })}
${searchField({ id: "places-search", label: "Search", placeholder: hasCities ? "Type a state or city" : "Type a state", action: "/places/", filters: "places places-cities" })}
<p class="sr" id="places-status" aria-live="polite"></p>
<noscript><p class="block-note">Search filters these cards when JavaScript is on. Without it, every place is listed below.</p></noscript>
${stack(
  grid(
    3,
    linkCard({
      href: "/federal/",
      eyebrow: "United States",
      big: "Federal government",
      text: "What it took in and spent, the deficit, debt and money to states",
    }),
  ),
  card({
    id: "states",
    title: "States",
    cap: "State and local governments together, per resident, in the latest year. The bar is scaled to the highest state.",
    body: `<ul class="kids" id="places" aria-label="States">${stateCards.map((c) => `<li>${c}</li>`).join("")}</ul>`,
  }),
  hasCities
    ? card({
        id: "cities",
        title: "Cities",
        cap: "City governments only, per resident, in the latest year, grouped by state. The bar is scaled to the highest city.",
        body: `<ul class="kids" id="places-cities" aria-label="Cities">${cityCards.map((c) => `<li>${c}</li>`).join("")}</ul>`,
      })
    : "",
  `<div id="places-empty" hidden>${emptyState({ title: "No place by that name", body: "Check the spelling, or try the state's full name. Cities with fewer than 500,000 people are included only when they are their state's largest.", level: 3 })}</div>`,
)}`;
  return page({
    title: "Places",
    description: "Every state and city on the site, with spending per resident.",
    body,
    current: "places",
  });
}
