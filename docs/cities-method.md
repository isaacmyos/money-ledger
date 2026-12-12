# Cities: list, sources, basis and judgment calls

How `pipeline/cities/` builds `data/places/<id>.json` for 64 cities, `data/cities.json` (the list, with the reason for each city) and `data/sources/cities.json`. Run it with `npx tsx pipeline/cities/run.ts` (add `--offline` to use only cached raw files).

## The list

- **Rule:** every incorporated place with 500,000 or more residents on July 1, 2025, plus the largest incorporated place in each state, from Census's vintage 2025 city and town estimates (`sub-est2025.csv`). That gives 38 places of 500,000+ outside DC (Raleigh crossed the line in 2025, at 506,306), 50 state-largest places, and 64 cities in all.
- **Consolidated cities** are ranked by their balance, as Census ranks them, and recorded as their consolidated government: Nashville (`4752004`, ranked on the balance `4752006`), Louisville (`2148003`) and Indianapolis (`1836000`).
- **Hawaii** has no incorporated places. Its city government is the City and County of Honolulu, recorded as `1517000`, the FIPS place code Census's finance directory gives it. The Urban Honolulu CDP (`1571550`) is a statistical area with no government and is listed as excluded.
- **DC** (`1150000`, "Washington city") is a state-equivalent with one government, covered by the state pipeline, and listed as excluded.

## Finances

