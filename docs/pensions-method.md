# Public pensions: method, coverage and spot checks

`npx tsx pipeline/pensions/run.ts` (add `--offline` to build from the cache) writes one file per state (`data/pensions/<fips>.json`, 51 files) and per city (`data/pensions/<city id>.json`, 64 files), the reconciliation extract `data/pensions/census-summary-tables.json`, `data/sources/pensions.json` and `data/raw-manifests/pensions.json`. The shapes are in `schema/pensions.ts`. The site doesn't read these files yet.

## What is covered

**Source.** The US Census Bureau's Annual Survey of Public Pensions (ASPP): state- and locally-administered **defined-benefit** pension systems. All files come from www2.census.gov and are public domain.

| Piece                                                                                         | Years     | Census file                                                     |
| --------------------------------------------------------------------------------------------- | --------- | --------------------------------------------------------------- |
| State totals, by level (all systems; state-administered; locally administered)                | 2012-2025 | `GS00PENSION.zip` (data.census.gov table GS00PENSION)           |
| Each system's figures, government type and sampling weight                                    | 2017-2025 | `ASPP_Unit_File_<year>.dsv` (2020: `.xlsx`, see below)          |
| Each system's sponsoring government (2019 sample) and Census's government directory (2016)    | -         | `2019asppidsfile.txt`, `Fin_GID_2016.txt`                       |
| First-release summary tables, for reconciliation (2012, 2017, 2021) and revision notes (2022-2024) | -    | `2012asppsummary.xlsx`, `ASPP_<year>_Summary.xlsx`, `2023ASPPsummary.xlsx` |

**Per state, per year (2012-2025), for each of the three levels:**

- **Assets**: total cash and investments the systems hold (Census line "Total cash and investments").
- **Employee contributions** and **government contributions**: money paid into the systems during the year by workers and by their employers.
- **Benefits paid**: pension payments during the year (withdrawals of contributions by people who leave are not included).
- **Active members**: people now working and earning a pension.
- **Beneficiaries**: people receiving regular payments: retirees, disabled members and survivors. This is the closest Census line to "retired".
- **Number of systems.**
- **Who runs the systems**: the state-administered share of systems and of assets.
- Census's coefficient of variation for each figure (zero in Census of Governments years, 2012, 2017 and 2022, and for state systems, which are always counted in full).

**Per system (2017-2025):** the same figures, the system's sampling weight, which figures Census estimated (imputed), and the funded status the plan reported (below). State files list every state-administered system; city files list the city government's own systems.

**Not covered:** defined-contribution plans (401(k), 403(b), 457), retiree health benefits (OPEB), the federal government's pension plans, and Social Security. Local systems that don't belong to one of the 64 city governments (county, school district, transit, port and other special-district systems) are in the state's "local" totals but are not listed one by one.

**Survey year.** Census's year Y covers fiscal years ending July 1 of Y-1 to June 30 of Y; a system whose year ends later (December, say) is counted with its previous fiscal year. State systems in Alabama and Michigan (years ending September 30) and Texas (August 31) are counted through that date. In 2012, 2017 and 2022 (Census of Governments) every system is counted; in other years local systems are a sample, weighted up to state totals.

## Funded status

**Public Plans Data (Boston College CRR) was not used.** Its API (`https://publicplansdata.org/api/`) answers with CSV from this workspace, so it is reachable. Its terms of use (`https://publicplansdata.org/terms-of-use/`, read 2026-12-12) allow copying and distributing its materials "for non-commercial purposes" with credit, and say "Modification or use of these materials for any other purpose may be a violation of copyright." This project's data is redistributed for any reuse, and building state totals modifies the data, so the terms don't allow the reuse we need. We took nothing from it. Written permission (info@publicplansdata.org) would change that.

**Census has funded status per plan.** The 2017-2025 unit files carry the plans' GASB Statement 67 figures (items RP01-RP21), which Census collects but doesn't add up or publish in its tables. We use two of them:

