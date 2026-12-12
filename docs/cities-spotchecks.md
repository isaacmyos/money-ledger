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

## 5. Earlier survey years: three cities × three years, by hand, against the raw unit files

Checked 2026-12-12, after adding survey years 2012-2023. Same method as section 1, run with `awk` straight on `<year>FinEstDAT_*.txt` (not our parser), so it also tests the two file layouts: 2012 and 2016 use the 14-character IDs with Census's alphabetical state codes (Colorado 06, Massachusetts 22, Texas 44), 2019 the 12-character FIPS IDs. Police here is E, F, G, L and M 62. Population is checked against `sub-est2020int.csv` for the record's fiscal year. $ thousands.

| City | Survey (fiscal) year | Census ID | Items | General revenue | General expenditure | Debt | Property tax (T01) | Police | Population | Match |
| --- | --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| Denver | 2012 (2011) | 06201600100000 | 81 | 2,863,916 | 2,586,783 | 7,039,435 | 358,032 | 225,208 | 618,014 | exact |
| Denver | 2016 (2015) | 06201600100000 | 96 | 3,108,117 | 2,536,585 | 6,193,553 | 349,243 | 231,281 | 673,931 | exact |
| Denver | 2019 (2018) | 082031194647 | 84 | 3,797,760 | 3,404,785 | 8,478,807 | 477,547 | 256,597 | 701,571 | exact |
| Boston | 2012 (2012) | 22201300100000 | 115 | 3,134,658 | 3,160,441 | 1,572,489 | 1,673,958 | 315,766 | 639,315 | exact |
| Boston | 2016 (2016) | 22201300100000 | 114 | 3,756,408 | 3,594,822 | 1,848,338 | 2,127,263 | 374,745 | 669,483 | exact |
| Boston | 2019 (2019) | 252025128108 | 93 | 4,231,796 | 4,082,745 | 1,984,407 | 2,398,378 | 429,486 | 678,778 | exact |
| Houston | 2012 (2012) | 44210100800000 | 116 | 3,667,889 | 3,697,911 | 13,983,714 | 1,025,312 | 594,622 | 2,155,742 | exact |
| Houston | 2016 (2016) | 44210100800000 | 117 | 4,451,755 | 4,024,590 | 14,142,381 | 1,347,425 | 682,613 | 2,298,146 | exact |
| Houston | 2019 (2019) | 482201176169 | 107 | 4,987,328 | 4,288,264 | 14,648,930 | 1,497,110 | 752,371 | 2,303,565 | exact |

Each directory line also names the city, its county (Denver, Suffolk, Harris) and its FIPS place code (20000, 07000, 35000). `tests/cities/reconciliation.test.ts` repeats the item check for all 64 cities in all 13 years, and the identity check (name, county, population) for every city-year.

## 6. Minneapolis, fiscal 2015 and 2019, against its audited ACFR

Source: the City's Annual Comprehensive Financial Report for 2020, filed with its single audit on the Federal Audit Clearinghouse (report `2020-12-CENSUS-0000186308`, found with one `api.fac.gov/general` query; two FAC requests in all). Its statistical section has ten years: Schedule 2 (changes in net position, p.160), Schedule 9 (outstanding debt, p.168) and Schedule 14 (population). Calendar 2015 is Census survey 2016 (`24202702000000`), and calendar 2019 is survey 2020 (`272053193551`). $ thousands.

| Item | Census, calendar 2015 | ACFR 2015 | Result | Census, calendar 2019 | ACFR 2019 | Result |
| --- | ---: | ---: | --- | ---: | ---: | --- |
| Franchise taxes | T15 30,118 | 30,118 | exact | T15 32,370 | 32,370 | exact |
| Local taxes (sales, entertainment, lodging) | T09 + T10 + T19 = 78,293 | 78,293 | exact | 66,303 + 6,144 + 24,079 = 96,526 | 89,182 | Census 7,344 higher; see below |
| Property tax | T01 302,153 | general 238,745 + tax increment 45,205 = 283,950 | Census 18,203 (6.4%) higher, as in section 3 | T01 353,456 | 287,049 + 66,303 = 353,352 | Census 104 higher (0.03%) |
| Long-term debt | 49U 663,320 | total primary government 772,677 | not reconciled (Census 109,357 lower) | 49U 851,974 | 851,974 | exact |
| Private-purpose (conduit) debt | 44T 2,305,000 | not City debt | in Census's total, not the ACFR's | 44T 1,843,000 | not City debt | in Census's total, not the ACFR's |
| Population | 409,984 (intercensal) | 412,517 | 0.6% apart, expected (different estimates) | 426,660 | 435,885 | 2.1% apart, expected |

The year is right in both: the franchise taxes match calendar 2015 and 2019 to the thousand, and miss 2016 (29,515) and 2020 (31,181). Both cases are now in `tests/cities/fiscal-year.test.ts`.

Findings, recorded rather than adjusted (the site shows Census's figures with Census's receipts):

- **Census's general sales tax for Minneapolis in calendar 2017-2020 is the ACFR's property tax increment.** T09 equals the ACFR's "property tax increment" to the thousand four years running: 55,666 (2017), 62,129 (2018), 66,303 (2019) and 69,418 (2020). In calendar 2015, 2016 and 2023, T09 + T10 + T19 equals the ACFR's local taxes exactly (78,293; 80,851; 77,608 in section 3). So Minneapolis's sales tax on the site is likely misclassified by Census for fiscal 2017-2020 (survey years 2018-2021), and its property tax may count tax increment twice in those years. Worth reporting to Census (Govs.Finstaff@census.gov); a record note could say so if the lead wants one.
- **Debt includes conduit debt.** Census's total debt for Minneapolis includes private-purpose debt (44T: 2.3 billion in 2015, 1.8 billion in 2019), which the City issues for others and doesn't owe; it stops after survey 2021, so the City's Census debt falls from 2.57 billion (fiscal 2020) to 0.88 billion (fiscal 2021). Without 44T, 2019 matches the ACFR exactly. The site's debt note already says Census debt isn't comparable across cities; this is another reason.
