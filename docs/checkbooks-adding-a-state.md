# Checkbooks: adding a state

A recipe for one agent per state. Read [`checkbooks-method.md`](checkbooks-method.md) first (what the file holds, the categories, privacy and reconciliation), then copy the Connecticut pilot (`pipeline/checkbooks/ct/`), which is the template for any state with a data API, or follow "Bulk files" below for states that publish downloads.

## Rules

- **Touch only** `pipeline/checkbooks/<st>/`, `data/checkbooks/<fips>.json`, `data/sources/checkbooks/<fips>.json`, `data/raw-manifests/checkbooks/<fips>.json`, `data/raw/checkbooks/<st>/` (not committed) and `tests/checkbooks/<st>.test.ts`. A change to `schema/checkbook.ts` or `pipeline/checkbooks/lib/` is a request to the lead, unless the lead assigned it.
- **Fetch with scripts** (Node fetch with `NODE_USE_ENV_PROXY=1`, or curl). Never get around bot protection, CAPTCHAs or logins. If the source blocks the workspace, stop and record it in the state's `config.ts` and in the coverage notes; ask the lead whether a published copy (as for Minnesota) exists.
- **Never print a payee name in a committed file** other than listed organizations. Review held names in the console only (`--review`).
- **Missing is never zero.** A section or year the source doesn't publish is `not_reported` or a `missingYears` entry with the reason.
- **Neutral words.** Notes describe records ("recorded as payments to the department"), never judgments.

## Steps

### 1. Find the source

1. Start from `data/transparency/<fips>.json`, criterion 2 (bulk download or API). The 27 places marked "yes" besides Connecticut: Alaska, Arizona, Arkansas, California, Delaware, District of Columbia, Georgia, Iowa, Kansas, Maryland, Massachusetts, Michigan, Mississippi, Missouri, Nevada, New Hampshire, New Jersey, New Mexico, New York, North Carolina, North Dakota, Ohio, Oklahoma, Oregon, South Dakota, Vermont, Washington.
2. Look for every dataset that covers FY2015 to the latest complete fiscal year: portals often split current and archived years (Socrata catalog: `https://api.us.socrata.com/api/catalog/v1?domains=<domain>&q=expenditures`). Check each dataset's real year range with a query; descriptions can be out of date (Connecticut's "archive" held the same years as its "current" dataset).
3. Record the license or terms, and the state's fiscal year start month (`pipeline/census/states.ts` has it).
4. Write down what each source cannot give (years, months, payees) as you go: it becomes `missingYears`, `not_reported` notes and the coverage table.

### 2. Learn the fields from their values

Pull a few hundred rows and summaries before writing code. For each field you will use, confirm its meaning from the values, not the label:

