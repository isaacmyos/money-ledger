# Census spot-checks: Minnesota, Ohio, California, Texas, Wyoming, fiscal 2024

Checked 2026-12-12 against Census's published 2024 state and local finance table. Amounts are in **thousands of dollars**, as Census publishes them. Our files store whole dollars, so each "ours" value is the place file's amount ÷ 1,000.

## How this was checked

- **Published table:** "State and Local Government Finances by Level of Government: U.S. and States: 2017-2024" on data.census.gov ([table](https://data.census.gov/table/GOVSLOCALFINTIMESERIES.GS00LOCALFIN?q=GS00LOCALFIN:State+and+Local+Government+Finances+by+Level+of+Government:+U.S.+and+States:+2017-+2024&nkd=time~2024)). The values were read from its official bulk download, [GS00LOCALFIN.zip](https://www2.census.gov/programs-surveys/gov-finances/data/GS00LOCALFIN.zip) (sha256 `6385ac18f416da16899c4116d736628640eb63dc9a768796828c677e7563e10e`), rows `YEAR=2024` and `GOVTYPE` 001 (state and local) or 002 (state). It is linked from Census's [2024 datasets page](https://www.census.gov/data/datasets/2024/econ/local/public-use-datasets.html).
- **Independent reading:** a separate throwaway script, not the pipeline code, pulled each line straight from the pipe-delimited file and set it beside `data/places/<fips>.json`.
- **General expenditure** is Census's intergovernmental expenditure (`LF0092`) plus direct general expenditure (`LF0103`), the same definition Census prints as "General expenditure" in its State Government Finances tables.
- **Categories** are checked at the state-and-local level, where Census publishes the matching line directly:
  - property tax (`LF0009` vs `property_tax`)
  - general sales tax (`LF0011` vs `sales_tax`)
  - highways direct expenditure (`LF0141` vs `highways`)

  Our categories are sums of Census's rounded item codes, so they can differ from a published line by a thousand or two. That difference is rounding, not error.

## Results: 45 figures, 43 exact, 2 within $1,000 of rounding

| State | Scope | Line | Census code | Published | Ours | Result |
| --- | --- | --- | --- | ---: | ---: | --- |
| Minnesota | state government | General revenue | LF0002 | 62,986,324 | 62,986,324 | exact |
| Minnesota | state government | General expenditure | LF0092 + LF0103 | 60,738,803 | 60,738,803 | exact |
| Minnesota | state government | Debt outstanding | LF0231 | 17,029,999 | 17,029,999 | exact |
| Minnesota | state and local | General revenue | LF0002 | 87,840,837 | 87,840,837 | exact |
| Minnesota | state and local | General expenditure | LF0092 + LF0103 | 82,183,758 | 82,183,758 | exact |
| Minnesota | state and local | Debt outstanding | LF0231 | 48,719,309 | 48,719,309 | exact |
| Minnesota | state and local | Property tax | LF0009 | 11,834,614 | 11,834,614 | exact |
| Minnesota | state and local | General sales tax | LF0011 | 9,341,427 | 9,341,427 | exact |
| Minnesota | state and local | Highways (direct) | LF0141 | 6,165,956 | 6,165,957 | +1 (rounding) |
| Ohio | state government | General revenue | LF0002 | 97,873,869 | 97,873,869 | exact |
| Ohio | state government | General expenditure | LF0092 + LF0103 | 101,544,814 | 101,544,814 | exact |
| Ohio | state government | Debt outstanding | LF0231 | 32,289,981 | 32,289,981 | exact |
| Ohio | state and local | General revenue | LF0002 | 152,622,573 | 152,622,573 | exact |
| Ohio | state and local | General expenditure | LF0092 + LF0103 | 140,774,919 | 140,774,919 | exact |
| Ohio | state and local | Debt outstanding | LF0231 | 69,675,423 | 69,675,423 | exact |
| Ohio | state and local | Property tax | LF0009 | 20,020,112 | 20,020,112 | exact |
| Ohio | state and local | General sales tax | LF0011 | 19,406,204 | 19,406,204 | exact |
| Ohio | state and local | Highways (direct) | LF0141 | 6,682,630 | 6,682,631 | +1 (rounding) |
| California | state government | General revenue | LF0002 | 477,707,356 | 477,707,356 | exact |
| California | state government | General expenditure | LF0092 + LF0103 | 518,966,193 | 518,966,193 | exact |
| California | state government | Debt outstanding | LF0231 | 166,390,802 | 166,390,802 | exact |
| California | state and local | General revenue | LF0002 | 746,160,109 | 746,160,109 | exact |
| California | state and local | General expenditure | LF0092 + LF0103 | 746,043,036 | 746,043,036 | exact |
| California | state and local | Debt outstanding | LF0231 | 597,201,490 | 597,201,490 | exact |
| California | state and local | Property tax | LF0009 | 98,084,835 | 98,084,835 | exact |
| California | state and local | General sales tax | LF0011 | 75,509,146 | 75,509,146 | exact |
| California | state and local | Highways (direct) | LF0141 | 28,270,628 | 28,270,628 | exact |
| Texas | state government | General revenue | LF0002 | 208,147,199 | 208,147,199 | exact |
| Texas | state government | General expenditure | LF0092 + LF0103 | 211,016,597 | 211,016,597 | exact |
| Texas | state government | Debt outstanding | LF0231 | 70,050,561 | 70,050,561 | exact |
| Texas | state and local | General revenue | LF0002 | 352,995,133 | 352,995,133 | exact |
| Texas | state and local | General expenditure | LF0092 + LF0103 | 359,866,107 | 359,866,107 | exact |
| Texas | state and local | Debt outstanding | LF0231 | 389,326,794 | 389,326,794 | exact |
| Texas | state and local | Property tax | LF0009 | 72,655,662 | 72,655,662 | exact |
| Texas | state and local | General sales tax | LF0011 | 67,132,489 | 67,132,489 | exact |
| Texas | state and local | Highways (direct) | LF0141 | 26,856,226 | 26,856,226 | exact |
| Wyoming | state government | General revenue | LF0002 | 7,716,733 | 7,716,733 | exact |
| Wyoming | state government | General expenditure | LF0092 + LF0103 | 6,409,768 | 6,409,768 | exact |
| Wyoming | state government | Debt outstanding | LF0231 | 1,255,325 | 1,255,325 | exact |
| Wyoming | state and local | General revenue | LF0002 | 11,852,744 | 11,852,744 | exact |
| Wyoming | state and local | General expenditure | LF0092 + LF0103 | 11,194,282 | 11,194,282 | exact |
| Wyoming | state and local | Debt outstanding | LF0231 | 2,408,413 | 2,408,413 | exact |
| Wyoming | state and local | Property tax | LF0009 | 1,546,142 | 1,546,142 | exact |
| Wyoming | state and local | General sales tax | LF0011 | 1,127,381 | 1,127,381 | exact |
| Wyoming | state and local | Highways (direct) | LF0141 | 1,016,589 | 1,016,589 | exact |

Every total matches to the dollar: general revenue, general expenditure and debt for both scopes in all five states. The only differences are two highways values (Minnesota and Ohio), each $1,000 higher than the published line. They come from adding Census's separately rounded items (E44, E45, F44, F45). That $1,000 is exactly what the rounding rule in `docs/census-mapping.md` allows.

Two real zeros also check out: Texas and Wyoming have no individual income tax, so `individual_income_tax` is a value of 0 in both scopes, not "not reported".

## Cross-check with a second Census publication, and a revision to know about

Census's separate [2023 State Government Finances table](https://www2.census.gov/programs-surveys/state/tables/2023/2023%20ASFIN%20State%20Totals.xlsx) (last revised September 16, 2025) was compared with our 2023 `state_government` records, which come from the newer GS00 release (September 2026). Thousands of dollars:

| State | General revenue, ASFIN 2023 | Ours (GS00) | General expenditure, ASFIN 2023 | Ours (GS00) | Debt, ASFIN 2023 | Ours (GS00) |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Minnesota | 60,038,889 | 60,074,725 | 56,032,352 | 55,958,714 | 17,080,684 | 16,009,139 |
| Ohio | 96,584,934 | 96,566,310 | 95,740,180 | 95,900,745 | 31,101,040 | 31,101,040 |
| California | 417,330,630 | 418,802,330 | 471,958,399 | 520,695,928 | 162,000,792 | 162,000,792 |
| Texas | 213,481,319 | 211,863,133 | 196,794,866 | 196,745,395 | 65,895,418 | 53,473,418 |
| Wyoming | 8,200,460 | 7,858,878 | 5,805,342 | 5,815,290 | 1,260,131 | 1,260,131 |

The definitions are the same, but Census revised the 2023 figures between the two releases. The largest change is California's intergovernmental expenditure: $171.6 billion in the 2025 table and $213.0 billion in the 2026 release, mostly state aid to counties for welfare (item M79, $62.3 billion). Our records use the 2026 release because it matches Census's 2023 item file (dated July 2026), which our categories are built from. The receipts name that release. Readers who compare against the older ASFIN table will see these differences.
