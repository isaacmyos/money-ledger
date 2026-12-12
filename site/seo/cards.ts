// Which link-preview card each page gets: the place's name and its spending per resident for the
// latest year, formatted by the one shared formatter. Pages without a card of their own (compare,
// methods...) share the home card.
import type { PlaceFile, PlaceKind, Scope } from "../../schema/types.ts";
import { placeLabel, type SiteData } from "../pages/data.ts";
import { headline } from "../pages/place.ts";
import { transparencyOf } from "../pages/transparency-data.ts";
import { SITE_NAME } from "../ui/components/frame.ts";
import { money } from "../ui/format.ts";
import type { Card } from "./image.ts";

const SCOPE_FOR: Record<PlaceKind, Scope> = {
  federal: "federal",
  state: "state_and_local",
  city: "city_government",
};

const SCOPE_WORDS: Record<PlaceKind, string> = {
  federal: "Federal spending per resident",
  state: "State and local spending per resident",
  city: "City government spending per resident",
};

export interface PageCard {
  /** File name in dist/og/, without the extension. */
  key: string;
  card: Card;
}

/** A city's card names its state too ("Anchorage, Alaska"): a preview is seen out of context. */
function placeCard(data: SiteData, file: PlaceFile): PageCard {
  const lead = headline(file, SCOPE_FOR[file.place.kind]);
  const words = SCOPE_WORDS[file.place.kind];
  const figure = lead?.perResident == null ? null : money(lead.perResident);
  return {
    key: file.place.slug.replace(/\//g, "-"),
    card: {
      title: placeLabel(data, file),
      figure,
      caption:
        lead === null || figure === null
          ? `${words}: not reported`
          : `${words}, fiscal ${lead.year}`,
    },
  };
}

/** Every distinct card on the site, and which one each page path uses. */
export function cardsFor(data: SiteData, paths: readonly string[]): Map<string, PageCard> {
  const bySlug = new Map(data.places.map((f) => [f.place.slug, placeCard(data, f)]));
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
