# Workforce: state and local government employees and payroll

How `pipeline/workforce/` builds `data/workforce/`: employees and March payroll, by government function, for the 50 states and DC (the state government, and state and local governments combined) and the 64 cities in `data/cities.json`, every year 2012-2025. Run it with `npx tsx pipeline/workforce/run.ts` (add `--offline` to build from the cached raw files only; an offline rerun rewrites nothing). The shape is `schema/workforce.ts`; the tests are `tests/workforce/`.

## What ASPEP is

The Census Bureau's **Annual Survey of Public Employment & Payroll** (ASPEP) counts the civilian employees of every state government and of local governments (counties, cities, townships, special districts and school districts), and their gross pay, by government function. Federal employees are not in it. Its 2025 methodology (`data/sources/workforce.json`, `workforce-aspep-methodology-2025`) defines the terms used here:

- **Timing.** Employees and payroll are for "the pay period including March 12" of the survey year. Every record says so: `payPeriod: "March 2024"`. A March snapshot misses seasonal staff hired for the summer and counts people on paid leave.
- **Employees** are everyone paid for personal services, including paid elected officials and people on paid leave. Unpaid officials, pensioners, people paid by fee and contractors (and their employees) are not employees.
- **Full-time and part-time** follow each government's own definition of full-time hours.
- **Payroll** is gross pay (salaries, wages, fees, commissions, bonuses) for one 31-day month of March, in whole dollars, not adjusted for inflation. Census converts other pay periods to March (a two-week payroll times 31/14). It does not include benefits or employer pension contributions.
- **Payroll is not annualized.** Census publishes March payroll in every table and file used here and does not multiply it by 12, so neither do we: fields are named `fullTimeMarchPayroll`, `partTimeMarchPayroll` and `totalMarchPayroll`, and the derived average is `averageFullTimeMarchPay` (one month's pay). Twelve times March would overstate pay in places with summer breaks and understate it where March has no bonus, so it is left to the reader.
- **Full-time equivalent (FTE)** is Census's estimate of full-time employees plus part-time employees in full-time terms. Through 2018 Census computed it from part-time hours; from 2019 it no longer collects hours and estimates FTE with a model fitted to 2014-2018 data. So FTE from 2019 on isn't strictly comparable with earlier years.
- **Sample and census years.** Years ending in 2 and 7 (2012, 2017, 2022) are a Census of Governments and cover every government. Other years survey all 50 state governments, DC, every Hawaii local government, and a sample of about 11,000 other governments; Census's state-and-local figures for those years are estimates with coefficients of variation (published in the tables, not stored here). All 64 cities are in every year's sample.

## Sources

| What | Census file | Years |
| --- | --- | --- |
| States: state government | Published time-series table GS00EMP02 (data.census.gov `GOVSEMPTIMESERIES.GS00EMP02`), bulk download `GS00EMP02.zip` | 2012-2025 |
| States: state and local | Published time-series table GS00EMP01, `GS00EMP01.zip` | 2012-2025 |
| Cities | Individual Unit Files, one zip per year: `<yy>empid` (directory) and `<yy>empst` (lines) | 2012-2025 |
| Reconciliation | Per-year published state tables: `12emptot.dat` and `13empest.dat` ("Total - Estimates", in the 2012 and 2013 downloadable-data zips); `2020_state.xlsx`, `2020_state_and_local.xlsx`, `2021_state.xlsx`, `2021_state_and_local.xlsx` | 2012, 2013, 2020, 2021 |
| Population | Census city and town estimates: SUB-EST2020INT (2012-2019) and vintage 2025 SUB-EST2025 (2020-2025), the same files the cities pipeline uses | 2012-2025 |
| Definitions | `25_methodology.pdf` | 2025 |

Every file is downloaded once into `data/raw/workforce/` (not committed), with its sha256 in `data/raw-manifests/workforce.json`; each is a source in `data/sources/workforce.json`. 2025 is the latest year: the 2025 unit files are dated April 2026, and the time-series tables (May 2026) include 2025.

**Why the time-series tables, not the per-year workbooks, for states.** The per-year workbooks for 2022 and 2023 are marked "Preliminary Data Released" (June 2023, May 2024) and Census revised those years afterwards: 1,583 of the 1,938 state lines of the 2022 state-and-local workbook differ from the current time series (193 of 1,900 for state governments), and 1,664 (358) for 2023. There are no per-year workbooks for 2024 and 2025. The time-series tables carry Census's current figures for every year. Checked by hand while building this, every per-year table for 2012-2020 (the .xls and .xlsx files, both scopes, full-time and part-time employees and payroll, every state and function) equals the time series exactly, and 2021 differs only by the Oklahoma revision below.

## What a file holds

`data/workforce/<id>.json`, one per state (FIPS, `"27"`) and city (7-digit place ID, as in `data/places/`): the place, then one record per scope and year (states: `state_government` and `state_and_local`; cities: `city_government`).

- `totals`: full-time, part-time and total employees; full-time equivalent; full-time, part-time and total March payroll. Each is an amount with a kind (`value`, `not_reported`, `not_applicable`). For states, total employees and total payroll are Census's published totals.
- `byFunction`: Census's 32 function lines, or `{ "kind": "not_reported" }` / `{ "kind": "not_applicable" }` when the record has none. Lines are compact (`ft`, `pt`, `fte`, `ftPay`, `ptPay`) because a record has 32 of them; `fte` is `null`, meaning not reported, where Census's file has no FTE.
- `population`: Census's July 1 estimate for the same calendar year as the March pay period, and the area it covers.
- `derived` (labeled in `data/workforce/functions.json`):
  - `employeesPer10kResidents`: full-time plus part-time employees per 10,000 residents, one decimal place.
  - `fullTimeEquivalentPer10kResidents`: FTE per 10,000 residents, one decimal place.
  - `averageFullTimeMarchPay`: full-time March payroll divided by full-time employees, whole dollars. One month's pay, not an annual salary.
- `censusUnit` (cities): the Census unit ID, its name that year, and the share of its full-time employees Census imputed.
- `receipts`: the source of the totals, the function lines and the population, with the codes used.
- `notes`: plain-English caveats for that record.

`data/workforce/functions.json` lists every function with Census's label, its unit-file item code, its time-series AGG_DESC code and the spending function it maps to, plus the labels above. `data/workforce/published-totals.json` holds the total lines of the per-year published tables, so the tests can reconcile without the raw files.

## Functions and the site's spending functions

Census's 32 function lines add up to its total; its subtotals (police, fire, education, elementary and secondary, higher education) are sums of them and are checked, not stored. Education is split where Census splits it: **elementary and secondary instruction** (teachers and other instructional staff) and **other**, and **higher education instruction** and **other**.

| Workforce function (Census label) | Spending function |
| --- | --- |
| Elementary and secondary: instructional; other | `k12_education` |
| Higher education: instructional; other | `higher_education` |
| Police: persons with power of arrest; other | `police` |
| Fire: firefighters; other | `fire` |
| Corrections | `corrections` |
| Highways | `highways` |
| Public welfare | `public_welfare` |
| Health | `health` |
| Hospitals | `hospitals` |
| Transit | `transit` |
| Water supply; electric power; gas supply | `utilities` |
| Solid waste management; sewerage | `sewerage_solid_waste` |
| Parks and recreation | `parks_recreation` |
| Housing and community development | `housing_community_development` |
| Natural resources | `natural_resources` |
| Financial administration; other government administration; judicial and legal | `government_administration` |
| Air transportation; sea and inland ports; social insurance administration; education, other; libraries; state liquor stores; all other and unallocable | `other` |
| (none) | `interest_on_debt`: no employees; `not_applicable` |

The mapping follows the finance mapping (`pipeline/census/mapping.ts`, `docs/census-mapping.md`) code for code: Census's finance items E23, E25 and E29 are government administration; E01, E87, E22, E21 and E52 are "other". Two differences from the finance records, by design:

- **Utility and transit employees are counted.** Finance records put utility and transit spending outside the general basis (`outside_basis`); people who work for a city's water or transit system are still its employees, and ASPEP counts them.
- **State liquor store employees** are in "other". Liquor stores aren't a finance field at all.

`pipeline/workforce/checks.ts` (`bySpendingFunction`) groups a record's lines this way; the tests check that the groups add up to the total.

## Cities: which government

The city list names each city's government by its 12-character finance ID (from 2017). ASPEP files from 2021 on carry a 6-digit "new individual unit ID", which is that finance ID's last six digits (Huntsville: finance `012089207520`, ASPEP `207520`); the 2025 directory then gives the unit's 14-character ASPEP ID (`01204500100000`), which is the same in every year 2012-2025. Each year the unit is checked (`pipeline/workforce/identity.ts`): a municipality (type 2) in the city's state; the newest year's name, or the name Census used in 2014 for three cities (`THE CITY OF NEW ORLEANS`, `NEW YORK CITY`, `SALT LAKE CITY CORPORATION`); the same new ID from 2021; and a population, as Census lists it, within 15% of an estimate for the city (its place, the place it qualified by, or its population area) in the listed year or either of the two years before the survey. The listed year is stale in some files (2019 and 2020 say 2010 beside later counts), hence the extra years. All 64 cities are found in all 14 years.

Per-person figures use the population area in `data/cities.json`: the city's place, or, for the consolidated governments of Jacksonville, Honolulu, Indianapolis, Louisville and Nashville, their counties.

**What a city government includes differs from city to city.** It is the government Census surveys, so a city that runs its own schools, hospital, utilities or transit counts those employees, and a city whose schools are a separate district doesn't. Records say so where schools are a tenth or more of full-time employees: Anchorage, Bridgeport, Portland (Maine), Baltimore, Boston, Manchester, New York City, Nashville and Virginia Beach every year; Providence through 2019; Memphis in 2012-2013. New York City's record also holds hospital and transit employees (38,187 and 49,859 full-time in March 2017), as Census files them. Per-10,000 figures across cities compare governments with different jobs; `data/places/<id>.json` "who runs what" says which services each city runs.

## Missing is never zero

- **DC's state government** is `not_applicable` every year, with a note: ASPEP files the District's government as a municipal (local) government, so Census's state government table has no DC figures (it lists DC as zeros in 2017-2019 and omits it otherwise; the pipeline checks it is never non-zero). DC's employees are in its state-and-local record.
- **City FTE from 2019** is `not_reported` (the unit files carry FTE only through 2018), with a note, and so is its per-10,000 figure.
- **A function Census doesn't list** for a government is a recorded zero, not a missing value: the unit files list only functions with employees or payroll, and the total line equals the listed lines.
- **A city missing from a year's unit files** would be `not_reported` throughout, with a note; none is. A city missing in a Census of Governments year fails the run.

## Reconciliation

The run fails unless all of these hold; `tests/workforce/data.test.ts` checks the committed data everywhere, and `tests/workforce/reconciliation.test.ts` re-reads the raw files wherever they are cached.

1. **Functions add up to the totals,** in every record: employees exactly; payroll within a dollar per function line (Census rounds each converted line; the largest gap seen is $4). Total employees equal full-time plus part-time exactly, and total payroll within $1 (Census rounds its state-and-local totals separately: 362 state lines of the 2022 table are $1 off). Census's subtotals equal the sums of their parts.
2. **Per-year published state tables:** for 2012, 2013, 2020 and 2021, every state's total and all 32 function lines, both scopes (13,332 lines), equal Census's tables to the employee and the dollar. One exception, a revision: Census's current figures for Oklahoma's March 2021 police officers have $4,077,092 more full-time payroll than the 2021 tables printed (state government, and so state and local). The nation's 2021 line differs by the same amount, so it is one revision. It is listed with its exact figures in `pipeline/workforce/known.ts`, the two records carry a note with both figures, and any other difference fails. The pipeline reads the .xlsx and fixed-width tables; the .xls tables for 2014-2019 were checked by hand (see "Sources").
3. **State governments in the unit files:** each state government's row in each year's Individual Unit Files equals its record (employees exactly, payroll within rounding), except 2014 and 2015, when the unit-file rows differ from Census's own published state table by up to 9% (full-time employees) and 16% (part-time payroll) while the published per-year tables equal the time series. FTE isn't compared: Census estimates published FTE totals separately.
4. **Cities:** every line of every city record equals its unit's lines in that year's file (`tests/workforce/reconciliation.test.ts`).
5. **Census's own gaps, kept as published,** each with a note: Providence's 2018 total line lists 4,352 full-time employees and its function lines add to 4,353 (`known.ts`); and in 104 records (17 state, 87 city) Census's total FTE differs from the sum of its functions' FTE, by at most 255 (Minnesota state government, 2025), because Census estimates the total separately.

## Spot checks (by hand)

Five places were checked against Census files the pipeline doesn't read, and the derived figures recomputed by hand. `tests/workforce/spotchecks.test.ts` pins them.

| Place, scope, March | Census file checked | Full-time | Full-time March payroll | Part-time | Part-time March payroll | FTE | Per 10,000 residents | Average full-time March pay |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Minnesota, state government, 2019 | `2019_state.xls` | 71,366 | $456,432,558 | 33,083 | $55,630,585 | 84,464 | 104,449 / 5,686,910 = 183.7 | $456,432,558 / 71,366 = $6,396 |
| Texas, state and local, 2018 | `2018_state_local.xls` | 1,410,256 | $6,277,938,439 | 271,450 | $318,252,410 | 1,513,915 | 1,681,706 / 28,508,309 = 589.9 | $4,452 |
| Florida, state government, 2025 | `GOVSEMPTIMESERIES.zip` (the API dataset) | 166,219 | $1,028,314,629 | 52,018 | $89,385,272 | 186,109 | 218,237 / 23,462,518 = 93.0 | $6,187 |
| Huntsville, city government, 2024 | `24emp.xlsx` (unit files, Excel) | 3,089 | $19,278,905 | 328 | $523,714 | not reported | 3,417 / 230,347 = 148.3 | $6,241 |
| New York City, city government, 2017 | `17emp.xlsx` (unit files, Excel) | 430,531 | $2,733,489,743 | 35,307 | $61,837,044 | 445,385 | 465,838 / 8,815,395 = 528.4 | $6,349 |

Function lines checked too: Minnesota's police officers (589 full-time, $3,833,619) and higher education instruction (12,012 full-time, 11,047 part-time); Texas's elementary and secondary instruction (479,779 full-time, $2,075,976,291) and firefighters (25,482); Florida's corrections (23,440 full-time, $116,313,272); Huntsville's police officers (433 full-time, $3,233,713) and gas supply (434 full-time, flag X: imputed, which with water and electric makes Huntsville's 25% imputed share); New York City's elementary and secondary instruction (118,476 full-time) and transit (49,859 full-time). The state populations equal those in `data/places/` for 2018 and 2019 (which has no 2025; Florida's 2025 figure is the vintage 2025 state row), and the city populations are the place rows of the city estimates (Huntsville 2024, New York City 2017).

## Payroll files: by county, bargaining unit and tier

Where a place's own payroll file has the field, its Workforce tab breaks the latest year's employees down beside the agencies (`latest.breakdowns` in `schema/payroll.ts`; how a place adds them is in `docs/agents/payroll-place.md`, "Fields and labels"):

- **Who counts where.** Each person once, in their main position's value (the same rule as the agency tree); salaries are by position, every active full-time position with a rate; wages are the year's, paid to the people counted.
- **Privacy.** Values with fewer than 3 people are counted together and never named; a remainder (those, or the people whose position has no value) shows no wages when it is fewer than 3 people. No names, as everywhere.
- **Built December 17, 2026.**
  - **Minnesota, fiscal 2026** (MMB's HR sheet): `LOCATION_COUNTY_NAME` (87 counties listed; 8 with one person each, most outside Minnesota, counted together; 1,999 people with no county), `BARGAINING_UNIT_NAME` (36 units, some of them names for positions outside a unit) and `BRANCH_NAME` (Executive, Judicial, Legislative and the file's own "Other"). Each adds up to the 60,373 employees. Checked against the Minnesota Money Ledger's own counts from the same file: its county list also sums to 60,373 with 1,995 unknown, and per county the two differ by 74 people in all (Ramsey 23,968 against 23,960, Hennepin 4,455 against 4,465); its 12 largest bargaining units differ by at most 19 (Insufficient Work Time, 1,871 against 1,852). The differences are people with two positions, whom each site places by its own rule. Fiscal 2016's file has a postal code, not a county; only the latest year is broken down.
  - **San Francisco, calendar 2025**: the file's `organization_group`, the City's grouping of departments by area of service (6 groups; the file has no rates, so the tables give the average paid). The groups' counts equal those in the file's own note, except Culture & Recreation (2,752 against 2,750: the note counts only the departments listed, and two people are in departments under 3).
- **Other places.** No other payroll file the site reads has a county or branch column. Las Vegas's `Work_Group` mixes bargaining units, given only as codes the City doesn't spell out (CEA, POA, FIRE56), with its hourly, appointed, executive and elected groups, so it isn't shown as bargaining units. Raw files of the other places were checked by their columns on December 17, 2026.

## Limits

- **Unit data are not a time series.** Census's disclaimer for the Individual Unit Files: the data "should not be viewed as an accurate time series for any individual unit", because Census reviews them to build state totals. Every city record carries a note saying so. Census imputes for governments that don't respond (flags A, B, D, G, J, P, Q, X, and I in 2012-2013, which its documentation for those years doesn't define and is treated as imputed); `censusUnit.imputedFullTimeShare` gives the share of full-time employees on imputed lines, and 173 city records where it is half or more say so in a note (Minneapolis in 12 of 14 years, Sioux Falls in 11).
- **State and local figures in sample years are estimates,** with sampling error Census publishes as coefficients of variation (not stored here).
- **A March count** is one pay period: seasonal work, vacancies and one-time payments around March 12 move it.
- **Payroll is gross pay for March only:** no benefits, pensions or overtime outside the period, and not an annual salary.
- **FTE changed method in 2019** (above), and city FTE isn't available from 2019.
- **Comparisons between cities** compare governments with different responsibilities (schools, hospitals, utilities, transit); compare like with like.
- **Revisions:** Census revises recent years; the time-series tables carry its latest figures, and records touched by a revision found in reconciliation say so.
