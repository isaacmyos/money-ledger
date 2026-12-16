// Every page on the site, by path. The build writes each one to dist/<path>/index.html.
import type { IndexEntry } from "../../schema/types.ts";
import { compareData } from "./compare-data.ts";
import { renderCompare } from "./compare.ts";
import type { SiteData } from "./data.ts";
import { renderFederalPages } from "./federal.ts";
import { findingsNationalPage } from "./findings-national.ts";
import { findingsPages } from "./findings-place.ts";
import { renderHome } from "./home.ts";
import { renderInfoPages } from "./info.ts";
import { renderPlace, type RenderedPage } from "./place.ts";
import { renderPlaces } from "./places.ts";
import { localDataFiles } from "./local.ts";
import { payeeDataFiles } from "./payees.ts";
import { searchIndex } from "./search-data.ts";
import { placeSearchFiles } from "./place-search.ts";

export type { RenderedPage };

export function renderSite(data: SiteData, index: readonly IndexEntry[]): RenderedPage[] {
  return sitePageGroups(data, index).flatMap((group) => group());
}

/**
 * The site's pages in groups, each rendered when called: the home page, each place with all its
 * tabs, the federal pages and so on, in renderSite's order. Rendering a group at a time lets a
 * caller write pages out without holding all of them (tests/site/site-pages.ts).
 */
export function sitePageGroups(
  data: SiteData,
  index: readonly IndexEntry[],
): (() => RenderedPage[])[] {
  return [
    () => [
      { path: "", html: renderHome(data, index) },
      { path: "places", html: renderPlaces(data) },
    ],
    ...data.places.filter((f) => f.place.kind !== "federal").map((f) => () => renderPlace(data, f)),
    () => (data.federal.summary === null ? [] : renderFederalPages(data)),
    () => renderCompare(data),
    () => [...findingsPages(data), ...findingsNationalPage(data)],
    () => renderInfoPages(data),
  ];
}

/** Files that aren't pages: the compare tool's data and the header search's index. */
export function extraFiles(data: SiteData): { path: string; body: string }[] {
  return [
    { path: "compare/data.json", body: JSON.stringify(compareData(data)) },
    { path: "data/search.json", body: JSON.stringify(searchIndex(data)) },
    // Each state's and city's own search index, read by the header's search on its pages.
    ...placeSearchFiles(data),
    // Each place's own file, linked from its Sources tab ("Download this place's data").
    ...data.places.map((f) => ({
      path: `data/places/${f.place.id}.json`,
      body: JSON.stringify(f),
    })),
    // The table of every payee reads these (pages/payees.ts, payees-client.ts).
    ...payeeDataFiles(data),
    // The table of every local government reads these (pages/local.ts, local-client.ts).
    ...localDataFiles(data),
  ];
}
