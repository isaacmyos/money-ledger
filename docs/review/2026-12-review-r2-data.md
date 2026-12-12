# Independent review, round 2: numbers and data (December 2026)

Reviewer: independent agent (built none of this). Scope: numbers and data only; pages, wording and code are reviewed separately. Reviewed against commit `96c5e1a` (`dist/build-info.json` says the build is from that commit, clean).

Method: every check was recomputed from the cached raw files (`data/raw/…`, as listed in `data/raw-manifests/*.json`) by new scripts in `docs/review/scripts-r2/` that import no pipeline code. `load_items.py` builds an item cache from the 13 Census unit-file zips (64 cities and both state scopes, all years) that `city_history.py`, `anomaly_*.py` read. Live requests: 7 to `api.fac.gov` (6 findings reads, 1 general read; header `X-Api-Key: DEMO_KEY`), cached in `/tmp/r2/fac/`, not committed. No other network use.

**Counts: 0 blockers, 6 important, 9 minor.**

## Findings

| # | Severity | Where | What is wrong | Evidence | Suggested fix |
|---|---|---|---|---|---|
| R2-I1 | important | `tests/anomalies/allowlist.json`, group `rule:pandemic-programs`; `docs/data-anomalies.md`; NYC, Philadelphia, Jacksonville, Wisconsin, Texas and other records from Census survey 2022 | A level shift in **financial administration (E23) in Census survey 2022** across many governments is filed as "pandemic programs … rising and then ending" (cause `real_event`). It doesn't end: in 22 of the 29 government-administration cases filed this way, the 2023 and 2024 values stay more than 25% above 2021. New York City's government administration goes $2.79B → $12.68B → $12.50B → $12.55B (FY2021-2024; E23 $0.57B → $10.12B), Philadelphia $0.95B → $2.07B → $2.16B → $2.45B, Jacksonville $0.33B → $0.85B → $0.97B → $1.01B. The states' E23 sum doubles in the same year and stays ($31.7B in 2021, $57.4B, $55.2B, $53.8B). This is the same pattern as the checked Chicago case (`finding:chicago-2021-census-coverage`, E23 $162.9M → $2,227.1M), which was explained as Census taking in more funds, not as relief. The allowlist therefore hides an unexplained Census coverage or classification change, and the doc's "our mapping: no errors found" is not established for it. No record carries a note. | `anomaly_sample.py`; the persistence table is the inline check in this review (E23+25+26+29+31, EFGM, surveys 2021-2024, from `/tmp/r2/items.json`). NYC survey 2021→2022 item deltas: E23 +$9.55B, L89 +$8.19B, L67 −$5.76B, E12 +$3.63B. | Re-file the survey-2022 E23 jumps that persist as unexplained (or as a Census change once checked against NYC's and Philadelphia's ACFRs, as Chicago was), and add a record note. Add a rule test: a "pandemic" cause needs the value to fall back by 2024. |
| R2-I2 | important | 2022 records of Las Vegas, New York City, Boston, Seattle, Denver, Sacramento (`rule:census-2022-codes` city cases) | Census's 2022 move of cities' payments to other governments by purpose (L and M codes) into one code (L89/M89, mapped to "other") breaks functional trend lines, and the affected records carry **no note**. The anomaly doc treats these as explained, but the explanation is only in the allowlist. Las Vegas **police falls 89%** ($163.8M FY2021 → $18.0M FY2022; M62 −$146.6M, the city's payment to the Metropolitan Police Department) and stays there; New York City **public welfare falls 39%** ($15.76B → $9.64B; L67 −$5.76B) while "other" rises $15.6B → $22.3B. The only 2022 note on those records is about conduit debt (NYC) or none (Las Vegas, Boston, Seattle, Denver, Sacramento). The 2021 records' receipts mention L67, but nothing on the 2022 record tells a reader the drop is a coding change. | `anomaly_sample.py`/inline check of the 20 `rule:census-2022-codes` cases: 11 debt cases have the conduit note; the 9 functional cases have no note. Las Vegas series from `data/places/3240000.json`. | Add a data note on every city record from survey 2022 on where L/M-by-function amounts the year before were ≥1% of spending ("from 2022 Census no longer splits payments to other governments by purpose; $X that was in police is now in other"). For Las Vegas police and NYC welfare, consider a visible break in the chart. |
| R2-I3 | important | City debt for Census-imputed years: Austin FY2016-2020, Tucson, Charleston SC (pages chart these as values) | Census's imputation of debt for non-responding cities is a **mechanical run-off**: each year subtracts the last reported retirement (39U) and adds no new borrowing. Austin's debt shows $6.45B (FY2015) → $5.39B → $4.34B → $3.28B → $2.22B → **$1.16B (FY2020)** → $7.44B (FY2021), every step exactly −$1,043,309K (Austin's 2016 39U). Tucson falls 19%, 23%, 30%, 43% in four imputed years; Charleston SC falls to $26.3M in survey 2017, and that imputed figure is then the "year before" that makes survey 2018 debt `not_reported`. These are labeled only with the generic "Census estimated N of M items" note. In the chart Austin's debt falls 82% and then rises 6.4x. | Raw items: Austin survey 2017-2021 49U = 5,189,198; 4,145,889; 3,102,580; 2,059,271; 1,015,962 (all flag I), 39U = 1,043,309 (I) each year. 53 city-years have imputed 49U; 22 of them move debt by more than 15%. | Show debt as `not_reported` when 49U is imputed (debt is a stock that Census can't estimate this way), or break the line with a note naming the method. Judgment call 8 in `docs/cities-method.md` should cover debt specifically. |
| R2-I4 | important | Inflation-adjusted city charts for 10 cities whose fiscal 2011 began in 2010 (Austin, Boise, Dallas, El Paso, Fort Worth, Huntsville, Jackson, Jacksonville, San Antonio: September or August years; New Orleans: November) | The CPI file starts in January 2011, so these cities' **fiscal 2011 records, which exist and match Census**, appear in the default (adjusted) charts and tables as **"Not reported"**, with the text "No figure reported for 2011. The line breaks there instead of dropping to zero." That statement is false: Census reported the year; only the price index is missing. | Jacksonville FY2011 spending recomputed from the 2012 unit file: 1,881,288K (matches the record). `dist/fl/jacksonville/index.html`: "Spending, fiscal 2023 dollars 2011 Not reported"; same on `/tx/austin/` and `/tx/dallas/`. `inflation.py` lists the 10 cities. | Fetch CPI-U from 2010 (one more BLS request: startyear=2010). Add a test that every record's fiscal year is inside the price file. |
| R2-I5 | important | `data/findings/*.json` `summary` ("From the auditor's description"); `docs/findings-method.md` claim "0 of 101 wrong" | In a fresh random sample of **30 findings (seed 4242), 2 summaries are wrong and 2 are minor**. Wrong: Oklahoma 2024-06-GSAFAC-0000426063 finding 2024-051 (LIHEAP) shows "Some of these payments were supplemental payments that appear in the system as the Energy Crisis Assistance Program but are not ECAP and do not count toward the maximum payment limit". That sentence is the auditor's caveat for 10 of 17 households; the problem stated in the condition (3 of 17 households overpaid, $481.01 questioned; 1 of 5 cooling overpayments, $80.85) is not there, and "these" has no referent. Oklahoma 2023-06-GSAFAC-0000381422 finding 2023-047 (labeled "Special Education Cluster (IDEA)") shows "ESSER II and ARP ESSER III for salaries and wages were not based on records…": dropping the parenthesis deleted the subject ("Charges to Federal awards (Title IA, Special Education IDEA and IDEA Preschool, ESF –") and with it the program the finding is filed under. Minor: Boston 2024-010 "4 the Department Time Summary Report's were not approved" (acronym expansion broke "4 DTSR's"); Oregon 2024-030 gives the initial 1 of 7 and leaves out the expanded test (9 of 10 not supported). A 2/30 rate (95% upper bound about 21%) is not consistent with the documented 0/101. | `findings_text_sample.py 30 4242` (word overlap 15/15 to 35/35, so the cause is sentence choice and trimming, not invented words); full auditor text in `data/raw/findings/findings-text-p1.json`. | Don't take a "However, …" sentence that follows an exception list as the problem statement; don't drop a parenthesis that holds the sentence's subject. Re-grade a new sample after the fix and state the combined result. |
| R2-I6 | important | `data/flows/3651000.json` `byRecipient` (New York City "To the city government") | Two city agencies that the cached responses return are left out of the city-government headline and counted as "other local public bodies": **NYC CONSUMER AFFAIRS DEPT** (UEI QTJBGKK5YKG5, $19,994,460; returned by the SAM-family UEI search 7, so it is in the city's family) and **NEW YORK CITY DEPARTMENT OF CITYWIDE ADMINISTRATIVE SERVICES** (GSCNHGKRMVT3, $17,345,895). Both are tagged local government. The headline $462,120,706 should be about $499,460,000 (+8.1%), and other local public about $184,500,000. The name rule ("names the city" = contains "NEW YORK"/"CITY OF NEW YORK") misses "NYC …" and "NEW YORK CITY DEPARTMENT OF …" forms that are not in the family. | `flows_cities.py` (Austin and Minneapolis rebuild exactly; NYC differs only by these two once Columbia University and NYCHA are excluded, as the site does). | Treat "NYC" and "NEW YORK CITY DEPARTMENT/OFFICE OF …" as the city's name; trust family membership by UEI without a name test, or list exceptions. |
| R2-M1 | minor | `data/flows/0477000.json` (Tucson), `5010675.json` (Burlington), `4260000.json` (Philadelphia) city-government recipients | Non-city recipients counted as the city government: **BANNER-UNIVERSITY MEDICAL CENTER TUCSON CAMPUS LLC** ($235,361, matched by UEI because it is listed as an audit UEI for Tucson), **BURLINGTON HOUSING AUTHORITY** ($171,420; the name rule excludes "authority" but UEI matches skip it), **CITY OF PHILADELPHIA TRUSTEE UNDER THE WILL OF JAMES WILLS** ($1,879,259, a charitable trust, by name). | `docs/flows-cities-verification.md` "All 64 cities" table. | Apply the authority/hospital/trust exclusions to UEI matches too; check why Tucson's audit UEI list includes a hospital. |
| R2-M2 | minor | `docs/data-anomalies.md` "Huntsville" | "2014 includes a $105M payment to the school district (M12)". The survey 2015 (fiscal 2014) M12 is **$124.5M**; $105M is the change from $19.5M. `docs/cities-method.md` correctly says $124 million. | `anomaly_notes.py` | Say "$124M payment ($105M more than the year before)". |
| R2-M3 | minor | `docs/data-anomalies.md` largest-swings rank 12 (Texas **state-and-local** federal aid) and `finding:federal-relief-texas-new-york` | The B42 figures quoted ($2.1B, $12.5B, $33.3B, FY2019-2021) are the **state government's**. State-and-local B42 is $2.5B, $13.0B, $35.3B. | `anomaly_notes.py` | Quote both or label the scope. |
| R2-M4 | minor | Rule-assigned causes (`rule:misc-revenue`, `rule:income-taxes`, `rule:taxes` …) | The 15 sampled rule cases are arithmetically right and each rule's item test holds (below), but "real event" is asserted from the item letter alone. Example: San Antonio FY2013 other revenue −64% ($453.2M → $160.5M; U99 −$287.9M) is filed as a real event with no check. The counts table presents 3,122 rule cases as "Real event". | `anomaly_sample.py 15` | Label rule cases "likely" in the counts table, or count them separately from checked real events (the text says so; the table doesn't). |
| R2-M5 | minor | DC `state_and_local` records (e.g. 2024) | The note "Local government figures for 2024 are Census estimates from a sample of local governments" is added to DC, but DC is a single government that Census always surveys; nothing in DC's record is sampled. | `data/places/11.json` 2024 notes. | Skip the sample-year note for DC. |
| R2-M6 | minor | `data/transparency/56.json` criterion 7 (Wyoming) | Value "yes" (proposed budget and amendments online while debated) rests on a legislature status report and hearing materials; the note says the executive budget site "could not be read". The proposed budget itself wasn't seen. | Random sample of 10 evidence entries (seed 1212). | "partial" or "unknown" until the governor's proposal is confirmed. |
| R2-M7 | minor | `docs/transparency-criteria.md` vs `dist/transparency/` | The criteria doc is still titled "draft, pending … approval" and says "scores are not published until … approves", while the built site publishes scores and ranks. | File header; `dist/transparency/index.html` exists. | Record the approval (date) in the doc, or keep ranks out of the build. |
| R2-M8 | minor | `data/findings/*.json` `excerpt` | The excerpt is, as documented, the first 300 characters of the finding text, so it is mostly header fields: only 229 of 3,234 excerpts reach the word "condition". Minnesota 2025-002's excerpt is "2025-002 Reporting Prior Year Finding Number: N/A Year of Finding Origination: 2025 Type of Finding: …". | Inline count over all findings. | Start the excerpt at the condition heading where one exists. |
| R2-M9 | minor | Federal flows, `other_financial_assistance` | Defined as award types 09 (insurance) and 11 (other). Type 09 includes insurance indemnities paid to individuals and businesses, which, like direct payments, are recorded where processed. The amounts are small ($8 to $93 per resident; Alaska $92.50, DC $56.53), so the ranking isn't distorted, but the note says only direct payments are left out. | `flows_states.py` per-type figures. | Mention type 09 in the note, or leave it out with direct payments. |

## Round-1 findings: re-checked

| Round 1 | Status claimed | Re-check (data) |
|---|---|---|
| B1 direct payments in state totals | deferred → flows worker | **Fixed.** No state or city flows file has a `direct_payments` field; totals = grants + loans + contracts + other for all 51 (`flows_states.py`, 0 differences). State pages and the federal page's list are labeled "excluding direct payments". The note's "North Dakota would show about $117,000 per resident" is right: direct payments alone are $116,853 per resident (with the other awards, $123,126, round 1's figure). |
| B2 DC fiscal year | fixed | **Fixed.** DC 2024 `state_and_local` note: "…this is the District's fiscal year ending September 30, 2024." |
| B3 Columbus debt $0 | fixed | **Fixed.** FY2023 debt `not_reported`, receipt note cites $5,332,245K in survey 2023. Mesa FY2024 federal aid `not_reported`. Omaha, Wichita, Huntsville, Wilmington federal aid remain real zeros (their Census records hold no B items). |
| I1 headline change after inflation | fixed | **Fixed** for Minnesota: "4.3% more than fiscal 2023, after inflation"; 9,726.88 × 309.5701/299.6850 = 10,047.72, shown as $10,048. |
| I3 city fiscal-year rule | fixed | Spot-checked from raw items: Dallas 2024 T09 425,543; Jacksonville 2024 T01 950,745; Kansas City 2024 T40 329,835, as in `docs/cities-method.md`. |
| I6 DC national entities | deferred | DC flows note present ("…home to national organizations…"). DC is still first in the per-resident list ($65,370; contracts $45,397 of it). |
| I7 Raleigh state agency | deferred | **Fixed.** NC Department of Public Safety ($1.07B in the family search) is excluded; Raleigh city government is $187,028. See R2-I6 and R2-M1 for the remaining recipient issues. |
| M1 federal population 2015-2019 | fixed | **Fixed.** `us.json` 2019 = 330,226,227 = sum of the intercensal state file (SEX=0, ORIGIN=0). |
| M2 adjusted precision | fixed | **Fixed.** Federal and city tables show whole dollars. |
| M5 NYC boroughs | fixed | **Fixed** (five-county requests); totals rebuild exactly. See R2-I6. |
| M7 Michigan evidence link | fixed | **Fixed.** Criteria 8 and 9 link `app.fac.gov/…/2025-09-GSAFAC-0000408805`. |

The other round-1 items (I2, I4, I5 labels, I8, M3, M4, M6, M8-M11) are wording or process and were left to the other reviewer.

## Verified correct

### City history: 8 cities × 3 survey years (`city_history.py`)

Each government found each year by FIPS state + place (type 2) in `Fin_GID_<yy>` (2012, 2016: 14-character IDs, alphabetical state codes) or `Fin_PID_<yy>` (2020). Totals by Census letter rules (general revenue T, B, C, D, U, A except 90-94; general expenditure E, F, G except 90-94, plus I89, J, L, M, Q, S; debt 44T+49U+64V). Fiscal year = survey year if the directory's end month is January-June, else the year before. Population from `sub-est2020int.csv` (2011-2019) and `sub-est2025.csv` (2020 on); Jacksonville uses Duval County. **All 168 values and 24 populations equal `data/places` exactly.** Per-person spending equals the pages' actual-dollar tables where checked (Minneapolis 2011 $2,416.77, 2015 $2,739.72).

$ thousands; per person in dollars.

| City | Survey (FY) | Revenue | Spending | Debt | Property tax | Federal aid | Police | Population | Spending per person |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|
| Minneapolis | 2012 (2011) | 1,018,427 | 937,235 | 3,439,919 | 337,199 | 63,752 | 146,078 | 387,804 | 2,416.77 |
| Minneapolis | 2016 (2015) | 1,182,867 | 1,123,243 | 2,968,320 | 302,153 | 26,218 | 168,310 | 409,984 | 2,739.72 |
| Minneapolis | 2020 (2019) | 1,331,048 | 1,254,792 | 2,694,974 | 353,456 | 30,850 | 181,165 | 426,660 | 2,940.96 |
| New York City | 2012 (2012) | 85,801,396 | 82,554,680 | 131,739,991 | 18,203,056 | 4,705,269 | 5,065,889 | 8,463,961 | 9,753.67 |
| New York City | 2016 (2016) | 103,431,111 | 97,466,084 | 139,959,830 | 23,257,089 | 5,540,866 | 5,450,812 | 8,794,592 | 11,082.50 |
| New York City | 2020 (2020) | 117,653,992 | 110,040,779 | 149,678,844 | 29,815,935 | 8,481,350 | 6,113,179 | 8,751,188 | 12,574.38 |
| Chicago | 2012 (2011) | 6,690,622 | 7,439,104 | 21,209,568 | 888,532 | 602,206 | 1,336,451 | 2,715,964 | 2,739.03 |
| Chicago | 2016 (2015) | 7,745,723 | 7,931,156 | 23,696,546 | 1,179,395 | 550,668 | 1,397,790 | 2,757,203 | 2,876.52 |
| Chicago | 2020 (2019) | 9,654,277 | 8,679,427 | 27,648,959 | 1,278,091 | 693,142 | 1,619,079 | 2,749,996 | 3,156.16 |
| Houston | 2012 (2012) | 3,667,889 | 3,697,911 | 13,983,714 | 1,025,312 | 174,911 | 594,622 | 2,155,742 | 1,715.38 |
| Houston | 2016 (2016) | 4,451,755 | 4,024,590 | 14,142,381 | 1,347,425 | 97,172 | 682,613 | 2,298,146 | 1,751.23 |
| Houston | 2020 (2020) | 4,988,954 | 4,670,602 | 14,957,116 | 1,512,671 | 293,947 | 790,241 | 2,298,295 | 2,032.20 |
| Jacksonville | 2012 (2011) | 1,944,679 | 1,881,288 | 10,439,029 | 498,507 | 95,869 | 299,372 | 876,225 | 2,147.04 |
| Jacksonville | 2016 (2015) | 2,408,245 | 1,678,646 | 8,910,060 | 527,755 | 89,842 | 349,742 | 926,836 | 1,811.16 |
| Jacksonville | 2020 (2019) | 2,583,619 | 2,207,643 | 7,108,482 | 675,152 | 88,771 | 451,200 | 987,572 | 2,235.42 |
| Denver | 2012 (2011) | 2,863,916 | 2,586,783 | 7,039,435 | 358,032 | 1,907 | 225,208 | 618,014 | 4,185.64 |
| Denver | 2016 (2015) | 3,108,117 | 2,536,585 | 6,193,553 | 349,243 | 30,902 | 231,281 | 673,931 | 3,763.86 |
| Denver | 2020 (2019) | 3,577,811 | 4,087,898 | 8,399,283 | 304,969 | 16,059 | 280,689 | 708,950 | 5,766.13 |
| Memphis | 2012 (2012) | 2,190,254 | 2,276,856 | 2,500,891 | 363,808 | 90,693 | 224,986 | 655,067 | 3,475.76 |
| Memphis | 2016 (2016) | 1,055,936 | 1,024,030 | 2,195,102 | 262,018 | 33,454 | 243,879 | 642,211 | 1,594.54 |
| Memphis | 2020 (2020) | 1,432,786 | 1,379,895 | 2,385,907 | 405,583 | 92,560 | 291,774 | 628,282 | 2,196.30 |
| Seattle | 2012 (2011) | 1,849,096 | 1,658,162 | 4,163,648 | 397,437 | 53,288 | 174,867 | 619,486 | 2,676.67 |
| Seattle | 2016 (2015) | 2,451,784 | 2,327,512 | 4,873,487 | 422,214 | 52,971 | 196,595 | 672,929 | 3,458.78 |
| Seattle | 2020 (2019) | 3,316,322 | 2,656,828 | 5,533,090 | 691,680 | 46,387 | 253,480 | 726,299 | 3,658.04 |

Police here is E, F, G, L and M items with function 62 (the site counts aid under the function it pays for, before 2022). Memphis 2012 includes Memphis City Schools, as its record says.

### Anomalies

- **Scan reproduced** (`anomaly_scan.py`): my own scan of `data/places` with the documented thresholds finds 4,301 cases, the same set as the allowlist (0 missing, 0 extra).
- **15 rule-assigned cases** (`anomaly_sample.py 15`, seed 20261212, from the 3,310 change cases whose rule names a cause): in all 15 the site's before and after values equal my sums of the raw items, the top-3 item changes equal the evidence string, and the rule's item class carries at least half of the change (shares 0.67 to 1.22). Cases: Minnesota state local aid 2013 (rule:state-local-aid), Omaha highways FY2019 and Huntsville highways FY2019 (capital outlay), Louisville health 2015 (capital outlay), Tennessee state+local other revenue 2017 (interest earnings), Louisiana other taxes 2023 (taxes), Portland, OR housing FY2021 (pandemic programs), Jacksonville federal aid FY2021 (relief), Baltimore other FY2018 (capital outlay), Wichita sewerage FY2023 (capital outlay), Montana individual income tax 2021, Oregon corporate income tax 2022, Missouri individual income tax 2021 (income taxes), San Antonio other revenue FY2013 (misc revenue), Idaho interest 2022 (interest paid). The weakness is the cause label, not the arithmetic (R2-I1, R2-M4).
- **Checked-case notes** (`anomaly_notes.py`): 27 of 32 quoted figures match the raw items exactly, among them Minneapolis T09 = 55,666, 62,129, 66,303, 69,418; Chicago T01 $1,450.2M → $3,348.0M and E23 $162.9M → $2,227.1M; Anchorage U11 $694.6M; Salt Lake City 50 of 50 items imputed in 2024; Texas 49U $38.4B/$59.5B/$48.0B/$64.9B and 29U−39U +$2.0B/+$3.2B/+$4.3B; Ohio 44T $32.7B; California T40, T41 and U20. Of the other 5, 3 are rounding or approximations ($1.744B quoted as $1.74B; Anchorage A92 falls to $2.2M rather than disappearing; Memphis E12 is $1,099M and $1,086M) and 2 are R2-M2 and R2-M3.
- **Census code changes, all years**: no item code is left out of both totals in any city or state record (city totals exact above; state codes outside the mapping are only debt-flow, liquor 90 and memo codes). The 2022 disappearance of G (other capital outlay) codes and per-purpose B, C and D codes moves amounts within the same field. J67 and J68 (states) move to E79, also inside public welfare. The cross-field moves are 44T, S67, J85 and the L/M codes, as documented (R2-I2 is about notes, not the mapping).

### Findings (FAC)

- **Cache recount** (`findings_counts.py`): for all 225 audits, the findings, material weaknesses, significant deficiencies, repeat findings, findings with questioned costs and modified opinions, counted as distinct reference numbers per report with a flag set on any row, equal `data/findings` (0 differences).
- **Live FAC, 6 places, 12 audits** (6 requests): all counts match.

| Place | Report | Findings / MW / SD / repeat / QC / modified (site = live) |
|---|---|---|
| Minnesota | 2025-06-GSAFAC-0000408110 | 25 / 13 / 12 / 13 / 15 / 13 |
| Minnesota | 2024-06-GSAFAC-0000358304 | 29 / 12 / 17 / 13 / 5 / 12 |
| Montana | 2025-06-GSAFAC-0000424755 | 110 / 78 / 29 / 51 / 24 / 70 |
| Montana | 2023-06-GSAFAC-0000040987 | 79 / 67 / 11 / 29 / 19 / 66 |
| New York City | 2025-06-GSAFAC-0000412698 | 6 / 3 / 2 / 2 / 4 / 3 |
| New York City | 2024-06-GSAFAC-0000363727 | 7 / 3 / 3 / 6 / 1 / 3 |
| Chicago | 2025-12-GSAFAC-0000424030 | 1 / 0 / 1 / 0 / 0 / 0 |
| Chicago | 2024-12-GSAFAC-0000374787 | 4 / 1 / 3 / 0 / 0 / 1 |
| Texas | 2025-08-GSAFAC-0000404470 | 22 / 1 / 20 / 3 / 4 / 1 |
| Texas | 2024-08-GSAFAC-0000356432 | 32 / 1 / 31 / 8 / 3 / 1 |
| Des Moines | 2025-06-GSAFAC-0000422829 | 3 / 1 / 2 / 0 / 0 / 1 |
| Des Moines | 2024-06-GSAFAC-0000367481 | 1 / 0 / 0 / 0 / 0 / 0 |

- **Latest audits** (1 general request by UEI): for these 6 places the two audits used are FAC's two latest audit years. Montana's 2025 report is its two-year audit. Des Moines' city audits are used, not the Housing Agency's (2025-06-GSAFAC-0000405292), which shares the UEI.
- **30 excerpts and summaries** (`findings_text_sample.py 30 4242`): all 30 excerpts are exact prefixes of the whitespace-collapsed FAC text. Of the 30 summaries, 26 are accurate, 2 minor and 2 wrong (R2-I5).

### Transparency (`transparency_score.py`)

Recomputed from the 51 evidence files using only `docs/transparency-criteria.md`. Volcker values are those whose evidence URL is on volckeralliance.org, at half weight. Criterion 11 "no" scores 0.5 when the latest audit is within 365 days and the next isn't overdue (from `fac-single-audit.json`). **All 51 scores, known counts, ranks, category scores and per-criterion points and weights equal `scores.json`.** The only differences are bands for the 3 unranked places (DC, Hawaii, Ohio), which `scores.json` leaves null by design. 48 are ranked. Top: Washington 93.3 (1), New York and Texas 93.1 (tied 2), Vermont 90.0 (4), Connecticut and Minnesota 89.3 (tied 5). Bottom: Alaska 67.9, South Carolina 64.5, Idaho 62.1, Rhode Island 54.2 (48; 14 known).

- **Criterion 8:** in all 47 numeric entries, the day count equals the difference between two dates stated in the note (fiscal year end and auditor's report date). The fiscal years: 39 June 2025, 3 September 2025, 1 August 2025, 1 March 2026, 1 June 2026 (Pennsylvania), and 2 FY2024 (Nevada 726 days, Oklahoma 547; their FY2025 reports weren't found). Example: Kentucky 2025-06-30 → 2026-02-27 = 242.
- **Criterion 11:** for all 50 entries, days = accepted − fiscal year end, the deadline = the last day of the ninth month, on time = accepted ≤ deadline, and yes/no agrees with on-time and the next audit not being overdue. For MN, MT and TX, plus the NYC, Chicago and Des Moines entries, `fyEnd` and `accepted` equal live FAC (Montana 2025: 445 days, late; Minnesota 2025: 274, on time; Texas 2025: 199).
- **10 random evidence entries** (seed 1212): 9 are consistent with note and rule (Mississippi c11 no, 669 days; Colorado c7; Maine c13 Volcker; Idaho c15 Volcker; Iowa c6; Texas c5; California c1 partial, 79% of spending; South Carolina c13 no; Kentucky c8 242). The 10th, Wyoming c7, is R2-M6.

### Flows

- **States, FY2025** (`flows_states.py`): rebuilt grants, loans, contracts and other financial assistance from the cached `spending_by_geography` responses. All 51 match `data/flows` (to $1 cents rounding), populations equal `NST-EST2025` 2025, per-person totals match, and no figure on `/federal/` equals a per-person total that includes direct payments. Per resident: DC $65,370.24, Virginia $16,793.56, Alaska $16,770.34, Connecticut $13,578.30, New Mexico $12,367.32 … Wisconsin $3,794.35, Utah $3,718.96, Georgia $3,552.62. Minnesota: $24,792,896,939 / 5,830,405 = $4,252.35.
- **City splits** (`flows_cities.py`), $:

| City | Total | City government | Other local public | State government | Everyone else | Result |
|---|---:|---:|---:|---:|---:|---|
| Austin | 11,694,474,036 | 220,166,243 | 42,180,868 | 8,848,466,206 | 2,583,660,719 | exact |
| Minneapolis | 2,009,939,096 | 18,205,267 | 39,500,874 | 47,872,191 | 1,904,360,764 | exact (±$1) |
| New York City (5 counties) | 12,785,674,406 | 462,120,706 | 221,838,871 | 2,180,239,425 | 9,921,475,403 | type totals exact; split reproduces the site's rule, but see R2-I6 |

Austin's state-government figure is the TX-recipients total (8,848,413,172) minus the city recipients tagged state (−53,034); "Housing Authority of the City of Austin" ($1,921,661) is correctly excluded.

### Inflation (`inflation.py`)

CPI-U CUUR0000SA0 from the raw BLS responses. The only month missing from 2011 to November 2026 is October 2025, as the prices note says.

| Fiscal year | Months | Average |
|---|---:|---:|
| State FY2023 (Jul 2022-Jun 2023) | 12 | 299.6850 |
| State FY2024 (Jul 2023-Jun 2024) | 12 | 309.5701 |
| Calendar 2011 | 12 | 224.9392 |
| Calendar 2023 | 12 | 304.7016 |
| September-year FY2012 | 12 | 228.5259 |
| September-year FY2023 | 12 | 302.2892 |
| Federal FY2019 | 12 | 254.3764 |
| Federal FY2025 | 12 | 319.9966 |
| Federal FY2026 | 11 (no Oct 2025) | 330.7599 |

| Adjusted value | Recomputed | Shown |
|---|---:|---:|
| Minnesota state spending per resident FY2023, in FY2024 dollars (9,726.88 × 309.5701 / 299.6850) | $10,047.72 | $10,048 (`/mn/`) |
| Minneapolis spending per resident 2011, in 2023 dollars (937,235,000 / 387,804 × 304.7016 / 224.9392) | $3,274 | $3,274 (`/mn/minneapolis/`) |
| Jacksonville spending FY2012, in FY2023 dollars (1,801,936,000 × 302.2892 / 228.5259) | $2,383,562,836 | $2,383,562,836 (`/fl/jacksonville/`) |
| Federal outlays FY2019, in FY2026 dollars (4,446,583,636,481 × 330.7599 / 254.3764) | $5,781,792,269,269 | $5,781,792,269,269 (`/federal/`) |
| Federal outlays FY2025, in FY2026 dollars | $7,245,759,403,711 | $7,245,759,403,711 |

With October 2025 interpolated rather than skipped, FY2026's average would be 330.235 and FY2025 outlays in FY2026 dollars $7,234,260,534,359 (−0.16%). The method is disclosed; no change needed.

## Scripts

All in `docs/review/scripts-r2/` (Python 3, standard library, run with `python3 -I`):

- `load_items.py` (run first; writes `/tmp/r2/items.json`)
- `city_history.py [years]`
- `anomaly_scan.py`, `anomaly_sample.py [n] [seed]`, `anomaly_notes.py`
- `findings_counts.py [--live ids]`, `findings_text_sample.py [n] [seed]`
- `transparency_score.py`
- `flows_states.py`, `flows_cities.py`
- `inflation.py`
