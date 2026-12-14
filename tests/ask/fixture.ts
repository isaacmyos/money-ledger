// A small made-up place for Ask AI's unit tests, so they don't depend on the data files.
import type { AskData, AskPlace } from "../../site/ask/facts.ts";
import { memoryFacts } from "../../site/ask/handler.ts";

const year = (y: number, spending: number, revenue: number, population: number | null) => ({
  year: y,
  spending,
  revenue,
  debt: 4_000_000_000,
  population,
  byFunction: { police: 900_000_000, k12_education: 5_000_000_000, other: "not reported" as const },
  bySource: { sales_tax: 3_000_000_000, federal_aid: 2_500_000_000 },
});

export const TESTLAND: AskPlace = {
  id: "99",
  name: "Testland",
  kind: "state",
  slug: "tl",
  state: null,
  code: "TL",
  href: "/tl/",
  fiscalYearStart: 7,
  scopes: [
    {
      scope: "state_government",
      label: "State government",
      pages: {
        overview: "/tl/",
        spending: "/tl/spending/",
        revenue: "/tl/revenue/",
        debt: "/tl/debt/",
        sources: "/tl/sources/",
      },
      basis: "census_general",
      debtKind: "gross outstanding",
      labels: {
        police: "Police",
        k12_education: "K–12 schools",
        sales_tax: "Sales tax",
        federal_aid: "Federal aid",
      },
      years: [
        year(2022, 10_000_000_000, 11_000_000_000, 2_000_000),
        year(2023, 12_345_678_901, 12_000_000_000, 2_010_000),
      ],
      notes: ["Census general revenue and general expenditure."],
    },
  ],
  prices: { "2022": 1.05, "2023": 1 },
  budget: null,
  checkbook: null,
  federalMoney: null,
  gaps: [
    {
      dataset: "checkbook",
      reason: "Not published as a downloadable file",
      text: "Testland publishes its payments only as a search, one at a time.",
      links: [{ label: "Testland checkbook search", href: "https://example.gov/checkbook" }],
      checked: "December 12, 2026",
    },
  ],
  gapPages: { checkbook: "/tl/agencies/", budget: "/tl/budget/" },
  sourcesPage: "/tl/sources/",
};

export const DATA: AskData = {
  index: [{ id: "99", name: "Testland", kind: "state", slug: "tl", state: null, code: "TL" }],
  places: [TESTLAND],
  updated: "December 12, 2026",
};

export const facts = memoryFacts(DATA);
