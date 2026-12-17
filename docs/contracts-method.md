# Contracts and purchasing: method

The Contracts page under a place's Payees tab (`/<place>/agencies/contracts/`) shows what a state or city government agreed to buy and from whom, from the place's own published contract or purchasing data: by year, with the count, the total value, every agency, the largest vendors and the procurement method or type. This is gap 11 of `docs/parity-mn.md`.

**Contract values are not payments.** Most sources hold what a contract allows over its whole life (a ceiling, often called a not-to-exceed or maximum amount) or what was awarded; purchasing data holds amounts ordered or committed. None of them is money paid. The page, the Payees tab's line, the agency pages and Ask AI all say so, and nothing on the site adds a contract figure to a checkbook figure, or one place's datasets to each other.

## The file

`data/contracts/<place id>.json`, one per place whose data is built, validated by `schema/contracts.ts` and written by `pipeline/contracts/run.ts`. Each place has one or more datasets; each dataset carries, in its publisher's words:

| Field | Holds |
| --- | --- |
| `record` | What a row is: `contracts`, `purchase_orders` or `purchasing` |
| `basis`, `yearKind`, `yearDefinition` | Which year a row counts in: the year it was awarded or approved (`awarded`), the year its term starts (`started`), the year purchasing was committed (`committed`), or one list of contracts open on the data's date (`active`, a single period named "Active on <date>"); calendar or fiscal years |
| `value`, `valueDefinition` | What the amount is: a `ceiling`, an `award` or a `committed` amount, and the source's own definition |
| `coverage` | What the dataset includes and leaves out |
| `agencyField`, `methodField` | The source's field names for the agency and for the method or type; null where the source has none |
| `asOf` | When the publisher last changed the data (the portal's own date) |
| `periods` | Up to 12 years (or the one list): count, total, every agency, the largest 25 vendors with "every other organization" and "not named" lines, and up to 12 methods with "every other" |
| `notes` | Anything a reader should know, including rows the periods leave out (before the 12 years, dated after the data's own date, or undated), with their count and amount |

Every list adds up to its year's total to the dollar, and its counts to the year's count (the schema refuses a file that doesn't). Amounts are summed in integer cents and rounded once per line; the rounding difference goes to the largest line.

## Privacy

Vendors are named only when the name reads as an organization to the checkbook layer's detector (`classifyName` in `pipeline/checkbooks/lib/person.ts`: a legal form or an institutional word). Sole proprietors whose names read as people, names the detector can't confirm, and rows with no vendor are one line, "Not named", with its count. `tests/contracts/data.test.ts` checks that every named vendor in every file reads as an organization. Contact names that some sources carry (New York City's award notices name the agency staff) are never read.

## How each source is read

All downloads go through the shared helpers (`pipeline/lib/download.ts`'s `fetchRaw`: the robots.txt guard with groups naming Claude's agents, the honest User-Agent, sha256 in `data/raw-manifests/contracts.json`, `--offline` from `data/raw/contracts/`). Sums are made on the publisher's server where it can, and checked against the publisher's own totals by year: counts exactly, money to the dollar, or the run stops (`checkTotals` in `pipeline/contracts/lib/build.ts`).

- **Socrata** (`pipeline/contracts/lib/socrata.ts`): one SoQL query summed by year (and month, for a fiscal year counted from a date), agency, vendor and method, and a second by year alone; the dataset's metadata gives its last change. Where the groups by all four would be too many, the methods come from a query of their own (New Jersey), whose years must equal the main query's within a dollar.
- **CKAN** (Boston): two `datastore_search_sql` queries, grouped and by year.
- **ArcGIS** (Detroit): every row of the layer in pages of 2,000, which must add up to the layer's own count, checked against a statistics query's count and sum.

## The places built

| Place | Dataset | Year a row counts in | Amount | Years shown | As of |
| --- | --- | --- | --- | --- | --- |
| New Jersey | YourMoney Agency Purchasing (`ubnu-tqu7`), Division of Purchase and Property | State fiscal year, from the publisher's year-end (June 30) figures | Purchasing: spent, obligated under an order or contract, and set aside for imminent purchases | FY2016–FY2026 (FY2026 marked not final: its year-end figures are less than half of FY2025's, and the publisher says summary figures change until purchases are finalized) | September 3, 2026 |
| Oregon | Purchases and Contracts Published in OregonBuys (`qyug-f2km`), Department of Administrative Services | State fiscal year of the date the record was published in OregonBuys | The purchase document's total (quantity times unit cost), as the publisher's column notes define it for every record type but master blanket contracts; master blankets, whose not-to-exceed limits would count the same spending again, are left out | FY2023–FY2027 (OregonBuys began reporting in July 2022; fiscal 2023 holds far fewer records than later years) | December 4, 2026 |
| Chicago | Contracts (`rsxa-ify5`), Department of Procurement Services | Calendar year of the approval date (the City's fiscal year) | The award amount: a new contract's award, or a modification's change (negative when scope is cut); blanket contracts that depend on orders carry $0 | 2015–2026 | December 16, 2026 |
| San Francisco | Supplier Contracts (`cqi5-hm2d`), Controller's Office | Fiscal year (July to June) of the term start date | The agreed (not-to-exceed) amount; prime contractors' rows only, since subcontractors' rows repeat parts of the same contract | FY2018–FY2027 (contracts started earlier were loaded with only their remaining authority, so they are left out) | December 14, 2026 |
| Boston | City of Boston Contract Awards, Procurement | Fiscal year of the contract begin date, the dataset's own field | The award value: the most a supplier can be paid over the contract's life | FY2019–FY2027 | November 13, 2026 |
| Detroit | OCP Procurement Agreements, Office of Contracting and Procurement | One list: every contract open on the data's date (closed contracts leave the dataset) | The contract amount as recorded, for initial and amended contracts; the dataset doesn't say whether it is a ceiling. The purchase orders in the same dataset, which pay for work under the contracts, are left out | Open on December 17, 2026 | December 17, 2026 |

Detroit's dataset has no department field, so its page shows no agencies.

## The candidates, triaged December 17, 2026

`pipeline/contracts/triage.ts` holds the full record for each of the 24 places the inventory lists with machine-readable contracts (robots.txt, terms, format, fields, years, last change, verdict); `npx tsx pipeline/contracts/record.ts` writes it into each place's inventory item (`contracts.notes`, and `blocked` where refused) and, for readers, into `data/gaps.json` (dataset `contracts`). Terms are classed as in `docs/data-terms.md`; class-B terms (those that bind by use with an indemnity) are used only where the site's owner accepted them (December 14 and 15, 2026).

| Place | Verdict | Why |
| --- | --- | --- |
| New Jersey, Oregon, Chicago, San Francisco, Boston, Detroit | Built | Above |
| San Diego | Held | The data portal's Terms of Use say downloading or using the data is acceptance of an agreement with the City (warranty exclusion, limitation of liability, indemnity). data.sandiego.gov isn't among the hosts the owner accepted (`docs/data-terms.md` lists www.sandiego.gov). The CSV was read once during triage, before the terms were; the scratch copy was deleted and nothing was built from it. The owner's call |
| Vermont | Refused | Spotlight's robots.txt disallows ClaudeBot, Claude-Web and anthropic-ai from the whole site; the open data copies stop in 2017 and 2023 and name vendors by number |
| Wisconsin | Refused | openbook.wi.gov's robots.txt disallows every path |
| District of Columbia | Not usable | Each version and option year of a contract is a row repeating the full amount (up to 504 rows for one contract), and supply-schedule and IDIQ awards carry $10 billion ceilings each (FY2019 sums to $76.8 billion) |
| New York City | Not usable | City Record award notices with typed amounts that include $96.1 trillion (2021), $857 billion (2024) and $101 billion (2012); NYC Open Data's terms can't be read (Akamai). The contract register is Checkbook NYC, a search |
| Delaware | Not usable | The contract lists carry no dollar values; the spend datasets are payments under statewide contracts |
| Las Vegas | Not usable | No contract value field |
| Kansas City | Not usable | Not updated since November 2023, and no description of what its dates and amounts mean |
| Mesa | Not usable | Purchases with departments and amounts, but no vendor names |
| Sacramento, Louisiana, Washington, Philadelphia, Austin, Baltimore, Providence | Allowed, not built yet | Each needs a decision about its rows first: Sacramento's department field is mostly the City Clerk; Louisiana's Total Amount is defined in the Office of State Procurement's annual report (PDF); Washington's yearly lists overlap, change columns and keep amendments as rows; Philadelphia's quarterly files can't be listed without the GitHub API; Austin's rows repeat a contract's limit per vendor; Baltimore's is a 2025 list of blanket contracts; Providence's are purchase-order lines with no department |
| Houston, Burlington | Not built | Houston: one file from 2023 on a portal whose terms can't be read. Burlington: 23 threshold purchases |

For the 24 other places whose inventory found contracts published only through a search, on web pages or in PDFs, `record.ts` writes a `search_only` entry with the official page.

## The page, the Payees tab, agency pages, search and Ask

- **Page** (`site/pages/contracts.ts`): per dataset, a heading, the publisher and as-of date in words, what it covers, and what its amounts are; then four tables, two to a row on a desktop: by year (count and value, the year in progress marked), the largest vendors in the lead year (the latest complete one), the agencies, and the methods or types. The dataset's notes follow. The page head says contract values are not payments.
- **Vendors link to payee pages** only when the place's payee ledger has a page for a payee whose name is the same after the ledger's own normalization (`nameKey`: case, punctuation and spacing): the rule the Grants page uses (`payeeHrefs` in `site/pages/grants.ts`). Nothing is fuzzy-matched.
- **Agencies** link to their agency page, and agency pages show their contracts by year (`site/pages/contracts-data.ts`), when the contracts agency name's key equals one of the agency's keys under the crosswalk's own normalization and no other agency has that key: the same exact rule the agency pages use for subrecipients' pass-through names. Chicago joins 33 agencies, Boston 57, Oregon 43 and New Jersey 16; San Francisco's department names carry a code prefix ("ADM GSA - City Administrator") that the crosswalk's names don't, so none joins.
- **Payees tab**: one line, under the heading where the place has a checkbook and in "What this site shows instead" where it doesn't. It links to the page, or gives the reason from `data/gaps.json` with the official page; a place with neither says nothing.
- **Search**: the place's index (`site/pages/place-search.ts`) has a "Contracts" (or "Purchasing") row.
- **Ask AI**: `get_contracts` (`site/ask/contracts-tool.ts`, facts in `site/ask/contracts-facts.ts`) reads the same file: each dataset's definitions, years and, for the lead or asked year, the largest vendors, agencies and methods; where there's none, the reason from `data/gaps.json`. Its summary says never to add contract values to payments.

## Sizes

| Item | Size |
| --- | --- |
| `data/contracts/` (6 files, committed) | 416 KB |
| `data/sources/contracts.json`, `data/raw-manifests/contracts.json` | 9 KB, 11 KB |
| `data/raw/contracts/` (not committed) | 29 MB |
| `dist/`: 6 Contracts pages, and the agency-page cards | See the commit that added the pages |

## Commands

```sh
NODE_USE_ENV_PROXY=1 npx tsx pipeline/contracts/run.ts      # every built place; reuses the cache
npx tsx pipeline/contracts/run.ts --offline                 # from the cache only
npx tsx pipeline/contracts/run.ts --place 1714000           # one place (keeps the other receipts)
npx tsx pipeline/contracts/record.ts                        # the triage into the inventory and data/gaps.json
npx tsx pipeline/contracts/record.ts --check                # fail if either is out of step
npx vitest run tests/contracts tests/site/contracts.test.ts
```
