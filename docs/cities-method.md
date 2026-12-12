# Cities: list, sources, basis and judgment calls

How `pipeline/cities/` builds `data/places/<id>.json` for 64 cities, with one record for each Census survey year 2012-2024, `data/cities.json` (the list, with the reason for each city) and `data/sources/cities.json`. Run it with `npx tsx pipeline/cities/run.ts` (add `--offline` to use only cached raw files).

## The list

- **Rule:** every incorporated place with 500,000 or more residents on July 1, 2025, plus the largest incorporated place in each state, from Census's vintage 2025 city and town estimates (`sub-est2025.csv`). That gives 38 places of 500,000+ outside DC (Raleigh crossed the line in 2025, at 506,306), 50 state-largest places, and 64 cities in all.
- **Consolidated cities** are ranked by their balance, as Census ranks them, and recorded as their consolidated government: Nashville (`4752004`, ranked on the balance `4752006`), Louisville (`2148003`) and Indianapolis (`1836000`).
- **Hawaii** has no incorporated places. Its city government is the City and County of Honolulu, recorded as `1517000`, the FIPS place code Census's finance directory gives it. The Urban Honolulu CDP (`1571550`) is a statistical area with no government and is listed as excluded.
- **DC** (`1150000`, "Washington city") is a state-equivalent with one government, covered by the state pipeline, and listed as excluded.

## Finances

- **Source:** Census Annual Survey of State and Local Government Finances, Individual Unit File for every survey year 2012-2024: the directory (`Fin_GID_<year>.txt` for 2012-2016, `Fin_PID_<year>.txt` from 2017) and `<year>FinEstDAT_*.txt` (items, thousands of dollars). Each city has one record per survey year (below, "Every survey year"). The list (`data/cities.json`) names the newest survey year that includes the city's government, trying 2024, then 2023, then 2022; all 64 are in 2024, and "who runs what" comes from that year.
- **Matching a city to its government:** each survey year, the city-type (type 2) government whose FIPS state is the city's and whose FIPS place code is the city's (or, for a balance, the balance's). Exactly one must match, and it must then pass the identity checks below.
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
- **Population:** same year as the record: Census's 2010-2020 intercensal city and town estimates (`sub-est2020int.csv`) for 2011-2019, and the vintage 2025 file for 2020 on. For consolidated city-counties, the county's population from the same files, as before.

## Every survey year, 2012-2024 (December 2026)

Each city file holds 13 records, one per Census survey year, oldest first. Coverage: all 64 cities are in all 13 years (832 of 832 city-years), including the sample years (2013-2016, 2018-2021, 2023-2024): the 64 are large enough that Census surveys them every year. No record is missing.

- **A year without the city** would be a record whose every figure is `not_reported`, with a note saying Census's file for that year has no record for the government (`buildMissingRecord` in `record.ts`), never zero. It isn't used today. In a Census of Governments year (2012, 2017, 2022) a missing city fails the run, because those years cover every government.
- **Census changed its ID scheme in 2017.** 2012-2016 IDs are 14 characters and number the states 01-51 alphabetically (Minnesota is 24, Hawaii 12), with Census's own county-area codes; from 2017 they are 12 characters and start with the FIPS state. Huntsville is `01204500100000` through 2016 and `012089207520` from 2017. So a city is never followed by its ID: it is found each year by its FIPS state and place code, which the 2012-2016 directory carries in separate fields. Within each scheme every city keeps one ID (tested). The pitfall is real: before 2017 an ID starting with 27 is Montana, not Minnesota, and an ID starting with 17 is Kansas, not Illinois; `17207200400000` is "MINNEAPOLIS CITY" in Ottawa County, Kansas.
- **Identity, every year** (`identity.ts`, run and `tests/cities/reconciliation.test.ts`): the government's name must equal its 2024 name, its county must equal its 2024 county (or a recorded earlier name: "Anchorage City and Borough" before 2017; "Fairfield" for Bridgeport before 2017, before Connecticut's planning regions), and the population Census's directory gives must be within 15% of the Census estimate for the year it names, for the place, the balance or the counties a city-county serves (the directory uses one or another). The largest gap in any year is 9.7% (Charleston, WV). A test shows Minneapolis, Kansas fails all three.
- **One broken directory line.** Census's 2018 and 2019 directories print a Kansas school district (WSU Campus of Applied Sciences and Technology, `205173224962` in 2017) with an 11-digit ID. It has no items; the parser skips exactly that line and refuses any other malformed one.
- **Payments to other governments by function.** Before 2022 Census split a city's payments to the state (L codes) by function, and the files hold a few payments to other local governments (M24 fire, M92 electric utility) that the shared mapping doesn't list. `CITY_EXTRA_ITEMS` (`mapping.ts`) puts each in its function's field, as the shared mapping does for M codes, and payments toward utilities (L91, L93, L94, M92) in "other", as it does for M91 and M94. Census's letter rules count all of them in general expenditure, so totals are unchanged. A record holding one lists the field's items in full on its receipt, with a note, because the shared table doesn't have them. The largest: New York City's payments to the state for public welfare (L67, $6.0 billion in survey 2012).
- **Memphis City Schools** was part of the City of Memphis in Census's files until it merged into Shelby County Schools in July 2013: survey years 2012 and 2013 hold about $1.1 billion a year of K-12 spending (E12), and later years none. Those two records carry a note (`FORMER_CITY_SCHOOL_SYSTEMS` in `schools.ts`); "who runs what" describes the city now (schools run by a separate body). The check that flags a city spending over 20% on K-12 without a school system of its own now counts only the city's own spending (E, F, G 12): Huntsville's payment to its school district (M12, $124 million in survey 2015) is not a school system.
- **Records Census estimated.** 50 of the 832 city-years have half or more of their items imputed by Census (flag `I`), 29 of them entirely, such as Austin in survey years 2017-2021, Tucson 2018-2021, Wilmington 2021-2024 and Charleston, WV in most years. They are Census's published estimates for governments that didn't respond, shown as values with the existing note ("Census estimated N of the M items..."), as the 2024 records already were.
- **Fiscal year.** The same rule labels every year. It is checked against audited figures in earlier years too: Minneapolis's franchise taxes (T15) equal its ACFR's for the calendar year before the survey year in survey 2016 (30,118, calendar 2015; 2016 was 29,515) and 2020 (32,370, calendar 2019; 2020 was 31,181), from the City's 2020 ACFR on the FAC (report 2020-12-CENSUS-0000186308, Schedule 2). Both cases are in `tests/cities/fiscal-year.test.ts`.
- **Census's own totals.** Besides the 2022 check (Honolulu equals Hawaii's published municipal totals), Census's 2012 and 2017 state-by-level files (`12statetypepu.txt`, `17statetypepu.txt`, level 6, municipal governments) must equal Honolulu's items for those years exactly, item by item (90 and 102 items). They do. The 2017 file comes from the same October 2024 release as the 2017 unit file; the later GS00LOCALFIN bulk table, which revised 2017-2021, is not used for those years. Sample years publish no municipal level, so there is no published check for them beyond the item-by-item test against the unit files.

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