- **Fiduciary net position** (RP01): the plan's assets, net of what it owes, at its measurement date.
- **Total pension liability** (RP15): the present value of benefits already earned, by the plan's own actuarial assumptions and discount rate.
- **Unfunded liability** = total pension liability minus fiduciary net position (GASB calls it the "net pension liability"). **Funded ratio** = fiduciary net position / total pension liability.

These are accounting measures under GASB 67, not the actuarial funding valuation a plan uses to set contributions; the two often differ. Census's own ratio item (RP17) is not used: it is a fraction in 2017, a percentage from 2023, and has values like 780 in 2021. Its net pension liability item (RP16) is not used either; ours is computed from RP01 and RP15.

Checks before a plan's figures go into a total:

- A zero liability, or a zero net position beside real assets, is treated as not reported (Census codes many blanks as 0).
- A net position more than 50% away from the plan's cash and investments is left out with a note (Illinois Municipal Retirement Fund 2025: net position $108.1 billion beside $55.3 billion in assets).
- A funded ratio above 200% is left out with a note.
- The second listing of a fund Census lists twice is left out (see "Known problems").

**State funded status** sums the state-administered systems that pass, for each year 2017-2025, and says how many systems and what share of assets that covers (`assetsCovered`), with every system left out and why. Local systems are summed only for the 64 cities. Where coverage is low, the ratio describes only the reporting systems: in 2025 it covers under half the assets in Massachusetts (1%), Nebraska (14%), Michigan (28%), Tennessee (47%) and Illinois (48%), and none in Hawaii or New Jersey.

## Cities

A city's systems are those Census files under the city government. The 2019 id file gives each system's government code in Census's older 14-digit system; its first nine digits name the sponsoring government. Census's 2016 government directory (`Fin_GID_2016.txt`), in the same code system, gives each city government's nine digits, found by the name Census's finance files use for the city (data/cities.json) or by its FIPS place code. Every system with that code belongs to the city, whatever its name: Philadelphia's "MUNICIPAL PENSION", Providence's "EMPLOYEES RETIREMENT SYSTEM". Census also files some city-owned bodies' plans under the city (Los Angeles Water and Power, Denver Water, Nashville Electric Service, Memphis Light Gas and Water, the Dallas-Fort Worth airport board under Dallas); they stay as Census has them.

Twelve systems absent from the 2019 sample are added by name in `pipeline/pensions/cities.ts`, each checked against the unit files: Bridgeport police plan B; three Wilmington non-uniformed plans; New Orleans fire and police; Kansas City police civilian employees; Philadelphia city fire and police (2017 only); the Dallas Police and Fire supplemental plan; Seattle police relief and firemen's pension. Left out on purpose: other places that share a city's name (North Little Rock, Jacksonville Beach, East Providence, South Burlington, West Chicago, Houston Mesa fire district), county systems, school districts and special districts (Chicago teachers, CTA, MARTA, RTD and others are separate governments), and three bodies with no parent code (Wilmington Parking Authority, Wilmington Parks Trust Commission, Memphis City School Board).

**Result:** 48 cities have 110 systems between them. 16 have none in Census's 2017-2025 files: Huntsville, Mesa, Honolulu, Boise, Portland (ME), Minneapolis, Jackson, Billings, Las Vegas, Albuquerque, Raleigh, Columbus, Charleston (SC), Salt Lake City, Virginia Beach and Cheyenne. Their workers are in state-administered systems (Hawaii, Maine, Mississippi, New Mexico and Wyoming have no local systems at all) or in county or other local systems; those are counted in the state's figures, not the city's.

**City totals** add up the city's systems for a year only when every system expected that year is in Census's file and reports the figure; otherwise the total is not reported and the year's notes name what is missing. A system is expected from its first to its last appearance, and through 2025 if it was in the 2022 Census of Governments. 44 cities have 2025 totals.

## Missing is never zero

