// dist/404.html: the page Vercel serves for any address that isn't a page. It offers search and
// the places people look for most.
import type { SiteData } from "../pages/data.ts";
import { page } from "../ui/components/frame.ts";
import { linkList, pageIntro, searchField, section } from "../ui/components/layout.ts";

const POPULAR_STATES = 5;

export function renderNotFound(data: SiteData): string {
  const latestPopulation = (population: Record<string, number>): number => {
    const years = Object.keys(population).sort();
    const last = years.at(-1);
    return last === undefined ? 0 : (population[last] ?? 0);
  };
  const states = data.places
    .filter((f) => f.place.kind === "state")
    .sort((a, b) => latestPopulation(b.place.population) - latestPopulation(a.place.population))
    .slice(0, POPULAR_STATES)
    .map((f) => ({ label: f.place.name, href: `/${f.place.slug}/` }));
  const items = [
    { label: "Federal government", href: "/federal/" },
    ...states,
    { label: "Compare two states", href: "/compare/" },
    { label: "Transparency by state", href: "/transparency/" },
  ];
  const body = `${pageIntro({
    context: "Error 404",
    title: "That page isn't here",
    lede: "The address may be mistyped, or the page may have moved. Search for a state or city, or start from a place below.",
  })}
${searchField({ id: "nf-search", label: "Search states and cities", placeholder: "Type a state or city", action: "/places/" })}
${section({ id: "popular", title: "Popular places", body: linkList({ items, label: "Popular places" }) })}`;
  return page({
    title: "Page not found",
    description:
      "This page doesn't exist. Search for a state or city, or start from a popular place.",
    body,
  });
}
