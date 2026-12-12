// /places/: every state and city, filtered as the reader types. The site header's search sends
// readers here (?q=), and a search that matches exactly one place goes straight to it.
import { page } from "../ui/components/frame.ts";
import { linkList, pageIntro, searchField, section } from "../ui/components/layout.ts";
import { emptyState } from "../ui/components/notices.ts";
import { money } from "../ui/format.ts";
import { cities, states, type SiteData } from "./data.ts";
import { headline } from "./place.ts";

export function renderPlaces(data: SiteData): string {
  const stateFiles = states(data);
  const byId = new Map(stateFiles.map((s) => [s.place.id, s.place.name]));
  const items = [
    { label: "Federal government", href: "/federal/", meta: "United States" },
    ...stateFiles.map((s) => {
      const lead = headline(s, "state_and_local");
      return {
        label: s.place.name,
        href: `/${s.place.slug}/`,
        meta:
          lead?.perResident == null ? "State" : `State · ${money(lead.perResident)} per resident`,
      };
    }),
    ...cities(data).map((c) => ({
      label: `${c.place.name}, ${byId.get(c.place.stateId ?? "") ?? ""}`,
      href: `/${c.place.slug}/`,
      meta: "City",
    })),
  ].sort((a, b) => (a.label < b.label ? -1 : a.label > b.label ? 1 : 0));
  const hasCities = cities(data).length > 0;
  const body = `${pageIntro({
    context: "Places",
    title: hasCities ? "Every state and city" : "Every state",
    lede: hasCities
      ? "The federal government, all 50 states and DC, and the largest city in each state plus every city of 500,000 people or more."
      : "The federal government, all 50 states and DC.",
  })}
${searchField({ id: "places-search", label: "Search", placeholder: hasCities ? "Type a state or city" : "Type a state", action: "/places/", filters: "places" })}
<p class="sr" id="places-status" aria-live="polite"></p>
<noscript><p class="block-note">Search filters this list when JavaScript is on. Without it, every place is listed below, in name order.</p></noscript>
${section({
  id: "list",
  title: "All places",
  intro: "State figures are state and local spending per resident in the latest year.",
  body: `${linkList({ items, id: "places", dense: true, label: "All places" })}<div id="places-empty" hidden>${emptyState({ title: "No place by that name", body: "Check the spelling, or try the state's full name. Cities with fewer than 500,000 people are included only when they are their state's largest.", level: 3 })}</div>`,
})}`;
  return page({
    title: "Places",
    description: "Every state and city on the site, with spending per resident.",
    body,
    current: "places",
  });
}
