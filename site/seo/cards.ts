// Which link-preview card each page gets: the place's name and its spending per resident for the
// latest year, formatted by the one shared formatter. Pages without a card of their own (compare,
// methods...) share the home card.
import type { PlaceFile, Scope } from "../../schema/types.ts";
import { placeLabel, type SiteData } from "../pages/data.ts";
import { headline, scopePath, scopesOf } from "../pages/place.ts";
import { transparencyOf } from "../pages/transparency-data.ts";
import { SITE_NAME } from "../ui/components/frame.ts";
import { money } from "../ui/format.ts";
import type { Card } from "./image.ts";

const SCOPE_WORDS: Record<Scope, string> = {
  federal: "Federal spending per resident",
  state_government: "State government spending per resident",
  state_and_local: "State and local spending per resident",
  city_government: "City government spending per resident",
};

export interface PageCard {
  /** File name in dist/og/, without the extension. */
  key: string;
  card: Card;
}

/**
 * One card per scope, with the figure its own page leads with: Minnesota's main page leads with
 * the state government, so its card does too (review M3). A city's card names its state too
 * ("Anchorage, Alaska"): a preview is seen out of context.
 */
function placeCard(data: SiteData, file: PlaceFile, scope: Scope): PageCard {
  const lead = headline(file, scope);
  const words = SCOPE_WORDS[scope];
  const figure = lead?.perResident == null ? null : money(lead.perResident);
  const main = file.place.kind === "federal" || scopesOf(file)[0] === scope;
  return {
    key: `${file.place.slug.replace(/\//g, "-")}${main ? "" : `-${scope.replace(/_/g, "-")}`}`,
    card: {
      title: placeLabel(data, file),
      figure,
      caption:
        lead === null || figure === null
          ? `${words}: not reported`
          : `${words}, fiscal ${lead.year}${lead.estimated ? ", mostly Census's estimate" : lead.understated ? ", Census's count, known to be low" : ""}`,
    },
  };
}

/** Every distinct card on the site, and which one each page path uses. */
export function cardsFor(data: SiteData, paths: readonly string[]): Map<string, PageCard> {
  const bySlug = new Map(
    data.places.flatMap((f) =>
      (f.place.kind === "federal" ? (["federal"] as const) : scopesOf(f)).map((scope) => [
        f.place.kind === "federal" ? f.place.slug : scopePath(f, scope),
        placeCard(data, f, scope),
      ]),
    ),
  );
  const federal = data.places.find((f) => f.place.kind === "federal");
  const lead = federal === undefined ? null : headline(federal, "federal");
  const home: PageCard = {
    key: "home",
    card: {
      title: SITE_NAME,
      figure: lead?.perResident == null ? null : money(lead.perResident),
      caption:
        lead === null
          ? "Where public money comes from and where it goes"
          : `Federal spending per resident, fiscal ${lead.year}. Where public money comes from and where it goes.`,
    },
  };
  const t = transparencyOf(data);
  const scored = t?.scores.places.length ?? null;
  const transparency: PageCard = {
    key: "transparency",
    card: {
      title: "Transparency",
      figure: scored === null ? null : `${scored} places`,
      caption:
        t?.publishScores === true
          ? "How well each state publishes its spending, checked against its own records"
          : "What each state publishes about its money, linked to the official pages",
    },
  };
  const out = new Map<string, PageCard>();
  for (const path of paths) {
    if (path === "transparency" || path.startsWith("transparency/")) {
      out.set(path, transparency);
      continue;
    }
    // The longest slug that prefixes the path wins: "mn/minneapolis" before "mn".
    const parts = path.split("/");
    const slug =
      parts.length > 1 && bySlug.has(`${parts[0]}/${parts[1]}`)
        ? `${parts[0]}/${parts[1]}`
        : parts[0];
    out.set(path, (slug === undefined ? undefined : bySlug.get(slug)) ?? home);
  }
  return out;
}
