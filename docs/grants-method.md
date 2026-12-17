# Grants to organizations: method

The Grants page under each place's Payees tab (`/<place>/agencies/grants/`) shows what a state or city government granted to nonprofits, businesses and other organizations, from up to three records. Each covers different money, so they are shown side by side, each labeled with what it covers and its own years, and **never added together**: a federal subaward a state passes to a nonprofit is also a payment in the state's checkbook, and a grant in a state's own grant dataset is also a checkbook payment.

This is gap 3 of `docs/parity-mn.md`.

## The file

`data/grants/<place id>.json`, one per state and city (115), validated by `schema/grants.ts` and written by `pipeline/grants/run.ts`:

| Field | Holds |
| --- | --- |
| `checkbook` | Feeder 1: `null` without a checkbook; `{ status: "no_field", reason }` when the checkbook can't separate grants by its own codes; otherwise the codes, and by fiscal year the total, the largest recipients (25) and the paying agencies (15) |
| `subawards` | Feeder 2: federal grant subawards by federal fiscal year (FY2019–FY2026), with the count of reports and the largest subrecipients (25); `null` for a city whose government couldn't be identified |
| `portals` | Feeder 3: the place's own grant-award datasets that are built, by the dataset's own year |
| `notes` | The overlap rule above |

Every recipient list adds up to its year's total: the named rows, "every other" organization or subrecipient, and one "not named" line. A subaward list's "every other" can be below zero: USAspending's sums by subrecipient can add up to a little more than its own sum for the year (feeder 2 below).

## Privacy

Only organizations are named, by the checkbook layer's rules (`docs/checkbooks-method.md`, "Privacy"):

- **Checkbook recipients** are named only when the place's payee ledger (`data/checkbooks/payees/<id>.json`) lists them, which it does only for organizations confirmed by evidence and never for a name withheld as a person in any year. Everyone else is "not named".
- **Subrecipients and grantees** in the other feeders are named only when the name reads as an organization to the same detector (`classifyName` in `pipeline/checkbooks/lib/person.ts`: a legal form or an institutional word). Persons, unconfirmed names and subawards USAspending holds without a recipient name are "not named".
- `tests/grants/data.test.ts` checks that no listed name in any file reads as a person's.

## Feeder 1: the checkbook's own grant codes (41 checkbook places)

