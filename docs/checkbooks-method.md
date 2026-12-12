# Checkbooks: method

How we turn a state's open checkbook (its record of payments) into the checkbook file behind the "agencies, payees, what money buys, and trends" depth of the Minnesota site, for any state. The recipe for adding a state is [`checkbooks-adding-a-state.md`](checkbooks-adding-a-state.md).

## What a checkbook is, and isn't

A state checkbook lists payments the state's accounting system made: who was paid, by which agency, from which account, when. It is not the budget and not the audited annual report:

- **Payroll is not in it.** Salaries go through a separate payroll system. So a checkbook total is not "what the state spent".
- **Some money is counted twice.** When one agency passes money to another (a "transfer"), both payments can appear. We put these in their own category, "Transfers between state accounts", and say so.
- **Some lines have no payee.** States pay Medicaid claims, pension checks and some agency systems in bulk, recorded as one line. We show them as "not itemized", under the state's own label.

So we never present a checkbook total as total spending. It is compared with Census and the state's own ledger in the reconciliation, where the expected gap is written down.

## The file

`data/checkbooks/<state fips>.json`, validated by `schema/checkbook.ts` (zod). Per fiscal year:

| Field              | What it holds                                                                                                                                  |
| ------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| `total`            | Payments in the year, whole dollars                                                                                                            |
| `byAgency`         | Every paying agency: a readable name, the state's own spellings (`originalNames`), amount, payment count                                       |
| `byCategory`       | All 14 shared categories, each with the state's own codes that were mapped into it (`stateCategories`, with the id of the rule that mapped them) |
| `payees`           | The largest organizations (top 100), payments to individuals as one total, bulk lines not itemized, and everyone else                          |
| `monthly`          | Payments by calendar month, when the source has dates                                                                                          |
| `receipts`         | For each section, the source id and the exact query or file selection that reproduces it                                                       |
| `precision`        | 1 when exact to the dollar; otherwise the rounding step the source published (Minnesota: $100,000)                                             |

A section the source does not publish for a year is `{ "kind": "not_reported", "note": ... }`, never zero. Every file also carries its `coverage` (with each missing year and why), the `redactionLog`, the `reconciliation` results and plain-English `notes`. The schema refuses a file whose sections don't add up, whose redaction log skips a year, or which holds a failed check.

Money is whole dollars. Exact sources are summed in cents and rounded with the largest-remainder method (`pipeline/checkbooks/lib/apportion.ts`), so rows add up to the total to the dollar. A source published only in rounded figures keeps its published values, and sums may differ by half a rounding step per row (`roundingTolerance`).

## What they bought: the shared categories

Modeled on the Minnesota site's categories ("what they bought"), which are built from Minnesota's expense types. Each state maps its own object, account or expense codes onto these; the state's code and name stay beside it.

| Category                      | Label                          | Holds                                                                                               | Minnesota site category                        |
| ----------------------------- | ------------------------------ | --------------------------------------------------------------------------------------------------- | ---------------------------------------------- |
| `medical_care`                | People's medical care          | Medicaid and other public health coverage: claims, managed-care premiums, hospital payments          | Medical care for people on Medical Assistance   |
| `aid_to_schools`              | Aid to schools                 | Aid to school districts, charter and magnet schools, school construction grants                     | Aid to school districts                        |
| `aid_to_local_governments`    | Aid to local governments       | Aid to counties, cities, towns and special districts                                                 | Aid to counties, cities & other local govts    |
| `pensions`                    | Pensions                       | Pension and retirement benefits paid to retirees, death benefits                                    | Pension checks to retirees                     |
| `aid_to_individuals`          | Aid to individuals             | Cash, food, rent, child care, foster and residential care, scholarships, paid for people            | Other aid paid to individuals                  |
| `insurance_and_claims`        | Insurance and medical claims   | Employee and retiree health plans, workers' compensation, property and liability insurance           | Insurance & medical claims                     |
| `contractors_and_it`          | Contractors and IT             | Professional, technical and IT services, consultants, contracted operations                         | Contractors, IT & consultants                  |
| `grants_to_organizations`     | Grants to organizations        | Grants to nonprofits and other non-government organizations                                         | Grants to nonprofits                           |
| `construction`                | Roads, bridges and buildings   | Capital construction, land, capital equipment, contracted road work                                 | Roads, bridges & buildings                     |
| `higher_education`            | Colleges and universities      | Money sent to public colleges and universities                                                      | Colleges & universities                        |
| `debt_payments`               | Debt payments and loans        | Bond principal and interest, loans made                                                             | Debt payments & loans                          |
| `agency_operations`           | Running agencies               | Rent, utilities, supplies, vehicles, travel, telecommunications, fees, repairs                      | Running agencies (rent, supplies, travel, etc.) |
| `transfers_within_government` | Transfers between state accounts | Money one agency or fund passes to another, which spends it again                                | (none)                                         |
| `other`                       | Other                          | Settlements, refunds and codes that fit nowhere else; unmapped codes land here and are capped at 0.1% | (none)                                         |