The earlier survey years (2012-2023, added December 2026) add 27 cases, all by the year-before rule. Apart from Columbus 2024, the only city-year with no debt items is Charleston, SC in survey 2018, which the size rule would also catch. In survey 2012 there is no year before in the series, so only the size rule can apply.

| City | Survey year (fiscal year) | Field | The year before ($ thousands) | Share of that year's total |
| --- | --- | --- | ---: | ---: |
| Atlanta, GA | 2013 (2013) | k12 education | 20,196 | 1.3% of general expenditure |
| Atlanta, GA | 2016 (2016) | housing community development | 17,914 | 1.1% of general expenditure |
| Charleston, SC | 2018 (2017) | debt outstanding | 26,301 | 10.0% of general revenue |
| Charleston, SC | 2019 (2018) | natural resources | 15,581 | 8.5% of general expenditure |
| Cheyenne, WY | 2013 (2013) | federal aid | 4,775 | 5.0% of general revenue |
| Detroit, MI | 2017 (2017) | local aid | 42,793 | 2.2% of general revenue |
| Huntsville, AL | 2017 (2016) | k12 education | 20,974 | 5.0% of general expenditure |
| Las Vegas, NV | 2021 (2021) | natural resources | 36,190 | 3.3% of general expenditure |
| Mesa, AZ | 2022 (2022) | local aid | 24,677 | 2.9% of general revenue |
| Minneapolis, MN | 2017 (2016) | local aid | 94,010 | 7.9% of general revenue |
| Minneapolis, MN | 2019 (2018) | local aid | 35,614 | 2.8% of general revenue |
| New Orleans, LA | 2017 (2016) | health | 28,197 | 1.8% of general expenditure |
| New Orleans, LA | 2018 (2017) | corrections | 76,688 | 5.3% of general expenditure |
| New Orleans, LA | 2021 (2020) | corrections | 85,773 | 4.7% of general expenditure |
| Oklahoma City, OK | 2013 (2013) | k12 education | 21,107 | 2.5% of general expenditure |
| Philadelphia, PA | 2022 (2022) | k12 education | 294,195 | 3.5% of general expenditure |
| Salt Lake City, UT | 2014 (2014) | federal aid | 8,499 | 1.5% of general revenue |
| Salt Lake City, UT | 2014 (2014) | state aid | 10,189 | 1.8% of general revenue |
| Salt Lake City, UT | 2014 (2014) | highways | 38,186 | 7.1% of general expenditure |
| Salt Lake City, UT | 2014 (2014) | parks recreation | 21,048 | 3.9% of general expenditure |
| San Francisco, CA | 2018 (2018) | higher education | 195,364 | 1.9% of general expenditure |
| Sioux Falls, SD | 2015 (2014) | natural resources | 5,218 | 1.7% of general expenditure |
| Tucson, AZ | 2017 (2017) | local aid | 61,782 | 7.0% of general revenue |
| Wichita, KS | 2019 (2018) | local aid | 58,660 | 9.0% of general revenue |
| Wichita, KS | 2022 (2021) | federal aid | 19,390 | 3.9% of general revenue |
| Wilmington, DE | 2017 (2017) | individual income tax | 57,554 | 28.0% of general revenue |
| Wilmington, DE | 2022 (2022) | federal aid | 3,901 | 1.6% of general revenue |

