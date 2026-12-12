// Places with an in-depth sister site, by place id: the state or city page shows a "Go deeper"
// card for each. Adding a place is one entry here.
export interface DeepLink {
  /** The site's name, as its link reads. */
  name: string;
  href: string;
  /** One line on what is there that this site doesn't have, and why its figures differ. */
  line: string;
  /** The line on the place's audit-findings page, when the sister site covers audits. */
  findings?: string;
  /** The line on the place's transparency page, when the sister site covers payments. */
  transparency?: string;
}

export const DEEP_LINKS: Readonly<Record<string, DeepLink>> = {
  // Minnesota
  "27": {
    name: "Minnesota Money Ledger",
    href: "https://minnesota-money-ledger.vercel.app/",
    line: "Minnesota's budget, payments, agencies and grants in detail, with Ask the ledger. Its totals come from the state's own accounts, so they differ from Census's figures here.",
    findings:
      "The state's audits in detail, including the Office of the Legislative Auditor's reports on state agencies.",
    transparency: "Search every state payment and payee, from the state's own accounts.",
  },
  // Minneapolis
  "2743000": {
    name: "Minneapolis Money Ledger",
    href: "https://minneapolis-money-ledger.vercel.app/",
    line: "The city budget in detail, with the 2027 budget proposals. Its figures come from the City's own budget and audited reports, so totals and per-resident amounts differ from Census's here.",
  },
};

export function deepLinkFor(placeId: string): DeepLink | undefined {
  return DEEP_LINKS[placeId];
}