- **Source:** Census Annual Survey of State and Local Government Finances, Individual Unit File: `Fin_PID_<year>.txt` (directory) and `<year>FinEstDAT_*.txt` (items, thousands of dollars). Each city uses the newest survey year that includes its government, trying 2024, then 2023, then 2022. All 64 are in 2024.
- **Matching a city to its government:** the city-type (type 2) government in the city's state whose FIPS place code is the city's (or, for a balance, the balance's). Exactly one must match.
- **Fiscal year:** Census's survey year 2024 covers fiscal years ending July 1, 2023 through June 30, 2024. Each record's `fiscalYear` is the year the city's fiscal year actually ends: 2024 for June-year cities, 2023 for the 25 cities whose fiscal year ends between July and December (Minneapolis, Chicago, Dallas and others). The directory doesn't give the year a fiscal year ends: per Census's 2024 technical documentation (record layout items 11 and 12), positions 141-144 are the fiscal year's ending month and day and positions 145-146 are the survey year, so Minneapolis's "123124" is "1231" (December 31) followed by "24" (survey 2024), not December 31, 2024. Minneapolis's 2024 Census sales and franchise taxes equal its 2023 ACFR to the thousand, which confirms the rule. The rule is now checked for every fiscal-year-end month among the cities (below). Each record's first note states the exact end date.

## Fiscal year: verified for every end month (December 2026, review finding I3)

DC, a September-year unit, follows the state (same-year) schedule in Census, so the local rule had to be checked for the September-year cities and the other months. It holds for all of them: a city whose year ends July to December is in survey year Y with its fiscal year ending in Y-1, and a city whose year ends January to June is in Y with its year ending in Y. No city's label changed.

**Method.** For each city whose year doesn't end in June, Census's Individual Unit File items were compared with the city's single-audit report from the Federal Audit Clearinghouse (`https://app.fac.gov/dissemination/report/pdf/<report>`; the reports include the audited financial statements and, for most cities, the statistical section). One report usually gives both candidate years: the MD&A's condensed statement of changes in net position shows the current and prior year, and the statistical section shows ten. An exact match (to the thousand) with one year and a clear miss on the other decides it. $ thousands.

| End month | City | Census item | Census | Matches (audited) | Other candidate | Report, page |
| --- | --- | --- | ---: | --- | --- | --- |
| April | Kansas City | 2024 T40 earnings tax | 329,835 | FY ending Apr 2024: 329,835 | Apr 2023: 316,438 | 2024-04-GSAFAC-0000344608, p.403 (Table 2) |
| April | Kansas City | 2024 T41 profits tax | 94,344 | Apr 2024: 94,344 | Apr 2023: 72,809 | same |
| August | El Paso | 2024 T01 property tax | 380,568 | Aug 2023: 381,907 (-0.35%) | Aug 2024: 397,607 (-4.3%) | 2024-08-GSAFAC-0000356237, p.199 |
| August | El Paso | 2023 T01 | 356,196 | Aug 2022: 355,709 (+0.14%) | Aug 2023: 381,907 (-6.7%) | same |
| September | Dallas | 2024 T09 sales tax | 425,543 | Sep 2023: 425,543 | Sep 2024: 439,666 | 2024-09-GSAFAC-0000372938, p.54 and p.235 |
| September | Dallas | 2024 64V short-term debt, end of year | 56,600 | commercial paper Sep 30, 2023: 56,600 | Sep 30, 2024: 210,900 | same, p.136 |
| September | Fort Worth | 2024 E50 housing | 154,446 | Sep 2023: 154,446 | Sep 2024: 190,274 | 2024-09-GSAFAC-0000354054, p.36 |
| September | Fort Worth | 2023 T01 | 622,071 | Sep 2022: 622,071 | Sep 2023: 691,775 | same, p.234 |
| September | San Antonio | 2024 T09 | 514,908 | Sep 2023: 514,843 | Sep 2024: 527,129 | 2024-09-GSAFAC-0000364966, p.446 |
| September | San Antonio | 2023 T09 | 501,320 | Sep 2022: 501,259 | Sep 2023: 514,843 | same |
| September | Jacksonville | 2024 T01, T09, T15 | 950,745; 345,217; 129,923 | Sep 2023: 950,745; 345,217 (sales and tourist taxes); 129,923 (utility and communications) | Sep 2024: 1,067,703; 347,620; 134,001 | 2024-09-GSAFAC-0000371749, p.20 |
| September | Boise | 2024 E24 fire, E80 sewerage | 58,839; 78,197 | Sep 2023: 58,839; 78,197 | Sep 2024: 69,000; 85,658 | 2024-09-GSAFAC-0000359100, p.24 |
| September | Huntsville | 2024 A80 sewer charges | 48,254 | Sep 2023: 48,254 | Sep 2024: 48,837 | 2024-09-GSAFAC-0000373984, p.141 |
| September | Huntsville | 2023 T09 | 303,110 | Sep 2022: 303,110 | Sep 2023: 325,482 | same, p.142 |
| September | Jackson | 2023 T01 | 79,946 | Sep 2022: 79,946 | Sep 2023: 80,425 | 2023-09-GSAFAC-0000389969, p.202 |
| September | Jackson | 2024 A81 solid waste charges | 12,507 | Sep 2023: 12,507 | (FY2024 audit not on the FAC) | same, p.38 |
| September | Austin | 2023 T01 | 977,478 | Sep 2022: 978,108 (-0.06%) | Sep 2023: 993,687 (-1.6%) | 2023-09-GSAFAC-0000038344, p.14 |
| November | New Orleans | 2022 T09 | 218,860 | calendar 2021: 218,860 | 2022: 273,021 | 2024-12-GSAFAC-0000379262, p.193 |
| November | New Orleans | 2021 T09 | 194,329 | calendar 2020: 194,329 | 2021: 218,860 | same |
| December | Minneapolis | 2024 T15 | 40,478 | calendar 2023: 40,478 | | City ACFR 2023 (`docs/cities-spotchecks.md`) |

The same pattern runs through the longer series: Huntsville's sales tax equals the prior fiscal year in survey years 2019-2023, Jackson's property tax in 2019-2023, San Antonio's sales tax within 0.02% in 2021, 2023 and 2024, and El Paso's property tax within 0.75% of the prior year in all six survey years 2019-2024 (the same year misses by 3% to 10%).

Notes:

- **Austin's 2024 items are imputed by Census** (flag `I` on every item), so they match neither year; survey 2023 is reported and fits the prior year. 2022 is imputed too.
- **New Orleans**: Census's directory says November 30, but the City's fiscal year is the calendar year (its audits end December 31). Either way the rule gives the year before. Its survey-2024 sales tax (290,299) matches neither 2023 (275,509) nor 2024 (280,535); the earlier years match the prior calendar year exactly.
- **Census mixes in component units on their own years.** San Antonio's 2024 short-term debt (61V 455,500, 64V 351,400) is CPS Energy's commercial paper for its year ending January 31, 2024, which falls in survey 2024 by the same rule. It says nothing about the City's own year, so it isn't used as evidence.
- **DC is the exception** because Census files it with the states, on the state schedule (`docs/census-mapping.md`).

`tests/cities/fiscal-year.test.ts` pins every case: the rule must give the matched year, each Census amount must be within 0.5% of the matched audited figure and nearer it than the other year's, every end month among the cities (other than June) must have a verified case, and, when the raw files are cached, the Census amounts are re-read from the Individual Unit Files.
- **Basis:** `census_general`, scope `city_government`. The mapping is the state pipeline's (`pipeline/census/mapping.ts`), unchanged; it includes L89 (payments to the state government, which only local governments report) in "other". Receipts for fields point to `data/mappings/census-general.json`.
- **Totals** are computed with Census's letter rules (general revenue: T, B, C, D, U and current charges; general expenditure: direct general spending plus payments to other governments), independently of the field lists, so a code left out of every field, or put in two, breaks the sum. Parts add up to totals exactly; no remainder is needed because every figure is a sum of the same items.
- **Missing, zero, not applicable, outside basis:** Census lists only non-zero items, so a field with none is usually a real zero (Minneapolis's income tax). The exception is a field the city plainly didn't report, which is `not_reported` by the rule below. A spending function for a service the city doesn't provide itself, with no items and nothing the year before, is `not_applicable`. Utility, transit and insurance trust fields are `outside_basis`.
- **Debt** is Census's total debt outstanding (44T + 49U + 64V), which includes debt of utilities and transit systems the city runs, while revenue and spending leave them out. Census's debt items aren't split by purpose (T is private-purpose, U all other long-term, V short-term), and interest on utility debt (I91-I94) gives no principal, so utility debt can't be separated honestly. Instead every city page says the debt includes utility debt and, from the city's own Census record, which utilities it runs (Austin: water and electric; Los Angeles: water, electric and transit), and that debt per resident isn't comparable between cities that run utilities and cities that don't. The site doesn't rank or compare cities by debt.
- **Population:** same year as the record, from the same vintage 2025 file.

## Missing is never zero: fields a government didn't report

A field with none of its items is a real zero only if the government could plausibly have had none. The rule is in `pipeline/lib/missing.ts`, and the cities pipeline (`pipeline/cities/record.ts`) and the state pipeline (`pipeline/census/missing.ts`) both use it. A field with no items this year is `not_reported`, and its receipt note says why, when either:

- **The year before:** the same government's same field held at least 1% of its total in the previous survey year: general revenue for revenue fields and debt, and general expenditure for spending fields. A figure that size doesn't drop to nothing in one year. Cities compare with the 2023 Individual Unit File, and states with their own previous year.
- **Size, for debt only:** the government serves 100,000 people or more. Every state and large city has some debt outstanding.

Only the year before counts, not the year after. A field that first appears the next year is usually new or newly classified, so the zero before it is real. Oregon is the example: Census coded its new corporate activity tax as a business license tax (T22, $1.23 billion) in 2021 and as a gross receipts tax (T09) from 2022, so Oregon's 2021 general sales tax really is zero. Checking the year after as well would have marked it.

Every case the rule changes (December 2026 data):

| Government | Field | Before | Now | Why |
| --- | --- | --- | --- | --- |
| Columbus, OH (survey 2024, fiscal year ending December 31, 2023) | debt outstanding | $0 | not reported | No debt items at all (44T, 49U, 64V, and no 19U, 29U or 39U either), after $5,332,245 thousand in survey 2023. Columbus serves 919,569 people, so the size rule applies too. |
| Mesa, AZ (survey 2024, fiscal year ending June 30, 2024) | federal aid | $0 | not reported | No B items, after $45,157 thousand (B89) in survey 2023, 4.9% of that year's general revenue. |
| Minneapolis, MN (survey 2024, fiscal year ending December 31, 2023) | housing and community development | not applicable ("the city does not provide this service itself") | not reported | No E50, F50 or G50 items, after $48,767 thousand (F50, construction) in survey 2023, 4.2% of that year's general expenditure. Saying the city doesn't provide the service went further than the data. |

The state records have no cases: no state or state-and-local record has a field that vanished after holding 1% or more of its total, and every state reports debt. Below the 1% line the zeros stay, for example Omaha's federal aid ($116 thousand in survey 2023, 0.01% of revenue), Denver's hospitals ($27,229 thousand, 0.57% of spending) and Ohio's 2014 corporate income tax ($262 million in 2013, 0.44%: Ohio replaced its corporate franchise tax with the commercial activity tax). `tests/cities/missing.test.ts` checks the rule and pins this list.

## Judgment calls for review

1. **Population for consolidated city-counties.** Where the city government is also the county government for a county larger than the city (Jacksonville and Duval County, Indianapolis and Marion County, Louisville and Jefferson County, Nashville and Davidson County, Honolulu and Honolulu County), per-person figures use the county's population, because the government's county services and taxes reach the whole county (decided by the lead, 2026-12-12). Each such record says so in a note. Census's own directory is inconsistent here (it shows the balance for Indianapolis and Nashville and the county for Louisville and Honolulu). Every city whose county area has no county government in Census's directory must have an entry in `pipeline/cities/governments.ts`, with the decision and a note shown on the record; the run fails otherwise. Elsewhere (San Francisco, Denver, Philadelphia, New York City, Baltimore, Virginia Beach, New Orleans, Anchorage, Boston, Bridgeport, Providence) the place population is used.
2. **Who runs what.**
   - `direct` means Census records the city's own spending on the service. For K-12 and higher education it also needs a school system or college that Census's 2024 government units list ("DEP School Dist" tab) counts as part of the city, because cities fund education programs without running schools (Seattle, San Antonio, Louisville, Phoenix).
   - `separate_body` is used only for K-12: if no school system is part of the city, its public schools are run by another government.
   - Everything else without the city's own spending is `unknown`, because the data doesn't show whether a county, a district, a company or no one provides it.
   - `not_provided` is never used.
   - The table linking school systems to cities is `pipeline/cities/schools.ts`. Census's list doesn't name parent governments, so the IDs are listed by hand and checked against the list (state, unit type, and no municipal system in one of our cities left out).
3. **Providence schools.** Census's 2024 units list classes the Providence Public School District as dependent on the state, but Census's finance data puts its spending in the city's record. It is marked `direct` with a note.
4. **Small amounts count.** A city with any spending on a service is `direct` for it, however small (for example Austin's public welfare). The amounts are in the record.
5. **J19 (scholarships and other subsidies)** goes to higher education, as in the state mapping. It appears for Columbus (10,195) and New York City (142,159).
6. **Aid from other local governments** (D89) goes to `local_aid`, which the schema describes as revenue "for state governments". For a city it means payments from a county, school district or other local government.
