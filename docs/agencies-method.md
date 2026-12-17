# Agency pages: how the crosswalk is made and reviewed

A place's agency appears in up to four of the site's layers, each under its own name:

- the checkbook (`data/checkbooks/<id>.json`, `byAgency` rows: "Department of Human Services");
- the budget (`data/budgets/<id>/<cycle>.json`, department tables: "Human Services");
- the payroll file (`data/payroll/<id>.json`, `latest.agencies`: "Human Services Dept");
- the single-audit findings (`data/findings/<id>.json`), whose auditor's text names the agency ("the Minnesota Department of Human Services did not…").

The crosswalk, `data/agencies/<id>.json` (schema: `schema/agencies.ts`), says which names are one agency, under one stable slug. The site builds one page per joined agency from it, at `/<place>/agencies/<slug>/` (`site/pages/agencies.ts`), and Ask AI's `get_agency` reads the same join (`site/pages/agency-join.ts`, `site/ask/agency-facts.ts`).

## How names are matched

Nothing is fuzzy-matched. Two names are one agency only when:

1. **their keys are equal** after the one normalization (`pipeline/agencies/normalize.ts`), or
2. **the place's alias file lists them together** (`pipeline/agencies/aliases/<id>.json`), reviewed by a person.

The normalization sets aside only what never tells two agencies apart:

- case, punctuation, possessives, and "&" against "and";
- the words department, dept, office, division, agency, of, the, and, for, on, state, city;
- the place's own name and postal code ("Minnesota", "MN", "New Jersey" as a run of words, "Houston");
- a few spelled-out abbreviations (Svcs, Mgmt, Admin, Hlth, Bd, Comm, Ctr, Assoc, Econ, Dev, Employ, Educ, Off, Ofc) and ordinals in words ("First" is "1st");
- the order of an inverted name: board, commission, council, authority and bureau move to the end, so "Dentistry, Board of", "Board of Dentistry" and "Dentistry Board" are one key.

Two names of one layer with the same key are a problem, not a match:

- in the checkbook or the budget, they are one agency when they never share a year (checkbook) or a table (budget), which is a rename or a spelling change;
- otherwise (two rows in the same year, two lines in the same table, two agencies in one payroll file) they are **ambiguous**, matched to nothing, and listed in the report until the alias file sorts them out. "University of Washington" and "Washington State University" both key to "university"; the alias file names each.

Then, in order (`pipeline/agencies/match.ts`):

1. Each alias group is one agency. Every name a group lists must be in its layer, spelled as the layer spells it (any run of spaces counts as one); a name that isn't fails the run and the test.
2. A layer a group doesn't name joins it when one of its names has the key of one of the group's.
3. Every other key found in two or more layers is one agency.
4. An agency is listed only with names in two or more of checkbook, budget and payroll; the page needs figures from two of them once joined.
5. Names left in one layer are listed in the report as unmatched. Names the alias file excludes (with a reason) are dropped: a budget's debt service, reserves and transfer lines aren't agencies.

### What the alias file can also say

- `strip`: a pattern set aside from every name of one layer before keying, where a publisher prefixes its codes: Philadelphia's payroll ("PPD Police"), New Mexico's budget ("66500 Department of Health").
- `skip`: a layer whose rows aren't agencies at all, with the reason readers see. Oregon's budget on this site is by program area, so it isn't joined; Fort Worth's checkbook names only the fund charged, never a department, so it isn't joined either, and Fort Worth has no agency pages.
- `name`: the display name, where the layers' spellings are all abbreviated or out of date.

A checkbook whose rows are something other than agencies (`agencyUnit` in the checkbook file: Kansas City's cost centers) is never joined. A cost center named like a department is only part of it, so the department's page says the checkbook records cost centers and links to it, and shows no payment figure.

### Findings

A finding attaches to an agency when its summary or excerpt holds a phrase ("Department of X", "X Department", "Office of X" and the like) whose key is exactly one of the agency's keys (`pipeline/agencies/findings.ts`). The phrase is stored with the finding, and the page quotes it ("Names it as …"). A phrase after "U.S." or "federal" is skipped, and a name a federal department shares (Education, Labor, Transportation and others) counts only with the place's name, "State" or "City" just before it. Only the auditor's condition text the site holds is read (about 300 characters), so a finding that names its agency further on isn't attached; the report counts those.

### Slugs

A slug is kept from the previous crosswalk while any of the agency's layer names still match it, so a page's address survives a rename in one layer. A new agency's slug comes from its display name; `payees`, `payee` and `data` are reserved for the Payees tab's own pages.

## Reviewing a place

1. Run `npm run refresh -- agencies` (or `npx tsx pipeline/agencies/run.ts --place <id>` for one place). It reads only the validated data files and fetches nothing.
2. Read the place's section of `docs/agencies-report.md`: the names in one layer only, and any ambiguous keys.
3. For each, look at the publishers' own documents if needed, and either add an alias group (with a `note` when the names alone don't show they're one agency, such as a rename), exclude a line that isn't an agency (with the reason), or leave it unmatched. Leave it unmatched when unsure: a missing link is better than a wrong one.
4. Set `reviewed` to the day, rerun, and run `npx vitest run tests/agencies`.

Only a place with an alias file gets a crosswalk and pages. The report still lists every other place's automatic matches, as the start of its review.

## Adding a place

1. Make sure two of its checkbook, budget and payroll files are on the site.
2. Create `pipeline/agencies/aliases/<id>.json` with `placeId`, `reviewed` and empty `groups` and `exclude`, then review it as above.
3. Run the pipeline, the crosswalk test and the site test (`tests/site/agencies.test.ts`), and build: the pages appear under the place's Payees tab, and its Payees table, Budget tab, Workforce agency pages and search index link to them.

## When a layer's data changes

`tests/agencies/crosswalk.test.ts` rebuilds every crosswalk from today's data and compares it with the committed one. A refreshed checkbook, budget or payroll file that renames an agency fails it; rerun the pipeline and review the report's new unmatched names.

## What the pages show, and don't

- Each block names its year and source: the checkbook's payments by fiscal year and the payees in its latest agency-by-payee year, the latest budget's lines (proposed beside adopted, a difference only on the same basis), the payroll file's figures in that file's own words (a count date, an average, a roster), and the findings.
- A layer the agency isn't in is one line saying why (no file for the place, no matching row, or not joined), never a zero.
- Nothing is added across layers. A budget's two lines for one agency (Minnesota's Public Safety, by budget area) are shown as two rows; a payroll's several groupings of one department (New York City's Department of Education) are shown as rows, with only their headcounts summed in the top figure.
- People are never named: payees come from the payee ledger (organizations only), and payroll gives counts and pay by agency.

Size: about 2,770 pages in the 49 reviewed places (1,156 of them, 32 MB, from the 25 places reviewed on December 17, 2026), 80 MB of HTML, and 3.5 MB of Ask AI files (`tests/site/agencies.test.ts` holds each page under 60 KB and all under 85 MB; the total was 70 MB before those 25 places).
