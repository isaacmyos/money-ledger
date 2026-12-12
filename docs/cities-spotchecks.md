# City data spot-checks

Checked 2026-12-12 against the raw files cached by `npx tsx pipeline/cities/run.ts` (sha256 in `data/raw-manifests/cities.json`). Amounts are in thousands of dollars, as Census publishes them; the place files hold the same numbers × 1,000.

## 1. Five cities, by hand, against the raw unit file

Method: unzip `2024_Individual_Unit_Files.zip`, then sum the rows of `2024FinEstDAT_07152026modp.txt` for each government ID with `awk`, using Census's letter rules rather than our field lists (general revenue = T, B, C, D, U and A except A90–A94; general expenditure = E, F, G except 90–94, plus I89, J, L, M, Q, S; debt = 44T + 49U + 64V). Then compare with `data/places/<id>.json`. Population comes from `sub-est2025.csv`, same year as the record's fiscal year.

| City (Census ID) | FY ends | General revenue | General expenditure | Debt | Property tax (T01) | General sales tax (T09) | Police (E62+F62) | K-12 (E12+F12) | Population | Match |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Minneapolis (272053193551) | 2023-12-31 | 1,215,490 | 1,079,155 | 831,445 | 400,685 | 51,221 | 260,449 | none (not applicable) | 426,788 (2023) | exact |
| New York City (362061194805) | 2024-06-30 | 122,712,753 | 136,292,559 | 137,250,931 | 33,037,814 | 9,955,470 | 6,596,351 | 39,191,183 | 8,596,825 (2024) | exact |
| Nashville (472037175728) | 2024-06-30 | 4,041,260 | 4,554,939 | 12,119,595 | 1,087,071 | 721,844 | 344,399 | 1,579,764 | 736,623 (Davidson County, 2024) | exact |
| Honolulu (152003183701) | 2024-06-30 | 3,665,031 | 2,854,217 | 7,044,232 | 1,562,913 | 340,367 | 321,168 | none (not applicable) | 990,142 (Honolulu County, 2024) | exact |
| Huntsville (012089207520) | 2023-09-30 | 757,807 | 484,063 | 1,083,507 | 144,015 | 303,110 | 66,448 | none (not applicable) | 226,024 (2023) | exact |

Every figure matches to the thousand. `tests/cities/reconciliation.test.ts` repeats this for all 64 cities and every field whenever the raw files are cached.

## 2. Census's own published totals

Census publishes no per-government totals for 2023 or 2024. It publishes municipal totals by state for Census of Governments years (GS00LOCALFIN, government type 006), and Hawaii has exactly one municipal government, the City and County of Honolulu. So:

- **Honolulu, 2022:** our totals from the 2022 unit file equal Census's published Hawaii municipal totals exactly: general revenue 3,625,401; general expenditure (LF0092 + LF0103) 2,419,376; debt 7,298,369. The run fails if they differ.
- **All states, 2022:** summing every city government in the 2022 unit file gives Census's published municipal totals exactly in 35 of 51 states. The other 16 differ by at most 0.79% (California, Iowa, Oklahoma and others), which is Census revising figures after it posted the unit file (the bulk table is dated September 2026, the unit file July 2026). Recorded in `data/cities.json` under `publishedCheck`.

This shows our totals use Census's definitions; it is not a per-city check of the 2024 figures, which Census doesn't publish.

## 3. Minneapolis against the Minneapolis Money Ledger (ACFR basis)

Census survey year 2024 holds Minneapolis's fiscal year ending December 31, 2023 (the survey covers fiscal years ending July 2023–June 2024). The deep site (`/home/claude/minneapolis-money-ledger/data.json`, from the 2025 ACFR's statistical schedules) has the same year as "2023".

| Item | Census (this pipeline) | ACFR 2023 (deep site) | Result |
| --- | --- | --- | --- |
| Local sales and entertainment taxes | T09 + T10 + T19 = 77,608 | "Local taxes" 77,608 | exact |
| Franchise fees on utilities | T15 = 40,478 | 40,122 governmental + 356 business-type = 40,478 | exact |
| Property tax | T01 = 400,685 | general property tax and fiscal disparities 383,051 + tax increment 491 = 383,542 | Census 17,143 (4.5%) higher; see below |
| State aid | C89 = 139,894 | Local Government Aid 65,518 | expected: C89 is all state aid, LGA is one program |
| Debt | 49U = 831,445 | 904.5 million (deep site's ACFR debt figure) | different measures; not reconciled line by line |
| Police + fire | 260,449 + 78,958 = 339,407 | public safety 362.0 million | expected: ACFR is accrual (depreciation, pension adjustments) and includes 911 and emergency management |
| General expenditure vs governmental expenses | 1,079,155 | 912.5 million (1,180.3 total − 267.8 business-type) | expected: Census counts sewer and solid waste (201,409, business-type in the ACFR) and capital outlay instead of depreciation |
| Population, 2023 | 426,788 (vintage 2025) | 432,388 | expected: the deep site uses an earlier Census vintage |

Expected differences in basis: Census reports cash-like flows by function for the general government (capital outlay counted when spent, utilities excluded, sewer and solid waste included); the ACFR government-wide statements are accrual, with depreciation, pension and OPEB adjustments, and split activities into governmental and business-type differently.

Open item: the property tax gap (17.1 million) is not explained by the deep site's data. The likely cause is which levies Census counts within the city (for example levies for bodies the ACFR reports separately) or accrual timing, but that is not verified, so it is recorded here rather than adjusted.

December 2026 review (finding M10, `docs/review/2026-12-review.md`, "Flagged items"): not a site error. The year is right (franchise taxes match ACFR calendar Y-1 in every survey year 2017-2024). The gap is near zero in survey years 2018, 2020, 2022 and 2023 and 4-13% in 2017, 2019, 2021 and 2024, and Census's coding of Minneapolis taxes varies by year. The likeliest explanation for 2024 is basis: Census's figure tracks the levy (up 6.5%), not the ACFR's accrual revenue net of delinquencies and refunds (up 3.6%); Census's unit also includes the Park and Recreation Board. So Census T01 is never reconciled to the ACFR line: no test does, and none should. The site shows only Census's figure, with Census's receipt. If a deeper page ever shows the ACFR figure beside it, it must say the two are measured differently. Census (Govs.Finstaff@census.gov) or the Minnesota Office of the State Auditor could confirm the source of T01.

## 4. Who runs what

- The 10 cities marked as running K-12 schools are exactly those with a school system that Census's 2024 government units list counts as part of the city (Anchorage, Baltimore, Boston, Bridgeport, Manchester, Nashville, New York City, Portland ME, Virginia Beach), plus Providence (below). Each has K-12 spending in its Census record.
- Four cities record some K-12 spending without a school system of their own (Phoenix 2,954; Louisville 72,992; San Antonio 82,427; Seattle 127,664). Their schools are marked as run by a separate body, and the spending stays in their records.
- Providence: Census's 2024 government units list classes the Providence Public School District as dependent on the state, but Census's finance data puts its spending (617,335) in the City of Providence's record. It is marked direct, with a note, because the city's totals include the schools.