The checkbook layer maps each source code to a shared category; "Grants to organizations" holds grants, aid and subsidies to non-government recipients. Some places fill that category by agency, program or payee rather than by a code (Maryland's payments carry no object code, so its grant-making agencies are counted there). The Grants page counts only what the source itself calls a grant:

1. **Which codes count.** A code counts when its own name in the source's code list says grant, subvention, aid to organizations or non-profits, subrecipient, contribution, donation, sponsorship, subsidy, incentive, award, delegate agency, distribution to non-governments, or state aid (`GRANT_WORDS` in `pipeline/grants/checkbook.ts`). A code whose name says aid to local governments does not. A name that prefixes a mixed class ("Grants, Benefits & Claims: Extended Coverage Losses") is judged by its detail; a grant class ("City Grant Program: Community Based Org Srvcs") by the whole name. Every code the checkbook counts as grants to organizations is listed on the page, the left-out ones with their reason (the ten largest, and a count of the rest). `tests/grants/pipeline.test.ts` pins the rule on real code names from fifteen sources.
2. **Year totals** are the checkbook file's own amounts for those codes (already reconciled to each source's totals, `docs/checkbooks-method.md`), next to the whole category and every payment that year.
3. **Recipients and agencies.** A checkbook run that maps categories row by row now passes each row's payee and agency to `assembleYear` (`CategoryInput.payee`, `.agency`). The rows mapped to grants to organizations are written beside the payee ledger, to `data/checkbooks/grants/<id>.json` (`schema/checkbook-grants.ts`, `pipeline/checkbooks/lib/grant-rows.ts`), apportioned to the category's amount to the dollar and named only by the payee ledger. Twenty runs pass payees (Austin, Baltimore, Boston, Chicago, Dallas, Delaware, Denver, Detroit, the District, Fort Worth, Houston, Kansas City, Los Angeles, Louisville, Manchester, Mesa, Phoenix, Providence, San Francisco, Vermont); they were rerun from the cache and their checkbook and payee files came out byte-identical.
   - Nine runs that sum their source by code now also sum the rows they map to grants to organizations by agency and payee (`GrantPayees` in `grant-rows.ts`: a second key while reading the rows, then one category row per agency and payee for `assembleYear`, which still sums the categories by code): Missouri, Nevada, New York, North Carolina, North Dakota, Oklahoma, Oregon, Virginia and Washington. They were rerun offline from `data/raw/checkbooks/` on December 17, 2026, and their checkbook and payee files came out byte-identical (sha256 checked against the committed files), with no change to their source receipts or raw manifests.
   - Five more were given the one query they lacked on December 17, 2026: the ledger's own groups by payee as well (agency × account × payee), asked of each publisher's documented API for the accounts the run maps to grants only, and split into the grant rows with `GrantPayees` (every grant row's payees must add up to it to the cent): Connecticut and Massachusetts (Socrata, by agency, program and account), New Jersey (Socrata, by agency, organization, program and object), Anchorage and Las Vegas (ArcGIS statistics queries, paged). Their answers are cached apart (`data/raw/checkbooks/<place>/grant-payees/`), so the checkbook's own receipts are unchanged. The five runs were rerun online (New Jersey's, Anchorage's and Las Vegas's caches were gone, so their every query was downloaded again and gave the same answers), and their checkbook files, payee ledgers and source receipts came out byte-identical (sha256 checked against the committed files).
   - Arizona and California still can't: their caches hold the sums the runs made while downloading, not the rows, and their raw files are 21.5 GB (Arizona) and 177.5 GB (California) by their manifests, more than the 20 GB free on the machine. Minnesota's source publishes no payees by category.

**Places with no grant field** (`status: "no_field"`, with the reason on the page):

| Place | Why |
| --- | --- |
| Maryland, the District of Columbia | No object or account code in the payment data; grants are counted by paying agency |
| Sacramento, New Mexico, South Dakota | No spending code at all (the checkbook's own note) |

Mesa is the edge case the rule is for: its checkbook fills the category by agency and payee under general codes ("Other Professional Services", "Cash Clearing", $10 million in FY2026), so only "Community Spirit Contributions" counts here, $9,000 to $16,000 a year. 36 of the 41 checkbook places have a grant field; 33 of them have recipients and agencies.

## Feeder 2: federal grant money passed on (every state and city)

From the subaward reports prime recipients file under the Federal Funding Accountability and Transparency Act, through USAspending's documented search API (`pipeline/grants/subawards.ts`), the same API and request cache pattern as the flows pipeline: `spending_over_time`, `spending_by_category/recipient`, `spending_by_award` and `spending_by_award_count`, each with `spending_level: "subawards"`. Grant subawards only (prime award types 02–05), by the subaward's date, federal fiscal years 2019–2026; 2026 is marked "still being reported", as on the Federal money tab.

- **States.** The API selects subawards by USAspending's recipient-type tag and by the subrecipient's location; it has no filter for the prime's identity (`recipient_search_text` matches the subrecipient, and `recipient_id` is refused for subawards). A state's figure is the subawards carrying the state-government tag (`regional_and_state_government`) to subrecipients located in the state: the API's sum by year, its count, and its sums by subrecipient. That includes a few subawards another state's agencies made to subrecipients here, and leaves out subawards the state's agencies made to subrecipients in other states. The spot check below measures it.
- **Cities.** Exact: the city government's prime grants are found by its UEIs (the city-government UEIs the flows pipeline matched, `data/flows/<id>.json`), and every subaward under them is listed one by one by prime award ID, keeping only rows whose prime UEI is the city's own.

**Incomplete by design, and said on the page:** primes report only subawards of $30,000 or more, they report them themselves, and auditors regularly find reports missing (Minnesota's own fiscal 2025 single audit, finding 2025-009: 38 of 63 sampled subawards weren't reported). Federal money only. An amount is what a subaward is for, not what was paid.

### Spot check (`npx tsx pipeline/grants/spotcheck.ts`)

For federal fiscal year 2025, every subaward the state's figure selects was listed one by one (a different endpoint from the sums) and compared with the API's own sum for the year, the sum of every subrecipient row, and the share whose prime is one of the state's own agencies (a prime UEI among the state-government grant recipients located in the state):

| State, year | API sum by year | Listed one by one | Subrecipient rows, every page | Listed with the state's own agencies as prime |
| --- | ---: | ---: | ---: | ---: |
| VT, federal 2025 | $422,969,938 | $422,969,938 (2,400 subawards) | $421,787,506 (298 rows) | $418,951,828 (99.1%) |
| MN, federal 2025 | $1,219,058,995 | $1,218,627,277 (4,264 subawards) | $1,233,098,241 (707 rows) | $1,191,791,470 (97.8%) |

- The yearly sum the page shows matches the subawards listed one by one to the dollar for Vermont and within 0.04% for Minnesota.
- USAspending's sums by subrecipient differ from its yearly sum by −0.3% and +1.2%. The page's subrecipient rows come from those sums, so the "every other subrecipient" line takes the difference, and can be below zero; the page says so when it is.
- 99.1% and 97.8% of the money has the state's own agencies as the prime; the rest is subawards other states' agencies (and a few regional bodies under the same tag) made to subrecipients in the state.

## Feeder 3: the place's own grant datasets

The candidates in `docs/parity-mn.md` (and the inventory), triaged December 16, 2026: robots.txt, terms, format.

| Place | Dataset | Verdict |
| --- | --- | --- |
| Maryland | State of Maryland Grant and Loan Data (`absk-avps`), Department of Budget and Management | **Built.** Public domain; Socrata, summed by fiscal year and grantee; rows marked "Grant" only (loans and others left out); FY2009–FY2025; payments of $50,000 or more only |
| Vermont | State of Vermont Grants Issued (`xifk-zskz`), Department of Finance and Management | **Built.** The annual report under 32 V.S.A. § 314; no license marked; awards in the year issued, in full (not payments); FY2014–FY2025; every grantee, governments marked |
| Nashville | Direct Appropriation Awards (ArcGIS item `bae7ef97…`), Metro Government | **Built.** Metro's Open Data Executive Order; one ArcGIS statistics query; FY2009–FY2026; direct appropriations to named nonprofits only |
| Seattle | Neighborhood Matching Funds (`pr2n-4pn6`), Department of Neighborhoods | **Built.** Public domain; one program; award years from 2010 |
| California | California Grants Portal Grant Awards (data.ca.gov; files on publish.data.ca.gov), California State Library | **Built December 17, 2026** (held until then on data.ca.gov's conditions of use, which bind by visiting; built under the owner's standing acceptance of such terms, `docs/data-terms.md`). robots.txt allows the CSV downloads (data.ca.gov's disallows its API, which isn't used); the four yearly files (fiscal 2022-23 to 2025-26) are read whole and summed by year and recipient: every row must carry its file's fiscal year and every award ID appear once. Awards reported under AB 132 for grants closing on or after July 1, 2022, in full, not payments; grantmakers may take a year to report, so the latest years are incomplete. "License not specified" on the files is noted in the receipt |
| New York City | Discretionary Contract Awards, Discretionary Award Tracker | **Not built:** stopped updating in mid-2021; recorded in `data/gaps.json` |
| Chicago | Mid-Year Grants (`iyu8-jkf8`) | **Not built:** grants the City receives, not gives; delegate-agency payments are in feeder 1; recorded in `data/gaps.json` |
| Burlington | Burlington Grants | **Not built:** applications the City makes to funders; recorded in `data/gaps.json` |
| Philadelphia | Five program datasets (Catalyst Fund, PHL Made, anti-violence, storefront, Water Department) | **Not built yet:** allowed, but separate program files with different fields; each could be added like Seattle's |
| Louisville | Youth Development Grants, ARP housing awards (ArcGIS) | **Not built yet:** program-level; the Metro's grant codes feed feeder 1 |

Built datasets are one query each, summed on the publisher's server by year and grantee (`pipeline/grants/portals.ts`), cached under `data/raw/grants/portals/`, the query URL as the receipt; California's are its yearly CSV files, read whole and summed here.

## The page, Search and Ask

- **Page** (`site/pages/grants.ts`): a summary table (each record's latest year, amount and what it covers), then a section per record: by-year table, largest recipients and, for the checkbook, paying agencies, three cards side by side on a desktop. Years are stated on every table. A recipient links to its payee page when the place's payee ledger has a page for a payee of the same name (`nameKey`). Places without a checkbook say why and still show their subawards. The Payees tab links to it (its "Grants to organizations" category row, or a line on the tab that explains a missing checkbook).
- **Search**: the place's index (`site/pages/place-search.ts`) has a "Grants to organizations" row; recipients with pages are payees with pages, already in the index.
- **Ask AI**: `get_grants` (`site/ask/grants-tool.ts`, facts in `site/ask/grants-facts.ts`) reads the same file and returns each record apart, with a summary that says never to add them.

## Sizes

| Item | Size |
| --- | --- |
| `data/grants/` (115 files, committed) | 3.5 MB |
| `data/checkbooks/grants/` (34 files, committed) | 11 MB (the nine added December 17, 2026: 4.6 MB; the five added later that day: 3.0 MB) |
| `data/raw-manifests/grants.json` and `grants-spotcheck.json` | 1.8 MB and 69 KB |
| `data/raw/grants/` (not committed): 1,284 API answers, 4 dataset queries and California's 4 award files | 52 MB |
| `data/raw/checkbooks/<place>/grant-payees/` (not committed): the five places' grant queries | 89 MB (New Jersey 58 MB) |
| `dist/`: 115 Grants pages | 2.5 MB of HTML |
| `dist/_ask/places/`: the `grants` facts | 0.3 MB in all |

## Commands

```sh
NODE_USE_ENV_PROXY=1 npx tsx pipeline/grants/run.ts          # every place; reuses the cache
npx tsx pipeline/grants/run.ts --offline                     # from the cache only
npx tsx pipeline/grants/run.ts --place 50                    # one place (writes no sources)
NODE_USE_ENV_PROXY=1 npx tsx pipeline/grants/spotcheck.ts    # the table above
npx tsx pipeline/checkbooks/<place>/run.ts --offline         # refresh a place's checkbook grant rows
npx vitest run tests/grants tests/checkbooks/grant-rows.test.ts tests/site/grants.test.ts
```
