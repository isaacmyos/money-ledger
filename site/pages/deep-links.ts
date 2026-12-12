// Places with an in-depth sister site, by place id: the state or city page shows a "Go deeper"
// card for each. Adding a place is one entry here.
export interface DeepLink {
  /** The site's name, as its link reads. */
  name: string;
  href: string;
  /** One line on what is there that this site doesn't have. */
  line: string;
}

export const DEEP_LINKS: Readonly<Record<string, DeepLink>> = {
  // Minnesota
  "27": {
    name: "Minnesota Money Ledger",
    href: "https://minnesota-money-ledger.vercel.app/",
    line: "The state budget in detail, with Ask AI and Closer look.",
  },
  // Minneapolis
  "2743000": {
    name: "Minneapolis Money Ledger",
    href: "https://minneapolis-money-ledger.vercel.app/",
    line: "The city budget in detail, with the 2027 budget proposals.",
  },
};

export function deepLinkFor(placeId: string): DeepLink | undefined {
  return DEEP_LINKS[placeId];
}