The mapping is "what was bought", not "who was paid": Connecticut's Medicaid claims are paid from the Department of Social Services' own payment account, so the payee is the department itself, but the purchase is medical care.

## Privacy

Enforced in code (`pipeline/checkbooks/lib/privacy.ts`, `person.ts`) and in the schema, and tested (`tests/checkbooks/person.test.ts`, `privacy.test.ts`, `data.test.ts`).

1. **Individuals are never named.** A payee is counted only in "Payments to individuals (names not shown)" when any of these holds for any spelling of its name:
   - the state's data marks it as a person (Connecticut's vendor type "Individual - Sole Proprietor");
   - the state withheld the name (Connecticut's "Undisclosed"; Minnesota's "Masked to protect Not Public Data"), or the name is empty;
   - the name reads as a person's. The detector (`person.ts`) looks for: "Estate of", personal trusts, honorifics, "doing business as" after a person's name, credentials and generation suffixes (MD, ESQ, JR), a professional practice named for a person (PC, PA, PLLC), and two to four words with a given name (Census 1990 name files, less common words like Hope or Grace) or a middle initial, in either order ("WELTER GARY L", "JUSTIN C MUSTAFA").
2. **Organizations are named only on evidence:** a legal form (Inc, LLC, Corp) or an institutional word (County, University, Hospital, Services) in the name, the state's own entity type (Corporation, Not-for-Profit, Governmental), or a per-state reviewed list. A name with none of these is "unknown" and is never shown. A business that carries a person's full name ("Law Offices of Laura B Platt") is unknown unless the state's entity type says organization.
3. **Held names.** An unknown name that would rank among the top payees is held back, counted with "other", and logged as `unverified_name_held`. `run.ts --review` prints held names to the console (never to a file) so a person can check them and add real organizations to the state's reviewed list.
4. **No salaries of individuals.** Payroll is not in checkbooks. Any payment to a person, in any category (including the few pay accounts that appear in Connecticut's ledger), is counted only in the individuals total.
5. **Redaction log.** Every year records how many payees and dollars were withheld, by reason, and for the detector by rule, plus `namesDigest`: the sha256 of the withheld names (normalized, sorted, one per line). An auditor with the raw files can recompute the set and confirm the digest; the names are never published.

The detector errs toward privacy. Its known cost: some organizations named for a person ("Short Elliott Hendrickson", "Knute Nelson", "Kia of East Hartford") are counted among individuals. In Connecticut FY2026 that is about $13 million of $39.8 billion (708 payees, many of them law firms named for partners); the individuals total says "payments to individuals", and this note explains the overlap.

## Reconciliation

Every file carries its checks; the schema refuses a file with a failed one, so a failing run writes nothing (except the raw-file manifest).

| Check                  | Compares                                                                                                   | Passes when                                                           |
| ---------------------- | ---------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------- |
| `category_sum`         | Categories with the year's total                                                                           | Equal (to the source's rounding)                                      |
| `agency_sum`           | Agencies with the total                                                                                    | Equal (to the source's rounding)                                      |
| `payee_sum`            | Listed payees, individuals, not itemized and other, with the total                                         | Equal to the dollar                                                   |
| `monthly_sum`          | Months with the total                                                                                      | Equal (to the source's rounding)                                      |
| `source_total`         | Our total with the source's own total from a separate query (Connecticut: the payment-status query)        | Equal to the dollar                                                   |
| `census_ratio`         | Checkbook total with Census state-government general expenditure (`data/places/<fips>.json`)               | "explained": ratio inside the state's documented band and near its usual level |
| `state_ledger_ratio`   | Checkbook total with the state's own expense ledger or ACFR                                                | "explained", as above                                                 |
| `published_crosscheck` | Our figures with another published figure for the same year (Minnesota: the Minnesota site's other files) | Equal within rounding; within 0.01% is "explained" with the gap shown |

**Why the ratios are not 1.** Census general expenditure counts payroll (not in a checkbook) and spending that universities and other units record in their own books, and leaves out pension benefits, debt principal, loans and money moved between state funds and trust funds, which a checkbook includes. A state's own expense ledger also counts payroll and charges between funds that are not payments to anyone. Each state's run sets a band (`low`, `high`) with that explanation and a `maxDrift` from its median ratio. The check fails on a ratio outside the band or far from the state's usual level, which is what a missing month, a doubled page or a wrong fiscal year looks like. A year with a known reason to sit outside goes in `explainedYears` with its reason.

## The pilots

| State       | Source                                                                                                             | Years                                                                     | Exact              | Checks |
| ----------- | ------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------- | ------------------ | ------ |
| Connecticut | Comptroller's Open Expenditures ledger, data.ct.gov `ajdm-rvz7`, summed on the server by SoQL                       | FY2020–FY2026: totals, 74–86 agencies a year, categories, top 100 payees, 12 months | To the dollar      | All 4 sums and the source total, every year; Census ratio 1.06–1.22 (FY2020–24); Comptroller ledger ratio 0.63–0.73 (FY2020–26) |
| Minnesota   | MMB Open Checkbook, through the Minnesota Money Ledger's published export (2026-12-02)                             | FY2015–FY2026: totals and 97–118 agencies a year; categories and payees from FY2019; no months | $0.1 million       | Sums every year; Census ratio 1.04–1.12 (FY2015–24); 12 cross-checks with the Minnesota site (2 explained, the rest pass) |

**Connecticut notes.**

- Column labels are swapped in `ajdm-rvz7`: the column labeled `program` holds the agency, and `department` holds the program. Found by looking at values; `pipeline/checkbooks/ct/config.ts` names the fields.
- SoQL resolves names in GROUP BY and ORDER BY to aliases first, so an alias must never reuse a column name (`department AS program` silently regrouped everything by department).
- Canceled payments (about $50,000 a year) are left out.
- FY2015–FY2019 are not available as payment records: the archive dataset `avfh-2eg7`, described as starting in FY2012, held the same FY2020-onward rows when checked on 2026-12-12, and the seven-year dataset it links to (`jz5u-r6jf`) needs a login. The Comptroller's expense ledger (`43fc-9893`) goes back to FY2012 but has no payees or accounts, so it is used only for reconciliation.
- Medicaid claims (about $9 billion a year) appear as payments from the Department of Social Services to itself; pension checks as monthly payments to the Teachers' Retirement Board and the Comptroller's retirement payroll.

**Minnesota notes.**

- MMB's checkbook is an Oracle BI dashboard behind bot protection, with exports one view at a time and no bulk file or API (also recorded in `data/transparency/27.json`, criterion 2). We do not get around that. The Minnesota Money Ledger exported it on 2026-12-02 and publishes the results; its files at `minnesota-money-ledger.vercel.app` are byte-identical to that repository's `public/` folder, so the pipeline reads them from there with sha256 receipts and cites MMB as the original source.
- Its totals, agencies and categories are in millions with one decimal, so Minnesota figures are exact to $100,000. Its payee file lists every payee paid $5,000 or more in a year (99.95–99.97% of dollars); smaller payees fall in "other".
- MMB pads payee names to 30 characters plus a one-letter remit code ("MINN UNIV OF MPLS            C"); the code is stripped before grouping.
- The site's payee-statistics totals differ from its headline totals by $1.3 million in FY2025 and $0.8 million in FY2026 (under 0.002%); recorded as explained cross-checks, cause not documented by the site.
- For the Minnesota site's owner: its public `payees-all.json` lists payees as the state names them, which includes many private individuals ("LAST FIRST M"). This pipeline withholds them; the site may want to do the same.

## Sizes

| Item                          | Connecticut                    | Minnesota                         |
| ----------------------------- | ------------------------------ | --------------------------------- |
| Raw cache (`data/raw/checkbooks/<st>/`, not committed) | 27 MB (29 CSV files: 4 queries × 7 years, plus the expense ledger) | 6.2 MB (3 site files)             |
| Rows read per year            | about 18,000 ledger and 35,000 payee groups, from about 860,000 payments | about 54,700 payees (all years)  |
| Output (`data/checkbooks/`)   | 787 KB, 7 years                | 535 KB, 12 years                  |

Server-side aggregation (SoQL `GROUP BY`) keeps a year of a million payments to a few megabytes, and the query URL is the receipt. For states that publish only bulk files, `cacheFile` streams the download to disk with its sha256 and `csvFileRecords` streams it back one record at a time; nothing holds a whole file in memory.

## Commands

```sh
npx tsx pipeline/checkbooks/ct/run.ts            # fetch (or reuse the verified cache) and write data/checkbooks/09.json
npx tsx pipeline/checkbooks/mn/run.ts            # data/checkbooks/27.json
npx tsx pipeline/checkbooks/<st>/run.ts --offline  # build from the cache only
npx tsx pipeline/checkbooks/<st>/run.ts --review   # also print held names for review (console only)
npx tsx pipeline/checkbooks/lib/given-names-build.ts  # rebuild the given-name list from the Census files
npx vitest run tests/checkbooks
```

Fetching uses Node's fetch; set `NODE_USE_ENV_PROXY=1` behind a proxy.

## Open items for the lead

- The README sources table needs two publishers for `tests/site/readme.test.ts`: "Connecticut Office of the State Comptroller" (data.ct.gov Open Expenditures, payments; public domain) and "Minnesota Management and Budget" (Open Checkbook, State Payments; public data). That test already fails on another worker's "City of Minneapolis".
- `package.json` could gain `"pipeline:checkbooks": "tsx pipeline/checkbooks/ct/run.ts && tsx pipeline/checkbooks/mn/run.ts"` (root config is not ours).
- The site does not read `data/checkbooks/` yet.
