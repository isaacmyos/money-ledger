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
- **Fiscal year:** Census's survey year 2024 covers fiscal years ending July 1, 2023 through June 30, 2024. Each record's `fiscalYear` is the year the city's fiscal year actually ends: 2024 for June-year cities, 2023 for the 25 cities whose fiscal year ends between July and December (Minneapolis, Chicago, Dallas and others). The directory's own "fiscal year ending" field carries the survey year, not the real one (Minneapolis reads 12/31/24 in the 2024 file), and Minneapolis's 2024 Census sales and franchise taxes equal its 2023 ACFR to the thousand, which confirms the rule. Each record's first note states the exact end date.
- **Basis:** `census_general`, scope `city_government`. The mapping is the state pipeline's (`pipeline/census/mapping.ts`), unchanged; it includes L89 (payments to the state government, which only local governments report) in "other". Receipts for fields point to `data/mappings/census-general.json`.
- **Totals** are computed with Census's letter rules (general revenue: T, B, C, D, U and current charges; general expenditure: direct general spending plus payments to other governments), independently of the field lists, so a code left out of every field, or put in two, breaks the sum. Parts add up to totals exactly; no remainder is needed because every figure is a sum of the same items.
- **Missing, zero, not applicable, outside basis:** Census lists only non-zero items, so a field with none is a real zero (Minneapolis's income tax). A spending function for a service the city doesn't provide itself, with no items, is `not_applicable`. Utility, transit and insurance trust fields are `outside_basis`.
- **Population:** same year as the record, from the same vintage 2025 file.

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