- A level with no systems (Census flags the count X, or gives no rows: no state-administered systems in the District of Columbia; no local ones in Hawaii, Maine, Mississippi, New Mexico, Wyoming) is `not_applicable`.
- A figure Census doesn't give (flag N, or no row) is `not_reported`, with a note.
- A reported zero is `not_reported`, with a note, when the same figure was at least 1% of the state's total the year before (the rule in `pipeline/lib/missing.ts`). This catches South Dakota's state systems with no active members in 2021 after 41,325 in 2020, and four local figures: Alaska's active members (2019) and government contributions (2021, after $75 million), and South Dakota's active members (2016) and beneficiaries (2017). The state-and-local total that includes such a figure is not reported either.
- A system missing from a year's unit file has no entry for that year; it is never a zero.

## Reconciliation

The pipeline fails unless:

- the unit files, each row multiplied by its weight and summed as Census's file layout says, equal GS00PENSION's state totals **to the dollar**, for every state, level and figure, in all nine years 2017-2025 (sums are exact, in millionths; Missouri's 2024 active members sum to exactly 280,719.5, which Census rounds up);
- GS00PENSION equals Census's summary tables **to the thousand dollars** (and to the person or system) for every state, level and figure in **2012, 2017 and 2021**. These extracts are committed in `data/pensions/census-summary-tables.json`, and `tests/pensions/data.test.ts` checks every state file against them in CI. `tests/pensions/reconciliation.test.ts` re-reads the raw files where `data/raw/pensions/` exists.

Two Census quirks the rules allow for, both documented in the code: in 2022 Census's totals count only item RX60 as government contributions to local systems (the layout's RX60 + RX70 misses 15 published lines, by up to $4.8 million in Connecticut); and the 2021 summary table prints 0 systems where the time series flags none (X).

**Revisions.** The 2022, 2023 and 2024 summary tables differ from the time series: Census revised those years after first publishing them. We use the time series, which matches the unit files, and each affected state-year says how many figures changed, with the largest example.

## Known problems in Census's data (shown as published, with notes)