The state records have no cases: no state or state-and-local record has a field that vanished after holding 1% or more of its total, and every state reports debt. Below the 1% line the zeros stay, for example Omaha's federal aid ($116 thousand in survey 2023, 0.01% of revenue), Denver's hospitals ($27,229 thousand, 0.57% of spending) and Ohio's 2014 corporate income tax ($262 million in 2013, 0.44%: Ohio replaced its corporate franchise tax with the commercial activity tax). `tests/cities/missing.test.ts` checks the rule and pins both lists.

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
7. **One "who runs what" for all years.** It describes the city in its newest survey year (2024) and applies to the file, so an earlier year's spending on a service the city no longer provides stays a value, and a field the city has no items for in an earlier year is `not_applicable` only where the 2024 status isn't `direct` (otherwise it is a real zero, or not reported by the missing-value rule). Memphis's schools (2012-2013) are the one large case, and their records say so.
8. **Imputed years are shown.** City-years that Census estimated entirely (29) or mostly (21 more) are Census's published figures for non-respondents, so they are shown as values with a note, not as not reported. A reviewer may prefer to hide them from trend charts. Every city record also carries `imputedShare` (`schema/types.ts`, built by `pipeline/cities/estimated.ts`): the items Census estimated and all items, their share, the share of general revenue and spending dollars in estimated items, and `mostlyEstimated` when either share is half or more (50 city-years, among them Salt Lake City 2024 and Austin fiscal 2016-2021 and 2023), so a page can say so next to the headline (site review round 2, I1 and B2). Records whose figures Census is known to understate, from a check against the city's audited report, carry `understates` (field and first-screen sentence, built by `pipeline/cities/understated.ts`), and pages treat them the same way: Minneapolis fiscal 2021-2023, whose housing and community development spending Census counts only as construction ($54.4 million, $48.8 million, none) against audited community planning and economic development expenses of $194.2, $228.5 and $198.4 million (`docs/data-anomalies.md`). The note's wording is neutral: "Census estimated N of the M items in this record; it had no survey response from the city for them." **Debt is the weakest estimate** (review round 2, R2-I3). Debt is a stock, and where a city didn't report it Census carries it forward: the year's opening debt (19U) is the year before's closing debt, less the last reported retirement (39U), with no new borrowing. So estimated debt runs down every year and jumps when the city reports again: Austin's debt goes $6.45 billion (fiscal 2015), $5.39, $4.34, $3.28, $2.22 and $1.16 billion (fiscal 2016-2020: long-term debt, 49U, falls by exactly $1,043,309 thousand each year, the retirement Austin last reported, for fiscal 2015), then $7.44 billion in fiscal 2021. Tucson and Charleston, SC run down the same way. Each of the 53 city-years with imputed debt carries a note (`estimatedDebtNote` in `pipeline/census/data-notes.ts`): 40 that follow this run-off say so and name the amount subtracted, the other 13 say the change may come from the estimate, and the first reported year after an estimate says the year before was one. The values are still shown, as for other imputed items; showing debt as not reported in those years is the alternative the reviewer suggested.
9. **Payments to other governments by function before 2022** (L and M codes the shared mapping lacks) go to the field of their function (`CITY_EXTRA_ITEMS`). The alternative, putting them all in "other" as Census's 2022-on L89 is, would make those years' function figures comparable with 2022-2024 but hide, for example, New York City's $6 billion of welfare payments to the state.