- Which field is the paying agency? (Connecticut's labels were swapped: `program` held agencies.)
- Which is the object, account or expense code, and which its name?
- Is there a payee entity type, an "individual" or "confidential" flag, a redaction label ("Undisclosed", "Confidential", "Masked", "Redacted", "Not Public")?
- Which lines are bulk payments without a payee (agency subsystems, Medicaid claims systems, pension benefit runs, "expenditure correction")?
- Are canceled, voided or reversed payments included, and how are they marked? Are there negative amounts?
- Is the year a fiscal year, and does it match payment dates? Are there period 13 adjustments?

### 3. Fetch

Create `pipeline/checkbooks/<st>/config.ts` (constants, field names, missing years, privacy config, agency name overrides) and `fetch.ts`.

**Socrata (data API).** Sum on the server, one query per section per year, as `ct/fetch.ts` does:

| Query     | GROUP BY                                                  | Gives                                    |
| --------- | --------------------------------------------------------- | ---------------------------------------- |
| `ledger`  | agency, program, account code, account name, payee type   | agencies and categories                  |
| `payees`  | payee name, payee type                                    | payees and privacy                       |
| `monthly` | fiscal period or month of payment date                    | months                                   |
| `status`  | payment status (or no grouping)                           | the independent total (`source_total`)   |

Use `fetchSoqlPages` (pages of 50,000, ordered by every grouped column so paging is stable) and `soqlUrl(query)` for receipts. Never alias a selected column with another column's name.

**Bulk files.** Download each file with `cacheFile(options, url, "data/raw/checkbooks/<st>/<file>", label)`: it streams to disk, records sha256 in the manifest and reuses a verified copy. Read it with `csvFileRecords(path)` (one record at a time; never `readFileSync` a multi-GB file) and sum into maps keyed like the queries above, in integer cents (`parseCents`). For zip files, stream-extract with a tool that writes to `data/raw/checkbooks/<st>/` and record the zip's sha256. Receipts for bulk files are the file URL plus the exact selection: `<url>: rows with FISCAL_YEAR=2025, summed by AGENCY_NAME`.

**Other APIs or pages.** Same pattern: cache every response under `data/raw/checkbooks/<st>/` through `cacheFile`, then parse from the cache, so `--offline` reproduces the run.

### 4. Map categories

Write `pipeline/checkbooks/<st>/categories.ts`: an ordered list of `CategoryRule`s (`ct/categories.ts` is the model). Guidance:

- **Map by what was bought, not who was paid.** Medicaid paid through an agency's own account is `medical_care`; a pension benefit run is `pensions`.
- **Order rules from specific to general**: pensions, insurance, pay, debt, higher education, medical programs, transfers, then grants by program and payee type, then client care, capital, professional services, settlements, and finally a broad operations range.
- **Grant accounts need more than the code.** Split them by program (`program` regex) and by payee type (`payeeType` regex): schools (agency is the education department, or a school program) → `aid_to_schools`; payee is governmental → `aid_to_local_governments`; payee is a person or withheld → `aid_to_individuals`; cash, food, rent, child care, foster care, scholarships → `aid_to_individuals`; otherwise `grants_to_organizations`.
- **Transfers.** A payment to another state agency or fund, which spends it again, is `transfers_within_government`, with a note. Do not drop it: the checkbook total includes it.
- **Typical codes:** salaries, wages, travel, training → `agency_operations` (counted, never by person); health insurance, workers' compensation, liability insurance → `insurance_and_claims`; principal, interest, loans → `debt_payments`; land, buildings, highways, bridges, capital equipment → `construction`; professional, legal, engineering, consulting, IT services, temporary staff → `contractors_and_it`; supplies, rent, utilities, vehicles, telecom, postage, fees, repairs → `agency_operations`; settlements, refunds, unclaimed property → `other`.
- **Coverage.** Unmapped codes fall to `other` under rule `unmapped`; the run must fail above 0.1% of a year's dollars (`checkUnmapped` in `lib/category-map.ts`). List every code with its yearly dollars before writing rules, and check the 30 largest codes by hand.
- **Keep the state's own category.** Every mapped row keeps its code, name and rule id (`stateCategories`).

### 5. Privacy

Fill the state's `PrivacyConfig`:

- `redactedLabels`: the state's withheld-name labels.
- `bulkLabels`: lines recorded without a payee.
- `isIndividualType`, `isOrganizationType`, `isGovernmentType`: from the state's entity types. Leave single-member companies unverified.
- `cleanName`: strip codes or padding the system adds to names (Minnesota's remit code).
- `knownOrganizations`, `knownGovernments`: start empty. Run `npx tsx pipeline/checkbooks/<st>/run.ts --offline --review`, check each printed name (is it a company, nonprofit, school or public body, never a person?), and add the real organizations. Leave anything doubtful out: it stays in "other".

Then look at the redaction log: a year with no `person_like_name` or no `state_flag_individual` withheld payees, in a state that pays individuals, means a flag or label was missed.

### 6. Build the year and reconcile

Write `pipeline/checkbooks/<st>/run.ts` from `ct/run.ts`: it calls `runCheckbookPlace` (`lib/place-runner.ts`) with the place's settings and three functions. `year` builds one year: `buildPayees` → `assembleYear` → `internalChecks` + `sourceTotalCheck`. `compare` sets the years against outside totals: `stateRatioChecks` (`lib/city-ratios.ts`) makes `census_ratio` against Census and `state_ledger_ratio` against the state's own expense ledger or ACFR total when one is published as data (a city calls `cityRatioChecks`, which makes both comparisons). `describe` gives the file's basis, coverage and notes. The runner reads the cache, loops the years, logs each total, assembles the file and calls `writeOutputs`.

Declare coverage in the file (required; the schema refuses a file without it). In `coverage`, next to the years:

- `scope.includes` and `scope.excludes`: plain-English lists, shown on the site, of what the checkbook holds and what it leaves out (payroll, agencies or universities that pay from their own systems, a payee-size threshold such as Maryland's $25,000, years the source does not publish, bulk lines). Take every item from the source's own documentation or your notes; do not guess.
- `censusRatioBand`: `{ min, max, justification }`, the checkbook-to-Census ratio you expect every year. The shared test checks each year's `census_ratio` against it, fails when `max - min` is over 0.5, and fails when the justification is missing or under 40 characters. A full checkbook sits near 0.9-1.4; a partial one (no payroll, no university system, a payee threshold) sits lower, and that is fine if the band says so and the justification says why. Do not widen the band to make a year pass; a year outside it needs its cause found.

If the source's agency field isn't agencies or departments (Kansas City's names cost centers: divisions, programs and account groups), set the file's top-level `agencyUnit`: `{ one, many, why }` ("cost center", "cost centers", and why in words for readers). The pages then use those words in place of "agency" or "department" and show the reason once. Don't group the rows into departments the source doesn't name.

Setting the band:

1. Write the explanation first: what the comparator counts that the checkbook doesn't (payroll, units with their own books), and the reverse (pension benefits, debt principal, loans, transfers, trust funds).
2. Start from `low: 0.9, high: 1.4, maxDrift: 0.15` for Census (pilots: 1.04–1.22). Widen only with a reason written in the explanation, never just to pass.
3. A year outside the band with a known cause (a one-time transfer, a system change) goes in `explainedYears` with the cause. Anything else is a failure to investigate: usually a missing month, a doubled page, canceled payments counted, or the wrong year field.

### 7. Sources and receipts

One `Source` per fiscal year of payment data (`sourceFromManifest` with the year's cache prefix), plus one per comparator. Name sources "<publisher>, <dataset>"; the publisher (before the comma) must appear in the README sources table, so ask the lead to add it. Every receipt is an https query URL or a file URL with the exact selection.

### 8. Tests

Add `tests/checkbooks/<st>.test.ts` (`ct.test.ts` and `mn.test.ts` are the models). It must have:

- [ ] Coverage: the exact fiscal years, which sections are `not_reported` and why, `precision`.
- [ ] Category cases: at least 15 rows (code, agency, program, payee type → category) checked by hand against the state's chart of accounts, covering every rule that holds over 1% of dollars.
- [ ] The independent total: `source_total` passes every year (or, without one, a published total for at least three years).
- [ ] Raw recompute, skipped when `data/raw/checkbooks/<st>/` is absent: re-read the cached files with your own small summing code (not the pipeline's) and match each year's total; check cached files against the manifest's sha256.

The shared tests then cover the file automatically (`data.test.ts`: schema, sources, coverage declaration, no person-like names in payee rows, redaction log every year, sums, Census ratios against the declared band, unmapped share; `schema.test.ts`; `privacy.test.ts`; `person.test.ts`). If the state uses a new name pattern for people, add cases to `person.test.ts` through the lead.

### 9. Check and commit

```sh
npx tsx pipeline/checkbooks/<st>/run.ts          # then again with --offline: output must not change
npx prettier --write pipeline/checkbooks/<st> tests/checkbooks/<st>.test.ts data/checkbooks/<fips>.json
npx tsc --noEmit && npx eslint pipeline/checkbooks/<st> tests/checkbooks
npx vitest run tests/checkbooks
git add pipeline/checkbooks/<st> tests/checkbooks/<st>.test.ts data/checkbooks/<fips>.json \
  data/sources/checkbooks/<fips>.json data/raw-manifests/checkbooks/<fips>.json
git diff --cached --stat   # nothing outside the list above; no data/raw/
```

## Checklist

- [ ] Source found; every dataset's real year range checked by query; terms recorded.
- [ ] Field meanings confirmed from values (agency, code, payee, type, status, year).
- [ ] Raw responses cached under `data/raw/checkbooks/<st>/` with a manifest; `--offline` reproduces the output byte for byte.
- [ ] Large files streamed (`cacheFile`, `csvFileRecords`), never loaded whole.
- [ ] Canceled and voided payments handled as the state marks them, and said so in notes.
- [ ] FY2015 to the latest complete fiscal year, or each missing year in `missingYears` with its reason.
- [ ] Categories: rules ordered, grant accounts split by program and payee type, unmapped ≤ 0.1% every year, 30 largest codes checked by hand.
- [ ] Privacy: redaction labels, bulk labels, entity types, `cleanName`; `--review` names checked and reviewed lists filled; redaction log plausible every year.
- [ ] No payee name other than listed organizations in any committed file.
- [ ] `coverage.scope` (includes and excludes) and `coverage.censusRatioBand` (at most 0.5 wide, with its justification) declared, from the state's own documentation.
- [ ] Reconciliation: all sums pass; `source_total` passes; Census band written with its explanation; state ledger or ACFR compared where published; no failed checks.
- [ ] Receipts: every section of every year has a source id and a reproducing query or file selection; sources validate.
- [ ] `tests/checkbooks/<st>.test.ts` with coverage, 15+ category cases, the independent total and the raw recompute.
- [ ] Format, types, lint and `vitest run tests/checkbooks` pass.
- [ ] Notes and coverage say what the state's checkbook leaves out (payroll, bulk lines, transfers), in neutral words.
- [ ] Requests to the lead: README publisher row; anything needed in `lib/` or the schema.