- **A fund listed twice.** Illinois's Firefighters' Pension Investment Fund appears as 250759 and 251547 in 2023-2025 with the same benefits paid to the dollar ($604,759,988 in 2025) and the same or nearly the same assets ($10.2 billion in 2025, about 4% of the state's total). Colorado's FPPA statewide plan appears as 244176 and 252446 in 2025. Census's state totals likely count them twice. Rule: two systems in a state, both with at least $1 billion in reported (not estimated) assets, the same benefits paid and assets within 1%.
- **Systems missing from a year.** Chicago's police fund is not in the 2022 file; the Dallas Employees' Retirement Fund is not in the 2023-2025 files. City totals for those years are not reported.
- **Odd single-year figures.** A system whose assets in a year are less than a fifth or more than five times its figures on both sides gets a note (the Dallas Employees' Retirement Fund shows $89 million in 2021, between $3.7 billion in 2020 and $3.9 billion in 2022).
- **Breaks in the count of systems.** Nationally Census counts 3,972 systems in 2014, 6,299 in 2015, 5,529 in 2017 and 4,394 in 2022, without explanation. Illinois's local systems drop from 648 in 2021 to 14 in 2022, the year its downstate police and firefighter funds' investments moved to two statewide investment funds, which Census counts as state-administered (Census doesn't say why the local funds left its count). Illinois's "state share" jumps with it.
- **The 2020 .dsv file is the 2019 file.** Census's `ASPP_Unit_File_2020.dsv` holds 2019 rows (its year column says 2019 and its sums equal the 2019 totals), so 2020 is read from `ASPP_UnitFile_2020.xlsx`.
- **Estimated figures.** Census imputes figures for systems that didn't respond; many small systems then carry identical figures. Each system-year lists the figures Census estimated (`estimated`).

## Plain-English terms

- **Defined-benefit pension**: a pension that pays a set amount for life, based on salary and years worked, whatever the investments earn.
- **State-administered / locally administered**: who runs the system, not who employs the members. Many city and school workers are in state-administered systems.
- **Cash and investments (assets)**: what the system holds to pay future benefits.
- **Active members**: workers now earning a pension. **Beneficiaries**: people receiving regular payments (retirees, disabled members, survivors).
- **Total pension liability**: today's value of the pensions workers and retirees have already earned.
- **Unfunded liability**: the part of that liability not covered by the plan's assets.
- **Funded ratio**: assets (fiduciary net position) divided by the liability; 100% means fully funded on the plan's own assumptions.
- **Census of Governments year**: 2012, 2017, 2022: Census counts every system. Other years are a sample.

## Spot checks (2026-12-12)

Each figure was recomputed outside the pipeline (awk over the raw GS00PENSION rows and unit files) and matched the committed files.

### Minnesota (state, 27)

- 2025, all systems: $103,807,581,269 in cash and investments; 421 systems; 358,337 active members; 269,537 beneficiaries. State-administered: 9 systems with $101,541,152,000 (97.8% of assets). Matches GS00PENSION lines PP0017, PP0037, PP0039 and PP0041.
- The 412 local systems hold 2.2% of assets. In the 2022 census, 441 of Minnesota's 443 local systems are firefighter relief associations by name (440 "fire ... relief", plus Prinsburg Firemens Association).
- Funded status 2025, state-administered: 90.2% ($99.3 billion of $110.1 billion; $10.8 billion unfunded) from 7 of 10 systems holding 97.8% of assets. Left out: MSRS Correctional and PERA Volunteer Firefighter (no liability reported) and the University of Minnesota supplemental plan (not in the 2025 file). By plan: PERA General 90.8%, Teachers 84.5%, MSRS State Employees 98.4%, PERA Police and Fire 91.8%.
- Minneapolis (2743000): Census's 2017-2025 files list no system under the city government (code 242027020); its workers' pensions are in the state figures.

### Illinois (state, 17)

- 2025, all systems: $261,150,339,944; 41 systems (9 state, 32 local); 641,858 active members; 600,460 beneficiaries. State-administered share of assets: 84.2%. Matches GS00PENSION.
- 2025 includes the Firefighters' Pension Investment Fund twice ($10.2 billion each listing); the state-year notes say so.
- Funded status 2025, state-administered: 47.1% ($102.4 billion of $217.4 billion; $114.9 billion unfunded), but only from the Teachers' Retirement System (47.7%) and the State Universities Retirement System (45.5%), 48% of assets. Left out: the Judges', General Assembly and State Employees' systems and the firefighter fund (no liability reported), IMRF and the police investment fund (net position far from assets), and the firefighter fund's second listing.
- Local systems: 648 in 2021, 14 in 2022 (see "Known problems").

### Chicago (1714000)

- Census code 142016016 ("CHICAGO CITY"): four funds: Municipal Employees', Laborers', Policemen's and Firemen's Annuity and Benefit Funds. Chicago Public Schools teachers (a school district) and the CTA (a special district) are separate governments.
- 2025: $9,967,706,405 in cash and investments; $2,715,043,236 in benefits paid; 57,934 active members; 49,586 beneficiaries. Funded 25.4%: $12.4 billion of $49.0 billion; $36.5 billion unfunded. Recomputed from the four funds' RZ01, RX40, RJ10, RP01 and RP15 rows.
- 2022 totals are not reported: the police fund is missing from Census's 2022 file.

### New York City (3651000)

- Census code 332031001 ("NEW YORK CITY"): six systems: NYCERS, Teachers' Retirement System, Board of Education Retirement System, Police Pension Fund, Fire Department Pension Fund, and the Department of Street Cleaning fund (closed; $17,195, all estimated).
- 2025: $305,152,080,195 in cash and investments; $18,383,902,183 in benefits paid; 347,119 active members. Funded 89.1% from five systems ($268.1 billion of $300.9 billion; $32.7 billion unfunded); the street cleaning fund reports no liability.

### Providence (4459000)

- The name says only "EMPLOYEES RETIREMENT SYSTEM" (id 112812); Census's 2019 code 402004004 is "PROVIDENCE CITY" in its 2016 directory, so it is the city's.
- 2025: $526,263,000 in cash and investments (up from $325,652,000 in 2022). Funded status: 23.2% in 2022 ($1.33 billion unfunded); the plan reported no GASB figures to Census in 2023-2025, so those years are not reported.
