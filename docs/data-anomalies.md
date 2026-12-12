# Data anomalies: every big jump, explained or flagged (December 2026)

Citizens see these figures as trend lines, so a jump in a line has to be either explained or flagged. This file lists every year-over-year swing and every lopsided year in the Census figures in `data/places`, with what caused it. Census's numbers are never changed. Where Census coded or estimated something oddly, or a real event would puzzle a reader, the record carries a short note.

## What is flagged

`pipeline/census/anomalies.ts` scans all 51 state files (both scopes, `state_government` and `state_and_local`, fiscal 2012-2024) and all 64 city files (13 records each). It flags:

- **Swings.** A change from one record to the next of the same place and scope, in the revenue total, the spending total, debt outstanding, or any single revenue source or spending function, that is more than 25% of the earlier value **and** more than $50 million for a state or $10 million for a city. Only values are compared: a field that is `not_reported`, `not_applicable` or `outside_basis` in either year is skipped.
- **Ratios.** A record whose revenue total is less than 0.75 or more than 1.35 times its spending total.

The result is 4,301 cases: 4,216 swings and 85 ratios. The full list, largest first, is below ("All year-over-year swings" and "All revenue/spending ratios"). Each row names the Census items that moved, read from the raw files in `data/raw/`.

## How each case was explained

- **Checked case by case (103 cases).** The 30 largest swings, Minneapolis 2017-2023 and its sales-tax question, Salt Lake City, Huntsville, and the other cities named in the December design review (Anchorage, Chicago, Memphis), plus Census's 2022 code changes. Each was traced through Census's raw item codes and, for the cities, the government's audited single-audit report from the Federal Audit Clearinghouse (7 requests: 2 `api.fac.gov` queries and 5 report PDFs). They are the `finding:` groups in `pipeline/census/anomaly-findings.ts`, and the `rule:census-2022-codes` group, whose mechanism (codes that appear in no 2022-2024 file) was checked in every year's raw files.
- **Assigned by rule (4,198 cases).** Every other case is filed by which Census items moved (`pipeline/census/anomaly-causes.ts`). For example, a swing that is mostly construction codes (F, G) is filed as capital outlay, mostly B codes in fiscal 2020-2024 as federal relief, mostly codes the government didn't report (Census flag I) as Census imputation. A rule names the items that moved, so a reader can check it. But no audited report was read for these cases, and a rule's cause is the most likely one, not a confirmed one: the tables below label them "likely". Cases that no rule explains are filed as `unexplained`: they are flagged, not explained.

| Cause | Checked | Likely (assigned by rule, not checked) | All |
| --- | ---: | ---: | ---: |
| Real event (relief, taxes, construction, borrowing...) | 49 | 2,768 | 2,817 |
| Census reclassification or coding change between years | 28 | 20 | 48 |
| Census coding error for one government and year | 13 | 0 | 13 |
| Census imputation for a non-response | 6 | 199 | 205 |
| Unit change (a school system left the city) | 7 | 0 | 7 |
| Our mapping error | 0 | 0 | 0 |
| Unexplained (flagged; not checked) | 0 | 1,211 | 1,211 |

**Review round 2 (December 2026) changed two rules.** Until then 528 cases in health, hospitals, housing, administration and "other" in fiscal 2020-2024 were filed as pandemic programs "rising and then ending" (`rule:pandemic-programs`, real event) on the item letters alone. Many didn't end. The rule now also needs the value to rise and fall back: a rise must be at least half undone by the latest record, and a fall must come from a level more than 25% above the last pre-2020 one. 174 cases still pass; 335 others are now `rule:current-operations` (unexplained), and 19 are the new group below.

**Financial administration in Census's 2022 survey (`rule:census-2022-financial-administration`, 20 cases, Census reclassification, likely).** Financial administration (E23) jumps in Census's 2022 survey for many governments at once and stays up: New York City $0.57B to $10.12B ($9.53B and $9.81B in the next two years), Philadelphia $0.08B to $1.03B, Jacksonville $0.25B to $0.78B, Detroit $0.04B to $0.15B, and 15 state or state-and-local cases (Florida, Illinois, Kansas, Michigan, New Mexico, New York, Pennsylvania, Texas, Washington, Wisconsin). In the cities nothing falls in other functions to match (New York City's general spending rises $16.5B, Philadelphia's $1.38B), and the jump is in Census's own published totals: financial administration for all state and local governments goes from $59.3B in 2021 to $98.6B in 2022, then $98.1B and $101.0B; for state governments from $36.8B to $58.0B (GS00LOCALFIN line LF0180). It doesn't reverse, so it isn't relief. Census's 2022 survey was a Census of Governments year with new item codes (below), and the technical documentation in the 2022 unit-file zip lists the dropped codes but says nothing about financial administration, so what Census began counting there isn't documented. Chicago's checked case (`finding:chicago-2021-census-coverage`, E23 $162.9M to $2,227.1M, close to the City's audited general government expenses) is the same change. A case is filed here when E23 is at least half of the rise and every later record keeps at least half of E23's rise. Each case's first record carries a note, and earlier years aren't comparable. Where the rise fell back (California's state government, whose 2022 rise the checked finding ties to the Golden State Stimulus; New Jersey, North Carolina, Louisiana, Hawaii, Vermont, DC) it is not filed here.

**Our mapping: no errors found.** In every checked case the jump is in Census's own items, and our fields sum them as `docs/census-mapping.md` says. The 2022 code changes move amounts between our fields (for example a city's payments to the state by purpose, L67 and others, became L89 in "other"), but that is how Census now codes them, not a slip in our table. That the jumps are Census's own is established for the checked cases and for the 2022 code and financial-administration changes; for cases filed by rule it is likely, not established. The pipelines, the mapping table and Census's numbers are unchanged; only notes were added.

## Checked cases

### The 30 largest swings (all states)

| Rank | Case | Cause | What Census's items show |
| --- | --- | --- | --- |
| 1, 18 | California state spending 2022 +$95.1B (+26%); "other" +188% | real event | Record surplus and federal relief: public welfare +$21.6B (Medi-Cal; Census moved vendor payments from E74 to E79 that year, inside the same field), financial administration E23 +$11.6B (consistent with the Golden State Stimulus payments), aid to local governments M89 and M30 +$10.9B, higher education +$13.3B, K-12 +$10.5B. Census's 2022 code change also moved $2.7B of Medicare drug payments (S67) from public welfare to "other" (S89). |
| 2-4, 6, 7, 9, 10, 28, 29 | California income taxes 2021 +73%, 2023 -34%, 2024 +28% | real event (note on 2023 and 2024) | T40 and T41 follow the filing deadlines: the 2020 deadline moved from April to July (into fiscal 2021) on top of a capital-gains surge, and in 2023 California postponed its deadline to November 16, 2023 after winter storms, moving payments from fiscal 2023 into 2024. |
| 5, 21, 22, 24, 25 | New York revenue 2022 +30%; New York and California corporate income tax 2022 (+378%, +76%) | real event (note on 2022) | T41 jumps and stays high (New York $4.95B to $23.69B): both states' new elective pass-through entity taxes (from tax year 2021), which Census appears to count as corporate income tax. |
| 8, 13, 19, 20 | California public welfare and federal aid 2015 (+31% to +37%) | real event | First full year of the Affordable Care Act Medicaid expansion: vendor payments E74 +$27.4B, federal welfare aid B79 +$20.3B. |
| 11, 14, 15 (and 40, 41) | Ohio, Kentucky, Illinois (Missouri, Indiana) debt 2022 (-26% to -61%) | Census reclassification (note) | Census stopped collecting debt issued for private borrowers (44T, conduit bonds) in its 2022 survey; 44T is in no 2022-2024 file. Ohio's state-and-local 44T was $32.7B. |
| 12, 16, 17, 26, 30 | Texas and New York federal aid 2020-2021 (+28% to +38%) | real event (relief note) | CARES Act and American Rescue Plan money, mostly B42 (health and hospitals, fiscal 2019-2021: Texas state government $2.1B, $12.5B, $33.3B; state and local $2.5B, $13.0B, $35.3B) and B89/B94. |
| 23 | California state-and-local other revenue 2024 +43% | real event | Interest earnings U20 $10.7B to $20.7B as rates rose. |
| 27 | Texas state debt 2024 +31% | Census coding (note on 2022-2024) | Year-end long-term debt 49U goes $38.4B, $59.5B, $48.0B, $64.9B (2021-2024), while debt issued minus retired (29U - 39U) is only +$2.0B, +$3.2B, +$4.3B. Census's own items don't reconcile; not resolved with Census. |

### Minneapolis, fiscal 2017-2023 (design review concern 1, and the sales-tax request)

Source: the City's ACFRs on the FAC, 2020-12-CENSUS-0000186308 and 2024-12-GSAFAC-0000370997 (Schedule 2, changes in net position, 2015-2024). Minneapolis's fiscal year is the calendar year; fiscal Y is Census survey Y+1.

- **Sales tax is tax increment, fiscal 2017-2020 (Census coding; note on each year).** Census's T09 equals the City's property tax increment to the thousand: 55,666; 62,129; 66,303; 69,418. Tax increment is also inside T01 (2019: 353,456 against audited property tax 287,049 plus tax increment 66,303). The City's real local sales, entertainment and lodging taxes (83,266; 89,794; 89,182; 49,290) are left out. From fiscal 2021 T09 is the real sales tax again (2023: T09 + T10 + T19 = 77,608 = audited local taxes), so the 2021 "drop" is the miscoding ending. This answers the open request in `docs/requests.md`: Census coding error, flagged on the page.
- **Conduit bonds (Census reclassification; notes on 2021).** Through fiscal 2020 Census counted $1.74B of conduit debt (44T) and, it appears, its interest: Census interest paid (I89) $112-138M a year against $18-21M of audited interest on the City's own debt, and Census interest earnings (U20) $92-105M against $15-31M audited. In fiscal 2021 debt falls $1.69B, I89 to $19.0M (audited $17.5M) and U20 to $8.3M (audited $0.8M).
- **Revenue -28% in fiscal 2021 (Census coding; notes on 2020 and 2021).** Both ends are off. Fiscal 2020 property tax (T01 $427.8M) is $50.2M above audited property tax plus tax increment ($377.6M), and 2020 sales tax is tax increment. Fiscal 2021 loses the conduit interest earnings (-$88.7M) and the City's community development charges (A50: $97.6M in 2020, none in 2021; audited $62.5M), which reappear in 2022 under A89.
- **Housing and community development, fiscal 2021-2023 (Census coding; notes).** Census has no current spending (E50) after 2020, only construction (F50: $54.4M, $48.8M, none in 2023), against audited community planning and economic development expenses of $194.2M, $228.5M and $198.4M.
- **Fiscal 2023 (real event, partly coding).** Police +$84.0M: audited public safety expenses rose $56M, and Census stopped listing protective inspection (E66, $24.3M) separately. Other revenue -$72.2M: Census's interest earnings ($1.1M) match only the business-type activities; governmental activities earned $47.9M (note).
- So spending's fall from $1.39B (2020) to $1.08B (2023) is mostly Census: the conduit interest (-$73M) and community development spending (-$150M) leave the record, and construction (highways, the Public Service Building) finished.

### Salt Lake City (design review concern 2)

- **2024: Census imputation (note).** The City did not report for survey 2024, and Census estimated all 50 items (flag I). The estimate carries forward current items and leaves out every construction item and the utility items, so spending falls 50% and revenue is 1.84 times spending. The City's audited fiscal 2024 report (FAC 2024-06-GSAFAC-0000357232, proprietary cash flows and Note 5) shows $522.6M paid for airport construction, $231.4M for sewer construction, $73.4M of governmental capital outlay and $655.0M of new airport debt.
- **2017 and 2018 (+53%, +44%), and spending above revenue in 2018-2021: real event (note on 2016-2023).** The new Salt Lake City International Airport (substantially opened in 2020, final phases through 2024): air transportation construction (F01) $154M, $298M, $546M in 2016-2018, financed with airport revenue bonds (debt $0.58B in 2016, $1.68B in 2017, $4.11B in 2022).

### Huntsville (design review concern 3)

- **Revenue 1.64 and 1.57 times spending, fiscal 2022-2023: Census coding (notes).** From the City's fiscal 2024 report (FAC 2024-09-GSAFAC-0000373984, Schedule D): audited governmental capital outlay was $157.3M and $196.1M, while Census counts $90.9M and $87.1M of general capital outlay; and Census has none of the City's payments to Huntsville City Schools ($33.9M and $36.6M; before 2022 Census recorded them as M12). Census's fiscal 2023 taxes also repeat fiscal 2022's (T09 303,110 both years; audited sales tax $303.1M and $325.5M).
- **Spending +33% from fiscal 2013 to 2014:** fiscal 2013 is a Census estimate (84 of 86 items imputed), and 2014 includes a $124.5M payment to the school district (M12; $105M more than the year before). Filed by rule as imputation.

### Other cities checked

- **Anchorage 2020 (+58%) and 2021 (-32%): Census coding (note on 2020).** Census records $694.6M of special assessments (U11) in fiscal 2020, against $1-4M in other years. The Municipality sold Municipal Light & Power to Chugach Electric Association on October 30, 2020 (FAC 2020-12-CENSUS-0000129836, Note 23); the audited report treats it as a special item of the utility, and electric revenue (A92) leaves Census's record the next year. Census appears to have counted the sale as general revenue.
- **Chicago 2021 (revenue +35%, spending +29%): Census reclassification (note).** Census's fiscal 2021 property tax ($3,348.0M, up from $1,450.2M) equals the audited property tax ($1,568.8M) plus special area (tax increment financing) property tax ($1,027.1M) plus the real estate transaction tax ($752.1M) exactly (FAC 2021-12-CENSUS-0000138815). Financial administration (E23) rises from $162.9M to $2,227.1M while audited general government expenses rose $334M. Census now takes in funds it left out before.
- **Memphis 2014 (-48% spending, -46% revenue): unit change.** Memphis City Schools left the city with the July 2013 merger into Shelby County Schools (E12 -$1.1B, school aid C21 and D21 with it). The 2012 and 2013 records already say so.

### The rest of the design review's list

These were not checked against audited reports; the rule groups below say what the items show.

- **Charleston, SC +65% (2017 to 2018):** fiscal 2013-2017 are Census estimates (98-100% of items imputed), so the jump compares an estimate with a reported year (`rule:census-imputed`). Its 2023 ratio (1.48) is also mostly imputed.
- **Wichita -41% then +40%:** fiscal 2017 is entirely imputed (`rule:census-imputed`); the 2023 rise is construction and public health (`rule:unexplained`).
- **Sacramento +47% (2020 to 2021):** construction (F89 +$182M) and housing (E50 +$116M), `rule:capital-outlay`. Its 0.71 and 0.72 ratios (2023-2024) are not explained by capital outlay alone (`rule:ratio-deficit`).
- **Atlanta +42% (2023 to 2024):** interest on general debt (I89 +$272M) and financial administration (E23 +$100M); not checked (`rule:current-operations`). Its 1.38-1.64 ratios are flagged (`rule:ratio-surplus`).
- **Fargo's swings (34-42%):** construction each time (F89, F44, F01; in 2019, F59 +$71M, natural resources), `rule:capital-outlay`.
- **Phoenix 1.54, Tucson 1.62, Manchester 0.74:** flagged, not explained (`rule:ratio-surplus`, `rule:ratio-deficit`). For Phoenix and Tucson, utility and transit spending above their own revenue doesn't cover the gap; for Manchester, capital outlay doesn't.

### QA round, December 2026 (docs/qa/)

The five page-by-page QA reviews named jumps that pages showed without a word. Each was traced through Census's raw items (state type files and the Individual Unit Files in `data/raw/`); no audited report was opened this time, so a note says where a cause isn't confirmed. They are the QA `finding:` groups in `pipeline/census/anomaly-findings.ts`, and each has a record note.

- **Pass-through entity taxes (21 states; Census reclassification).** Corporate income tax (T41) jumps in one year, by 45% or more and by more than individual income tax (T40) moves, and stays up, in states with elective pass-through entity (PTE) taxes, which partnerships and S corporations pay for their owners. Census's survey has only these two income-tax items; its 2024 technical documentation lists T41 as "Corporation Net Income Tax" and says nothing about PTE taxes. Minnesota Management and Budget's own fiscal 2025 figures show corporate franchise tax of $3.19B and individual income tax of $16.66B, against Census's fiscal 2024 $5.88B and $13.27B; the sums are close ($19.85B and $19.15B), so Census's corporate figure holds about $2.7B that the state books as individual income tax. Census appears to count PTE taxes as corporate income tax; Census hasn't said so. Jump years and T41 (state government): New Jersey 2021 ($3.57B to $5.96B); Alabama, California, Idaho, Illinois, Maryland, Massachusetts, Michigan, Minnesota and New York 2022 (New York $4.95B to $23.69B, Minnesota $2.42B to $5.27B, Illinois $5.73B to $11.03B); Arizona, Colorado, Georgia, Kansas, Rhode Island, Utah and Virginia 2023; Iowa, Kentucky, Missouri and Nebraska 2024 (Nebraska $0.69B to $1.72B). The note is on every record from the jump year, in both scopes, with that scope's numbers. Florida, Tennessee and Wisconsin also jump (2021-2023) but levy no individual income tax or had no new entity tax then, so they get no note.
- **Conduit debt kept or dropped (states and cities; Census reclassification).** Census's 2022 survey dropped item 44T (debt for private borrowers). For each government with such debt, its 2022 long-term debt (49U) was compared with the 2021 debt plus 2022 borrowing (29U) less repayment (39U): for 52 records the conduit debt left the record, for 94 Census appears to have kept it in long-term debt (West Virginia, North Carolina, Oregon, Utah and Minnesota's state governments: all of it), and for 62 part of it. The note now says which, with the fiscal years; before, every one said debt "drops for that reason alone", which was wrong where it didn't drop.
- **Alabama state and local debt 2024 (+32% after inflation).** Local short-term debt (64V) in Census's estimate: $13.06B against $0.41-0.60B in 2022-2023. The 2024 unit file has the Townley Water Authority (014127218273) reporting 64V of 364,000 (thousand dollars) while its 19U, 49U and 61V are 364: a thousand times too large, which Census's sample weighting multiplies into most of the jump.
- **Idaho state and local hospitals 2024 (-73%).** The Kootenai Hospital District (164055189897; E36 $828.5M in 2023) is in the 2022 and 2023 unit files and directories and not in 2024's.
- **West Virginia state debt (2022 +50%, 2024 -28%).** 2022: Census kept the $7.48B of conduit bonds in 49U and records $7.03B of new long-term debt issued (29U, against $1.0-1.4B in other years). 2024: $6.67B retired (39U, against $0.3-0.6B a year). Neither large item is confirmed.
- **Washington individual income tax from 2023:** the capital gains tax.
- **Wilmington's wage tax:** T40 $57.6M through survey 2016, T99 (other taxes) $60.3M from survey 2017.
- **Louisville Metro debt (2022 -88%, 2024 +810%).** Opening debt 2022 $1.32B against closing 2021 $3.75B; opening 2024 $4.31B against closing 2023 $0.47B; interest paid $126-141M a year throughout. About $3-4B, most likely the Metropolitan Sewer District's, is out of Census's count in 2022-2023. Records 2022-2023 are flagged `understates` (debt).
- **Louisville Metro police 2023-2024 (-49% over two years):** E62 $207.6M, $153.4M, $105.7M with total spending flat; in 2023 current highway spending (E44) rises $67.3M. Records 2023-2024 carry a note; not flagged `understates`, since the audited report wasn't checked.
- **Bridgeport police 2024 (-72%):** E62 $101.4M to $28.8M while E89 and F89 rise $44.8M.
- **Nashville property tax 2024 (-35%):** T01 $1.68B to $1.09B, reported, nothing rising to match.
- **Memphis 2024:** C89 $169.7M to $479.6M and T01 $412.9M to $287.3M, both reported; all debt items Census's estimate.
- **Houston fire 2024 (+139%):** E24 $497M to $1.19B, and $1.92B of long-term debt issued: the size of the firefighters' back-pay settlement.
- **New Orleans debt 2023 (-41%):** retirement of $55M and no issue explain only $55M of a $385M fall.
- **Atlanta interest 2024 (+161%):** I89 $168.9M to $440.3M; airport debt is in it.
- **Wichita, Huntsville, Wilmington: no federal aid** in recent years although their single audits show federal spending; Wichita's state aid doubles twice.
- **Utilities from Census items:** a utility the city runs now needs items the city reported (an item Census estimated is no evidence), from the latest year the city reported (Salt Lake City's 2024 estimate has no utility items); Anchorage's electric remnants after its 2020 sale and Charleston, SC's electric items (it runs no electric utility) are listed as not run (`pipeline/cities/responsibilities.ts`).

## Notes added to records

Notes are added by `pipeline/census/data-notes.ts`, which both pipelines call; `tests/anomalies/anomalies.test.ts` checks them.

- **Conduit debt (208 records):** on the first record from Census's 2022 survey and the record after it, wherever debt for private borrowers (44T) was 10% or more of the previous record's debt. It says how much of the previous year's debt it was and whether it left the record (52), stayed in long-term debt (94) or partly stayed (62).
- **Federal COVID-19 relief (548 records):** "Federal aid includes federal COVID-19 relief (the CARES Act of 2020 and the American Rescue Plan of 2021)", on state records for fiscal 2020-2023 and city records for fiscal 2020-2024 whose federal aid is more than 25% and more than $50M (states) or $10M (cities) above the last pre-2020 record.
- **Pass-through entity taxes (98 records):** every record from the jump year in the 21 states above.
- **Case notes:** California 2023-2024 (storm postponement), Texas state government 2022-2024 (debt doesn't reconcile), the QA round's cases above, Minneapolis 2017-2023 (sales tax is tax increment; 2020 property tax; conduit interest; community development; 2023 interest earnings), Salt Lake City 2016-2023 (airport) and 2024 (imputation), Huntsville 2022-2023, Anchorage 2020, Chicago 2021.
- **Financial administration from Census's 2022 survey (38 records):** on the first record of each case in `rule:census-2022-financial-administration` and the record after it (the note and the rule use the same test, and a test checks they pick the same records), saying how much E23 rose and that earlier years aren't comparable.
- **A jump's note goes on two records:** the year of the jump and the year after, so a page whose latest year is the one after still explains the jump in its chart and change line. Such notes name their fiscal years.
- **Payments to other governments by purpose (27 records):** on every city record from Census's 2022 survey on where, in survey 2021, payments to other governments split by purpose (L and M codes other than L89 and M89, outside "other") were 1% or more of spending: Boston, Bridgeport, Denver, Las Vegas, New York City, Omaha, Philadelphia, Seattle and Virginia Beach. It names the functions and amounts that moved into "other" (Las Vegas police $146.6M, its payment to the Las Vegas Metropolitan Police Department; New York City public welfare $5.76B). States lost S67 and J85 the same year, but they were under 1% of spending everywhere (largest California, 0.73%), so no state gets this note.
- **Debt Census estimated (53 records, plus 17 on the year after):** on every city record whose year-end debt (49U) Census imputed. In 40 of them Census carried the debt forward and subtracted the last reported retirement with no new borrowing (Austin fiscal 2016-2020: $6.45B to $1.16B, $1.04B a year, then $7.44B in fiscal 2021), and the note says so with the amount; the other 13 say the change may come from the estimate. The first reported year after an estimate says the year before was an estimate.

## Keeping it current

`tests/anomalies/anomalies.test.ts` reruns the scan on the committed place files and fails if any case is missing from `tests/anomalies/allowlist.json` (or if an allowlisted case no longer occurs). After a data refresh:

1. Run `npx vitest run tests/anomalies` to see the new cases.
2. Look at each one's raw items. Add checked cases to `pipeline/census/anomaly-findings.ts` (and a note to `pipeline/census/data-notes.ts` if the page needs one), or let a rule take them.
3. Run `npx tsx pipeline/census/anomalies-run.ts --classify` (needs `data/raw/`) to redraft the allowlist and this file. Without `--classify` it only rewrites the tables below from the committed allowlist.

Everything from "Counts" down is generated.

## Counts

4301 cases: 4216 year-over-year swings and 85 revenue/spending ratios outside 0.75-1.35.

| Cause | Cases |
| --- | ---: |
| real_event (likely; assigned by rule, not checked) | 2707 |
| unexplained (flagged; not checked) | 1204 |
| census_imputation (likely; assigned by rule, not checked) | 199 |
| census_reclassification (checked) | 79 |
| real_event (checked) | 47 |
| census_coding (checked) | 25 |
| census_reclassification (likely; assigned by rule, not checked) | 20 |
| unit_change (checked) | 8 |
| census_imputation (checked) | 6 |
| unexplained (checked) | 6 |

Causes:

- `real_event`: A real change in the government's finances (federal relief, a tax swing, a construction program, new borrowing, a sale).
- `census_reclassification`: Census changed how it codes or collects an item between years, so the figures on either side of the change aren't measured the same way.
- `census_imputation`: Census estimated the figures because the government didn't report them, and the estimate moves differently from the reported years.
- `census_coding`: Census's figure for this government and year appears to be coded in the wrong category or year; the government's own audited report shows otherwise.
- `unit_change`: An agency, utility or school system moved into or out of the government that Census reports.
- `census_basis`: A result of Census's general revenue and general expenditure definitions, not of the government's finances (for example, a transit tax counted as general revenue while the transit system's spending is outside general expenditure).
- `mapping_error`: An error in our mapping of Census items to fields (fixed; listed for the record).
- `unexplained`: Not yet explained: the item-level change is listed, but no audited report or Census note has been checked.

## Groups

| Group | Cause | Checked | Cases | Reason |
| --- | --- | --- | ---: | --- |
| `finding:alabama-2024-short-term-debt` | census_coding | yes | 1 | Alabama's local short-term debt (64V) in Census's 2024 estimate is $13.06B, against $0.41-0.60B in 2022-2023. In the 2024 Individual Unit File the Townley Water Authority (Census ID 014127218273), a sampled special district, reports 64V of 364,000 (thousand dollars) while its 19U, 49U and 61V are 364: a thousand times too large, most likely a keying error, which Census's sample weighting multiplies into most of the jump. Not confirmed with Census. |
| `finding:anchorage-utility-sale` | census_coding | yes | 5 | Census records $694.6M of special assessments (U11) for Anchorage in fiscal 2020, against $1-4M in other years. The Municipality sold its electric utility (Municipal Light & Power) to Chugach Electric Association on October 30, 2020 (audited 2020 report, FAC 2020-12-CENSUS-0000129836, Note 23), and electric utility revenue (A92) disappears from Census's record the next year. The audited report treats the sale as a special item of the utility, not as special assessments; Census appears to have counted sale proceeds as general revenue. Fiscal 2021 revenue falls back for the same reason. |
| `finding:atlanta-2024-interest` | unexplained | yes | 2 | Atlanta's interest on general debt (I89) rises from $168.9M to $440.3M in survey 2024. It includes interest on Hartsfield-Jackson Atlanta International Airport's debt (Census counts airports in general government; airport charges A01 $682.1M); the rise hasn't been checked against the audited report. |
| `finding:bridgeport-2024-police` | census_coding | yes | 2 | Bridgeport's police spending (E62) falls from $101.4M to $28.8M in survey 2024 while spending Census can't assign to a function rises $44.8M (E89 +$28.4M, F89 +$16.4M); fire (E24) also falls $8.6M. A cut of this size is unlikely; probably a change in how the spending was reported. The City's audited report hasn't been checked. |
| `finding:california-2022-spending` | real_event | yes | 6 | California's fiscal 2022 (July 2021 to June 2022) spent a record surplus and federal relief: Medi-Cal and other public welfare +$21.6B (Census moved Medicaid vendor payments from E74 to E79 that year, inside the same field), financial administration (E23) +$11.6B, consistent with the Golden State Stimulus payments to residents, aid to local governments in 'other' (M89, M30) +$10.9B, higher education +$13.3B and K-12 +$10.5B. Census's 2022 code change also moved $2.7B of Medicare drug payments to the federal government (S67, public welfare) into S89 ('other'). |
| `finding:california-income-tax-timing` | real_event | yes | 13 | California's income taxes (T40, T41) moved with filing deadlines and capital gains. Fiscal 2020 (to June 2020) lost payments when the 2020 deadline moved from April 15 to July 15, and fiscal 2021 received them on top of a capital-gains surge (individual income tax $84.4B to $146.3B). In 2023 the state postponed its filing and payment deadline to November 16, 2023 for most counties after winter storms, so payments normally made by June 2023 arrived in fiscal 2024 (individual $146.2B, $96.4B, $123.1B in fiscal 2022-2024). |
| `finding:california-medicaid-expansion` | real_event | yes | 4 | Medi-Cal's expansion under the Affordable Care Act (January 2014) had its first full year in fiscal 2015, paid almost entirely by the federal government at first: vendor payments (E74) rose $27.4B and federal public welfare aid (B79) $20.3B. |
| `finding:chicago-2021-census-coverage` | census_reclassification | yes | 4 | From fiscal 2021 Census's record for Chicago takes in more of the City's funds. Census's 2021 property tax (T01 $3,348.0M, up from $1,450.2M) equals the audited property tax ($1,568.8M) plus special area (tax increment financing) property tax ($1,027.1M) plus the real estate transaction tax ($752.1M) exactly (FAC 2021-12-CENSUS-0000138815). Financial administration (E23) jumps from $162.9M to $2,227.1M, while the City's audited general government expenses rose only from $2,258.9M to $2,592.8M. |
| `finding:federal-relief-texas-new-york` | real_event | yes | 5 | Federal COVID-19 relief: the CARES Act Coronavirus Relief Fund (spring 2020) and the American Rescue Plan's state fiscal recovery funds (2021), plus higher Medicaid matching. In Census's items it is mostly federal aid for health and hospitals (B42, fiscal 2019-2021: Texas state government $2.1B, $12.5B, $33.3B; Texas state and local $2.5B, $13.0B, $35.3B) and 'other' federal aid (B89, B94). |
| `finding:houston-2024-fire` | real_event | yes | 1 | Houston's fire spending (E24) rises from $497.1M to $1,189.6M in survey 2024 and long-term debt issued (29U) is $1.92B, against $7.7M the year before: about the size and timing of the City's one-time back-pay settlement with its firefighters, paid with judgment bonds in June 2024. The audited report hasn't been checked. |
| `finding:huntsville-2022-2023-spending` | census_coding | yes | 2 | Census's general expenditure for Huntsville in fiscal 2022 and 2023 is far below the City's audited spending, so revenue is 1.64 and 1.57 times spending. Census counts $90.9M and $87.1M of general capital outlay where the audited governmental funds show $157.3M and $196.1M, and none of the City's payments to Huntsville City Schools (audited intergovernmental assistance $33.9M and $36.6M; Census recorded such payments as M12 before 2022). Census's fiscal 2023 taxes also repeat fiscal 2022's (sales tax T09 303,110 both years; audited $303.1M and $325.5M). Source: FAC 2024-09-GSAFAC-0000373984, Schedule D and tax revenues by source. |
| `finding:idaho-2024-kootenai-hospital` | unit_change | yes | 1 | Idaho's local hospital spending (E36) falls from $1.19B to $0.33B in fiscal 2024 because the Kootenai Hospital District (Census ID 164055189897; E36 $754.5M in 2022 and $828.5M in 2023) is in the 2022 and 2023 unit files and directories and not in 2024's. |
| `finding:interest-earnings-california` | real_event | yes | 4 | Interest earnings (U20) rose with interest rates: California's state-and-local U20 went from $2.5B (fiscal 2022) to $10.7B and $20.7B in fiscal 2023 and 2024. Other miscellaneous revenue (U99) also rose. |
| `finding:louisville-debt-coverage` | census_reclassification | yes | 2 | Census's debt for Louisville Metro: closing 49U $3.75B in survey 2021, opening 19U $1.32B and closing $0.54B in 2022, $0.47B in 2023, opening $4.31B and closing $4.41B in 2024, while interest paid (I89) stays at $126-141M a year and sewer construction (F80, the Metropolitan Sewer District's) is in the record every year. About $3-4B of long-term debt, most likely the sewer district's, is out of Census's count in 2022-2023 and back in 2024; the conduit bonds (44T $0.90B) account for little of it. |
| `finding:louisville-police-and-highways` | census_coding | yes | 3 | Louisville Metro's police spending (E62) falls from $207.6M (survey 2022) to $153.4M (2023) and $105.7M (2024) while total spending is flat ($2.22B, $2.25B, $2.21B); in 2023 current highway spending (E44) rises $67.3M, about the police drop. Probably a change in how spending was reported, not cuts; Metro's audited report hasn't been checked. The 2024 highway rise is construction (F44 +$126.6M) and stays under its rule. |
| `finding:memphis-2024-revenue` | unexplained | yes | 3 | Memphis in survey 2024: other state aid (C89, reported) $169.7M to $479.6M, property tax (T01, reported) $412.9M to $287.3M, federal aid (B89) $128.7M to $60.4M; Census estimated 21 of the 58 items, including all debt items. The audited report hasn't been checked. |
| `finding:memphis-schools` | unit_change | yes | 7 | Memphis City Schools was part of the City of Memphis in Census's files until it merged into Shelby County Schools in July 2013: about $1.1B a year of K-12 spending (E12) and the state and county school aid that paid for it (C21, D21) leave the city's record in fiscal 2014. The 2012 and 2013 records already say so. |
| `finding:minneapolis-2020-2021-revenue` | census_coding | yes | 3 | Minneapolis's Census revenue falls 28% from fiscal 2020 to 2021 ($1.37B to $0.99B), while the City's audited governmental revenue barely moved. The fall is Census coding on both sides: fiscal 2020 property tax (T01 $427.8M) is $50.2M above the audited property tax plus tax increment ($377.6M), and 2020 sales tax is tax increment (above); fiscal 2021 drops conduit-bond interest earnings (-$88.7M, above) and leaves out the City's community development charges (A50, $97.6M in 2020; audited charges for community planning and economic development $62.5M in 2021, back in 2022 under A89), which is also why charges rise again in 2022. |
| `finding:minneapolis-2023` | real_event | yes | 3 | Fiscal 2023: police (E62) +$84.0M, partly real (the City's audited public safety expenses rose from $305.8M to $362.0M) and partly Census no longer listing protective inspection (E66, $24.3M in 2022, in 'other') separately. Other revenue falls $72.2M because Census's 2023 interest earnings (U20 $1.1M) match only the City's business-type activities ($1.1M audited); its governmental activities earned $47.9M, and special assessments (U11, $37.6M in 2022) are missing. |
| `finding:minneapolis-conduit-debt` | census_reclassification | yes | 4 | Through survey 2021 (fiscal 2020) Census counted debt Minneapolis issued for private borrowers (conduit bonds, 44T: $1.74B at the end of 2020) and, it appears, the interest on it: Census's interest paid (I89) was $112-138M a year in fiscal 2018-2020 against the City's audited interest on its own debt of $18-21M, and Census's interest earnings (U20) $92-105M against audited $15-31M. Census stopped collecting conduit debt in survey 2022, and in fiscal 2021 I89 falls to $19.0M (audited $17.5M) and U20 to $8.3M (audited $0.8M). |
| `finding:minneapolis-housing-2021-2023` | census_coding | yes | 1 | From fiscal 2021 Census has no current housing and community development spending (E50) for Minneapolis, only construction (F50: $54.4M, $48.8M, none in 2023), after $144-200M a year of E50 in 2015-2020. The City's audited community planning and economic development expenses were $194.2M, $228.5M and $198.4M in 2021-2023, in line with earlier years, so Census leaves most of this spending out (2023 is shown as not reported). |
| `finding:minneapolis-sales-tax-is-tax-increment` | census_coding | yes | 1 | Census's general sales tax (T09) for Minneapolis in fiscal 2017-2020 equals the City's audited property tax increment to the thousand (55,666; 62,129; 66,303; 69,418), and tax increment is also in Census's property tax (T01; 2019: T01 353,456 vs audited property tax 287,049 + tax increment 66,303). The City's actual local sales, entertainment and lodging taxes (audited 'local taxes' 83,266; 89,794; 89,182; 49,290) are left out. From fiscal 2021, T09 is the real sales tax again, so the 2021 drop is the coding ending, not a fall in sales tax. Source: the City's ACFRs (FAC 2020-12-CENSUS-0000186308 and 2024-12-GSAFAC-0000370997, Schedule 2). |
| `finding:nashville-2024-property-tax` | unexplained | yes | 1 | Nashville's property tax (T01, reported) falls from $1.68B to $1.09B in survey 2024 with no other revenue rising to match, so general revenue falls 15%. Metro's audited report hasn't been checked; the change may be in what was reported. |
| `finding:new-orleans-2023-debt` | census_coding | yes | 1 | New Orleans survey 2024 (fiscal 2023): opening long-term debt (19U) $1.005B, retired (39U) $55.1M, none issued, closing (49U) $619.1M; about $331M of the fall isn't explained by Census's own items. Not confirmed with Census. |
| `finding:pass-through-entity-taxes` | census_reclassification | yes | 48 | Corporate income tax (T41) jumps in one year, by 45% or more and by more than individual income tax (T40) moves, and stays up, in 21 states that offer elective pass-through entity taxes (paid by partnerships and S corporations for their owners, a response to the federal cap on deducting state taxes): New York $4.95B to $23.69B and California $26.10B to $46.01B in fiscal 2022, Minnesota $2.42B to $5.27B, Massachusetts $3.67B to $6.86B, Illinois $5.73B to $11.03B, New Jersey $3.57B to $5.96B (2021), Kentucky $1.21B to $2.04B and Nebraska $0.69B to $1.72B (2024), and others (docs/data-anomalies.md). Census's survey has one item for corporate (T41, 'Corporation Net Income Tax') and one for individual income tax (T40), and its documentation doesn't mention these taxes. Minnesota Management and Budget's fiscal 2025 figures show corporate franchise tax of $3.19B and individual income tax of $16.66B, against Census's fiscal 2024 $5.88B and $13.27B; the sums are close. So Census appears to count the entity taxes as corporate income tax; Census hasn't said so. |
| `finding:salt-lake-city-2024-imputed` | census_imputation | yes | 6 | Salt Lake City did not report for survey 2024: Census estimated all 50 items (flag I). The estimate repeats or scales fiscal 2023's current items and leaves out every capital outlay (F) item and the utility items, so spending falls 50% and revenue is 1.84 times spending. The City's audited fiscal 2024 report (FAC 2024-06-GSAFAC-0000357232) shows $522.6M paid for airport construction, $231.4M for the sewer utility and $73.4M of governmental capital outlay, and $655.0M of new airport debt, none of which is in Census's figures. |
| `finding:salt-lake-city-airport` | real_event | yes | 9 | The rebuilding of Salt Lake City International Airport (terminal redevelopment substantially opened in 2020, final phases through 2024, per the City's audited report): airport construction (F01) $154M (2016), $298M, $546M (2018) and $395-464M in 2022-2023, financed with airport revenue bonds (debt $0.58B in 2016 to $1.68B in 2017 and $4.11B in 2022). Spending exceeds revenue in 2018-2021 for the same reason. |
| `finding:texas-debt` | census_coding | yes | 1 | Census's year-end long-term debt (49U) for the Texas state government doesn't follow from the borrowing and repayment Census itself records: $38.4B (2021), $59.5B, $48.0B, $64.9B (2024), while long-term debt issued minus retired (29U - 39U) was +$2.0B, +$3.2B and +$4.3B in 2022-2024. The 2023 figure looks low or the 2022 and 2024 figures high; not resolved with Census. |
| `finding:washington-capital-gains-tax` | real_event | yes | 2 | Washington's individual income tax (T40) appears in fiscal 2023: its tax on long-term capital gains, first collected that year. Washington taxes no wages or salaries. |
| `finding:west-virginia-debt` | census_coding | yes | 3 | West Virginia state government: in survey 2022 long-term debt (49U) goes from $5.89B to $20.01B. Census kept the former conduit bonds (44T, $7.48B) in 49U, and records $7.03B of new long-term debt issued (29U) against $1.0-1.4B in other years. In 2024 it records $6.67B retired (39U) against $0.3-0.6B a year in 2021-2023, and 49U falls to $15.07B. Neither large item is confirmed with Census. |
| `finding:wichita-federal-and-state-aid` | census_coding | yes | 2 | Census records no federal aid for Wichita in surveys 2023-2024 (fiscal 2022-2023), while the City's single audits show $406M of federal spending in fiscal 2024; other state aid (C89) doubles each year, $38.5M, $84.5M, $154.6M. Census appears to leave out the City's federal money or count it as state aid; not confirmed with Census. |
| `finding:wilmington-wage-tax` | census_reclassification | yes | 1 | Census counts Wilmington's wage tax (earned income tax) as individual income tax (T40, $57.6M) through survey 2016 and as other taxes (T99, $60.3M) from survey 2017. |
| `rule:census-2022-codes` | census_reclassification | yes | 20 | Survey year 2022 (Census of Governments): Census stopped using several item codes, which appear in no 2022-2024 file for any state or city. Debt issued for private borrowers (44T) is no longer collected, cities' payments to other governments by purpose (L and M codes) became one code (L89, M89) in 'other', and states' Medicare drug payments to the federal government (S67, public welfare) moved to S89 ('other'). Most of this change is those codes. |
| `rule:borrowing` | real_event | rule | 43 | New long-term borrowing, refunding or repayment (Census items 49U long-term and 64V short-term debt outstanding at year end). |
| `rule:capital-outlay` | real_event | rule | 630 | Most of the change is construction or other capital outlay (Census F and G codes), which rises and falls as large projects start and finish. |
| `rule:census-2022-financial-administration` | census_reclassification | rule | 20 | Most of the change is financial administration (E23) rising in Census's 2022 survey and staying up in every later year (at least half the rise is kept), so it is not relief that ended. Many governments' E23 rose at once that year (New York City $0.57B to $10.12B, Philadelphia $0.08B to $1.03B, the states' total $31.7B to $57.4B), with no matching fall in the cities' other functions, and Census's own published financial administration for all state and local governments rose from $59.3B (2021) to $98.6B (2022), then $98.1B and $101.0B (GS00LOCALFIN line LF0180). That points to a change in what Census counts as financial administration in its 2022 survey; Census's technical documentation doesn't describe it, and the cases were not checked one by one against audited reports (Chicago's, which was, is the finding chicago-2021-census-coverage). The first record of each case carries a note. |
| `rule:census-imputed` | census_imputation | rule | 199 | Most of the change is in items Census estimated (flag I) because the government did not report them that year, or the record is mostly estimated. The jump compares an estimate with reported figures. |
| `rule:charges` | real_event | rule | 38 | Most of the change is current charges (A codes): fees, tuition, hospital or airport charges and similar. |
| `rule:conduit-debt` | real_event | rule | 2 | Most of the change is debt issued for private borrowers (Census item 44T, conduit or industrial revenue bonds), which Census counted in total debt through 2021. It rises and falls with conduit deals, and the borrowers, not the government, repay it. |
| `rule:current-operations` | unexplained | rule | 1130 | Most of the change is current spending or aid paid to other governments (E, J, L, M, Q, S codes) in this function: a new or ended program, a one-time payment, or a change in how the government reports the function to Census. Not checked case by case. |
| `rule:federal-aid` | real_event | rule | 105 | Most of the change is federal aid (B codes), for example the Medicaid expansion of 2014-2016 or a large one-time grant. |
| `rule:federal-relief-2020-2024` | real_event | rule | 228 | Most of the change is federal aid (B codes) in fiscal 2020-2024: CARES Act and American Rescue Plan relief and enhanced Medicaid matching rising, then ending. |
| `rule:income-taxes` | real_event | rule | 365 | Most of the change is individual or corporate income tax (T40, T41). These swing with capital gains and profits: the 2020 filing deadline moved from April to July (lower fiscal 2020, higher fiscal 2021), receipts boomed in 2021-2022 and fell back in 2023, and some states changed rates or business tax structure. |
| `rule:interest-earnings` | real_event | rule | 156 | Most of the change is interest earnings (U20), which fell with interest rates in 2020-2021 and rose with them in 2023-2024 (some governments also record investment losses or gains). |
| `rule:interest-paid` | real_event | rule | 141 | Interest on general debt (I89) changed with borrowing, refunding or one-time payments. |
| `rule:medicaid-welfare` | real_event | rule | 59 | Most of the change is public welfare, mostly Medicaid (E74, E77, E79, M79 and related codes): the 2014-2016 Medicaid expansion and the 2020-2023 continuous-enrollment rule grew it, and the end of continuous enrollment in 2023-2024 shrank it. |
| `rule:misc-revenue` | real_event | rule | 231 | Most of the change is miscellaneous general revenue (U codes other than interest: special assessments, sale of property, settlements, donations and other). |
| `rule:pandemic-programs` | real_event | rule | 173 | Most of the change is current spending or aid to other governments (E, J, M, Q codes) in fiscal 2020-2024 in a function that pandemic relief money was largely spent through: public health and hospitals (testing, vaccination), housing and community development (emergency rental assistance), and administration or 'other' (relief payments and grants), and the value rose and fell back: a rise is at least half undone by the latest record, and a fall comes after the value had risen more than 25% above its last pre-2020 level. Likely relief spending rising and then ending; not checked case by case. |
| `rule:ratio-capital` | real_event | rule | 3 | Spending is well above revenue because of a large construction program (Census F and G codes) paid for with borrowing or savings; the capital outlay is at least as large as the gap. |
| `rule:ratio-deficit` | unexplained | rule | 9 | Spending is well above revenue and capital outlay doesn't account for the gap. Possible causes are spending of reserves or borrowed money and revenue counted outside the general basis; not checked case by case. |
| `rule:ratio-surplus` | unexplained | rule | 57 | Revenue is well above spending and neither utility or transit spending nor capital outlay accounts for the gap. Possible causes are savings, transfers to funds outside the general basis (pensions, utilities) or Census leaving out spending; not checked case by case. |
| `rule:state-local-aid` | real_event | rule | 347 | Most of the change is aid from the state or from other local governments (C and D codes), including federal relief passed through the state in 2020-2023. |
| `rule:taxes` | real_event | rule | 186 | Most of the change is taxes (T codes): a rate or base change, a new tax, or a swing in collections. |
| `rule:unexplained` | unexplained | rule | 8 | No single kind of item accounts for most of the change; the largest item changes are listed. Not checked case by case. |

## All year-over-year swings, largest first (4216)

| # | Place | Scope | FY | Field | Before | After | Change | Group | Items that moved |
| ---: | --- | --- | ---: | --- | ---: | ---: | ---: | --- | --- |
| 1 | California | state | 2021→2022 | SPENDING TOTAL | $372.02B | $467.08B | $95.06B (+26%) | `finding:california-2022-spending` | E79 +$119.6B; E74 -$119.4B; M79 +$28.2B |
| 2 | California | state | 2020→2021 | REVENUE TOTAL | $318.27B | $410.64B | $92.37B (+29%) | `finding:california-income-tax-timing` | T40 +$61.9B; T41 +$16.3B; B79 +$10.8B |
| 3 | California | state+local | 2020→2021 | rev: individual_income_tax | $84.41B | $146.32B | $61.91B (+73%) | `finding:california-income-tax-timing` | T40 +$61.9B |
| 4 | California | state | 2020→2021 | rev: individual_income_tax | $84.41B | $146.32B | $61.91B (+73%) | `finding:california-income-tax-timing` | T40 +$61.9B |
| 5 | New York | state | 2021→2022 | REVENUE TOTAL | $200.23B | $259.34B | $59.11B (+30%) | `finding:pass-through-entity-taxes` | T41 +$18.7B; T40 +$15.7B; B42 +$11.9B |
| 6 | California | state+local | 2022→2023 | rev: individual_income_tax | $146.19B | $96.38B | -$49.81B (-34%) | `finding:california-income-tax-timing` | T40 -$49.8B |
| 7 | California | state | 2022→2023 | rev: individual_income_tax | $146.19B | $96.38B | -$49.81B (-34%) | `finding:california-income-tax-timing` | T40 -$49.8B |
| 8 | California | state+local | 2014→2015 | spend: public_welfare | $76.93B | $105.15B | $28.22B (+37%) | `finding:california-medicaid-expansion` | E74 +$27.4B; E79 +$528.0M; J67 +$197.9M |
| 9 | California | state+local | 2023→2024 | rev: individual_income_tax | $96.38B | $123.10B | $26.72B (+28%) | `finding:california-income-tax-timing` | T40 +$26.7B |
| 10 | California | state | 2023→2024 | rev: individual_income_tax | $96.38B | $123.10B | $26.72B (+28%) | `finding:california-income-tax-timing` | T40 +$26.7B |
| 11 | Ohio | state+local | 2021→2022 | DEBT | $98.80B | $72.71B | -$26.09B (-26%) | `rule:census-2022-codes` | 44T -$32.7B; 49U +$7.0B; 64V -$461.8M |
| 12 | Texas | state+local | 2020→2021 | rev: federal_aid | $67.60B | $93.23B | $25.64B (+38%) | `finding:federal-relief-texas-new-york` | B42 +$22.4B; B79 +$884.5M; B21 +$809.1M |
| 13 | California | state | 2014→2015 | spend: public_welfare | $83.49B | $109.03B | $25.54B (+31%) | `finding:california-medicaid-expansion` | E74 +$27.4B; M79 -$1.9B; M67 -$132.0M |
| 14 | Kentucky | state+local | 2021→2022 | DEBT | $54.26B | $28.74B | -$25.52B (-47%) | `rule:census-2022-codes` | 44T -$15.8B; 49U -$9.4B; 64V -$360.8M |
| 15 | Illinois | state | 2021→2022 | DEBT | $64.74B | $41.80B | -$22.94B (-35%) | `rule:census-2022-codes` | 44T -$24.8B; 49U +$1.9B; 64V +$62K |
| 16 | New York | state+local | 2020→2021 | rev: federal_aid | $79.56B | $102.00B | $22.44B (+28%) | `finding:federal-relief-texas-new-york` | B89 +$6.8B; B94 +$5.9B; B42 +$5.6B |
| 17 | Texas | state | 2020→2021 | rev: federal_aid | $62.35B | $84.73B | $22.38B (+36%) | `finding:federal-relief-texas-new-york` | B42 +$20.9B; B79 +$858.2M; B46 +$251.2M |
| 18 | California | state | 2021→2022 | spend: other | $11.02B | $31.78B | $20.76B (+188%) | `finding:california-2022-spending` | M89 +$7.8B; E89 +$5.3B; M30 +$3.1B |
| 19 | California | state | 2014→2015 | rev: federal_aid | $59.93B | $80.65B | $20.73B (+35%) | `finding:california-medicaid-expansion` | B79 +$20.3B; B46 +$471.1M; B21 +$321.5M |
| 20 | California | state+local | 2014→2015 | rev: federal_aid | $70.76B | $91.38B | $20.62B (+29%) | `finding:california-medicaid-expansion` | B79 +$20.3B; B46 +$522.5M; B21 +$304.4M |
| 21 | California | state+local | 2021→2022 | rev: corporate_income_tax | $26.10B | $46.01B | $19.91B (+76%) | `finding:pass-through-entity-taxes` | T41 +$19.9B |
| 22 | California | state | 2021→2022 | rev: corporate_income_tax | $26.10B | $46.01B | $19.91B (+76%) | `finding:pass-through-entity-taxes` | T41 +$19.9B |
| 23 | California | state+local | 2023→2024 | rev: other_revenue | $46.59B | $66.44B | $19.85B (+43%) | `finding:interest-earnings-california` | U20 +$10.0B; U99 +$8.7B; U30 +$819.4M |
| 24 | New York | state+local | 2021→2022 | rev: corporate_income_tax | $12.16B | $31.91B | $19.75B (+162%) | `finding:pass-through-entity-taxes` | T41 +$19.8B |
| 25 | New York | state | 2021→2022 | rev: corporate_income_tax | $4.95B | $23.69B | $18.73B (+378%) | `finding:pass-through-entity-taxes` | T41 +$18.7B |
| 26 | Texas | state+local | 2019→2020 | rev: federal_aid | $50.90B | $67.60B | $16.70B (+33%) | `finding:federal-relief-texas-new-york` | B42 +$10.5B; B79 +$4.4B; B46 +$1.2B |
| 27 | Texas | state | 2023→2024 | DEBT | $53.47B | $70.05B | $16.58B (+31%) | `finding:texas-debt` | 49U +$16.9B; 64V -$366.7M |
| 28 | California | state+local | 2020→2021 | rev: corporate_income_tax | $9.82B | $26.10B | $16.28B (+166%) | `finding:california-income-tax-timing` | T41 +$16.3B |
| 29 | California | state | 2020→2021 | rev: corporate_income_tax | $9.82B | $26.10B | $16.28B (+166%) | `finding:california-income-tax-timing` | T41 +$16.3B |
| 30 | Texas | state | 2019→2020 | rev: federal_aid | $46.15B | $62.35B | $16.20B (+35%) | `finding:federal-relief-texas-new-york` | B42 +$10.4B; B79 +$4.4B; B46 +$1.2B |
| 31 | California | state+local | 2022→2023 | rev: corporate_income_tax | $46.01B | $29.94B | -$16.07B (-35%) | `finding:california-income-tax-timing` | T41 -$16.1B |
| 32 | California | state | 2022→2023 | rev: corporate_income_tax | $46.01B | $29.94B | -$16.07B (-35%) | `finding:california-income-tax-timing` | T41 -$16.1B |
| 33 | New York | state | 2021→2022 | rev: individual_income_tax | $55.00B | $70.74B | $15.74B (+29%) | `finding:pass-through-entity-taxes` | T40 +$15.7B |
| 34 | Florida | state+local | 2022→2023 | spend: other | $20.98B | $36.55B | $15.56B (+74%) | `rule:pandemic-programs` | E03 +$13.0B; E21 +$1.4B; E89 +$555.1M |
| 35 | Florida | state | 2022→2023 | spend: other | $10.58B | $25.90B | $15.33B (+145%) | `rule:pandemic-programs` | E03 +$13.0B; E21 +$1.4B; M89 +$403.2M |
| 36 | Illinois | state+local | 2021→2022 | spend: k12_education | $30.43B | $45.30B | $14.87B (+49%) | `rule:current-operations` | E12 +$14.4B; F12 +$1.0B; G12 -$506.1M |
| 37 | California | state+local | 2022→2023 | rev: other_revenue | $32.16B | $46.59B | $14.43B (+45%) | `finding:interest-earnings-california` | U20 +$8.2B; U99 +$5.1B; U50 +$631.5M |
| 38 | California | state | 2022→2023 | spend: other | $31.78B | $45.15B | $13.37B (+42%) | `rule:pandemic-programs` | M89 +$8.3B; E89 +$2.1B; E66 +$1.4B |
| 39 | California | state | 2021→2022 | spend: higher_education | $51.61B | $64.96B | $13.34B (+26%) | `finding:california-2022-spending` | E18 +$8.4B; Q18 +$2.6B; J19 +$2.1B |
| 40 | Missouri | state+local | 2021→2022 | DEBT | $49.65B | $36.34B | -$13.31B (-27%) | `rule:census-2022-codes` | 44T -$18.5B; 49U +$5.1B; 64V +$75.9M |
| 41 | Indiana | state | 2021→2022 | DEBT | $21.78B | $8.58B | -$13.20B (-61%) | `rule:census-2022-codes` | 44T -$13.6B; 49U +$443.3M; 64V -$1.1M |
| 42 | Florida | state | 2023→2024 | spend: other | $25.90B | $12.78B | -$13.12B (-51%) | `rule:pandemic-programs` | E03 -$12.6B; E21 -$834.6M; M30 +$127.3M |
| 43 | Georgia | state | 2020→2021 | REVENUE TOTAL | $48.11B | $60.94B | $12.83B (+27%) | `rule:federal-relief-2020-2024` | B42 +$7.3B; T40 +$2.5B; T09 +$784.8M |
| 44 | California | state | 2021→2022 | spend: government_administration | $8.01B | $20.79B | $12.78B (+159%) | `finding:california-2022-spending` | E23 +$11.6B; M25 +$3.7B; E25 -$2.6B |
| 45 | California | state+local | 2021→2022 | spend: government_administration | $23.56B | $35.91B | $12.34B (+52%) | `finding:california-2022-spending` | E23 +$12.0B; E29 +$1.7B; E25 -$1.5B |
| 46 | Missouri | state | 2021→2022 | DEBT | $19.14B | $7.03B | -$12.12B (-63%) | `rule:census-2022-codes` | 44T -$14.7B; 49U +$2.6B; 64V +$661K |
| 47 | California | state | 2023→2024 | spend: other | $45.15B | $33.13B | -$12.03B (-27%) | `rule:pandemic-programs` | M89 -$6.8B; E89 -$5.3B; F89 -$787.4M |
| 48 | New Jersey | state+local | 2021→2022 | spend: k12_education | $29.21B | $41.13B | $11.92B (+41%) | `rule:current-operations` | E12 +$11.9B; F12 +$300.3M; G12 -$290.1M |
| 49 | Illinois | state | 2021→2022 | rev: federal_aid | $30.77B | $42.57B | $11.79B (+38%) | `rule:federal-relief-2020-2024` | B42 +$8.5B; B79 +$2.1B; B21 +$1.5B |
| 50 | Illinois | state+local | 2021→2022 | rev: federal_aid | $37.10B | $48.59B | $11.49B (+31%) | `rule:federal-relief-2020-2024` | B42 +$8.3B; B89 +$4.1B; B79 +$1.9B |
| 51 | California | state+local | 2023→2024 | rev: corporate_income_tax | $29.94B | $41.41B | $11.47B (+38%) | `finding:california-income-tax-timing` | T41 +$11.5B |
| 52 | California | state | 2023→2024 | rev: corporate_income_tax | $29.94B | $41.41B | $11.47B (+38%) | `finding:california-income-tax-timing` | T41 +$11.5B |
| 53 | Alabama | state+local | 2023→2024 | DEBT | $31.43B | $42.78B | $11.36B (+36%) | `finding:alabama-2024-short-term-debt` | 64V +$12.6B; 49U -$1.2B |
| 54 | Florida | state+local | 2023→2024 | spend: other | $36.55B | $25.26B | -$11.29B (-31%) | `rule:pandemic-programs` | E03 -$12.6B; F89 +$898.1M; E21 -$834.6M |
| 55 | New York | state | 2021→2022 | spend: other | $11.73B | $22.91B | $11.18B (+95%) | `rule:current-operations` | E89 +$9.1B; M89 +$5.1B; M94 -$3.5B |
| 56 | Florida | state | 2021→2022 | rev: federal_aid | $43.29B | $54.44B | $11.15B (+26%) | `rule:federal-relief-2020-2024` | B79 +$7.4B; B21 +$3.6B; B50 +$148.1M |
| 57 | New Mexico | state+local | 2021→2022 | REVENUE TOTAL | $30.67B | $41.60B | $10.92B (+36%) | `rule:taxes` | T53 +$2.9B; U41 +$2.6B; A36 +$1.7B |
| 58 | New York | state+local | 2021→2022 | spend: government_administration | $11.90B | $22.57B | $10.67B (+90%) | `rule:census-2022-financial-administration` | E23 +$9.9B; E25 +$766.3M; G31 -$25.9M |
| 59 | California | state+local | 2021→2022 | spend: other | $38.68B | $49.30B | $10.61B (+27%) | `finding:california-2022-spending` | E89 +$8.0B; S89 +$3.0B; G89 -$1.8B |
| 60 | New Mexico | state | 2021→2022 | REVENUE TOTAL | $25.40B | $35.40B | $10.00B (+39%) | `rule:unexplained` | T53 +$2.9B; U41 +$2.6B; A36 +$1.7B |
| 61 | New York City, NY | city | 2021→2022 | spend: government_administration | $2.79B | $12.68B | $9.90B (+355%) | `rule:census-2022-financial-administration` | E23 +$9.6B; E25 +$273.5M; E29 +$64.4M |
| 62 | California | state | 2023→2024 | rev: other_taxes | $34.43B | $44.15B | $9.72B (+28%) | `rule:taxes` | T99 +$6.2B; T28 +$1.1B; T19 +$1.0B |
| 63 | Georgia | state+local | 2020→2021 | rev: federal_aid | $19.36B | $29.07B | $9.72B (+50%) | `rule:federal-relief-2020-2024` | B42 +$7.5B; B89 +$608.0M; B79 +$553.5M |
| 64 | New York | state+local | 2021→2022 | spend: other | $30.97B | $40.57B | $9.60B (+31%) | `rule:current-operations` | E89 +$10.1B; F89 -$202.8M; E52 +$167.2M |
| 65 | California | state | 2023→2024 | rev: other_revenue | $20.98B | $30.47B | $9.49B (+45%) | `finding:interest-earnings-california` | U20 +$4.7B; U99 +$3.6B; U30 +$786.8M |
| 66 | Texas | state+local | 2023→2024 | rev: other_revenue | $29.81B | $39.29B | $9.47B (+32%) | `rule:interest-earnings` | U20 +$7.0B; U99 +$2.6B; U41 -$455.8M |
| 67 | California | state | 2023→2024 | spend: natural_resources | $22.29B | $12.95B | -$9.34B (-42%) | `rule:current-operations` | M59 -$6.7B; E59 -$2.2B; F59 -$496.6M |
| 68 | Nashville, TN | city | 2021→2022 | DEBT | $19.19B | $10.08B | -$9.12B (-48%) | `rule:census-2022-codes` | 44T -$10.3B; 49U +$1.1B; 64V +$144.2M |
| 69 | North Carolina | state+local | 2023→2024 | spend: public_welfare | $23.97B | $32.89B | $8.92B (+37%) | `rule:medicaid-welfare` | E79 +$8.6B; F79 +$327.5M; E77 -$1.8M |
| 70 | Florida | state+local | 2021→2022 | rev: sales_tax | $33.94B | $42.66B | $8.72B (+26%) | `rule:taxes` | T09 +$8.7B |
| 71 | California | state | 2022→2023 | spend: natural_resources | $13.64B | $22.29B | $8.65B (+63%) | `rule:current-operations` | M59 +$8.1B; F59 +$519.7M; E59 +$28.8M |
| 72 | Florida | state+local | 2019→2020 | rev: federal_aid | $33.35B | $41.82B | $8.47B (+25%) | `rule:federal-relief-2020-2024` | B42 +$5.7B; B79 +$1.8B; B89 +$1.3B |
| 73 | Georgia | state | 2020→2021 | rev: federal_aid | $17.77B | $26.22B | $8.45B (+48%) | `rule:federal-relief-2020-2024` | B42 +$7.3B; B21 +$351.2M; B79 +$323.2M |
| 74 | Texas | state+local | 2021→2022 | rev: other_taxes | $28.69B | $36.86B | $8.16B (+28%) | `rule:taxes` | T53 +$5.9B; T19 +$1.1B; T12 +$534.4M |
| 75 | New York City, NY | city | 2020→2021 | rev: federal_aid | $8.48B | $16.56B | $8.08B (+95%) | `rule:federal-relief-2020-2024` | B89 +$4.8B; B94 +$1.8B; B50 +$847.7M |
| 76 | New York City, NY | city | 2021→2022 | rev: state_aid | $22.47B | $14.43B | -$8.04B (-36%) | `rule:state-local-aid` | C89 +$14.3B; C21 -$13.4B; C79 -$5.0B |
| 77 | Florida | state | 2021→2022 | rev: sales_tax | $29.87B | $37.84B | $7.97B (+27%) | `rule:taxes` | T09 +$8.0B |
| 78 | Chicago, IL | city | 2022→2023 | DEBT | $19.60B | $27.51B | $7.92B (+40%) | `rule:census-imputed` | 49U +$7.9B (imputed) |
| 79 | Nashville, TN | city | 2012→2013 | DEBT | $4.90B | $12.76B | $7.86B (+161%) | `rule:census-imputed` | 44T +$7.1B (imputed); 49U +$984.6M; 64V -$230.0M |
| 80 | Texas | state | 2021→2022 | rev: other_taxes | $24.96B | $32.78B | $7.81B (+31%) | `rule:taxes` | T53 +$5.9B; T19 +$940.9M; T12 +$534.4M |
| 81 | Illinois | state | 2021→2022 | spend: k12_education | $12.10B | $19.78B | $7.68B (+63%) | `rule:current-operations` | E12 +$6.0B; Q12 +$1.7B |
| 82 | Florida | state | 2019→2020 | rev: federal_aid | $28.97B | $36.47B | $7.50B (+26%) | `rule:federal-relief-2020-2024` | B42 +$5.6B; B79 +$1.8B; B89 +$400.0M |
| 83 | Massachusetts | state | 2014→2015 | spend: government_administration | $9.84B | $2.44B | -$7.40B (-75%) | `rule:current-operations` | M23 -$6.6B; E23 -$702.4M; F31 -$97.2M |
| 84 | Massachusetts | state+local | 2020→2021 | rev: federal_aid | $22.64B | $30.01B | $7.37B (+33%) | `rule:federal-relief-2020-2024` | B42 +$4.2B; B89 +$1.2B; B79 +$1.0B |
| 85 | Massachusetts | state | 2013→2014 | spend: government_administration | $2.56B | $9.84B | $7.28B (+284%) | `rule:current-operations` | M23 +$6.5B; E23 +$671.3M; F31 +$96.4M |
| 86 | North Carolina | state | 2023→2024 | spend: public_welfare | $24.07B | $31.22B | $7.15B (+30%) | `rule:medicaid-welfare` | E79 +$8.6B; M79 -$1.8B; F79 +$326.0M |
| 87 | North Carolina | state+local | 2020→2021 | rev: federal_aid | $24.27B | $31.39B | $7.13B (+29%) | `rule:federal-relief-2020-2024` | B42 +$3.8B; B89 +$2.1B; B21 +$691.9M |
| 88 | California | state | 2021→2022 | spend: natural_resources | $6.64B | $13.64B | $6.99B (+105%) | `rule:current-operations` | E59 +$5.6B; M59 +$1.5B; F59 -$105.2M |
| 89 | New Jersey | state | 2021→2022 | spend: k12_education | $13.60B | $20.40B | $6.81B (+50%) | `rule:current-operations` | E12 +$4.9B; Q12 +$1.5B; M12 +$531.6M |
| 90 | Washington | state+local | 2020→2021 | rev: federal_aid | $17.65B | $24.44B | $6.78B (+38%) | `rule:federal-relief-2020-2024` | B42 +$1.9B; B79 +$1.5B; B89 +$1.4B |
| 91 | New York City, NY | city | 2021→2022 | spend: other | $15.60B | $22.33B | $6.73B (+43%) | `rule:current-operations` | L89 +$8.2B; L94 -$1.9B; E89 +$516.9M |
| 92 | Texas | state+local | 2017→2018 | spend: highways | $15.21B | $21.94B | $6.73B (+44%) | `rule:capital-outlay` | F45 +$6.1B; G45 +$767.8M; F44 -$279.5M |
| 93 | West Virginia | state | 2021→2022 | DEBT | $13.37B | $20.01B | $6.64B (+50%) | `finding:west-virginia-debt` | 49U +$14.1B; 44T -$7.5B; 64V +$4.3M |
| 94 | Nevada | state | 2021→2022 | REVENUE TOTAL | $18.66B | $25.15B | $6.49B (+35%) | `rule:taxes` | B42 +$2.4B; T09 +$1.5B; T01 +$1.0B |
| 95 | California | state | 2015→2016 | rev: charges_fees | $21.37B | $27.79B | $6.41B (+30%) | `rule:charges` | A89 +$3.2B; A18 +$2.6B; A36 +$512.7M |
| 96 | West Virginia | state+local | 2021→2022 | DEBT | $17.09B | $23.44B | $6.34B (+37%) | `finding:west-virginia-debt` | 49U +$14.1B; 44T -$7.8B; 64V +$15.7M |
| 97 | Austin, TX | city | 2020→2021 | DEBT | $1.16B | $7.44B | $6.27B (+540%) | `rule:census-imputed` | 49U +$6.4B (imputed); 44T -$146.1M (imputed) |
| 98 | New Jersey | state+local | 2020→2021 | rev: federal_aid | $20.06B | $26.25B | $6.19B (+31%) | `rule:federal-relief-2020-2024` | B42 +$3.1B; B79 +$1.4B; B89 +$1.2B |
| 99 | Utah | state | 2020→2021 | REVENUE TOTAL | $21.27B | $27.40B | $6.13B (+29%) | `rule:income-taxes` | T40 +$2.9B; B79 +$670.3M; B42 +$629.1M |
| 100 | New York City, NY | city | 2021→2022 | spend: public_welfare | $15.76B | $9.64B | -$6.12B (-39%) | `rule:census-2022-codes` | L67 -$5.8B; E79 +$1.4B; J67 -$802.7M |
| 101 | Virginia | state | 2019→2020 | rev: federal_aid | $11.48B | $17.56B | $6.08B (+53%) | `rule:federal-relief-2020-2024` | B42 +$3.3B; B79 +$2.7B; B89 +$52.3M |
| 102 | Texas | state+local | 2020→2021 | spend: health | $7.04B | $13.10B | $6.06B (+86%) | `rule:pandemic-programs` | E32 +$6.0B; F32 +$82.2M; G32 +$9.0M |
| 103 | North Carolina | state | 2020→2021 | rev: federal_aid | $21.88B | $27.93B | $6.05B (+28%) | `rule:federal-relief-2020-2024` | B42 +$3.3B; B89 +$2.0B; B21 +$537.4M |
| 104 | Massachusetts | state | 2020→2021 | rev: federal_aid | $20.91B | $26.95B | $6.04B (+29%) | `rule:federal-relief-2020-2024` | B42 +$4.2B; B79 +$1.0B; B21 +$244.1M |
| 105 | Virginia | state+local | 2020→2021 | rev: federal_aid | $19.00B | $25.02B | $6.03B (+32%) | `rule:federal-relief-2020-2024` | B42 +$3.4B; B79 +$1.7B; B89 +$328.1M |
| 106 | Virginia | state+local | 2019→2020 | rev: federal_aid | $12.97B | $19.00B | $6.03B (+46%) | `rule:federal-relief-2020-2024` | B42 +$3.3B; B79 +$2.7B; B89 +$188.8M |
| 107 | Texas | state | 2017→2018 | spend: highways | $10.04B | $16.06B | $6.02B (+60%) | `rule:capital-outlay` | F45 +$5.8B; G45 +$777.0M; F44 -$453.7M |
| 108 | New York | state+local | 2023→2024 | rev: other_revenue | $23.20B | $29.05B | $5.85B (+25%) | `rule:interest-earnings` | U20 +$5.1B; U99 +$744.5M; U50 +$51.7M |
| 109 | Illinois | state | 2019→2020 | rev: federal_aid | $20.57B | $26.42B | $5.85B (+28%) | `rule:federal-relief-2020-2024` | B42 +$3.5B; B79 +$1.9B; B46 +$382.5M |
| 110 | Illinois | state | 2021→2022 | spend: other | $16.61B | $22.38B | $5.77B (+35%) | `rule:current-operations` | M30 +$2.6B; E89 +$2.5B; M89 +$1.9B |
| 111 | California | state | 2022→2023 | rev: other_revenue | $15.29B | $20.98B | $5.68B (+37%) | `finding:interest-earnings-california` | U20 +$5.0B; U95 +$251.5M; U50 +$191.0M |
| 112 | California | state+local | 2021→2022 | spend: natural_resources | $7.80B | $13.49B | $5.68B (+73%) | `rule:current-operations` | E59 +$5.8B; F59 -$119.9M; G59 -$45.7M |
| 113 | Massachusetts | state | 2016→2017 | spend: k12_education | $11.94B | $6.30B | -$5.64B (-47%) | `rule:current-operations` | M12 -$4.8B; Q12 -$845.3M; G12 +$169K |
| 114 | Missouri | state+local | 2021→2022 | rev: federal_aid | $16.25B | $21.87B | $5.62B (+35%) | `rule:federal-relief-2020-2024` | B42 +$2.6B; B79 +$1.5B; B89 +$1.4B |
| 115 | New Jersey | state | 2016→2017 | spend: other | $5.01B | $10.63B | $5.62B (+112%) | `rule:current-operations` | E89 +$3.6B; E21 +$2.0B; E66 +$42.1M |
| 116 | Texas | state | 2020→2021 | spend: health | $4.13B | $9.70B | $5.57B (+135%) | `rule:pandemic-programs` | E32 +$5.5B; M32 +$53.1M; F32 +$52.5M |
| 117 | Texas | state | 2020→2021 | rev: other_revenue | $15.44B | $21.01B | $5.57B (+36%) | `rule:misc-revenue` | U99 +$5.1B; U20 -$358.2M; U95 +$343.1M |
| 118 | Detroit, MI | city | 2015→2016 | DEBT | $7.83B | $2.46B | -$5.36B (-69%) | `rule:borrowing` | 49U -$5.4B; 64V -$6.4M |
| 119 | Illinois | state+local | 2021→2022 | rev: corporate_income_tax | $5.73B | $11.03B | $5.30B (+93%) | `finding:pass-through-entity-taxes` | T41 +$5.3B |
| 120 | Illinois | state | 2021→2022 | rev: corporate_income_tax | $5.73B | $11.03B | $5.30B (+93%) | `finding:pass-through-entity-taxes` | T41 +$5.3B |
| 121 | Nevada | state | 2022→2023 | SPENDING TOTAL | $18.42B | $23.71B | $5.29B (+29%) | `rule:current-operations` | Q12 +$3.6B; E79 +$1.0B; M89 +$192.7M |
| 122 | Missouri | state | 2021→2022 | rev: federal_aid | $15.11B | $20.38B | $5.27B (+35%) | `rule:federal-relief-2020-2024` | B42 +$2.8B; B79 +$1.5B; B21 +$954.3M |
| 123 | Kentucky | state | 2021→2022 | DEBT | $15.36B | $10.22B | -$5.15B (-33%) | `rule:census-2022-codes` | 44T -$7.7B; 49U +$2.5B; 64V +$21.8M |
| 124 | West Virginia | state | 2023→2024 | DEBT | $20.23B | $15.08B | -$5.15B (-25%) | `finding:west-virginia-debt` | 49U -$5.1B; 64V +$697K |
| 125 | Pennsylvania | state+local | 2021→2022 | rev: other_revenue | $11.08B | $5.95B | -$5.13B (-46%) | `rule:misc-revenue` | U99 -$4.5B; U20 -$884.1M; U41 +$175.0M |
| 126 | Virginia | state | 2020→2021 | rev: federal_aid | $17.56B | $22.61B | $5.05B (+29%) | `rule:federal-relief-2020-2024` | B42 +$3.3B; B79 +$1.6B; B21 +$252.0M |
| 127 | Illinois | state+local | 2017→2018 | spend: other | $10.94B | $15.85B | $4.91B (+45%) | `rule:current-operations` | E89 +$4.4B; F01 +$294.7M; E52 +$294.0M |
| 128 | Colorado | state+local | 2022→2023 | rev: individual_income_tax | $11.69B | $6.78B | -$4.91B (-42%) | `finding:pass-through-entity-taxes` | T40 -$4.9B |
| 129 | Colorado | state | 2022→2023 | rev: individual_income_tax | $11.69B | $6.78B | -$4.91B (-42%) | `finding:pass-through-entity-taxes` | T40 -$4.9B |
| 130 | Washington | state | 2020→2021 | rev: federal_aid | $15.78B | $20.68B | $4.90B (+31%) | `rule:federal-relief-2020-2024` | B42 +$1.6B; B79 +$1.4B; B89 +$1.2B |
| 131 | Arizona | state | 2017→2018 | DEBT | $14.29B | $9.44B | -$4.85B (-34%) | `rule:conduit-debt` | 44T -$4.3B; 49U -$590.1M; 64V +$2.5M |
| 132 | South Carolina | state+local | 2021→2022 | rev: federal_aid | $13.46B | $18.29B | $4.82B (+36%) | `rule:federal-relief-2020-2024` | B42 +$3.1B; B79 +$1.2B; B89 +$849.8M |
| 133 | New Jersey | state | 2020→2021 | rev: federal_aid | $19.19B | $24.00B | $4.81B (+25%) | `rule:federal-relief-2020-2024` | B42 +$2.2B; B79 +$1.3B; B89 +$1.0B |
| 134 | Pennsylvania | state | 2021→2022 | rev: other_revenue | $8.51B | $3.79B | -$4.72B (-55%) | `rule:misc-revenue` | U99 -$4.6B; U20 -$299.0M; U41 +$175.5M |
| 135 | California | state | 2018→2019 | spend: highways | $10.93B | $15.63B | $4.70B (+43%) | `rule:current-operations` | F44 +$2.2B; M44 +$2.0B; E44 +$763.1M |
| 136 | Texas | state | 2019→2020 | spend: highways | $17.75B | $13.07B | -$4.68B (-26%) | `rule:capital-outlay` | F45 -$6.2B; F44 +$2.1B; G45 -$998.2M |
| 137 | New Jersey | state+local | 2016→2017 | spend: other | $11.23B | $15.80B | $4.57B (+41%) | `rule:current-operations` | E89 +$3.0B; E21 +$2.0B; F89 -$378.9M |
| 138 | South Carolina | state | 2021→2022 | rev: federal_aid | $12.77B | $17.34B | $4.57B (+36%) | `rule:federal-relief-2020-2024` | B42 +$3.2B; B79 +$1.2B; B59 -$596.1M |
| 139 | New York | state | 2014→2015 | rev: other_revenue | $10.97B | $15.52B | $4.55B (+41%) | `rule:misc-revenue` | U99 +$4.5B; U50 +$59.1M; U95 -$51.4M |
| 140 | Texas | state | 2023→2024 | spend: highways | $14.18B | $18.70B | $4.52B (+32%) | `rule:capital-outlay` | F44 +$3.8B; E44 +$662.1M; E45 +$45.6M |
| 141 | Oklahoma | state | 2021→2022 | spend: public_welfare | $7.49B | $12.01B | $4.52B (+60%) | `rule:medicaid-welfare` | E79 +$11.0B; E74 -$6.3B; J68 -$122.5M |
| 142 | Oregon | state+local | 2021→2022 | rev: federal_aid | $15.46B | $19.97B | $4.52B (+29%) | `rule:federal-relief-2020-2024` | B42 +$3.0B; B89 +$1.8B; B79 +$1.1B |
| 143 | Arizona | state+local | 2019→2020 | rev: federal_aid | $17.57B | $22.09B | $4.52B (+26%) | `rule:federal-relief-2020-2024` | B42 +$2.5B; B79 +$1.9B; B89 +$126.4M |
| 144 | Oklahoma | state+local | 2021→2022 | spend: public_welfare | $7.52B | $12.03B | $4.51B (+60%) | `rule:medicaid-welfare` | E79 +$11.0B; E74 -$6.3B; J68 -$122.5M |
| 145 | Maryland | state+local | 2020→2021 | rev: federal_aid | $17.20B | $21.70B | $4.50B (+26%) | `rule:federal-relief-2020-2024` | B79 +$2.1B; B89 +$1.5B; B50 +$455.6M |
| 146 | New York City, NY | city | 2013→2014 | spend: other | $10.88B | $15.29B | $4.42B (+41%) | `rule:current-operations` | E89 +$4.2B; L94 +$267.7M; L89 +$12.2M |
| 147 | Minnesota | state | 2021→2022 | rev: federal_aid | $15.56B | $19.98B | $4.42B (+28%) | `rule:federal-relief-2020-2024` | B79 +$2.1B; B42 +$1.1B; B21 +$1.1B |
| 148 | California | state | 2021→2022 | spend: highways | $17.12B | $12.78B | -$4.35B (-25%) | `rule:current-operations` | M44 -$2.0B; F44 -$1.5B; E44 -$567.8M |
| 149 | Massachusetts | state | 2014→2015 | spend: k12_education | $7.25B | $11.59B | $4.34B (+60%) | `rule:current-operations` | M12 +$3.6B; Q12 +$669.6M; E12 +$45.8M |
| 150 | Arizona | state | 2019→2020 | rev: federal_aid | $16.59B | $20.92B | $4.33B (+26%) | `rule:federal-relief-2020-2024` | B42 +$2.4B; B79 +$1.9B; B21 -$68.4M |
| 151 | Connecticut | state | 2016→2017 | spend: k12_education | $7.96B | $3.64B | -$4.32B (-54%) | `rule:current-operations` | M12 -$4.3B; Q12 -$56.8M |
| 152 | Georgia | state+local | 2022→2023 | spend: other | $8.78B | $13.08B | $4.31B (+49%) | `rule:current-operations` | E89 +$3.0B; E21 +$526.3M; E66 +$492.3M |
| 153 | Oklahoma | state | 2021→2022 | rev: federal_aid | $10.22B | $14.51B | $4.29B (+42%) | `rule:federal-relief-2020-2024` | B79 +$2.6B; B42 +$939.8M; B21 +$720.0M |
| 154 | Minnesota | state+local | 2020→2021 | rev: individual_income_tax | $10.92B | $15.17B | $4.25B (+39%) | `rule:income-taxes` | T40 +$4.2B |
| 155 | Minnesota | state | 2020→2021 | rev: individual_income_tax | $10.92B | $15.17B | $4.25B (+39%) | `rule:income-taxes` | T40 +$4.2B |
| 156 | Massachusetts | state | 2013→2014 | spend: k12_education | $11.46B | $7.25B | -$4.21B (-37%) | `rule:current-operations` | M12 -$3.7B; Q12 -$678.8M; E12 +$157.8M |
| 157 | Oklahoma | state+local | 2021→2022 | rev: federal_aid | $11.11B | $15.31B | $4.21B (+38%) | `rule:federal-relief-2020-2024` | B79 +$2.6B; B42 +$825.5M; B21 +$641.4M |
| 158 | Illinois | state | 2015→2016 | spend: other | $13.55B | $9.36B | -$4.19B (-31%) | `rule:current-operations` | E89 -$3.6B; M89 -$315.8M; M21 -$100.0M |
| 159 | Connecticut | state+local | 2021→2022 | spend: other | $5.51B | $9.70B | $4.19B (+76%) | `rule:current-operations` | E89 +$4.1B; G89 -$197.2M; F89 +$189.1M |
| 160 | New York City, NY | city | 2022→2023 | rev: state_aid | $14.43B | $18.58B | $4.15B (+29%) | `rule:state-local-aid` | C89 +$4.2B |
| 161 | Louisville, KY | city | 2021→2022 | DEBT | $4.65B | $539.0M | -$4.11B (-88%) | `finding:louisville-debt-coverage` | 49U -$3.2B; 44T -$896.6M (imputed); 64V +$909K |
| 162 | Georgia | state+local | 2021→2022 | rev: individual_income_tax | $14.22B | $18.29B | $4.07B (+29%) | `rule:income-taxes` | T40 +$4.1B |
| 163 | Georgia | state | 2021→2022 | rev: individual_income_tax | $14.22B | $18.29B | $4.07B (+29%) | `rule:income-taxes` | T40 +$4.1B |
| 164 | Illinois | state+local | 2017→2018 | rev: individual_income_tax | $13.26B | $17.28B | $4.03B (+30%) | `rule:income-taxes` | T40 +$4.0B |
| 165 | Illinois | state | 2017→2018 | rev: individual_income_tax | $13.26B | $17.28B | $4.03B (+30%) | `rule:income-taxes` | T40 +$4.0B |
| 166 | Oregon | state | 2021→2022 | rev: federal_aid | $13.74B | $17.75B | $4.01B (+29%) | `rule:federal-relief-2020-2024` | B42 +$3.2B; B79 +$1.2B; B21 -$245.2M |
| 167 | California | state | 2022→2023 | spend: highways | $12.78B | $16.76B | $3.99B (+31%) | `rule:current-operations` | M44 +$1.8B; E44 +$1.1B; F44 +$1.1B |
| 168 | California | state+local | 2019→2020 | rev: corporate_income_tax | $13.79B | $9.82B | -$3.97B (-29%) | `rule:income-taxes` | T41 -$4.0B |
| 169 | California | state | 2019→2020 | rev: corporate_income_tax | $13.79B | $9.82B | -$3.97B (-29%) | `rule:income-taxes` | T41 -$4.0B |
| 170 | Louisville, KY | city | 2023→2024 | DEBT | $472.2M | $4.44B | $3.97B (+840%) | `finding:louisville-debt-coverage` | 49U +$3.9B; 64V +$23.8M |
| 171 | Florida | state+local | 2021→2022 | spend: government_administration | $8.91B | $12.84B | $3.93B (+44%) | `rule:census-2022-financial-administration` | E23 +$3.6B; E25 +$410.8M; G29 -$129.4M |
| 172 | New York City, NY | city | 2023→2024 | rev: federal_aid | $15.30B | $11.41B | -$3.89B (-25%) | `rule:federal-relief-2020-2024` | B89 -$3.9B |
| 173 | Pennsylvania | state+local | 2022→2023 | rev: other_revenue | $5.95B | $9.84B | $3.89B (+65%) | `rule:interest-earnings` | U20 +$2.1B; U99 +$1.6B; U41 +$192.1M |
| 174 | Georgia | state | 2022→2023 | spend: other | $5.54B | $9.41B | $3.87B (+70%) | `rule:current-operations` | E89 +$2.6B; E21 +$526.3M; E66 +$488.0M |
| 175 | Colorado | state+local | 2020→2021 | rev: federal_aid | $12.66B | $16.48B | $3.82B (+30%) | `rule:federal-relief-2020-2024` | B42 +$1.9B; B79 +$535.8M; B89 +$423.2M |
| 176 | California | state | 2022→2023 | spend: health | $12.28B | $16.06B | $3.79B (+31%) | `rule:pandemic-programs` | M32 +$2.4B; E32 +$1.3B; F32 -$341K |
| 177 | California | state | 2013→2014 | spend: other | $12.33B | $8.57B | -$3.76B (-30%) | `rule:current-operations` | M30 -$2.1B; E89 -$1.0B; M94 -$532.6M |
| 178 | Illinois | state+local | 2015→2016 | spend: other | $12.09B | $8.37B | -$3.71B (-31%) | `rule:current-operations` | E89 -$3.7B; E01 -$90.0M; F01 +$84.9M |
| 179 | Oregon | state+local | 2023→2024 | rev: individual_income_tax | $13.56B | $9.92B | -$3.65B (-27%) | `rule:income-taxes` | T40 -$3.6B |
| 180 | Nevada | state | 2022→2023 | spend: k12_education | $3.66B | $7.29B | $3.64B (+99%) | `rule:current-operations` | Q12 +$3.6B; E12 +$33.3M; F12 +$5K |
| 181 | Oregon | state | 2023→2024 | rev: individual_income_tax | $13.17B | $9.54B | -$3.64B (-28%) | `rule:income-taxes` | T40 -$3.6B |
| 182 | Rhode Island | state | 2022→2023 | DEBT | $6.83B | $10.47B | $3.63B (+53%) | `rule:borrowing` | 49U +$3.6B; 64V -$1.8M |
| 183 | Pennsylvania | state | 2020→2021 | rev: individual_income_tax | $12.37B | $15.98B | $3.61B (+29%) | `rule:income-taxes` | T40 +$3.6B |
| 184 | Rhode Island | state+local | 2022→2023 | DEBT | $9.83B | $13.43B | $3.60B (+37%) | `rule:borrowing` | 49U +$3.6B; 64V -$2.0M |
| 185 | Georgia | state | 2020→2021 | spend: k12_education | $12.92B | $16.49B | $3.57B (+28%) | `rule:current-operations` | Q12 +$3.6B |
| 186 | California | state | 2021→2022 | spend: housing_community_development | $2.67B | $6.22B | $3.56B (+133%) | `rule:pandemic-programs` | M50 +$3.4B; E50 +$142.1M |
| 187 | Chicago, IL | city | 2020→2021 | REVENUE TOTAL | $10.00B | $13.54B | $3.54B (+35%) | `finding:chicago-2021-census-coverage` | T01 +$1.9B; C89 +$1.5B (imputed); C30 -$868.8M |
| 188 | Illinois | state | 2017→2018 | spend: other | $12.37B | $15.89B | $3.52B (+28%) | `rule:current-operations` | E89 +$4.0B; M30 -$228.4M; M94 -$224.5M |
| 189 | New Mexico | state+local | 2020→2021 | rev: federal_aid | $9.17B | $12.60B | $3.43B (+37%) | `rule:federal-relief-2020-2024` | B79 +$1.4B; B42 +$1.3B; B89 +$463.1M |
| 190 | Baltimore, MD | city | 2021→2022 | DEBT | $949.8M | $4.35B | $3.41B (+358%) | `rule:borrowing` | 49U +$3.4B; 64V +$1.0M |
| 191 | North Carolina | state+local | 2020→2021 | rev: individual_income_tax | $12.51B | $15.91B | $3.40B (+27%) | `rule:income-taxes` | T40 +$3.4B |
| 192 | North Carolina | state | 2020→2021 | rev: individual_income_tax | $12.51B | $15.91B | $3.40B (+27%) | `rule:income-taxes` | T40 +$3.4B |
| 193 | Missouri | state+local | 2019→2020 | rev: federal_aid | $12.54B | $15.91B | $3.37B (+27%) | `rule:federal-relief-2020-2024` | B42 +$2.2B; B79 +$904.0M; B46 +$84.4M |
| 194 | Kentucky | state+local | 2019→2020 | rev: federal_aid | $12.74B | $16.08B | $3.34B (+26%) | `rule:federal-relief-2020-2024` | B42 +$1.7B; B79 +$1.3B; B46 +$105.7M |
| 195 | Missouri | state | 2019→2020 | rev: federal_aid | $11.79B | $15.12B | $3.32B (+28%) | `rule:federal-relief-2020-2024` | B42 +$2.2B; B79 +$904.2M; B21 +$96.2M |
| 196 | North Carolina | state+local | 2023→2024 | rev: other_revenue | $8.10B | $11.42B | $3.32B (+41%) | `rule:interest-earnings` | U20 +$2.4B; U30 +$414.9M; U99 +$346.7M |
| 197 | North Carolina | state | 2021→2022 | spend: government_administration | $2.84B | $6.15B | $3.31B (+117%) | `rule:pandemic-programs` | E23 +$1.4B; M23 +$1.3B; E29 +$460.6M |
| 198 | Pennsylvania | state | 2020→2021 | rev: other_revenue | $5.21B | $8.51B | $3.31B (+63%) | `rule:misc-revenue` | U99 +$3.5B; U20 -$242.6M; U95 +$124.9M |
| 199 | Connecticut | state | 2021→2022 | spend: other | $3.33B | $6.62B | $3.29B (+99%) | `rule:current-operations` | E89 +$3.5B; M30 -$431.7M; M87 +$124.9M |
| 200 | Florida | state | 2017→2018 | spend: other | $5.77B | $9.03B | $3.26B (+57%) | `rule:current-operations` | E03 +$2.7B; E89 +$422.7M; M30 +$91.3M |
| 201 | New Mexico | state | 2020→2021 | rev: federal_aid | $8.63B | $11.87B | $3.24B (+38%) | `rule:federal-relief-2020-2024` | B79 +$1.4B; B42 +$1.3B; B89 +$325.6M |
| 202 | Missouri | state+local | 2022→2023 | spend: public_welfare | $12.16B | $15.39B | $3.24B (+27%) | `rule:medicaid-welfare` | E79 +$3.2B; E77 +$28.2M; F79 +$2.8M |
| 203 | Connecticut | state | 2014→2015 | spend: public_welfare | $7.49B | $4.26B | -$3.23B (-43%) | `rule:medicaid-welfare` | E74 -$3.0B; M79 -$136.1M; E75 -$107.7M |
| 204 | Missouri | state | 2022→2023 | spend: public_welfare | $12.04B | $15.24B | $3.20B (+27%) | `rule:medicaid-welfare` | E79 +$3.2B; E77 +$24.0M; M79 -$8.3M |
| 205 | Kentucky | state | 2019→2020 | rev: federal_aid | $12.22B | $15.41B | $3.19B (+26%) | `rule:federal-relief-2020-2024` | B42 +$1.6B; B79 +$1.3B; B46 +$101.1M |
| 206 | Massachusetts | state+local | 2021→2022 | rev: corporate_income_tax | $3.67B | $6.86B | $3.18B (+87%) | `finding:pass-through-entity-taxes` | T41 +$3.2B |
| 207 | Massachusetts | state | 2021→2022 | rev: corporate_income_tax | $3.67B | $6.86B | $3.18B (+87%) | `finding:pass-through-entity-taxes` | T41 +$3.2B |
| 208 | Texas | state | 2021→2022 | spend: health | $9.70B | $6.58B | -$3.11B (-32%) | `rule:pandemic-programs` | E32 -$3.1B; F32 -$44.1M; M32 +$31.8M |
| 209 | Connecticut | state+local | 2014→2015 | spend: public_welfare | $6.84B | $3.75B | -$3.09B (-45%) | `rule:medicaid-welfare` | E74 -$3.0B; E75 -$107.7M; E79 +$51.2M |
| 210 | California | state | 2015→2016 | spend: natural_resources | $3.81B | $6.90B | $3.09B (+81%) | `rule:current-operations` | E59 +$1.6B; F59 +$1.1B; M59 +$362.5M |
| 211 | Michigan | state+local | 2020→2021 | rev: individual_income_tax | $9.60B | $12.65B | $3.05B (+32%) | `rule:income-taxes` | T40 +$3.1B |
| 212 | Indiana | state | 2017→2018 | rev: individual_income_tax | $5.44B | $8.47B | $3.04B (+56%) | `rule:income-taxes` | T40 +$3.0B |
| 213 | New Mexico | state+local | 2021→2022 | rev: other_taxes | $3.21B | $6.25B | $3.04B (+95%) | `rule:taxes` | T53 +$2.9B; T29 +$120.9M; T22 -$43.2M |
| 214 | Illinois | state | 2016→2017 | spend: other | $9.36B | $12.37B | $3.01B (+32%) | `rule:current-operations` | E89 +$2.6B; M30 +$300.9M; M94 +$213.4M |
| 215 | Minnesota | state | 2019→2020 | rev: federal_aid | $11.56B | $14.55B | $2.99B (+26%) | `rule:federal-relief-2020-2024` | B42 +$2.4B; B79 +$488.1M; B21 +$124.9M |
| 216 | New Mexico | state | 2021→2022 | rev: other_taxes | $3.06B | $6.04B | $2.98B (+98%) | `rule:taxes` | T53 +$2.9B; T29 +$102.3M; T22 -$40.7M |
| 217 | New Jersey | state+local | 2021→2022 | spend: government_administration | $4.24B | $7.22B | $2.98B (+70%) | `rule:pandemic-programs` | E23 +$2.9B; E25 +$66.0M; E29 +$31.5M |
| 218 | Pennsylvania | state | 2022→2023 | rev: other_revenue | $3.79B | $6.76B | $2.97B (+78%) | `rule:misc-revenue` | U99 +$1.5B; U20 +$1.2B; U41 +$191.4M |
| 219 | Michigan | state | 2020→2021 | rev: individual_income_tax | $9.03B | $12.00B | $2.97B (+33%) | `rule:income-taxes` | T40 +$3.0B |
| 220 | New Jersey | state | 2021→2022 | spend: government_administration | $2.28B | $5.24B | $2.96B (+130%) | `rule:pandemic-programs` | E23 +$2.9B; E25 +$50.3M; F25 +$30.1M |
| 221 | Indiana | state+local | 2017→2018 | rev: individual_income_tax | $6.57B | $9.52B | $2.96B (+45%) | `rule:income-taxes` | T40 +$3.0B |
| 222 | Nevada | state+local | 2021→2022 | rev: federal_aid | $7.75B | $10.70B | $2.96B (+38%) | `rule:federal-relief-2020-2024` | B42 +$1.9B; B89 +$990.0M; B79 +$621.7M |
| 223 | Pennsylvania | state+local | 2023→2024 | rev: other_revenue | $9.84B | $12.79B | $2.95B (+30%) | `rule:interest-earnings` | U20 +$1.8B; U99 +$1.2B; U41 -$323.4M |
| 224 | Utah | state+local | 2020→2021 | rev: individual_income_tax | $3.73B | $6.67B | $2.94B (+79%) | `rule:income-taxes` | T40 +$2.9B |
| 225 | Utah | state | 2020→2021 | rev: individual_income_tax | $3.73B | $6.67B | $2.94B (+79%) | `rule:income-taxes` | T40 +$2.9B |
| 226 | South Carolina | state+local | 2019→2020 | rev: federal_aid | $9.78B | $12.72B | $2.94B (+30%) | `rule:federal-relief-2020-2024` | B42 +$2.0B; B79 +$722.0M; B46 +$89.7M |
| 227 | Michigan | state+local | 2021→2022 | spend: higher_education | $11.56B | $14.49B | $2.94B (+25%) | `rule:current-operations` | E18 +$2.1B; J19 +$462.8M; E16 +$428.1M |
| 228 | Washington | state+local | 2023→2024 | rev: other_revenue | $7.03B | $9.94B | $2.90B (+41%) | `rule:interest-earnings` | U20 +$2.3B; U99 +$537.9M; U50 +$202.3M |
| 229 | South Carolina | state | 2019→2020 | rev: federal_aid | $9.28B | $12.19B | $2.90B (+31%) | `rule:federal-relief-2020-2024` | B42 +$2.0B; B79 +$725.6M; B46 +$99.0M |
| 230 | Illinois | state+local | 2021→2022 | spend: government_administration | $6.75B | $9.65B | $2.90B (+43%) | `rule:census-2022-financial-administration` | E23 +$2.6B; F29 +$575.1M; G29 -$560.8M |
| 231 | Nevada | state | 2021→2022 | rev: federal_aid | $6.41B | $9.30B | $2.89B (+45%) | `rule:federal-relief-2020-2024` | B42 +$2.4B; B79 +$621.7M; B89 -$180.0M |
| 232 | California | state+local | 2015→2016 | spend: natural_resources | $4.83B | $7.71B | $2.88B (+60%) | `rule:current-operations` | E59 +$1.6B; F59 +$1.3B; G59 +$22.0M |
| 233 | Georgia | state+local | 2020→2021 | spend: other | $5.87B | $8.73B | $2.86B (+49%) | `rule:current-operations` | E89 +$2.4B; E21 +$162.7M; E87 +$113.1M |
| 234 | Rhode Island | state | 2020→2021 | REVENUE TOTAL | $9.83B | $12.68B | $2.85B (+29%) | `rule:federal-relief-2020-2024` | B42 +$1.7B; T40 +$515.8M; B89 +$308.6M |
| 235 | Minnesota | state+local | 2021→2022 | rev: corporate_income_tax | $2.42B | $5.27B | $2.85B (+117%) | `finding:pass-through-entity-taxes` | T41 +$2.8B |
| 236 | Minnesota | state | 2021→2022 | rev: corporate_income_tax | $2.42B | $5.27B | $2.85B (+117%) | `finding:pass-through-entity-taxes` | T41 +$2.8B |
| 237 | Kentucky | state+local | 2021→2022 | spend: k12_education | $7.91B | $10.75B | $2.84B (+36%) | `rule:current-operations` | E12 +$2.7B; F12 +$376.0M; G12 -$239.3M |
| 238 | Arizona | state+local | 2015→2016 | spend: public_welfare | $10.11B | $12.94B | $2.83B (+28%) | `rule:medicaid-welfare` | E74 +$2.7B; E79 +$163.3M; J67 +$118.4M |
| 239 | California | state | 2021→2022 | spend: health | $9.46B | $12.28B | $2.82B (+30%) | `rule:current-operations` | M32 +$3.7B; E32 -$844.8M; F32 +$341K |
| 240 | Michigan | state | 2021→2022 | spend: higher_education | $10.29B | $13.10B | $2.80B (+27%) | `rule:current-operations` | E18 +$2.3B; E16 +$419.7M; G18 -$236.0M |
| 241 | Arizona | state | 2015→2016 | spend: public_welfare | $10.40B | $13.20B | $2.80B (+27%) | `rule:medicaid-welfare` | E74 +$2.7B; E79 +$156.1M; J67 +$118.4M |
| 242 | Pennsylvania | state+local | 2020→2021 | rev: other_revenue | $8.29B | $11.08B | $2.79B (+34%) | `rule:misc-revenue` | U99 +$3.5B; U20 -$575.9M; U95 +$124.9M |
| 243 | New Jersey | state+local | 2023→2024 | rev: other_revenue | $9.08B | $11.86B | $2.78B (+31%) | `rule:interest-earnings` | U20 +$1.5B; U99 +$1.1B; U50 +$70.4M |
| 244 | Alaska | state | 2014→2015 | REVENUE TOTAL | $10.44B | $7.66B | -$2.77B (-27%) | `rule:taxes` | T53 -$1.8B; U41 -$576.1M; T41 -$181.1M |
| 245 | Wisconsin | state | 2019→2020 | rev: federal_aid | $10.31B | $13.06B | $2.74B (+27%) | `rule:federal-relief-2020-2024` | B89 +$2.0B; B79 +$631.1M; B59 +$40.7M |
| 246 | Arizona | state | 2014→2015 | rev: federal_aid | $10.55B | $13.27B | $2.72B (+26%) | `rule:federal-aid` | B79 +$2.7B; B46 +$182.0M; B22 -$88.6M |
| 247 | Colorado | state+local | 2020→2021 | rev: individual_income_tax | $7.54B | $10.25B | $2.71B (+36%) | `rule:income-taxes` | T40 +$2.7B |
| 248 | Colorado | state | 2020→2021 | rev: individual_income_tax | $7.54B | $10.25B | $2.71B (+36%) | `rule:income-taxes` | T40 +$2.7B |
| 249 | New Jersey | state+local | 2021→2022 | rev: corporate_income_tax | $5.96B | $8.66B | $2.70B (+45%) | `rule:income-taxes` | T41 +$2.7B |
| 250 | New Jersey | state | 2021→2022 | rev: corporate_income_tax | $5.96B | $8.66B | $2.70B (+45%) | `rule:income-taxes` | T41 +$2.7B |
| 251 | New Mexico | state+local | 2022→2023 | rev: other_revenue | $6.60B | $9.30B | $2.70B (+41%) | `rule:misc-revenue` | U41 +$1.2B; U20 +$906.1M; U99 +$462.5M |
| 252 | New Mexico | state+local | 2021→2022 | rev: other_revenue | $3.91B | $6.60B | $2.70B (+69%) | `rule:misc-revenue` | U41 +$2.6B; U99 +$66.4M; U50 +$51.9M |
| 253 | New York City, NY | city | 2018→2019 | rev: local_aid | $747.1M | $3.44B | $2.70B (+361%) | `rule:state-local-aid` | D89 +$2.6B; D21 +$28.6M; D42 +$21.9M |
| 254 | Chicago, IL | city | 2020→2021 | SPENDING TOTAL | $9.04B | $11.69B | $2.64B (+29%) | `finding:chicago-2021-census-coverage` | E23 +$2.1B; E89 +$355.6M; E32 +$191.3M |
| 255 | Florida | state | 2020→2021 | spend: other | $10.10B | $12.73B | $2.63B (+26%) | `rule:current-operations` | E89 +$2.2B; E21 +$253.9M; M89 +$93.0M |
| 256 | California | state | 2018→2019 | spend: natural_resources | $5.88B | $8.51B | $2.63B (+45%) | `rule:current-operations` | M59 +$1.2B; F59 +$799.1M; E59 +$599.8M |
| 257 | Oregon | state+local | 2020→2021 | rev: individual_income_tax | $8.64B | $11.26B | $2.62B (+30%) | `rule:income-taxes` | T40 +$2.6B |
| 258 | Oregon | state | 2020→2021 | rev: individual_income_tax | $8.64B | $11.26B | $2.62B (+30%) | `rule:income-taxes` | T40 +$2.6B |
| 259 | Rhode Island | state | 2021→2022 | DEBT | $9.44B | $6.83B | -$2.60B (-28%) | `rule:census-2022-codes` | 44T -$5.2B; 49U +$2.6B; 64V +$22.1M |
| 260 | Kentucky | state | 2014→2015 | spend: public_welfare | $8.35B | $10.95B | $2.59B (+31%) | `rule:medicaid-welfare` | E74 +$2.5B; E79 +$69.7M; J67 -$20.8M |
| 261 | Kentucky | state+local | 2014→2015 | spend: public_welfare | $8.31B | $10.89B | $2.58B (+31%) | `rule:medicaid-welfare` | E74 +$2.5B; E79 +$64.5M; J67 -$20.8M |
| 262 | New Mexico | state | 2022→2023 | rev: other_revenue | $6.16B | $8.74B | $2.58B (+42%) | `rule:misc-revenue` | U41 +$1.2B; U20 +$789.8M; U99 +$469.9M |
| 263 | Colorado | state+local | 2019→2020 | rev: federal_aid | $10.10B | $12.66B | $2.57B (+25%) | `rule:federal-relief-2020-2024` | B42 +$1.5B; B79 +$860.2M; B46 +$179.0M |
| 264 | Illinois | state+local | 2016→2017 | spend: other | $8.37B | $10.94B | $2.57B (+31%) | `rule:current-operations` | E89 +$2.5B; E01 +$124.5M; F89 -$112.9M |
| 265 | South Carolina | state+local | 2021→2022 | spend: hospitals | $8.52B | $5.97B | -$2.55B (-30%) | `rule:current-operations` | E36 -$2.4B; G36 -$142.8M; F36 -$8.3M |
| 266 | New York City, NY | city | 2017→2018 | rev: local_aid | $3.29B | $747.1M | -$2.55B (-77%) | `rule:state-local-aid` | D89 -$2.5B; D42 -$78.0M; D21 +$41.6M |
| 267 | New Mexico | state | 2021→2022 | rev: other_revenue | $3.62B | $6.16B | $2.54B (+70%) | `rule:misc-revenue` | U41 +$2.6B; U99 -$73.3M; U50 +$40.3M |
| 268 | New York City, NY | city | 2016→2017 | rev: local_aid | $763.4M | $3.29B | $2.53B (+332%) | `rule:state-local-aid` | D89 +$2.4B; D42 +$103.5M; D21 -$27.5M |
| 269 | Denver, CO | city | 2017→2018 | DEBT | $5.97B | $8.48B | $2.51B (+42%) | `rule:borrowing` | 49U +$2.5B; 64V +$795K |
| 270 | Idaho | state | 2021→2022 | DEBT | $3.42B | $929.0M | -$2.49B (-73%) | `rule:census-2022-codes` | 44T -$2.4B; 49U -$72.8M; 64V +$281K |
| 271 | North Carolina | state | 2012→2013 | spend: other | $2.58B | $5.06B | $2.48B (+96%) | `rule:current-operations` | E89 +$2.3B; E66 +$108.2M; M89 +$50.3M |
| 272 | Georgia | state | 2020→2021 | spend: other | $2.76B | $5.23B | $2.47B (+89%) | `rule:current-operations` | E89 +$2.1B; E21 +$162.7M; E87 +$113.1M |
| 273 | Colorado | state | 2019→2020 | rev: federal_aid | $9.03B | $11.48B | $2.45B (+27%) | `rule:federal-relief-2020-2024` | B42 +$1.4B; B79 +$869.8M; B46 +$204.2M |
| 274 | New York City, NY | city | 2022→2023 | rev: other_revenue | $7.16B | $4.73B | -$2.43B (-34%) | `rule:misc-revenue` | U99 -$3.2B; U20 +$604.7M (imputed); U30 +$224.8M |
| 275 | Baltimore, MD | city | 2015→2016 | DEBT | $3.21B | $804.4M | -$2.41B (-75%) | `rule:borrowing` | 49U -$2.4B |
| 276 | Florida | state | 2018→2019 | spend: other | $9.03B | $11.43B | $2.40B (+27%) | `rule:current-operations` | E03 +$1.4B; E89 +$736.6M; E21 +$136.0M |
| 277 | Idaho | state+local | 2021→2022 | DEBT | $6.08B | $3.68B | -$2.40B (-39%) | `rule:census-2022-codes` | 44T -$2.4B; 49U +$35.4M; 64V -$1.0M |
| 278 | New Jersey | state+local | 2020→2021 | rev: corporate_income_tax | $3.57B | $5.96B | $2.39B (+67%) | `finding:pass-through-entity-taxes` | T41 +$2.4B |
| 279 | New Jersey | state | 2020→2021 | rev: corporate_income_tax | $3.57B | $5.96B | $2.39B (+67%) | `finding:pass-through-entity-taxes` | T41 +$2.4B |
| 280 | New York City, NY | city | 2019→2020 | rev: federal_aid | $6.10B | $8.48B | $2.39B (+39%) | `rule:federal-relief-2020-2024` | B42 +$1.5B; B79 +$846.6M; B94 +$45.7M |
| 281 | Ohio | state | 2020→2021 | rev: individual_income_tax | $8.28B | $10.66B | $2.38B (+29%) | `rule:income-taxes` | T40 +$2.4B |
| 282 | New Jersey | state+local | 2021→2022 | spend: higher_education | $7.99B | $10.34B | $2.35B (+29%) | `rule:current-operations` | J19 +$1.9B; E18 +$334.2M; F18 +$195.9M |
| 283 | Utah | state+local | 2020→2021 | rev: federal_aid | $6.44B | $8.79B | $2.35B (+37%) | `rule:federal-relief-2020-2024` | B42 +$1.0B; B79 +$696.2M; B89 +$332.4M |
| 284 | Louisiana | state+local | 2016→2017 | spend: public_welfare | $8.96B | $11.31B | $2.35B (+26%) | `rule:medicaid-welfare` | E74 +$2.3B; E79 +$84.7M; E77 +$5.8M |
| 285 | Louisville, KY | city | 2019→2020 | DEBT | $2.28B | $4.62B | $2.34B (+103%) | `rule:borrowing` | 49U +$2.3B; 44T -$3.6M (imputed) |
| 286 | Louisiana | state | 2016→2017 | spend: public_welfare | $8.89B | $11.23B | $2.34B (+26%) | `rule:medicaid-welfare` | E74 +$2.3B; E79 +$79.5M; J67 -$2.9M |
| 287 | Rhode Island | state+local | 2020→2021 | rev: federal_aid | $4.33B | $6.63B | $2.30B (+53%) | `rule:federal-relief-2020-2024` | B42 +$1.7B; B89 +$369.2M; B79 +$179.3M |
| 288 | Arizona | state+local | 2022→2023 | rev: individual_income_tax | $7.53B | $5.24B | -$2.29B (-30%) | `finding:pass-through-entity-taxes` | T40 -$2.3B |
| 289 | Arizona | state | 2022→2023 | rev: individual_income_tax | $7.53B | $5.24B | -$2.29B (-30%) | `finding:pass-through-entity-taxes` | T40 -$2.3B |
| 290 | Wisconsin | state | 2021→2022 | spend: government_administration | $1.12B | $3.41B | $2.29B (+204%) | `rule:census-2022-financial-administration` | E23 +$2.2B; E25 +$29.0M; G29 -$20.6M |
| 291 | Indiana | state | 2020→2021 | rev: individual_income_tax | $8.30B | $10.58B | $2.28B (+27%) | `rule:income-taxes` | T40 +$2.3B |
| 292 | Montana | state | 2020→2021 | REVENUE TOTAL | $7.70B | $9.98B | $2.27B (+29%) | `rule:federal-relief-2020-2024` | B42 +$1.3B; T40 +$550.7M; B79 +$178.8M |
| 293 | California | state | 2023→2024 | spend: sewerage_solid_waste | $5.83B | $3.59B | -$2.24B (-39%) | `rule:current-operations` | M80 -$1.7B; M81 -$371.0M; E81 -$156.0M |
| 294 | Missouri | state+local | 2021→2022 | rev: charges_fees | $7.51B | $9.75B | $2.24B (+30%) | `rule:charges` | A36 +$1.7B; A89 +$123.4M; A80 +$112.1M |
| 295 | Illinois | state+local | 2020→2021 | rev: corporate_income_tax | $3.49B | $5.73B | $2.24B (+64%) | `rule:income-taxes` | T41 +$2.2B |
| 296 | Illinois | state | 2020→2021 | rev: corporate_income_tax | $3.49B | $5.73B | $2.24B (+64%) | `rule:income-taxes` | T41 +$2.2B |
| 297 | Minnesota | state+local | 2023→2024 | rev: other_revenue | $5.25B | $7.48B | $2.23B (+42%) | `rule:interest-earnings` | U20 +$1.7B; U50 +$419.3M; U99 +$103.2M |
| 298 | Oklahoma | state+local | 2019→2020 | rev: federal_aid | $7.78B | $10.00B | $2.22B (+29%) | `rule:federal-relief-2020-2024` | B42 +$1.4B; B79 +$584.2M; B46 +$168.1M |
| 299 | Wisconsin | state+local | 2021→2022 | spend: government_administration | $2.80B | $5.02B | $2.22B (+79%) | `rule:census-2022-financial-administration` | E23 +$2.2B; F31 -$48.5M; E25 +$43.8M |
| 300 | Pennsylvania | state+local | 2021→2022 | spend: government_administration | $8.11B | $10.32B | $2.21B (+27%) | `rule:census-2022-financial-administration` | E23 +$1.7B; E29 +$316.8M; F31 +$266.7M |
| 301 | Iowa | state+local | 2019→2020 | rev: federal_aid | $6.76B | $8.98B | $2.21B (+33%) | `rule:federal-relief-2020-2024` | B42 +$1.4B; B79 +$493.6M; B89 +$201.2M |
| 302 | Rhode Island | state | 2020→2021 | rev: federal_aid | $4.20B | $6.40B | $2.20B (+53%) | `rule:federal-relief-2020-2024` | B42 +$1.7B; B89 +$308.6M; B79 +$179.3M |
| 303 | California | state | 2023→2024 | rev: local_aid | $4.46B | $6.66B | $2.20B (+49%) | `rule:state-local-aid` | D89 +$1.5B; D46 +$517.0M; D79 +$169.5M |
| 304 | New Jersey | state | 2021→2022 | spend: higher_education | $6.87B | $9.07B | $2.20B (+32%) | `rule:current-operations` | J19 +$1.7B; E18 +$334.5M; F18 +$170.2M |
| 305 | New York | state | 2019→2020 | spend: highways | $7.88B | $5.68B | -$2.19B (-28%) | `rule:capital-outlay` | F45 -$2.2B; F44 -$52.9M; M44 +$26.5M |
| 306 | North Dakota | state+local | 2022→2023 | rev: other_revenue | $3.02B | $822.2M | -$2.19B (-73%) | `rule:interest-earnings` | U20 -$2.0B; U99 -$254.4M; U01 -$25.5M |
| 307 | Iowa | state | 2019→2020 | rev: federal_aid | $6.34B | $8.53B | $2.19B (+35%) | `rule:federal-relief-2020-2024` | B42 +$1.4B; B79 +$498.6M; B89 +$203.1M |
| 308 | North Carolina | state+local | 2012→2013 | spend: other | $3.29B | $5.47B | $2.18B (+66%) | `rule:current-operations` | E89 +$2.1B; E66 +$104.7M; G89 -$75.0M |
| 309 | Florida | state | 2013→2014 | spend: other | $7.70B | $5.54B | -$2.15B (-28%) | `rule:current-operations` | M30 -$896.9M; E03 -$391.9M; M94 -$264.3M |
| 310 | North Carolina | state+local | 2021→2022 | spend: government_administration | $4.62B | $6.76B | $2.14B (+46%) | `rule:current-operations` | E23 +$1.4B; E29 +$484.1M; E25 +$190.9M |
| 311 | Colorado | state+local | 2023→2024 | rev: other_revenue | $6.37B | $8.51B | $2.14B (+34%) | `rule:interest-earnings` | U20 +$1.6B; U99 +$374.8M; U01 +$124.1M |
| 312 | Oklahoma | state | 2019→2020 | rev: federal_aid | $7.24B | $9.38B | $2.13B (+29%) | `rule:federal-relief-2020-2024` | B42 +$1.3B; B79 +$584.2M; B46 +$171.9M |
| 313 | San Francisco, CA | city | 2016→2017 | SPENDING TOTAL | $8.44B | $10.56B | $2.12B (+25%) | `rule:current-operations` | F01 +$401.3M; E32 +$328.6M; E36 +$252.1M |
| 314 | New Mexico | state+local | 2021→2022 | spend: hospitals | $1.84B | $3.96B | $2.12B (+115%) | `rule:current-operations` | E36 +$1.8B; F36 +$350.8M; G36 -$22.0M |
| 315 | Kansas | state | 2012→2013 | rev: federal_aid | $1.64B | $3.75B | $2.11B (+129%) | `rule:federal-aid` | B79 +$1.7B; B21 +$294.9M; B42 +$96.0M |
| 316 | Hawaii | state+local | 2020→2021 | rev: federal_aid | $4.06B | $6.16B | $2.10B (+52%) | `rule:federal-relief-2020-2024` | B42 +$1.4B; B79 +$363.8M; B46 +$215.0M |
| 317 | Oregon | state | 2014→2015 | rev: federal_aid | $7.83B | $9.93B | $2.10B (+27%) | `rule:federal-aid` | B79 +$2.3B; B89 -$209.7M; B59 +$65.4M |
| 318 | Kansas | state+local | 2012→2013 | rev: federal_aid | $1.91B | $4.00B | $2.09B (+109%) | `rule:federal-aid` | B79 +$1.7B; B21 +$292.3M; B42 +$98.3M |
| 319 | Connecticut | state+local | 2020→2021 | rev: individual_income_tax | $8.18B | $10.26B | $2.08B (+25%) | `rule:income-taxes` | T40 +$2.1B |
| 320 | Connecticut | state | 2020→2021 | rev: individual_income_tax | $8.18B | $10.26B | $2.08B (+25%) | `rule:income-taxes` | T40 +$2.1B |
| 321 | Chicago, IL | city | 2020→2021 | spend: government_administration | $484.9M | $2.55B | $2.07B (+427%) | `finding:chicago-2021-census-coverage` | E23 +$2.1B; E31 +$6.7M; G31 -$1.7M |
| 322 | New Mexico | state | 2021→2022 | spend: hospitals | $1.61B | $3.67B | $2.06B (+129%) | `rule:current-operations` | E36 +$1.7B; F36 +$353.0M; G36 -$21.0M |
| 323 | Minnesota | state | 2012→2013 | spend: k12_education | $7.29B | $9.34B | $2.05B (+28%) | `rule:current-operations` | Q12 +$2.0B |
| 324 | North Dakota | state+local | 2023→2024 | rev: other_revenue | $822.2M | $2.86B | $2.04B (+248%) | `rule:interest-earnings` | U20 +$1.5B; U99 +$521.3M; U41 -$27.7M |
| 325 | Oregon | state+local | 2014→2015 | spend: public_welfare | $7.90B | $9.93B | $2.03B (+26%) | `rule:medicaid-welfare` | E74 +$1.7B; E79 +$350.5M; J67 -$28.4M |
| 326 | Oregon | state | 2014→2015 | spend: public_welfare | $7.86B | $9.87B | $2.01B (+26%) | `rule:medicaid-welfare` | E74 +$1.7B; E79 +$350.8M; J67 -$28.4M |
| 327 | Texas | state | 2020→2021 | spend: other | $6.88B | $8.89B | $2.01B (+29%) | `rule:current-operations` | M89 +$1.1B; E89 +$931.7M; G85 -$234.0M |
| 328 | Arizona | state+local | 2020→2021 | rev: individual_income_tax | $4.53B | $6.53B | $2.00B (+44%) | `rule:income-taxes` | T40 +$2.0B |
| 329 | Arizona | state | 2020→2021 | rev: individual_income_tax | $4.53B | $6.53B | $2.00B (+44%) | `rule:income-taxes` | T40 +$2.0B |
| 330 | Michigan | state+local | 2022→2023 | spend: hospitals | $6.68B | $8.68B | $2.00B (+30%) | `rule:current-operations` | E36 +$2.0B; F36 +$17.2M |
| 331 | Washington | state+local | 2022→2023 | rev: other_revenue | $5.05B | $7.03B | $1.98B (+39%) | `rule:interest-earnings` | U20 +$1.6B; U50 +$194.2M; U30 +$92.8M |
| 332 | New York City, NY | city | 2021→2022 | rev: sales_tax | $6.59B | $8.56B | $1.97B (+30%) | `rule:taxes` | T09 +$2.0B |
| 333 | Texas | state | 2022→2023 | spend: health | $6.58B | $4.62B | -$1.97B (-30%) | `rule:pandemic-programs` | E32 -$2.1B; M32 +$91.3M; F32 +$13.1M |
| 334 | New Jersey | state | 2023→2024 | rev: other_revenue | $7.49B | $9.46B | $1.96B (+26%) | `rule:interest-earnings` | U20 +$1.1B; U99 +$821.4M; U50 +$69.5M |
| 335 | Arkansas | state | 2015→2016 | DEBT | $4.99B | $6.93B | $1.94B (+39%) | `rule:borrowing` | 49U +$1.9B; 64V +$6.7M; 44T -$5.0M |
| 336 | North Dakota | state | 2022→2023 | rev: other_revenue | $2.30B | $388.9M | -$1.92B (-83%) | `rule:interest-earnings` | U20 -$2.0B; U99 +$23.6M; U30 +$18.7M |
| 337 | Chicago, IL | city | 2020→2021 | rev: property_tax | $1.45B | $3.35B | $1.90B (+131%) | `finding:chicago-2021-census-coverage` | T01 +$1.9B |
| 338 | Michigan | state | 2022→2023 | spend: hospitals | $5.78B | $7.67B | $1.89B (+33%) | `rule:current-operations` | E36 +$1.9B; M36 -$78K; F36 -$37K |
| 339 | California | state | 2022→2023 | spend: sewerage_solid_waste | $3.95B | $5.83B | $1.88B (+48%) | `rule:current-operations` | M80 +$1.5B; M81 +$542.6M; E80 -$103.9M |
| 340 | San Diego, CA | city | 2017→2018 | DEBT | $2.78B | $4.66B | $1.88B (+68%) | `rule:borrowing` | 49U +$1.9B |
| 341 | Missouri | state+local | 2020→2021 | rev: individual_income_tax | $6.32B | $8.20B | $1.88B (+30%) | `rule:income-taxes` | T40 +$1.9B |
| 342 | Georgia | state | 2023→2024 | spend: government_administration | $1.47B | $3.35B | $1.88B (+127%) | `rule:current-operations` | E29 +$926.4M; M23 +$850.0M; E23 +$44.2M |
| 343 | Nevada | state+local | 2023→2024 | rev: other_revenue | $2.24B | $4.12B | $1.88B (+84%) | `rule:interest-earnings` | U20 +$1.1B; U99 +$691.3M; U50 +$61.6M |
| 344 | New Mexico | state+local | 2021→2022 | rev: charges_fees | $3.21B | $5.07B | $1.86B (+58%) | `rule:charges` | A36 +$1.7B; A89 +$76.6M; A01 +$31.1M |
| 345 | Alaska | state | 2014→2015 | rev: other_taxes | $2.86B | $1.01B | -$1.85B (-65%) | `rule:taxes` | T53 -$1.8B; T24 -$30.0M; T16 -$6.2M |
| 346 | Michigan | state+local | 2022→2023 | rev: other_revenue | $6.50B | $8.33B | $1.84B (+28%) | `rule:interest-earnings` | U20 +$1.8B; U95 +$81.4M; U99 -$53.6M |
| 347 | Alaska | state+local | 2014→2015 | rev: other_taxes | $3.00B | $1.16B | -$1.84B (-61%) | `rule:taxes` | T53 -$1.8B; T24 -$28.0M; T15 +$6.6M |
| 348 | Maryland | state+local | 2021→2022 | spend: health | $3.08B | $4.92B | $1.83B (+59%) | `rule:pandemic-programs` | E32 +$1.8B; G32 -$37.7M; F32 +$21.9M |
| 349 | California | state | 2022→2023 | spend: housing_community_development | $6.22B | $4.39B | -$1.83B (-29%) | `rule:pandemic-programs` | M50 -$2.2B; E50 +$377.7M |
| 350 | District of Columbia | state+local | 2020→2021 | rev: federal_aid | $4.82B | $6.65B | $1.83B (+38%) | `rule:federal-relief-2020-2024` | B94 +$846.8M; B42 +$494.1M; B79 +$309.6M |
| 351 | New York City, NY | city | 2021→2022 | rev: local_aid | $3.12B | $1.30B | -$1.83B (-59%) | `rule:state-local-aid` | D89 -$1.3B; D21 -$520.7M; D42 -$34.5M |
| 352 | North Carolina | state | 2023→2024 | spend: government_administration | $5.34B | $3.52B | -$1.82B (-34%) | `rule:pandemic-programs` | M23 -$833.3M; E23 -$736.0M; E29 -$402.0M |
| 353 | Colorado | state+local | 2021→2022 | spend: other | $5.63B | $7.45B | $1.82B (+32%) | `rule:capital-outlay` | F89 +$1.1B; E89 +$745.2M; G89 -$248.5M |
| 354 | Missouri | state | 2020→2021 | rev: individual_income_tax | $5.90B | $7.72B | $1.81B (+31%) | `rule:income-taxes` | T40 +$1.8B |
| 355 | Texas | state | 2021→2022 | spend: government_administration | $3.18B | $4.99B | $1.80B (+57%) | `rule:census-2022-financial-administration` | E23 +$1.6B; E25 +$88.5M; F31 +$56.9M |
| 356 | Wisconsin | state+local | 2016→2017 | spend: highways | $3.80B | $5.60B | $1.80B (+47%) | `rule:capital-outlay` | F44 +$2.0B; E44 -$370.8M; G44 +$182.7M |
| 357 | California | state | 2018→2019 | spend: interest_on_debt | $7.03B | $5.25B | -$1.79B (-25%) | `rule:interest-paid` | I89 -$1.8B |
| 358 | Michigan | state+local | 2021→2022 | rev: corporate_income_tax | $1.50B | $3.28B | $1.79B (+119%) | `finding:pass-through-entity-taxes` | T41 +$1.8B |
| 359 | Michigan | state | 2021→2022 | rev: corporate_income_tax | $1.50B | $3.28B | $1.79B (+119%) | `finding:pass-through-entity-taxes` | T41 +$1.8B |
| 360 | Washington | state+local | 2019→2020 | spend: other | $6.35B | $8.12B | $1.77B (+28%) | `rule:current-operations` | E89 +$1.1B; E21 +$386.4M; G87 +$137.1M |
| 361 | Alaska | state | 2012→2013 | rev: other_taxes | $6.17B | $4.40B | -$1.77B (-29%) | `rule:taxes` | T53 -$1.8B; T16 +$1.8M; T23 -$1.7M |
| 362 | South Dakota | state | 2021→2022 | REVENUE TOTAL | $5.21B | $6.97B | $1.76B (+34%) | `rule:federal-relief-2020-2024` | B42 +$1.3B; T09 +$250.8M; B79 +$184.0M |
| 363 | Texas | state | 2016→2017 | spend: other | $5.87B | $4.11B | -$1.76B (-30%) | `rule:current-operations` | E89 -$927.8M; G85 -$609.2M; M89 -$153.0M |
| 364 | Hawaii | state | 2020→2021 | rev: federal_aid | $3.79B | $5.55B | $1.76B (+46%) | `rule:federal-relief-2020-2024` | B42 +$1.1B; B79 +$320.5M; B46 +$230.0M |
| 365 | Delaware | state+local | 2019→2020 | rev: federal_aid | $2.58B | $4.34B | $1.76B (+68%) | `rule:federal-relief-2020-2024` | B42 +$947.0M; B46 +$542.9M; B79 +$162.2M |
| 366 | North Carolina | state | 2013→2014 | spend: other | $5.06B | $3.31B | -$1.75B (-35%) | `rule:current-operations` | E89 -$1.8B; M94 +$37.4M; M30 +$29.6M |
| 367 | Alaska | state+local | 2012→2013 | rev: other_taxes | $6.29B | $4.54B | -$1.75B (-28%) | `rule:taxes` | T53 -$1.8B; T19 +$6.9M; T24 +$6.6M |
| 368 | Texas | state+local | 2021→2022 | spend: housing_community_development | $3.03B | $4.78B | $1.75B (+58%) | `rule:current-operations` | E50 +$1.7B; F50 +$90.1M; G50 -$57.6M |
| 369 | Delaware | state | 2019→2020 | rev: federal_aid | $2.50B | $4.24B | $1.74B (+70%) | `rule:federal-relief-2020-2024` | B42 +$947.0M; B46 +$540.8M; B79 +$162.2M |
| 370 | Florida | state+local | 2022→2023 | rev: corporate_income_tax | $3.78B | $5.52B | $1.74B (+46%) | `rule:income-taxes` | T41 +$1.7B |
| 371 | Florida | state | 2022→2023 | rev: corporate_income_tax | $3.78B | $5.52B | $1.74B (+46%) | `rule:income-taxes` | T41 +$1.7B |
| 372 | Massachusetts | state+local | 2022→2023 | rev: other_revenue | $6.48B | $8.22B | $1.74B (+27%) | `rule:interest-earnings` | U20 +$1.5B; U95 +$96.4M; U99 +$59.1M |
| 373 | Arizona | state | 2016→2017 | spend: higher_education | $5.42B | $7.16B | $1.74B (+32%) | `rule:current-operations` | J19 +$1.6B; E18 +$96.4M; F16 +$28.2M |
| 374 | New Mexico | state | 2021→2022 | rev: charges_fees | $2.17B | $3.89B | $1.72B (+79%) | `rule:charges` | A36 +$1.7B; A18 -$22.6M; A16 +$20.6M |
| 375 | Virginia | state+local | 2022→2023 | rev: corporate_income_tax | $2.65B | $4.37B | $1.72B (+65%) | `finding:pass-through-entity-taxes` | T41 +$1.7B |
| 376 | Virginia | state | 2022→2023 | rev: corporate_income_tax | $2.65B | $4.37B | $1.72B (+65%) | `finding:pass-through-entity-taxes` | T41 +$1.7B |
| 377 | North Carolina | state | 2023→2024 | spend: other | $4.54B | $6.24B | $1.70B (+38%) | `rule:current-operations` | E89 +$1.1B; M30 +$298.0M; M01 +$294.7M |
| 378 | Minneapolis, MN | city | 2020→2021 | DEBT | $2.57B | $879.1M | -$1.69B (-66%) | `finding:minneapolis-conduit-debt` | 44T -$1.7B; 49U +$49.1M |
| 379 | Texas | state | 2019→2020 | spend: other | $5.18B | $6.88B | $1.69B (+33%) | `rule:current-operations` | E89 +$1.7B; G85 -$351.8M; M89 +$213.4M |
| 380 | Wichita, KS | city | 2020→2021 | DEBT | $2.91B | $1.22B | -$1.69B (-58%) | `rule:census-2022-codes` | 44T -$1.7B; 64V +$27.0M; 49U +$10.4M |
| 381 | New Jersey | state+local | 2018→2019 | rev: corporate_income_tax | $2.24B | $3.91B | $1.67B (+75%) | `rule:income-taxes` | T41 +$1.7B |
| 382 | New Jersey | state | 2018→2019 | rev: corporate_income_tax | $2.24B | $3.91B | $1.67B (+75%) | `rule:income-taxes` | T41 +$1.7B |
| 383 | Iowa | state | 2016→2017 | rev: other_revenue | $3.30B | $1.63B | -$1.67B (-51%) | `rule:interest-earnings` | U20 -$1.6B; U99 -$58.1M; U95 -$31.4M |
| 384 | Oregon | state+local | 2020→2021 | rev: other_taxes | $5.61B | $7.28B | $1.67B (+30%) | `rule:taxes` | T22 +$764.4M; T50 +$296.5M; T19 +$238.8M |
| 385 | Arizona | state+local | 2016→2017 | spend: higher_education | $6.62B | $8.29B | $1.67B (+25%) | `rule:current-operations` | J19 +$1.6B; E18 +$51.3M; F16 +$28.2M |
| 386 | Wisconsin | state | 2015→2016 | spend: other | $6.52B | $4.86B | -$1.66B (-25%) | `rule:current-operations` | M30 -$1.3B; E21 -$175.0M; M94 -$140.5M |
| 387 | Minnesota | state | 2020→2021 | spend: other | $3.13B | $4.79B | $1.66B (+53%) | `rule:current-operations` | M89 +$937.2M; E21 +$291.3M; E89 +$154.4M |
| 388 | Kansas | state | 2019→2020 | rev: federal_aid | $4.31B | $5.96B | $1.65B (+38%) | `rule:federal-relief-2020-2024` | B42 +$1.2B; B79 +$441.4M; B21 +$41.7M |
| 389 | Alaska | state+local | 2021→2022 | rev: other_taxes | $979.0M | $2.63B | $1.65B (+168%) | `rule:taxes` | T53 +$1.6B; T28 -$60.6M; T19 +$44.8M |
| 390 | Montana | state+local | 2020→2021 | rev: federal_aid | $3.88B | $5.53B | $1.65B (+42%) | `rule:federal-relief-2020-2024` | B42 +$1.3B; B79 +$175.9M; B21 +$87.1M |
| 391 | New York City, NY | city | 2021→2022 | rev: other_taxes | $4.32B | $5.96B | $1.64B (+38%) | `rule:taxes` | T51 +$1.3B; T19 +$263.6M; T29 +$60.1M |
| 392 | Louisiana | state+local | 2022→2023 | rev: other_revenue | $3.65B | $5.28B | $1.63B (+45%) | `rule:misc-revenue` | U99 +$692.0M; U20 +$542.0M; U50 +$234.2M |
| 393 | Idaho | state+local | 2019→2020 | rev: federal_aid | $3.30B | $4.92B | $1.63B (+49%) | `rule:federal-relief-2020-2024` | B42 +$1.3B; B79 +$254.4M; B89 +$58.6M |
| 394 | Oregon | state | 2013→2014 | spend: public_welfare | $6.23B | $7.86B | $1.63B (+26%) | `rule:medicaid-welfare` | E74 +$1.4B; E79 +$169.7M; M79 +$46.1M |
| 395 | California | state | 2017→2018 | rev: local_aid | $4.55B | $2.92B | -$1.62B (-36%) | `rule:state-local-aid` | D79 -$1.5B; D46 -$132.0M; D89 +$18.6M |
| 396 | North Dakota | state+local | 2021→2022 | rev: other_revenue | $1.39B | $3.02B | $1.62B (+116%) | `rule:interest-earnings` | U20 +$1.3B; U99 +$268.8M; U41 +$97.1M |
| 397 | South Dakota | state | 2019→2020 | REVENUE TOTAL | $4.45B | $6.07B | $1.62B (+36%) | `rule:federal-relief-2020-2024` | B42 +$1.3B; B46 +$196.3M; T09 +$59.7M |
| 398 | Oregon | state | 2020→2021 | rev: other_taxes | $3.68B | $5.30B | $1.62B (+44%) | `rule:taxes` | T22 +$764.4M; T50 +$296.5M; T19 +$251.9M |
| 399 | Maine | state+local | 2019→2020 | rev: federal_aid | $3.26B | $4.87B | $1.62B (+50%) | `rule:federal-relief-2020-2024` | B42 +$1.3B; B79 +$264.0M; B46 +$63.4M |
| 400 | Idaho | state | 2019→2020 | rev: federal_aid | $3.08B | $4.69B | $1.61B (+52%) | `rule:federal-relief-2020-2024` | B42 +$1.3B; B79 +$254.3M; B89 +$57.9M |
| 401 | Maine | state | 2019→2020 | rev: federal_aid | $3.13B | $4.73B | $1.61B (+51%) | `rule:federal-relief-2020-2024` | B42 +$1.3B; B79 +$264.0M; B46 +$62.8M |
| 402 | North Carolina | state | 2020→2021 | spend: other | $3.33B | $4.93B | $1.60B (+48%) | `rule:current-operations` | E89 +$715.4M; M89 +$702.2M; E22 +$116.0M |
| 403 | Utah | state | 2020→2021 | rev: federal_aid | $5.80B | $7.40B | $1.60B (+28%) | `rule:federal-relief-2020-2024` | B79 +$670.3M; B42 +$629.1M; B21 +$196.1M |
| 404 | West Virginia | state+local | 2019→2020 | rev: federal_aid | $5.30B | $6.90B | $1.60B (+30%) | `rule:federal-relief-2020-2024` | B42 +$1.3B; B79 +$104.6M; B89 +$72.8M |
| 405 | Ohio | state | 2020→2021 | spend: other | $3.58B | $5.17B | $1.60B (+45%) | `rule:current-operations` | M89 +$1.4B; E22 +$103.4M; M30 +$61.5M |
| 406 | Alaska | state | 2021→2022 | rev: other_taxes | $808.4M | $2.40B | $1.59B (+197%) | `rule:taxes` | T53 +$1.6B; T28 -$60.5M; T19 +$15.5M |
| 407 | Iowa | state+local | 2016→2017 | rev: other_revenue | $3.95B | $2.36B | -$1.59B (-40%) | `rule:interest-earnings` | U20 -$1.6B; U99 -$35.8M; U95 -$31.4M |
| 408 | North Carolina | state+local | 2013→2014 | spend: other | $5.47B | $3.88B | -$1.59B (-29%) | `rule:current-operations` | E89 -$1.7B; F01 +$93.3M; F89 -$27.2M |
| 409 | Kansas | state+local | 2019→2020 | rev: federal_aid | $4.58B | $6.16B | $1.58B (+35%) | `rule:federal-relief-2020-2024` | B42 +$1.2B; B79 +$442.9M; B01 -$34.1M |
| 410 | Georgia | state+local | 2022→2023 | rev: other_revenue | $5.32B | $6.90B | $1.57B (+30%) | `rule:interest-earnings` | U20 +$1.2B; U30 +$86.6M; U95 +$79.8M |
| 411 | North Dakota | state | 2023→2024 | rev: other_revenue | $388.9M | $1.96B | $1.57B (+403%) | `rule:interest-earnings` | U20 +$1.4B; U99 +$135.5M; U30 -$7.6M |
| 412 | Wyoming | state+local | 2019→2020 | rev: federal_aid | $2.42B | $3.98B | $1.56B (+65%) | `rule:federal-relief-2020-2024` | B42 +$1.3B; B89 +$160.5M; B46 +$86.4M |
| 413 | South Dakota | state+local | 2019→2020 | rev: federal_aid | $1.66B | $3.22B | $1.56B (+94%) | `rule:federal-relief-2020-2024` | B42 +$1.3B; B46 +$197.5M; B89 +$29.5M |
| 414 | South Dakota | state | 2019→2020 | rev: federal_aid | $1.49B | $3.04B | $1.55B (+104%) | `rule:federal-relief-2020-2024` | B42 +$1.3B; B46 +$196.3M; B89 +$28.5M |
| 415 | Montana | state | 2020→2021 | rev: federal_aid | $3.59B | $5.14B | $1.55B (+43%) | `rule:federal-relief-2020-2024` | B42 +$1.3B; B79 +$178.8M; B21 +$85.0M |
| 416 | Alaska | state | 2013→2014 | rev: other_taxes | $4.40B | $2.86B | -$1.55B (-35%) | `rule:taxes` | T53 -$1.6B; T16 +$2.8M; T28 +$2.5M |
| 417 | West Virginia | state | 2019→2020 | rev: federal_aid | $5.07B | $6.61B | $1.54B (+30%) | `rule:federal-relief-2020-2024` | B42 +$1.3B; B79 +$103.7M; B89 +$44.4M |
| 418 | Arizona | state | 2014→2015 | spend: k12_education | $3.99B | $5.53B | $1.54B (+39%) | `rule:current-operations` | Q12 +$1.5B; G12 -$66K; F12 -$1K |
| 419 | New Jersey | state | 2022→2023 | spend: government_administration | $5.24B | $3.70B | -$1.54B (-29%) | `rule:pandemic-programs` | E23 -$1.6B; E25 +$52.3M; F23 +$11.2M |
| 420 | Alaska | state+local | 2013→2014 | rev: other_taxes | $4.54B | $3.00B | -$1.54B (-34%) | `rule:taxes` | T53 -$1.6B; T16 +$3.6M; T28 +$3.6M |
| 421 | Pennsylvania | state | 2020→2021 | rev: corporate_income_tax | $2.51B | $4.05B | $1.54B (+61%) | `rule:income-taxes` | T41 +$1.5B |
| 422 | Pennsylvania | state+local | 2020→2021 | rev: corporate_income_tax | $3.10B | $4.64B | $1.53B (+49%) | `rule:income-taxes` | T41 +$1.5B |
| 423 | Missouri | state+local | 2021→2022 | spend: hospitals | $4.15B | $5.68B | $1.53B (+37%) | `rule:current-operations` | E36 +$1.5B; F36 +$139.5M; G36 -$80.0M |
| 424 | Wyoming | state | 2019→2020 | rev: federal_aid | $2.28B | $3.79B | $1.52B (+67%) | `rule:federal-relief-2020-2024` | B42 +$1.3B; B89 +$158.3M; B46 +$86.3M |
| 425 | Nevada | state+local | 2021→2022 | rev: other_taxes | $5.15B | $6.66B | $1.51B (+29%) | `rule:taxes` | T11 +$592.0M; T19 +$431.5M; T99 +$164.3M |
| 426 | Washington | state | 2022→2023 | rev: other_revenue | $2.91B | $4.41B | $1.50B (+52%) | `rule:interest-earnings` | U20 +$1.1B; U50 +$211.8M; U30 +$101.8M |
| 427 | Tennessee | state+local | 2021→2022 | rev: other_revenue | $4.42B | $2.93B | -$1.49B (-34%) | `rule:misc-revenue` | U99 -$837.5M; U20 -$707.1M; U30 +$49.2M |
| 428 | New Mexico | state+local | 2014→2015 | spend: public_welfare | $4.31B | $5.80B | $1.49B (+35%) | `rule:medicaid-welfare` | E74 +$1.4B; E79 +$91.8M; E75 +$16.4M |
| 429 | New Mexico | state | 2014→2015 | spend: public_welfare | $4.20B | $5.69B | $1.49B (+35%) | `rule:medicaid-welfare` | E74 +$1.4B; E79 +$83.7M; E75 +$16.2M |
| 430 | Texas | state | 2017→2018 | spend: other | $4.11B | $5.59B | $1.48B (+36%) | `rule:current-operations` | E89 +$563.2M; G85 +$485.5M; M89 +$368.8M |
| 431 | Louisiana | state | 2020→2021 | spend: other | $3.02B | $4.51B | $1.48B (+49%) | `rule:current-operations` | M89 +$815.3M; S89 +$400.0M; E89 +$128.3M |
| 432 | South Dakota | state+local | 2021→2022 | rev: federal_aid | $2.31B | $3.79B | $1.48B (+64%) | `rule:federal-relief-2020-2024` | B42 +$1.2B; B89 +$261.5M; B79 +$180.1M |
| 433 | Nebraska | state+local | 2019→2020 | rev: federal_aid | $3.63B | $5.11B | $1.48B (+41%) | `rule:federal-relief-2020-2024` | B42 +$1.1B; B79 +$165.8M; B46 +$112.8M |
| 434 | New York City, NY | city | 2013→2014 | spend: higher_education | $1.20B | $2.68B | $1.48B (+123%) | `rule:current-operations` | E18 +$1.4B; F18 +$37.0M; L18 -$21.5M |
| 435 | Arizona | state+local | 2023→2024 | rev: other_revenue | $5.39B | $6.86B | $1.47B (+27%) | `rule:interest-earnings` | U20 +$1.1B; U99 +$234.0M; U95 +$212.0M |
| 436 | New Mexico | state+local | 2014→2015 | rev: federal_aid | $5.75B | $7.22B | $1.47B (+26%) | `rule:federal-aid` | B79 +$1.4B; B21 +$87.3M; B89 +$29.6M |
| 437 | Alabama | state | 2015→2016 | spend: other | $3.50B | $2.03B | -$1.47B (-42%) | `rule:current-operations` | E21 -$1.4B; E89 -$41.5M; M21 +$38.0M |
| 438 | Florida | state | 2013→2014 | spend: highways | $5.87B | $7.34B | $1.47B (+25%) | `rule:capital-outlay` | F44 +$1.1B; F45 +$628.6M; G44 -$240.7M |
| 439 | New Mexico | state | 2014→2015 | rev: federal_aid | $5.37B | $6.84B | $1.47B (+27%) | `rule:federal-aid` | B79 +$1.4B; B21 +$61.3M; B89 +$36.0M |
| 440 | North Dakota | state | 2021→2022 | rev: other_revenue | $845.2M | $2.30B | $1.46B (+173%) | `rule:interest-earnings` | U20 +$1.4B; U41 +$90.8M; U50 +$26.9M |
| 441 | Vermont | state+local | 2021→2022 | rev: federal_aid | $2.79B | $4.24B | $1.45B (+52%) | `rule:federal-relief-2020-2024` | B42 +$952.4M; B89 +$257.9M; B79 +$252.1M |
| 442 | Salt Lake City, UT | city | 2021→2022 | DEBT | $2.66B | $4.11B | $1.45B (+54%) | `rule:borrowing` | 49U +$1.4B |
| 443 | Vermont | state | 2021→2022 | rev: federal_aid | $2.69B | $4.14B | $1.44B (+54%) | `rule:federal-relief-2020-2024` | B42 +$962.1M; B79 +$252.1M; B89 +$158.0M |
| 444 | Oregon | state+local | 2022→2023 | rev: other_revenue | $4.92B | $6.36B | $1.44B (+29%) | `rule:misc-revenue` | U99 +$687.0M; U20 +$650.6M; U30 +$85.1M |
| 445 | South Dakota | state | 2021→2022 | rev: federal_aid | $2.00B | $3.44B | $1.44B (+72%) | `rule:federal-relief-2020-2024` | B42 +$1.3B; B79 +$184.0M; B21 +$62.4M |
| 446 | South Carolina | state | 2016→2017 | spend: k12_education | $3.82B | $5.26B | $1.44B (+38%) | `rule:current-operations` | Q12 +$1.4B |
| 447 | Wisconsin | state | 2016→2017 | spend: highways | $2.53B | $3.96B | $1.43B (+57%) | `rule:capital-outlay` | F44 +$2.0B; E44 -$432.0M; M44 -$356.5M |
| 448 | Nevada | state+local | 2023→2024 | spend: k12_education | $5.68B | $7.11B | $1.43B (+25%) | `rule:current-operations` | E12 +$1.2B; F12 +$221.3M |
| 449 | North Dakota | state+local | 2019→2020 | rev: federal_aid | $1.98B | $3.40B | $1.42B (+72%) | `rule:federal-relief-2020-2024` | B42 +$1.2B; B79 +$149.3M; B21 +$27.3M |
| 450 | Tennessee | state | 2020→2021 | spend: government_administration | $1.37B | $2.79B | $1.42B (+104%) | `rule:current-operations` | M23 +$1.4B; E23 +$55.4M; F31 -$25.3M |
| 451 | Michigan | state+local | 2021→2022 | spend: government_administration | $3.99B | $5.41B | $1.42B (+36%) | `rule:census-2022-financial-administration` | E23 +$1.3B; F25 +$34.8M; E31 +$24.3M |
| 452 | North Carolina | state | 2013→2014 | rev: charges_fees | $3.67B | $5.08B | $1.42B (+39%) | `rule:charges` | A36 +$1.2B; A16 +$105.6M; A18 +$58.4M |
| 453 | California | state | 2016→2017 | rev: local_aid | $3.13B | $4.55B | $1.41B (+45%) | `rule:state-local-aid` | D79 +$1.1B; D89 +$583.0M; D46 -$285.2M |
| 454 | Colorado | state | 2021→2022 | spend: k12_education | $5.31B | $6.72B | $1.41B (+27%) | `rule:current-operations` | Q12 +$1.4B |
| 455 | North Dakota | state | 2019→2020 | rev: federal_aid | $1.74B | $3.14B | $1.40B (+81%) | `rule:federal-relief-2020-2024` | B42 +$1.2B; B79 +$149.4M; B21 +$30.8M |
| 456 | Nebraska | state | 2019→2020 | rev: federal_aid | $3.28B | $4.68B | $1.40B (+43%) | `rule:federal-relief-2020-2024` | B42 +$1.1B; B79 +$162.0M; B46 +$110.4M |
| 457 | South Carolina | state+local | 2021→2022 | rev: individual_income_tax | $5.46B | $6.85B | $1.40B (+26%) | `rule:income-taxes` | T40 +$1.4B |
| 458 | South Carolina | state | 2021→2022 | rev: individual_income_tax | $5.46B | $6.85B | $1.40B (+26%) | `rule:income-taxes` | T40 +$1.4B |
| 459 | North Carolina | state | 2023→2024 | rev: other_revenue | $4.96B | $6.35B | $1.40B (+28%) | `rule:interest-earnings` | U20 +$833.8M; U30 +$422.5M; U50 +$104.7M |
| 460 | Alabama | state+local | 2015→2016 | spend: other | $3.87B | $2.47B | -$1.40B (-36%) | `rule:current-operations` | E21 -$1.4B; F89 +$135.0M; E89 -$57.8M |
| 461 | Indianapolis, IN | city | 2021→2022 | SPENDING TOTAL | $3.70B | $5.09B | $1.40B (+38%) | `rule:census-imputed` | E36 +$606.5M (imputed); I89 +$110.8M (imputed); F89 +$89.9M |
| 462 | North Dakota | state+local | 2015→2016 | rev: other_taxes | $3.69B | $2.30B | -$1.39B (-38%) | `rule:taxes` | T53 -$1.3B; T19 -$38.8M; T13 -$35.5M |
| 463 | Virginia | state+local | 2018→2019 | rev: sales_tax | $5.48B | $6.88B | $1.39B (+25%) | `rule:taxes` | T09 +$1.4B |
| 464 | Louisiana | state | 2014→2015 | spend: hospitals | $1.75B | $355.8M | -$1.39B (-80%) | `rule:current-operations` | E36 -$1.4B; G36 -$988K; F36 -$78K |
| 465 | North Dakota | state | 2015→2016 | rev: other_taxes | $3.62B | $2.23B | -$1.39B (-38%) | `rule:taxes` | T53 -$1.3B; T19 -$37.8M; T13 -$35.5M |
| 466 | Indiana | state+local | 2023→2024 | rev: other_revenue | $4.45B | $5.84B | $1.38B (+31%) | `rule:interest-earnings` | U20 +$1.2B; U99 +$134.9M; U11 +$108.7M |
| 467 | Virginia | state | 2018→2019 | rev: sales_tax | $4.08B | $5.46B | $1.38B (+34%) | `rule:taxes` | T09 +$1.4B |
| 468 | Rhode Island | state+local | 2019→2020 | rev: federal_aid | $2.96B | $4.33B | $1.37B (+46%) | `rule:federal-relief-2020-2024` | B42 +$1.2B; B79 +$91.4M; B94 +$34.5M |
| 469 | Chicago, IL | city | 2022→2023 | spend: government_administration | $3.29B | $4.66B | $1.37B (+42%) | `rule:current-operations` | E23 +$1.5B; E31 -$162.2M; E29 -$2.5M |
| 470 | Washington | state | 2019→2020 | spend: other | $2.44B | $3.81B | $1.37B (+56%) | `rule:current-operations` | E89 +$620.2M; E21 +$386.4M; M89 +$309.0M |
| 471 | Missouri | state+local | 2020→2021 | spend: other | $3.87B | $5.23B | $1.37B (+35%) | `rule:current-operations` | E89 +$1.1B; F01 +$183.2M; F89 +$89.3M |
| 472 | Rhode Island | state | 2019→2020 | rev: federal_aid | $2.83B | $4.20B | $1.36B (+48%) | `rule:federal-relief-2020-2024` | B42 +$1.2B; B79 +$91.4M; B94 +$34.5M |
| 473 | Vermont | state | 2019→2020 | rev: federal_aid | $2.06B | $3.42B | $1.36B (+66%) | `rule:federal-relief-2020-2024` | B42 +$1.3B; B21 +$47.5M; B79 +$46.6M |
| 474 | Wisconsin | state+local | 2020→2021 | spend: other | $2.66B | $4.02B | $1.36B (+51%) | `rule:current-operations` | E89 +$1.1B; G89 +$154.5M; E22 +$74.2M |
| 475 | Arizona | state+local | 2022→2023 | rev: other_revenue | $4.03B | $5.39B | $1.36B (+34%) | `rule:interest-earnings` | U20 +$1.3B; U11 -$103.9M; U50 +$96.1M |
| 476 | Hawaii | state+local | 2021→2022 | spend: higher_education | $1.35B | $2.71B | $1.36B (+101%) | `rule:current-operations` | E18 +$1.3B; J19 +$52.6M; G18 -$17.9M |
| 477 | Hawaii | state | 2021→2022 | spend: higher_education | $1.35B | $2.71B | $1.36B (+101%) | `rule:current-operations` | E18 +$1.3B; J19 +$52.6M; G18 -$17.9M |
| 478 | Vermont | state+local | 2019→2020 | rev: federal_aid | $2.13B | $3.49B | $1.36B (+64%) | `rule:federal-relief-2020-2024` | B42 +$1.3B; B79 +$47.5M; B21 +$42.7M |
| 479 | Washington | state | 2020→2021 | spend: other | $3.81B | $5.17B | $1.36B (+36%) | `rule:current-operations` | M89 +$1.6B; E89 -$473.6M; E21 +$136.9M |
| 480 | Arizona | state | 2014→2015 | spend: health | $2.05B | $691.7M | -$1.36B (-66%) | `rule:current-operations` | E32 -$1.3B; M32 -$9.7M; G32 -$4.5M |
| 481 | California | state | 2021→2022 | spend: sewerage_solid_waste | $2.59B | $3.95B | $1.36B (+52%) | `rule:current-operations` | M80 +$820.6M; E80 +$262.1M; E81 +$153.5M |
| 482 | Iowa | state | 2020→2021 | rev: other_revenue | $2.94B | $1.59B | -$1.36B (-46%) | `rule:misc-revenue` | U11 -$1.2B; U99 -$99.1M; U50 -$57.3M |
| 483 | Indiana | state+local | 2013→2014 | spend: hospitals | $3.79B | $5.14B | $1.35B (+36%) | `rule:capital-outlay` | E36 +$651.0M; F36 +$640.2M; G36 +$63.5M |
| 484 | New Orleans, LA | city | 2017→2018 | DEBT | $2.28B | $928.4M | -$1.35B (-59%) | `rule:borrowing` | 49U -$1.3B; 44T -$13.7M (imputed); 64V +$2.9M |
| 485 | Arizona | state+local | 2014→2015 | spend: health | $2.25B | $907.5M | -$1.34B (-60%) | `rule:current-operations` | E32 -$1.3B; G32 -$4.3M; F32 -$25K |
| 486 | California | state | 2014→2015 | rev: local_aid | $3.59B | $2.25B | -$1.34B (-37%) | `rule:state-local-aid` | D79 -$789.2M; D89 -$602.4M; D46 +$37.1M |
| 487 | Minnesota | state | 2023→2024 | rev: other_revenue | $3.05B | $4.38B | $1.34B (+44%) | `rule:interest-earnings` | U20 +$905.9M; U50 +$410.7M; U99 +$49.1M |
| 488 | South Carolina | state+local | 2022→2023 | spend: government_administration | $2.45B | $3.78B | $1.33B (+54%) | `rule:pandemic-programs` | E23 +$1.2B; E25 +$49.9M; E29 +$29.4M |
| 489 | North Carolina | state | 2021→2022 | spend: highways | $4.76B | $6.08B | $1.32B (+28%) | `rule:capital-outlay` | F44 +$1.4B; G44 -$426.9M; E44 +$285.7M |
| 490 | New Hampshire | state+local | 2019→2020 | rev: federal_aid | $2.49B | $3.82B | $1.32B (+53%) | `rule:federal-relief-2020-2024` | B89 +$1.3B; B79 +$9.9M; B59 -$9.2M |
| 491 | New Hampshire | state | 2019→2020 | rev: federal_aid | $2.40B | $3.72B | $1.32B (+55%) | `rule:federal-relief-2020-2024` | B89 +$1.3B; B79 +$9.2M; B59 -$9.1M |
| 492 | Maryland | state | 2019→2020 | spend: health | $2.47B | $3.79B | $1.32B (+53%) | `rule:pandemic-programs` | E32 +$946.5M; M32 +$326.9M; G32 +$46.6M |
| 493 | New York City, NY | city | 2018→2019 | spend: highways | $3.57B | $2.26B | -$1.32B (-37%) | `rule:capital-outlay` | F45 -$1.2B; F44 -$89.4M; E44 -$14.2M |
| 494 | South Carolina | state | 2023→2024 | rev: sales_tax | $5.12B | $6.44B | $1.31B (+26%) | `rule:taxes` | T09 +$1.3B |
| 495 | Illinois | state+local | 2015→2016 | rev: corporate_income_tax | $4.05B | $2.74B | -$1.31B (-32%) | `rule:income-taxes` | T41 -$1.3B |
| 496 | Illinois | state | 2015→2016 | rev: corporate_income_tax | $4.05B | $2.74B | -$1.31B (-32%) | `rule:income-taxes` | T41 -$1.3B |
| 497 | Michigan | state | 2022→2023 | rev: other_revenue | $4.10B | $5.41B | $1.31B (+32%) | `rule:interest-earnings` | U20 +$1.3B; U50 -$121.2M; U95 +$81.4M |
| 498 | Missouri | state+local | 2022→2023 | rev: other_revenue | $4.07B | $5.37B | $1.30B (+32%) | `rule:interest-earnings` | U20 +$707.3M; U99 +$481.0M; U50 +$75.1M |
| 499 | Texas | state | 2022→2023 | rev: local_aid | $4.63B | $5.93B | $1.30B (+28%) | `rule:state-local-aid` | D21 +$1.3B; D89 +$28.6M; D42 +$8.0M |
| 500 | Georgia | state+local | 2022→2023 | rev: corporate_income_tax | $2.51B | $3.81B | $1.30B (+52%) | `finding:pass-through-entity-taxes` | T41 +$1.3B |
| 501 | Georgia | state | 2022→2023 | rev: corporate_income_tax | $2.51B | $3.81B | $1.30B (+52%) | `finding:pass-through-entity-taxes` | T41 +$1.3B |
| 502 | Iowa | state+local | 2020→2021 | rev: other_revenue | $3.76B | $2.47B | -$1.30B (-34%) | `rule:misc-revenue` | U11 -$1.1B; U20 -$77.2M; U50 -$65.8M |
| 503 | Connecticut | state+local | 2018→2019 | rev: corporate_income_tax | $770.9M | $2.07B | $1.29B (+168%) | `rule:income-taxes` | T41 +$1.3B |
| 504 | Connecticut | state | 2018→2019 | rev: corporate_income_tax | $770.9M | $2.07B | $1.29B (+168%) | `rule:income-taxes` | T41 +$1.3B |
| 505 | Missouri | state | 2021→2022 | rev: other_revenue | $3.68B | $2.39B | -$1.29B (-35%) | `rule:interest-earnings` | U20 -$697.3M; U99 -$534.3M; U50 -$34.8M |
| 506 | California | state | 2018→2019 | spend: sewerage_solid_waste | $2.44B | $3.71B | $1.28B (+52%) | `rule:current-operations` | M80 +$1.3B; E80 -$14.5M; E81 +$11.3M |
| 507 | Maryland | state+local | 2022→2023 | rev: corporate_income_tax | $3.10B | $4.38B | $1.27B (+41%) | `rule:income-taxes` | T41 +$1.3B |
| 508 | Maryland | state | 2022→2023 | rev: corporate_income_tax | $3.10B | $4.38B | $1.27B (+41%) | `rule:income-taxes` | T41 +$1.3B |
| 509 | Alaska | state | 2022→2023 | spend: k12_education | $632.2M | $1.90B | $1.27B (+201%) | `rule:current-operations` | M12 +$1.2B; F12 +$44.6M; E12 +$24.8M |
| 510 | Colorado | state | 2021→2022 | spend: health | $1.18B | $2.44B | $1.27B (+108%) | `rule:current-operations` | E32 +$1.1B; F32 +$241.8M; G32 -$76.7M |
| 511 | Louisiana | state+local | 2014→2015 | spend: hospitals | $4.18B | $2.91B | -$1.26B (-30%) | `rule:current-operations` | E36 -$1.2B; F36 -$53.2M; G36 +$32.7M |
| 512 | Maryland | state+local | 2021→2022 | rev: corporate_income_tax | $1.84B | $3.10B | $1.26B (+69%) | `finding:pass-through-entity-taxes` | T41 +$1.3B |
| 513 | Maryland | state | 2021→2022 | rev: corporate_income_tax | $1.84B | $3.10B | $1.26B (+69%) | `finding:pass-through-entity-taxes` | T41 +$1.3B |
| 514 | Oregon | state+local | 2022→2023 | spend: government_administration | $3.10B | $4.36B | $1.26B (+41%) | `rule:pandemic-programs` | E25 +$465.7M; E29 +$404.0M; E23 +$250.9M |
| 515 | South Carolina | state | 2023→2024 | spend: government_administration | $2.30B | $1.04B | -$1.26B (-55%) | `rule:pandemic-programs` | E23 -$1.3B; M25 +$14.4M; E29 +$13.0M |
| 516 | Maryland | state+local | 2023→2024 | spend: health | $4.24B | $2.99B | -$1.26B (-30%) | `rule:pandemic-programs` | E32 -$1.3B; F32 +$16.0M |
| 517 | New Jersey | state | 2016→2017 | spend: health | $3.00B | $1.75B | -$1.26B (-42%) | `rule:current-operations` | E32 -$1.2B; M32 -$96.9M; F32 +$59.0M |
| 518 | Washington | state | 2023→2024 | rev: other_revenue | $4.41B | $5.66B | $1.25B (+28%) | `rule:interest-earnings` | U20 +$789.5M; U99 +$363.7M; U50 +$105.6M |
| 519 | Austin, TX | city | 2013→2014 | DEBT | $4.85B | $6.11B | $1.25B (+26%) | `rule:census-imputed` | 49U +$1.5B (imputed); 44T -$202.1M (imputed) |
| 520 | Iowa | state | 2019→2020 | rev: other_revenue | $1.70B | $2.94B | $1.25B (+74%) | `rule:misc-revenue` | U11 +$1.2B; U99 +$73.4M; U50 +$19.0M |
| 521 | Colorado | state+local | 2021→2022 | spend: health | $1.56B | $2.80B | $1.25B (+80%) | `rule:current-operations` | E32 +$1.1B; F32 +$240.6M; G32 -$87.8M |
| 522 | Tennessee | state+local | 2023→2024 | rev: other_revenue | $3.85B | $5.10B | $1.24B (+32%) | `rule:interest-earnings` | U20 +$861.6M; U99 +$340.2M; U30 +$55.6M |
| 523 | Maryland | state | 2023→2024 | spend: health | $3.41B | $2.17B | -$1.24B (-36%) | `rule:pandemic-programs` | E32 -$1.3B; F32 +$9.0M; M32 +$2.5M |
| 524 | Kansas | state+local | 2020→2021 | rev: individual_income_tax | $3.38B | $4.62B | $1.24B (+37%) | `rule:income-taxes` | T40 +$1.2B |
| 525 | Kansas | state | 2020→2021 | rev: individual_income_tax | $3.38B | $4.62B | $1.24B (+37%) | `rule:income-taxes` | T40 +$1.2B |
| 526 | Iowa | state+local | 2019→2020 | rev: other_revenue | $2.53B | $3.76B | $1.24B (+49%) | `rule:misc-revenue` | U11 +$1.2B; U99 +$68.2M; U50 +$20.9M |
| 527 | North Dakota | state | 2021→2022 | rev: federal_aid | $3.70B | $2.48B | -$1.22B (-33%) | `rule:federal-relief-2020-2024` | B42 -$1.0B; B79 -$218.7M; B21 +$119.1M |
| 528 | North Dakota | state | 2021→2022 | DEBT | $2.68B | $3.91B | $1.22B (+46%) | `rule:borrowing` | 49U +$2.1B; 44T -$1.3B; 64V +$424.9M |
| 529 | Wisconsin | state | 2020→2021 | spend: other | $4.23B | $5.45B | $1.22B (+29%) | `rule:current-operations` | E89 +$876.6M; M89 +$323.7M; E22 +$74.2M |
| 530 | New York | state | 2018→2019 | rev: corporate_income_tax | $3.08B | $4.30B | $1.22B (+40%) | `rule:income-taxes` | T41 +$1.2B |
| 531 | Oregon | state+local | 2021→2022 | rev: sales_tax | $0K | $1.22B | $1.22B (new) | `rule:taxes` | T09 +$1.2B |
| 532 | Oregon | state | 2021→2022 | rev: sales_tax | $0K | $1.22B | $1.22B (new) | `rule:taxes` | T09 +$1.2B |
| 533 | South Carolina | state | 2022→2023 | spend: government_administration | $1.09B | $2.30B | $1.21B (+112%) | `rule:pandemic-programs` | E23 +$1.2B; E25 +$28.2M; M25 +$9.7M |
| 534 | Maine | state | 2021→2022 | spend: other | $795.2M | $2.01B | $1.21B (+152%) | `rule:pandemic-programs` | E89 +$758.8M; M30 +$218.2M; M89 +$136.3M |
| 535 | Tennessee | state | 2021→2022 | spend: other | $2.57B | $3.78B | $1.21B (+47%) | `rule:current-operations` | M30 +$1.5B; E89 -$347.3M; E21 +$72.1M |
| 536 | Colorado | state+local | 2021→2022 | rev: other_taxes | $4.71B | $5.92B | $1.21B (+26%) | `rule:taxes` | T19 +$532.4M; T53 +$306.8M; T16 +$124.6M |
| 537 | Indiana | state | 2020→2021 | spend: other | $1.64B | $2.85B | $1.21B (+73%) | `rule:current-operations` | E89 +$848.0M; M89 +$186.8M; E21 +$151.5M |
| 538 | Illinois | state | 2021→2022 | spend: interest_on_debt | $3.72B | $2.52B | -$1.20B (-32%) | `rule:interest-paid` | I89 -$1.2B |
| 539 | Arizona | state | 2012→2013 | spend: higher_education | $4.02B | $5.22B | $1.20B (+30%) | `rule:current-operations` | J19 +$1.0B; E18 +$123.4M; F18 -$49.7M |
| 540 | North Dakota | state+local | 2021→2022 | rev: other_taxes | $2.44B | $3.64B | $1.20B (+49%) | `rule:taxes` | T53 +$1.2B; T15 -$16.8M; T12 +$16.0M |
| 541 | Alaska | state | 2019→2020 | spend: k12_education | $500.9M | $1.70B | $1.20B (+239%) | `rule:current-operations` | M12 +$1.2B; G12 +$6.6M; E12 +$3.8M |
| 542 | Louisiana | state | 2014→2015 | rev: charges_fees | $3.03B | $1.84B | -$1.19B (-39%) | `rule:charges` | A36 -$1.2B; A18 +$80.2M; A59 -$31.9M |
| 543 | New York City, NY | city | 2014→2015 | spend: higher_education | $2.68B | $1.48B | -$1.19B (-45%) | `rule:current-operations` | E18 -$1.1B; F18 -$51.4M; L18 +$21.8M |
| 544 | North Dakota | state | 2021→2022 | rev: other_taxes | $2.38B | $3.57B | $1.19B (+50%) | `rule:taxes` | T53 +$1.2B; T15 -$18.3M; T12 +$16.0M |
| 545 | South Carolina | state+local | 2023→2024 | spend: government_administration | $3.78B | $2.59B | -$1.19B (-31%) | `rule:pandemic-programs` | E23 -$1.3B; E29 +$47.3M; E25 +$30.4M |
| 546 | Oklahoma | state+local | 2023→2024 | rev: other_revenue | $4.59B | $5.77B | $1.19B (+26%) | `rule:misc-revenue` | U20 +$578.9M; U99 +$474.0M; U50 +$123.9M |
| 547 | Alaska | state | 2018→2019 | spend: k12_education | $1.68B | $500.9M | -$1.18B (-70%) | `rule:current-operations` | M12 -$1.2B; E12 +$17.0M; G12 +$14.3M |
| 548 | Utah | state+local | 2022→2023 | rev: other_revenue | $2.49B | $3.66B | $1.17B (+47%) | `rule:interest-earnings` | U20 +$1.1B; U50 +$46.5M; U99 +$45.5M |
| 549 | North Dakota | state+local | 2021→2022 | rev: federal_aid | $3.99B | $2.82B | -$1.17B (-29%) | `rule:federal-relief-2020-2024` | B42 -$1.0B; B89 +$252.1M; B79 -$218.7M |
| 550 | Oklahoma | state+local | 2022→2023 | rev: other_revenue | $3.42B | $4.59B | $1.17B (+34%) | `rule:interest-earnings` | U20 +$726.6M; U99 +$495.9M; U50 -$69.6M |
| 551 | Memphis, TN | city | 2013→2014 | spend: k12_education | $1.16B | $1.1M | -$1.16B (-100%) | `finding:memphis-schools` | E12 -$1.1B; F12 -$39.5M; G12 -$36.5M |
| 552 | Tennessee | state | 2021→2022 | spend: government_administration | $2.79B | $1.63B | -$1.16B (-41%) | `rule:pandemic-programs` | M23 -$1.4B; E23 +$227.8M; G31 -$125.6M |
| 553 | South Carolina | state | 2023→2024 | spend: other | $4.04B | $5.19B | $1.15B (+29%) | `rule:current-operations` | M30 +$434.8M; M89 +$398.5M; E89 +$200.9M |
| 554 | North Carolina | state+local | 2015→2016 | spend: health | $3.85B | $5.00B | $1.15B (+30%) | `rule:current-operations` | E32 +$1.1B; F32 +$12.6M; G32 +$4.8M |
| 555 | New Mexico | state+local | 2018→2019 | rev: other_revenue | $3.05B | $4.20B | $1.15B (+38%) | `rule:misc-revenue` | U41 +$840.1M; U20 +$293.9M; U40 +$38.0M |
| 556 | New Jersey | state | 2013→2014 | spend: other | $4.42B | $5.57B | $1.15B (+26%) | `rule:current-operations` | E89 +$717.7M; M30 +$316.7M; E21 +$58.7M |
| 557 | Alaska | state+local | 2015→2016 | spend: other | $3.41B | $2.26B | -$1.15B (-34%) | `rule:current-operations` | E89 -$821.1M; F03 -$191.4M; E21 -$73.6M |
| 558 | Utah | state+local | 2023→2024 | rev: other_revenue | $3.66B | $4.81B | $1.15B (+31%) | `rule:interest-earnings` | U20 +$742.2M; U99 +$328.6M; U30 +$38.4M |
| 559 | New York City, NY | city | 2021→2022 | spend: highways | $2.25B | $1.10B | -$1.15B (-51%) | `rule:capital-outlay` | F44 -$1.1B; E44 -$14.9M; E45 -$2.7M |
| 560 | Maryland | state+local | 2019→2020 | spend: health | $1.84B | $2.98B | $1.14B (+62%) | `rule:current-operations` | E32 +$1.1B; G32 +$46.3M; F32 +$10.6M |
| 561 | Alaska | state+local | 2021→2022 | rev: other_revenue | $3.59B | $2.45B | -$1.14B (-32%) | `rule:misc-revenue` | U11 -$665.8M; U20 -$394.7M; U99 -$83.1M |
| 562 | Massachusetts | state+local | 2020→2021 | rev: corporate_income_tax | $2.53B | $3.67B | $1.14B (+45%) | `rule:income-taxes` | T41 +$1.1B |
| 563 | Massachusetts | state | 2020→2021 | rev: corporate_income_tax | $2.53B | $3.67B | $1.14B (+45%) | `rule:income-taxes` | T41 +$1.1B |
| 564 | New Jersey | state+local | 2016→2017 | spend: health | $3.23B | $2.10B | -$1.13B (-35%) | `rule:current-operations` | E32 -$1.2B; F32 +$60.1M; G32 +$1.5M |
| 565 | Nevada | state+local | 2014→2015 | rev: federal_aid | $3.39B | $4.52B | $1.13B (+33%) | `rule:federal-aid` | B79 +$899.4M; B30 +$130.4M; B89 +$71.2M |
| 566 | Philadelphia, PA | city | 2021→2022 | spend: government_administration | $946.7M | $2.07B | $1.13B (+119%) | `rule:census-2022-financial-administration` | E23 +$955.1M; E29 +$176.3M; E31 -$36.8M |
| 567 | Wisconsin | state | 2017→2018 | spend: highways | $3.96B | $2.84B | -$1.12B (-28%) | `rule:capital-outlay` | F44 -$855.5M; G44 -$157.3M; E44 -$72.4M |
| 568 | Louisiana | state | 2022→2023 | rev: other_taxes | $4.12B | $5.24B | $1.12B (+27%) | `rule:taxes` | T19 +$552.8M; T53 +$351.0M; T12 +$148.9M |
| 569 | Alabama | state+local | 2022→2023 | rev: other_revenue | $2.75B | $3.86B | $1.11B (+40%) | `rule:interest-earnings` | U20 +$845.9M; U99 +$226.7M; U50 +$52.8M |
| 570 | Iowa | state+local | 2023→2024 | rev: other_revenue | $3.39B | $4.50B | $1.11B (+33%) | `rule:misc-revenue` | U20 +$479.1M; U99 +$416.3M; U50 +$170.9M |
| 571 | California | state | 2021→2022 | rev: local_aid | $2.71B | $3.82B | $1.11B (+41%) | `rule:state-local-aid` | D89 +$1.7B; D79 -$635.2M; D46 +$24.2M |
| 572 | Hawaii | state+local | 2021→2022 | rev: sales_tax | $3.63B | $4.74B | $1.11B (+30%) | `rule:taxes` | T09 +$1.1B |
| 573 | Nebraska | state+local | 2021→2022 | rev: charges_fees | $3.20B | $4.31B | $1.11B (+35%) | `rule:charges` | A89 +$817.0M; A36 +$141.9M; A16 +$110.3M |
| 574 | Oregon | state | 2022→2023 | spend: government_administration | $1.87B | $2.98B | $1.11B (+59%) | `rule:pandemic-programs` | E25 +$443.9M; E29 +$353.8M; E23 +$230.5M |
| 575 | Mississippi | state+local | 2023→2024 | rev: other_revenue | $1.63B | $2.73B | $1.10B (+68%) | `rule:misc-revenue` | U99 +$693.7M; U20 +$344.7M; U50 +$38.1M |
| 576 | North Carolina | state | 2013→2014 | spend: hospitals | $672.9M | $1.77B | $1.10B (+164%) | `rule:current-operations` | E36 +$1.0B; F36 +$38.1M; G36 +$23.4M |
| 577 | Indiana | state | 2023→2024 | spend: other | $2.75B | $3.85B | $1.10B (+40%) | `rule:current-operations` | M30 +$583.4M; E89 +$412.1M; M89 +$67.7M |
| 578 | Salt Lake City, UT | city | 2016→2017 | DEBT | $579.0M | $1.68B | $1.10B (+190%) | `finding:salt-lake-city-airport` | 49U +$1.1B |
| 579 | Kansas | state | 2017→2018 | rev: individual_income_tax | $2.33B | $3.41B | $1.09B (+47%) | `rule:income-taxes` | T40 +$1.1B |
| 580 | Kansas | state+local | 2017→2018 | rev: individual_income_tax | $2.33B | $3.41B | $1.09B (+47%) | `rule:income-taxes` | T40 +$1.1B |
| 581 | Nevada | state | 2014→2015 | rev: federal_aid | $2.88B | $3.96B | $1.09B (+38%) | `rule:federal-aid` | B79 +$898.9M; B30 +$130.6M; B91 +$31.1M |
| 582 | North Carolina | state | 2023→2024 | rev: local_aid | $173.6M | $1.26B | $1.08B (+625%) | `rule:state-local-aid` | D79 +$985.6M; D46 +$63.7M; D89 +$38.1M |
| 583 | Wichita, KS | city | 2017→2018 | DEBT | $1.65B | $2.73B | $1.08B (+66%) | `rule:census-imputed` | 44T +$704.5M (imputed); 49U +$260.7M (imputed); 64V +$117.1M |
| 584 | California | state | 2019→2020 | spend: housing_community_development | $1.16B | $2.25B | $1.08B (+93%) | `rule:current-operations` | M50 +$1.1B; E50 -$13.5M |
| 585 | New Mexico | state | 2018→2019 | rev: other_revenue | $2.64B | $3.72B | $1.08B (+41%) | `rule:misc-revenue` | U41 +$836.7M; U20 +$240.0M; U40 +$39.1M |
| 586 | Washington | state+local | 2021→2022 | spend: housing_community_development | $1.78B | $2.85B | $1.08B (+61%) | `rule:current-operations` | E50 +$610.4M; F50 +$492.4M; G50 -$24.3M |
| 587 | Alaska | state | 2015→2016 | spend: other | $3.19B | $2.11B | -$1.08B (-34%) | `rule:current-operations` | E89 -$774.8M; F03 -$190.0M; E21 -$73.6M |
| 588 | Louisiana | state | 2022→2023 | spend: health | $1.83B | $752.9M | -$1.08B (-59%) | `rule:pandemic-programs` | E32 -$1.1B; F32 -$1.1M; M32 -$170K |
| 589 | Minnesota | state | 2017→2018 | rev: other_revenue | $2.02B | $3.10B | $1.08B (+53%) | `rule:misc-revenue` | U99 +$964.0M; U20 +$92.9M; U50 +$9.2M |
| 590 | Virginia | state+local | 2021→2022 | rev: corporate_income_tax | $1.58B | $2.65B | $1.07B (+68%) | `rule:income-taxes` | T41 +$1.1B |
| 591 | Virginia | state | 2021→2022 | rev: corporate_income_tax | $1.58B | $2.65B | $1.07B (+68%) | `rule:income-taxes` | T41 +$1.1B |
| 592 | Nevada | state | 2021→2022 | rev: other_taxes | $3.85B | $4.92B | $1.07B (+28%) | `rule:taxes` | T11 +$592.0M; T99 +$164.5M; T19 +$129.1M |
| 593 | Arizona | state | 2022→2023 | rev: other_taxes | $2.78B | $3.85B | $1.07B (+39%) | `rule:taxes` | T19 +$1.0B; T99 -$170.2M; T13 +$79.4M |
| 594 | Wyoming | state+local | 2023→2024 | rev: other_revenue | $1.05B | $2.11B | $1.07B (+102%) | `rule:interest-earnings` | U20 +$797.3M; U99 +$298.8M; U41 -$32.7M |
| 595 | Los Angeles, CA | city | 2020→2021 | spend: other | $3.87B | $4.93B | $1.07B (+28%) | `rule:capital-outlay` | F01 +$973.7M; E89 +$141.0M; F89 +$118.8M |
| 596 | South Carolina | state | 2016→2017 | spend: other | $3.43B | $2.37B | -$1.06B (-31%) | `rule:current-operations` | M30 -$1.1B; F87 +$66.6M; E89 -$50.8M |
| 597 | Tennessee | state+local | 2020→2021 | rev: corporate_income_tax | $1.50B | $2.56B | $1.06B (+70%) | `rule:income-taxes` | T41 +$1.1B |
| 598 | Tennessee | state | 2020→2021 | rev: corporate_income_tax | $1.50B | $2.56B | $1.06B (+70%) | `rule:income-taxes` | T41 +$1.1B |
| 599 | Austin, TX | city | 2018→2019 | DEBT | $3.28B | $2.22B | -$1.06B (-32%) | `rule:census-imputed` | 49U -$1.0B (imputed); 44T -$14.8M (imputed) |
| 600 | Austin, TX | city | 2019→2020 | DEBT | $2.22B | $1.16B | -$1.06B (-48%) | `rule:census-imputed` | 49U -$1.0B (imputed); 44T -$14.8M (imputed) |
| 601 | Colorado | state | 2023→2024 | spend: other | $2.73B | $3.79B | $1.06B (+39%) | `rule:current-operations` | E89 +$577.4M; E21 +$267.2M; M30 +$117.0M |
| 602 | Memphis, TN | city | 2013→2014 | SPENDING TOTAL | $2.19B | $1.13B | -$1.06B (-48%) | `finding:memphis-schools` | E12 -$1.1B; I89 +$83.5M; F12 -$39.5M |
| 603 | Texas | state | 2021→2022 | spend: housing_community_development | $194.8M | $1.25B | $1.05B (+541%) | `rule:pandemic-programs` | E50 +$1.1B; M50 -$9.5M; G50 -$6K |
| 604 | South Dakota | state | 2020→2021 | rev: federal_aid | $3.04B | $2.00B | -$1.05B (-34%) | `rule:federal-relief-2020-2024` | B42 -$1.1B; B46 -$63.4M; B79 +$52.6M |
| 605 | Arizona | state+local | 2022→2023 | rev: other_taxes | $3.83B | $4.88B | $1.04B (+27%) | `rule:taxes` | T19 +$1.1B; T99 -$125.8M; T13 +$79.4M |
| 606 | Louisiana | state+local | 2021→2022 | spend: health | $1.06B | $2.11B | $1.04B (+98%) | `rule:pandemic-programs` | E32 +$1.0B; F32 +$9.4M; G32 -$6.5M |
| 607 | Oregon | state | 2023→2024 | spend: government_administration | $2.98B | $1.94B | -$1.04B (-35%) | `rule:pandemic-programs` | E25 -$446.4M; E29 -$330.3M; M29 -$134.3M |
| 608 | Los Angeles, CA | city | 2020→2021 | rev: federal_aid | $502.8M | $1.54B | $1.04B (+207%) | `rule:federal-relief-2020-2024` | B89 +$823.8M; B01 +$225.7M; B92 -$6.0M |
| 609 | Connecticut | state+local | 2021→2022 | rev: corporate_income_tax | $2.61B | $3.65B | $1.04B (+40%) | `rule:income-taxes` | T41 +$1.0B |
| 610 | Connecticut | state | 2021→2022 | rev: corporate_income_tax | $2.61B | $3.65B | $1.04B (+40%) | `rule:income-taxes` | T41 +$1.0B |
| 611 | Oregon | state | 2020→2021 | spend: other | $3.59B | $4.62B | $1.04B (+29%) | `rule:current-operations` | E89 +$451.4M; M89 +$230.9M; E21 +$221.1M |
| 612 | New York City, NY | city | 2013→2014 | rev: other_revenue | $3.93B | $4.97B | $1.03B (+26%) | `rule:misc-revenue` | U99 +$718.5M; U11 +$240.6M; U30 +$75.8M |
| 613 | Nebraska | state+local | 2023→2024 | rev: corporate_income_tax | $693.0M | $1.72B | $1.03B (+149%) | `finding:pass-through-entity-taxes` | T41 +$1.0B |
| 614 | Nebraska | state | 2023→2024 | rev: corporate_income_tax | $693.0M | $1.72B | $1.03B (+149%) | `finding:pass-through-entity-taxes` | T41 +$1.0B |
| 615 | Louisiana | state | 2016→2017 | rev: sales_tax | $3.19B | $4.22B | $1.03B (+32%) | `rule:taxes` | T09 +$1.0B |
| 616 | Louisiana | state+local | 2022→2023 | spend: health | $2.11B | $1.08B | -$1.03B (-49%) | `rule:pandemic-programs` | E32 -$1.0B; F32 -$3.2M |
| 617 | New York City, NY | city | 2017→2018 | spend: highways | $2.55B | $3.57B | $1.02B (+40%) | `rule:capital-outlay` | F45 +$801.6M; F44 +$306.7M; G45 -$99.3M |
| 618 | Louisiana | state | 2021→2022 | spend: health | $806.2M | $1.83B | $1.02B (+127%) | `rule:pandemic-programs` | E32 +$1.0B; G32 -$4.2M; F32 +$3.3M |
| 619 | Louisiana | state | 2022→2023 | rev: other_revenue | $2.56B | $3.59B | $1.02B (+40%) | `rule:misc-revenue` | U99 +$425.0M; U20 +$313.5M; U50 +$227.7M |
| 620 | Arizona | state | 2014→2015 | rev: charges_fees | $3.68B | $2.67B | -$1.02B (-28%) | `rule:charges` | A36 -$1.3B; A18 +$231.2M; A89 +$27.2M |
| 621 | Nevada | state | 2021→2022 | rev: property_tax | $386.4M | $1.40B | $1.01B (+262%) | `rule:taxes` | T01 +$1.0B |
| 622 | Nevada | state | 2021→2022 | spend: other | $2.40B | $3.40B | $997.5M (+42%) | `rule:current-operations` | E89 +$381.2M; M30 +$346.5M; M89 +$217.4M |
| 623 | Hawaii | state+local | 2020→2021 | rev: individual_income_tax | $2.36B | $3.35B | $995.6M (+42%) | `rule:income-taxes` | T40 +$995.6M |
| 624 | Hawaii | state | 2020→2021 | rev: individual_income_tax | $2.36B | $3.35B | $995.6M (+42%) | `rule:income-taxes` | T40 +$995.6M |
| 625 | Kentucky | state+local | 2022→2023 | rev: other_revenue | $2.27B | $3.26B | $993.2M (+44%) | `rule:interest-earnings` | U20 +$621.0M; U99 +$229.6M; U50 +$60.6M |
| 626 | Nevada | state+local | 2014→2015 | spend: public_welfare | $2.37B | $3.36B | $992.7M (+42%) | `rule:medicaid-welfare` | E74 +$945.0M; E79 +$48.6M; F79 +$1.1M |
| 627 | Memphis, TN | city | 2013→2014 | REVENUE TOTAL | $2.15B | $1.17B | -$987.1M (-46%) | `finding:memphis-schools` | C21 -$688.4M; D21 -$412.8M; U99 +$78.8M |
| 628 | Nevada | state | 2014→2015 | spend: public_welfare | $2.17B | $3.15B | $985.2M (+45%) | `rule:medicaid-welfare` | E74 +$944.8M; E79 +$37.9M; M79 +$4.2M |
| 629 | Arizona | state | 2022→2023 | rev: other_revenue | $2.61B | $3.59B | $979.2M (+37%) | `rule:interest-earnings` | U20 +$729.1M; U99 +$316.8M; U11 -$177.1M |
| 630 | Colorado | state | 2021→2022 | rev: other_taxes | $3.63B | $4.61B | $976.0M (+27%) | `rule:taxes` | T19 +$455.8M; T53 +$306.8M; T16 +$124.6M |
| 631 | New Mexico | state+local | 2018→2019 | rev: sales_tax | $3.25B | $4.22B | $974.2M (+30%) | `rule:taxes` | T09 +$974.2M |
| 632 | Hawaii | state+local | 2019→2020 | rev: federal_aid | $3.08B | $4.06B | $973.3M (+32%) | `rule:federal-relief-2020-2024` | B42 +$894.5M; B79 +$106.7M; B46 -$58.9M |
| 633 | New Mexico | state+local | 2021→2022 | rev: individual_income_tax | $1.20B | $2.17B | $973.3M (+81%) | `rule:income-taxes` | T40 +$973.3M |
| 634 | New Mexico | state | 2021→2022 | rev: individual_income_tax | $1.20B | $2.17B | $973.3M (+81%) | `rule:income-taxes` | T40 +$973.3M |
| 635 | Hawaii | state | 2021→2022 | rev: sales_tax | $3.30B | $4.27B | $971.8M (+29%) | `rule:taxes` | T09 +$971.8M |
| 636 | Nevada | state+local | 2020→2021 | spend: parks_recreation | $1.71B | $745.4M | -$968.5M (-57%) | `rule:capital-outlay` | F61 -$894.6M; E61 -$69.0M; G61 -$4.9M |
| 637 | Illinois | state+local | 2012→2013 | rev: corporate_income_tax | $3.49B | $4.46B | $968.1M (+28%) | `rule:income-taxes` | T41 +$968.1M |
| 638 | Illinois | state | 2012→2013 | rev: corporate_income_tax | $3.49B | $4.46B | $968.1M (+28%) | `rule:income-taxes` | T41 +$968.1M |
| 639 | California | state | 2020→2021 | spend: sewerage_solid_waste | $3.56B | $2.59B | -$965.3M (-27%) | `rule:current-operations` | E81 -$501.3M; M80 -$448.1M; M81 -$33.5M |
| 640 | Nebraska | state+local | 2023→2024 | rev: other_revenue | $1.72B | $2.68B | $963.7M (+56%) | `rule:misc-revenue` | U99 +$670.9M; U20 +$252.2M; U50 +$36.2M |
| 641 | Alaska | state | 2021→2022 | spend: k12_education | $1.59B | $632.2M | -$961.1M (-60%) | `rule:current-operations` | M12 -$1.0B; E12 +$67.8M; F12 +$55.7M |
| 642 | Alabama | state+local | 2021→2022 | rev: corporate_income_tax | $1.13B | $2.10B | $960.8M (+85%) | `finding:pass-through-entity-taxes` | T41 +$960.8M |
| 643 | Alabama | state | 2021→2022 | rev: corporate_income_tax | $1.13B | $2.10B | $960.8M (+85%) | `finding:pass-through-entity-taxes` | T41 +$960.8M |
| 644 | Kansas | state | 2022→2023 | spend: hospitals | $3.44B | $4.39B | $949.4M (+28%) | `rule:current-operations` | E36 +$825.7M; F36 +$123.7M |
| 645 | Georgia | state+local | 2015→2016 | spend: highways | $3.19B | $4.13B | $946.9M (+30%) | `rule:capital-outlay` | F44 +$701.1M; E44 +$298.3M; G44 -$57.4M |
| 646 | South Carolina | state | 2020→2021 | spend: other | $2.38B | $3.33B | $946.3M (+40%) | `rule:current-operations` | E89 +$701.4M; M30 +$105.6M; E21 +$87.0M |
| 647 | Kansas City, MO | city | 2019→2020 | DEBT | $3.78B | $4.72B | $945.2M (+25%) | `rule:borrowing` | 49U +$990.5M; 44T -$45.2M |
| 648 | Oregon | state | 2022→2023 | rev: other_revenue | $3.59B | $4.54B | $944.6M (+26%) | `rule:misc-revenue` | U99 +$641.7M; U20 +$209.1M; U30 +$81.6M |
| 649 | Charlotte, NC | city | 2012→2013 | DEBT | $3.23B | $4.17B | $942.9M (+29%) | `rule:borrowing` | 49U +$942.9M |
| 650 | Tennessee | state+local | 2016→2017 | rev: other_revenue | $3.02B | $3.96B | $942.6M (+31%) | `rule:interest-earnings` | U20 +$628.7M; U99 +$276.5M; U01 +$40.0M |
| 651 | Idaho | state+local | 2023→2024 | spend: hospitals | $1.29B | $350.5M | -$941.7M (-73%) | `finding:idaho-2024-kootenai-hospital` | E36 -$857.0M; F36 -$84.7M |
| 652 | Louisiana | state | 2023→2024 | rev: other_revenue | $3.59B | $2.65B | -$940.0M (-26%) | `rule:misc-revenue` | U50 -$865.1M; U20 +$372.9M; U99 -$212.1M |
| 653 | Georgia | state | 2023→2024 | rev: other_taxes | $3.19B | $4.13B | $938.6M (+29%) | `rule:taxes` | T13 +$922.7M; T12 +$43.4M; T19 -$26.9M |
| 654 | South Carolina | state+local | 2022→2023 | rev: other_revenue | $3.72B | $4.65B | $936.3M (+25%) | `rule:interest-earnings` | U20 +$693.6M; U50 +$77.3M; U30 +$54.8M |
| 655 | Wisconsin | state+local | 2020→2021 | rev: corporate_income_tax | $1.59B | $2.52B | $932.1M (+59%) | `rule:income-taxes` | T41 +$932.1M |
| 656 | Wisconsin | state | 2020→2021 | rev: corporate_income_tax | $1.59B | $2.52B | $932.1M (+59%) | `rule:income-taxes` | T41 +$932.1M |
| 657 | West Virginia | state+local | 2014→2015 | spend: public_welfare | $3.71B | $4.64B | $927.4M (+25%) | `rule:medicaid-welfare` | E74 +$482.3M; J67 +$267.5M; E79 +$183.7M |
| 658 | Florida | state+local | 2020→2021 | rev: corporate_income_tax | $2.48B | $3.41B | $925.5M (+37%) | `rule:income-taxes` | T41 +$925.5M |
| 659 | Florida | state | 2020→2021 | rev: corporate_income_tax | $2.48B | $3.41B | $925.5M (+37%) | `rule:income-taxes` | T41 +$925.5M |
| 660 | South Dakota | state | 2022→2023 | rev: federal_aid | $3.44B | $2.51B | -$925.2M (-27%) | `rule:federal-relief-2020-2024` | B42 -$994.4M; B46 +$108.7M; B21 -$38.8M |
| 661 | Tennessee | state+local | 2022→2023 | rev: other_revenue | $2.93B | $3.85B | $922.3M (+31%) | `rule:interest-earnings` | U20 +$608.7M; U95 +$172.1M; U11 +$45.4M |
| 662 | Illinois | state+local | 2018→2019 | spend: hospitals | $3.41B | $4.33B | $921.4M (+27%) | `rule:current-operations` | E36 +$857.4M; F36 +$57.2M; G36 +$6.8M |
| 663 | Georgia | state | 2022→2023 | spend: highways | $3.64B | $4.56B | $921.0M (+25%) | `rule:capital-outlay` | F44 +$853.7M; E44 +$50.9M; M44 +$16.4M |
| 664 | Florida | state+local | 2016→2017 | spend: natural_resources | $3.11B | $4.02B | $915.2M (+29%) | `rule:current-operations` | E59 +$594.6M; G59 +$265.1M; F59 +$55.5M |
| 665 | Oklahoma | state | 2022→2023 | rev: other_revenue | $2.65B | $3.56B | $911.8M (+34%) | `rule:interest-earnings` | U20 +$496.4M; U99 +$476.3M; U50 -$82.5M |
| 666 | South Dakota | state+local | 2020→2021 | rev: federal_aid | $3.22B | $2.31B | -$911.8M (-28%) | `rule:federal-relief-2020-2024` | B42 -$1.1B; B89 +$69.8M; B79 +$54.6M |
| 667 | Milwaukee, WI | city | 2014→2015 | DEBT | $2.13B | $1.22B | -$909.6M (-43%) | `rule:borrowing` | 49U -$914.6M; 64V +$5.0M |
| 668 | Hawaii | state | 2019→2020 | rev: federal_aid | $2.88B | $3.79B | $908.7M (+32%) | `rule:federal-relief-2020-2024` | B42 +$865.3M; B79 +$115.3M; B46 -$70.1M |
| 669 | Columbus, OH | city | 2012→2013 | DEBT | $2.87B | $3.77B | $906.6M (+32%) | `rule:borrowing` | 49U +$906.6M |
| 670 | Kentucky | state+local | 2022→2023 | spend: other | $2.67B | $3.57B | $901.6M (+34%) | `rule:pandemic-programs` | E89 +$742.7M; F89 +$234.7M; F01 -$216.1M |
| 671 | Hawaii | state+local | 2020→2021 | spend: other | $2.87B | $3.77B | $900.9M (+31%) | `rule:current-operations` | E89 +$897.7M; F87 -$48.4M; G01 +$28.8M |
| 672 | Alabama | state | 2022→2023 | rev: other_revenue | $1.59B | $2.49B | $899.6M (+56%) | `rule:interest-earnings` | U20 +$756.5M; U99 +$121.9M; U50 +$47.4M |
| 673 | Fort Worth, TX | city | 2017→2018 | DEBT | $1.29B | $2.18B | $898.4M (+70%) | `rule:census-imputed` | 49U +$898.4M (imputed) |
| 674 | North Dakota | state+local | 2013→2014 | rev: other_taxes | $3.22B | $4.12B | $897.6M (+28%) | `rule:taxes` | T53 +$836.9M; T13 +$16.3M; T28 +$13.5M |
| 675 | Illinois | state | 2017→2018 | spend: interest_on_debt | $3.49B | $4.39B | $894.6M (+26%) | `rule:interest-paid` | I89 +$894.6M |
| 676 | New Jersey | state | 2021→2022 | spend: highways | $3.24B | $4.14B | $892.7M (+28%) | `rule:capital-outlay` | F45 +$1.0B; G45 -$169.1M; E45 +$38.2M |
| 677 | Mississippi | state | 2023→2024 | rev: other_revenue | $1.14B | $2.03B | $891.7M (+78%) | `rule:misc-revenue` | U99 +$635.9M; U20 +$207.6M; U50 +$43.6M |
| 678 | Tennessee | state | 2021→2022 | rev: other_revenue | $2.32B | $1.43B | -$891.4M (-38%) | `rule:misc-revenue` | U99 -$788.2M; U20 -$112.6M; U50 +$34.3M |
| 679 | North Dakota | state | 2013→2014 | rev: other_taxes | $3.16B | $4.05B | $888.5M (+28%) | `rule:taxes` | T53 +$835.5M; T13 +$16.3M; T28 +$13.2M |
| 680 | West Virginia | state | 2021→2022 | rev: other_revenue | $1.64B | $756.6M | -$884.2M (-54%) | `rule:interest-earnings` | U20 -$630.1M; U99 -$135.1M; U95 -$126.6M |
| 681 | Nebraska | state | 2020→2021 | spend: other | $1.44B | $2.32B | $881.4M (+61%) | `rule:current-operations` | E89 +$567.3M; M89 +$268.3M; E22 +$22.8M |
| 682 | Alaska | state | 2018→2019 | spend: other | $2.08B | $1.20B | -$880.3M (-42%) | `rule:current-operations` | E89 -$800.2M; F01 +$70.7M; E01 -$64.9M |
| 683 | California | state | 2015→2016 | rev: local_aid | $2.25B | $3.13B | $878.7M (+39%) | `rule:state-local-aid` | D79 +$808.9M; D89 +$46.0M; D21 +$24.5M |
| 684 | Nevada | state+local | 2023→2024 | spend: other | $2.56B | $3.44B | $877.2M (+34%) | `rule:capital-outlay` | F01 +$452.0M; F89 +$168.7M; E89 +$73.1M |
| 685 | Chicago, IL | city | 2022→2023 | rev: federal_aid | $1.93B | $1.06B | -$871.4M (-45%) | `rule:census-imputed` | B89 -$871.4M (imputed) |
| 686 | Kentucky | state+local | 2022→2023 | spend: hospitals | $3.22B | $4.09B | $870.2M (+27%) | `rule:current-operations` | E36 +$843.5M; F36 +$26.8M |
| 687 | Maine | state+local | 2021→2022 | spend: other | $1.12B | $1.99B | $864.6M (+77%) | `rule:pandemic-programs` | E89 +$770.9M; E21 +$64.4M; F89 +$32.5M |
| 688 | Wyoming | state | 2023→2024 | rev: other_revenue | $742.3M | $1.61B | $863.9M (+116%) | `rule:interest-earnings` | U20 +$649.1M; U99 +$259.4M; U41 -$32.8M |
| 689 | Anchorage, AK | city | 2019→2020 | REVENUE TOTAL | $1.49B | $2.35B | $861.5M (+58%) | `finding:anchorage-utility-sale` | U11 +$693.3M; C89 +$159.1M; C42 +$42.8M |
| 690 | Hawaii | state+local | 2021→2022 | rev: other_taxes | $1.73B | $2.59B | $858.8M (+50%) | `rule:taxes` | T19 +$634.6M; T51 +$125.7M; T24 +$49.3M |
| 691 | Arizona | state | 2014→2015 | spend: other | $3.01B | $2.15B | -$856.0M (-28%) | `rule:current-operations` | M30 -$340.1M; E21 -$220.9M; E89 -$120.8M |
| 692 | Georgia | state | 2015→2016 | spend: highways | $1.92B | $2.77B | $853.9M (+45%) | `rule:capital-outlay` | F44 +$630.8M; E44 +$205.0M; M44 +$22.4M |
| 693 | North Carolina | state+local | 2020→2021 | rev: corporate_income_tax | $662.3M | $1.52B | $853.3M (+129%) | `rule:income-taxes` | T41 +$853.3M |
| 694 | North Carolina | state | 2020→2021 | rev: corporate_income_tax | $662.3M | $1.52B | $853.3M (+129%) | `rule:income-taxes` | T41 +$853.3M |
| 695 | West Virginia | state+local | 2021→2022 | spend: k12_education | $3.35B | $4.21B | $852.1M (+25%) | `rule:current-operations` | E12 +$849.2M; F12 +$148.6M; G12 -$145.7M |
| 696 | Oregon | state | 2013→2014 | spend: health | $1.72B | $871.0M | -$851.6M (-49%) | `rule:current-operations` | E32 -$859.4M; M32 +$7.6M; G32 +$207K |
| 697 | Massachusetts | state+local | 2013→2014 | spend: government_administration | $3.31B | $4.16B | $850.8M (+26%) | `rule:current-operations` | E23 +$665.7M; F31 +$151.3M; E25 -$75.5M |
| 698 | Kentucky | state | 2022→2023 | spend: hospitals | $2.87B | $3.72B | $849.7M (+30%) | `rule:current-operations` | E36 +$827.2M; F36 +$21.1M; M36 +$1.4M |
| 699 | Kentucky | state+local | 2023→2024 | rev: corporate_income_tax | $1.49B | $2.34B | $847.5M (+57%) | `finding:pass-through-entity-taxes` | T41 +$847.5M |
| 700 | Washington | state+local | 2022→2023 | rev: individual_income_tax | $0K | $846.8M | $846.8M (new) | `finding:washington-capital-gains-tax` | T40 +$846.8M |
| 701 | Washington | state | 2022→2023 | rev: individual_income_tax | $0K | $846.8M | $846.8M (new) | `finding:washington-capital-gains-tax` | T40 +$846.8M |
| 702 | Wichita, KS | city | 2016→2017 | DEBT | $2.49B | $1.65B | -$842.6M (-34%) | `rule:census-imputed` | 44T -$529.1M (imputed); 49U -$215.9M (imputed); 64V -$97.5M |
| 703 | Connecticut | state | 2020→2021 | spend: other | $2.49B | $3.33B | $841.9M (+34%) | `rule:current-operations` | M30 +$550.0M; M89 +$158.1M; E89 +$102.3M |
| 704 | Alaska | state+local | 2020→2021 | rev: other_revenue | $2.75B | $3.59B | $837.9M (+30%) | `rule:misc-revenue` | U11 +$829.2M; U20 -$332.1M; U99 +$326.0M |
| 705 | Nevada | state+local | 2018→2019 | spend: parks_recreation | $718.7M | $1.55B | $834.6M (+116%) | `rule:capital-outlay` | F61 +$787.4M; G61 +$57.9M; E61 -$10.7M |
| 706 | Colorado | state+local | 2022→2023 | rev: corporate_income_tax | $1.51B | $2.34B | $833.6M (+55%) | `finding:pass-through-entity-taxes` | T41 +$833.6M |
| 707 | Colorado | state | 2022→2023 | rev: corporate_income_tax | $1.51B | $2.34B | $833.6M (+55%) | `finding:pass-through-entity-taxes` | T41 +$833.6M |
| 708 | Milwaukee, WI | city | 2015→2016 | DEBT | $1.22B | $2.05B | $831.2M (+68%) | `rule:conduit-debt` | 44T +$544.6M; 49U +$236.6M; 64V +$50.0M |
| 709 | Missouri | state | 2022→2023 | spend: other | $3.14B | $3.97B | $830.8M (+26%) | `rule:current-operations` | E89 +$557.2M; E21 +$215.2M; M30 +$47.4M |
| 710 | Kentucky | state | 2023→2024 | rev: corporate_income_tax | $1.21B | $2.04B | $830.7M (+69%) | `finding:pass-through-entity-taxes` | T41 +$830.7M |
| 711 | San Francisco, CA | city | 2022→2023 | rev: federal_aid | $1.66B | $831.7M | -$828.3M (-50%) | `rule:federal-relief-2020-2024` | B89 -$828.3M |
| 712 | West Virginia | state+local | 2023→2024 | rev: other_revenue | $1.71B | $2.53B | $827.9M (+49%) | `rule:interest-earnings` | U20 +$717.0M; U99 +$64.8M; U50 +$62.1M |
| 713 | Texas | state | 2019→2020 | spend: health | $3.30B | $4.13B | $826.7M (+25%) | `rule:current-operations` | E32 +$866.2M; M32 -$41.3M; G32 +$1.6M |
| 714 | Los Angeles, CA | city | 2016→2017 | rev: other_revenue | $1.62B | $792.9M | -$822.1M (-51%) | `rule:misc-revenue` | U99 -$487.9M; U20 -$201.3M; U01 -$128.9M |
| 715 | Minnesota | state+local | 2020→2021 | rev: corporate_income_tax | $1.60B | $2.42B | $818.9M (+51%) | `rule:income-taxes` | T41 +$818.9M |
| 716 | Minnesota | state | 2020→2021 | rev: corporate_income_tax | $1.60B | $2.42B | $818.9M (+51%) | `rule:income-taxes` | T41 +$818.9M |
| 717 | West Virginia | state+local | 2021→2022 | rev: other_revenue | $1.87B | $1.05B | -$816.4M (-44%) | `rule:interest-earnings` | U20 -$636.2M; U95 -$126.6M; U99 -$88.4M |
| 718 | Louisiana | state | 2013→2014 | rev: other_revenue | $3.05B | $2.24B | -$812.0M (-27%) | `rule:misc-revenue` | U99 -$963.9M; U50 +$157.0M; U41 -$8.1M |
| 719 | Tennessee | state+local | 2016→2017 | spend: health | $965.1M | $1.77B | $809.4M (+84%) | `rule:current-operations` | E32 +$810.5M; F32 -$9.5M; G32 +$8.4M |
| 720 | Iowa | state+local | 2022→2023 | rev: other_revenue | $2.59B | $3.39B | $808.0M (+31%) | `rule:interest-earnings` | U20 +$469.3M; U99 +$296.6M; U50 +$42.5M |
| 721 | Alaska | state | 2016→2017 | spend: other | $2.11B | $1.31B | -$803.5M (-38%) | `rule:current-operations` | E89 -$659.4M; M89 -$186.9M; F01 +$67.4M |
| 722 | Oregon | state+local | 2013→2014 | spend: health | $2.25B | $1.45B | -$800.8M (-36%) | `rule:current-operations` | E32 -$820.1M; F32 +$20.1M; G32 -$795K |
| 723 | Florida | state | 2021→2022 | spend: government_administration | $2.64B | $3.44B | $799.9M (+30%) | `rule:census-2022-financial-administration` | E23 +$481.5M; E25 +$284.0M; E29 +$31.3M |
| 724 | Los Angeles, CA | city | 2023→2024 | spend: housing_community_development | $1.03B | $1.83B | $798.8M (+77%) | `rule:current-operations` | E50 +$763.0M; F50 +$35.8M |
| 725 | North Dakota | state+local | 2012→2013 | rev: other_taxes | $2.42B | $3.22B | $798.7M (+33%) | `rule:taxes` | T53 +$745.0M; T19 +$13.4M; T28 +$12.3M |
| 726 | Alaska | state+local | 2017→2018 | spend: other | $1.61B | $2.41B | $795.7M (+49%) | `rule:current-operations` | E89 +$729.7M; F89 -$31.7M; E22 +$31.2M |
| 727 | Philadelphia, PA | city | 2023→2024 | spend: health | $2.28B | $3.08B | $793.7M (+35%) | `rule:current-operations` | E32 +$795.8M; F32 -$2.1M |
| 728 | Alaska | state | 2021→2022 | spend: other | $2.29B | $1.49B | -$793.7M (-35%) | `rule:pandemic-programs` | M30 -$403.9M; E89 -$241.4M; G03 -$109.8M |
| 729 | Tennessee | state | 2016→2017 | spend: health | $653.7M | $1.45B | $793.3M (+121%) | `rule:current-operations` | E32 +$783.4M; M32 +$6.0M; G32 +$3.3M |
| 730 | Chicago, IL | city | 2019→2020 | rev: federal_aid | $693.1M | $1.49B | $792.4M (+114%) | `rule:census-imputed` | B89 +$398.8M (imputed); B01 +$393.1M; B50 +$1.7M |
| 731 | Arizona | state | 2014→2015 | spend: hospitals | $854.9M | $64.6M | -$790.3M (-92%) | `rule:current-operations` | E36 -$731.8M; F36 -$58.3M; G36 -$252K |
| 732 | New Mexico | state | 2018→2019 | rev: sales_tax | $2.07B | $2.86B | $790.1M (+38%) | `rule:taxes` | T09 +$790.1M |
| 733 | Michigan | state | 2022→2023 | spend: government_administration | $2.22B | $3.01B | $788.5M (+36%) | `rule:current-operations` | M23 +$584.0M; E23 +$110.2M; M25 +$48.2M |
| 734 | North Dakota | state | 2012→2013 | rev: other_taxes | $2.37B | $3.16B | $787.0M (+33%) | `rule:taxes` | T53 +$744.3M; T28 +$10.6M; T19 +$10.5M |
| 735 | Nashville, TN | city | 2016→2017 | SPENDING TOTAL | $2.66B | $3.44B | $779.9M (+29%) | `rule:interest-paid` | I89 +$547.3M; F12 +$47.6M; E12 +$45.5M |
| 736 | Missouri | state | 2023→2024 | rev: other_revenue | $3.06B | $3.84B | $779.2M (+25%) | `rule:misc-revenue` | U99 +$512.1M; U20 +$308.3M; U50 -$36.8M |
| 737 | Missouri | state | 2020→2021 | rev: other_revenue | $2.90B | $3.68B | $778.7M (+27%) | `rule:misc-revenue` | U99 +$628.7M; U95 +$78.5M; U20 +$68.1M |
| 738 | Oklahoma | state | 2020→2021 | spend: other | $986.3M | $1.76B | $777.7M (+79%) | `rule:current-operations` | M89 +$419.4M; E89 +$266.1M; E22 +$52.7M |
| 739 | Maryland | state | 2020→2021 | spend: other | $2.58B | $3.35B | $777.7M (+30%) | `rule:current-operations` | E89 +$559.0M; E22 +$109.0M; M89 +$80.2M |
| 740 | Alaska | state | 2017→2018 | spend: other | $1.31B | $2.08B | $774.1M (+59%) | `rule:current-operations` | E89 +$749.4M; M89 -$58.3M; E22 +$31.2M |
| 741 | Missouri | state | 2022→2023 | spend: hospitals | $3.09B | $3.87B | $773.7M (+25%) | `rule:current-operations` | E36 +$677.0M; F36 +$96.7M |
| 742 | Oklahoma | state | 2018→2019 | rev: other_taxes | $3.08B | $3.85B | $769.9M (+25%) | `rule:taxes` | T53 +$453.2M; T16 +$107.4M; T13 +$88.5M |
| 743 | Arizona | state+local | 2014→2015 | spend: hospitals | $1.72B | $951.0M | -$767.2M (-45%) | `rule:current-operations` | E36 -$698.5M; F36 -$65.7M; G36 -$2.9M |
| 744 | District of Columbia | state+local | 2021→2022 | spend: other | $1.50B | $2.27B | $766.8M (+51%) | `rule:current-operations` | E89 +$679.0M; F89 +$69.4M; E66 +$20.4M |
| 745 | Georgia | state+local | 2020→2021 | rev: corporate_income_tax | $984.1M | $1.75B | $766.6M (+78%) | `rule:income-taxes` | T41 +$766.6M |
| 746 | Georgia | state | 2020→2021 | rev: corporate_income_tax | $984.1M | $1.75B | $766.6M (+78%) | `rule:income-taxes` | T41 +$766.6M |
| 747 | Alaska | state+local | 2023→2024 | rev: other_taxes | $2.48B | $1.72B | -$765.1M (-31%) | `rule:taxes` | T53 -$782.7M; T19 +$14.3M; T12 +$10.5M |
| 748 | Missouri | state+local | 2023→2024 | rev: corporate_income_tax | $1.03B | $1.80B | $764.9M (+74%) | `finding:pass-through-entity-taxes` | T41 +$764.9M |
| 749 | Alaska | state+local | 2018→2019 | spend: other | $2.41B | $1.65B | -$760.7M (-32%) | `rule:current-operations` | E89 -$752.8M; F01 +$66.7M; E01 -$65.8M |
| 750 | Florida | state | 2023→2024 | spend: natural_resources | $2.17B | $2.93B | $760.6M (+35%) | `rule:current-operations` | E59 +$384.2M; F59 +$292.0M; M59 +$84.5M |
| 751 | Los Angeles, CA | city | 2020→2021 | rev: other_revenue | $1.48B | $725.8M | -$759.1M (-51%) | `rule:interest-earnings` | U20 -$761.3M; U01 +$55.8M; U99 -$43.8M |
| 752 | Georgia | state+local | 2021→2022 | rev: corporate_income_tax | $1.75B | $2.51B | $758.9M (+43%) | `rule:income-taxes` | T41 +$758.9M |
| 753 | Georgia | state | 2021→2022 | rev: corporate_income_tax | $1.75B | $2.51B | $758.9M (+43%) | `rule:income-taxes` | T41 +$758.9M |
| 754 | Alaska | state | 2023→2024 | rev: other_taxes | $2.22B | $1.47B | -$755.0M (-34%) | `rule:taxes` | T53 -$782.1M; T19 +$17.2M; T12 +$10.5M |
| 755 | Colorado | state+local | 2021→2022 | spend: fire | $2.16B | $1.41B | -$751.6M (-35%) | `rule:current-operations` | E24 -$497.8M; G24 -$291.5M; F24 +$37.8M |
| 756 | Kansas | state+local | 2023→2024 | rev: other_revenue | $2.55B | $3.30B | $751.4M (+29%) | `rule:interest-earnings` | U20 +$673.5M; U99 +$59.8M; U40 +$10.7M |
| 757 | Anchorage, AK | city | 2020→2021 | REVENUE TOTAL | $2.35B | $1.60B | -$750.9M (-32%) | `finding:anchorage-utility-sale` | U11 -$691.0M; C21 -$455.3M; C89 +$293.1M |
| 758 | Alaska | state | 2020→2021 | spend: other | $1.54B | $2.29B | $748.2M (+49%) | `rule:pandemic-programs` | M30 +$405.6M; E89 +$244.4M; G03 +$92.6M |
| 759 | Nebraska | state | 2020→2021 | spend: public_welfare | $2.88B | $3.63B | $747.9M (+26%) | `rule:medicaid-welfare` | E74 +$615.0M; E79 +$144.4M; E77 -$10.7M |
| 760 | Iowa | state | 2023→2024 | rev: other_revenue | $2.33B | $3.07B | $745.6M (+32%) | `rule:misc-revenue` | U99 +$533.3M; U20 +$159.7M; U50 +$60.4M |
| 761 | Idaho | state+local | 2023→2024 | rev: individual_income_tax | $2.14B | $2.89B | $743.9M (+35%) | `rule:income-taxes` | T40 +$743.9M |
| 762 | Idaho | state | 2023→2024 | rev: individual_income_tax | $2.14B | $2.89B | $743.7M (+35%) | `rule:income-taxes` | T40 +$743.7M |
| 763 | Missouri | state | 2023→2024 | rev: corporate_income_tax | $911.3M | $1.65B | $741.2M (+81%) | `finding:pass-through-entity-taxes` | T41 +$741.2M |
| 764 | San Francisco, CA | city | 2018→2019 | rev: property_tax | $2.22B | $2.96B | $740.9M (+33%) | `rule:taxes` | T01 +$740.9M |
| 765 | Hawaii | state+local | 2017→2018 | spend: other | $2.03B | $2.77B | $738.5M (+36%) | `rule:current-operations` | E89 +$499.1M; G01 +$133.7M; F87 +$36.6M |
| 766 | Tennessee | state | 2020→2021 | spend: other | $1.83B | $2.57B | $736.7M (+40%) | `rule:current-operations` | E89 +$451.9M; M30 +$173.3M; E22 +$49.9M |
| 767 | West Virginia | state | 2020→2021 | spend: other | $1.11B | $1.85B | $735.8M (+66%) | `rule:current-operations` | M89 +$645.4M; E89 +$43.0M; G89 +$22.0M |
| 768 | San Francisco, CA | city | 2020→2021 | rev: federal_aid | $879.2M | $1.61B | $735.3M (+84%) | `rule:federal-relief-2020-2024` | B89 +$341.8M; B01 +$268.8M; B94 +$109.9M |
| 769 | Chicago, IL | city | 2021→2022 | spend: government_administration | $2.55B | $3.29B | $734.7M (+29%) | `rule:current-operations` | E23 +$700.1M; E29 +$17.3M; E31 +$16.6M |
| 770 | Hawaii | state | 2021→2022 | rev: other_taxes | $1.20B | $1.94B | $732.4M (+61%) | `rule:taxes` | T19 +$518.4M; T51 +$125.7M; T24 +$42.1M |
| 771 | South Carolina | state+local | 2020→2021 | spend: other | $2.68B | $3.41B | $732.2M (+27%) | `rule:current-operations` | E89 +$675.3M; E21 +$87.0M; F01 -$61.8M |
| 772 | Colorado | state | 2020→2021 | spend: other | $2.20B | $2.93B | $731.2M (+33%) | `rule:current-operations` | M30 +$314.2M; M89 +$303.4M; M21 +$114.2M |
| 773 | Louisville, KY | city | 2021→2022 | REVENUE TOTAL | $1.49B | $2.22B | $730.5M (+49%) | `rule:charges` | B89 +$419.3M; A80 +$365.4M; D89 +$132.7M |
| 774 | Indianapolis, IN | city | 2014→2015 | REVENUE TOTAL | $2.60B | $3.33B | $727.6M (+28%) | `rule:unexplained` | A36 +$288.0M; C79 +$183.9M; C50 -$69.2M |
| 775 | Arizona | state | 2016→2017 | spend: other | $2.22B | $2.95B | $726.5M (+33%) | `rule:current-operations` | M30 +$570.8M; E22 +$112.7M; E89 +$60.8M |
| 776 | Indianapolis, IN | city | 2012→2013 | spend: hospitals | $993.7M | $1.72B | $724.2M (+73%) | `rule:capital-outlay` | F36 +$604.2M; G36 +$86.0M; E36 +$34.0M |
| 777 | Detroit, MI | city | 2016→2017 | DEBT | $2.46B | $3.19B | $724.1M (+29%) | `rule:borrowing` | 49U +$913.5M; 64V -$189.4M |
| 778 | Nebraska | state+local | 2020→2021 | spend: other | $1.44B | $2.16B | $722.6M (+50%) | `rule:current-operations` | E89 +$648.6M; G89 +$98.6M; F89 -$31.7M |
| 779 | San Francisco, CA | city | 2018→2019 | spend: other | $2.47B | $3.20B | $721.9M (+29%) | `rule:capital-outlay` | F01 +$651.2M; E01 -$47.3M; M94 +$21.6M |
| 780 | Michigan | state | 2021→2022 | spend: government_administration | $1.50B | $2.22B | $720.8M (+48%) | `rule:census-2022-financial-administration` | E23 +$659.2M; M23 +$21.1M; M25 +$11.4M |
| 781 | West Virginia | state | 2023→2024 | rev: other_revenue | $1.31B | $2.03B | $718.9M (+55%) | `rule:interest-earnings` | U20 +$652.0M; U50 +$61.7M; U99 +$37.6M |
| 782 | Utah | state | 2022→2023 | rev: other_revenue | $1.29B | $2.01B | $716.9M (+56%) | `rule:interest-earnings` | U20 +$611.7M; U99 +$60.3M; U50 +$49.9M |
| 783 | California | state | 2015→2016 | spend: sewerage_solid_waste | $2.15B | $2.87B | $715.0M (+33%) | `rule:current-operations` | M80 +$314.4M; E81 +$283.9M; E80 +$146.2M |
| 784 | San Francisco, CA | city | 2016→2017 | rev: charges_fees | $2.50B | $3.21B | $714.2M (+29%) | `rule:charges` | A36 +$705.3M; A50 -$103.4M; A01 +$64.6M |
| 785 | New Orleans, LA | city | 2014→2015 | DEBT | $1.83B | $2.54B | $711.5M (+39%) | `rule:borrowing` | 49U +$729.7M; 44T -$21.1M; 64V +$3.0M |
| 786 | Salt Lake City, UT | city | 2023→2024 | SPENDING TOTAL | $1.41B | $704.0M | -$709.8M (-50%) | `finding:salt-lake-city-2024-imputed` | F01 -$463.7M; F80 -$118.6M; I89 -$65.5M (imputed) |
| 787 | Colorado | state+local | 2022→2023 | spend: fire | $1.41B | $2.11B | $705.0M (+50%) | `rule:current-operations` | E24 +$514.4M; F24 +$190.6M |
| 788 | Oregon | state+local | 2021→2022 | spend: health | $2.24B | $2.94B | $699.1M (+31%) | `rule:current-operations` | E32 +$701.8M; G32 -$8.6M; F32 +$5.9M |
| 789 | Nebraska | state | 2023→2024 | rev: other_revenue | $1.07B | $1.77B | $698.5M (+65%) | `rule:misc-revenue` | U99 +$556.6M; U20 +$93.6M; U50 +$44.8M |
| 790 | California | state | 2021→2022 | spend: parks_recreation | $1.26B | $1.95B | $698.2M (+56%) | `rule:current-operations` | E61 +$703.7M; F61 -$172.7M; M61 +$167.1M |
| 791 | Texas | state | 2023→2024 | spend: housing_community_development | $820.6M | $124.0M | -$696.6M (-85%) | `rule:pandemic-programs` | E50 -$686.4M; M50 -$10.3M |
| 792 | Iowa | state+local | 2023→2024 | rev: corporate_income_tax | $838.1M | $1.53B | $695.0M (+83%) | `finding:pass-through-entity-taxes` | T41 +$695.0M |
| 793 | Iowa | state | 2023→2024 | rev: corporate_income_tax | $838.1M | $1.53B | $695.0M (+83%) | `finding:pass-through-entity-taxes` | T41 +$695.0M |
| 794 | Kansas | state+local | 2022→2023 | rev: corporate_income_tax | $868.3M | $1.56B | $693.3M (+80%) | `finding:pass-through-entity-taxes` | T41 +$693.3M |
| 795 | Kansas | state | 2022→2023 | rev: corporate_income_tax | $868.3M | $1.56B | $693.3M (+80%) | `finding:pass-through-entity-taxes` | T41 +$693.3M |
| 796 | Hawaii | state | 2022→2023 | spend: government_administration | $1.30B | $602.5M | -$693.2M (-53%) | `rule:pandemic-programs` | E23 -$706.5M; E25 +$18.7M; F23 -$5.6M |
| 797 | Anchorage, AK | city | 2019→2020 | rev: other_revenue | $94.0M | $785.6M | $691.5M (+735%) | `finding:anchorage-utility-sale` | U11 +$693.3M; U20 -$6.5M; U01 +$3.0M |
| 798 | New Mexico | state+local | 2020→2021 | spend: other | $1.43B | $2.12B | $691.2M (+48%) | `rule:current-operations` | E89 +$557.8M; G89 +$89.7M; E21 +$39.9M |
| 799 | Jacksonville, FL | city | 2020→2021 | SPENDING TOTAL | $2.30B | $2.99B | $690.7M (+30%) | `rule:census-2022-financial-administration` | E23 +$527.6M; E59 +$98.8M; F89 +$73.0M |
| 800 | Houston, TX | city | 2023→2024 | spend: fire | $508.4M | $1.20B | $689.6M (+136%) | `finding:houston-2024-fire` | E24 +$692.5M; F24 -$2.8M |
| 801 | Idaho | state+local | 2021→2022 | rev: corporate_income_tax | $351.5M | $1.04B | $689.5M (+196%) | `finding:pass-through-entity-taxes` | T41 +$689.5M |
| 802 | Idaho | state | 2021→2022 | rev: corporate_income_tax | $351.5M | $1.04B | $689.5M (+196%) | `finding:pass-through-entity-taxes` | T41 +$689.5M |
| 803 | Florida | state+local | 2018→2019 | rev: corporate_income_tax | $2.43B | $3.11B | $687.8M (+28%) | `rule:income-taxes` | T41 +$687.8M |
| 804 | Florida | state | 2018→2019 | rev: corporate_income_tax | $2.43B | $3.11B | $687.8M (+28%) | `rule:income-taxes` | T41 +$687.8M |
| 805 | Memphis, TN | city | 2013→2014 | rev: state_aid | $803.7M | $116.6M | -$687.0M (-85%) | `finding:memphis-schools` | C21 -$688.4M; C89 +$3.9M; C30 -$2.1M |
| 806 | Delaware | state | 2020→2021 | spend: other | $723.2M | $1.41B | $685.2M (+95%) | `rule:pandemic-programs` | E89 +$278.9M; M89 +$215.7M; E22 +$161.2M |
| 807 | Nebraska | state+local | 2020→2021 | rev: individual_income_tax | $2.45B | $3.13B | $685.0M (+28%) | `rule:income-taxes` | T40 +$685.0M |
| 808 | Nebraska | state | 2020→2021 | rev: individual_income_tax | $2.45B | $3.13B | $685.0M (+28%) | `rule:income-taxes` | T40 +$685.0M |
| 809 | Michigan | state+local | 2020→2021 | rev: corporate_income_tax | $812.8M | $1.50B | $683.7M (+84%) | `rule:income-taxes` | T41 +$683.7M |
| 810 | Michigan | state | 2020→2021 | rev: corporate_income_tax | $812.8M | $1.50B | $683.7M (+84%) | `rule:income-taxes` | T41 +$683.7M |
| 811 | Tennessee | state | 2022→2023 | spend: government_administration | $1.63B | $2.31B | $682.3M (+42%) | `rule:current-operations` | E31 +$501.2M; E23 +$90.9M; F31 +$53.8M |
| 812 | South Carolina | state+local | 2023→2024 | spend: highways | $2.70B | $3.38B | $681.9M (+25%) | `rule:capital-outlay` | F44 +$459.7M; E44 +$222.2M; E45 -$3K |
| 813 | Anchorage, AK | city | 2020→2021 | rev: other_revenue | $785.6M | $105.6M | -$680.0M (-87%) | `finding:anchorage-utility-sale` | U11 -$691.0M; U20 +$11.9M; U01 -$2.9M |
| 814 | Illinois | state+local | 2020→2021 | spend: health | $2.26B | $2.93B | $675.3M (+30%) | `rule:current-operations` | E32 +$676.3M; G32 -$930K; F32 -$151K |
| 815 | Indiana | state | 2021→2022 | spend: interest_on_debt | $955.6M | $280.9M | -$674.7M (-71%) | `rule:interest-paid` | I89 -$674.7M |
| 816 | Charleston, SC | city | 2020→2021 | DEBT | $741.4M | $1.42B | $674.3M (+91%) | `rule:census-imputed` | 49U +$600.8M (imputed); 64V +$73.5M |
| 817 | Florida | state | 2022→2023 | spend: housing_community_development | $737.9M | $1.41B | $672.6M (+91%) | `rule:current-operations` | M50 +$743.9M; E50 -$71.3M; F50 -$1K |
| 818 | Hawaii | state | 2017→2018 | spend: other | $1.94B | $2.62B | $672.6M (+35%) | `rule:current-operations` | E89 +$451.8M; G01 +$133.7M; F87 +$36.6M |
| 819 | Washington | state | 2017→2018 | rev: property_tax | $2.10B | $2.77B | $672.0M (+32%) | `rule:taxes` | T01 +$672.0M |
| 820 | Kansas | state | 2020→2021 | spend: other | $647.7M | $1.32B | $671.8M (+104%) | `rule:current-operations` | M89 +$455.1M; E89 +$145.4M; E22 +$77.7M |
| 821 | District of Columbia | state+local | 2020→2021 | spend: health | $664.8M | $1.34B | $670.6M (+101%) | `rule:pandemic-programs` | E32 +$621.1M; F32 +$49.8M; G32 -$290K |
| 822 | Chicago, IL | city | 2022→2023 | rev: other_revenue | $2.16B | $1.50B | -$668.0M (-31%) | `rule:misc-revenue` | U01 -$983.3M; U20 +$329.4M (imputed); U30 +$50.9M |
| 823 | Hawaii | state+local | 2022→2023 | spend: government_administration | $1.84B | $1.17B | -$665.3M (-36%) | `rule:pandemic-programs` | E23 -$699.7M; F29 +$24.4M; E25 +$20.4M |
| 824 | Illinois | state | 2021→2022 | spend: government_administration | $2.27B | $2.93B | $664.1M (+29%) | `rule:census-2022-financial-administration` | E23 +$570.0M; G31 -$165.1M; F31 +$90.6M |
| 825 | Hawaii | state+local | 2013→2014 | spend: government_administration | $1.63B | $968.5M | -$663.9M (-41%) | `rule:current-operations` | E23 -$733.3M; E25 +$37.5M; F31 -$10.6M |
| 826 | Missouri | state | 2022→2023 | rev: other_revenue | $2.39B | $3.06B | $662.5M (+28%) | `rule:misc-revenue` | U20 +$329.0M; U99 +$267.4M; U50 +$49.4M |
| 827 | Salt Lake City, UT | city | 2018→2019 | DEBT | $1.64B | $2.30B | $662.0M (+40%) | `rule:borrowing` | 49U +$662.0M |
| 828 | Hawaii | state | 2013→2014 | spend: government_administration | $1.32B | $660.6M | -$661.2M (-50%) | `rule:current-operations` | E23 -$729.6M; E25 +$33.5M; E31 +$8.7M |
| 829 | Vermont | state+local | 2021→2022 | spend: k12_education | $1.90B | $2.56B | $657.4M (+35%) | `rule:current-operations` | E12 +$662.1M; G12 -$28.5M; F12 +$23.7M |
| 830 | San Francisco, CA | city | 2016→2017 | rev: other_taxes | $1.10B | $1.76B | $656.9M (+60%) | `rule:taxes` | T28 +$516.0M; T51 +$141.5M; T19 -$19.1M |
| 831 | West Virginia | state+local | 2022→2023 | rev: other_revenue | $1.05B | $1.71B | $654.6M (+62%) | `rule:interest-earnings` | U20 +$383.0M; U95 +$189.6M; U50 +$49.1M |
| 832 | Mississippi | state+local | 2020→2021 | rev: individual_income_tax | $1.86B | $2.52B | $654.4M (+35%) | `rule:income-taxes` | T40 +$654.4M |
| 833 | Mississippi | state | 2020→2021 | rev: individual_income_tax | $1.86B | $2.52B | $654.4M (+35%) | `rule:income-taxes` | T40 +$654.4M |
| 834 | Hawaii | state+local | 2016→2017 | rev: other_revenue | $1.43B | $2.08B | $654.0M (+46%) | `rule:misc-revenue` | U99 +$570.1M; U20 +$69.1M; U01 +$7.0M |
| 835 | Tucson, AZ | city | 2021→2022 | DEBT | $249.5M | $903.0M | $653.5M (+262%) | `rule:census-imputed` | 49U +$653.5M (imputed) |
| 836 | Kentucky | state | 2022→2023 | rev: other_revenue | $1.74B | $2.39B | $650.3M (+37%) | `rule:interest-earnings` | U20 +$406.8M; U99 +$152.9M; U50 +$46.9M |
| 837 | Washington | state+local | 2023→2024 | spend: parks_recreation | $1.85B | $2.49B | $649.4M (+35%) | `rule:capital-outlay` | F61 +$486.0M; E61 +$163.5M |
| 838 | Illinois | state+local | 2021→2022 | spend: housing_community_development | $2.57B | $3.22B | $649.3M (+25%) | `rule:current-operations` | E50 +$740.4M; G50 -$99.4M; F50 +$8.4M |
| 839 | South Carolina | state+local | 2022→2023 | spend: health | $2.05B | $1.40B | -$649.2M (-32%) | `rule:pandemic-programs` | E32 -$651.2M; F32 +$2.0M |
| 840 | Missouri | state | 2019→2020 | spend: other | $1.67B | $2.32B | $647.5M (+39%) | `rule:current-operations` | M89 +$538.1M; E89 +$49.9M; F89 +$12.9M |
| 841 | Sacramento, CA | city | 2016→2017 | DEBT | $1.64B | $2.28B | $646.9M (+40%) | `rule:borrowing` | 49U +$660.3M; 44T -$13.4M (imputed) |
| 842 | Alaska | state+local | 2016→2017 | spend: other | $2.26B | $1.61B | -$646.4M (-29%) | `rule:current-operations` | E89 -$676.3M; F01 +$63.5M; G89 +$33.3M |
| 843 | Atlanta, GA | city | 2023→2024 | SPENDING TOTAL | $1.55B | $2.19B | $643.8M (+42%) | `finding:atlanta-2024-interest` | I89 +$271.5M; E23 +$100.3M; E61 +$59.2M |
| 844 | San Francisco, CA | city | 2014→2015 | rev: local_aid | $459.5M | $1.10B | $643.3M (+140%) | `rule:state-local-aid` | D42 +$545.1M; D94 +$56.4M; D89 +$41.8M |
| 845 | Connecticut | state | 2022→2023 | rev: local_aid | $663.4M | $20.2M | -$643.1M (-97%) | `rule:state-local-aid` | D89 -$644.0M; D21 +$933K |
| 846 | Arizona | state | 2022→2023 | rev: corporate_income_tax | $1.16B | $1.81B | $642.9M (+55%) | `finding:pass-through-entity-taxes` | T41 +$642.9M |
| 847 | Colorado | state | 2014→2015 | spend: health | $1.08B | $435.8M | -$642.8M (-60%) | `rule:current-operations` | E32 -$637.6M; M32 -$8.7M; G32 +$3.7M |
| 848 | District of Columbia | state+local | 2019→2020 | spend: other | $965.8M | $1.61B | $642.4M (+67%) | `rule:current-operations` | E89 +$627.6M; G89 +$21.7M; E22 -$5.3M |
| 849 | Missouri | state+local | 2021→2022 | spend: interest_on_debt | $1.77B | $1.13B | -$641.5M (-36%) | `rule:interest-paid` | I89 -$641.5M |
| 850 | Arizona | state+local | 2022→2023 | rev: corporate_income_tax | $1.18B | $1.82B | $640.1M (+54%) | `finding:pass-through-entity-taxes` | T41 +$640.1M |
| 851 | Michigan | state | 2017→2018 | spend: health | $1.81B | $2.45B | $635.5M (+35%) | `rule:current-operations` | M32 +$422.6M; E32 +$208.8M; F32 +$3.4M |
| 852 | Illinois | state | 2022→2023 | spend: health | $2.40B | $1.77B | -$634.1M (-26%) | `rule:pandemic-programs` | E32 -$575.2M; M32 -$52.2M; F32 -$6.7M |
| 853 | Louisiana | state | 2016→2017 | rev: other_revenue | $2.40B | $1.76B | -$632.4M (-26%) | `rule:misc-revenue` | U40 -$264.7M; U99 -$211.5M; U50 -$100.4M |
| 854 | Texas | state | 2012→2013 | rev: local_aid | $2.49B | $1.85B | -$632.4M (-25%) | `rule:state-local-aid` | D21 -$635.3M; D42 +$2.3M; D89 +$316K |
| 855 | Tennessee | state+local | 2021→2022 | spend: interest_on_debt | $1.64B | $1.01B | -$632.0M (-39%) | `rule:interest-paid` | I89 -$632.0M |
| 856 | Denver, CO | city | 2018→2019 | spend: other | $1.11B | $1.74B | $631.4M (+57%) | `rule:capital-outlay` | F01 +$300.6M; G89 +$160.8M; E01 +$104.5M |
| 857 | Alabama | state | 2019→2020 | spend: other | $2.35B | $2.98B | $630.1M (+27%) | `rule:current-operations` | M89 +$270.4M; E89 +$251.5M; M21 +$62.8M |
| 858 | Nashville, TN | city | 2021→2022 | spend: interest_on_debt | $805.2M | $175.8M | -$629.4M (-78%) | `rule:interest-paid` | I89 -$629.4M |
| 859 | Indiana | state+local | 2020→2021 | rev: corporate_income_tax | $756.9M | $1.39B | $628.3M (+83%) | `rule:income-taxes` | T41 +$628.3M |
| 860 | Indiana | state | 2020→2021 | rev: corporate_income_tax | $756.9M | $1.39B | $628.3M (+83%) | `rule:income-taxes` | T41 +$628.3M |
| 861 | New Mexico | state | 2014→2015 | spend: other | $1.93B | $2.55B | $627.1M (+33%) | `rule:current-operations` | E89 +$469.1M; M30 +$126.1M; F89 +$19.5M |
| 862 | Massachusetts | state | 2022→2023 | spend: housing_community_development | $1.97B | $2.59B | $626.9M (+32%) | `rule:current-operations` | E50 +$331.7M; M50 +$296.4M; F50 -$1.2M |
| 863 | Washington | state+local | 2019→2020 | spend: housing_community_development | $1.47B | $2.10B | $626.8M (+43%) | `rule:capital-outlay` | G50 +$496.2M; E50 +$130.7M; F50 -$205K |
| 864 | Colorado | state+local | 2014→2015 | spend: health | $1.37B | $741.2M | -$623.9M (-46%) | `rule:current-operations` | E32 -$626.6M; G32 +$2.9M; F32 -$231K |
| 865 | Indianapolis, IN | city | 2021→2022 | spend: hospitals | $1.50B | $2.12B | $623.4M (+42%) | `rule:census-imputed` | E36 +$606.5M (imputed); F36 +$16.9M (imputed) |
| 866 | San Francisco, CA | city | 2020→2021 | rev: other_taxes | $1.80B | $2.42B | $620.8M (+34%) | `rule:taxes` | T28 +$982.6M; T19 -$333.3M; T29 -$23.9M |
| 867 | Alaska | state | 2013→2014 | spend: other | $2.41B | $3.03B | $620.5M (+26%) | `rule:current-operations` | E89 +$666.9M; M66 +$91.5M; M89 -$53.5M |
| 868 | West Virginia | state+local | 2021→2022 | rev: other_taxes | $2.29B | $2.90B | $619.3M (+27%) | `rule:taxes` | T53 +$494.5M; T19 +$89.5M; T13 +$20.1M |
| 869 | Oregon | state | 2021→2022 | spend: health | $1.61B | $2.23B | $617.7M (+38%) | `rule:pandemic-programs` | E32 +$687.4M; M32 -$69.0M; G32 -$1.9M |
| 870 | Texas | state+local | 2017→2018 | spend: housing_community_development | $2.05B | $2.66B | $617.4M (+30%) | `rule:current-operations` | E50 +$488.1M; G50 +$93.6M; F50 +$35.7M |
| 871 | Nevada | state+local | 2021→2022 | spend: other | $1.88B | $2.50B | $613.4M (+33%) | `rule:current-operations` | E89 +$424.4M; F01 +$102.9M; E22 +$40.2M |
| 872 | Louisiana | state | 2014→2015 | rev: other_revenue | $2.24B | $2.85B | $613.1M (+27%) | `rule:misc-revenue` | U99 +$1.0B; U41 -$241.2M; U20 -$88.4M |
| 873 | Minnesota | state | 2019→2020 | spend: health | $757.8M | $1.37B | $612.9M (+81%) | `rule:pandemic-programs` | E32 +$550.9M; M32 +$60.1M; G32 +$1.0M |
| 874 | Michigan | state+local | 2021→2022 | spend: housing_community_development | $1.30B | $1.91B | $611.8M (+47%) | `rule:pandemic-programs` | E50 +$606.0M; F50 +$13.8M; G50 -$8.0M |
| 875 | West Virginia | state+local | 2020→2021 | rev: other_revenue | $1.26B | $1.87B | $610.7M (+49%) | `rule:interest-earnings` | U20 +$385.8M; U99 +$138.9M; U95 +$98.8M |
| 876 | West Virginia | state | 2020→2021 | rev: other_revenue | $1.03B | $1.64B | $609.5M (+59%) | `rule:interest-earnings` | U20 +$400.2M; U99 +$131.8M; U95 +$98.8M |
| 877 | Missouri | state | 2021→2022 | spend: interest_on_debt | $867.7M | $258.5M | -$609.2M (-70%) | `rule:interest-paid` | I89 -$609.2M |
| 878 | Colorado | state+local | 2020→2021 | spend: health | $950.6M | $1.56B | $606.8M (+64%) | `rule:current-operations` | E32 +$520.3M; G32 +$74.0M; F32 +$12.6M |
| 879 | North Dakota | state | 2017→2018 | rev: other_taxes | $2.21B | $2.81B | $604.8M (+27%) | `rule:taxes` | T53 +$598.6M; T13 +$6.9M; T28 +$4.4M |
| 880 | California | state | 2023→2024 | spend: parks_recreation | $1.67B | $1.06B | -$604.1M (-36%) | `rule:current-operations` | M61 -$533.6M; E61 -$58.0M; F61 -$12.6M |
| 881 | North Dakota | state+local | 2017→2018 | rev: other_taxes | $2.26B | $2.87B | $602.8M (+27%) | `rule:taxes` | T53 +$599.6M; T13 +$6.9M; T15 +$4.9M |
| 882 | Illinois | state | 2020→2021 | spend: housing_community_development | $170.8M | $773.4M | $602.6M (+353%) | `rule:pandemic-programs` | E50 +$379.2M; M50 +$223.3M |
| 883 | Wisconsin | state+local | 2023→2024 | spend: housing_community_development | $362.3M | $964.4M | $602.2M (+166%) | `rule:current-operations` | E50 +$554.9M; F50 +$47.3M |
| 884 | Louisiana | state+local | 2021→2022 | spend: police | $1.69B | $2.29B | $600.9M (+35%) | `rule:current-operations` | E62 +$547.2M; F62 +$87.5M; G62 -$33.8M |
| 885 | Utah | state+local | 2012→2013 | spend: highways | $2.17B | $1.58B | -$595.6M (-27%) | `rule:capital-outlay` | F44 -$527.7M; E44 -$49.8M; G44 -$18.1M |
| 886 | Illinois | state+local | 2017→2018 | spend: corrections | $2.11B | $2.71B | $594.9M (+28%) | `rule:current-operations` | E04 +$541.8M; E05 +$26.7M; F04 +$26.3M |
| 887 | Louisiana | state | 2023→2024 | spend: highways | $2.06B | $2.66B | $594.0M (+29%) | `rule:capital-outlay` | F44 +$533.2M; M44 +$31.4M; E44 +$26.6M |
| 888 | West Virginia | state | 2021→2022 | rev: other_taxes | $1.93B | $2.52B | $590.0M (+31%) | `rule:taxes` | T53 +$494.5M; T19 +$82.6M; T13 +$20.1M |
| 889 | Colorado | state+local | 2018→2019 | spend: fire | $1.03B | $1.61B | $589.4M (+57%) | `rule:current-operations` | E24 +$551.6M; G24 +$24.0M; F24 +$13.8M |
| 890 | Nashville, TN | city | 2023→2024 | rev: property_tax | $1.68B | $1.09B | -$588.9M (-35%) | `finding:nashville-2024-property-tax` | T01 -$588.9M |
| 891 | Vermont | state+local | 2020→2021 | spend: other | $408.6M | $997.3M | $588.6M (+144%) | `rule:current-operations` | E89 +$543.0M; E66 +$18.8M; E21 +$15.9M |
| 892 | Indiana | state+local | 2021→2022 | spend: interest_on_debt | $1.88B | $1.29B | -$588.3M (-31%) | `rule:interest-paid` | I89 -$588.3M |
| 893 | Oregon | state+local | 2013→2014 | spend: hospitals | $1.83B | $2.42B | $586.9M (+32%) | `rule:current-operations` | E36 +$527.6M; G36 +$40.3M; F36 +$19.0M |
| 894 | Georgia | state | 2013→2014 | rev: property_tax | $201.8M | $788.4M | $586.5M (+291%) | `rule:taxes` | T01 +$586.5M |
| 895 | Nevada | state | 2023→2024 | rev: other_revenue | $1.02B | $1.61B | $586.4M (+57%) | `rule:interest-earnings` | U20 +$550.7M; U50 +$23.6M; U99 +$22.1M |
| 896 | Hawaii | state | 2021→2022 | spend: government_administration | $710.5M | $1.30B | $585.2M (+82%) | `rule:pandemic-programs` | E23 +$581.6M; G31 -$28.1M; F31 +$26.9M |
| 897 | Boston, MA | city | 2021→2022 | spend: other | $912.1M | $1.50B | $585.1M (+64%) | `rule:current-operations` | E89 +$420.8M; L89 +$337.5M; L91 -$95.5M |
| 898 | Oregon | state | 2013→2014 | spend: hospitals | $1.54B | $2.12B | $584.5M (+38%) | `rule:current-operations` | E36 +$513.1M; F36 +$38.0M; G36 +$33.4M |
| 899 | Kansas | state+local | 2022→2023 | spend: highways | $2.16B | $2.74B | $582.7M (+27%) | `rule:capital-outlay` | F44 +$500.2M; E44 +$77.2M; E45 +$5.0M |
| 900 | San Francisco, CA | city | 2023→2024 | rev: other_revenue | $915.0M | $1.50B | $581.9M (+64%) | `rule:misc-revenue` | U20 +$247.3M; U99 +$195.2M; U30 +$78.5M |
| 901 | South Carolina | state | 2022→2023 | spend: health | $1.78B | $1.20B | -$581.7M (-33%) | `rule:pandemic-programs` | E32 -$641.3M; M32 +$55.2M; F32 +$4.4M |
| 902 | Colorado | state+local | 2020→2021 | rev: corporate_income_tax | $696.6M | $1.28B | $581.4M (+83%) | `rule:income-taxes` | T41 +$581.4M |
| 903 | Colorado | state | 2020→2021 | rev: corporate_income_tax | $696.6M | $1.28B | $581.4M (+83%) | `rule:income-taxes` | T41 +$581.4M |
| 904 | Kansas | state | 2014→2015 | rev: property_tax | $81.3M | $658.8M | $577.5M (+711%) | `rule:taxes` | T01 +$577.5M |
| 905 | San Francisco, CA | city | 2016→2017 | spend: other | $1.55B | $2.13B | $577.4M (+37%) | `rule:capital-outlay` | F01 +$401.3M; E01 +$162.5M; F89 +$103.2M |
| 906 | Illinois | state | 2017→2018 | spend: corrections | $1.38B | $1.96B | $577.1M (+42%) | `rule:current-operations` | E04 +$565.8M; F04 +$9.9M; G04 +$1.5M |
| 907 | Tennessee | state | 2023→2024 | rev: other_revenue | $1.78B | $2.36B | $577.1M (+32%) | `rule:interest-earnings` | U20 +$418.4M; U99 +$129.3M; U50 +$34.7M |
| 908 | Indianapolis, IN | city | 2013→2014 | spend: hospitals | $1.72B | $1.14B | -$575.3M (-33%) | `rule:capital-outlay` | F36 -$615.1M; E36 +$65.9M; G36 -$26.1M |
| 909 | Vermont | state | 2020→2021 | spend: other | $305.2M | $880.2M | $575.0M (+188%) | `rule:current-operations` | E89 +$536.5M; E66 +$18.7M; E21 +$15.9M |
| 910 | New York City, NY | city | 2013→2014 | rev: local_aid | $286.7M | $861.4M | $574.7M (+200%) | `rule:state-local-aid` | D21 +$577.3M; D89 -$2.7M |
| 911 | Illinois | state | 2020→2021 | spend: health | $1.45B | $2.02B | $573.0M (+40%) | `rule:current-operations` | E32 +$488.9M; M32 +$85.8M; G32 -$1.7M |
| 912 | Wisconsin | state+local | 2021→2022 | spend: health | $2.01B | $2.58B | $572.8M (+29%) | `rule:current-operations` | E32 +$561.3M; F32 +$14.3M; G32 -$2.8M |
| 913 | Colorado | state | 2020→2021 | spend: health | $603.7M | $1.18B | $572.8M (+95%) | `rule:current-operations` | E32 +$433.9M; M32 +$71.9M; G32 +$67.6M |
| 914 | Virginia | state+local | 2020→2021 | spend: housing_community_development | $996.8M | $1.57B | $572.2M (+57%) | `rule:current-operations` | E50 +$569.9M; F50 +$1.4M; G50 +$888K |
| 915 | Virginia | state | 2021→2022 | spend: government_administration | $2.17B | $2.74B | $570.4M (+26%) | `rule:current-operations` | M25 +$230.2M; E23 +$164.0M; M23 +$116.8M |
| 916 | Virginia | state | 2020→2021 | rev: local_aid | $935.1M | $1.51B | $570.0M (+61%) | `rule:state-local-aid` | D46 +$573.4M; D42 -$2.9M; D89 -$1.9M |
| 917 | Oklahoma | state+local | 2021→2022 | spend: health | $1.52B | $954.9M | -$568.8M (-37%) | `rule:pandemic-programs` | E32 -$531.7M; G32 -$54.3M; F32 +$17.2M |
| 918 | Rhode Island | state+local | 2022→2023 | rev: other_taxes | $1.19B | $1.76B | $565.3M (+48%) | `rule:taxes` | T11 +$386.4M; T19 +$136.2M; T50 +$32.9M |
| 919 | North Carolina | state+local | 2023→2024 | spend: parks_recreation | $1.65B | $2.22B | $565.1M (+34%) | `rule:capital-outlay` | F61 +$308.2M; E61 +$256.9M |
| 920 | Oklahoma | state+local | 2020→2021 | spend: other | $1.60B | $2.16B | $564.8M (+35%) | `rule:current-operations` | E89 +$360.2M; F89 +$130.9M; E22 +$52.7M |
| 921 | Rhode Island | state | 2022→2023 | rev: other_taxes | $1.10B | $1.67B | $563.8M (+51%) | `rule:taxes` | T11 +$386.4M; T19 +$132.3M; T50 +$32.9M |
| 922 | Kentucky | state | 2022→2023 | spend: other | $1.99B | $2.55B | $561.4M (+28%) | `rule:pandemic-programs` | E89 +$691.7M; M89 -$255.7M; F89 +$98.8M |
| 923 | Pennsylvania | state | 2020→2021 | spend: police | $1.25B | $1.81B | $561.0M (+45%) | `rule:current-operations` | E62 +$568.8M; F62 -$21.2M; M62 +$7.2M |
| 924 | New Mexico | state | 2017→2018 | rev: other_revenue | $2.08B | $2.64B | $560.3M (+27%) | `rule:misc-revenue` | U41 +$260.5M; U99 +$206.5M; U40 +$62.4M |
| 925 | Los Angeles, CA | city | 2018→2019 | rev: other_revenue | $743.6M | $1.30B | $558.1M (+75%) | `rule:interest-earnings` | U20 +$346.7M; U99 +$206.3M; U40 +$3.1M |
| 926 | Massachusetts | state+local | 2014→2015 | spend: hospitals | $1.02B | $1.58B | $556.6M (+55%) | `rule:current-operations` | E36 +$480.0M; F36 +$61.2M; G36 +$15.4M |
| 927 | West Virginia | state | 2022→2023 | rev: other_revenue | $756.6M | $1.31B | $556.6M (+74%) | `rule:interest-earnings` | U20 +$320.0M; U95 +$189.6M; U50 +$38.3M |
| 928 | Raleigh, NC | city | 2014→2015 | DEBT | $986.1M | $1.54B | $556.3M (+56%) | `rule:borrowing` | 49U +$556.3M |
| 929 | Maryland | state | 2020→2021 | spend: housing_community_development | $497.7M | $1.05B | $556.3M (+112%) | `rule:current-operations` | E50 +$548.7M; M50 +$7.5M; G50 +$105K |
| 930 | District of Columbia | state+local | 2022→2023 | spend: government_administration | $1.64B | $1.08B | -$555.4M (-34%) | `rule:pandemic-programs` | E23 -$537.1M; F29 +$102.0M; E29 -$55.0M |
| 931 | Sacramento, CA | city | 2020→2021 | SPENDING TOTAL | $1.18B | $1.74B | $554.3M (+47%) | `rule:capital-outlay` | F89 +$181.7M; E50 +$116.1M; E89 +$88.4M |
| 932 | Mississippi | state | 2020→2021 | spend: other | $2.17B | $2.72B | $551.8M (+25%) | `rule:current-operations` | M89 +$359.7M; M30 +$128.0M; E89 +$103.1M |
| 933 | Montana | state+local | 2020→2021 | rev: individual_income_tax | $1.34B | $1.89B | $550.7M (+41%) | `rule:income-taxes` | T40 +$550.7M |
| 934 | Montana | state | 2020→2021 | rev: individual_income_tax | $1.34B | $1.89B | $550.7M (+41%) | `rule:income-taxes` | T40 +$550.7M |
| 935 | Hawaii | state+local | 2021→2022 | spend: government_administration | $1.29B | $1.84B | $550.0M (+43%) | `rule:pandemic-programs` | E23 +$574.4M; E29 -$35.8M; G31 -$29.8M |
| 936 | Hawaii | state+local | 2013→2014 | spend: public_welfare | $2.18B | $2.73B | $549.9M (+25%) | `rule:medicaid-welfare` | E74 +$498.9M; E79 +$49.6M; F79 +$1.4M |
| 937 | Hawaii | state | 2013→2014 | spend: public_welfare | $2.11B | $2.66B | $548.5M (+26%) | `rule:medicaid-welfare` | E74 +$498.9M; E79 +$48.7M; F79 +$1.4M |
| 938 | North Carolina | state+local | 2021→2022 | spend: sewerage_solid_waste | $2.13B | $2.68B | $548.5M (+26%) | `rule:capital-outlay` | F80 +$443.7M; E80 +$131.9M; G81 -$57.3M |
| 939 | Wyoming | state+local | 2020→2021 | rev: other_revenue | $1.00B | $1.55B | $547.4M (+55%) | `rule:interest-earnings` | U20 +$471.4M; U11 +$83.5M; U41 -$66.5M |
| 940 | Nashville, TN | city | 2016→2017 | spend: interest_on_debt | $149.3M | $696.6M | $547.3M (+367%) | `rule:interest-paid` | I89 +$547.3M |
| 941 | Michigan | state | 2017→2018 | spend: government_administration | $1.09B | $1.63B | $547.0M (+50%) | `rule:current-operations` | E23 +$380.5M; M25 +$141.8M; E25 +$47.2M |
| 942 | Connecticut | state+local | 2020→2021 | rev: corporate_income_tax | $2.06B | $2.61B | $544.8M (+26%) | `rule:income-taxes` | T41 +$544.8M |
| 943 | Connecticut | state | 2020→2021 | rev: corporate_income_tax | $2.06B | $2.61B | $544.8M (+26%) | `rule:income-taxes` | T41 +$544.8M |
| 944 | Alabama | state | 2015→2016 | rev: other_revenue | $1.69B | $1.14B | -$544.6M (-32%) | `rule:misc-revenue` | U99 -$235.9M; U50 -$198.2M; U20 -$102.8M |
| 945 | Idaho | state+local | 2020→2021 | rev: individual_income_tax | $1.91B | $2.46B | $544.5M (+28%) | `rule:income-taxes` | T40 +$544.5M |
| 946 | Idaho | state | 2020→2021 | rev: individual_income_tax | $1.91B | $2.46B | $544.5M (+28%) | `rule:income-taxes` | T40 +$544.5M |
| 947 | Utah | state | 2012→2013 | spend: highways | $1.74B | $1.20B | -$543.2M (-31%) | `rule:capital-outlay` | F44 -$523.5M; G44 -$15.7M; E44 -$8.6M |
| 948 | San Francisco, CA | city | 2020→2021 | rev: other_revenue | $1.06B | $516.9M | -$540.4M (-51%) | `rule:interest-earnings` | U20 -$288.9M; U99 -$204.9M; U11 -$61.3M |
| 949 | Nashville, TN | city | 2016→2017 | rev: other_revenue | $124.1M | $664.1M | $540.0M (+435%) | `rule:interest-earnings` | U20 +$546.6M; U99 -$4.7M; U40 -$2.1M |
| 950 | Colorado | state+local | 2023→2024 | spend: fire | $2.11B | $1.58B | -$539.3M (-25%) | `rule:current-operations` | E24 -$357.6M; F24 -$181.7M |
| 951 | Hawaii | state | 2016→2017 | rev: other_revenue | $1.27B | $1.81B | $539.2M (+43%) | `rule:misc-revenue` | U99 +$468.4M; U20 +$63.3M; U30 +$3.2M |
| 952 | Michigan | state | 2021→2022 | spend: housing_community_development | $900.3M | $1.44B | $538.8M (+60%) | `rule:pandemic-programs` | E50 +$536.6M; M50 +$2.2M; G50 -$6K |
| 953 | Iowa | state | 2022→2023 | rev: other_revenue | $1.79B | $2.33B | $537.7M (+30%) | `rule:misc-revenue` | U99 +$290.6M; U20 +$193.8M; U50 +$31.8M |
| 954 | Massachusetts | state+local | 2016→2017 | spend: corrections | $914.6M | $1.45B | $537.6M (+59%) | `rule:current-operations` | E04 +$371.0M; E05 +$147.9M; F04 +$11.7M |
| 955 | Georgia | state+local | 2021→2022 | spend: corrections | $2.12B | $2.66B | $537.3M (+25%) | `rule:current-operations` | E04 +$413.2M; E05 +$119.6M; G04 -$24.8M |
| 956 | Massachusetts | state | 2016→2017 | spend: corrections | $917.5M | $1.45B | $537.1M (+59%) | `rule:current-operations` | E04 +$371.0M; E05 +$147.9M; F04 +$11.7M |
| 957 | San Francisco, CA | city | 2014→2015 | spend: health | $993.2M | $1.53B | $535.6M (+54%) | `rule:current-operations` | E32 +$535.8M; F32 -$190K |
| 958 | Kansas | state | 2022→2023 | spend: highways | $1.46B | $1.99B | $529.8M (+36%) | `rule:capital-outlay` | F44 +$457.8M; E44 +$51.3M; M44 +$15.8M |
| 959 | Missouri | state | 2022→2023 | spend: highways | $1.82B | $2.35B | $529.7M (+29%) | `rule:capital-outlay` | F44 +$436.7M; E44 +$84.9M; M44 +$8.2M |
| 960 | West Virginia | state+local | 2012→2013 | rev: other_revenue | $1.97B | $1.44B | -$529.0M (-27%) | `rule:misc-revenue` | U99 -$434.0M; U95 -$64.9M; U50 -$51.9M |
| 961 | Indianapolis, IN | city | 2017→2018 | rev: state_aid | $1.19B | $666.3M | -$526.7M (-44%) | `rule:state-local-aid` | C79 -$544.9M; C94 +$7.2M; C50 +$5.2M |
| 962 | Wyoming | state | 2021→2022 | spend: other | $1.47B | $946.1M | -$524.6M (-36%) | `rule:pandemic-programs` | E89 -$356.1M; E21 -$214.4M; M89 +$78.3M |
| 963 | Jacksonville, FL | city | 2020→2021 | spend: government_administration | $326.3M | $848.1M | $521.8M (+160%) | `rule:census-2022-financial-administration` | E23 +$527.6M; E29 -$3.1M; G23 -$2.0M |
| 964 | Louisiana | state+local | 2012→2013 | spend: housing_community_development | $1.65B | $1.13B | -$520.8M (-32%) | `rule:current-operations` | E50 -$353.3M; F50 -$100.9M; G50 -$66.6M |
| 965 | District of Columbia | state+local | 2021→2022 | spend: government_administration | $1.12B | $1.64B | $520.1M (+46%) | `rule:pandemic-programs` | E23 +$473.1M; F31 -$46.1M; E25 +$43.1M |
| 966 | Wisconsin | state | 2023→2024 | spend: housing_community_development | $45.0M | $564.6M | $519.7M (+1156%) | `rule:current-operations` | E50 +$519.5M; F50 +$183K |
| 967 | New Mexico | state+local | 2018→2019 | rev: individual_income_tax | $1.07B | $1.59B | $519.1M (+48%) | `rule:income-taxes` | T40 +$519.1M |
| 968 | New Mexico | state | 2018→2019 | rev: individual_income_tax | $1.07B | $1.59B | $519.1M (+48%) | `rule:income-taxes` | T40 +$519.1M |
| 969 | District of Columbia | state+local | 2021→2022 | rev: sales_tax | $1.23B | $1.75B | $518.8M (+42%) | `rule:taxes` | T09 +$518.8M |
| 970 | Minnesota | state+local | 2019→2020 | spend: health | $1.31B | $1.82B | $517.1M (+40%) | `rule:current-operations` | E32 +$512.2M; G32 +$9.1M; F32 -$4.3M |
| 971 | Rhode Island | state+local | 2020→2021 | rev: individual_income_tax | $1.24B | $1.76B | $515.8M (+42%) | `rule:income-taxes` | T40 +$515.8M |
| 972 | Rhode Island | state | 2020→2021 | rev: individual_income_tax | $1.24B | $1.76B | $515.8M (+42%) | `rule:income-taxes` | T40 +$515.8M |
| 973 | Philadelphia, PA | city | 2022→2023 | spend: other | $2.00B | $2.52B | $515.6M (+26%) | `rule:current-operations` | E89 +$288.7M; M89 +$264.5M; F01 -$32.2M |
| 974 | Arizona | state+local | 2023→2024 | spend: hospitals | $1.13B | $1.65B | $515.3M (+46%) | `rule:capital-outlay` | F36 +$269.6M; E36 +$245.6M |
| 975 | Maryland | state+local | 2020→2021 | rev: corporate_income_tax | $1.33B | $1.84B | $515.2M (+39%) | `rule:income-taxes` | T41 +$515.2M |
| 976 | Maryland | state | 2020→2021 | rev: corporate_income_tax | $1.33B | $1.84B | $515.2M (+39%) | `rule:income-taxes` | T41 +$515.2M |
| 977 | Kentucky | state | 2021→2022 | spend: government_administration | $1.12B | $1.63B | $513.4M (+46%) | `rule:current-operations` | E25 +$153.9M; E23 +$140.1M; E29 +$92.9M |
| 978 | Massachusetts | state | 2014→2015 | spend: hospitals | $247.0M | $760.1M | $513.1M (+208%) | `rule:current-operations` | E36 +$435.6M; F36 +$56.5M; G36 +$15.3M |
| 979 | Maryland | state+local | 2020→2021 | spend: housing_community_development | $1.84B | $2.35B | $512.5M (+28%) | `rule:current-operations` | E50 +$493.1M; F50 +$18.1M; G50 +$1.3M |
| 980 | Wyoming | state+local | 2021→2022 | spend: other | $1.70B | $1.19B | -$511.9M (-30%) | `rule:pandemic-programs` | E89 -$314.1M; E21 -$214.4M; F01 +$79.2M |
| 981 | Connecticut | state | 2022→2023 | spend: highways | $1.66B | $2.17B | $508.2M (+31%) | `rule:capital-outlay` | F44 +$269.7M; E44 +$186.4M; M44 +$52.1M |
| 982 | Utah | state+local | 2022→2023 | rev: corporate_income_tax | $935.5M | $1.44B | $507.8M (+54%) | `finding:pass-through-entity-taxes` | T41 +$507.8M |
| 983 | Utah | state | 2022→2023 | rev: corporate_income_tax | $935.5M | $1.44B | $507.8M (+54%) | `finding:pass-through-entity-taxes` | T41 +$507.8M |
| 984 | San Francisco, CA | city | 2012→2013 | spend: other | $1.06B | $1.57B | $507.4M (+48%) | `rule:capital-outlay` | F01 +$164.0M; E89 +$114.3M; E01 +$69.2M |
| 985 | Idaho | state+local | 2023→2024 | rev: other_revenue | $1.20B | $1.70B | $507.2M (+42%) | `rule:interest-earnings` | U20 +$349.2M; U99 +$145.1M; U01 +$13.3M |
| 986 | Wyoming | state | 2020→2021 | spend: other | $966.4M | $1.47B | $504.3M (+52%) | `rule:pandemic-programs` | E89 +$383.3M; E21 +$102.0M; E01 +$37.9M |
| 987 | New York | state | 2021→2022 | rev: local_aid | $1.16B | $1.66B | $500.9M (+43%) | `rule:state-local-aid` | D89 +$1.3B; D94 -$785.5M; D46 +$18.6M |
| 988 | San Francisco, CA | city | 2016→2017 | spend: health | $1.58B | $2.08B | $500.6M (+32%) | `rule:current-operations` | E32 +$328.6M; L32 +$163.7M; M32 +$14.1M |
| 989 | Salt Lake City, UT | city | 2023→2024 | spend: other | $799.1M | $299.3M | -$499.8M (-63%) | `finding:salt-lake-city-2024-imputed` | F01 -$463.7M; F89 -$17.0M; F87 -$16.8M |
| 990 | Kentucky | state | 2021→2022 | spend: highways | $1.95B | $2.45B | $499.2M (+26%) | `rule:capital-outlay` | F44 +$313.3M; E44 +$219.5M; G44 -$37.2M |
| 991 | Michigan | state+local | 2022→2023 | spend: parks_recreation | $1.12B | $1.62B | $499.0M (+45%) | `rule:capital-outlay` | F61 +$342.6M; E61 +$156.5M |
| 992 | Montana | state+local | 2021→2022 | rev: individual_income_tax | $1.89B | $2.39B | $497.6M (+26%) | `rule:income-taxes` | T40 +$497.6M |
| 993 | Montana | state | 2021→2022 | rev: individual_income_tax | $1.89B | $2.39B | $497.6M (+26%) | `rule:income-taxes` | T40 +$497.6M |
| 994 | Nashville, TN | city | 2021→2022 | rev: other_revenue | $786.0M | $289.5M | -$496.6M (-63%) | `rule:interest-earnings` | U20 -$497.3M; U99 -$27.0M; U30 +$12.7M |
| 995 | Washington | state+local | 2023→2024 | rev: individual_income_tax | $846.8M | $350.4M | -$496.4M (-59%) | `rule:income-taxes` | T40 -$496.4M |
| 996 | Washington | state | 2023→2024 | rev: individual_income_tax | $846.8M | $350.4M | -$496.4M (-59%) | `rule:income-taxes` | T40 -$496.4M |
| 997 | North Dakota | state+local | 2017→2018 | rev: other_revenue | $924.3M | $1.42B | $495.5M (+54%) | `rule:interest-earnings` | U20 +$467.5M; U50 -$18.0M; U01 +$16.2M |
| 998 | Wisconsin | state | 2020→2021 | spend: health | $712.1M | $1.21B | $495.4M (+70%) | `rule:current-operations` | E32 +$457.2M; M32 +$48.2M; F32 -$9.8M |
| 999 | Wisconsin | state+local | 2020→2021 | spend: health | $1.51B | $2.01B | $495.0M (+33%) | `rule:current-operations` | E32 +$507.2M; F32 -$14.6M; G32 +$2.4M |
| 1000 | Los Angeles, CA | city | 2018→2019 | spend: police | $1.88B | $2.37B | $491.6M (+26%) | `rule:current-operations` | E62 +$509.6M; G62 -$18.0M (imputed) |
| 1001 | Arizona | state | 2022→2023 | spend: government_administration | $920.4M | $1.41B | $489.8M (+53%) | `rule:current-operations` | M29 +$264.9M; E23 +$103.2M; E25 +$45.4M |
| 1002 | San Francisco, CA | city | 2016→2017 | rev: state_aid | $1.90B | $1.41B | -$488.9M (-26%) | `rule:state-local-aid` | C79 -$243.9M; C42 -$152.2M; C89 -$124.6M |
| 1003 | Alaska | state+local | 2020→2021 | spend: other | $1.56B | $2.05B | $486.7M (+31%) | `rule:current-operations` | E89 +$384.0M; G03 +$93.9M; F87 -$44.0M |
| 1004 | New York City, NY | city | 2021→2022 | spend: health | $1.65B | $2.13B | $486.5M (+30%) | `rule:current-operations` | E32 +$485.4M; F32 +$1.2M |
| 1005 | San Francisco, CA | city | 2021→2022 | spend: sewerage_solid_waste | $210.7M | $696.1M | $485.4M (+230%) | `rule:capital-outlay` | F80 +$516.0M; E80 -$30.6M |
| 1006 | San Francisco, CA | city | 2013→2014 | spend: public_welfare | $449.1M | $933.6M | $484.6M (+108%) | `rule:medicaid-welfare` | J68 +$490.2M; E79 -$5.7M |
| 1007 | Georgia | state | 2021→2022 | spend: corrections | $1.25B | $1.73B | $483.3M (+39%) | `rule:current-operations` | E04 +$354.1M; E05 +$119.6M; F05 +$21.4M |
| 1008 | Wyoming | state+local | 2020→2021 | spend: other | $1.22B | $1.70B | $480.8M (+39%) | `rule:pandemic-programs` | E89 +$390.1M; E21 +$102.0M; F89 -$42.1M |
| 1009 | North Dakota | state | 2013→2014 | spend: other | $1.02B | $1.50B | $480.6M (+47%) | `rule:current-operations` | M30 +$392.1M; E89 +$86.4M; E03 -$13.1M |
| 1010 | Wisconsin | state | 2021→2022 | spend: health | $1.21B | $1.69B | $479.2M (+40%) | `rule:pandemic-programs` | E32 +$452.7M; M32 +$23.4M; F32 +$3.3M |
| 1011 | Delaware | state+local | 2020→2021 | spend: other | $750.2M | $1.23B | $475.7M (+63%) | `rule:pandemic-programs` | E89 +$274.1M; E22 +$161.2M; E21 +$41.7M |
| 1012 | Connecticut | state | 2018→2019 | spend: interest_on_debt | $1.61B | $2.08B | $475.3M (+30%) | `rule:interest-paid` | I89 +$475.3M |
| 1013 | Sacramento, CA | city | 2012→2013 | DEBT | $1.09B | $1.56B | $474.6M (+44%) | `rule:borrowing` | 49U +$488.0M; 44T -$13.4M (imputed) |
| 1014 | Michigan | state | 2019→2020 | spend: government_administration | $1.76B | $1.29B | -$472.2M (-27%) | `rule:current-operations` | E23 -$433.7M; M25 -$21.8M; F29 -$19.1M |
| 1015 | Delaware | state+local | 2017→2018 | rev: individual_income_tax | $1.18B | $1.65B | $471.4M (+40%) | `rule:income-taxes` | T40 +$471.4M |
| 1016 | Delaware | state | 2017→2018 | rev: individual_income_tax | $1.18B | $1.65B | $471.4M (+40%) | `rule:income-taxes` | T40 +$471.4M |
| 1017 | Seattle, WA | city | 2014→2015 | SPENDING TOTAL | $1.86B | $2.33B | $470.8M (+25%) | `rule:current-operations` | F44 +$69.8M; E89 +$64.9M; E61 +$54.2M |
| 1018 | Anchorage, AK | city | 2019→2020 | DEBT | $1.64B | $1.17B | -$470.6M (-29%) | `rule:borrowing` | 49U -$470.5M; 44T -$62K |
| 1019 | Vermont | state+local | 2020→2021 | rev: individual_income_tax | $762.6M | $1.23B | $470.5M (+62%) | `rule:income-taxes` | T40 +$470.5M |
| 1020 | Vermont | state | 2020→2021 | rev: individual_income_tax | $762.6M | $1.23B | $470.5M (+62%) | `rule:income-taxes` | T40 +$470.5M |
| 1021 | Nevada | state | 2013→2014 | spend: highways | $966.0M | $496.2M | -$469.8M (-49%) | `rule:capital-outlay` | F44 -$410.6M; E44 -$47.5M; G44 -$10.5M |
| 1022 | Massachusetts | state | 2013→2014 | spend: health | $852.6M | $1.32B | $469.7M (+55%) | `rule:current-operations` | E32 +$402.6M; M32 +$52.8M; G32 +$14.5M |
| 1023 | Idaho | state | 2023→2024 | spend: highways | $1.43B | $1.89B | $466.9M (+33%) | `rule:capital-outlay` | F44 +$249.3M; M44 +$182.0M; E44 +$35.6M |
| 1024 | North Dakota | state | 2017→2018 | rev: other_revenue | $538.5M | $1.00B | $466.2M (+87%) | `rule:interest-earnings` | U20 +$457.9M; U50 -$20.1M; U99 +$13.5M |
| 1025 | South Dakota | state+local | 2020→2021 | spend: public_welfare | $1.28B | $1.75B | $465.9M (+36%) | `rule:medicaid-welfare` | E75 +$312.6M; E74 +$135.6M; J68 +$16.5M |
| 1026 | South Dakota | state | 2020→2021 | spend: public_welfare | $1.27B | $1.73B | $465.5M (+37%) | `rule:medicaid-welfare` | E75 +$312.9M; E74 +$134.6M; J68 +$16.5M |
| 1027 | Kentucky | state | 2021→2022 | spend: interest_on_debt | $585.8M | $121.1M | -$464.7M (-79%) | `rule:interest-paid` | I89 -$464.7M |
| 1028 | South Carolina | state+local | 2021→2022 | rev: corporate_income_tax | $740.2M | $1.20B | $464.0M (+63%) | `rule:income-taxes` | T41 +$464.0M |
| 1029 | South Carolina | state | 2021→2022 | rev: corporate_income_tax | $740.2M | $1.20B | $464.0M (+63%) | `rule:income-taxes` | T41 +$464.0M |
| 1030 | Nevada | state+local | 2022→2023 | rev: other_revenue | $1.78B | $2.24B | $463.0M (+26%) | `rule:misc-revenue` | U99 +$525.8M; U01 -$62.3M; U20 +$61.7M |
| 1031 | Delaware | state+local | 2020→2021 | rev: individual_income_tax | $1.69B | $2.15B | $462.4M (+27%) | `rule:income-taxes` | T40 +$462.4M |
| 1032 | Delaware | state | 2020→2021 | rev: individual_income_tax | $1.69B | $2.15B | $462.4M (+27%) | `rule:income-taxes` | T40 +$462.4M |
| 1033 | Montana | state | 2016→2017 | spend: public_welfare | $1.71B | $2.17B | $460.8M (+27%) | `rule:medicaid-welfare` | E74 +$448.9M; E79 +$10.7M; E77 +$1.3M |
| 1034 | Missouri | state+local | 2018→2019 | spend: fire | $827.7M | $1.29B | $459.4M (+56%) | `rule:current-operations` | E24 +$383.0M; G24 +$61.7M; F24 +$14.7M |
| 1035 | Chicago, IL | city | 2022→2023 | spend: highways | $877.4M | $420.7M | -$456.8M (-52%) | `rule:capital-outlay` | F44 -$371.8M; E44 -$85.0M |
| 1036 | New Mexico | state+local | 2014→2015 | spend: other | $947.8M | $1.40B | $455.8M (+48%) | `rule:current-operations` | E89 +$463.9M; E21 +$15.2M; G01 -$13.3M |
| 1037 | Utah | state+local | 2020→2021 | spend: health | $966.3M | $1.42B | $455.6M (+47%) | `rule:current-operations` | E32 +$365.9M; G32 +$78.4M; F32 +$11.2M |
| 1038 | Utah | state+local | 2017→2018 | spend: other | $1.75B | $2.21B | $455.5M (+26%) | `rule:capital-outlay` | F01 +$251.9M; F89 +$115.0M; E89 +$44.5M |
| 1039 | San Francisco, CA | city | 2018→2019 | rev: other_revenue | $559.4M | $1.01B | $455.0M (+81%) | `rule:misc-revenue` | U99 +$282.0M; U20 +$112.5M; U40 +$50.1M |
| 1040 | Louisiana | state | 2012→2013 | spend: housing_community_development | $950.0M | $495.1M | -$454.9M (-48%) | `rule:current-operations` | E50 -$341.9M; F50 -$63.8M; G50 -$54.9M |
| 1041 | Louisiana | state+local | 2021→2022 | rev: corporate_income_tax | $587.7M | $1.04B | $452.2M (+77%) | `rule:income-taxes` | T41 +$452.2M |
| 1042 | Louisiana | state | 2021→2022 | rev: corporate_income_tax | $587.7M | $1.04B | $452.2M (+77%) | `rule:income-taxes` | T41 +$452.2M |
| 1043 | Montana | state+local | 2016→2017 | spend: public_welfare | $1.77B | $2.22B | $451.5M (+25%) | `rule:medicaid-welfare` | E74 +$448.7M; E79 +$10.6M; E77 -$6.4M |
| 1044 | Kansas City, MO | city | 2021→2022 | spend: other | $1.09B | $640.8M | -$451.0M (-41%) | `rule:pandemic-programs` | E89 -$346.0M; F89 -$106.8M; M89 +$70.7M |
| 1045 | Oklahoma | state | 2021→2022 | spend: health | $1.30B | $852.8M | -$450.6M (-35%) | `rule:pandemic-programs` | E32 -$410.5M; G32 -$45.4M; F32 +$8.2M |
| 1046 | Kentucky | state+local | 2021→2022 | spend: government_administration | $1.73B | $2.18B | $450.5M (+26%) | `rule:current-operations` | E25 +$150.8M; E23 +$139.9M; E29 +$124.5M |
| 1047 | Virginia | state | 2021→2022 | spend: corrections | $1.69B | $2.14B | $449.7M (+27%) | `rule:current-operations` | M05 +$326.2M; E04 +$86.2M; E05 +$38.6M |
| 1048 | Louisville, KY | city | 2021→2022 | rev: charges_fees | $204.0M | $653.6M | $449.6M (+220%) | `rule:charges` | A80 +$365.4M; A89 +$34.2M; A61 +$28.0M |
| 1049 | Rhode Island | state | 2020→2021 | spend: other | $589.5M | $1.04B | $448.1M (+76%) | `rule:current-operations` | E89 +$390.2M; M89 +$137.3M; M30 -$89.0M |
| 1050 | Atlanta, GA | city | 2021→2022 | spend: other | $922.5M | $475.2M | -$447.3M (-48%) | `rule:capital-outlay` | F01 -$397.4M; E89 -$34.8M; E01 -$18.2M |
| 1051 | Georgia | state | 2021→2022 | spend: housing_community_development | $342.9M | $789.4M | $446.5M (+130%) | `rule:current-operations` | E50 +$334.5M; M50 +$108.9M; F50 +$3.1M |
| 1052 | Kentucky | state | 2021→2022 | spend: other | $1.55B | $1.99B | $446.0M (+29%) | `rule:current-operations` | M89 +$236.9M; M21 +$98.8M; E66 +$75.6M |
| 1053 | Alabama | state | 2014→2015 | rev: other_revenue | $1.24B | $1.69B | $444.7M (+36%) | `rule:misc-revenue` | U50 +$239.3M; U99 +$182.3M; U20 +$33.9M |
| 1054 | Georgia | state+local | 2021→2022 | spend: housing_community_development | $1.11B | $1.55B | $441.0M (+40%) | `rule:current-operations` | E50 +$427.3M; F50 +$37.9M; G50 -$24.1M |
| 1055 | Washington | state+local | 2017→2018 | spend: fire | $1.63B | $1.19B | -$440.1M (-27%) | `rule:current-operations` | E24 -$442.6M; F24 +$45.0M; G24 -$42.5M |
| 1056 | Indiana | state+local | 2020→2021 | spend: health | $1.06B | $1.50B | $439.4M (+41%) | `rule:current-operations` | E32 +$430.4M; G32 +$9.0M; F32 -$105K |
| 1057 | Nevada | state+local | 2013→2014 | spend: highways | $1.68B | $1.24B | -$439.0M (-26%) | `rule:capital-outlay` | F44 -$454.2M; G44 +$23.9M; E44 -$8.7M |
| 1058 | Virginia | state | 2012→2013 | spend: natural_resources | $685.8M | $248.9M | -$436.8M (-64%) | `rule:current-operations` | M59 -$426.7M; E59 -$10.5M; G59 +$1.1M |
| 1059 | Kansas | state | 2023→2024 | rev: other_revenue | $1.52B | $1.95B | $436.2M (+29%) | `rule:interest-earnings` | U20 +$462.4M; U30 -$16.1M; U50 -$14.0M |
| 1060 | Michigan | state | 2012→2013 | spend: interest_on_debt | $1.01B | $1.44B | $434.8M (+43%) | `rule:interest-paid` | I89 +$434.8M |
| 1061 | Connecticut | state | 2020→2021 | spend: health | $1.07B | $1.50B | $434.0M (+41%) | `rule:current-operations` | E32 +$253.5M; M32 +$181.9M; G32 -$1.6M |
| 1062 | New Jersey | state | 2023→2024 | rev: local_aid | $1.11B | $682.8M | -$431.7M (-39%) | `rule:state-local-aid` | D21 -$498.8M; D46 +$67.8M; D42 -$4.1M |
| 1063 | New Mexico | state | 2023→2024 | spend: government_administration | $1.16B | $1.59B | $429.5M (+37%) | `rule:current-operations` | E23 +$382.1M; E25 +$31.6M; F31 -$13.5M |
| 1064 | Wyoming | state | 2020→2021 | rev: other_revenue | $720.3M | $1.15B | $428.2M (+59%) | `rule:interest-earnings` | U20 +$458.4M; U41 -$66.6M; U99 +$31.8M |
| 1065 | Idaho | state | 2022→2023 | spend: highways | $997.6M | $1.43B | $428.1M (+43%) | `rule:capital-outlay` | F44 +$230.1M; M44 +$155.2M; E44 +$42.8M |
| 1066 | Texas | state | 2022→2023 | spend: housing_community_development | $1.25B | $820.6M | -$427.9M (-34%) | `rule:pandemic-programs` | E50 -$427.8M; M50 -$166K |
| 1067 | Idaho | state+local | 2022→2023 | spend: highways | $1.26B | $1.69B | $427.5M (+34%) | `rule:capital-outlay` | F44 +$374.3M; E44 +$53.2M |
| 1068 | Mesa, AZ | city | 2021→2022 | DEBT | $1.37B | $1.80B | $426.9M (+31%) | `rule:census-imputed` | 49U +$426.9M (imputed) |
| 1069 | New Orleans, LA | city | 2020→2021 | DEBT | $771.0M | $1.20B | $426.4M (+55%) | `rule:borrowing` | 49U +$426.5M; 64V -$137K |
| 1070 | Washington | state | 2021→2022 | spend: government_administration | $1.11B | $1.53B | $425.7M (+38%) | `rule:census-2022-financial-administration` | E23 +$233.7M; M23 +$94.2M; M29 +$47.2M |
| 1071 | Illinois | state | 2016→2017 | spend: government_administration | $1.70B | $2.13B | $425.7M (+25%) | `rule:current-operations` | E23 +$401.6M; E25 +$28.5M; G31 -$16.7M |
| 1072 | New Orleans, LA | city | 2017→2018 | SPENDING TOTAL | $1.58B | $2.00B | $422.5M (+27%) | `rule:current-operations` | E25 +$95.6M; E04 +$83.6M; F89 +$51.2M |
| 1073 | Tucson, AZ | city | 2022→2023 | REVENUE TOTAL | $871.7M | $1.29B | $422.0M (+48%) | `rule:state-local-aid` | C89 +$225.4M; T09 +$120.6M; B89 +$60.5M |
| 1074 | Minnesota | state | 2016→2017 | spend: government_administration | $1.27B | $1.69B | $422.0M (+33%) | `rule:current-operations` | E23 +$457.9M; G31 -$104.8M; G23 +$26.7M |
| 1075 | Kentucky | state | 2020→2021 | spend: other | $1.12B | $1.55B | $421.2M (+37%) | `rule:current-operations` | M89 +$372.9M; E89 +$29.9M; E22 +$19.4M |
| 1076 | Massachusetts | state+local | 2013→2014 | spend: health | $929.2M | $1.35B | $420.8M (+45%) | `rule:current-operations` | E32 +$406.5M; G32 +$16.2M; F32 -$1.9M |
| 1077 | Virginia | state+local | 2012→2013 | spend: health | $1.65B | $2.07B | $419.4M (+25%) | `rule:current-operations` | E32 +$393.7M; G32 +$21.6M; F32 +$4.2M |
| 1078 | Nevada | state+local | 2018→2019 | rev: other_revenue | $1.48B | $1.90B | $418.2M (+28%) | `rule:interest-earnings` | U20 +$316.4M; U99 +$119.9M; U01 -$14.6M |
| 1079 | Oregon | state | 2021→2022 | spend: highways | $1.49B | $1.91B | $414.7M (+28%) | `rule:current-operations` | E44 +$339.1M; M44 +$130.9M; G44 -$30.0M |
| 1080 | Illinois | state | 2015→2016 | spend: corrections | $1.50B | $1.09B | -$414.6M (-28%) | `rule:current-operations` | E04 -$296.8M; E05 -$108.0M; G04 -$8.4M |
| 1081 | Wyoming | state+local | 2022→2023 | rev: property_tax | $1.25B | $1.66B | $413.9M (+33%) | `rule:taxes` | T01 +$413.9M |
| 1082 | Los Angeles, CA | city | 2022→2023 | rev: federal_aid | $1.47B | $1.05B | -$413.2M (-28%) | `rule:federal-relief-2020-2024` | B89 -$413.2M |
| 1083 | Tennessee | state+local | 2016→2017 | spend: interest_on_debt | $1.13B | $1.54B | $412.9M (+37%) | `rule:interest-paid` | I89 +$412.9M |
| 1084 | Massachusetts | state | 2013→2014 | spend: hospitals | $659.5M | $247.0M | -$412.5M (-63%) | `rule:current-operations` | E36 -$336.9M; F36 -$57.2M; G36 -$12.3M |
| 1085 | Massachusetts | state+local | 2013→2014 | spend: hospitals | $1.43B | $1.02B | -$412.4M (-29%) | `rule:current-operations` | E36 -$341.1M; F36 -$59.4M; G36 -$11.8M |
| 1086 | Virginia | state | 2016→2017 | spend: government_administration | $1.44B | $1.86B | $412.3M (+29%) | `rule:current-operations` | E23 +$369.7M; F31 +$17.8M; E29 +$8.8M |
| 1087 | New Hampshire | state+local | 2016→2017 | spend: government_administration | $578.3M | $989.4M | $411.1M (+71%) | `rule:current-operations` | E23 +$369.9M; E29 +$16.0M; G23 +$12.4M |
| 1088 | Oregon | state | 2020→2021 | spend: health | $1.20B | $1.61B | $410.6M (+34%) | `rule:current-operations` | E32 +$267.3M; M32 +$142.3M; G32 +$954K |
| 1089 | Los Angeles, CA | city | 2023→2024 | rev: federal_aid | $1.05B | $643.7M | -$409.6M (-39%) | `rule:federal-relief-2020-2024` | B89 -$409.6M |
| 1090 | Florida | state | 2016→2017 | spend: natural_resources | $1.06B | $1.47B | $409.1M (+38%) | `rule:current-operations` | E59 +$353.2M; G59 +$37.1M; F59 +$19.5M |
| 1091 | New Orleans, LA | city | 2017→2018 | REVENUE TOTAL | $1.46B | $1.87B | $408.0M (+28%) | `rule:unexplained` | A89 +$113.8M; T01 +$99.0M; C89 +$75.4M |
| 1092 | San Francisco, CA | city | 2017→2018 | rev: state_aid | $1.41B | $1.82B | $407.4M (+29%) | `rule:state-local-aid` | C89 +$244.6M; C94 +$81.7M; C79 +$52.6M |
| 1093 | Rhode Island | state+local | 2022→2023 | rev: other_revenue | $896.5M | $1.30B | $405.0M (+45%) | `rule:interest-earnings` | U20 +$368.0M; U95 +$37.0M; U40 -$4.0M |
| 1094 | Hawaii | state | 2020→2021 | rev: other_taxes | $1.61B | $1.20B | -$403.2M (-25%) | `rule:taxes` | T19 -$351.0M; T24 -$22.0M; T50 -$14.2M |
| 1095 | Kansas | state+local | 2022→2023 | spend: interest_on_debt | $528.2M | $930.8M | $402.6M (+76%) | `rule:interest-paid` | I89 +$402.6M |
| 1096 | Michigan | state | 2021→2022 | spend: interest_on_debt | $1.25B | $847.0M | -$400.2M (-32%) | `rule:interest-paid` | I89 -$400.2M |
| 1097 | Kentucky | state+local | 2019→2020 | spend: sewerage_solid_waste | $1.29B | $1.69B | $400.0M (+31%) | `rule:current-operations` | E80 +$344.8M; F80 +$224.5M; G80 -$180.6M |
| 1098 | Los Angeles, CA | city | 2022→2023 | rev: other_revenue | $830.1M | $1.23B | $399.5M (+48%) | `rule:misc-revenue` | U99 +$174.6M; U20 +$155.8M; U01 +$40.5M |
| 1099 | Colorado | state+local | 2018→2019 | spend: sewerage_solid_waste | $1.07B | $1.47B | $398.7M (+37%) | `rule:capital-outlay` | F80 +$275.3M; E80 +$124.7M; G80 +$10.4M |
| 1100 | Memphis, TN | city | 2013→2014 | rev: local_aid | $523.6M | $125.0M | -$398.6M (-76%) | `finding:memphis-schools` | D21 -$412.8M; D30 +$7.6M; D89 +$5.1M |
| 1101 | Hawaii | state | 2019→2020 | rev: other_revenue | $1.51B | $1.90B | $396.0M (+26%) | `rule:misc-revenue` | U99 +$315.6M; U50 +$93.4M; U30 -$10.8M |
| 1102 | Los Angeles, CA | city | 2020→2021 | spend: housing_community_development | $269.9M | $665.5M | $395.6M (+147%) | `rule:capital-outlay` | F50 +$300.3M; E50 +$95.3M; G50 +$40K |
| 1103 | Michigan | state+local | 2016→2017 | spend: parks_recreation | $1.01B | $1.41B | $395.5M (+39%) | `rule:capital-outlay` | F61 +$336.7M; E61 +$30.7M; G61 +$28.1M |
| 1104 | Louisiana | state | 2021→2022 | spend: government_administration | $942.4M | $1.34B | $395.3M (+42%) | `rule:current-operations` | E23 +$422.9M; M23 -$27.8M; E25 +$15.0M |
| 1105 | Kentucky | state+local | 2021→2022 | spend: interest_on_debt | $1.40B | $1.00B | -$395.1M (-28%) | `rule:interest-paid` | I89 -$395.1M |
| 1106 | Indiana | state+local | 2022→2023 | spend: housing_community_development | $1.10B | $1.49B | $394.4M (+36%) | `rule:current-operations` | E50 +$377.8M; F50 +$16.7M |
| 1107 | Hawaii | state | 2021→2022 | rev: charges_fees | $1.47B | $1.86B | $394.2M (+27%) | `rule:charges` | A01 +$258.1M; A36 +$44.2M; A87 +$27.4M |
| 1108 | New Hampshire | state | 2019→2020 | spend: other | $460.9M | $854.3M | $393.4M (+85%) | `rule:current-operations` | E89 +$344.8M; M30 +$20.0M; M89 +$13.0M |
| 1109 | District of Columbia | state+local | 2022→2023 | rev: other_revenue | $1.10B | $1.49B | $393.2M (+36%) | `rule:interest-earnings` | U20 +$250.0M; U99 +$147.9M; U11 -$17.5M |
| 1110 | Oregon | state+local | 2021→2022 | rev: corporate_income_tax | $1.36B | $1.75B | $391.9M (+29%) | `rule:income-taxes` | T41 +$391.9M |
| 1111 | Rhode Island | state+local | 2020→2021 | spend: other | $841.5M | $1.23B | $389.6M (+46%) | `rule:current-operations` | E89 +$381.6M; F01 +$15.0M; E66 +$10.3M |
| 1112 | Los Angeles, CA | city | 2022→2023 | rev: state_aid | $465.9M | $855.3M | $389.3M (+84%) | `rule:state-local-aid` | C89 +$389.3M |
| 1113 | Oregon | state+local | 2018→2019 | spend: fire | $797.6M | $1.19B | $389.3M (+49%) | `rule:capital-outlay` | F24 +$229.3M; E24 +$135.7M; G24 +$24.4M |
| 1114 | New Hampshire | state | 2016→2017 | spend: government_administration | $275.3M | $664.5M | $389.2M (+141%) | `rule:current-operations` | E23 +$358.2M; G23 +$12.6M; E25 +$10.0M |
| 1115 | New Hampshire | state+local | 2019→2020 | spend: other | $652.4M | $1.04B | $389.0M (+60%) | `rule:current-operations` | E89 +$344.0M; G89 +$20.7M; F01 +$20.3M |
| 1116 | Chicago, IL | city | 2020→2021 | rev: other_revenue | $1.54B | $1.92B | $387.5M (+25%) | `rule:misc-revenue` | U99 +$149.4M; U01 +$132.3M; U30 +$82.3M |
| 1117 | Chicago, IL | city | 2022→2023 | spend: housing_community_development | $397.5M | $11.1M | -$386.4M (-97%) | `rule:pandemic-programs` | E50 -$382.0M; F50 -$4.4M |
| 1118 | New Orleans, LA | city | 2022→2023 | DEBT | $1.01B | $620.3M | -$386.1M (-38%) | `finding:new-orleans-2023-debt` | 49U -$384.7M; 64V -$1.5M |
| 1119 | San Francisco, CA | city | 2023→2024 | spend: sewerage_solid_waste | $865.5M | $1.25B | $386.0M (+45%) | `rule:current-operations` | E80 +$195.9M; F80 +$190.1M |
| 1120 | California | state | 2018→2019 | spend: parks_recreation | $759.8M | $1.15B | $386.0M (+51%) | `rule:current-operations` | M61 +$364.6M; E61 +$86.2M; F61 -$44.2M |
| 1121 | Utah | state+local | 2020→2021 | rev: corporate_income_tax | $360.2M | $745.7M | $385.5M (+107%) | `rule:income-taxes` | T41 +$385.5M |
| 1122 | Utah | state | 2020→2021 | rev: corporate_income_tax | $360.2M | $745.7M | $385.5M (+107%) | `rule:income-taxes` | T41 +$385.5M |
| 1123 | Wisconsin | state+local | 2018→2019 | rev: corporate_income_tax | $919.8M | $1.30B | $384.9M (+42%) | `rule:income-taxes` | T41 +$384.9M |
| 1124 | Wisconsin | state | 2018→2019 | rev: corporate_income_tax | $919.8M | $1.30B | $384.9M (+42%) | `rule:income-taxes` | T41 +$384.9M |
| 1125 | New Hampshire | state+local | 2016→2017 | spend: other | $1.03B | $648.6M | -$384.6M (-37%) | `rule:current-operations` | E89 -$331.2M; F89 -$40.3M; F01 -$9.6M |
| 1126 | Arizona | state+local | 2020→2021 | rev: corporate_income_tax | $530.1M | $914.3M | $384.2M (+72%) | `rule:income-taxes` | T41 +$384.2M |
| 1127 | Houston, TX | city | 2020→2021 | rev: state_aid | $211.5M | $595.4M | $383.9M (+182%) | `rule:state-local-aid` | C89 +$162.1M; C42 +$160.8M; C50 +$62.0M |
| 1128 | West Virginia | state+local | 2017→2018 | spend: interest_on_debt | $295.5M | $679.1M | $383.6M (+130%) | `rule:interest-paid` | I89 +$383.6M |
| 1129 | Nashville, TN | city | 2020→2021 | rev: property_tax | $1.08B | $1.47B | $383.2M (+35%) | `rule:taxes` | T01 +$383.2M |
| 1130 | Minneapolis, MN | city | 2020→2021 | REVENUE TOTAL | $1.37B | $988.0M | -$383.1M (-28%) | `finding:minneapolis-2020-2021-revenue` | C89 +$100.5M; A50 -$97.6M; U20 -$88.7M |
| 1131 | Arizona | state | 2020→2021 | rev: corporate_income_tax | $523.1M | $906.0M | $382.9M (+73%) | `rule:income-taxes` | T41 +$382.9M |
| 1132 | Los Angeles, CA | city | 2023→2024 | rev: other_revenue | $1.23B | $1.61B | $382.8M (+31%) | `rule:interest-earnings` | U20 +$273.2M; U99 +$125.7M; U50 -$18.6M |
| 1133 | Wyoming | state+local | 2015→2016 | rev: other_revenue | $1.37B | $986.1M | -$382.8M (-28%) | `rule:interest-earnings` | U20 -$353.8M; U41 -$64.2M; U99 +$27.5M |
| 1134 | West Virginia | state | 2017→2018 | spend: interest_on_debt | $206.6M | $588.9M | $382.4M (+185%) | `rule:interest-paid` | I89 +$382.4M |
| 1135 | Idaho | state | 2020→2021 | spend: other | $875.8M | $1.26B | $382.2M (+44%) | `rule:current-operations` | M89 +$268.6M; E89 +$63.8M; E21 +$49.6M |
| 1136 | Chicago, IL | city | 2020→2021 | rev: state_aid | $1.35B | $1.73B | $380.8M (+28%) | `rule:census-imputed` | C89 +$1.5B (imputed); C30 -$868.8M; C46 -$182.2M |
| 1137 | New Mexico | state+local | 2021→2022 | spend: government_administration | $1.27B | $1.65B | $380.7M (+30%) | `rule:census-2022-financial-administration` | E23 +$301.2M; E29 +$58.8M; E25 +$45.8M |
| 1138 | Alabama | state+local | 2020→2021 | rev: corporate_income_tax | $754.3M | $1.13B | $380.0M (+50%) | `rule:income-taxes` | T41 +$380.0M |
| 1139 | Alabama | state | 2020→2021 | rev: corporate_income_tax | $754.3M | $1.13B | $380.0M (+50%) | `rule:income-taxes` | T41 +$380.0M |
| 1140 | Newark, NJ | city | 2018→2019 | DEBT | $905.9M | $526.4M | -$379.6M (-42%) | `rule:borrowing` | 49U -$335.5M; 64V -$37.5M; 44T -$6.5M (imputed) |
| 1141 | Wyoming | state | 2022→2023 | rev: other_taxes | $1.19B | $1.57B | $378.8M (+32%) | `rule:taxes` | T53 +$375.0M; T18 +$13.7M; T14 -$9.4M |
| 1142 | Massachusetts | state | 2022→2023 | spend: hospitals | $913.6M | $1.29B | $377.5M (+41%) | `rule:pandemic-programs` | E36 +$375.7M; M36 +$4.0M; F36 -$2.2M |
| 1143 | Illinois | state | 2012→2013 | spend: sewerage_solid_waste | $397.7M | $20.7M | -$376.9M (-95%) | `rule:current-operations` | M80 -$376.5M; E81 -$1.1M; M81 +$709K |
| 1144 | California | state | 2013→2014 | spend: housing_community_development | $255.9M | $632.5M | $376.7M (+147%) | `rule:current-operations` | M50 +$317.4M; E50 +$59.2M; G50 +$75K |
| 1145 | Texas | state | 2017→2018 | spend: interest_on_debt | $1.30B | $1.68B | $376.4M (+29%) | `rule:interest-paid` | I89 +$376.4M |
| 1146 | Chicago, IL | city | 2015→2016 | spend: interest_on_debt | $1.31B | $931.3M | -$375.6M (-29%) | `rule:interest-paid` | I89 -$375.6M |
| 1147 | Newark, NJ | city | 2019→2020 | DEBT | $526.4M | $150.8M | -$375.5M (-71%) | `rule:borrowing` | 49U -$378.1M; 64V +$9.2M; 44T -$6.5M (imputed) |
| 1148 | Arizona | state | 2023→2024 | spend: government_administration | $1.41B | $1.79B | $375.5M (+27%) | `rule:current-operations` | M29 +$237.8M; M23 +$110.6M; E29 +$59.9M |
| 1149 | San Francisco, CA | city | 2015→2016 | spend: public_welfare | $962.1M | $1.34B | $374.7M (+39%) | `rule:medicaid-welfare` | E79 +$292.8M; E75 +$59.4M; J68 +$19.2M |
| 1150 | Houston, TX | city | 2021→2022 | rev: local_aid | $115.7M | $490.1M | $374.3M (+323%) | `rule:state-local-aid` | D89 +$412.2M; D42 -$37.8M |
| 1151 | Delaware | state+local | 2022→2023 | rev: other_revenue | $1.42B | $1.79B | $372.8M (+26%) | `rule:misc-revenue` | U99 +$219.8M; U20 +$87.5M; U95 +$46.1M |
| 1152 | Rhode Island | state | 2022→2023 | rev: other_revenue | $718.0M | $1.09B | $372.6M (+52%) | `rule:interest-earnings` | U20 +$333.6M; U95 +$37.0M; U50 +$2.6M |
| 1153 | Wyoming | state | 2015→2016 | rev: other_revenue | $1.16B | $790.4M | -$372.3M (-32%) | `rule:interest-earnings` | U20 -$341.8M; U41 -$64.2M; U99 +$33.7M |
| 1154 | North Dakota | state | 2015→2016 | rev: sales_tax | $1.39B | $1.02B | -$371.8M (-27%) | `rule:taxes` | T09 -$371.8M |
| 1155 | Kentucky | state+local | 2018→2019 | spend: sewerage_solid_waste | $916.3M | $1.29B | $370.8M (+40%) | `rule:capital-outlay` | G80 +$357.6M; E80 +$19.3M; E81 -$8.4M |
| 1156 | Indiana | state | 2020→2021 | spend: health | $720.8M | $1.09B | $370.6M (+51%) | `rule:current-operations` | E32 +$355.4M; M32 +$10.7M; G32 +$4.8M |
| 1157 | San Francisco, CA | city | 2022→2023 | rev: other_revenue | $544.9M | $915.0M | $370.1M (+68%) | `rule:misc-revenue` | U99 +$142.8M; U20 +$123.4M; U40 +$52.8M |
| 1158 | Arkansas | state | 2022→2023 | rev: other_revenue | $1.33B | $1.70B | $368.4M (+28%) | `rule:interest-earnings` | U20 +$241.7M; U50 +$59.2M; U99 +$53.6M |
| 1159 | Indianapolis, IN | city | 2022→2023 | rev: other_revenue | $228.6M | $596.7M | $368.2M (+161%) | `rule:census-imputed` | U99 +$145.0M (imputed); U20 +$140.6M (imputed); U11 +$81.5M (imputed) |
| 1160 | San Francisco, CA | city | 2016→2017 | rev: other_revenue | $366.1M | $731.9M | $365.8M (+100%) | `rule:misc-revenue` | U99 +$169.9M; U11 +$120.1M; U20 +$43.7M |
| 1161 | Wyoming | state+local | 2021→2022 | rev: other_taxes | $939.3M | $1.30B | $365.4M (+39%) | `rule:taxes` | T53 +$335.2M; T13 +$8.1M; T29 +$7.8M |
| 1162 | Oregon | state+local | 2020→2021 | rev: corporate_income_tax | $996.2M | $1.36B | $364.9M (+37%) | `rule:income-taxes` | T41 +$364.9M |
| 1163 | Alaska | state | 2023→2024 | spend: other | $1.44B | $1.80B | $363.7M (+25%) | `rule:current-operations` | M89 +$149.6M; F01 +$118.8M; F03 +$28.3M |
| 1164 | California | state | 2017→2018 | spend: housing_community_development | $688.5M | $1.05B | $363.3M (+53%) | `rule:current-operations` | M50 +$392.0M; E50 -$28.8M |
| 1165 | Louisiana | state | 2023→2024 | spend: government_administration | $1.10B | $1.47B | $363.2M (+33%) | `rule:current-operations` | E23 +$353.4M; E29 +$4.9M; M25 +$4.4M |
| 1166 | Louisville, KY | city | 2019→2020 | spend: sewerage_solid_waste | $386.4M | $749.3M | $362.9M (+94%) | `rule:current-operations` | E80 +$316.3M; F80 +$219.1M; G80 -$179.0M |
| 1167 | Salt Lake City, UT | city | 2017→2018 | SPENDING TOTAL | $816.8M | $1.18B | $362.0M (+44%) | `finding:salt-lake-city-airport` | F01 +$248.0M; I89 +$46.5M (imputed); F80 +$28.6M (imputed) |
| 1168 | Indianapolis, IN | city | 2021→2022 | rev: state_aid | $591.0M | $952.7M | $361.7M (+61%) | `rule:census-imputed` | C89 +$361.7M (imputed) |
| 1169 | Los Angeles, CA | city | 2020→2021 | rev: local_aid | $40.2M | $400.0M | $359.9M (+896%) | `rule:state-local-aid` | D92 +$358.2M; D89 +$3.1M; D91 -$1.4M |
| 1170 | Wyoming | state+local | 2022→2023 | rev: other_taxes | $1.30B | $1.66B | $359.1M (+28%) | `rule:taxes` | T53 +$375.0M; T18 +$13.7M; T19 -$10.0M |
| 1171 | New Hampshire | state | 2016→2017 | spend: other | $784.3M | $426.1M | -$358.2M (-46%) | `rule:current-operations` | E89 -$325.4M; F89 -$15.6M; G89 -$10.7M |
| 1172 | Detroit, MI | city | 2016→2017 | spend: parks_recreation | $198.5M | $556.5M | $358.0M (+180%) | `rule:capital-outlay` | F61 +$358.3M; G61 -$2.9M; E61 +$2.6M |
| 1173 | Louisville, KY | city | 2018→2019 | spend: sewerage_solid_waste | $30.2M | $386.4M | $356.2M (+1180%) | `rule:capital-outlay` | G80 +$359.6M; E81 -$4.4M; F81 +$940K |
| 1174 | Georgia | state | 2023→2024 | spend: housing_community_development | $1.01B | $651.3M | -$355.2M (-35%) | `rule:pandemic-programs` | E50 -$351.9M; M50 -$4.2M; F50 +$908K |
| 1175 | Hawaii | state | 2013→2014 | spend: other | $1.39B | $1.75B | $354.7M (+25%) | `rule:current-operations` | E89 +$191.3M; E66 +$50.8M; G01 +$44.9M |
| 1176 | Minnesota | state+local | 2018→2019 | rev: corporate_income_tax | $1.36B | $1.71B | $354.7M (+26%) | `rule:income-taxes` | T41 +$354.7M |
| 1177 | Minnesota | state | 2018→2019 | rev: corporate_income_tax | $1.36B | $1.71B | $354.7M (+26%) | `rule:income-taxes` | T41 +$354.7M |
| 1178 | Indianapolis, IN | city | 2014→2015 | rev: charges_fees | $1.17B | $1.52B | $352.8M (+30%) | `rule:charges` | A36 +$288.0M; A80 +$51.1M; A01 +$6.7M |
| 1179 | Newark, NJ | city | 2016→2017 | DEBT | $433.8M | $786.4M | $352.5M (+81%) | `rule:census-imputed` | 49U +$262.7M (imputed); 64V +$96.3M; 44T -$6.5M (imputed) |
| 1180 | Los Angeles, CA | city | 2020→2021 | spend: sewerage_solid_waste | $1.31B | $1.67B | $351.8M (+27%) | `rule:capital-outlay` | F80 +$361.4M; E80 -$37.2M; G80 +$33.3M |
| 1181 | Nevada | state+local | 2020→2021 | spend: health | $507.1M | $858.8M | $351.8M (+69%) | `rule:current-operations` | E32 +$343.1M; G32 +$11.1M; F32 -$2.4M |
| 1182 | Wyoming | state | 2021→2022 | rev: other_taxes | $844.2M | $1.19B | $350.5M (+42%) | `rule:taxes` | T53 +$335.2M; T13 +$8.1M; T22 +$3.8M |
| 1183 | Louisville, KY | city | 2018→2019 | SPENDING TOTAL | $1.25B | $1.59B | $349.4M (+28%) | `rule:capital-outlay` | G80 +$359.6M; G12 +$30.4M; E89 -$23.0M |
| 1184 | Arizona | state+local | 2020→2021 | spend: health | $1.10B | $1.45B | $349.1M (+32%) | `rule:current-operations` | E32 +$342.2M; G32 +$6.3M; F32 +$698K |
| 1185 | Kentucky | state+local | 2020→2021 | rev: corporate_income_tax | $804.4M | $1.15B | $348.1M (+43%) | `rule:income-taxes` | T41 +$348.1M |
| 1186 | Los Angeles, CA | city | 2018→2019 | spend: government_administration | $456.2M | $803.3M | $347.1M (+76%) | `rule:current-operations` | E29 +$346.9M; E25 +$7.9M; E23 -$7.6M |
| 1187 | Massachusetts | state | 2016→2017 | spend: police | $918.5M | $571.9M | -$346.6M (-38%) | `rule:current-operations` | E62 -$322.7M; M62 -$12.4M; G62 -$11.8M |
| 1188 | Los Angeles, CA | city | 2023→2024 | spend: highways | $966.2M | $1.31B | $345.8M (+36%) | `rule:current-operations` | E44 +$235.5M; F44 +$110.3M |
| 1189 | Wyoming | state+local | 2016→2017 | rev: other_revenue | $986.1M | $1.33B | $345.7M (+35%) | `rule:interest-earnings` | U20 +$257.3M; U11 +$44.5M; U40 +$20.8M |
| 1190 | Wyoming | state | 2021→2022 | spend: k12_education | $982.9M | $1.33B | $345.4M (+35%) | `rule:current-operations` | Q12 +$345.4M |
| 1191 | Alaska | state+local | 2017→2018 | rev: other_taxes | $1.16B | $1.51B | $344.9M (+30%) | `rule:taxes` | T53 +$333.4M; T28 +$14.9M; T16 -$13.3M |
| 1192 | North Dakota | state+local | 2013→2014 | spend: highways | $1.34B | $1.68B | $343.6M (+26%) | `rule:capital-outlay` | F44 +$174.7M; E44 +$120.1M; G44 +$48.7M |
| 1193 | Virginia | state | 2020→2021 | spend: housing_community_development | $240.5M | $584.0M | $343.4M (+143%) | `rule:current-operations` | E50 +$305.3M; M50 +$38.3M; F50 -$180K |
| 1194 | Phoenix, AZ | city | 2020→2021 | rev: federal_aid | $258.5M | $601.6M | $343.1M (+133%) | `rule:federal-relief-2020-2024` | B89 +$166.3M; B94 +$111.8M; B01 +$68.0M |
| 1195 | Kansas | state | 2022→2023 | spend: interest_on_debt | $111.8M | $454.4M | $342.6M (+306%) | `rule:interest-paid` | I89 +$342.6M |
| 1196 | Houston, TX | city | 2012→2013 | spend: interest_on_debt | $492.5M | $832.1M | $339.6M (+69%) | `rule:interest-paid` | I89 +$339.6M |
| 1197 | Virginia | state+local | 2017→2018 | rev: corporate_income_tax | $827.0M | $1.17B | $338.6M (+41%) | `rule:income-taxes` | T41 +$338.6M |
| 1198 | Virginia | state | 2017→2018 | rev: corporate_income_tax | $827.0M | $1.17B | $338.6M (+41%) | `rule:income-taxes` | T41 +$338.6M |
| 1199 | Arizona | state | 2020→2021 | spend: health | $696.8M | $1.04B | $338.5M (+49%) | `rule:current-operations` | E32 +$341.4M; M32 -$7.4M; G32 +$4.6M |
| 1200 | New Mexico | state+local | 2021→2022 | rev: corporate_income_tax | $152.7M | $490.8M | $338.1M (+221%) | `rule:income-taxes` | T41 +$338.1M |
| 1201 | New Mexico | state | 2021→2022 | rev: corporate_income_tax | $152.7M | $490.8M | $338.1M (+221%) | `rule:income-taxes` | T41 +$338.1M |
| 1202 | Washington | state+local | 2018→2019 | spend: fire | $1.19B | $1.53B | $338.0M (+28%) | `rule:current-operations` | E24 +$274.9M; F24 +$63.4M; G24 -$316K |
| 1203 | Alaska | state | 2017→2018 | rev: other_taxes | $1.00B | $1.34B | $337.3M (+34%) | `rule:taxes` | T53 +$332.9M; T28 +$14.9M; T16 -$12.1M |
| 1204 | San Diego, CA | city | 2021→2022 | rev: charges_fees | $1.32B | $1.66B | $337.2M (+26%) | `rule:charges` | A89 +$293.1M; A80 +$31.8M; A81 +$7.0M |
| 1205 | Houston, TX | city | 2021→2022 | rev: charges_fees | $1.11B | $1.44B | $336.8M (+30%) | `rule:charges` | A01 +$198.7M; A80 +$132.1M; A61 +$7.0M |
| 1206 | Detroit, MI | city | 2017→2018 | spend: parks_recreation | $556.5M | $220.1M | -$336.4M (-60%) | `rule:capital-outlay` | F61 -$343.8M; E61 +$7.5M; G61 -$48K |
| 1207 | District of Columbia | state+local | 2021→2022 | spend: health | $1.34B | $999.8M | -$335.6M (-25%) | `rule:pandemic-programs` | E32 -$338.7M; F32 +$5.0M; G32 -$1.9M |
| 1208 | District of Columbia | state+local | 2022→2023 | spend: health | $999.8M | $664.3M | -$335.5M (-34%) | `rule:pandemic-programs` | E32 -$274.2M; F32 -$61.4M |
| 1209 | Alaska | state | 2019→2020 | spend: other | $1.20B | $1.54B | $335.5M (+28%) | `rule:current-operations` | M89 +$333.3M; F01 -$75.7M; E89 +$74.8M |
| 1210 | Washington | state | 2022→2023 | spend: natural_resources | $1.04B | $1.37B | $335.1M (+32%) | `rule:current-operations` | E59 +$144.4M; M59 +$121.8M; F59 +$69.0M |
| 1211 | Delaware | state+local | 2022→2023 | spend: government_administration | $909.0M | $1.24B | $335.0M (+37%) | `rule:current-operations` | E23 +$261.4M; E29 +$45.0M; E25 +$24.4M |
| 1212 | Connecticut | state+local | 2023→2024 | spend: housing_community_development | $872.4M | $1.21B | $334.5M (+38%) | `rule:capital-outlay` | F50 +$201.5M; E50 +$133.0M |
| 1213 | Maine | state | 2020→2021 | spend: k12_education | $1.17B | $1.50B | $334.4M (+29%) | `rule:current-operations` | Q12 +$203.7M; M12 +$130.3M; E12 +$526K |
| 1214 | Austin, TX | city | 2020→2021 | rev: property_tax | $605.0M | $937.4M | $332.4M (+55%) | `rule:census-imputed` | T01 +$332.4M (imputed) |
| 1215 | Massachusetts | state | 2023→2024 | spend: natural_resources | $365.6M | $697.9M | $332.2M (+91%) | `rule:current-operations` | E59 +$267.3M; M59 +$60.5M; F59 +$4.5M |
| 1216 | North Dakota | state+local | 2022→2023 | spend: highways | $1.23B | $1.57B | $331.9M (+27%) | `rule:capital-outlay` | F44 +$249.7M; E44 +$82.3M |
| 1217 | Delaware | state | 2022→2023 | spend: government_administration | $740.9M | $1.07B | $331.1M (+45%) | `rule:current-operations` | E23 +$257.0M; E29 +$32.9M; E25 +$24.5M |
| 1218 | Oregon | state | 2020→2021 | rev: corporate_income_tax | $892.5M | $1.22B | $331.0M (+37%) | `rule:income-taxes` | T41 +$331.0M |
| 1219 | Denver, CO | city | 2020→2021 | rev: charges_fees | $1.27B | $1.60B | $330.9M (+26%) | `rule:charges` | A01 +$208.7M; A61 +$48.9M; A89 +$44.1M |
| 1220 | Denver, CO | city | 2019→2020 | rev: federal_aid | $16.1M | $345.9M | $329.9M (+2054%) | `rule:federal-relief-2020-2024` | B01 +$287.5M; B79 +$20.5M; B50 +$14.2M |
| 1221 | Michigan | state+local | 2019→2020 | rev: corporate_income_tax | $1.14B | $812.8M | -$329.8M (-29%) | `rule:income-taxes` | T41 -$329.8M |
| 1222 | Michigan | state | 2019→2020 | rev: corporate_income_tax | $1.14B | $812.8M | -$329.8M (-29%) | `rule:income-taxes` | T41 -$329.8M |
| 1223 | South Dakota | state | 2020→2021 | spend: other | $446.3M | $775.7M | $329.4M (+74%) | `rule:current-operations` | M89 +$236.7M; E89 +$42.7M; F01 +$34.6M |
| 1224 | Kansas | state | 2023→2024 | spend: interest_on_debt | $454.4M | $125.2M | -$329.2M (-72%) | `rule:interest-paid` | I89 -$329.2M |
| 1225 | San Diego, CA | city | 2018→2019 | spend: government_administration | $228.8M | $557.6M | $328.7M (+144%) | `rule:current-operations` | E29 +$290.3M; E25 +$24.1M; E23 +$9.4M |
| 1226 | Maryland | state+local | 2022→2023 | spend: parks_recreation | $1.27B | $1.60B | $328.5M (+26%) | `rule:current-operations` | E61 +$264.4M; F61 +$64.1M |
| 1227 | Indiana | state+local | 2017→2018 | rev: corporate_income_tax | $1.03B | $698.7M | -$326.8M (-32%) | `rule:income-taxes` | T41 -$326.8M |
| 1228 | Indiana | state | 2017→2018 | rev: corporate_income_tax | $1.03B | $698.7M | -$326.8M (-32%) | `rule:income-taxes` | T41 -$326.8M |
| 1229 | Indiana | state+local | 2012→2013 | spend: parks_recreation | $698.3M | $372.6M | -$325.7M (-47%) | `rule:capital-outlay` | F61 -$259.3M; E61 -$34.3M; G61 -$32.2M |
| 1230 | Washington | state | 2016→2017 | spend: government_administration | $1.22B | $899.0M | -$325.4M (-27%) | `rule:current-operations` | E31 -$177.0M; E23 -$96.3M; G31 -$29.9M |
| 1231 | Alaska | state+local | 2020→2021 | spend: health | $267.1M | $591.7M | $324.6M (+122%) | `rule:pandemic-programs` | E32 +$324.0M; G32 +$1.4M; F32 -$781K |
| 1232 | Missouri | state | 2021→2022 | spend: housing_community_development | $280.6M | $605.0M | $324.5M (+116%) | `rule:current-operations` | E50 +$311.8M; M50 +$12.6M; F50 +$23K |
| 1233 | Honolulu, HI | city | 2020→2021 | rev: federal_aid | $162.1M | $486.5M | $324.4M (+200%) | `rule:federal-relief-2020-2024` | B42 +$253.0M; B94 +$74.7M; B50 -$1.5M |
| 1234 | Maine | state+local | 2023→2024 | rev: other_revenue | $895.0M | $1.22B | $324.2M (+36%) | `rule:misc-revenue` | U99 +$146.4M; U20 +$86.9M; U30 +$45.7M |
| 1235 | Missouri | state+local | 2020→2021 | rev: corporate_income_tax | $452.8M | $777.0M | $324.2M (+72%) | `rule:income-taxes` | T41 +$324.2M |
| 1236 | Georgia | state+local | 2015→2016 | spend: parks_recreation | $810.4M | $1.13B | $323.9M (+40%) | `rule:capital-outlay` | F61 +$222.9M; E61 +$53.3M; G61 +$47.7M |
| 1237 | Charlotte, NC | city | 2021→2022 | spend: sewerage_solid_waste | $167.9M | $491.3M | $323.3M (+193%) | `rule:capital-outlay` | F80 +$280.1M; E80 +$56.1M; G81 -$9.0M |
| 1238 | Atlanta, GA | city | 2017→2018 | rev: local_aid | $252.4M | $575.2M | $322.8M (+128%) | `rule:state-local-aid` | D46 +$312.6M; D89 +$89.5M; D30 -$79.3M |
| 1239 | Missouri | state | 2020→2021 | rev: corporate_income_tax | $364.5M | $686.9M | $322.4M (+88%) | `rule:income-taxes` | T41 +$322.4M |
| 1240 | Utah | state | 2020→2021 | spend: health | $530.0M | $851.6M | $321.5M (+61%) | `rule:current-operations` | M32 +$175.4M; E32 +$73.2M; G32 +$72.9M |
| 1241 | Tennessee | state+local | 2021→2022 | spend: parks_recreation | $582.8M | $904.1M | $321.3M (+55%) | `rule:capital-outlay` | F61 +$262.9M; E61 +$96.5M; G61 -$38.1M |
| 1242 | Baltimore, MD | city | 2014→2015 | spend: sewerage_solid_waste | $241.2M | $562.1M | $320.9M (+133%) | `rule:capital-outlay` | F81 +$310.7M; E81 +$7.6M; E80 +$2.6M |
| 1243 | Minnesota | state | 2012→2013 | spend: interest_on_debt | $898.3M | $579.5M | -$318.7M (-35%) | `rule:interest-paid` | I89 -$318.7M |
| 1244 | Missouri | state+local | 2021→2022 | spend: housing_community_development | $836.6M | $1.15B | $317.4M (+38%) | `rule:current-operations` | E50 +$314.8M; F50 +$5.5M; G50 -$2.9M |
| 1245 | Georgia | state+local | 2022→2023 | spend: parks_recreation | $1.03B | $1.35B | $317.2M (+31%) | `rule:current-operations` | E61 +$179.8M; F61 +$137.3M |
| 1246 | Seattle, WA | city | 2020→2021 | rev: other_taxes | $708.4M | $1.02B | $315.6M (+45%) | `rule:taxes` | T99 +$248.3M; T51 +$35.5M; T19 +$22.0M |
| 1247 | New Hampshire | state | 2021→2022 | spend: other | $987.7M | $672.7M | -$315.0M (-32%) | `rule:pandemic-programs` | E89 -$321.1M; E21 +$26.2M; E66 -$24.9M |
| 1248 | Chicago, IL | city | 2014→2015 | spend: interest_on_debt | $992.0M | $1.31B | $314.9M (+32%) | `rule:interest-paid` | I89 +$314.9M |
| 1249 | Chicago, IL | city | 2022→2023 | spend: interest_on_debt | $989.6M | $1.30B | $314.7M (+32%) | `rule:interest-paid` | I89 +$314.7M |
| 1250 | Nevada | state+local | 2023→2024 | spend: sewerage_solid_waste | $576.5M | $890.5M | $314.0M (+54%) | `rule:capital-outlay` | F80 +$244.6M; E80 +$70.7M; F81 -$1.9M |
| 1251 | San Francisco, CA | city | 2020→2021 | spend: sewerage_solid_waste | $523.2M | $210.7M | -$312.6M (-60%) | `rule:capital-outlay` | F80 -$337.3M; E80 +$24.7M |
| 1252 | Philadelphia, PA | city | 2022→2023 | rev: other_taxes | $614.5M | $925.9M | $311.4M (+51%) | `rule:taxes` | T51 +$232.9M; T19 +$47.3M; T11 +$23.1M |
| 1253 | North Dakota | state | 2017→2018 | spend: highways | $1.06B | $752.3M | -$311.4M (-29%) | `rule:capital-outlay` | F44 -$179.8M; M44 -$103.2M; E44 -$25.7M |
| 1254 | Kansas City, MO | city | 2022→2023 | spend: other | $640.8M | $330.2M | -$310.6M (-48%) | `rule:capital-outlay` | F01 -$307.5M; E01 +$16.1M; M89 -$13.6M |
| 1255 | Memphis, TN | city | 2023→2024 | rev: state_aid | $169.7M | $479.6M | $309.8M (+183%) | `finding:memphis-2024-revenue` | C89 +$309.8M |
| 1256 | North Carolina | state+local | 2016→2017 | rev: corporate_income_tax | $1.07B | $757.0M | -$309.5M (-29%) | `rule:income-taxes` | T41 -$309.5M |
| 1257 | North Carolina | state | 2016→2017 | rev: corporate_income_tax | $1.07B | $757.0M | -$309.5M (-29%) | `rule:income-taxes` | T41 -$309.5M |
| 1258 | San Antonio, TX | city | 2011→2012 | rev: other_revenue | $143.8M | $453.2M | $309.4M (+215%) | `rule:misc-revenue` | U99 +$317.4M; U20 -$7.9M; U50 -$2.9M |
| 1259 | Philadelphia, PA | city | 2012→2013 | rev: federal_aid | $497.0M | $806.3M | $309.3M (+62%) | `rule:federal-aid` | B89 +$471.4M; B79 -$118.4M; B50 -$50.1M |
| 1260 | Florida | state | 2020→2021 | spend: housing_community_development | $455.6M | $764.8M | $309.2M (+68%) | `rule:current-operations` | M50 +$195.3M; E50 +$113.9M; G50 +$6K |
| 1261 | District of Columbia | state+local | 2016→2017 | spend: housing_community_development | $679.0M | $988.1M | $309.1M (+46%) | `rule:current-operations` | E50 +$299.8M; F50 +$11.2M; G50 -$1.8M |
| 1262 | Delaware | state | 2015→2016 | rev: other_revenue | $918.3M | $1.23B | $308.8M (+34%) | `rule:misc-revenue` | U99 +$305.6M; U11 -$5.4M; U30 +$4.2M |
| 1263 | Alaska | state+local | 2017→2018 | spend: government_administration | $930.1M | $1.24B | $307.3M (+33%) | `rule:current-operations` | E23 +$108.5M; E29 +$80.0M; E25 +$62.6M |
| 1264 | Delaware | state+local | 2015→2016 | rev: other_revenue | $1.12B | $1.43B | $305.8M (+27%) | `rule:misc-revenue` | U99 +$300.3M; U01 +$5.7M; U11 -$5.2M |
| 1265 | San Diego, CA | city | 2020→2021 | spend: housing_community_development | $389.3M | $694.5M | $305.2M (+78%) | `rule:current-operations` | E50 +$194.1M; F50 +$111.3M; G50 -$216K |
| 1266 | Michigan | state+local | 2014→2015 | rev: corporate_income_tax | $881.0M | $1.19B | $304.6M (+35%) | `rule:income-taxes` | T41 +$304.6M |
| 1267 | Michigan | state | 2014→2015 | rev: corporate_income_tax | $881.0M | $1.19B | $304.6M (+35%) | `rule:income-taxes` | T41 +$304.6M |
| 1268 | San Francisco, CA | city | 2019→2020 | rev: federal_aid | $574.7M | $879.2M | $304.5M (+53%) | `rule:federal-relief-2020-2024` | B89 +$125.4M; B94 +$115.1M; B01 +$30.6M |
| 1269 | Arizona | state+local | 2023→2024 | spend: parks_recreation | $1.10B | $1.41B | $303.4M (+28%) | `rule:capital-outlay` | F61 +$158.4M; E61 +$145.1M |
| 1270 | San Diego, CA | city | 2020→2021 | rev: federal_aid | $455.7M | $758.7M | $302.9M (+66%) | `rule:federal-relief-2020-2024` | B89 +$185.3M; B50 +$161.3M; B01 -$26.7M |
| 1271 | Los Angeles, CA | city | 2022→2023 | spend: housing_community_development | $732.2M | $1.03B | $302.6M (+41%) | `rule:current-operations` | E50 +$291.1M; F50 +$11.5M |
| 1272 | Indianapolis, IN | city | 2015→2016 | spend: sewerage_solid_waste | $65.9M | $368.1M | $302.2M (+458%) | `rule:capital-outlay` | F80 +$213.6M; E80 +$87.7M; E81 +$546K |
| 1273 | Los Angeles, CA | city | 2022→2023 | spend: government_administration | $1.17B | $1.47B | $301.9M (+26%) | `rule:current-operations` | E23 +$216.2M; E29 +$66.4M; E25 +$13.2M |
| 1274 | Denver, CO | city | 2021→2022 | rev: federal_aid | $518.0M | $216.2M | -$301.8M (-58%) | `rule:federal-relief-2020-2024` | B89 -$301.8M |
| 1275 | Louisville, KY | city | 2022→2023 | rev: federal_aid | $438.9M | $138.7M | -$300.2M (-68%) | `rule:federal-relief-2020-2024` | B89 -$300.2M |
| 1276 | Oklahoma | state+local | 2020→2021 | rev: corporate_income_tax | $301.6M | $601.2M | $299.6M (+99%) | `rule:income-taxes` | T41 +$299.6M |
| 1277 | Oklahoma | state | 2020→2021 | rev: corporate_income_tax | $301.6M | $601.2M | $299.6M (+99%) | `rule:income-taxes` | T41 +$299.6M |
| 1278 | West Virginia | state+local | 2018→2019 | spend: interest_on_debt | $679.1M | $379.5M | -$299.6M (-44%) | `rule:interest-paid` | I89 -$299.6M |
| 1279 | Alaska | state | 2017→2018 | spend: government_administration | $665.1M | $961.8M | $296.7M (+45%) | `rule:current-operations` | E23 +$109.4M; E29 +$69.1M; E25 +$65.0M |
| 1280 | Philadelphia, PA | city | 2018→2019 | spend: police | $677.7M | $974.2M | $296.5M (+44%) | `rule:current-operations` | E62 +$297.9M; G62 -$2.6M; F62 +$1.2M |
| 1281 | Indianapolis, IN | city | 2015→2016 | rev: state_aid | $932.7M | $1.23B | $296.4M (+32%) | `rule:state-local-aid` | C79 +$131.6M; C89 +$98.4M; C50 +$55.0M |
| 1282 | North Dakota | state | 2013→2014 | spend: highways | $1.06B | $1.36B | $296.1M (+28%) | `rule:capital-outlay` | F44 +$169.8M; E44 +$60.4M; G44 +$52.2M |
| 1283 | Nebraska | state | 2020→2021 | rev: other_revenue | $738.3M | $1.03B | $295.5M (+40%) | `rule:misc-revenue` | U99 +$292.4M; U20 -$29.6M; U50 +$17.6M |
| 1284 | Fresno, CA | city | 2023→2024 | SPENDING TOTAL | $1.05B | $1.34B | $295.4M (+28%) | `rule:capital-outlay` | F01 +$102.1M; F44 +$56.5M; E50 -$28.0M |
| 1285 | North Carolina | state | 2023→2024 | spend: parks_recreation | $327.8M | $623.0M | $295.3M (+90%) | `rule:capital-outlay` | F61 +$157.5M; E61 +$107.3M; M61 +$30.5M |
| 1286 | Kentucky | state+local | 2021→2022 | rev: corporate_income_tax | $1.15B | $1.45B | $295.2M (+26%) | `rule:income-taxes` | T41 +$295.2M |
| 1287 | Indianapolis, IN | city | 2011→2012 | spend: parks_recreation | $369.3M | $74.2M | -$295.1M (-80%) | `rule:capital-outlay` | F61 -$269.2M; G61 -$28.5M; E61 +$3.6M |
| 1288 | Kansas | state | 2012→2013 | rev: other_revenue | $1.01B | $1.31B | $294.9M (+29%) | `rule:misc-revenue` | U99 +$279.8M; U50 +$12.2M; U20 -$9.7M |
| 1289 | Arizona | state+local | 2022→2023 | spend: parks_recreation | $807.3M | $1.10B | $294.6M (+36%) | `rule:current-operations` | E61 +$246.9M; F61 +$47.6M |
| 1290 | Nevada | state | 2016→2017 | spend: highways | $706.2M | $1.00B | $294.2M (+42%) | `rule:capital-outlay` | F44 +$226.0M; E44 +$65.4M; M44 +$4.3M |
| 1291 | Wyoming | state | 2016→2017 | rev: other_revenue | $790.4M | $1.08B | $294.0M (+37%) | `rule:interest-earnings` | U20 +$240.3M; U11 +$41.2M; U99 -$23.2M |
| 1292 | Kansas | state+local | 2020→2021 | rev: corporate_income_tax | $433.9M | $727.4M | $293.5M (+68%) | `rule:income-taxes` | T41 +$293.5M |
| 1293 | Kansas | state | 2020→2021 | rev: corporate_income_tax | $433.9M | $727.4M | $293.5M (+68%) | `rule:income-taxes` | T41 +$293.5M |
| 1294 | Illinois | state | 2016→2017 | spend: corrections | $1.09B | $1.38B | $293.4M (+27%) | `rule:current-operations` | E04 +$326.9M; E05 -$31.3M; F04 -$4.9M |
| 1295 | Kentucky | state+local | 2017→2018 | rev: corporate_income_tax | $639.3M | $932.1M | $292.8M (+46%) | `rule:income-taxes` | T41 +$292.8M |
| 1296 | San Antonio, TX | city | 2012→2013 | rev: other_revenue | $453.2M | $160.5M | -$292.7M (-65%) | `rule:misc-revenue` | U99 -$287.9M; U20 -$5.3M; U30 -$988K |
| 1297 | Utah | state | 2021→2022 | spend: other | $912.8M | $1.21B | $292.6M (+32%) | `rule:current-operations` | E89 +$173.2M; M89 +$55.0M; M30 +$18.0M |
| 1298 | Rhode Island | state+local | 2021→2022 | spend: housing_community_development | $265.9M | $557.0M | $291.1M (+109%) | `rule:current-operations` | E50 +$289.0M; F50 +$8.5M; G50 -$6.4M |
| 1299 | Kentucky | state | 2017→2018 | rev: corporate_income_tax | $458.6M | $749.5M | $290.9M (+63%) | `rule:income-taxes` | T41 +$290.9M |
| 1300 | West Virginia | state | 2018→2019 | spend: interest_on_debt | $588.9M | $298.3M | -$290.7M (-49%) | `rule:interest-paid` | I89 -$290.7M |
| 1301 | Nevada | state+local | 2023→2024 | spend: parks_recreation | $774.0M | $1.06B | $290.2M (+37%) | `rule:capital-outlay` | F61 +$192.1M; E61 +$98.0M |
| 1302 | Arizona | state | 2014→2015 | rev: local_aid | $401.9M | $111.9M | -$290.1M (-72%) | `rule:state-local-aid` | D79 -$185.1M; D42 -$66.2M; D46 -$29.1M |
| 1303 | Houston, TX | city | 2020→2021 | rev: federal_aid | $293.9M | $584.0M | $290.0M (+99%) | `rule:federal-relief-2020-2024` | B01 +$193.5M; B50 +$191.0M; B89 -$137.6M |
| 1304 | Alaska | state | 2015→2016 | rev: other_taxes | $1.01B | $717.7M | -$289.9M (-29%) | `rule:taxes` | T53 -$299.0M; T24 +$8.5M; T29 -$7.0M |
| 1305 | Louisiana | state+local | 2021→2022 | spend: housing_community_development | $584.9M | $874.3M | $289.4M (+49%) | `rule:current-operations` | E50 +$267.4M; F50 +$36.9M; G50 -$14.9M |
| 1306 | Maine | state+local | 2022→2023 | rev: other_revenue | $605.7M | $895.0M | $289.3M (+48%) | `rule:misc-revenue` | U99 +$168.8M; U20 +$94.5M; U50 +$11.6M |
| 1307 | North Dakota | state+local | 2014→2015 | spend: public_welfare | $1.15B | $1.44B | $288.7M (+25%) | `rule:medicaid-welfare` | E74 +$268.1M; E79 +$15.5M; E75 +$3.0M |
| 1308 | Hawaii | state+local | 2014→2015 | rev: other_revenue | $1.06B | $1.34B | $288.6M (+27%) | `rule:misc-revenue` | U99 +$287.8M; U20 +$20.5M; U01 -$18.6M |
| 1309 | Alaska | state+local | 2021→2022 | rev: corporate_income_tax | $125.0M | $413.2M | $288.2M (+231%) | `rule:income-taxes` | T41 +$288.2M |
| 1310 | Alaska | state | 2021→2022 | rev: corporate_income_tax | $125.0M | $413.2M | $288.2M (+231%) | `rule:income-taxes` | T41 +$288.2M |
| 1311 | San Diego, CA | city | 2020→2021 | spend: other | $447.4M | $734.9M | $287.5M (+64%) | `rule:current-operations` | E89 +$230.0M; G89 +$49.3M; F89 +$36.1M |
| 1312 | Kentucky | state | 2020→2021 | rev: corporate_income_tax | $639.2M | $926.1M | $286.9M (+45%) | `rule:income-taxes` | T41 +$286.9M |
| 1313 | Washington | state | 2013→2014 | spend: government_administration | $854.3M | $1.14B | $286.5M (+34%) | `rule:current-operations` | E31 +$257.5M; M23 +$36.8M; G31 -$12.8M |
| 1314 | Alaska | state+local | 2016→2017 | rev: other_taxes | $874.8M | $1.16B | $286.0M (+33%) | `rule:taxes` | T53 +$260.7M; T19 +$12.2M; T27 +$9.2M |
| 1315 | San Antonio, TX | city | 2019→2020 | rev: state_aid | $158.2M | $444.0M | $285.8M (+181%) | `rule:state-local-aid` | C42 +$289.3M; C89 -$6.0M; C79 +$3.6M |
| 1316 | South Carolina | state+local | 2021→2022 | spend: housing_community_development | $563.7M | $849.2M | $285.5M (+51%) | `rule:current-operations` | E50 +$266.6M; F50 +$41.2M; G50 -$22.2M |
| 1317 | North Dakota | state | 2014→2015 | spend: public_welfare | $1.10B | $1.39B | $285.2M (+26%) | `rule:medicaid-welfare` | E74 +$268.6M; E79 +$9.2M; E75 +$3.0M |
| 1318 | Indiana | state+local | 2012→2013 | spend: housing_community_development | $1.11B | $829.3M | -$283.6M (-25%) | `rule:current-operations` | E50 -$276.4M; F50 -$15.1M; G50 +$7.9M |
| 1319 | Tennessee | state+local | 2020→2021 | spend: housing_community_development | $855.5M | $1.14B | $283.0M (+33%) | `rule:current-operations` | E50 +$291.8M; F50 -$6.8M; G50 -$1.9M |
| 1320 | Alaska | state | 2016→2017 | rev: other_taxes | $717.7M | $1.00B | $282.6M (+39%) | `rule:taxes` | T53 +$261.4M; T19 +$9.0M; T27 +$8.5M |
| 1321 | Virginia | state | 2012→2013 | spend: health | $1.06B | $1.34B | $281.9M (+27%) | `rule:current-operations` | E32 +$245.0M; M32 +$33.9M; G32 +$2.8M |
| 1322 | Salt Lake City, UT | city | 2016→2017 | SPENDING TOTAL | $535.5M | $816.8M | $281.3M (+53%) | `finding:salt-lake-city-airport` | F01 +$144.0M; E32 +$31.4M (imputed); E89 +$24.8M |
| 1323 | Los Angeles, CA | city | 2019→2020 | spend: highways | $530.7M | $811.4M | $280.7M (+53%) | `rule:capital-outlay` | F44 +$171.4M; E44 +$109.3M |
| 1324 | Ohio | state+local | 2023→2024 | rev: corporate_income_tax | $320.6M | $601.2M | $280.5M (+87%) | `rule:income-taxes` | T41 +$280.5M |
| 1325 | Denver, CO | city | 2020→2021 | rev: sales_tax | $747.7M | $1.03B | $280.1M (+37%) | `rule:taxes` | T09 +$280.1M |
| 1326 | Detroit, MI | city | 2014→2015 | spend: sewerage_solid_waste | $640.7M | $361.3M | -$279.4M (-44%) | `rule:current-operations` | E80 -$319.9M; F80 +$24.1M; E81 +$15.2M |
| 1327 | Kentucky | state+local | 2020→2021 | spend: health | $807.6M | $1.09B | $278.6M (+34%) | `rule:current-operations` | E32 +$273.2M; G32 +$6.1M; F32 -$766K |
| 1328 | Rhode Island | state+local | 2020→2021 | spend: health | $420.0M | $697.6M | $277.6M (+66%) | `rule:current-operations` | E32 +$275.1M; G32 +$2.5M; F32 +$17K |
| 1329 | Kansas | state+local | 2023→2024 | spend: interest_on_debt | $930.8M | $653.3M | -$277.4M (-30%) | `rule:interest-paid` | I89 -$277.4M |
| 1330 | North Carolina | state+local | 2022→2023 | spend: natural_resources | $900.4M | $1.18B | $277.1M (+31%) | `rule:current-operations` | E59 +$201.6M; F59 +$75.5M |
| 1331 | Houston, TX | city | 2014→2015 | rev: property_tax | $1.01B | $1.28B | $276.4M (+27%) | `rule:taxes` | T01 +$276.4M |
| 1332 | Rhode Island | state | 2020→2021 | spend: health | $399.9M | $676.1M | $276.2M (+69%) | `rule:current-operations` | E32 +$273.2M; G32 +$3.0M; F32 +$17K |
| 1333 | Jacksonville, FL | city | 2019→2020 | rev: federal_aid | $88.8M | $364.9M | $276.1M (+311%) | `rule:federal-relief-2020-2024` | B89 +$259.6M; B01 +$11.6M; B79 +$10.5M |
| 1334 | Houston, TX | city | 2022→2023 | rev: local_aid | $490.1M | $214.5M | -$275.6M (-56%) | `rule:state-local-aid` | D89 -$275.6M |
| 1335 | Louisiana | state | 2023→2024 | spend: natural_resources | $1.08B | $1.36B | $275.1M (+25%) | `rule:capital-outlay` | F59 +$195.1M; E59 +$78.3M; M59 +$1.7M |
| 1336 | Philadelphia, PA | city | 2022→2023 | rev: federal_aid | $757.1M | $1.03B | $274.9M (+36%) | `rule:federal-relief-2020-2024` | B89 +$274.9M |
| 1337 | Arkansas | state | 2019→2020 | spend: other | $840.3M | $1.11B | $274.5M (+33%) | `rule:current-operations` | M89 +$257.3M; E89 +$15.1M; E21 -$10.2M |
| 1338 | Wyoming | state | 2021→2022 | DEBT | $924.2M | $1.20B | $273.2M (+30%) | `rule:borrowing` | 49U +$1.1B; 44T -$832.5M |
| 1339 | Detroit, MI | city | 2013→2014 | spend: sewerage_solid_waste | $367.7M | $640.7M | $273.1M (+74%) | `rule:current-operations` | E80 +$254.9M; F80 +$16.9M; E81 +$1.4M |
| 1340 | Fresno, CA | city | 2022→2023 | REVENUE TOTAL | $972.0M | $1.24B | $272.1M (+28%) | `rule:unexplained` | C89 +$102.8M; B89 +$70.1M; T99 +$45.7M |
| 1341 | Atlanta, GA | city | 2023→2024 | spend: interest_on_debt | $168.9M | $440.3M | $271.5M (+161%) | `finding:atlanta-2024-interest` | I89 +$271.5M |
| 1342 | South Carolina | state | 2023→2024 | spend: housing_community_development | $527.9M | $256.5M | -$271.4M (-51%) | `rule:pandemic-programs` | E50 -$271.0M; M50 -$250K; F50 -$132K |
| 1343 | Connecticut | state+local | 2020→2021 | spend: health | $1.04B | $1.31B | $270.7M (+26%) | `rule:current-operations` | E32 +$273.3M; G32 -$2.7M; F32 +$122K |
| 1344 | Minnesota | state+local | 2023→2024 | spend: natural_resources | $976.0M | $1.25B | $270.7M (+28%) | `rule:current-operations` | E59 +$191.7M; F59 +$79.1M |
| 1345 | Nevada | state | 2022→2023 | rev: other_revenue | $753.3M | $1.02B | $269.8M (+36%) | `rule:misc-revenue` | U99 +$409.3M; U20 -$156.0M; U11 +$15.5M |
| 1346 | Kansas | state+local | 2021→2022 | spend: housing_community_development | $240.1M | $509.8M | $269.7M (+112%) | `rule:pandemic-programs` | E50 +$237.7M; F50 +$35.3M; G50 -$3.3M |
| 1347 | Massachusetts | state+local | 2023→2024 | spend: natural_resources | $361.0M | $630.2M | $269.1M (+75%) | `rule:current-operations` | E59 +$264.5M; F59 +$4.6M |
| 1348 | Denver, CO | city | 2015→2016 | spend: other | $834.7M | $1.10B | $268.5M (+32%) | `rule:capital-outlay` | F89 +$129.8M; E89 +$79.3M; E01 +$38.5M |
| 1349 | Sacramento, CA | city | 2016→2017 | SPENDING TOTAL | $1.05B | $781.6M | -$268.0M (-26%) | `rule:capital-outlay` | F61 -$199.8M; F44 -$71.8M; E44 -$45.1M |
| 1350 | Maryland | state+local | 2018→2019 | rev: corporate_income_tax | $1.03B | $1.30B | $267.9M (+26%) | `rule:income-taxes` | T41 +$267.9M |
| 1351 | Maryland | state | 2018→2019 | rev: corporate_income_tax | $1.03B | $1.30B | $267.9M (+26%) | `rule:income-taxes` | T41 +$267.9M |
| 1352 | Dallas, TX | city | 2019→2020 | rev: federal_aid | $95.2M | $362.9M | $267.6M (+281%) | `rule:federal-relief-2020-2024` | B42 +$295.5M; B01 -$30.7M; B50 +$4.4M |
| 1353 | Georgia | state+local | 2018→2019 | rev: corporate_income_tax | $1.00B | $1.27B | $267.0M (+27%) | `rule:income-taxes` | T41 +$267.0M |
| 1354 | Georgia | state | 2018→2019 | rev: corporate_income_tax | $1.00B | $1.27B | $267.0M (+27%) | `rule:income-taxes` | T41 +$267.0M |
| 1355 | Fresno, CA | city | 2016→2017 | DEBT | $939.6M | $1.21B | $266.7M (+28%) | `rule:borrowing` | 49U +$268.6M; 44T -$1.9M (imputed) |
| 1356 | Kentucky | state+local | 2012→2013 | spend: sewerage_solid_waste | $989.7M | $723.4M | -$266.3M (-27%) | `rule:capital-outlay` | F80 -$209.3M; G80 -$44.4M; E81 -$12.5M |
| 1357 | Oregon | state | 2012→2013 | spend: natural_resources | $176.5M | $442.6M | $266.1M (+151%) | `rule:current-operations` | E59 +$252.1M; M59 +$5.4M; F59 +$4.9M |
| 1358 | Nebraska | state+local | 2017→2018 | spend: hospitals | $1.05B | $783.2M | -$265.6M (-25%) | `rule:current-operations` | E36 -$266.6M; F36 +$12.4M; G36 -$11.3M |
| 1359 | Atlanta, GA | city | 2016→2017 | rev: charges_fees | $804.7M | $1.07B | $265.2M (+33%) | `rule:charges` | A01 +$239.6M; A89 +$9.1M; A81 +$8.2M |
| 1360 | Sacramento, CA | city | 2020→2021 | spend: other | $186.8M | $451.6M | $264.8M (+142%) | `rule:capital-outlay` | F89 +$181.7M; E89 +$88.4M; E66 -$7.6M |
| 1361 | Fresno, CA | city | 2020→2021 | SPENDING TOTAL | $615.2M | $879.6M | $264.4M (+43%) | `rule:current-operations` | F44 +$42.1M; F01 +$39.2M; E89 +$30.8M |
| 1362 | Minnesota | state | 2012→2013 | spend: hospitals | $518.0M | $255.0M | -$263.0M (-51%) | `rule:current-operations` | E36 -$257.4M; G36 -$5.8M; F36 +$246K |
| 1363 | Newark, NJ | city | 2020→2021 | DEBT | $150.8M | $413.5M | $262.6M (+174%) | `rule:borrowing` | 49U +$265.2M; 44T -$2.0M (imputed); 64V -$489K |
| 1364 | Arizona | state+local | 2021→2022 | rev: corporate_income_tax | $914.3M | $1.18B | $262.2M (+29%) | `rule:income-taxes` | T41 +$262.2M |
| 1365 | Ohio | state | 2013→2014 | rev: corporate_income_tax | $262.2M | $0K | -$262.2M (-100%) | `rule:income-taxes` | T41 -$262.2M |
| 1366 | Tennessee | state | 2012→2013 | spend: health | $872.9M | $610.8M | -$262.2M (-30%) | `rule:current-operations` | E32 -$269.0M; M32 +$3.6M; G32 +$3.1M |
| 1367 | Indiana | state | 2023→2024 | spend: corrections | $896.0M | $1.16B | $261.3M (+29%) | `rule:capital-outlay` | F04 +$223.5M; E04 +$34.5M; E05 +$2.6M |
| 1368 | New York | state | 2020→2021 | spend: sewerage_solid_waste | $404.4M | $144.6M | -$259.8M (-64%) | `rule:current-operations` | M80 -$255.0M; M81 -$11.4M; E81 +$6.6M |
| 1369 | Indianapolis, IN | city | 2022→2023 | rev: state_aid | $952.7M | $1.21B | $259.4M (+27%) | `rule:census-imputed` | C89 +$259.4M (imputed) |
| 1370 | Wisconsin | state | 2015→2016 | spend: natural_resources | $780.9M | $521.9M | -$259.0M (-33%) | `rule:current-operations` | E59 -$216.5M; M59 -$34.1M; G59 -$9.6M |
| 1371 | Oregon | state+local | 2012→2013 | spend: natural_resources | $293.3M | $551.3M | $258.0M (+88%) | `rule:current-operations` | E59 +$250.1M; F59 +$12.4M; G59 -$4.5M |
| 1372 | Seattle, WA | city | 2020→2021 | spend: other | $422.5M | $680.3M | $257.8M (+61%) | `rule:census-2022-codes` | M89 +$186.3M; E89 +$62.4M; E66 +$27.7M |
| 1373 | Arizona | state | 2021→2022 | rev: corporate_income_tax | $906.0M | $1.16B | $257.5M (+28%) | `rule:income-taxes` | T41 +$257.5M |
| 1374 | Mississippi | state | 2015→2016 | rev: other_revenue | $562.1M | $819.1M | $257.0M (+46%) | `rule:misc-revenue` | U99 +$219.7M; U50 +$44.2M; U20 -$8.9M |
| 1375 | Oregon | state | 2021→2022 | spend: natural_resources | $555.3M | $812.1M | $256.8M (+46%) | `rule:current-operations` | E59 +$242.3M; F59 +$12.3M; M59 +$8.6M |
| 1376 | South Carolina | state | 2021→2022 | spend: housing_community_development | $199.4M | $455.6M | $256.2M (+128%) | `rule:pandemic-programs` | E50 +$254.4M; M50 +$1.8M; F50 +$249K |
| 1377 | Hawaii | state+local | 2012→2013 | rev: other_revenue | $731.3M | $987.1M | $255.9M (+35%) | `rule:misc-revenue` | U99 +$229.1M; U20 +$9.7M; U01 +$8.2M |
| 1378 | Kansas | state+local | 2016→2017 | spend: health | $420.8M | $676.5M | $255.7M (+61%) | `rule:current-operations` | E32 +$253.8M; F32 +$1.6M; G32 +$270K |
| 1379 | Phoenix, AZ | city | 2018→2019 | spend: police | $457.5M | $712.6M | $255.1M (+56%) | `rule:current-operations` | E62 +$252.3M; G62 +$2.1M; F62 +$645K |
| 1380 | San Francisco, CA | city | 2023→2024 | spend: housing_community_development | $594.0M | $848.9M | $254.9M (+43%) | `rule:current-operations` | E50 +$252.1M; F50 +$2.9M |
| 1381 | Colorado | state+local | 2017→2018 | rev: corporate_income_tax | $528.5M | $782.7M | $254.1M (+48%) | `rule:income-taxes` | T41 +$254.1M |
| 1382 | Colorado | state | 2017→2018 | rev: corporate_income_tax | $528.5M | $782.7M | $254.1M (+48%) | `rule:income-taxes` | T41 +$254.1M |
| 1383 | Delaware | state+local | 2016→2017 | spend: highways | $586.1M | $840.0M | $253.9M (+43%) | `rule:capital-outlay` | F45 +$229.9M; F44 +$27.4M; G44 -$13.7M |
| 1384 | Baltimore, MD | city | 2023→2024 | spend: sewerage_solid_waste | $631.0M | $884.6M | $253.7M (+40%) | `rule:current-operations` | E81 +$117.3M; F80 +$108.2M; E80 +$29.9M |
| 1385 | Wyoming | state+local | 2021→2022 | rev: sales_tax | $827.3M | $1.08B | $252.7M (+31%) | `rule:taxes` | T09 +$252.7M |
| 1386 | Rhode Island | state | 2021→2022 | spend: housing_community_development | $93.2M | $345.3M | $252.1M (+270%) | `rule:current-operations` | E50 +$252.1M; F50 +$9K; G50 -$8K |
| 1387 | Oklahoma | state | 2020→2021 | spend: government_administration | $769.9M | $1.02B | $251.5M (+33%) | `rule:current-operations` | E29 +$85.0M; G29 +$70.3M; E23 +$65.3M |
| 1388 | West Virginia | state | 2021→2022 | spend: government_administration | $651.9M | $903.4M | $251.5M (+39%) | `rule:current-operations` | E29 +$163.3M; E23 +$47.3M; E25 +$42.3M |
| 1389 | Indianapolis, IN | city | 2014→2015 | rev: state_aid | $681.4M | $932.7M | $251.3M (+37%) | `rule:state-local-aid` | C79 +$183.9M; C50 -$69.2M; C89 +$59.8M |
| 1390 | Louisiana | state | 2015→2016 | rev: local_aid | $33.3M | $284.0M | $250.7M (+753%) | `rule:state-local-aid` | D79 +$213.2M; D46 +$19.9M; D89 +$16.6M |
| 1391 | Alaska | state | 2020→2021 | spend: health | $309.2M | $559.0M | $249.8M (+81%) | `rule:pandemic-programs` | E32 +$125.7M; M32 +$122.9M; G32 +$1.3M |
| 1392 | Chicago, IL | city | 2014→2015 | rev: property_tax | $929.8M | $1.18B | $249.6M (+27%) | `rule:taxes` | T01 +$249.6M |
| 1393 | Phoenix, AZ | city | 2023→2024 | rev: other_revenue | $346.6M | $595.8M | $249.2M (+72%) | `rule:census-imputed` | U20 +$221.7M (imputed); U99 +$47.3M; U11 -$21.8M |
| 1394 | Kentucky | state | 2020→2021 | spend: health | $536.2M | $785.3M | $249.1M (+46%) | `rule:current-operations` | E32 +$213.8M; M32 +$28.7M; G32 +$7.3M |
| 1395 | San Francisco, CA | city | 2016→2017 | spend: hospitals | $947.9M | $1.20B | $248.9M (+26%) | `rule:current-operations` | E36 +$252.1M; G36 -$2.3M; F36 -$857K |
| 1396 | Salt Lake City, UT | city | 2017→2018 | spend: other | $528.2M | $776.9M | $248.7M (+47%) | `finding:salt-lake-city-airport` | F01 +$248.0M; F89 +$17.1M; E89 -$11.2M |
| 1397 | New York City, NY | city | 2014→2015 | rev: local_aid | $861.4M | $612.8M | -$248.6M (-29%) | `rule:state-local-aid` | D21 -$270.8M; D89 +$22.3M |
| 1398 | Baltimore, MD | city | 2017→2018 | spend: other | $272.8M | $521.1M | $248.3M (+91%) | `rule:capital-outlay` | F89 +$261.0M; E60 -$7.3M; E89 -$6.6M |
| 1399 | Philadelphia, PA | city | 2022→2023 | rev: other_revenue | $142.1M | $390.3M | $248.2M (+175%) | `rule:interest-earnings` | U20 +$159.0M; U50 +$63.2M; U99 +$16.5M |
| 1400 | Sacramento, CA | city | 2017→2018 | SPENDING TOTAL | $781.6M | $1.03B | $247.6M (+32%) | `rule:current-operations` | E89 +$80.1M; M81 +$55.2M; E29 +$14.4M |
| 1401 | New Orleans, LA | city | 2019→2020 | rev: state_aid | $203.7M | $451.3M | $247.6M (+122%) | `rule:state-local-aid` | C89 +$315.5M; C80 -$33.2M; C91 -$27.1M |
| 1402 | Baltimore, MD | city | 2021→2022 | spend: other | $806.1M | $559.3M | -$246.9M (-31%) | `rule:capital-outlay` | F89 -$176.1M; E66 -$76.3M; E89 -$25.1M |
| 1403 | Mesa, AZ | city | 2023→2024 | SPENDING TOTAL | $869.3M | $1.12B | $246.3M (+28%) | `rule:current-operations` | E44 +$75.8M; E24 +$46.5M; E62 +$44.9M |
| 1404 | North Dakota | state | 2022→2023 | spend: highways | $713.2M | $959.1M | $245.9M (+34%) | `rule:capital-outlay` | F44 +$198.0M; E44 +$35.5M; M44 +$12.3M |
| 1405 | Georgia | state | 2015→2016 | rev: local_aid | $300.4M | $54.5M | -$245.9M (-82%) | `rule:state-local-aid` | D21 -$201.0M; D46 -$44.1M; D89 -$875K |
| 1406 | Iowa | state | 2019→2020 | spend: other | $816.4M | $1.06B | $245.8M (+30%) | `rule:current-operations` | M89 +$131.9M; E89 +$81.4M; M94 +$14.0M |
| 1407 | North Carolina | state | 2018→2019 | spend: natural_resources | $519.6M | $765.3M | $245.8M (+47%) | `rule:current-operations` | E59 +$227.1M; F59 +$18.4M; M59 +$6.2M |
| 1408 | Tennessee | state | 2023→2024 | spend: police | $345.2M | $590.9M | $245.6M (+71%) | `rule:current-operations` | E62 +$113.1M; M62 +$93.9M; F62 +$38.6M |
| 1409 | Alaska | state | 2018→2019 | spend: government_administration | $961.8M | $716.9M | -$244.9M (-25%) | `rule:current-operations` | E29 -$78.3M; E25 -$66.1M; E31 -$61.6M |
| 1410 | Tucson, AZ | city | 2022→2023 | DEBT | $903.0M | $1.15B | $244.2M (+27%) | `rule:borrowing` | 49U +$244.2M |
| 1411 | North Carolina | state | 2022→2023 | spend: natural_resources | $759.6M | $1.00B | $244.1M (+32%) | `rule:current-operations` | E59 +$202.8M; F59 +$46.5M; M59 -$5.3M |
| 1412 | Tennessee | state | 2022→2023 | spend: interest_on_debt | $238.8M | $482.7M | $243.9M (+102%) | `rule:interest-paid` | I89 +$243.9M |
| 1413 | Wyoming | state | 2021→2022 | rev: sales_tax | $734.8M | $978.1M | $243.3M (+33%) | `rule:taxes` | T09 +$243.3M |
| 1414 | Indianapolis, IN | city | 2015→2016 | rev: individual_income_tax | $217.5M | $460.3M | $242.8M (+112%) | `rule:income-taxes` | T40 +$242.8M |
| 1415 | Albuquerque, NM | city | 2020→2021 | SPENDING TOTAL | $921.0M | $1.16B | $242.6M (+26%) | `rule:current-operations` | G89 +$83.7M; E89 +$81.9M; E79 +$46.4M |
| 1416 | Kentucky | state | 2021→2022 | rev: corporate_income_tax | $926.1M | $1.17B | $242.3M (+26%) | `rule:income-taxes` | T41 +$242.3M |
| 1417 | Philadelphia, PA | city | 2021→2022 | rev: charges_fees | $926.5M | $1.17B | $242.3M (+26%) | `rule:charges` | A89 +$209.3M; A01 +$32.8M; A80 -$6.2M |
| 1418 | Atlanta, GA | city | 2018→2019 | rev: local_aid | $575.2M | $333.0M | -$242.3M (-42%) | `rule:state-local-aid` | D46 -$311.7M; D30 +$163.7M; D89 -$94.3M |
| 1419 | Oregon | state+local | 2020→2021 | spend: housing_community_development | $941.3M | $1.18B | $242.3M (+26%) | `rule:current-operations` | E50 +$274.5M; F50 -$26.3M; G50 -$6.0M |
| 1420 | Oklahoma | state | 2022→2023 | spend: natural_resources | $243.3M | $485.1M | $241.8M (+99%) | `rule:current-operations` | M59 +$219.3M; E59 +$25.3M; F59 -$2.9M |
| 1421 | Maine | state+local | 2019→2020 | spend: highways | $957.0M | $1.20B | $241.7M (+25%) | `rule:capital-outlay` | F44 +$131.5M; F45 +$52.4M; E44 +$50.1M |
| 1422 | South Dakota | state+local | 2023→2024 | rev: other_revenue | $901.0M | $1.14B | $241.0M (+27%) | `rule:interest-earnings` | U20 +$155.2M; U99 +$51.9M; U50 +$12.1M |
| 1423 | Alaska | state+local | 2015→2016 | spend: higher_education | $886.0M | $1.13B | $240.3M (+27%) | `rule:capital-outlay` | G18 +$193.4M; E18 +$31.2M; J19 +$12.6M |
| 1424 | Wisconsin | state+local | 2022→2023 | spend: parks_recreation | $821.1M | $1.06B | $239.9M (+29%) | `rule:capital-outlay` | F61 +$159.1M; E61 +$80.9M |
| 1425 | Alaska | state | 2015→2016 | spend: higher_education | $869.0M | $1.11B | $239.8M (+28%) | `rule:capital-outlay` | G18 +$193.7M; E18 +$30.2M; J19 +$12.6M |
| 1426 | Denver, CO | city | 2019→2020 | spend: government_administration | $317.6M | $556.8M | $239.2M (+75%) | `rule:capital-outlay` | F31 +$157.5M; E29 +$43.6M; M23 +$11.5M |
| 1427 | Illinois | state | 2012→2013 | spend: hospitals | $720.4M | $959.4M | $239.0M (+33%) | `rule:current-operations` | E36 +$248.4M; G36 -$12.5M; F36 +$3.1M |
| 1428 | Hawaii | state | 2012→2013 | rev: other_revenue | $655.5M | $894.3M | $238.8M (+36%) | `rule:misc-revenue` | U99 +$221.1M; U20 +$9.1M; U40 +$4.9M |
| 1429 | Indianapolis, IN | city | 2013→2014 | spend: health | $341.7M | $103.0M | -$238.7M (-70%) | `rule:capital-outlay` | F32 -$244.4M; E32 +$5.9M; G32 -$238K |
| 1430 | Jacksonville, FL | city | 2014→2015 | rev: local_aid | $274K | $237.9M | $237.6M (+86730%) | `rule:state-local-aid` | D30 +$235.1M; D46 +$2.8M; D89 -$256K |
| 1431 | Indianapolis, IN | city | 2011→2012 | spend: sewerage_solid_waste | $274.5M | $37.0M | -$237.5M (-87%) | `rule:capital-outlay` | F80 -$181.1M; E80 -$49.4M; F81 -$4.2M |
| 1432 | District of Columbia | state+local | 2013→2014 | spend: highways | $637.7M | $400.9M | -$236.8M (-37%) | `rule:capital-outlay` | F44 -$217.1M; E44 -$20.4M; G44 +$652K |
| 1433 | Philadelphia, PA | city | 2013→2014 | spend: housing_community_development | $180.3M | $416.8M | $236.4M (+131%) | `rule:current-operations` | E50 +$236.4M; G50 -$15K |
| 1434 | Minnesota | state | 2020→2021 | spend: interest_on_debt | $609.2M | $373.3M | -$235.9M (-39%) | `rule:interest-paid` | I89 -$235.9M |
| 1435 | Virginia | state | 2016→2017 | spend: police | $435.1M | $670.5M | $235.4M (+54%) | `rule:current-operations` | M62 +$204.5M; E62 +$18.2M; F62 +$8.1M |
| 1436 | South Carolina | state+local | 2020→2021 | rev: corporate_income_tax | $505.0M | $740.2M | $235.2M (+47%) | `rule:income-taxes` | T41 +$235.2M |
| 1437 | South Carolina | state | 2020→2021 | rev: corporate_income_tax | $505.0M | $740.2M | $235.2M (+47%) | `rule:income-taxes` | T41 +$235.2M |
| 1438 | Indiana | state | 2012→2013 | spend: housing_community_development | $708.3M | $473.4M | -$234.9M (-33%) | `rule:current-operations` | E50 -$235.0M; M50 +$146K; G50 -$15K |
| 1439 | Kansas | state | 2014→2015 | spend: health | $349.1M | $115.2M | -$234.0M (-67%) | `rule:current-operations` | E32 -$225.1M; M32 -$6.2M; F32 -$2.2M |
| 1440 | Los Angeles, CA | city | 2018→2019 | rev: state_aid | $388.6M | $622.6M | $234.0M (+60%) | `rule:state-local-aid` | C89 +$218.6M; C46 +$50.0M; C30 -$41.1M |
| 1441 | Nashville, TN | city | 2020→2021 | rev: federal_aid | $62.6M | $296.4M | $233.8M (+373%) | `rule:federal-relief-2020-2024` | B50 +$99.0M; B79 +$94.0M; B21 +$32.9M |
| 1442 | Oregon | state+local | 2021→2022 | spend: natural_resources | $759.4M | $992.4M | $233.0M (+31%) | `rule:current-operations` | E59 +$286.0M; F59 -$37.2M; G59 -$15.8M |
| 1443 | Oregon | state | 2015→2016 | spend: health | $682.1M | $914.7M | $232.6M (+34%) | `rule:current-operations` | E32 +$227.5M; M32 +$6.2M; G32 -$1.1M |
| 1444 | Louisiana | state+local | 2020→2021 | spend: health | $830.1M | $1.06B | $232.2M (+28%) | `rule:current-operations` | E32 +$229.1M; F32 +$3.6M; G32 -$564K |
| 1445 | New Jersey | state | 2017→2018 | rev: local_aid | $550.0M | $781.7M | $231.7M (+42%) | `rule:state-local-aid` | D46 +$202.5M; D94 +$17.1M; D21 +$17.0M |
| 1446 | Kansas | state | 2016→2017 | spend: health | $190.6M | $422.1M | $231.4M (+121%) | `rule:current-operations` | E32 +$227.7M; M32 +$5.6M; G32 -$1.8M |
| 1447 | Idaho | state | 2023→2024 | rev: other_revenue | $787.2M | $1.02B | $231.2M (+29%) | `rule:interest-earnings` | U20 +$201.8M; U99 +$68.1M; U11 -$19.2M |
| 1448 | Wichita, KS | city | 2017→2018 | SPENDING TOTAL | $563.6M | $332.4M | -$231.2M (-41%) | `rule:census-imputed` | I89 -$67.8M (imputed); F44 -$66.0M (imputed); E89 -$30.6M (imputed) |
| 1449 | Ohio | state+local | 2013→2014 | rev: corporate_income_tax | $461.7M | $230.9M | -$230.8M (-50%) | `rule:income-taxes` | T41 -$230.8M |
| 1450 | Detroit, MI | city | 2023→2024 | spend: other | $664.5M | $894.3M | $229.8M (+35%) | `rule:current-operations` | E89 +$139.3M; F89 +$80.8M; E66 +$3.7M |
| 1451 | New Mexico | state | 2021→2022 | spend: government_administration | $727.2M | $956.9M | $229.7M (+32%) | `rule:census-2022-financial-administration` | E23 +$257.8M; F31 -$53.0M; E25 +$41.6M |
| 1452 | Kansas | state+local | 2014→2015 | spend: health | $582.4M | $353.1M | -$229.3M (-39%) | `rule:current-operations` | E32 -$229.6M; G32 +$2.4M; F32 -$2.1M |
| 1453 | New Hampshire | state+local | 2020→2021 | rev: corporate_income_tax | $780.7M | $1.01B | $229.3M (+29%) | `rule:income-taxes` | T41 +$229.3M |
| 1454 | New Hampshire | state | 2020→2021 | rev: corporate_income_tax | $780.7M | $1.01B | $229.3M (+29%) | `rule:income-taxes` | T41 +$229.3M |
| 1455 | Baltimore, MD | city | 2013→2014 | spend: other | $703.5M | $474.5M | -$229.0M (-33%) | `rule:current-operations` | E89 -$258.5M; E66 +$16.2M; E52 +$8.2M |
| 1456 | Louisiana | state+local | 2013→2014 | rev: corporate_income_tax | $252.4M | $481.2M | $228.8M (+91%) | `rule:income-taxes` | T41 +$228.8M |
| 1457 | Louisiana | state | 2013→2014 | rev: corporate_income_tax | $252.4M | $481.2M | $228.8M (+91%) | `rule:income-taxes` | T41 +$228.8M |
| 1458 | Arkansas | state+local | 2022→2023 | rev: corporate_income_tax | $826.7M | $1.06B | $228.6M (+28%) | `rule:income-taxes` | T41 +$228.6M |
| 1459 | Arkansas | state | 2022→2023 | rev: corporate_income_tax | $826.7M | $1.06B | $228.6M (+28%) | `rule:income-taxes` | T41 +$228.6M |
| 1460 | Indianapolis, IN | city | 2011→2012 | rev: charges_fees | $857.5M | $1.09B | $228.1M (+27%) | `rule:charges` | A36 +$172.5M; A80 +$43.9M; A89 +$7.3M |
| 1461 | Louisiana | state+local | 2014→2015 | rev: corporate_income_tax | $481.2M | $253.7M | -$227.6M (-47%) | `rule:income-taxes` | T41 -$227.6M |
| 1462 | Louisiana | state | 2014→2015 | rev: corporate_income_tax | $481.2M | $253.7M | -$227.6M (-47%) | `rule:income-taxes` | T41 -$227.6M |
| 1463 | District of Columbia | state+local | 2021→2022 | rev: other_revenue | $872.5M | $1.10B | $227.0M (+26%) | `rule:misc-revenue` | U99 +$139.3M; U20 +$45.4M; U11 +$29.1M |
| 1464 | Nebraska | state | 2022→2023 | rev: other_revenue | $845.8M | $1.07B | $226.9M (+27%) | `rule:misc-revenue` | U50 +$130.5M; U20 +$75.3M; U99 +$12.5M |
| 1465 | Virginia | state | 2021→2022 | spend: housing_community_development | $584.0M | $357.3M | -$226.7M (-39%) | `rule:pandemic-programs` | E50 -$234.7M; M50 +$8.0M; F50 +$49K |
| 1466 | Albuquerque, NM | city | 2019→2020 | rev: local_aid | $3.0M | $229.3M | $226.3M (+7470%) | `rule:state-local-aid` | D46 +$222.5M; D50 +$2.4M; D94 +$1.7M |
| 1467 | Rhode Island | state+local | 2022→2023 | spend: interest_on_debt | $303.3M | $529.5M | $226.2M (+75%) | `rule:interest-paid` | I89 +$226.2M |
| 1468 | Arizona | state+local | 2019→2020 | spend: hospitals | $757.9M | $983.5M | $225.6M (+30%) | `rule:current-operations` | E36 +$145.5M; F36 +$78.3M; G36 +$1.8M |
| 1469 | Tucson, AZ | city | 2022→2023 | rev: state_aid | $125.4M | $350.8M | $225.4M (+180%) | `rule:state-local-aid` | C89 +$225.4M |
| 1470 | Los Angeles, CA | city | 2016→2017 | spend: highways | $772.0M | $546.8M | -$225.2M (-29%) | `rule:capital-outlay` | F44 -$112.1M; E44 -$105.9M; G44 -$7.2M |
| 1471 | Los Angeles, CA | city | 2020→2021 | rev: state_aid | $762.0M | $537.0M | -$225.0M (-30%) | `rule:state-local-aid` | C89 -$272.8M; C92 +$45.8M; C79 +$4.2M |
| 1472 | Phoenix, AZ | city | 2022→2023 | rev: state_aid | $734.5M | $959.4M | $224.8M (+31%) | `rule:state-local-aid` | C89 +$224.8M |
| 1473 | New Mexico | state | 2014→2015 | spend: health | $488.4M | $713.0M | $224.6M (+46%) | `rule:current-operations` | E32 +$220.5M; M32 +$4.2M; F32 -$492K |
| 1474 | Utah | state | 2020→2021 | spend: other | $688.4M | $912.8M | $224.4M (+33%) | `rule:current-operations` | E89 +$211.3M; M89 +$24.3M; M01 +$9.3M |
| 1475 | Anchorage, AK | city | 2020→2021 | rev: state_aid | $720.1M | $496.0M | -$224.2M (-31%) | `rule:state-local-aid` | C21 -$455.3M; C89 +$293.1M; C42 -$52.6M |
| 1476 | San Francisco, CA | city | 2021→2022 | spend: government_administration | $709.5M | $933.2M | $223.8M (+32%) | `rule:current-operations` | E23 +$106.5M; E29 +$86.6M; E25 +$28.4M |
| 1477 | Las Vegas, NV | city | 2020→2021 | rev: state_aid | $321.4M | $545.1M | $223.7M (+70%) | `rule:census-imputed` | C46 +$137.2M; C89 +$51.8M (imputed); C30 +$24.3M (imputed) |
| 1478 | San Diego, CA | city | 2015→2016 | spend: sewerage_solid_waste | $310.1M | $533.4M | $223.3M (+72%) | `rule:capital-outlay` | F80 +$107.8M; G80 +$98.7M; E81 +$20.6M |
| 1479 | Indiana | state | 2023→2024 | spend: health | $802.2M | $1.03B | $223.0M (+28%) | `rule:current-operations` | E32 +$142.8M; M32 +$77.0M; F32 +$3.3M |
| 1480 | Massachusetts | state | 2013→2014 | spend: police | $846.3M | $1.07B | $223.0M (+26%) | `rule:current-operations` | E62 +$244.6M; M62 -$29.9M; G62 +$10.5M |
| 1481 | Delaware | state | 2016→2017 | spend: highways | $433.5M | $656.3M | $222.8M (+51%) | `rule:capital-outlay` | F45 +$197.6M; F44 +$29.8M; G44 -$13.8M |
| 1482 | Rhode Island | state+local | 2021→2022 | spend: interest_on_debt | $525.5M | $303.3M | -$222.2M (-42%) | `rule:interest-paid` | I89 -$222.2M |
| 1483 | Kansas City, MO | city | 2020→2021 | spend: other | $869.7M | $1.09B | $222.1M (+26%) | `rule:capital-outlay` | F01 +$199.4M; F89 +$63.9M; G89 -$20.0M |
| 1484 | Rhode Island | state | 2022→2023 | spend: interest_on_debt | $201.0M | $423.1M | $222.1M (+110%) | `rule:interest-paid` | I89 +$222.1M |
| 1485 | Alaska | state+local | 2013→2014 | rev: corporate_income_tax | $630.9M | $408.9M | -$222.0M (-35%) | `rule:income-taxes` | T41 -$222.0M |
| 1486 | Alaska | state | 2013→2014 | rev: corporate_income_tax | $630.9M | $408.9M | -$222.0M (-35%) | `rule:income-taxes` | T41 -$222.0M |
| 1487 | Louisiana | state | 2020→2021 | spend: health | $585.5M | $806.2M | $220.7M (+38%) | `rule:pandemic-programs` | E32 +$221.2M; G32 -$616K; M32 +$94K |
| 1488 | New Jersey | state+local | 2021→2022 | spend: parks_recreation | $645.6M | $866.2M | $220.5M (+34%) | `rule:current-operations` | F61 +$121.3M; E61 +$119.1M; G61 -$19.9M |
| 1489 | Rhode Island | state | 2021→2022 | spend: interest_on_debt | $421.5M | $201.0M | -$220.5M (-52%) | `rule:interest-paid` | I89 -$220.5M |
| 1490 | Chicago, IL | city | 2021→2022 | spend: highways | $657.0M | $877.4M | $220.5M (+34%) | `rule:capital-outlay` | F44 +$112.2M; E44 +$108.3M |
| 1491 | Vermont | state | 2021→2022 | spend: other | $880.2M | $659.8M | -$220.3M (-25%) | `rule:pandemic-programs` | E89 -$268.9M; M89 +$41.7M; M94 -$33.0M |
| 1492 | Maine | state | 2016→2017 | spend: other | $820.4M | $600.1M | -$220.3M (-27%) | `rule:current-operations` | M21 -$192.8M; E89 -$55.3M; E21 +$16.5M |
| 1493 | Arizona | state | 2015→2016 | spend: interest_on_debt | $316.5M | $536.1M | $219.6M (+69%) | `rule:interest-paid` | I89 +$219.6M |
| 1494 | New York | state | 2012→2013 | spend: sewerage_solid_waste | $249.9M | $468.6M | $218.7M (+88%) | `rule:current-operations` | M80 +$290.3M; F81 -$84.3M; M81 +$25.0M |
| 1495 | San Francisco, CA | city | 2013→2014 | rev: federal_aid | $260.4M | $479.0M | $218.7M (+84%) | `rule:federal-aid` | B94 +$198.1M; B01 +$25.8M; B50 -$2.2M |
| 1496 | Hawaii | state | 2016→2017 | rev: local_aid | $7.3M | $225.8M | $218.4M (+2975%) | `rule:state-local-aid` | D89 +$218.4M |
| 1497 | Massachusetts | state+local | 2014→2015 | spend: corrections | $695.2M | $913.6M | $218.4M (+31%) | `rule:current-operations` | E04 +$194.7M; F04 +$22.1M; G04 +$2.9M |
| 1498 | Detroit, MI | city | 2015→2016 | spend: other | $609.5M | $391.4M | -$218.1M (-36%) | `rule:current-operations` | E89 -$242.0M; E52 +$11.4M; F89 +$5.8M |
| 1499 | Georgia | state | 2022→2023 | spend: housing_community_development | $789.4M | $1.01B | $217.2M (+28%) | `rule:pandemic-programs` | E50 +$315.4M; M50 -$98.0M; F50 -$220K |
| 1500 | Albuquerque, NM | city | 2021→2022 | rev: local_aid | $220.1M | $3.3M | -$216.8M (-98%) | `rule:state-local-aid` | D46 -$217.9M; D89 +$3.1M; D91 -$2.0M |
| 1501 | New Mexico | state+local | 2021→2022 | spend: interest_on_debt | $626.3M | $409.6M | -$216.7M (-35%) | `rule:interest-paid` | I89 -$216.7M |
| 1502 | Atlanta, GA | city | 2022→2023 | rev: local_aid | $225.7M | $442.4M | $216.6M (+96%) | `rule:state-local-aid` | D89 +$216.6M |
| 1503 | Alabama | state | 2022→2023 | spend: health | $685.7M | $902.3M | $216.6M (+32%) | `rule:current-operations` | M32 +$134.7M; E32 +$72.2M; F32 +$9.7M |
| 1504 | North Carolina | state+local | 2018→2019 | spend: natural_resources | $659.5M | $875.9M | $216.4M (+33%) | `rule:current-operations` | E59 +$249.8M; F59 -$27.7M; G59 -$5.6M |
| 1505 | New Hampshire | state+local | 2017→2018 | rev: corporate_income_tax | $573.7M | $790.0M | $216.4M (+38%) | `rule:income-taxes` | T41 +$216.4M |
| 1506 | New Hampshire | state | 2017→2018 | rev: corporate_income_tax | $573.7M | $790.0M | $216.4M (+38%) | `rule:income-taxes` | T41 +$216.4M |
| 1507 | Utah | state | 2021→2022 | spend: health | $851.6M | $635.2M | -$216.3M (-25%) | `rule:pandemic-programs` | M32 -$199.7M; G32 -$87.3M; F32 +$49.7M |
| 1508 | Maryland | state+local | 2022→2023 | spend: natural_resources | $792.1M | $1.01B | $216.3M (+27%) | `rule:capital-outlay` | F59 +$151.2M; E59 +$65.1M |
| 1509 | Illinois | state | 2022→2023 | spend: housing_community_development | $841.1M | $624.9M | -$216.3M (-26%) | `rule:pandemic-programs` | E50 -$245.9M; M50 +$29.6M |
| 1510 | Wyoming | state | 2021→2022 | spend: natural_resources | $393.7M | $177.6M | -$216.1M (-55%) | `rule:current-operations` | M59 -$246.1M; E59 +$23.8M; F59 +$7.4M |
| 1511 | Charlotte, NC | city | 2020→2021 | spend: sewerage_solid_waste | $384.0M | $167.9M | -$216.0M (-56%) | `rule:capital-outlay` | F80 -$214.8M; E81 +$6.3M; G80 -$5.9M |
| 1512 | New Mexico | state | 2021→2022 | rev: local_aid | $271.9M | $487.7M | $215.9M (+79%) | `rule:state-local-aid` | D42 +$123.4M; D89 +$71.5M; D79 +$15.1M |
| 1513 | Massachusetts | state | 2014→2015 | spend: corrections | $697.8M | $913.6M | $215.8M (+31%) | `rule:current-operations` | E04 +$194.7M; F04 +$22.1M; G04 +$2.9M |
| 1514 | Baltimore, MD | city | 2021→2022 | rev: other_revenue | $228.1M | $443.9M | $215.8M (+95%) | `rule:misc-revenue` | U99 +$202.7M; U40 +$18.4M; U20 -$11.6M |
| 1515 | Tennessee | state | 2023→2024 | spend: interest_on_debt | $482.7M | $698.1M | $215.4M (+45%) | `rule:interest-paid` | I89 +$215.4M |
| 1516 | Charlotte, NC | city | 2022→2023 | spend: other | $540.4M | $754.8M | $214.3M (+40%) | `rule:capital-outlay` | F01 +$189.4M; E01 +$26.6M; E89 -$8.7M |
| 1517 | New York | state | 2021→2022 | spend: sewerage_solid_waste | $144.6M | $358.9M | $214.3M (+148%) | `rule:current-operations` | M80 +$203.9M; M81 +$13.2M; E81 -$3.0M |
| 1518 | Michigan | state | 2020→2021 | spend: housing_community_development | $686.6M | $900.3M | $213.7M (+31%) | `rule:current-operations` | E50 +$232.2M; M50 -$18.4M; G50 +$1K |
| 1519 | New Mexico | state+local | 2014→2015 | spend: health | $554.7M | $768.3M | $213.6M (+38%) | `rule:current-operations` | E32 +$215.8M; F32 -$2.0M; G32 -$234K |
| 1520 | Iowa | state | 2012→2013 | rev: local_aid | $288.0M | $75.3M | -$212.7M (-74%) | `rule:state-local-aid` | D79 -$200.7M; D42 -$12.1M; D89 -$233K |
| 1521 | Sacramento, CA | city | 2016→2017 | spend: parks_recreation | $273.7M | $61.1M | -$212.6M (-78%) | `rule:capital-outlay` | F61 -$199.8M; E61 -$12.7M; G61 -$77K |
| 1522 | Mississippi | state | 2021→2022 | spend: health | $661.0M | $448.4M | -$212.6M (-32%) | `rule:pandemic-programs` | E32 -$194.4M; M32 -$17.6M; G32 -$4.2M |
| 1523 | Sacramento, CA | city | 2015→2016 | SPENDING TOTAL | $837.5M | $1.05B | $212.1M (+25%) | `rule:capital-outlay` | F61 +$177.5M; F50 -$34.7M; F44 +$21.4M |
| 1524 | Baltimore, MD | city | 2018→2019 | rev: other_revenue | $256.2M | $468.3M | $212.1M (+83%) | `rule:misc-revenue` | U99 +$186.5M; U20 +$18.2M; U30 +$7.5M |
| 1525 | Colorado | state+local | 2018→2019 | spend: health | $743.2M | $955.2M | $212.1M (+29%) | `rule:current-operations` | E32 +$183.8M; F32 +$27.4M; G32 +$800K |
| 1526 | Florida | state | 2012→2013 | spend: housing_community_development | $542.1M | $330.4M | -$211.7M (-39%) | `rule:current-operations` | E50 -$124.4M; M50 -$84.4M; F50 -$2.8M |
| 1527 | Wyoming | state+local | 2021→2022 | spend: health | $635.5M | $423.9M | -$211.6M (-33%) | `rule:pandemic-programs` | E32 -$203.8M; G32 -$5.2M; F32 -$2.5M |
| 1528 | Albuquerque, NM | city | 2021→2022 | spend: other | $293.6M | $82.9M | -$210.7M (-72%) | `rule:pandemic-programs` | E89 -$126.9M; G89 -$89.1M; E01 +$4.8M |
| 1529 | Houston, TX | city | 2012→2013 | spend: government_administration | $529.3M | $318.7M | -$210.6M (-40%) | `rule:current-operations` | E31 -$145.0M; E29 -$33.6M; E23 -$28.3M |
| 1530 | Oklahoma | state+local | 2021→2022 | rev: corporate_income_tax | $601.2M | $811.7M | $210.5M (+35%) | `rule:income-taxes` | T41 +$210.5M |
| 1531 | Oklahoma | state | 2021→2022 | rev: corporate_income_tax | $601.2M | $811.7M | $210.5M (+35%) | `rule:income-taxes` | T41 +$210.5M |
| 1532 | Utah | state+local | 2021→2022 | spend: sewerage_solid_waste | $765.9M | $975.9M | $210.0M (+27%) | `rule:current-operations` | F80 +$153.4M; E80 +$61.1M; G80 -$59.4M |
| 1533 | Denver, CO | city | 2019→2020 | rev: property_tax | $305.0M | $514.9M | $209.9M (+69%) | `rule:taxes` | T01 +$209.9M |
| 1534 | San Francisco, CA | city | 2016→2017 | spend: government_administration | $329.0M | $538.7M | $209.7M (+64%) | `rule:current-operations` | E29 +$246.1M; F29 -$77.3M; E25 +$40.7M |
| 1535 | New Mexico | state | 2021→2022 | spend: interest_on_debt | $435.1M | $225.5M | -$209.7M (-48%) | `rule:interest-paid` | I89 -$209.7M |
| 1536 | North Dakota | state+local | 2012→2013 | rev: individual_income_tax | $432.5M | $641.8M | $209.2M (+48%) | `rule:income-taxes` | T40 +$209.2M |
| 1537 | North Dakota | state | 2012→2013 | rev: individual_income_tax | $432.5M | $641.8M | $209.2M (+48%) | `rule:income-taxes` | T40 +$209.2M |
| 1538 | Wyoming | state | 2022→2023 | rev: property_tax | $268.3M | $477.0M | $208.7M (+78%) | `rule:taxes` | T01 +$208.7M |
| 1539 | Charlotte, NC | city | 2020→2021 | rev: federal_aid | $143.6M | $352.1M | $208.5M (+145%) | `rule:federal-relief-2020-2024` | B42 +$144.5M; B01 +$99.2M; B89 -$33.8M |
| 1540 | Arkansas | state+local | 2021→2022 | rev: corporate_income_tax | $618.5M | $826.7M | $208.2M (+34%) | `rule:income-taxes` | T41 +$208.2M |
| 1541 | Arkansas | state | 2021→2022 | rev: corporate_income_tax | $618.5M | $826.7M | $208.2M (+34%) | `rule:income-taxes` | T41 +$208.2M |
| 1542 | Mississippi | state | 2021→2022 | spend: housing_community_development | $33.9M | $242.2M | $208.2M (+614%) | `rule:pandemic-programs` | E50 +$208.2M |
| 1543 | Baltimore, MD | city | 2020→2021 | spend: other | $599.4M | $806.1M | $206.8M (+34%) | `rule:current-operations` | E89 +$331.9M; F89 -$201.7M; E66 +$81.4M |
| 1544 | Georgia | state+local | 2012→2013 | rev: corporate_income_tax | $590.7M | $797.3M | $206.6M (+35%) | `rule:income-taxes` | T41 +$206.6M |
| 1545 | Georgia | state | 2012→2013 | rev: corporate_income_tax | $590.7M | $797.3M | $206.6M (+35%) | `rule:income-taxes` | T41 +$206.6M |
| 1546 | Maine | state | 2016→2017 | spend: k12_education | $824.9M | $1.03B | $206.3M (+25%) | `rule:current-operations` | Q12 +$130.1M; M12 +$79.7M; E12 -$3.9M |
| 1547 | Louisiana | state | 2016→2017 | rev: local_aid | $284.0M | $490.2M | $206.2M (+73%) | `rule:state-local-aid` | D79 +$152.7M; D89 +$60.0M; D46 -$6.7M |
| 1548 | District of Columbia | state+local | 2023→2024 | spend: sewerage_solid_waste | $565.8M | $771.9M | $206.1M (+36%) | `rule:current-operations` | E80 +$112.2M; F80 +$84.5M; E81 +$40.6M |
| 1549 | Houston, TX | city | 2019→2020 | spend: sewerage_solid_waste | $677.3M | $883.1M | $205.9M (+30%) | `rule:capital-outlay` | F80 +$212.4M; E80 -$33.5M; G80 +$16.7M |
| 1550 | Maryland | state+local | 2018→2019 | spend: hospitals | $605.0M | $399.3M | -$205.7M (-34%) | `rule:current-operations` | E36 -$210.6M; G36 +$6.1M; F36 -$1.2M |
| 1551 | San Francisco, CA | city | 2021→2022 | rev: local_aid | $630.9M | $836.3M | $205.4M (+33%) | `rule:state-local-aid` | D89 +$830.1M; D94 -$603.2M; D79 -$17.4M |
| 1552 | Fargo, ND | city | 2015→2016 | DEBT | $599.6M | $803.6M | $204.1M (+34%) | `rule:borrowing` | 49U +$204.1M |
| 1553 | District of Columbia | state+local | 2016→2017 | spend: health | $455.6M | $659.4M | $203.9M (+45%) | `rule:current-operations` | E32 +$199.3M; F32 +$5.3M; G32 -$780K |
| 1554 | Missouri | state | 2023→2024 | spend: housing_community_development | $663.5M | $460.0M | -$203.5M (-31%) | `rule:pandemic-programs` | E50 -$222.3M; M50 +$18.8M; F50 +$21K |
| 1555 | Nashville, TN | city | 2021→2022 | spend: parks_recreation | $57.5M | $260.6M | $203.0M (+353%) | `rule:capital-outlay` | F61 +$197.4M; E61 +$5.8M; G61 -$186K |
| 1556 | Arizona | state | 2014→2015 | spend: interest_on_debt | $519.2M | $316.5M | -$202.6M (-39%) | `rule:interest-paid` | I89 -$202.6M |
| 1557 | Arizona | state | 2016→2017 | rev: corporate_income_tax | $570.5M | $368.1M | -$202.4M (-35%) | `rule:income-taxes` | T41 -$202.4M |
| 1558 | New Mexico | state+local | 2016→2017 | spend: health | $720.7M | $518.8M | -$201.9M (-28%) | `rule:current-operations` | E32 -$200.5M; F32 -$1.1M; G32 -$297K |
| 1559 | Indianapolis, IN | city | 2017→2018 | rev: property_tax | $298.4M | $500.2M | $201.8M (+68%) | `rule:taxes` | T01 +$201.8M |
| 1560 | Louisiana | state | 2021→2022 | spend: interest_on_debt | $803.5M | $602.3M | -$201.2M (-25%) | `rule:interest-paid` | I89 -$201.2M |
| 1561 | Baltimore, MD | city | 2022→2023 | spend: other | $559.3M | $760.2M | $200.9M (+36%) | `rule:current-operations` | E89 +$201.8M; E66 -$37.0M; F89 +$23.2M |
| 1562 | Houston, TX | city | 2022→2023 | rev: federal_aid | $563.9M | $363.2M | -$200.7M (-36%) | `rule:federal-relief-2020-2024` | B89 -$200.7M |
| 1563 | Kansas City, MO | city | 2021→2022 | rev: federal_aid | $112.6M | $313.2M | $200.5M (+178%) | `rule:federal-relief-2020-2024` | B89 +$313.2M; B01 -$46.8M; B79 -$37.1M |
| 1564 | Mississippi | state | 2023→2024 | spend: health | $464.9M | $665.2M | $200.3M (+43%) | `rule:current-operations` | M32 +$205.6M; E32 -$9.4M; F32 +$4.1M |
| 1565 | Houston, TX | city | 2012→2013 | spend: highways | $368.1M | $168.1M | -$200.0M (-54%) | `rule:capital-outlay` | F44 -$200.0M; E44 +$6.3M; G44 -$6.3M |
| 1566 | Seattle, WA | city | 2021→2022 | rev: other_revenue | $208.4M | $408.3M | $199.9M (+96%) | `rule:misc-revenue` | U11 +$133.3M; U40 +$20.5M; U99 +$14.6M |
| 1567 | Salt Lake City, UT | city | 2016→2017 | spend: other | $328.6M | $528.2M | $199.7M (+61%) | `finding:salt-lake-city-airport` | F01 +$144.0M; E89 +$24.8M; E66 +$9.9M |
| 1568 | South Dakota | state | 2021→2022 | spend: other | $775.7M | $577.0M | -$198.7M (-26%) | `rule:pandemic-programs` | M89 -$216.9M; E89 +$16.7M; G89 -$10.9M |
| 1569 | Alaska | state+local | 2022→2023 | spend: health | $567.9M | $369.2M | -$198.7M (-35%) | `rule:pandemic-programs` | E32 -$200.0M; F32 +$1.3M |
| 1570 | Utah | state | 2023→2024 | spend: health | $575.4M | $773.9M | $198.5M (+34%) | `rule:current-operations` | E32 +$183.8M; F32 +$9.8M; M32 +$4.9M |
| 1571 | San Francisco, CA | city | 2016→2017 | spend: highways | $327.4M | $129.8M | -$197.5M (-60%) | `rule:capital-outlay` | F44 -$235.2M; E44 +$29.0M; M44 +$8.6M |
| 1572 | South Carolina | state | 2012→2013 | rev: local_aid | $434.4M | $237.1M | -$197.4M (-45%) | `rule:state-local-aid` | D79 -$209.7M; D21 +$9.9M; D46 +$1.8M |
| 1573 | San Jose, CA | city | 2020→2021 | rev: other_revenue | $387.0M | $189.7M | -$197.3M (-51%) | `rule:misc-revenue` | U99 -$82.7M; U20 -$71.4M; U40 -$39.0M |
| 1574 | Sacramento, CA | city | 2015→2016 | spend: parks_recreation | $76.6M | $273.7M | $197.0M (+257%) | `rule:capital-outlay` | F61 +$177.5M; E61 +$19.5M; G61 +$51K |
| 1575 | Louisville, KY | city | 2021→2022 | rev: federal_aid | $242.2M | $438.9M | $196.7M (+81%) | `rule:federal-relief-2020-2024` | B89 +$419.3M; B30 -$103.4M; B94 -$37.5M |
| 1576 | Virginia Beach, VA | city | 2021→2022 | rev: state_aid | $735.2M | $538.5M | -$196.7M (-27%) | `rule:state-local-aid` | C21 -$471.5M; C89 +$415.4M; C30 -$53.4M |
| 1577 | Arizona | state | 2017→2018 | spend: interest_on_debt | $549.7M | $353.1M | -$196.6M (-36%) | `rule:interest-paid` | I89 -$196.6M |
| 1578 | Maryland | state | 2022→2023 | spend: natural_resources | $693.5M | $890.0M | $196.5M (+28%) | `rule:capital-outlay` | F59 +$129.1M; E59 +$77.1M; M59 -$9.7M |
| 1579 | Louisiana | state | 2013→2014 | spend: housing_community_development | $495.1M | $298.7M | -$196.4M (-40%) | `rule:current-operations` | E50 -$171.9M; G50 -$15.7M; M50 -$7.9M |
| 1580 | Maryland | state | 2018→2019 | spend: hospitals | $546.4M | $350.8M | -$195.6M (-36%) | `rule:current-operations` | E36 -$202.0M; G36 +$6.6M; M36 -$165K |
| 1581 | Arizona | state+local | 2016→2017 | rev: corporate_income_tax | $570.5M | $374.9M | -$195.6M (-34%) | `rule:income-taxes` | T41 -$195.6M |
| 1582 | Chicago, IL | city | 2022→2023 | spend: public_welfare | $429.7M | $623.8M | $194.1M (+45%) | `rule:medicaid-welfare` | E79 +$194.3M; F79 -$175K |
| 1583 | Kansas | state | 2022→2023 | spend: government_administration | $737.9M | $931.6M | $193.6M (+26%) | `rule:current-operations` | E25 +$72.2M; E23 +$48.9M; E29 +$26.8M |
| 1584 | Newark, NJ | city | 2021→2022 | spend: other | $216.6M | $23.4M | -$193.2M (-89%) | `rule:pandemic-programs` | E89 -$198.0M; E60 +$5.0M; M89 -$857K |
| 1585 | Phoenix, AZ | city | 2021→2022 | rev: other_revenue | $392.0M | $199.1M | -$192.9M (-49%) | `rule:misc-revenue` | U50 -$95.5M; U99 -$77.8M; U11 -$13.2M |
| 1586 | Houston, TX | city | 2012→2013 | spend: sewerage_solid_waste | $241.1M | $433.8M | $192.7M (+80%) | `rule:capital-outlay` | F80 +$102.0M; E80 +$75.9M; G80 +$4.6M |
| 1587 | Idaho | state | 2015→2016 | spend: corrections | $455.6M | $263.0M | -$192.7M (-42%) | `rule:current-operations` | E04 -$156.3M; E05 -$34.6M; F04 -$4.5M |
| 1588 | Virginia | state | 2019→2020 | rev: local_aid | $742.8M | $935.1M | $192.3M (+26%) | `rule:state-local-aid` | D21 +$123.4M; D46 +$65.2M; D42 +$4.9M |
| 1589 | Charlotte, NC | city | 2017→2018 | rev: federal_aid | $233.6M | $41.6M | -$191.9M (-82%) | `rule:federal-aid` | B94 -$180.7M; B01 -$14.5M; B50 +$4.0M |
| 1590 | Baltimore, MD | city | 2022→2023 | rev: other_revenue | $443.9M | $252.1M | -$191.8M (-43%) | `rule:misc-revenue` | U99 -$256.6M; U20 +$66.1M; U40 -$8.3M |
| 1591 | Chicago, IL | city | 2020→2021 | spend: health | $172.8M | $364.6M | $191.8M (+111%) | `rule:current-operations` | E32 +$191.3M; F32 +$548K; G32 -$68K |
| 1592 | Phoenix, AZ | city | 2017→2018 | rev: other_revenue | $205.7M | $397.2M | $191.6M (+93%) | `rule:misc-revenue` | U50 +$156.1M; U40 +$11.5M; U20 +$11.0M (imputed) |
| 1593 | North Dakota | state+local | 2016→2017 | spend: natural_resources | $221.7M | $412.9M | $191.1M (+86%) | `rule:current-operations` | E59 +$122.6M; G59 +$43.3M; F59 +$25.3M |
| 1594 | Indiana | state | 2022→2023 | spend: housing_community_development | $582.3M | $773.3M | $191.0M (+33%) | `rule:current-operations` | E50 +$202.9M; M50 -$11.9M; F50 +$3K |
| 1595 | Newark, NJ | city | 2016→2017 | REVENUE TOTAL | $702.2M | $892.6M | $190.5M (+27%) | `rule:census-imputed` | B50 +$143.5M; D89 +$27.5M (imputed); D30 +$24.9M |
| 1596 | Indianapolis, IN | city | 2021→2022 | spend: other | $275.7M | $466.0M | $190.4M (+69%) | `rule:census-imputed` | F89 +$89.9M; E89 +$41.3M; E01 +$31.9M (imputed) |
| 1597 | Memphis, TN | city | 2017→2018 | spend: other | $226.1M | $416.4M | $190.2M (+84%) | `rule:capital-outlay` | F89 +$195.0M; E89 -$4.7M; E52 +$460K |
| 1598 | Kansas | state | 2021→2022 | spend: housing_community_development | $132.8M | $322.8M | $190.1M (+143%) | `rule:pandemic-programs` | E50 +$190.1M |
| 1599 | Utah | state+local | 2021→2022 | rev: corporate_income_tax | $745.7M | $935.5M | $189.8M (+25%) | `rule:income-taxes` | T41 +$189.8M |
| 1600 | Utah | state | 2021→2022 | rev: corporate_income_tax | $745.7M | $935.5M | $189.8M (+25%) | `rule:income-taxes` | T41 +$189.8M |
| 1601 | Mississippi | state+local | 2021→2022 | spend: health | $573.7M | $384.1M | -$189.6M (-33%) | `rule:pandemic-programs` | E32 -$188.9M; G32 -$5.0M; F32 +$4.3M |
| 1602 | Minnesota | state | 2022→2023 | spend: interest_on_debt | $553.3M | $363.8M | -$189.4M (-34%) | `rule:interest-paid` | I89 -$189.4M |
| 1603 | Tucson, AZ | city | 2019→2020 | DEBT | $627.6M | $438.6M | -$189.1M (-30%) | `rule:census-imputed` | 49U -$189.1M (imputed) |
| 1604 | Tucson, AZ | city | 2020→2021 | DEBT | $438.6M | $249.5M | -$189.1M (-43%) | `rule:census-imputed` | 49U -$189.1M (imputed) |
| 1605 | San Diego, CA | city | 2016→2017 | spend: other | $317.5M | $506.1M | $188.7M (+59%) | `rule:capital-outlay` | F89 +$166.0M; M91 +$24.5M; F52 +$9.3M |
| 1606 | Nebraska | state | 2012→2013 | rev: other_revenue | $667.6M | $856.2M | $188.6M (+28%) | `rule:misc-revenue` | U99 +$147.6M; U50 +$38.2M; U20 -$11.7M |
| 1607 | Oklahoma | state+local | 2013→2014 | rev: corporate_income_tax | $585.1M | $397.3M | -$187.9M (-32%) | `rule:income-taxes` | T41 -$187.9M |
| 1608 | Oklahoma | state | 2013→2014 | rev: corporate_income_tax | $585.1M | $397.3M | -$187.9M (-32%) | `rule:income-taxes` | T41 -$187.9M |
| 1609 | South Dakota | state+local | 2015→2016 | spend: higher_education | $735.2M | $923.0M | $187.8M (+26%) | `rule:current-operations` | F18 +$84.7M; E18 +$77.9M; E16 +$13.4M |
| 1610 | Detroit, MI | city | 2018→2019 | spend: parks_recreation | $220.1M | $32.5M | -$187.6M (-85%) | `rule:capital-outlay` | F61 -$179.6M; E61 -$8.0M; G61 -$15K |
| 1611 | Detroit, MI | city | 2013→2014 | spend: police | $479.1M | $291.5M | -$187.6M (-39%) | `rule:current-operations` | E62 -$157.2M; F62 -$33.7M; G62 +$3.3M |
| 1612 | Wyoming | state | 2021→2022 | spend: health | $568.4M | $381.6M | -$186.8M (-33%) | `rule:pandemic-programs` | E32 -$191.2M; M32 +$5.2M; G32 -$1.0M |
| 1613 | Wisconsin | state | 2015→2016 | spend: health | $736.6M | $550.0M | -$186.6M (-25%) | `rule:current-operations` | E32 -$258.4M; M32 +$77.6M; F32 -$5.8M |
| 1614 | Honolulu, HI | city | 2022→2023 | rev: other_revenue | $281.3M | $95.1M | -$186.2M (-66%) | `rule:misc-revenue` | U99 -$188.8M; U20 +$1.8M; U40 +$616K |
| 1615 | Iowa | state+local | 2016→2017 | spend: natural_resources | $414.9M | $600.6M | $185.8M (+45%) | `rule:current-operations` | E59 +$154.9M; F59 +$27.6M; G59 +$3.2M |
| 1616 | South Carolina | state+local | 2023→2024 | spend: natural_resources | $420.5M | $605.9M | $185.4M (+44%) | `rule:current-operations` | E59 +$100.9M; F59 +$84.5M |
| 1617 | Baltimore, MD | city | 2022→2023 | spend: fire | $351.4M | $166.1M | -$185.3M (-53%) | `rule:current-operations` | E24 -$185.3M |
| 1618 | Nebraska | state | 2016→2017 | rev: other_revenue | $652.5M | $837.8M | $185.3M (+28%) | `rule:misc-revenue` | U99 +$169.7M; U50 +$29.3M; U20 -$8.7M |
| 1619 | Wyoming | state | 2020→2021 | spend: natural_resources | $208.5M | $393.7M | $185.2M (+89%) | `rule:current-operations` | M59 +$170.5M; E59 +$17.1M; F59 -$2.4M |
| 1620 | Arizona | state+local | 2022→2023 | spend: natural_resources | $572.9M | $758.2M | $185.2M (+32%) | `rule:current-operations` | E59 +$113.4M; F59 +$71.8M |
| 1621 | Dallas, TX | city | 2011→2012 | spend: other | $713.4M | $898.5M | $185.1M (+26%) | `rule:capital-outlay` | F01 +$216.2M; G01 -$37.1M; E01 +$22.9M |
| 1622 | North Dakota | state+local | 2015→2016 | rev: individual_income_tax | $536.1M | $351.1M | -$185.0M (-35%) | `rule:income-taxes` | T40 -$185.0M |
| 1623 | North Dakota | state | 2015→2016 | rev: individual_income_tax | $536.1M | $351.1M | -$185.0M (-35%) | `rule:income-taxes` | T40 -$185.0M |
| 1624 | California | state | 2012→2013 | spend: housing_community_development | $440.7M | $255.9M | -$184.8M (-42%) | `rule:current-operations` | M50 -$110.8M; E50 -$74.0M; G50 -$59K |
| 1625 | Idaho | state+local | 2015→2016 | spend: corrections | $546.7M | $362.9M | -$183.8M (-34%) | `rule:current-operations` | E04 -$151.4M; E05 -$34.7M; G04 +$2.4M |
| 1626 | South Carolina | state+local | 2021→2022 | spend: parks_recreation | $674.3M | $857.7M | $183.4M (+27%) | `rule:current-operations` | E61 +$217.4M; G61 -$34.0M; F61 +$6K |
| 1627 | San Diego, CA | city | 2022→2023 | spend: highways | $316.6M | $499.9M | $183.3M (+58%) | `rule:capital-outlay` | F44 +$142.0M; E44 +$41.3M |
| 1628 | Mississippi | state | 2020→2021 | spend: health | $477.8M | $661.0M | $183.2M (+38%) | `rule:current-operations` | E32 +$175.1M; M32 +$16.1M; G32 -$9.9M |
| 1629 | Phoenix, AZ | city | 2019→2020 | rev: other_revenue | $226.9M | $409.8M | $182.8M (+81%) | `rule:misc-revenue` | U99 +$90.3M; U50 +$82.5M; U11 +$8.3M |
| 1630 | Anchorage, AK | city | 2019→2020 | rev: state_aid | $537.8M | $720.1M | $182.3M (+34%) | `rule:state-local-aid` | C89 +$159.1M; C42 +$42.8M; C21 -$10.0M |
| 1631 | Rhode Island | state+local | 2022→2023 | rev: corporate_income_tax | $288.4M | $470.3M | $181.9M (+63%) | `finding:pass-through-entity-taxes` | T41 +$181.9M |
| 1632 | Rhode Island | state | 2022→2023 | rev: corporate_income_tax | $288.4M | $470.3M | $181.9M (+63%) | `finding:pass-through-entity-taxes` | T41 +$181.9M |
| 1633 | Las Vegas, NV | city | 2015→2016 | DEBT | $623.0M | $804.6M | $181.6M (+29%) | `rule:borrowing` | 49U +$181.6M |
| 1634 | New Hampshire | state | 2022→2023 | spend: highways | $492.6M | $674.0M | $181.5M (+37%) | `rule:current-operations` | F44 +$71.8M; M44 +$69.9M; E44 +$16.6M |
| 1635 | Wyoming | state+local | 2016→2017 | spend: health | $424.4M | $605.9M | $181.4M (+43%) | `rule:current-operations` | E32 +$186.4M; G32 -$3.4M; F32 -$1.6M |
| 1636 | Alaska | state+local | 2014→2015 | rev: corporate_income_tax | $408.9M | $227.9M | -$181.1M (-44%) | `rule:income-taxes` | T41 -$181.1M |
| 1637 | Alaska | state | 2014→2015 | rev: corporate_income_tax | $408.9M | $227.9M | -$181.1M (-44%) | `rule:income-taxes` | T41 -$181.1M |
| 1638 | Wyoming | state | 2016→2017 | spend: health | $372.1M | $552.6M | $180.5M (+49%) | `rule:current-operations` | E32 +$180.4M; M32 +$220K; G32 -$172K |
| 1639 | Oregon | state+local | 2017→2018 | rev: corporate_income_tax | $717.5M | $897.9M | $180.4M (+25%) | `rule:income-taxes` | T41 +$180.4M |
| 1640 | Nebraska | state+local | 2020→2021 | rev: corporate_income_tax | $391.2M | $571.2M | $180.1M (+46%) | `rule:income-taxes` | T41 +$180.1M |
| 1641 | Nebraska | state | 2020→2021 | rev: corporate_income_tax | $391.2M | $571.2M | $180.1M (+46%) | `rule:income-taxes` | T41 +$180.1M |
| 1642 | Minnesota | state | 2021→2022 | spend: interest_on_debt | $373.3M | $553.3M | $179.9M (+48%) | `rule:interest-paid` | I89 +$179.9M |
| 1643 | Denver, CO | city | 2022→2023 | spend: parks_recreation | $421.8M | $242.1M | -$179.8M (-43%) | `rule:capital-outlay` | F61 -$152.1M; E61 -$27.7M |
| 1644 | Austin, TX | city | 2020→2021 | spend: other | $391.7M | $571.3M | $179.6M (+46%) | `rule:census-imputed` | E89 +$87.7M (imputed); E66 +$73.4M (imputed); E01 +$16.5M (imputed) |
| 1645 | Kansas | state+local | 2022→2023 | spend: corrections | $608.0M | $787.6M | $179.6M (+30%) | `rule:capital-outlay` | F04 +$135.1M; E04 +$31.4M; E05 +$12.5M |
| 1646 | North Dakota | state | 2020→2021 | spend: health | $140.4M | $319.7M | $179.3M (+128%) | `rule:pandemic-programs` | E32 +$146.4M; M32 +$26.1M; G32 +$6.8M |
| 1647 | Tennessee | state | 2023→2024 | spend: natural_resources | $704.8M | $883.5M | $178.8M (+25%) | `rule:current-operations` | M59 +$102.8M; E59 +$74.6M; F59 +$1.4M |
| 1648 | South Dakota | state+local | 2020→2021 | spend: government_administration | $441.4M | $620.0M | $178.6M (+40%) | `rule:current-operations` | E23 +$169.9M; E31 +$5.3M; E29 +$4.2M |
| 1649 | Wichita, KS | city | 2017→2018 | REVENUE TOTAL | $650.9M | $473.1M | -$177.8M (-27%) | `rule:census-imputed` | U20 -$70.6M (imputed); T09 +$59.6M; D30 -$58.7M (imputed) |
| 1650 | Wichita, KS | city | 2022→2023 | SPENDING TOTAL | $446.2M | $624.0M | $177.7M (+40%) | `rule:unexplained` | F89 +$59.6M; E32 +$37.1M; F50 -$31.8M |
| 1651 | San Diego, CA | city | 2022→2023 | spend: sewerage_solid_waste | $480.4M | $657.6M | $177.2M (+37%) | `rule:capital-outlay` | F80 +$93.3M; E81 +$43.3M; E80 +$37.2M |
| 1652 | Alaska | state+local | 2017→2018 | spend: natural_resources | $369.2M | $546.2M | $176.9M (+48%) | `rule:current-operations` | E59 +$146.0M; G59 +$31.3M; F59 -$422K |
| 1653 | San Francisco, CA | city | 2014→2015 | rev: federal_aid | $479.0M | $302.2M | -$176.8M (-37%) | `rule:federal-aid` | B94 -$122.6M; B01 -$58.3M; B89 +$10.9M |
| 1654 | San Francisco, CA | city | 2013→2014 | spend: housing_community_development | $343.6M | $166.8M | -$176.7M (-51%) | `rule:current-operations` | E50 -$186.8M; F50 +$9.9M; G50 +$146K |
| 1655 | Albuquerque, NM | city | 2020→2021 | spend: other | $117.2M | $293.6M | $176.3M (+150%) | `rule:pandemic-programs` | G89 +$83.7M; E89 +$81.9M; E01 +$6.2M |
| 1656 | Chicago, IL | city | 2014→2015 | spend: housing_community_development | $406.1M | $229.8M | -$176.3M (-43%) | `rule:current-operations` | E50 -$170.0M; F50 -$6.3M; G50 -$6K |
| 1657 | Kansas | state | 2021→2022 | spend: health | $613.7M | $789.4M | $175.7M (+29%) | `rule:pandemic-programs` | E32 +$155.9M; M32 +$22.8M; G32 -$6.6M |
| 1658 | Detroit, MI | city | 2021→2022 | rev: federal_aid | $314.0M | $489.6M | $175.7M (+56%) | `rule:federal-relief-2020-2024` | B89 +$458.6M; B50 -$104.6M; B42 -$89.0M |
| 1659 | Utah | state+local | 2016→2017 | spend: health | $570.9M | $746.4M | $175.5M (+31%) | `rule:current-operations` | E32 +$164.3M; F32 +$7.6M; G32 +$3.7M |
| 1660 | Wyoming | state+local | 2020→2021 | spend: health | $460.1M | $635.5M | $175.4M (+38%) | `rule:pandemic-programs` | E32 +$176.3M; F32 -$695K; G32 -$256K |
| 1661 | Wyoming | state | 2018→2019 | spend: health | $548.3M | $373.0M | -$175.3M (-32%) | `rule:current-operations` | E32 -$175.6M; M32 +$280K; F32 +$22K |
| 1662 | New Mexico | state | 2016→2017 | spend: health | $669.3M | $494.3M | -$175.0M (-26%) | `rule:current-operations` | E32 -$211.6M; M32 +$36.7M; G32 -$79K |
| 1663 | Arizona | state | 2012→2013 | spend: interest_on_debt | $673.3M | $498.3M | -$175.0M (-26%) | `rule:interest-paid` | I89 -$175.0M |
| 1664 | San Francisco, CA | city | 2012→2013 | spend: highways | $253.3M | $427.3M | $174.0M (+69%) | `rule:capital-outlay` | F44 +$198.8M; L44 -$28.6M; E44 +$3.8M |
| 1665 | North Dakota | state | 2014→2015 | rev: other_revenue | $428.4M | $601.9M | $173.5M (+40%) | `rule:interest-earnings` | U20 +$157.4M; U50 +$19.4M; U41 -$7.0M |
| 1666 | Detroit, MI | city | 2020→2021 | spend: other | $327.8M | $501.3M | $173.5M (+53%) | `rule:current-operations` | E89 +$145.2M; F89 +$41.0M; E52 -$8.1M |
| 1667 | Iowa | state+local | 2020→2021 | rev: corporate_income_tax | $620.5M | $793.6M | $173.2M (+28%) | `rule:income-taxes` | T41 +$173.2M |
| 1668 | Iowa | state | 2020→2021 | rev: corporate_income_tax | $620.5M | $793.6M | $173.2M (+28%) | `rule:income-taxes` | T41 +$173.2M |
| 1669 | Denver, CO | city | 2018→2019 | rev: property_tax | $477.5M | $305.0M | -$172.6M (-36%) | `rule:taxes` | T01 -$172.6M |
| 1670 | Illinois | state | 2023→2024 | spend: housing_community_development | $624.9M | $452.3M | -$172.5M (-28%) | `rule:pandemic-programs` | E50 -$137.2M; M50 -$35.4M |
| 1671 | Utah | state+local | 2021→2022 | spend: parks_recreation | $675.1M | $847.5M | $172.4M (+26%) | `rule:current-operations` | E61 +$132.8M; F61 +$85.0M; G61 -$45.5M |
| 1672 | Denver, CO | city | 2020→2021 | rev: federal_aid | $345.9M | $518.0M | $172.1M (+50%) | `rule:federal-relief-2020-2024` | B89 +$511.3M; B01 -$302.8M; B79 -$20.5M |
| 1673 | Columbus, OH | city | 2019→2020 | rev: federal_aid | $146.7M | $318.6M | $171.8M (+117%) | `rule:federal-relief-2020-2024` | B42 +$160.4M; B89 +$6.1M; B46 +$3.0M |
| 1674 | Mississippi | state+local | 2021→2022 | spend: housing_community_development | $371.7M | $543.4M | $171.7M (+46%) | `rule:pandemic-programs` | E50 +$178.0M; F50 -$3.3M; G50 -$3.0M |
| 1675 | Charlotte, NC | city | 2022→2023 | rev: sales_tax | $182.9M | $354.5M | $171.6M (+94%) | `rule:taxes` | T09 +$171.6M |
| 1676 | West Virginia | state+local | 2019→2020 | spend: hospitals | $366.4M | $537.8M | $171.4M (+47%) | `rule:current-operations` | E36 +$168.8M; G36 +$2.3M; F36 +$369K |
| 1677 | Los Angeles, CA | city | 2015→2016 | rev: state_aid | $491.9M | $320.5M | -$171.4M (-35%) | `rule:state-local-aid` | C50 -$88.9M; C89 -$62.4M; C46 -$21.5M |
| 1678 | Oregon | state | 2017→2018 | rev: corporate_income_tax | $633.0M | $804.5M | $171.4M (+27%) | `rule:income-taxes` | T41 +$171.4M |
| 1679 | Oklahoma | state+local | 2023→2024 | spend: interest_on_debt | $556.3M | $727.7M | $171.4M (+31%) | `rule:interest-paid` | I89 +$171.4M |
| 1680 | Austin, TX | city | 2020→2021 | spend: highways | $203.1M | $374.3M | $171.2M (+84%) | `rule:census-imputed` | F44 +$166.2M (imputed); E44 +$5.4M (imputed); G44 -$443K (imputed) |
| 1681 | Arizona | state | 2013→2014 | spend: hospitals | $683.8M | $854.9M | $171.1M (+25%) | `rule:current-operations` | E36 +$172.8M; G36 -$3.5M; F36 +$1.8M |
| 1682 | Jacksonville, FL | city | 2015→2016 | rev: other_revenue | $310.4M | $139.4M | -$171.1M (-55%) | `rule:misc-revenue` | U99 -$176.6M; U01 +$2.4M; U30 +$1.8M |
| 1683 | Philadelphia, PA | city | 2016→2017 | spend: public_welfare | $371.6M | $200.6M | -$171.0M (-46%) | `rule:medicaid-welfare` | E75 -$177.2M; E79 +$6.2M |
| 1684 | Baltimore, MD | city | 2015→2016 | spend: other | $423.7M | $252.9M | -$170.8M (-40%) | `rule:current-operations` | E89 -$160.1M; E52 -$12.6M; F60 +$1.2M |
| 1685 | San Diego, CA | city | 2022→2023 | spend: parks_recreation | $389.2M | $559.8M | $170.6M (+44%) | `rule:current-operations` | E61 +$95.9M; F61 +$74.7M |
| 1686 | San Diego, CA | city | 2023→2024 | spend: parks_recreation | $559.8M | $730.3M | $170.5M (+30%) | `rule:capital-outlay` | F61 +$102.4M; E61 +$68.1M |
| 1687 | Memphis, TN | city | 2018→2019 | spend: other | $416.4M | $246.1M | -$170.3M (-41%) | `rule:capital-outlay` | F89 -$185.1M; E89 +$11.8M; G89 +$1.4M |
| 1688 | Phoenix, AZ | city | 2018→2019 | rev: other_revenue | $397.2M | $226.9M | -$170.3M (-43%) | `rule:misc-revenue` | U50 -$157.5M; U20 +$13.7M (imputed); U99 -$11.1M |
| 1689 | Denver, CO | city | 2022→2023 | spend: interest_on_debt | $350.8M | $520.9M | $170.2M (+49%) | `rule:interest-paid` | I89 +$170.2M |
| 1690 | Tennessee | state+local | 2021→2022 | rev: individual_income_tax | $179.4M | $9.5M | -$169.9M (-95%) | `rule:income-taxes` | T40 -$169.9M |
| 1691 | Tennessee | state | 2021→2022 | rev: individual_income_tax | $179.4M | $9.5M | -$169.9M (-95%) | `rule:income-taxes` | T40 -$169.9M |
| 1692 | Oklahoma | state+local | 2016→2017 | rev: corporate_income_tax | $327.8M | $157.9M | -$169.8M (-52%) | `rule:income-taxes` | T41 -$169.8M |
| 1693 | Oklahoma | state | 2016→2017 | rev: corporate_income_tax | $327.8M | $157.9M | -$169.8M (-52%) | `rule:income-taxes` | T41 -$169.8M |
| 1694 | Nashville, TN | city | 2012→2013 | spend: other | $405.3M | $235.7M | -$169.6M (-42%) | `rule:capital-outlay` | F89 -$113.4M; E89 -$52.7M; G89 -$8.5M |
| 1695 | New Jersey | state | 2021→2022 | spend: parks_recreation | $161.4M | $331.0M | $169.6M (+105%) | `rule:current-operations` | E61 +$99.8M; F61 +$86.8M; G61 -$15.9M |
| 1696 | Huntsville, AL | city | 2021→2022 | spend: other | $298.1M | $128.7M | -$169.4M (-57%) | `rule:capital-outlay` | F89 -$140.5M; M89 -$29.4M; E52 +$1.5M |
| 1697 | Albuquerque, NM | city | 2020→2021 | rev: state_aid | $257.3M | $88.1M | -$169.2M (-66%) | `rule:state-local-aid` | C30 -$220.2M; C89 +$33.5M; C79 +$19.4M |
| 1698 | Virginia | state | 2023→2024 | spend: natural_resources | $587.4M | $756.4M | $169.0M (+29%) | `rule:current-operations` | E59 +$140.5M; M59 +$50.6M; F59 -$22.2M |
| 1699 | New Mexico | state+local | 2014→2015 | spend: corrections | $588.5M | $757.3M | $168.8M (+29%) | `rule:current-operations` | E05 +$99.3M; E04 +$71.9M; F04 -$1.4M |
| 1700 | West Virginia | state+local | 2020→2021 | rev: corporate_income_tax | $152.0M | $320.5M | $168.5M (+111%) | `rule:income-taxes` | T41 +$168.5M |
| 1701 | West Virginia | state | 2020→2021 | rev: corporate_income_tax | $152.0M | $320.5M | $168.5M (+111%) | `rule:income-taxes` | T41 +$168.5M |
| 1702 | Honolulu, HI | city | 2023→2024 | rev: federal_aid | $401.7M | $233.3M | -$168.4M (-42%) | `rule:federal-relief-2020-2024` | B89 -$168.4M |
| 1703 | New Mexico | state | 2014→2015 | spend: corrections | $377.2M | $545.4M | $168.2M (+45%) | `rule:current-operations` | E05 +$98.2M; E04 +$70.6M; M05 -$3.4M |
| 1704 | Wyoming | state | 2020→2021 | spend: health | $400.3M | $568.4M | $168.1M (+42%) | `rule:pandemic-programs` | E32 +$166.5M; M32 +$1.0M; G32 +$535K |
| 1705 | Seattle, WA | city | 2020→2021 | spend: sewerage_solid_waste | $586.9M | $418.9M | -$168.0M (-29%) | `rule:census-2022-codes` | M80 -$167.5M; G80 -$14.0M; F80 +$7.6M |
| 1706 | Bridgeport, CT | city | 2021→2022 | rev: state_aid | $482.0M | $314.0M | -$167.9M (-35%) | `rule:state-local-aid` | C89 +$309.5M; C21 -$273.4M; C30 -$197.9M |
| 1707 | South Carolina | state | 2023→2024 | spend: natural_resources | $388.4M | $556.2M | $167.8M (+43%) | `rule:current-operations` | E59 +$93.2M; F59 +$75.2M; M59 -$586K |
| 1708 | New York | state | 2014→2015 | spend: sewerage_solid_waste | $501.3M | $333.7M | -$167.6M (-33%) | `rule:current-operations` | M80 -$163.3M; M81 -$3.7M; E81 -$328K |
| 1709 | New Mexico | state+local | 2023→2024 | rev: corporate_income_tax | $442.7M | $610.2M | $167.5M (+38%) | `rule:income-taxes` | T41 +$167.5M |
| 1710 | New Mexico | state | 2023→2024 | rev: corporate_income_tax | $442.7M | $610.2M | $167.5M (+38%) | `rule:income-taxes` | T41 +$167.5M |
| 1711 | Kansas | state | 2021→2022 | spend: government_administration | $570.4M | $737.9M | $167.5M (+29%) | `rule:census-2022-financial-administration` | E23 +$116.7M; E25 +$47.8M; E29 +$5.0M |
| 1712 | Nebraska | state | 2022→2023 | spend: natural_resources | $214.2M | $381.5M | $167.3M (+78%) | `rule:current-operations` | E59 +$139.1M; M59 +$16.0M; F59 +$12.2M |
| 1713 | Phoenix, AZ | city | 2017→2018 | spend: other | $582.4M | $749.2M | $166.8M (+29%) | `rule:capital-outlay` | F01 +$120.2M; E01 +$18.2M; E52 +$8.3M |
| 1714 | Hawaii | state+local | 2023→2024 | rev: corporate_income_tax | $347.8M | $514.6M | $166.8M (+48%) | `rule:income-taxes` | T41 +$166.8M |
| 1715 | Hawaii | state | 2023→2024 | rev: corporate_income_tax | $347.8M | $514.6M | $166.8M (+48%) | `rule:income-taxes` | T41 +$166.8M |
| 1716 | Mississippi | state+local | 2020→2021 | spend: health | $407.0M | $573.7M | $166.7M (+41%) | `rule:pandemic-programs` | E32 +$174.3M; G32 -$9.5M; F32 +$1.8M |
| 1717 | Jacksonville, FL | city | 2020→2021 | rev: federal_aid | $364.9M | $198.3M | -$166.6M (-46%) | `rule:federal-relief-2020-2024` | B89 -$121.6M; B79 -$15.9M; B01 -$11.9M |
| 1718 | South Dakota | state | 2020→2021 | spend: government_administration | $248.0M | $414.6M | $166.6M (+67%) | `rule:current-operations` | E23 +$168.3M; F31 -$1.6M; E25 -$901K |
| 1719 | Utah | state+local | 2012→2013 | spend: parks_recreation | $644.2M | $478.5M | -$165.7M (-26%) | `rule:current-operations` | E61 -$133.2M; F61 -$25.6M; G61 -$6.9M |
| 1720 | Delaware | state+local | 2021→2022 | rev: corporate_income_tax | $341.9M | $507.5M | $165.6M (+48%) | `rule:income-taxes` | T41 +$165.6M |
| 1721 | New York | state+local | 2018→2019 | spend: natural_resources | $544.5M | $710.0M | $165.5M (+30%) | `rule:current-operations` | E59 +$100.6M; G59 +$35.4M; F59 +$29.4M |
| 1722 | Wyoming | state+local | 2018→2019 | spend: health | $590.7M | $425.3M | -$165.4M (-28%) | `rule:current-operations` | E32 -$166.6M; G32 +$798K; F32 +$424K |
| 1723 | Indianapolis, IN | city | 2011→2012 | rev: state_aid | $577.7M | $743.0M | $165.3M (+29%) | `rule:state-local-aid` | C79 +$118.0M; C50 +$66.4M; C30 -$34.3M |
| 1724 | Nashville, TN | city | 2023→2024 | spend: other | $363.0M | $528.2M | $165.2M (+46%) | `rule:capital-outlay` | F89 +$125.1M; E89 +$28.1M; F52 +$5.8M |
| 1725 | Baltimore, MD | city | 2017→2018 | rev: other_revenue | $91.1M | $256.2M | $165.1M (+181%) | `rule:misc-revenue` | U99 +$133.2M; U30 +$20.3M; U20 +$11.4M |
| 1726 | Philadelphia, PA | city | 2022→2023 | spend: housing_community_development | $479.9M | $645.0M | $165.1M (+34%) | `rule:current-operations` | E50 +$165.1M |
| 1727 | San Diego, CA | city | 2019→2020 | rev: federal_aid | $291.0M | $455.7M | $164.7M (+57%) | `rule:federal-relief-2020-2024` | B89 +$103.4M; B01 +$26.8M; B50 +$17.7M |
| 1728 | Alabama | state+local | 2022→2023 | spend: parks_recreation | $472.2M | $636.5M | $164.3M (+35%) | `rule:current-operations` | E61 +$94.2M; F61 +$70.1M |
| 1729 | Delaware | state | 2021→2022 | rev: corporate_income_tax | $334.8M | $498.9M | $164.1M (+49%) | `rule:income-taxes` | T41 +$164.1M |
| 1730 | New Orleans, LA | city | 2019→2020 | rev: property_tax | $299.7M | $463.5M | $163.8M (+55%) | `rule:taxes` | T01 +$163.8M |
| 1731 | Pennsylvania | state | 2016→2017 | rev: local_aid | $205.5M | $41.7M | -$163.8M (-80%) | `rule:state-local-aid` | D21 -$172.2M; D46 +$6.0M; D89 +$2.0M |
| 1732 | San Diego, CA | city | 2021→2022 | rev: other_taxes | $353.0M | $516.7M | $163.7M (+46%) | `rule:taxes` | T19 +$130.8M; T15 +$27.4M; T51 +$3.7M |
| 1733 | Honolulu, HI | city | 2020→2021 | spend: government_administration | $208.9M | $372.5M | $163.7M (+78%) | `rule:current-operations` | E29 +$190.8M; F29 -$25.2M; G23 -$7.2M |
| 1734 | Alaska | state+local | 2021→2022 | spend: housing_community_development | $311.6M | $475.2M | $163.6M (+52%) | `rule:pandemic-programs` | E50 +$167.8M; G50 -$4.2M; F50 +$22K |
| 1735 | Jacksonville, FL | city | 2021→2022 | spend: other | $597.8M | $761.4M | $163.6M (+27%) | `rule:capital-outlay` | F01 +$67.8M; E89 +$48.1M; F89 +$31.8M |
| 1736 | Idaho | state+local | 2022→2023 | spend: parks_recreation | $255.3M | $418.9M | $163.6M (+64%) | `rule:capital-outlay` | F61 +$132.0M; E61 +$31.6M |
| 1737 | Arizona | state | 2021→2022 | spend: police | $335.4M | $498.7M | $163.3M (+49%) | `rule:current-operations` | E62 +$140.0M; F62 +$44.5M; G62 -$26.2M |
| 1738 | Connecticut | state | 2018→2019 | rev: local_aid | $233.4M | $396.5M | $163.1M (+70%) | `rule:state-local-aid` | D89 +$163.2M; D21 -$90K |
| 1739 | North Dakota | state+local | 2016→2017 | spend: parks_recreation | $241.9M | $404.5M | $162.6M (+67%) | `rule:current-operations` | E61 +$88.5M; F61 +$61.0M; G61 +$13.1M |
| 1740 | San Diego, CA | city | 2016→2017 | rev: other_revenue | $549.0M | $386.4M | -$162.5M (-30%) | `rule:misc-revenue` | U50 -$104.0M; U99 -$92.0M; U01 +$62.8M |
| 1741 | Utah | state+local | 2019→2020 | rev: corporate_income_tax | $522.4M | $360.2M | -$162.2M (-31%) | `rule:income-taxes` | T41 -$162.2M |
| 1742 | Utah | state | 2019→2020 | rev: corporate_income_tax | $522.4M | $360.2M | -$162.2M (-31%) | `rule:income-taxes` | T41 -$162.2M |
| 1743 | Columbus, OH | city | 2013→2014 | rev: individual_income_tax | $609.8M | $771.9M | $162.2M (+27%) | `rule:income-taxes` | T40 +$162.2M |
| 1744 | Colorado | state | 2016→2017 | rev: local_aid | $224.8M | $63.2M | -$161.6M (-72%) | `rule:state-local-aid` | D46 -$155.3M; D21 -$6.3M; D89 +$879K |
| 1745 | South Dakota | state | 2019→2020 | spend: highways | $617.7M | $779.3M | $161.6M (+26%) | `rule:capital-outlay` | F44 +$168.5M; G44 -$9.2M; E44 +$2.5M |
| 1746 | Iowa | state+local | 2012→2013 | spend: health | $567.3M | $406.1M | -$161.2M (-28%) | `rule:current-operations` | E32 -$160.4M; G32 -$887K; F32 +$71K |
| 1747 | Atlanta, GA | city | 2019→2020 | rev: local_aid | $333.0M | $172.1M | -$160.9M (-48%) | `rule:state-local-aid` | D30 -$163.4M; D89 +$3.7M; D46 -$1.2M |
| 1748 | Florida | state | 2015→2016 | spend: housing_community_development | $586.0M | $425.1M | -$160.9M (-27%) | `rule:current-operations` | E50 -$122.8M; M50 -$38.1M; G50 +$1K |
| 1749 | Mississippi | state+local | 2021→2022 | rev: corporate_income_tax | $550.2M | $710.7M | $160.5M (+29%) | `rule:income-taxes` | T41 +$160.5M |
| 1750 | Mississippi | state | 2021→2022 | rev: corporate_income_tax | $550.2M | $710.7M | $160.5M (+29%) | `rule:income-taxes` | T41 +$160.5M |
| 1751 | Alaska | state+local | 2015→2016 | rev: corporate_income_tax | $227.9M | $67.5M | -$160.4M (-70%) | `rule:income-taxes` | T41 -$160.4M |
| 1752 | Alaska | state | 2015→2016 | rev: corporate_income_tax | $227.9M | $67.5M | -$160.4M (-70%) | `rule:income-taxes` | T41 -$160.4M |
| 1753 | New Mexico | state+local | 2015→2016 | rev: corporate_income_tax | $249.9M | $89.7M | -$160.2M (-64%) | `rule:income-taxes` | T41 -$160.2M |
| 1754 | New Mexico | state | 2015→2016 | rev: corporate_income_tax | $249.9M | $89.7M | -$160.2M (-64%) | `rule:income-taxes` | T41 -$160.2M |
| 1755 | Kansas City, MO | city | 2022→2023 | spend: highways | $170.8M | $330.8M | $160.0M (+94%) | `rule:capital-outlay` | F44 +$121.9M; E44 +$38.1M |
| 1756 | Colorado | state+local | 2012→2013 | rev: corporate_income_tax | $492.2M | $652.2M | $160.0M (+32%) | `rule:income-taxes` | T41 +$160.0M |
| 1757 | Colorado | state | 2012→2013 | rev: corporate_income_tax | $492.2M | $652.2M | $160.0M (+32%) | `rule:income-taxes` | T41 +$160.0M |
| 1758 | New York | state | 2023→2024 | spend: sewerage_solid_waste | $510.6M | $670.4M | $159.8M (+31%) | `rule:current-operations` | M80 +$155.9M; E81 +$6.1M; E80 -$4.0M |
| 1759 | Vermont | state+local | 2023→2024 | rev: other_revenue | $625.9M | $785.5M | $159.6M (+26%) | `rule:misc-revenue` | U99 +$110.7M; U20 +$77.8M; U50 -$28.0M |
| 1760 | Alaska | state | 2017→2018 | spend: natural_resources | $405.1M | $564.5M | $159.4M (+39%) | `rule:current-operations` | E59 +$147.3M; G59 +$31.0M; M59 -$19.6M |
| 1761 | Colorado | state | 2015→2016 | rev: local_aid | $65.4M | $224.8M | $159.4M (+244%) | `rule:state-local-aid` | D46 +$154.6M; D21 +$5.0M; D89 +$359K |
| 1762 | Ohio | state+local | 2012→2013 | rev: corporate_income_tax | $302.4M | $461.7M | $159.2M (+53%) | `rule:income-taxes` | T41 +$159.2M |
| 1763 | Nevada | state+local | 2014→2015 | spend: parks_recreation | $550.4M | $709.6M | $159.2M (+29%) | `rule:capital-outlay` | G61 +$179.6M; F61 -$49.1M; E61 +$28.6M |
| 1764 | Florida | state | 2014→2015 | spend: housing_community_development | $427.5M | $586.0M | $158.5M (+37%) | `rule:current-operations` | E50 +$155.3M; M50 +$3.3M; G50 -$2K |
| 1765 | Louisiana | state | 2021→2022 | spend: housing_community_development | $74.1M | $232.2M | $158.1M (+213%) | `rule:pandemic-programs` | E50 +$141.3M; F50 +$15.2M; M50 +$14.4M |
| 1766 | Illinois | state+local | 2020→2021 | spend: natural_resources | $577.0M | $735.0M | $158.0M (+27%) | `rule:current-operations` | E59 +$147.2M; G59 +$14.2M; F59 -$3.5M |
| 1767 | Sacramento, CA | city | 2020→2021 | spend: housing_community_development | $77.0M | $233.6M | $156.6M (+203%) | `rule:pandemic-programs` | E50 +$116.1M; F50 +$40.5M |
| 1768 | Seattle, WA | city | 2014→2015 | rev: other_taxes | $404.4M | $560.9M | $156.5M (+39%) | `rule:taxes` | T29 +$53.0M; T24 +$36.8M; T19 +$29.7M |
| 1769 | Philadelphia, PA | city | 2021→2022 | rev: corporate_income_tax | $589.8M | $746.2M | $156.4M (+27%) | `rule:income-taxes` | T41 +$156.4M |
| 1770 | Detroit, MI | city | 2023→2024 | rev: federal_aid | $579.7M | $736.0M | $156.3M (+27%) | `rule:federal-relief-2020-2024` | B89 +$156.3M |
| 1771 | West Virginia | state+local | 2021→2022 | spend: health | $363.6M | $519.7M | $156.1M (+43%) | `rule:pandemic-programs` | E32 +$152.1M; F32 +$10.2M; G32 -$6.3M |
| 1772 | North Dakota | state+local | 2020→2021 | spend: health | $216.9M | $372.9M | $155.9M (+72%) | `rule:current-operations` | E32 +$147.8M; G32 +$7.0M; F32 +$1.2M |
| 1773 | Chicago, IL | city | 2022→2023 | spend: sewerage_solid_waste | $540.1M | $384.4M | -$155.7M (-29%) | `rule:census-imputed` | F80 -$163.1M (imputed); E81 +$11.9M; E80 -$4.5M (imputed) |
| 1774 | West Virginia | state+local | 2022→2023 | spend: hospitals | $511.2M | $666.6M | $155.4M (+30%) | `rule:pandemic-programs` | E36 +$159.0M; F36 -$3.6M |
| 1775 | Seattle, WA | city | 2019→2020 | rev: federal_aid | $46.4M | $201.7M | $155.3M (+335%) | `rule:federal-relief-2020-2024` | B89 +$106.5M; B46 +$34.3M; B50 +$10.8M |
| 1776 | San Francisco, CA | city | 2016→2017 | rev: federal_aid | $373.2M | $528.2M | $155.0M (+42%) | `rule:federal-aid` | B89 +$143.3M; B46 +$14.0M; B42 -$6.8M |
| 1777 | Kentucky | state | 2021→2022 | spend: corrections | $590.1M | $745.0M | $154.9M (+26%) | `rule:current-operations` | E04 +$121.0M; E05 +$18.2M; M04 +$12.7M |
| 1778 | Nashville, TN | city | 2021→2022 | rev: sales_tax | $481.4M | $636.3M | $154.9M (+32%) | `rule:taxes` | T09 +$154.9M |
| 1779 | Kansas | state | 2020→2021 | spend: health | $459.3M | $613.7M | $154.4M (+34%) | `rule:current-operations` | E32 +$140.0M; M32 +$9.7M; G32 +$4.8M |
| 1780 | Vermont | state+local | 2022→2023 | rev: other_revenue | $471.6M | $625.9M | $154.3M (+33%) | `rule:interest-earnings` | U20 +$105.3M; U50 +$40.5M; U95 +$12.8M |
| 1781 | Hawaii | state | 2020→2021 | spend: highways | $533.4M | $687.4M | $154.0M (+29%) | `rule:current-operations` | E44 +$142.7M; M44 +$20.7M; F44 -$18.5M |
| 1782 | New York | state+local | 2023→2024 | spend: natural_resources | $613.7M | $767.6M | $153.9M (+25%) | `rule:current-operations` | E59 +$94.6M; F59 +$59.3M |
| 1783 | Kentucky | state | 2021→2022 | spend: housing_community_development | $291.8M | $445.0M | $153.2M (+53%) | `rule:pandemic-programs` | E50 +$146.8M; M50 +$6.9M; G50 -$512K |
| 1784 | West Virginia | state | 2021→2022 | spend: health | $417.7M | $570.8M | $153.1M (+37%) | `rule:pandemic-programs` | E32 +$131.3M; M32 +$21.8M; F32 +$4.4M |
| 1785 | Oklahoma | state+local | 2015→2016 | spend: natural_resources | $318.8M | $165.8M | -$153.0M (-48%) | `rule:current-operations` | E59 -$142.4M; G59 -$8.1M; F59 -$2.5M |
| 1786 | New Orleans, LA | city | 2013→2014 | rev: state_aid | $409.8M | $257.1M | -$152.7M (-37%) | `rule:state-local-aid` | C89 -$101.5M; C50 +$32.1M; C91 -$29.6M |
| 1787 | Newark, NJ | city | 2016→2017 | rev: federal_aid | $13.2M | $165.6M | $152.4M (+1154%) | `rule:census-imputed` | B50 +$143.5M; B42 +$9.2M (imputed); B89 -$242K (imputed) |
| 1788 | New York | state | 2022→2023 | spend: sewerage_solid_waste | $358.9M | $510.6M | $151.7M (+42%) | `rule:current-operations` | M80 +$154.1M; M81 -$6.0M; E80 +$4.0M |
| 1789 | Oklahoma City, OK | city | 2020→2021 | rev: other_revenue | $221.9M | $70.4M | -$151.5M (-68%) | `rule:misc-revenue` | U20 -$52.2M; U99 -$51.4M; U50 -$47.4M |
| 1790 | Jacksonville, FL | city | 2018→2019 | spend: other | $364.5M | $516.0M | $151.4M (+42%) | `rule:current-operations` | E89 +$83.1M; F89 +$37.1M; F01 +$16.8M |
| 1791 | Arkansas | state | 2023→2024 | spend: health | $367.1M | $216.1M | -$151.0M (-41%) | `rule:pandemic-programs` | E32 -$145.4M; M32 -$5.6M |
| 1792 | Connecticut | state | 2013→2014 | spend: housing_community_development | $133.9M | $284.2M | $150.3M (+112%) | `rule:current-operations` | M50 +$139.1M; E50 +$11.2M; G50 +$11K |
| 1793 | Alaska | state | 2021→2022 | spend: health | $559.0M | $408.9M | -$150.1M (-27%) | `rule:pandemic-programs` | M32 -$192.8M; E32 +$45.5M; G32 -$3.3M |
| 1794 | Virginia | state | 2014→2015 | spend: police | $575.7M | $426.1M | -$149.7M (-26%) | `rule:current-operations` | M62 -$172.7M; E62 +$34.1M; G62 -$10.8M |
| 1795 | Atlanta, GA | city | 2014→2015 | spend: other | $528.3M | $677.8M | $149.5M (+28%) | `rule:capital-outlay` | F01 +$80.0M; E89 +$54.6M; G01 +$10.1M |
| 1796 | Nashville, TN | city | 2020→2021 | spend: housing_community_development | $0K | $149.5M | $149.5M (new) | `rule:current-operations` | E50 +$149.5M |
| 1797 | Honolulu, HI | city | 2023→2024 | spend: other | $418.8M | $568.3M | $149.5M (+36%) | `rule:current-operations` | E89 +$186.8M; F89 -$35.3M; L89 -$3.2M |
| 1798 | Arkansas | state+local | 2020→2021 | rev: corporate_income_tax | $469.0M | $618.5M | $149.4M (+32%) | `rule:income-taxes` | T41 +$149.4M |
| 1799 | Arkansas | state | 2020→2021 | rev: corporate_income_tax | $469.0M | $618.5M | $149.4M (+32%) | `rule:income-taxes` | T41 +$149.4M |
| 1800 | Illinois | state | 2022→2023 | rev: local_aid | $535.4M | $684.5M | $149.1M (+28%) | `rule:state-local-aid` | D79 +$144.1M; D46 +$21.9M; D89 -$15.9M |
| 1801 | Maine | state | 2022→2023 | rev: other_revenue | $419.8M | $568.8M | $149.0M (+36%) | `rule:misc-revenue` | U99 +$83.7M; U20 +$58.3M; U50 +$8.3M |
| 1802 | Delaware | state+local | 2014→2015 | spend: interest_on_debt | $453.2M | $304.3M | -$148.9M (-33%) | `rule:interest-paid` | I89 -$148.9M |
| 1803 | Hawaii | state | 2017→2018 | spend: highways | $316.5M | $465.3M | $148.8M (+47%) | `rule:capital-outlay` | F44 +$154.6M; E44 -$8.8M; G44 +$7.2M |
| 1804 | Louisiana | state | 2014→2015 | spend: housing_community_development | $298.7M | $149.9M | -$148.8M (-50%) | `rule:current-operations` | E50 -$146.9M; F50 -$856K; G50 -$760K |
| 1805 | Nashville, TN | city | 2023→2024 | spend: government_administration | $280.5M | $429.0M | $148.6M (+53%) | `rule:current-operations` | E29 +$81.4M; F29 +$31.5M; E25 +$13.2M |
| 1806 | Colorado | state | 2023→2024 | spend: housing_community_development | $274.1M | $422.5M | $148.4M (+54%) | `rule:current-operations` | E50 +$174.8M; M50 -$26.4M |
| 1807 | Des Moines, IA | city | 2021→2022 | spend: other | $265.6M | $117.2M | -$148.3M (-56%) | `rule:capital-outlay` | F89 -$132.4M; F01 -$15.3M; E89 +$4.6M |
| 1808 | Iowa | state+local | 2020→2021 | spend: housing_community_development | $279.7M | $427.9M | $148.2M (+53%) | `rule:current-operations` | E50 +$146.2M; G50 +$6.9M; F50 -$4.9M |
| 1809 | Honolulu, HI | city | 2022→2023 | rev: state_aid | $157.7M | $305.8M | $148.1M (+94%) | `rule:state-local-aid` | C89 +$148.1M |
| 1810 | Nebraska | state+local | 2022→2023 | spend: natural_resources | $318.7M | $466.8M | $148.1M (+46%) | `rule:current-operations` | E59 +$143.0M; F59 +$5.0M |
| 1811 | Philadelphia, PA | city | 2013→2014 | rev: other_revenue | $234.1M | $86.1M | -$148.0M (-63%) | `rule:misc-revenue` | U99 -$81.3M; U20 -$34.5M; U30 -$27.5M |
| 1812 | Colorado | state | 2023→2024 | spend: natural_resources | $520.9M | $668.8M | $147.9M (+28%) | `rule:current-operations` | E59 +$79.9M; M59 +$40.1M; F59 +$27.9M |
| 1813 | Oregon | state | 2021→2022 | spend: interest_on_debt | $337.8M | $190.0M | -$147.8M (-44%) | `rule:interest-paid` | I89 -$147.8M |
| 1814 | Charlotte, NC | city | 2014→2015 | spend: sewerage_solid_waste | $264.7M | $116.9M | -$147.8M (-56%) | `rule:capital-outlay` | F80 -$142.7M; E80 -$9.2M; E81 +$3.1M |
| 1815 | Hawaii | state+local | 2020→2021 | rev: corporate_income_tax | $43.7M | $191.4M | $147.7M (+338%) | `rule:income-taxes` | T41 +$147.7M |
| 1816 | Hawaii | state | 2020→2021 | rev: corporate_income_tax | $43.7M | $191.4M | $147.7M (+338%) | `rule:income-taxes` | T41 +$147.7M |
| 1817 | Phoenix, AZ | city | 2022→2023 | rev: other_revenue | $199.1M | $346.6M | $147.5M (+74%) | `rule:census-imputed` | U20 +$139.4M (imputed); U11 +$19.9M; U99 -$13.1M |
| 1818 | Arizona | state | 2017→2018 | rev: local_aid | $244.8M | $392.1M | $147.3M (+60%) | `rule:state-local-aid` | D89 +$111.8M; D46 +$17.4M; D79 +$17.0M |
| 1819 | San Francisco, CA | city | 2019→2020 | spend: housing_community_development | $413.6M | $560.9M | $147.3M (+36%) | `rule:current-operations` | E50 +$148.9M; M50 -$1.7M |
| 1820 | District of Columbia | state+local | 2017→2018 | spend: highways | $454.3M | $601.1M | $146.8M (+32%) | `rule:current-operations` | E44 +$87.2M; F44 +$62.3M; G44 -$2.7M |
| 1821 | Hawaii | state+local | 2019→2020 | rev: corporate_income_tax | $190.5M | $43.7M | -$146.8M (-77%) | `rule:income-taxes` | T41 -$146.8M |
| 1822 | Hawaii | state | 2019→2020 | rev: corporate_income_tax | $190.5M | $43.7M | -$146.8M (-77%) | `rule:income-taxes` | T41 -$146.8M |
| 1823 | Oklahoma | state | 2015→2016 | spend: natural_resources | $302.8M | $156.0M | -$146.8M (-48%) | `rule:current-operations` | E59 -$140.1M; G59 -$8.2M; M59 +$3.3M |
| 1824 | Tennessee | state | 2023→2024 | spend: hospitals | $573.4M | $720.1M | $146.8M (+26%) | `rule:current-operations` | E36 +$142.6M; M36 +$4.2M; F36 -$72K |
| 1825 | New Hampshire | state+local | 2021→2022 | spend: housing_community_development | $296.7M | $443.4M | $146.8M (+49%) | `rule:current-operations` | E50 +$149.3M; G50 -$6.3M; F50 +$3.8M |
| 1826 | Seattle, WA | city | 2015→2016 | spend: other | $356.4M | $503.0M | $146.6M (+41%) | `rule:current-operations` | E89 +$112.2M; F89 +$31.4M; E66 +$5.2M |
| 1827 | Nashville, TN | city | 2021→2022 | rev: federal_aid | $296.4M | $149.9M | -$146.5M (-49%) | `rule:federal-relief-2020-2024` | B89 +$135.6M; B79 -$125.4M; B50 -$109.4M |
| 1828 | New Hampshire | state | 2021→2022 | spend: housing_community_development | $177.3M | $323.4M | $146.1M (+82%) | `rule:pandemic-programs` | E50 +$146.6M; G50 -$488K; F50 +$21K |
| 1829 | North Dakota | state+local | 2017→2018 | spend: parks_recreation | $404.5M | $258.4M | -$146.1M (-36%) | `rule:capital-outlay` | E61 -$65.8M; F61 -$63.1M; G61 -$17.2M |
| 1830 | New York | state | 2018→2019 | spend: natural_resources | $564.6M | $710.6M | $146.0M (+26%) | `rule:current-operations` | M59 +$56.6M; E59 +$31.8M; F59 +$29.2M |
| 1831 | Detroit, MI | city | 2021→2022 | rev: property_tax | $192.4M | $338.3M | $145.9M (+76%) | `rule:taxes` | T01 +$145.9M |
| 1832 | Rhode Island | state | 2019→2020 | spend: health | $254.0M | $399.9M | $145.9M (+57%) | `rule:current-operations` | E32 +$144.5M; G32 +$1.3M; F32 +$93K |
| 1833 | Montana | state | 2021→2022 | rev: other_revenue | $423.6M | $569.4M | $145.8M (+34%) | `rule:misc-revenue` | U99 +$83.1M; U50 +$27.2M; U41 +$26.1M |
| 1834 | San Francisco, CA | city | 2012→2013 | rev: other_revenue | $384.0M | $238.2M | -$145.8M (-38%) | `rule:interest-earnings` | U99 -$87.8M; U20 -$86.4M; U30 +$20.4M |
| 1835 | Kansas | state+local | 2023→2024 | spend: housing_community_development | $466.2M | $320.5M | -$145.7M (-31%) | `rule:pandemic-programs` | E50 -$116.9M; F50 -$28.8M |
| 1836 | Las Vegas, NV | city | 2021→2022 | spend: police | $163.8M | $18.0M | -$145.7M (-89%) | `rule:census-2022-codes` | M62 -$146.6M; F62 +$645K; E62 +$363K |
| 1837 | Baltimore, MD | city | 2021→2022 | rev: other_taxes | $240.3M | $385.8M | $145.5M (+61%) | `rule:taxes` | T51 +$77.7M; T19 +$48.2M; T15 +$17.0M |
| 1838 | Sacramento, CA | city | 2021→2022 | spend: other | $451.6M | $597.0M | $145.5M (+32%) | `rule:census-2022-codes` | L89 +$225.5M; F89 -$88.1M; M89 +$41.3M |
| 1839 | Charleston, SC | city | 2013→2014 | DEBT | $462.4M | $317.0M | -$145.4M (-31%) | `rule:census-imputed` | 49U -$145.4M (imputed) |
| 1840 | Charleston, SC | city | 2014→2015 | DEBT | $317.0M | $171.7M | -$145.4M (-46%) | `rule:census-imputed` | 49U -$145.4M (imputed) |
| 1841 | Charleston, SC | city | 2015→2016 | DEBT | $171.7M | $26.3M | -$145.4M (-85%) | `rule:census-imputed` | 49U -$145.4M (imputed) |
| 1842 | Dallas, TX | city | 2022→2023 | rev: other_revenue | $155.7M | $301.1M | $145.4M (+93%) | `rule:interest-earnings` | U20 +$141.6M; U01 +$7.6M; U11 +$3.2M |
| 1843 | Ohio | state | 2021→2022 | spend: sewerage_solid_waste | $107.8M | $253.0M | $145.3M (+135%) | `rule:current-operations` | M80 +$141.3M; E81 +$4.0M; G81 -$64K |
| 1844 | Connecticut | state | 2019→2020 | rev: local_aid | $396.5M | $541.7M | $145.3M (+37%) | `rule:state-local-aid` | D89 +$145.1M; D21 +$190K |
| 1845 | Alabama | state | 2021→2022 | spend: housing_community_development | $94.6M | $239.7M | $145.2M (+154%) | `rule:pandemic-programs` | M50 +$145.2M; G50 -$173K; F50 +$71K |
| 1846 | Delaware | state | 2014→2015 | spend: interest_on_debt | $382.2M | $237.1M | -$145.1M (-38%) | `rule:interest-paid` | I89 -$145.1M |
| 1847 | Ohio | state | 2012→2013 | rev: corporate_income_tax | $117.4M | $262.2M | $144.8M (+123%) | `rule:income-taxes` | T41 +$144.8M |
| 1848 | San Diego, CA | city | 2016→2017 | rev: other_taxes | $330.3M | $475.0M | $144.7M (+44%) | `rule:taxes` | T29 +$64.6M; T15 +$60.0M; T19 +$17.7M |
| 1849 | Rhode Island | state+local | 2019→2020 | spend: health | $275.4M | $420.0M | $144.6M (+52%) | `rule:current-operations` | E32 +$143.1M; G32 +$1.3M; F32 +$93K |
| 1850 | Phoenix, AZ | city | 2023→2024 | spend: parks_recreation | $160.7M | $305.1M | $144.4M (+90%) | `rule:current-operations` | E61 +$113.3M; F61 +$31.1M |
| 1851 | Tennessee | state+local | 2019→2020 | rev: individual_income_tax | $201.9M | $57.6M | -$144.3M (-71%) | `rule:income-taxes` | T40 -$144.3M |
| 1852 | Tennessee | state | 2019→2020 | rev: individual_income_tax | $201.9M | $57.6M | -$144.3M (-71%) | `rule:income-taxes` | T40 -$144.3M |
| 1853 | New Mexico | state | 2018→2019 | spend: government_administration | $520.7M | $664.8M | $144.1M (+28%) | `rule:capital-outlay` | F31 +$96.5M; E25 +$24.9M; E23 +$11.6M |
| 1854 | Nebraska | state+local | 2021→2022 | rev: corporate_income_tax | $571.2M | $715.2M | $143.9M (+25%) | `rule:income-taxes` | T41 +$143.9M |
| 1855 | Nebraska | state | 2021→2022 | rev: corporate_income_tax | $571.2M | $715.2M | $143.9M (+25%) | `rule:income-taxes` | T41 +$143.9M |
| 1856 | Atlanta, GA | city | 2022→2023 | spend: other | $475.2M | $618.9M | $143.7M (+30%) | `rule:current-operations` | E01 +$70.7M; E89 +$69.2M; F89 +$6.3M |
| 1857 | Atlanta, GA | city | 2019→2020 | rev: property_tax | $432.9M | $576.6M | $143.7M (+33%) | `rule:taxes` | T01 +$143.7M |
| 1858 | Arkansas | state+local | 2018→2019 | rev: corporate_income_tax | $390.8M | $533.9M | $143.2M (+37%) | `rule:income-taxes` | T41 +$143.2M |
| 1859 | Arkansas | state | 2018→2019 | rev: corporate_income_tax | $390.8M | $533.9M | $143.2M (+37%) | `rule:income-taxes` | T41 +$143.2M |
| 1860 | Alaska | state+local | 2018→2019 | spend: natural_resources | $546.2M | $403.5M | -$142.7M (-26%) | `rule:current-operations` | E59 -$123.6M; G59 -$14.1M; F59 -$5.0M |
| 1861 | Jacksonville, FL | city | 2020→2021 | rev: local_aid | $208.5M | $351.2M | $142.7M (+68%) | `rule:state-local-aid` | D89 +$351.2M; D30 -$208.5M |
| 1862 | Arizona | state+local | 2018→2019 | rev: corporate_income_tax | $378.8M | $521.5M | $142.7M (+38%) | `rule:income-taxes` | T41 +$142.7M |
| 1863 | Nebraska | state+local | 2023→2024 | spend: sewerage_solid_waste | $559.6M | $702.2M | $142.7M (+25%) | `rule:capital-outlay` | F80 +$105.3M; E80 +$18.4M; E81 +$12.9M |
| 1864 | Wyoming | state | 2022→2023 | spend: highways | $562.8M | $704.8M | $142.0M (+25%) | `rule:capital-outlay` | F44 +$113.5M; E44 +$28.5M |
| 1865 | New Hampshire | state | 2015→2016 | rev: local_aid | $236.3M | $377.9M | $141.6M (+60%) | `rule:state-local-aid` | D79 +$143.4M; D46 -$1.6M; D21 -$1.5M |
| 1866 | San Antonio, TX | city | 2022→2023 | rev: other_revenue | $421.2M | $562.7M | $141.5M (+34%) | `rule:interest-earnings` | U20 +$164.3M; U11 -$30.9M; U40 +$6.3M |
| 1867 | Houston, TX | city | 2017→2018 | rev: other_revenue | $440.7M | $582.2M | $141.5M (+32%) | `rule:misc-revenue` | U99 +$121.3M; U20 +$19.5M; U01 +$2.9M |
| 1868 | Alaska | state+local | 2022→2023 | spend: housing_community_development | $475.2M | $333.9M | -$141.3M (-30%) | `rule:pandemic-programs` | E50 -$145.0M; F50 +$3.7M |
| 1869 | Arizona | state | 2018→2019 | rev: corporate_income_tax | $373.1M | $514.3M | $141.2M (+38%) | `rule:income-taxes` | T41 +$141.2M |
| 1870 | San Jose, CA | city | 2020→2021 | spend: housing_community_development | $43.2M | $184.4M | $141.1M (+327%) | `rule:current-operations` | E50 +$86.7M; F50 +$54.5M |
| 1871 | Pennsylvania | state | 2019→2020 | spend: parks_recreation | $354.8M | $495.7M | $140.9M (+40%) | `rule:current-operations` | E61 +$83.4M; F61 +$36.4M; G61 +$18.7M |
| 1872 | San Diego, CA | city | 2023→2024 | spend: highways | $499.9M | $640.5M | $140.6M (+28%) | `rule:capital-outlay` | F44 +$101.3M; E44 +$39.3M |
| 1873 | Louisiana | state | 2021→2022 | spend: police | $395.0M | $535.5M | $140.5M (+36%) | `rule:current-operations` | E62 +$127.1M; M62 +$15.3M; G62 -$9.0M |
| 1874 | Iowa | state | 2020→2021 | spend: housing_community_development | $173.7M | $314.2M | $140.5M (+81%) | `rule:pandemic-programs` | E50 +$135.6M; M50 +$4.9M |
| 1875 | Pennsylvania | state | 2022→2023 | spend: housing_community_development | $324.4M | $464.7M | $140.4M (+43%) | `rule:current-operations` | M50 +$99.2M; E50 +$41.4M; F50 -$229K |
| 1876 | Las Vegas, NV | city | 2021→2022 | spend: other | $119.7M | $259.7M | $140.0M (+117%) | `rule:current-operations` | M89 +$124.5M; E89 +$10.2M; F89 +$1.8M |
| 1877 | Arizona | state | 2019→2020 | spend: interest_on_debt | $316.8M | $456.6M | $139.8M (+44%) | `rule:interest-paid` | I89 +$139.8M |
| 1878 | Iowa | state | 2016→2017 | spend: natural_resources | $292.5M | $432.1M | $139.7M (+48%) | `rule:current-operations` | E59 +$145.6M; G59 -$3.1M; F59 -$1.7M |
| 1879 | Boston, MA | city | 2022→2023 | rev: other_revenue | $213.2M | $352.7M | $139.5M (+65%) | `rule:interest-earnings` | U20 +$115.2M; U99 +$17.8M; U40 +$6.3M |
| 1880 | Maryland | state+local | 2016→2017 | spend: natural_resources | $506.4M | $645.7M | $139.3M (+28%) | `rule:capital-outlay` | G59 +$73.5M; F59 +$44.8M; E59 +$21.1M |
| 1881 | San Diego, CA | city | 2012→2013 | spend: housing_community_development | $464.8M | $325.6M | -$139.2M (-30%) | `rule:capital-outlay` | F50 -$104.5M; E50 -$34.8M; G50 +$28K |
| 1882 | Oklahoma | state+local | 2012→2013 | rev: corporate_income_tax | $446.0M | $585.1M | $139.1M (+31%) | `rule:income-taxes` | T41 +$139.1M |
| 1883 | Oklahoma | state | 2012→2013 | rev: corporate_income_tax | $446.0M | $585.1M | $139.1M (+31%) | `rule:income-taxes` | T41 +$139.1M |
| 1884 | New Orleans, LA | city | 2017→2018 | rev: charges_fees | $422.6M | $561.7M | $139.1M (+33%) | `rule:charges` | A89 +$113.8M; A36 +$14.2M; A80 +$10.3M |
| 1885 | Hawaii | state | 2017→2018 | rev: local_aid | $225.8M | $364.8M | $139.0M (+62%) | `rule:state-local-aid` | D89 +$139.0M |
| 1886 | North Dakota | state | 2023→2024 | rev: individual_income_tax | $495.4M | $356.5M | -$139.0M (-28%) | `rule:income-taxes` | T40 -$139.0M |
| 1887 | North Dakota | state+local | 2023→2024 | rev: individual_income_tax | $495.4M | $356.5M | -$138.9M (-28%) | `rule:income-taxes` | T40 -$138.9M |
| 1888 | Louisiana | state | 2022→2023 | spend: housing_community_development | $232.2M | $93.6M | -$138.5M (-60%) | `rule:pandemic-programs` | E50 -$131.2M; M50 -$7.6M; F50 +$291K |
| 1889 | San Jose, CA | city | 2019→2020 | spend: highways | $101.7M | $239.8M | $138.1M (+136%) | `rule:capital-outlay` | F44 +$150.5M; M44 -$16.9M; E44 +$4.4M |
| 1890 | Houston, TX | city | 2020→2021 | spend: health | $117.7M | $255.7M | $138.0M (+117%) | `rule:pandemic-programs` | E32 +$127.8M; F32 +$8.6M; G32 +$1.6M |
| 1891 | Alaska | state+local | 2019→2020 | rev: corporate_income_tax | $332.5M | $194.7M | -$137.9M (-41%) | `rule:income-taxes` | T41 -$137.9M |
| 1892 | Alaska | state | 2019→2020 | rev: corporate_income_tax | $332.5M | $194.7M | -$137.9M (-41%) | `rule:income-taxes` | T41 -$137.9M |
| 1893 | Des Moines, IA | city | 2020→2021 | spend: other | $128.0M | $265.6M | $137.6M (+107%) | `rule:capital-outlay` | F89 +$129.2M; F01 +$6.9M; E89 +$6.5M |
| 1894 | Vermont | state+local | 2021→2022 | spend: government_administration | $379.8M | $517.3M | $137.5M (+36%) | `rule:current-operations` | E23 +$93.8M; E31 +$17.9M; E29 +$14.7M |
| 1895 | Indiana | state | 2023→2024 | spend: police | $401.6M | $539.1M | $137.5M (+34%) | `rule:current-operations` | E62 +$77.3M; F62 +$56.4M; M62 +$3.8M |
| 1896 | San Diego, CA | city | 2017→2018 | rev: other_revenue | $386.4M | $248.9M | -$137.5M (-36%) | `rule:misc-revenue` | U01 -$96.3M; U11 -$25.3M; U40 -$13.0M |
| 1897 | Louisiana | state+local | 2020→2021 | rev: corporate_income_tax | $450.4M | $587.7M | $137.3M (+30%) | `rule:income-taxes` | T41 +$137.3M |
| 1898 | Louisiana | state | 2020→2021 | rev: corporate_income_tax | $450.4M | $587.7M | $137.3M (+30%) | `rule:income-taxes` | T41 +$137.3M |
| 1899 | Louisiana | state+local | 2018→2019 | rev: corporate_income_tax | $358.2M | $495.4M | $137.2M (+38%) | `rule:income-taxes` | T41 +$137.2M |
| 1900 | Louisiana | state | 2018→2019 | rev: corporate_income_tax | $358.2M | $495.4M | $137.2M (+38%) | `rule:income-taxes` | T41 +$137.2M |
| 1901 | Nashville, TN | city | 2020→2021 | spend: other | $275.1M | $412.2M | $137.1M (+50%) | `rule:capital-outlay` | F89 +$116.4M; E89 +$43.2M; M92 -$30.4M |
| 1902 | Georgia | state | 2021→2022 | spend: police | $519.4M | $656.4M | $137.1M (+26%) | `rule:current-operations` | E62 +$93.4M; F62 +$68.8M; G62 -$25.6M |
| 1903 | Oklahoma | state+local | 2018→2019 | spend: housing_community_development | $507.7M | $644.6M | $136.9M (+27%) | `rule:current-operations` | E50 +$109.2M; F50 +$32.0M; G50 -$4.3M |
| 1904 | Seattle, WA | city | 2014→2015 | spend: other | $219.5M | $356.4M | $136.9M (+62%) | `rule:current-operations` | E89 +$64.9M; F89 +$53.6M; E52 +$17.0M |
| 1905 | Boston, MA | city | 2020→2021 | rev: other_taxes | $276.9M | $140.1M | -$136.8M (-49%) | `rule:taxes` | T19 -$122.5M; T29 -$13.0M; T21 -$852K |
| 1906 | Honolulu, HI | city | 2023→2024 | rev: state_aid | $305.8M | $169.1M | -$136.7M (-45%) | `rule:state-local-aid` | C89 -$136.7M |
| 1907 | Salt Lake City, UT | city | 2013→2014 | SPENDING TOTAL | $537.9M | $401.2M | -$136.7M (-25%) | `rule:unexplained` | F31 -$62.4M; I89 -$32.3M; F01 +$24.9M |
| 1908 | New Mexico | state | 2016→2017 | spend: interest_on_debt | $251.4M | $388.0M | $136.6M (+54%) | `rule:interest-paid` | I89 +$136.6M |
| 1909 | San Francisco, CA | city | 2015→2016 | rev: other_revenue | $229.7M | $366.1M | $136.5M (+59%) | `rule:misc-revenue` | U99 +$86.0M; U40 +$34.4M; U20 +$24.9M |
| 1910 | Washington | state | 2014→2015 | rev: local_aid | $249.4M | $385.8M | $136.4M (+55%) | `rule:state-local-aid` | D46 +$144.4M; D21 -$8.7M; D42 +$700K |
| 1911 | Arkansas | state+local | 2023→2024 | spend: health | $449.7M | $313.3M | -$136.4M (-30%) | `rule:pandemic-programs` | E32 -$136.6M; F32 +$177K |
| 1912 | Alaska | state+local | 2018→2019 | rev: corporate_income_tax | $196.3M | $332.5M | $136.2M (+69%) | `rule:income-taxes` | T41 +$136.2M |
| 1913 | Alaska | state | 2018→2019 | rev: corporate_income_tax | $196.3M | $332.5M | $136.2M (+69%) | `rule:income-taxes` | T41 +$136.2M |
| 1914 | Maine | state | 2023→2024 | spend: government_administration | $510.5M | $646.5M | $135.9M (+27%) | `rule:current-operations` | E23 +$55.0M; M23 +$28.0M; E25 +$23.8M |
| 1915 | Minnesota | state | 2013→2014 | spend: sewerage_solid_waste | $27.6M | $163.5M | $135.8M (+492%) | `rule:current-operations` | E80 +$114.5M; G80 +$8.4M; E81 +$7.4M |
| 1916 | Arkansas | state+local | 2020→2021 | spend: health | $283.1M | $418.8M | $135.7M (+48%) | `rule:pandemic-programs` | E32 +$134.1M; F32 +$3.2M; G32 -$1.5M |
| 1917 | Detroit, MI | city | 2022→2023 | rev: individual_income_tax | $380.6M | $516.2M | $135.6M (+36%) | `rule:income-taxes` | T40 +$135.6M |
| 1918 | Massachusetts | state | 2012→2013 | rev: local_aid | $333.0M | $468.4M | $135.5M (+41%) | `rule:state-local-aid` | D89 +$136.1M; D80 -$353K; D21 -$287K |
| 1919 | Oregon | state | 2020→2021 | spend: housing_community_development | $173.8M | $309.0M | $135.2M (+78%) | `rule:current-operations` | E50 +$92.1M; M50 +$43.1M |
| 1920 | Vermont | state | 2022→2023 | spend: highways | $499.2M | $634.3M | $135.1M (+27%) | `rule:capital-outlay` | F44 +$77.9M; E44 +$42.7M; M44 +$14.6M |
| 1921 | New Orleans, LA | city | 2015→2016 | rev: state_aid | $202.2M | $67.4M | -$134.8M (-67%) | `rule:state-local-aid` | C89 -$94.8M; C91 -$28.4M; C30 -$4.5M |
| 1922 | South Carolina | state | 2012→2013 | spend: interest_on_debt | $474.3M | $340.0M | -$134.3M (-28%) | `rule:interest-paid` | I89 -$134.3M |
| 1923 | New Orleans, LA | city | 2020→2021 | rev: federal_aid | $305.9M | $440.1M | $134.2M (+44%) | `rule:federal-relief-2020-2024` | B89 +$134.2M; B50 -$9K |
| 1924 | West Virginia | state | 2022→2023 | spend: hospitals | $97.8M | $231.9M | $134.1M (+137%) | `rule:current-operations` | E36 +$133.7M; F36 +$476K |
| 1925 | Utah | state+local | 2017→2018 | rev: corporate_income_tax | $326.6M | $460.7M | $134.1M (+41%) | `rule:income-taxes` | T41 +$134.1M |
| 1926 | Utah | state | 2017→2018 | rev: corporate_income_tax | $326.6M | $460.7M | $134.1M (+41%) | `rule:income-taxes` | T41 +$134.1M |
| 1927 | West Virginia | state+local | 2016→2017 | spend: hospitals | $480.8M | $346.7M | -$134.0M (-28%) | `rule:current-operations` | E36 -$130.2M; F36 -$3.2M; G36 -$686K |
| 1928 | South Carolina | state+local | 2012→2013 | rev: corporate_income_tax | $252.9M | $386.7M | $133.8M (+53%) | `rule:income-taxes` | T41 +$133.8M |
| 1929 | South Carolina | state | 2012→2013 | rev: corporate_income_tax | $252.9M | $386.7M | $133.8M (+53%) | `rule:income-taxes` | T41 +$133.8M |
| 1930 | Baltimore, MD | city | 2021→2022 | rev: federal_aid | $146.5M | $280.1M | $133.6M (+91%) | `rule:federal-relief-2020-2024` | B89 +$164.3M; B21 -$19.4M; B50 -$11.3M |
| 1931 | New York | state | 2016→2017 | spend: natural_resources | $467.0M | $600.5M | $133.6M (+29%) | `rule:capital-outlay` | G59 +$52.7M; M59 +$34.1M; E59 +$32.0M |
| 1932 | Chicago, IL | city | 2020→2021 | spend: housing_community_development | $240.6M | $374.1M | $133.5M (+55%) | `rule:pandemic-programs` | E50 +$147.2M; F50 -$12.1M; G50 -$1.6M |
| 1933 | District of Columbia | state+local | 2014→2015 | spend: government_administration | $508.5M | $641.8M | $133.3M (+26%) | `rule:current-operations` | F31 +$48.2M; E31 +$42.4M; E23 +$40.5M |
| 1934 | Denver, CO | city | 2022→2023 | rev: other_revenue | $460.2M | $593.4M | $133.3M (+29%) | `rule:interest-earnings` | U20 +$138.3M; U41 -$10.5M; U99 +$7.6M |
| 1935 | Minnesota | state | 2023→2024 | spend: interest_on_debt | $363.8M | $496.8M | $133.0M (+37%) | `rule:interest-paid` | I89 +$133.0M |
| 1936 | Georgia | state | 2012→2013 | rev: property_tax | $69.0M | $201.8M | $132.9M (+193%) | `rule:taxes` | T01 +$132.9M |
| 1937 | Oklahoma City, OK | city | 2016→2017 | rev: local_aid | $149.3M | $16.7M | -$132.6M (-89%) | `rule:census-imputed` | D89 -$132.7M (imputed); D94 +$198K; D50 -$191K |
| 1938 | San Francisco, CA | city | 2016→2017 | spend: parks_recreation | $304.8M | $437.3M | $132.5M (+43%) | `rule:capital-outlay` | F61 +$141.5M; G61 -$22.5M; E61 +$13.2M |
| 1939 | Kentucky | state+local | 2021→2022 | spend: housing_community_development | $461.9M | $594.0M | $132.2M (+29%) | `rule:current-operations` | E50 +$129.3M; F50 +$10.0M; G50 -$7.2M |
| 1940 | Detroit, MI | city | 2023→2024 | rev: individual_income_tax | $516.2M | $384.1M | -$132.0M (-26%) | `rule:income-taxes` | T40 -$132.0M |
| 1941 | San Diego, CA | city | 2021→2022 | spend: police | $497.4M | $629.1M | $131.8M (+26%) | `rule:current-operations` | E62 +$143.3M; F62 -$7.4M; G62 -$4.2M |
| 1942 | Alabama | state | 2016→2017 | spend: health | $517.7M | $649.4M | $131.7M (+25%) | `rule:current-operations` | M32 +$79.4M; E32 +$46.6M; F32 +$7.0M |
| 1943 | Maine | state+local | 2021→2022 | rev: corporate_income_tax | $284.3M | $415.8M | $131.5M (+46%) | `rule:income-taxes` | T41 +$131.5M |
| 1944 | Maine | state | 2021→2022 | rev: corporate_income_tax | $284.3M | $415.8M | $131.5M (+46%) | `rule:income-taxes` | T41 +$131.5M |
| 1945 | San Jose, CA | city | 2018→2019 | rev: other_revenue | $269.5M | $400.9M | $131.4M (+49%) | `rule:misc-revenue` | U11 +$122.8M; U20 +$24.3M; U40 -$18.1M |
| 1946 | Idaho | state+local | 2022→2023 | spend: natural_resources | $398.0M | $529.2M | $131.2M (+33%) | `rule:current-operations` | E59 +$70.0M; F59 +$61.3M |
| 1947 | Utah | state | 2012→2013 | spend: parks_recreation | $170.1M | $38.9M | -$131.2M (-77%) | `rule:current-operations` | E61 -$130.2M; G61 -$693K; M61 -$266K |
| 1948 | Atlanta, GA | city | 2020→2021 | rev: federal_aid | $46.6M | $177.4M | $130.9M (+281%) | `rule:federal-relief-2020-2024` | B89 +$128.4M; B50 +$2.4M |
| 1949 | Maryland | state | 2012→2013 | rev: local_aid | $344.2M | $213.5M | -$130.7M (-38%) | `rule:state-local-aid` | D42 -$55.3M; D21 -$26.2M; D79 -$25.8M |
| 1950 | Fargo, ND | city | 2017→2018 | spend: other | $163.2M | $32.8M | -$130.4M (-80%) | `rule:capital-outlay` | F89 -$123.1M; F01 -$7.8M; F60 +$5.0M |
| 1951 | Nashville, TN | city | 2022→2023 | spend: parks_recreation | $260.6M | $130.2M | -$130.4M (-50%) | `rule:capital-outlay` | F61 -$147.7M; E61 +$17.3M |
| 1952 | San Francisco, CA | city | 2012→2013 | rev: sales_tax | $260.7M | $391.0M | $130.3M (+50%) | `rule:taxes` | T09 +$130.3M |
| 1953 | Illinois | state | 2015→2016 | spend: housing_community_development | $395.0M | $265.2M | -$129.8M (-33%) | `rule:current-operations` | E50 -$123.6M; M50 -$6.2M; G50 +$1K |
| 1954 | Arkansas | state | 2020→2021 | spend: health | $203.4M | $333.2M | $129.7M (+64%) | `rule:pandemic-programs` | E32 +$129.2M; M32 +$492K |
| 1955 | Idaho | state | 2022→2023 | spend: natural_resources | $307.7M | $437.2M | $129.5M (+42%) | `rule:current-operations` | E59 +$67.9M; F59 +$61.5M; M59 +$46K |
| 1956 | Utah | state+local | 2020→2021 | spend: housing_community_development | $431.0M | $560.4M | $129.4M (+30%) | `rule:current-operations` | E50 +$114.6M; F50 +$14.6M; G50 +$134K |
| 1957 | Mississippi | state+local | 2020→2021 | rev: corporate_income_tax | $421.4M | $550.2M | $128.8M (+31%) | `rule:income-taxes` | T41 +$128.8M |
| 1958 | Mississippi | state | 2020→2021 | rev: corporate_income_tax | $421.4M | $550.2M | $128.8M (+31%) | `rule:income-taxes` | T41 +$128.8M |
| 1959 | Chicago, IL | city | 2012→2013 | rev: federal_aid | $477.3M | $605.8M | $128.5M (+27%) | `rule:federal-aid` | B01 +$143.6M; B89 -$21.2M; B94 +$10.7M |
| 1960 | Los Angeles, CA | city | 2012→2013 | rev: federal_aid | $454.1M | $325.7M | -$128.4M (-28%) | `rule:federal-aid` | B50 -$68.4M; B01 -$49.3M; B89 -$18.4M |
| 1961 | San Francisco, CA | city | 2021→2022 | spend: fire | $365.8M | $494.2M | $128.4M (+35%) | `rule:current-operations` | E24 +$88.9M; F24 +$39.5M |
| 1962 | Kansas | state | 2023→2024 | spend: housing_community_development | $263.4M | $135.1M | -$128.3M (-49%) | `rule:pandemic-programs` | E50 -$128.3M |
| 1963 | Vermont | state | 2023→2024 | rev: other_revenue | $501.9M | $630.0M | $128.2M (+26%) | `rule:misc-revenue` | U99 +$98.7M; U20 +$55.5M; U50 -$28.5M |
| 1964 | Kansas | state+local | 2014→2015 | rev: corporate_income_tax | $330.2M | $458.3M | $128.1M (+39%) | `rule:income-taxes` | T41 +$128.1M |
| 1965 | Kansas | state | 2014→2015 | rev: corporate_income_tax | $330.2M | $458.3M | $128.1M (+39%) | `rule:income-taxes` | T41 +$128.1M |
| 1966 | Phoenix, AZ | city | 2022→2023 | spend: sewerage_solid_waste | $222.8M | $350.7M | $127.9M (+57%) | `rule:capital-outlay` | F80 +$69.7M; F81 +$32.5M; E81 +$20.2M |
| 1967 | Columbus, OH | city | 2020→2021 | rev: federal_aid | $318.6M | $190.9M | -$127.7M (-40%) | `rule:federal-relief-2020-2024` | B42 -$180.1M; B89 +$84.7M; B46 -$28.1M |
| 1968 | San Antonio, TX | city | 2022→2023 | rev: state_aid | $429.0M | $301.4M | -$127.6M (-30%) | `rule:state-local-aid` | C89 -$127.6M |
| 1969 | New Orleans, LA | city | 2017→2018 | spend: other | $428.8M | $556.3M | $127.5M (+30%) | `rule:capital-outlay` | F89 +$51.2M; F01 +$50.2M; E89 +$18.1M |
| 1970 | Baltimore, MD | city | 2019→2020 | rev: other_revenue | $468.3M | $340.8M | -$127.4M (-27%) | `rule:misc-revenue` | U99 -$114.5M; U20 -$16.1M; U50 +$2.4M |
| 1971 | Alabama | state+local | 2014→2015 | rev: corporate_income_tax | $406.4M | $533.6M | $127.2M (+31%) | `rule:income-taxes` | T41 +$127.2M |
| 1972 | Alabama | state | 2014→2015 | rev: corporate_income_tax | $406.4M | $533.6M | $127.2M (+31%) | `rule:income-taxes` | T41 +$127.2M |
| 1973 | Dallas, TX | city | 2022→2023 | rev: federal_aid | $331.8M | $458.9M | $127.2M (+38%) | `rule:federal-relief-2020-2024` | B89 +$127.2M |
| 1974 | Texas | state | 2020→2021 | spend: housing_community_development | $67.7M | $194.8M | $127.1M (+188%) | `rule:pandemic-programs` | E50 +$98.2M; M50 +$28.9M; G50 +$4K |
| 1975 | Salt Lake City, UT | city | 2013→2014 | DEBT | $401.2M | $528.3M | $127.1M (+32%) | `rule:census-imputed` | 49U +$127.1M (imputed) |
| 1976 | Bridgeport, CT | city | 2017→2018 | rev: state_aid | $400.6M | $527.6M | $127.0M (+32%) | `rule:state-local-aid` | C30 +$178.9M; C89 -$45.9M; C42 -$3.0M |
| 1977 | Honolulu, HI | city | 2017→2018 | rev: federal_aid | $255.3M | $128.4M | -$126.9M (-50%) | `rule:federal-aid` | B94 -$134.8M; B50 +$12.5M; B46 -$2.3M |
| 1978 | Nevada | state | 2016→2017 | spend: government_administration | $353.0M | $479.9M | $126.9M (+36%) | `rule:current-operations` | E23 +$80.7M; E29 +$27.0M; E25 +$9.5M |
| 1979 | Dallas, TX | city | 2021→2022 | rev: federal_aid | $458.4M | $331.8M | -$126.7M (-28%) | `rule:federal-relief-2020-2024` | B89 -$126.7M |
| 1980 | District of Columbia | state+local | 2013→2014 | spend: housing_community_development | $497.7M | $624.3M | $126.7M (+25%) | `rule:current-operations` | E50 +$105.2M; F50 +$19.9M; G50 +$1.6M |
| 1981 | Oregon | state | 2014→2015 | rev: corporate_income_tax | $495.1M | $621.7M | $126.6M (+26%) | `rule:income-taxes` | T41 +$126.6M |
| 1982 | South Carolina | state | 2022→2023 | spend: interest_on_debt | $147.0M | $273.2M | $126.2M (+86%) | `rule:interest-paid` | I89 +$126.2M |
| 1983 | Seattle, WA | city | 2019→2020 | spend: highways | $364.9M | $491.0M | $126.0M (+35%) | `rule:capital-outlay` | F44 +$88.3M; E44 +$35.6M; G44 +$2.1M |
| 1984 | Honolulu, HI | city | 2021→2022 | rev: federal_aid | $486.5M | $360.8M | -$125.7M (-26%) | `rule:federal-relief-2020-2024` | B89 +$354.3M; B42 -$282.2M; B94 -$111.6M |
| 1985 | Chicago, IL | city | 2013→2014 | spend: housing_community_development | $280.4M | $406.1M | $125.7M (+45%) | `rule:current-operations` | E50 +$123.0M; F50 +$2.7M; G50 -$10K |
| 1986 | Maine | state | 2023→2024 | spend: housing_community_development | $426.8M | $301.1M | -$125.7M (-29%) | `rule:pandemic-programs` | E50 -$125.7M |
| 1987 | Memphis, TN | city | 2023→2024 | rev: property_tax | $412.9M | $287.3M | -$125.6M (-30%) | `finding:memphis-2024-revenue` | T01 -$125.6M |
| 1988 | South Dakota | state | 2022→2023 | spend: natural_resources | $200.5M | $325.9M | $125.4M (+63%) | `rule:current-operations` | M59 +$82.5M; E59 +$21.5M; F59 +$21.4M |
| 1989 | Honolulu, HI | city | 2020→2021 | rev: other_revenue | $328.9M | $203.6M | -$125.4M (-38%) | `rule:misc-revenue` | U99 -$77.9M; U20 -$47.9M; U50 +$809K |
| 1990 | Jacksonville, FL | city | 2022→2023 | spend: natural_resources | $200.7M | $75.3M | -$125.3M (-62%) | `rule:current-operations` | E59 -$128.8M; F59 +$3.5M |
| 1991 | Denver, CO | city | 2022→2023 | rev: local_aid | $30.2M | $155.4M | $125.2M (+415%) | `rule:state-local-aid` | D89 +$125.2M |
| 1992 | Rhode Island | state+local | 2023→2024 | rev: corporate_income_tax | $470.3M | $595.6M | $125.2M (+27%) | `rule:income-taxes` | T41 +$125.2M |
| 1993 | Rhode Island | state | 2023→2024 | rev: corporate_income_tax | $470.3M | $595.6M | $125.2M (+27%) | `rule:income-taxes` | T41 +$125.2M |
| 1994 | Honolulu, HI | city | 2014→2015 | rev: other_revenue | $39.7M | $164.5M | $124.9M (+315%) | `rule:misc-revenue` | U99 +$132.4M; U11 -$11.1M; U01 +$3.1M |
| 1995 | Fargo, ND | city | 2017→2018 | SPENDING TOTAL | $361.9M | $237.3M | -$124.6M (-34%) | `rule:capital-outlay` | F89 -$123.1M; F01 -$7.8M; F80 +$5.7M |
| 1996 | Salt Lake City, UT | city | 2021→2022 | rev: charges_fees | $399.1M | $523.6M | $124.6M (+31%) | `rule:census-imputed` | A01 +$124.3M (imputed); A89 -$21.3M; A61 +$7.3M |
| 1997 | San Jose, CA | city | 2020→2021 | spend: police | $312.5M | $437.0M | $124.5M (+40%) | `rule:current-operations` | E62 +$73.7M; F62 +$50.8M |
| 1998 | Kansas City, MO | city | 2021→2022 | rev: charges_fees | $436.1M | $560.5M | $124.4M (+29%) | `rule:charges` | A01 +$56.5M; A50 +$28.5M; A80 +$21.6M |
| 1999 | Ohio | state+local | 2021→2022 | rev: corporate_income_tax | $276.8M | $401.1M | $124.4M (+45%) | `rule:income-taxes` | T41 +$124.4M |
| 2000 | San Antonio, TX | city | 2016→2017 | spend: other | $375.6M | $499.7M | $124.1M (+33%) | `rule:capital-outlay` | F89 +$73.3M; F01 +$43.8M; E89 +$18.0M |
| 2001 | Ohio | state | 2022→2023 | spend: housing_community_development | $247.2M | $371.2M | $124.1M (+50%) | `rule:current-operations` | E50 +$133.1M; M50 -$9.2M; F50 +$172K |
| 2002 | Hawaii | state+local | 2021→2022 | rev: corporate_income_tax | $191.4M | $314.9M | $123.4M (+64%) | `rule:income-taxes` | T41 +$123.4M |
| 2003 | Hawaii | state | 2021→2022 | rev: corporate_income_tax | $191.4M | $314.9M | $123.4M (+64%) | `rule:income-taxes` | T41 +$123.4M |
| 2004 | Missouri | state | 2021→2022 | spend: police | $219.2M | $342.5M | $123.3M (+56%) | `rule:current-operations` | E62 +$125.2M; G62 -$22.0M; F62 +$19.0M |
| 2005 | Nashville, TN | city | 2014→2015 | rev: other_revenue | $90.9M | $213.8M | $122.9M (+135%) | `rule:census-imputed` | U20 +$63.7M (imputed); U01 +$24.3M; U30 +$21.9M |
| 2006 | Virginia | state | 2022→2023 | spend: natural_resources | $464.6M | $587.4M | $122.8M (+26%) | `rule:current-operations` | M59 +$61.7M; E59 +$39.3M; F59 +$21.8M |
| 2007 | Las Vegas, NV | city | 2023→2024 | rev: other_revenue | $87.8M | $210.6M | $122.8M (+140%) | `rule:misc-revenue` | U20 +$56.1M; U01 +$55.7M; U11 +$11.4M |
| 2008 | West Virginia | state | 2022→2023 | spend: corrections | $339.5M | $462.3M | $122.7M (+36%) | `rule:current-operations` | E04 +$113.5M; F04 +$5.1M; E05 +$4.2M |
| 2009 | New Orleans, LA | city | 2017→2018 | spend: government_administration | $136.0M | $258.4M | $122.4M (+90%) | `rule:current-operations` | E25 +$95.6M; E29 +$17.8M; E31 +$10.1M |
| 2010 | Delaware | state+local | 2014→2015 | rev: corporate_income_tax | $284.4M | $406.5M | $122.1M (+43%) | `rule:income-taxes` | T41 +$122.1M |
| 2011 | North Dakota | state+local | 2020→2021 | spend: government_administration | $455.5M | $577.6M | $122.0M (+27%) | `rule:current-operations` | E23 +$88.8M; F31 -$10.5M; G31 +$10.5M |
| 2012 | Salt Lake City, UT | city | 2012→2013 | SPENDING TOTAL | $415.9M | $537.9M | $122.0M (+29%) | `rule:capital-outlay` | F31 +$62.4M; I89 +$23.2M (imputed); F01 +$12.7M |
| 2013 | Delaware | state | 2014→2015 | rev: corporate_income_tax | $278.9M | $400.7M | $121.9M (+44%) | `rule:income-taxes` | T41 +$121.9M |
| 2014 | New Orleans, LA | city | 2011→2012 | rev: state_aid | $236.4M | $358.3M | $121.8M (+52%) | `rule:state-local-aid` | C89 +$90.4M; C50 -$36.6M; C42 +$28.9M |
| 2015 | Tennessee | state+local | 2020→2021 | rev: individual_income_tax | $57.6M | $179.4M | $121.7M (+211%) | `rule:income-taxes` | T40 +$121.7M |
| 2016 | Tennessee | state | 2020→2021 | rev: individual_income_tax | $57.6M | $179.4M | $121.7M (+211%) | `rule:income-taxes` | T40 +$121.7M |
| 2017 | Seattle, WA | city | 2015→2016 | rev: property_tax | $422.2M | $543.9M | $121.7M (+29%) | `rule:taxes` | T01 +$121.7M |
| 2018 | Jacksonville, FL | city | 2022→2023 | rev: local_aid | $312.3M | $434.0M | $121.7M (+39%) | `rule:state-local-aid` | D89 +$121.7M |
| 2019 | New Orleans, LA | city | 2020→2021 | rev: property_tax | $463.5M | $342.2M | -$121.3M (-26%) | `rule:taxes` | T01 -$121.3M |
| 2020 | Nashville, TN | city | 2014→2015 | spend: sewerage_solid_waste | $84.2M | $205.3M | $121.1M (+144%) | `rule:capital-outlay` | F80 +$94.6M; E80 +$15.9M; G80 +$10.1M |
| 2021 | Newark, NJ | city | 2015→2016 | rev: federal_aid | $134.2M | $13.2M | -$121.0M (-90%) | `rule:census-imputed` | B50 -$121.0M (imputed) |
| 2022 | West Virginia | state | 2015→2016 | spend: interest_on_debt | $181.3M | $302.2M | $120.8M (+67%) | `rule:interest-paid` | I89 +$120.8M |
| 2023 | West Virginia | state+local | 2022→2023 | spend: corrections | $392.6M | $513.4M | $120.8M (+31%) | `rule:current-operations` | E04 +$109.6M; E05 +$6.0M; F04 +$5.1M |
| 2024 | Denver, CO | city | 2015→2016 | rev: state_aid | $131.7M | $252.4M | $120.7M (+92%) | `rule:state-local-aid` | C89 +$70.7M; C30 +$34.4M; C46 +$16.3M |
| 2025 | North Carolina | state | 2022→2023 | spend: housing_community_development | $379.1M | $499.7M | $120.7M (+32%) | `rule:current-operations` | E50 +$123.9M; M50 -$3.2M; F50 -$3K |
| 2026 | Tucson, AZ | city | 2022→2023 | rev: sales_tax | $290.6M | $411.2M | $120.6M (+41%) | `rule:taxes` | T09 +$120.6M |
| 2027 | Sacramento, CA | city | 2020→2021 | rev: federal_aid | $40.5M | $161.0M | $120.5M (+298%) | `rule:federal-relief-2020-2024` | B89 +$118.9M; B50 +$1.6M |
| 2028 | Memphis, TN | city | 2016→2017 | rev: property_tax | $262.0M | $382.5M | $120.5M (+46%) | `rule:taxes` | T01 +$120.5M |
| 2029 | Austin, TX | city | 2021→2022 | spend: highways | $374.3M | $494.5M | $120.2M (+32%) | `rule:census-imputed` | E44 +$76.7M (imputed); F44 +$43.5M (imputed) |
| 2030 | Maine | state | 2021→2022 | spend: housing_community_development | $198.9M | $319.1M | $120.2M (+60%) | `rule:current-operations` | E50 +$120.2M |
| 2031 | Memphis, TN | city | 2016→2017 | rev: sales_tax | $0K | $120.2M | $120.2M (new) | `rule:taxes` | T09 +$120.2M |
| 2032 | Minneapolis, MN | city | 2020→2021 | rev: charges_fees | $365.8M | $245.7M | -$120.2M (-33%) | `finding:minneapolis-2020-2021-revenue` | A50 -$97.6M; A89 -$33.4M; A61 +$7.9M |
| 2033 | Oklahoma City, OK | city | 2014→2015 | rev: local_aid | $37.7M | $157.6M | $119.9M (+318%) | `rule:state-local-aid` | D89 +$146.3M; D50 -$14.2M; D94 -$11.8M |
| 2034 | San Francisco, CA | city | 2015→2016 | spend: housing_community_development | $204.8M | $324.7M | $119.9M (+59%) | `rule:current-operations` | E50 +$87.5M; F50 +$32.1M; G50 +$256K |
| 2035 | Denver, CO | city | 2022→2023 | rev: state_aid | $183.6M | $303.5M | $119.9M (+65%) | `rule:state-local-aid` | C89 +$119.9M |
| 2036 | Kansas City, MO | city | 2012→2013 | rev: other_taxes | $218.1M | $98.3M | -$119.8M (-55%) | `rule:taxes` | T15 -$88.1M; T29 -$32.4M; T28 +$4.3M |
| 2037 | Nevada | state | 2022→2023 | spend: housing_community_development | $76.5M | $196.3M | $119.8M (+157%) | `rule:pandemic-programs` | M50 +$109.9M; E50 +$9.9M; F50 -$1K |
| 2038 | Louisiana | state+local | 2016→2017 | rev: corporate_income_tax | $171.6M | $291.3M | $119.7M (+70%) | `rule:income-taxes` | T41 +$119.7M |
| 2039 | Louisiana | state | 2016→2017 | rev: corporate_income_tax | $171.6M | $291.3M | $119.7M (+70%) | `rule:income-taxes` | T41 +$119.7M |
| 2040 | Salt Lake City, UT | city | 2023→2024 | spend: sewerage_solid_waste | $156.5M | $37.0M | -$119.5M (-76%) | `finding:salt-lake-city-2024-imputed` | F80 -$118.6M; F81 -$827K; E80 -$40K (imputed) |
| 2041 | San Francisco, CA | city | 2023→2024 | spend: highways | $333.4M | $453.0M | $119.5M (+36%) | `rule:capital-outlay` | F44 +$66.6M; E44 +$52.9M |
| 2042 | Charleston, SC | city | 2017→2018 | SPENDING TOTAL | $183.6M | $303.1M | $119.5M (+65%) | `rule:census-imputed` | F89 +$24.0M; F60 +$22.6M; F80 +$17.3M |
| 2043 | Alaska | state | 2017→2018 | spend: corrections | $316.4M | $435.8M | $119.5M (+38%) | `rule:current-operations` | E04 +$112.0M; E05 +$5.3M; F04 +$1.1M |
| 2044 | Chicago, IL | city | 2020→2021 | rev: sales_tax | $265.3M | $384.7M | $119.4M (+45%) | `rule:taxes` | T09 +$119.4M |
| 2045 | Louisville, KY | city | 2023→2024 | spend: highways | $134.9M | $254.3M | $119.4M (+88%) | `rule:capital-outlay` | F44 +$126.6M; E44 -$7.2M |
| 2046 | West Virginia | state+local | 2015→2016 | spend: interest_on_debt | $278.8M | $398.2M | $119.3M (+43%) | `rule:interest-paid` | I89 +$119.3M |
| 2047 | Sioux Falls, SD | city | 2016→2017 | DEBT | $380.9M | $261.7M | -$119.2M (-31%) | `rule:borrowing` | 49U -$148.0M; 44T +$28.7M |
| 2048 | Alaska | state+local | 2017→2018 | spend: corrections | $323.9M | $443.1M | $119.2M (+37%) | `rule:current-operations` | E04 +$111.8M; E05 +$5.3M; F04 +$1.1M |
| 2049 | Hawaii | state+local | 2023→2024 | spend: hospitals | $456.3M | $575.4M | $119.2M (+26%) | `rule:current-operations` | E36 +$123.2M; F36 -$4.0M |
| 2050 | Vermont | state | 2022→2023 | rev: other_revenue | $382.9M | $501.9M | $119.0M (+31%) | `rule:interest-earnings` | U20 +$91.0M; U50 +$38.5M; U99 -$26.6M |
| 2051 | Utah | state | 2023→2024 | spend: natural_resources | $389.2M | $508.1M | $118.9M (+31%) | `rule:current-operations` | E59 +$118.2M; F59 +$672K |
| 2052 | Arizona | state | 2018→2019 | rev: local_aid | $392.1M | $273.3M | -$118.9M (-30%) | `rule:state-local-aid` | D89 -$91.2M; D46 -$26.0M; D30 -$1.1M |
| 2053 | Kentucky | state | 2022→2023 | spend: police | $360.2M | $479.0M | $118.8M (+33%) | `rule:current-operations` | E62 +$106.1M; F62 +$9.4M; M62 +$3.3M |
| 2054 | Omaha, NE | city | 2019→2020 | spend: other | $69.3M | $188.1M | $118.8M (+171%) | `rule:capital-outlay` | G89 +$95.1M; E89 +$23.7M; E52 -$1.5M |
| 2055 | San Antonio, TX | city | 2021→2022 | spend: other | $462.6M | $581.3M | $118.7M (+26%) | `rule:current-operations` | E89 +$80.3M; F01 +$14.6M; E01 +$11.6M |
| 2056 | New Mexico | state | 2019→2020 | spend: health | $454.8M | $573.6M | $118.7M (+26%) | `rule:current-operations` | E32 +$110.4M; M32 +$9.1M; G32 -$531K |
| 2057 | Hawaii | state | 2023→2024 | spend: hospitals | $458.5M | $577.2M | $118.7M (+26%) | `rule:current-operations` | E36 +$123.2M; F36 -$4.0M; M36 -$488K |
| 2058 | Austin, TX | city | 2022→2023 | rev: other_revenue | $180.2M | $298.8M | $118.6M (+66%) | `rule:census-imputed` | U01 +$70.7M (imputed); U99 +$24.5M (imputed); U20 +$10.1M (imputed) |
| 2059 | New Orleans, LA | city | 2013→2014 | spend: other | $199.8M | $318.3M | $118.5M (+59%) | `rule:capital-outlay` | F89 +$90.3M; E89 +$33.5M; E01 -$7.6M |
| 2060 | Sacramento, CA | city | 2017→2018 | spend: other | $60.5M | $178.9M | $118.5M (+196%) | `rule:current-operations` | E89 +$80.1M; M89 +$13.7M; M52 +$8.9M |
| 2061 | Wyoming | state | 2019→2020 | spend: government_administration | $413.3M | $294.8M | -$118.4M (-29%) | `rule:capital-outlay` | F31 -$112.9M; E23 -$3.2M; E31 -$2.9M |
| 2062 | Honolulu, HI | city | 2013→2014 | spend: sewerage_solid_waste | $416.8M | $535.2M | $118.4M (+28%) | `rule:current-operations` | E81 +$47.7M; E80 +$45.2M; F80 +$40.6M |
| 2063 | Indianapolis, IN | city | 2011→2012 | spend: highways | $39.2M | $157.6M | $118.4M (+302%) | `rule:capital-outlay` | F44 +$76.7M; E44 +$41.5M; G44 +$235K |
| 2064 | Massachusetts | state+local | 2014→2015 | spend: parks_recreation | $359.4M | $477.5M | $118.1M (+33%) | `rule:current-operations` | E61 +$64.6M; F61 +$36.2M; G61 +$17.3M |
| 2065 | Delaware | state+local | 2015→2016 | spend: highways | $468.0M | $586.1M | $118.1M (+25%) | `rule:capital-outlay` | F45 +$65.1M; F44 +$45.2M; G44 +$17.3M |
| 2066 | Charlotte, NC | city | 2015→2016 | spend: sewerage_solid_waste | $116.9M | $234.7M | $117.8M (+101%) | `rule:capital-outlay` | F80 +$114.3M; E80 +$4.4M; L80 -$3.2M |
| 2067 | Sioux Falls, SD | city | 2011→2012 | DEBT | $307.2M | $424.9M | $117.7M (+38%) | `rule:borrowing` | 49U +$120.9M; 44T -$3.3M |
| 2068 | Denver, CO | city | 2011→2012 | rev: other_revenue | $208.4M | $326.0M | $117.6M (+56%) | `rule:misc-revenue` | U99 +$77.2M; U50 +$36.4M; U01 +$4.8M |
| 2069 | San Jose, CA | city | 2023→2024 | rev: federal_aid | $185.5M | $68.0M | -$117.6M (-63%) | `rule:federal-relief-2020-2024` | B89 -$117.6M |
| 2070 | Huntsville, AL | city | 2013→2014 | SPENDING TOTAL | $350.3M | $467.6M | $117.3M (+33%) | `rule:census-imputed` | M12 +$105.0M (imputed); M89 +$14.6M (imputed); F89 +$9.7M (imputed) |
| 2071 | Baltimore, MD | city | 2020→2021 | rev: federal_aid | $29.2M | $146.5M | $117.2M (+401%) | `rule:federal-relief-2020-2024` | B89 +$115.4M; B21 +$8.1M; B50 -$6.3M |
| 2072 | Virginia | state+local | 2023→2024 | spend: natural_resources | $458.9M | $576.0M | $117.2M (+26%) | `rule:current-operations` | E59 +$135.9M; F59 -$18.7M |
| 2073 | Nebraska | state+local | 2015→2016 | spend: natural_resources | $395.6M | $278.5M | -$117.1M (-30%) | `rule:current-operations` | E59 -$97.3M; G59 -$13.9M; F59 -$5.9M |
| 2074 | Virginia | state | 2022→2023 | spend: housing_community_development | $357.3M | $474.2M | $116.9M (+33%) | `rule:current-operations` | M50 +$93.5M; E50 +$23.3M; F50 +$90K |
| 2075 | Sacramento, CA | city | 2016→2017 | spend: highways | $143.0M | $26.1M | -$116.9M (-82%) | `rule:capital-outlay` | F44 -$71.8M; E44 -$45.1M |
| 2076 | Vermont | state | 2021→2022 | spend: government_administration | $244.2M | $361.1M | $116.8M (+48%) | `rule:current-operations` | E23 +$90.2M; E31 +$16.6M; E25 +$14.4M |
| 2077 | Memphis, TN | city | 2015→2016 | rev: property_tax | $378.3M | $262.0M | -$116.3M (-31%) | `rule:taxes` | T01 -$116.3M |
| 2078 | Las Vegas, NV | city | 2023→2024 | spend: government_administration | $121.9M | $238.1M | $116.2M (+95%) | `rule:capital-outlay` | F31 +$113.6M; E23 +$8.8M; E29 -$5.4M |
| 2079 | Maine | state+local | 2022→2023 | spend: housing_community_development | $461.4M | $577.5M | $116.1M (+25%) | `rule:current-operations` | E50 +$117.0M; F50 -$902K |
| 2080 | Oklahoma City, OK | city | 2020→2021 | rev: federal_aid | $48.4M | $164.4M | $116.1M (+240%) | `rule:federal-relief-2020-2024` | B89 +$96.9M; B94 +$11.5M; B01 +$5.9M |
| 2081 | Fresno, CA | city | 2023→2024 | spend: other | $257.7M | $373.5M | $115.9M (+45%) | `rule:capital-outlay` | F01 +$102.1M; L89 +$18.6M; E89 -$13.0M |
| 2082 | Alaska | state | 2012→2013 | rev: property_tax | $215.4M | $99.6M | -$115.8M (-54%) | `rule:taxes` | T01 -$115.8M |
| 2083 | New Mexico | state+local | 2016→2017 | spend: interest_on_debt | $449.4M | $565.2M | $115.8M (+26%) | `rule:interest-paid` | I89 +$115.8M |
| 2084 | Connecticut | state | 2020→2021 | spend: housing_community_development | $346.1M | $461.8M | $115.7M (+33%) | `rule:current-operations` | M50 +$118.1M; E50 -$2.2M; F50 -$216K |
| 2085 | Detroit, MI | city | 2021→2022 | spend: government_administration | $107.5M | $223.1M | $115.5M (+107%) | `rule:census-2022-financial-administration` | E23 +$108.3M; E25 +$14.6M; E29 -$7.3M |
| 2086 | Washington | state | 2023→2024 | rev: local_aid | $411.3M | $526.7M | $115.4M (+28%) | `rule:state-local-aid` | D46 +$75.9M; D21 +$23.6M; D89 +$14.1M |
| 2087 | San Diego, CA | city | 2018→2019 | rev: other_revenue | $248.9M | $364.3M | $115.4M (+46%) | `rule:misc-revenue` | U99 +$44.2M; U20 +$28.0M; U50 +$20.8M |
| 2088 | Minnesota | state | 2016→2017 | rev: local_aid | $290.1M | $175.2M | -$114.9M (-40%) | `rule:state-local-aid` | D79 -$72.6M; D46 -$48.7M; D94 +$6.3M |
| 2089 | Atlanta, GA | city | 2023→2024 | spend: government_administration | $151.3M | $266.0M | $114.7M (+76%) | `rule:current-operations` | E23 +$100.3M; E31 +$6.9M; F29 -$6.5M |
| 2090 | Illinois | state | 2015→2016 | spend: natural_resources | $284.1M | $169.9M | -$114.3M (-40%) | `rule:current-operations` | M59 -$50.0M; E59 -$30.3M; G59 -$28.9M |
| 2091 | San Jose, CA | city | 2023→2024 | rev: other_revenue | $202.6M | $316.8M | $114.1M (+56%) | `rule:misc-revenue` | U99 +$69.9M; U20 +$34.6M; U40 +$13.8M |
| 2092 | Fresno, CA | city | 2017→2018 | SPENDING TOTAL | $445.5M | $559.2M | $113.7M (+26%) | `rule:current-operations` | E89 +$87.3M; E29 -$6.4M; E81 +$6.2M |
| 2093 | Memphis, TN | city | 2016→2017 | rev: local_aid | $153.9M | $40.3M | -$113.6M (-74%) | `rule:state-local-aid` | D30 -$109.2M; D89 -$4.0M; D94 -$420K |
| 2094 | Boston, MA | city | 2022→2023 | rev: other_taxes | $250.1M | $363.7M | $113.6M (+45%) | `rule:taxes` | T19 +$90.7M; T29 +$23.7M; T27 -$1.0M |
| 2095 | Idaho | state+local | 2023→2024 | spend: parks_recreation | $418.9M | $305.3M | -$113.5M (-27%) | `rule:capital-outlay` | F61 -$119.7M; E61 +$6.1M |
| 2096 | Florida | state | 2017→2018 | spend: sewerage_solid_waste | $306.5M | $193.0M | -$113.5M (-37%) | `rule:current-operations` | M80 -$110.0M; E81 -$108.6M; F81 +$105.2M |
| 2097 | Chicago, IL | city | 2011→2012 | spend: government_administration | $298.1M | $411.6M | $113.5M (+38%) | `rule:current-operations` | E31 +$92.7M; E25 +$10.8M; E23 +$7.4M |
| 2098 | Detroit, MI | city | 2014→2015 | spend: interest_on_debt | $328.8M | $215.6M | -$113.1M (-34%) | `rule:interest-paid` | I89 -$113.1M |
| 2099 | Los Angeles, CA | city | 2019→2020 | rev: federal_aid | $389.8M | $502.8M | $113.0M (+29%) | `rule:federal-relief-2020-2024` | B01 +$68.9M; B89 +$47.6M; B50 -$5.0M |
| 2100 | Huntsville, AL | city | 2017→2018 | SPENDING TOTAL | $412.4M | $525.3M | $112.8M (+27%) | `rule:capital-outlay` | G89 +$55.2M; F89 +$42.7M; E80 +$9.7M |
| 2101 | Baltimore, MD | city | 2020→2021 | rev: other_revenue | $340.8M | $228.1M | -$112.8M (-33%) | `rule:misc-revenue` | U99 -$86.4M; U20 -$25.9M; U40 +$8.8M |
| 2102 | San Jose, CA | city | 2020→2021 | rev: federal_aid | $93.5M | $206.1M | $112.6M (+121%) | `rule:federal-relief-2020-2024` | B01 +$64.8M; B89 +$43.4M; B50 +$4.5M |
| 2103 | San Jose, CA | city | 2016→2017 | rev: other_revenue | $179.4M | $292.0M | $112.6M (+63%) | `rule:misc-revenue` | U99 +$88.3M; U11 +$28.2M; U20 -$11.1M |
| 2104 | Massachusetts | state | 2023→2024 | spend: parks_recreation | $305.2M | $417.8M | $112.6M (+37%) | `rule:current-operations` | M61 +$92.1M; E61 +$21.6M; F61 -$1.1M |
| 2105 | Boston, MA | city | 2021→2022 | rev: local_aid | $2.1M | $114.7M | $112.6M (+5317%) | `rule:state-local-aid` | D89 +$114.7M; D21 -$2.1M |
| 2106 | Nebraska | state+local | 2018→2019 | spend: sewerage_solid_waste | $397.8M | $510.2M | $112.5M (+28%) | `rule:capital-outlay` | G80 +$67.7M; F80 +$29.2M; E80 +$6.6M |
| 2107 | Denver, CO | city | 2011→2012 | rev: local_aid | $186.6M | $74.2M | -$112.5M (-60%) | `rule:state-local-aid` | D89 -$114.6M; D91 +$2.0M; D50 +$95K |
| 2108 | Houston, TX | city | 2018→2019 | rev: federal_aid | $137.0M | $249.2M | $112.2M (+82%) | `rule:federal-aid` | B89 +$84.9M; B50 +$30.2M; B42 -$5.7M |
| 2109 | Oklahoma City, OK | city | 2022→2023 | rev: other_revenue | $40.7M | $152.9M | $112.2M (+276%) | `rule:interest-earnings` | U20 +$97.3M; U99 +$24.4M; U50 -$8.0M |
| 2110 | Ohio | state | 2017→2018 | spend: sewerage_solid_waste | $275.7M | $163.9M | -$111.7M (-41%) | `rule:current-operations` | M80 -$109.3M; E81 -$2.8M; M81 +$375K |
| 2111 | Denver, CO | city | 2012→2013 | rev: state_aid | $359.7M | $248.2M | -$111.4M (-31%) | `rule:state-local-aid` | C89 -$86.3M; C50 -$13.8M; C79 -$5.5M |
| 2112 | Indianapolis, IN | city | 2021→2022 | spend: interest_on_debt | $177.3M | $288.1M | $110.8M (+62%) | `rule:census-imputed` | I89 +$110.8M (imputed) |
| 2113 | Nashville, TN | city | 2020→2021 | spend: public_welfare | $63.9M | $174.7M | $110.7M (+173%) | `rule:medicaid-welfare` | E79 +$113.3M; F77 -$2.6M |
| 2114 | Utah | state+local | 2016→2017 | spend: sewerage_solid_waste | $429.0M | $539.6M | $110.6M (+26%) | `rule:current-operations` | E80 +$56.4M; E81 +$36.5M; F80 +$23.3M |
| 2115 | Honolulu, HI | city | 2021→2022 | rev: sales_tax | $261.9M | $372.5M | $110.6M (+42%) | `rule:taxes` | T09 +$110.6M |
| 2116 | Nebraska | state | 2015→2016 | spend: natural_resources | $309.2M | $198.7M | -$110.5M (-36%) | `rule:current-operations` | E59 -$105.8M; M59 -$5.5M; G59 +$866K |
| 2117 | Fresno, CA | city | 2023→2024 | rev: federal_aid | $207.4M | $97.0M | -$110.4M (-53%) | `rule:federal-relief-2020-2024` | B89 -$110.4M |
| 2118 | Mississippi | state+local | 2013→2014 | rev: corporate_income_tax | $416.0M | $526.3M | $110.3M (+27%) | `rule:income-taxes` | T41 +$110.3M |
| 2119 | Mississippi | state | 2013→2014 | rev: corporate_income_tax | $416.0M | $526.3M | $110.3M (+27%) | `rule:income-taxes` | T41 +$110.3M |
| 2120 | Massachusetts | state | 2013→2014 | spend: natural_resources | $266.1M | $376.4M | $110.3M (+41%) | `rule:current-operations` | E59 +$80.8M; F59 +$33.4M; G59 -$8.3M |
| 2121 | Tucson, AZ | city | 2023→2024 | spend: other | $146.9M | $257.2M | $110.2M (+75%) | `rule:current-operations` | E89 +$196.5M; F89 -$59.9M; F01 -$17.5M |
| 2122 | Nashville, TN | city | 2022→2023 | rev: charges_fees | $432.3M | $542.5M | $110.2M (+25%) | `rule:charges` | A80 +$51.6M; A89 +$18.8M; A50 +$12.8M |
| 2123 | Rhode Island | state | 2018→2019 | spend: highways | $412.1M | $522.3M | $110.1M (+27%) | `rule:capital-outlay` | F44 +$128.4M; E44 -$16.2M; E45 -$1.0M |
| 2124 | Maryland | state | 2014→2015 | spend: sewerage_solid_waste | $303.9M | $414.0M | $110.1M (+36%) | `rule:current-operations` | M80 +$76.9M; E80 +$30.3M; E81 +$2.8M |
| 2125 | Nebraska | state+local | 2018→2019 | rev: corporate_income_tax | $313.7M | $423.7M | $110.0M (+35%) | `rule:income-taxes` | T41 +$110.0M |
| 2126 | Nebraska | state | 2018→2019 | rev: corporate_income_tax | $313.7M | $423.7M | $110.0M (+35%) | `rule:income-taxes` | T41 +$110.0M |
| 2127 | Boston, MA | city | 2021→2022 | rev: other_taxes | $140.1M | $250.1M | $110.0M (+79%) | `rule:taxes` | T19 +$90.1M; T29 +$19.1M; T21 +$808K |
| 2128 | Baltimore, MD | city | 2023→2024 | spend: fire | $166.1M | $275.8M | $109.7M (+66%) | `rule:current-operations` | E24 +$109.7M |
| 2129 | Iowa | state+local | 2020→2021 | spend: health | $404.5M | $514.0M | $109.4M (+27%) | `rule:current-operations` | E32 +$90.1M; F32 +$20.4M; G32 -$1.0M |
| 2130 | Denver, CO | city | 2020→2021 | spend: sewerage_solid_waste | $278.1M | $169.0M | -$109.1M (-39%) | `rule:census-2022-codes` | M80 -$76.7M; F80 -$27.5M; E80 -$2.7M |
| 2131 | South Carolina | state | 2023→2024 | spend: parks_recreation | $321.5M | $430.4M | $108.9M (+34%) | `rule:current-operations` | E61 +$100.3M; F61 +$6.3M; M61 +$2.4M |
| 2132 | South Carolina | state+local | 2019→2020 | rev: corporate_income_tax | $396.2M | $505.0M | $108.8M (+27%) | `rule:income-taxes` | T41 +$108.8M |
| 2133 | South Carolina | state | 2019→2020 | rev: corporate_income_tax | $396.2M | $505.0M | $108.8M (+27%) | `rule:income-taxes` | T41 +$108.8M |
| 2134 | North Dakota | state | 2020→2021 | spend: natural_resources | $219.1M | $327.8M | $108.7M (+50%) | `rule:current-operations` | E59 +$101.0M; F59 +$4.3M; G59 +$3.0M |
| 2135 | North Dakota | state | 2022→2023 | spend: interest_on_debt | $113.0M | $221.7M | $108.7M (+96%) | `rule:interest-paid` | I89 +$108.7M |
| 2136 | Alaska | state+local | 2017→2018 | rev: corporate_income_tax | $87.8M | $196.3M | $108.5M (+124%) | `rule:income-taxes` | T41 +$108.5M |
| 2137 | Alaska | state | 2017→2018 | rev: corporate_income_tax | $87.8M | $196.3M | $108.5M (+124%) | `rule:income-taxes` | T41 +$108.5M |
| 2138 | Maine | state+local | 2021→2022 | spend: housing_community_development | $352.9M | $461.4M | $108.5M (+31%) | `rule:current-operations` | E50 +$111.4M; G50 -$2.3M; F50 -$600K |
| 2139 | Honolulu, HI | city | 2020→2021 | spend: other | $281.5M | $390.0M | $108.5M (+39%) | `rule:current-operations` | E89 +$110.7M; G89 -$10.3M; M91 +$3.3M |
| 2140 | New Orleans, LA | city | 2018→2019 | spend: highways | $191.5M | $83.2M | -$108.3M (-57%) | `rule:capital-outlay` | F44 -$105.6M; E44 -$2.7M |
| 2141 | Phoenix, AZ | city | 2023→2024 | spend: highways | $155.4M | $263.6M | $108.2M (+70%) | `rule:current-operations` | E44 +$76.3M; F44 +$31.9M |
| 2142 | Mississippi | state | 2022→2023 | spend: housing_community_development | $242.2M | $134.1M | -$108.1M (-45%) | `rule:pandemic-programs` | E50 -$108.1M |
| 2143 | Connecticut | state | 2017→2018 | rev: local_aid | $125.3M | $233.4M | $108.0M (+86%) | `rule:state-local-aid` | D89 +$109.6M; D21 -$1.6M |
| 2144 | New Orleans, LA | city | 2015→2016 | rev: federal_aid | $360.4M | $252.3M | -$108.0M (-30%) | `rule:federal-aid` | B50 -$33.8M; B89 -$25.8M; B80 -$21.4M |
| 2145 | District of Columbia | state+local | 2015→2016 | spend: parks_recreation | $220.5M | $328.5M | $108.0M (+49%) | `rule:capital-outlay` | F61 +$73.8M; E61 +$30.0M; G61 +$4.2M |
| 2146 | Rhode Island | state+local | 2021→2022 | spend: hospitals | $185.5M | $77.5M | -$107.9M (-58%) | `rule:pandemic-programs` | E36 -$108.2M; F36 +$257K; G36 -$2K |
| 2147 | Rhode Island | state | 2021→2022 | spend: hospitals | $185.5M | $77.5M | -$107.9M (-58%) | `rule:pandemic-programs` | E36 -$108.2M; F36 +$257K; G36 -$2K |
| 2148 | Louisville, KY | city | 2022→2023 | rev: local_aid | $144.9M | $37.1M | -$107.7M (-74%) | `rule:state-local-aid` | D89 -$107.7M |
| 2149 | Maine | state | 2022→2023 | spend: housing_community_development | $319.1M | $426.8M | $107.7M (+34%) | `rule:pandemic-programs` | E50 +$107.7M |
| 2150 | Minneapolis, MN | city | 2017→2018 | spend: other | $150.2M | $257.8M | $107.6M (+72%) | `rule:current-operations` | E89 +$136.4M; G89 -$29.2M; E66 +$2.6M |
| 2151 | Detroit, MI | city | 2012→2013 | spend: police | $371.6M | $479.1M | $107.6M (+29%) | `rule:current-operations` | E62 +$82.1M; F62 +$31.0M; G62 -$5.6M |
| 2152 | San Antonio, TX | city | 2016→2017 | rev: local_aid | $168.1M | $60.6M | -$107.5M (-64%) | `rule:state-local-aid` | D89 -$70.4M; D21 -$37.0M; D42 -$174K |
| 2153 | Oregon | state | 2013→2014 | spend: interest_on_debt | $372.9M | $265.3M | -$107.5M (-29%) | `rule:interest-paid` | I89 -$107.5M |
| 2154 | San Antonio, TX | city | 2018→2019 | rev: other_revenue | $354.6M | $461.8M | $107.3M (+30%) | `rule:interest-earnings` | U20 +$63.9M; U99 +$43.3M; U30 -$5.8M |
| 2155 | Tennessee | state | 2020→2021 | spend: interest_on_debt | $369.6M | $262.3M | -$107.2M (-29%) | `rule:interest-paid` | I89 -$107.2M |
| 2156 | Indianapolis, IN | city | 2019→2020 | spend: highways | $218.6M | $111.6M | -$107.0M (-49%) | `rule:current-operations` | E44 -$57.4M; F44 -$49.6M |
| 2157 | Ohio | state | 2016→2017 | spend: sewerage_solid_waste | $168.7M | $275.7M | $107.0M (+63%) | `rule:current-operations` | M80 +$108.0M; E81 -$873K; G81 -$174K |
| 2158 | San Antonio, TX | city | 2014→2015 | spend: parks_recreation | $219.2M | $326.0M | $106.8M (+49%) | `rule:capital-outlay` | F61 +$92.4M; E61 +$11.1M; G61 +$3.4M |
| 2159 | Oregon | state | 2021→2022 | spend: housing_community_development | $309.0M | $202.2M | -$106.8M (-35%) | `rule:pandemic-programs` | E50 -$88.3M; M50 -$18.5M |
| 2160 | New Mexico | state+local | 2019→2020 | rev: corporate_income_tax | $202.4M | $95.6M | -$106.8M (-53%) | `rule:income-taxes` | T41 -$106.8M |
| 2161 | New Mexico | state | 2019→2020 | rev: corporate_income_tax | $202.4M | $95.6M | -$106.8M (-53%) | `rule:income-taxes` | T41 -$106.8M |
| 2162 | Massachusetts | state+local | 2013→2014 | spend: natural_resources | $262.7M | $369.3M | $106.6M (+41%) | `rule:current-operations` | E59 +$81.8M; F59 +$33.4M; G59 -$8.7M |
| 2163 | Tennessee | state | 2019→2020 | spend: natural_resources | $392.9M | $499.0M | $106.1M (+27%) | `rule:current-operations` | E59 +$94.4M; F59 +$10.9M; M59 +$3.4M |
| 2164 | Arizona | state | 2022→2023 | spend: parks_recreation | $117.1M | $223.0M | $105.9M (+90%) | `rule:current-operations` | E61 +$100.4M; M61 +$8.8M; F61 -$3.2M |
| 2165 | Kansas City, MO | city | 2021→2022 | rev: other_revenue | $420.5M | $314.7M | -$105.8M (-25%) | `rule:misc-revenue` | U99 -$89.8M; U20 -$19.3M; U40 +$6.5M |
| 2166 | District of Columbia | state+local | 2013→2014 | spend: corrections | $251.0M | $145.3M | -$105.7M (-42%) | `rule:current-operations` | E04 -$96.4M; F04 -$8.3M; G04 -$2.7M |
| 2167 | Louisville, KY | city | 2019→2020 | rev: state_aid | $69.8M | $175.4M | $105.6M (+151%) | `rule:state-local-aid` | C89 +$93.5M; C91 +$12.1M; C50 +$3.0M |
| 2168 | Idaho | state+local | 2020→2021 | rev: corporate_income_tax | $246.0M | $351.5M | $105.5M (+43%) | `rule:income-taxes` | T41 +$105.5M |
| 2169 | Idaho | state | 2020→2021 | rev: corporate_income_tax | $246.0M | $351.5M | $105.5M (+43%) | `rule:income-taxes` | T41 +$105.5M |
| 2170 | Baltimore, MD | city | 2020→2021 | spend: government_administration | $319.9M | $425.3M | $105.4M (+33%) | `rule:pandemic-programs` | E25 +$56.0M; E23 +$48.3M; E31 +$1.8M |
| 2171 | Tucson, AZ | city | 2021→2022 | rev: state_aid | $230.5M | $125.4M | -$105.2M (-46%) | `rule:census-imputed` | C30 -$157.4M (imputed); C89 +$98.2M (imputed); C46 -$46.0M (imputed) |
| 2172 | Huntsville, AL | city | 2013→2014 | spend: k12_education | $19.5M | $124.5M | $105.0M (+539%) | `rule:census-imputed` | M12 +$105.0M (imputed) |
| 2173 | Sacramento, CA | city | 2022→2023 | rev: federal_aid | $176.5M | $71.8M | -$104.7M (-59%) | `rule:federal-relief-2020-2024` | B89 -$104.7M |
| 2174 | Seattle, WA | city | 2020→2021 | spend: housing_community_development | $123.1M | $227.8M | $104.7M (+85%) | `rule:current-operations` | E50 +$114.9M; F50 -$7.7M; G50 -$2.5M |
| 2175 | Denver, CO | city | 2019→2020 | spend: highways | $81.2M | $185.8M | $104.7M (+129%) | `rule:capital-outlay` | F44 +$77.2M; E44 +$14.3M; G44 +$9.4M |
| 2176 | Newark, NJ | city | 2022→2023 | spend: other | $23.4M | $128.1M | $104.6M (+446%) | `rule:current-operations` | E89 +$107.8M; E66 -$3.5M; E52 +$453K |
| 2177 | Illinois | state | 2022→2023 | spend: parks_recreation | $230.7M | $335.3M | $104.6M (+45%) | `rule:current-operations` | M61 +$77.3M; E61 +$23.4M; F61 +$3.9M |
| 2178 | New Hampshire | state | 2023→2024 | rev: property_tax | $306.0M | $410.5M | $104.5M (+34%) | `rule:taxes` | T01 +$104.5M |
| 2179 | Philadelphia, PA | city | 2013→2014 | rev: corporate_income_tax | $356.5M | $460.9M | $104.4M (+29%) | `rule:income-taxes` | T41 +$104.4M |
| 2180 | Alaska | state | 2015→2016 | spend: natural_resources | $375.3M | $479.7M | $104.4M (+28%) | `rule:current-operations` | M59 +$61.2M; E59 +$21.2M; G59 +$13.9M |
| 2181 | Jackson, MS | city | 2012→2013 | DEBT | $367.3M | $471.7M | $104.4M (+28%) | `rule:borrowing` | 49U +$104.4M |
| 2182 | Utah | state+local | 2018→2019 | spend: housing_community_development | $382.9M | $487.2M | $104.2M (+27%) | `rule:capital-outlay` | E50 +$50.0M; G50 +$49.8M; F50 +$4.4M |
| 2183 | Fort Worth, TX | city | 2022→2023 | rev: other_revenue | $135.0M | $238.9M | $104.0M (+77%) | `rule:interest-earnings` | U20 +$101.6M; U01 +$21.0M; U41 -$13.1M |
| 2184 | North Dakota | state | 2020→2021 | spend: government_administration | $227.0M | $330.8M | $103.9M (+46%) | `rule:current-operations` | E23 +$80.4M; E29 +$6.5M; G23 +$6.0M |
| 2185 | Fort Worth, TX | city | 2020→2021 | rev: federal_aid | $53.0M | $156.9M | $103.8M (+196%) | `rule:federal-relief-2020-2024` | B89 +$155.2M; B42 -$26.4M; B50 -$15.3M |
| 2186 | Chicago, IL | city | 2011→2012 | spend: housing_community_development | $330.5M | $226.8M | -$103.6M (-31%) | `rule:capital-outlay` | G50 -$76.5M; F50 -$25.5M; E50 -$1.6M |
| 2187 | Tucson, AZ | city | 2022→2023 | spend: police | $283.0M | $179.5M | -$103.6M (-37%) | `rule:current-operations` | E62 -$115.8M; F62 +$12.2M |
| 2188 | Huntsville, AL | city | 2014→2015 | spend: k12_education | $124.5M | $21.0M | -$103.5M (-83%) | `rule:current-operations` | M12 -$103.5M |
| 2189 | Boston, MA | city | 2023→2024 | rev: other_revenue | $352.7M | $456.2M | $103.5M (+29%) | `rule:interest-earnings` | U20 +$96.1M; U50 +$12.3M; U30 -$2.8M |
| 2190 | Kentucky | state+local | 2021→2022 | spend: parks_recreation | $319.2M | $422.6M | $103.4M (+32%) | `rule:current-operations` | E61 +$107.2M; G61 -$34.7M; F61 +$30.8M |
| 2191 | Connecticut | state+local | 2014→2015 | spend: parks_recreation | $244.4M | $347.6M | $103.2M (+42%) | `rule:capital-outlay` | F61 +$75.7M; G61 +$15.1M; E61 +$12.4M |
| 2192 | District of Columbia | state+local | 2017→2018 | spend: hospitals | $254.5M | $357.7M | $103.2M (+41%) | `rule:capital-outlay` | F36 +$75.4M; E36 +$27.7M; G36 +$33K |
| 2193 | New Orleans, LA | city | 2016→2017 | spend: highways | $57.3M | $160.4M | $103.1M (+180%) | `rule:current-operations` | E44 +$88.3M; F44 +$14.8M |
| 2194 | Baltimore, MD | city | 2015→2016 | rev: federal_aid | $144.1M | $41.0M | -$103.1M (-72%) | `rule:federal-aid` | B50 -$48.3M; B46 -$44.9M; B42 -$20.9M |
| 2195 | Fresno, CA | city | 2022→2023 | rev: state_aid | $112.3M | $215.1M | $102.8M (+92%) | `rule:state-local-aid` | C89 +$102.8M |
| 2196 | Philadelphia, PA | city | 2019→2020 | spend: housing_community_development | $360.2M | $463.0M | $102.8M (+29%) | `rule:current-operations` | E50 +$97.0M; G50 +$5.7M |
| 2197 | Fargo, ND | city | 2015→2016 | SPENDING TOTAL | $295.6M | $398.3M | $102.7M (+35%) | `rule:capital-outlay` | F89 +$31.6M; F44 +$18.1M; F01 +$16.4M |
| 2198 | Louisville, KY | city | 2021→2022 | rev: state_aid | $176.6M | $73.9M | -$102.7M (-58%) | `rule:state-local-aid` | C89 -$51.5M; C46 -$20.9M; C50 -$12.9M |
| 2199 | West Virginia | state+local | 2016→2017 | spend: interest_on_debt | $398.2M | $295.5M | -$102.6M (-26%) | `rule:interest-paid` | I89 -$102.6M |
| 2200 | San Jose, CA | city | 2021→2022 | spend: interest_on_debt | $189.6M | $87.0M | -$102.6M (-54%) | `rule:interest-paid` | I89 -$102.6M |
| 2201 | Massachusetts | state | 2014→2015 | spend: parks_recreation | $90.5M | $193.0M | $102.5M (+113%) | `rule:current-operations` | E61 +$59.6M; M61 +$32.9M; F61 +$6.5M |
| 2202 | Columbus, OH | city | 2022→2023 | spend: highways | $194.3M | $296.6M | $102.2M (+53%) | `rule:capital-outlay` | F44 +$57.6M; E44 +$44.6M |
| 2203 | Wisconsin | state | 2016→2017 | spend: police | $153.3M | $51.3M | -$102.1M (-67%) | `rule:current-operations` | E62 -$102.0M; G62 -$430K; M62 +$331K |
| 2204 | Oklahoma | state | 2016→2017 | spend: hospitals | $185.3M | $287.4M | $102.1M (+55%) | `rule:current-operations` | E36 +$102.1M; F36 -$175K; G36 +$96K |
| 2205 | San Francisco, CA | city | 2012→2013 | spend: housing_community_development | $241.6M | $343.6M | $102.0M (+42%) | `rule:current-operations` | E50 +$136.1M; F50 -$33.4M; G50 -$692K |
| 2206 | Charlotte, NC | city | 2022→2023 | rev: other_revenue | $89.1M | $191.1M | $102.0M (+114%) | `rule:interest-earnings` | U20 +$98.8M; U50 +$4.1M; U11 -$1.6M |
| 2207 | Ohio | state | 2017→2018 | spend: police | $396.5M | $498.2M | $101.8M (+26%) | `rule:current-operations` | E62 +$110.0M; M62 -$6.3M; G62 -$979K |
| 2208 | Newark, NJ | city | 2017→2018 | spend: other | $212.4M | $110.7M | -$101.7M (-48%) | `rule:current-operations` | E89 -$98.2M; E66 -$3.7M; F52 +$200K |
| 2209 | Sioux Falls, SD | city | 2021→2022 | SPENDING TOTAL | $319.2M | $420.8M | $101.6M (+32%) | `rule:capital-outlay` | F80 +$24.8M; F24 +$21.4M; E89 +$10.5M |
| 2210 | Memphis, TN | city | 2013→2014 | rev: other_revenue | $71.5M | $172.9M | $101.5M (+142%) | `finding:memphis-schools` | U99 +$78.8M; U01 +$26.0M; U20 -$3.0M |
| 2211 | Anchorage, AK | city | 2019→2020 | spend: other | $137.5M | $238.9M | $101.4M (+74%) | `rule:current-operations` | E89 +$78.1M; F89 +$11.4M; F87 +$8.2M |
| 2212 | Honolulu, HI | city | 2012→2013 | rev: federal_aid | $218.8M | $320.1M | $101.3M (+46%) | `rule:federal-aid` | B94 +$119.3M; B50 -$16.1M; B89 -$9.9M |
| 2213 | Atlanta, GA | city | 2021→2022 | rev: other_taxes | $245.8M | $347.0M | $101.2M (+41%) | `rule:taxes` | T28 +$42.9M; T19 +$24.8M; T10 +$16.9M |
| 2214 | Bridgeport, CT | city | 2020→2021 | spend: other | $32.9M | $134.0M | $101.1M (+307%) | `rule:current-operations` | M89 +$67.1M; F89 +$20.4M; E89 +$18.0M |
| 2215 | Austin, TX | city | 2013→2014 | spend: other | $188.8M | $289.7M | $100.9M (+53%) | `rule:census-imputed` | F89 +$31.2M (imputed); F01 +$29.5M (imputed); F52 +$17.4M (imputed) |
| 2216 | Huntsville, AL | city | 2017→2018 | spend: other | $154.5M | $255.4M | $100.9M (+65%) | `rule:capital-outlay` | G89 +$55.2M; F89 +$42.7M; E52 +$1.1M |
| 2217 | Alabama | state | 2017→2018 | rev: local_aid | $87.4M | $188.2M | $100.9M (+115%) | `rule:state-local-aid` | D89 +$40.0M; D42 +$27.0M; D79 +$16.4M |
| 2218 | Philadelphia, PA | city | 2012→2013 | spend: highways | $112.4M | $213.0M | $100.6M (+89%) | `rule:current-operations` | E44 +$100.4M; G44 +$1.0M; F44 -$910K |
| 2219 | El Paso, TX | city | 2020→2021 | rev: federal_aid | $107.1M | $207.6M | $100.5M (+94%) | `rule:federal-relief-2020-2024` | B89 +$201.5M; B94 -$46.0M; B42 -$33.4M |
| 2220 | San Jose, CA | city | 2021→2022 | spend: other | $163.7M | $263.9M | $100.2M (+61%) | `rule:current-operations` | E01 +$40.4M; E89 +$35.5M; E52 +$12.7M |
| 2221 | Colorado | state | 2020→2021 | spend: housing_community_development | $216.1M | $316.2M | $100.1M (+46%) | `rule:current-operations` | E50 +$93.9M; M50 +$6.2M |
| 2222 | Oklahoma City, OK | city | 2020→2021 | spend: other | $132.6M | $232.6M | $100.0M (+75%) | `rule:capital-outlay` | F89 +$59.7M; E89 +$45.4M; G89 -$2.5M |
| 2223 | Philadelphia, PA | city | 2023→2024 | rev: other_revenue | $390.3M | $290.4M | -$99.9M (-26%) | `rule:misc-revenue` | U50 -$54.9M; U20 -$31.8M; U99 -$12.9M |
| 2224 | Houston, TX | city | 2013→2014 | spend: highways | $168.1M | $268.0M | $99.9M (+59%) | `rule:capital-outlay` | F44 +$113.3M; G44 -$17.0M; E44 +$3.6M |
| 2225 | Oklahoma City, OK | city | 2018→2019 | rev: other_revenue | $119.5M | $219.1M | $99.6M (+83%) | `rule:misc-revenue` | U50 +$43.2M; U20 +$39.6M; U11 +$10.2M |
| 2226 | District of Columbia | state+local | 2016→2017 | spend: highways | $354.8M | $454.3M | $99.5M (+28%) | `rule:capital-outlay` | F44 +$96.4M; E44 +$2.0M; G44 +$1.1M |
| 2227 | Jacksonville, FL | city | 2020→2021 | spend: natural_resources | $86.3M | $185.8M | $99.5M (+115%) | `rule:current-operations` | E59 +$98.8M; F59 +$679K |
| 2228 | Fargo, ND | city | 2018→2019 | SPENDING TOTAL | $237.3M | $336.6M | $99.3M (+42%) | `rule:capital-outlay` | F59 +$71.0M; F80 +$13.0M; G80 +$6.9M |
| 2229 | South Carolina | state | 2021→2022 | spend: interest_on_debt | $246.2M | $147.0M | -$99.2M (-40%) | `rule:interest-paid` | I89 -$99.2M |
| 2230 | New Orleans, LA | city | 2017→2018 | rev: property_tax | $255.0M | $354.0M | $99.0M (+39%) | `rule:taxes` | T01 +$99.0M |
| 2231 | Alabama | state | 2013→2014 | spend: interest_on_debt | $352.9M | $451.9M | $99.0M (+28%) | `rule:interest-paid` | I89 +$99.0M |
| 2232 | New Hampshire | state | 2023→2024 | spend: housing_community_development | $339.6M | $240.6M | -$99.0M (-29%) | `rule:pandemic-programs` | E50 -$99.0M; F50 +$1K |
| 2233 | Minneapolis, MN | city | 2021→2022 | rev: charges_fees | $245.7M | $344.6M | $98.9M (+40%) | `finding:minneapolis-2020-2021-revenue` | A89 +$78.3M; A80 +$10.7M; A60 +$10.2M |
| 2234 | Las Vegas, NV | city | 2020→2021 | rev: local_aid | $137.7M | $39.0M | -$98.8M (-72%) | `rule:census-imputed` | D94 -$78.0M (imputed); D89 -$22.4M (imputed); D46 +$1.7M |
| 2235 | San Diego, CA | city | 2017→2018 | spend: interest_on_debt | $164.0M | $262.5M | $98.5M (+60%) | `rule:interest-paid` | I89 +$98.5M |
| 2236 | Nevada | state+local | 2021→2022 | spend: natural_resources | $331.5M | $430.0M | $98.5M (+30%) | `rule:capital-outlay` | F59 +$98.5M; E59 +$17.1M; G59 -$17.1M |
| 2237 | Detroit, MI | city | 2014→2015 | spend: parks_recreation | $29.2M | $127.6M | $98.4M (+338%) | `rule:capital-outlay` | F61 +$61.5M; G61 +$39.8M; E61 -$2.9M |
| 2238 | Kentucky | state | 2021→2022 | spend: police | $261.9M | $360.2M | $98.3M (+38%) | `rule:current-operations` | E62 +$97.7M; F62 +$11.7M; G62 -$11.1M |
| 2239 | Maryland | state | 2016→2017 | rev: local_aid | $217.5M | $119.6M | -$98.0M (-45%) | `rule:state-local-aid` | D42 -$96.2M; D89 -$4.4M; D46 +$2.1M |
| 2240 | Delaware | state+local | 2021→2022 | spend: sewerage_solid_waste | $277.0M | $375.0M | $97.9M (+35%) | `rule:capital-outlay` | F80 +$81.5M; E80 +$12.7M; E81 +$5.0M |
| 2241 | Wichita, KS | city | 2017→2018 | rev: other_revenue | $156.0M | $58.3M | -$97.7M (-63%) | `rule:census-imputed` | U20 -$70.6M (imputed); U11 -$20.3M (imputed); U99 -$3.4M (imputed) |
| 2242 | Charlotte, NC | city | 2022→2023 | rev: state_aid | $62.4M | $160.0M | $97.6M (+156%) | `rule:state-local-aid` | C89 +$97.6M |
| 2243 | Delaware | state | 2015→2016 | spend: highways | $336.0M | $433.5M | $97.5M (+29%) | `rule:capital-outlay` | F44 +$45.1M; F45 +$45.1M; G44 +$17.7M |
| 2244 | District of Columbia | state+local | 2023→2024 | spend: fire | $385.2M | $287.8M | -$97.4M (-25%) | `rule:current-operations` | E24 -$83.9M; F24 -$13.5M |
| 2245 | Honolulu, HI | city | 2022→2023 | spend: other | $321.5M | $418.8M | $97.3M (+30%) | `rule:current-operations` | E89 +$55.1M; F89 +$41.2M; L89 +$3.3M |
| 2246 | Salt Lake City, UT | city | 2013→2014 | rev: other_revenue | $53.1M | $150.3M | $97.2M (+183%) | `rule:misc-revenue` | U50 +$127.3M; U99 -$24.6M; U40 -$3.1M |
| 2247 | Atlanta, GA | city | 2016→2017 | spend: sewerage_solid_waste | $152.1M | $55.0M | -$97.2M (-64%) | `rule:current-operations` | E80 -$75.7M; E81 -$21.4M |
| 2248 | Newark, NJ | city | 2019→2020 | rev: local_aid | $97.7M | $604K | -$97.1M (-99%) | `rule:state-local-aid` | D89 -$97.7M; D50 +$604K |
| 2249 | Florida | state | 2013→2014 | spend: housing_community_development | $330.4M | $427.5M | $97.1M (+29%) | `rule:current-operations` | M50 +$106.3M; E50 -$8.0M; F50 -$1.2M |
| 2250 | West Virginia | state | 2021→2022 | spend: hospitals | $194.3M | $97.8M | -$96.5M (-50%) | `rule:current-operations` | E36 -$95.5M; G36 -$1.4M; F36 +$412K |
| 2251 | Boston, MA | city | 2021→2022 | spend: sewerage_solid_waste | $308.5M | $212.0M | -$96.5M (-31%) | `rule:census-2022-codes` | L80 -$145.9M; E81 +$47.4M; E80 +$4.6M |
| 2252 | Alabama | state | 2023→2024 | spend: housing_community_development | $181.2M | $84.7M | -$96.5M (-53%) | `rule:pandemic-programs` | M50 -$101.8M; E50 +$5.3M; F50 +$53K |
| 2253 | Indianapolis, IN | city | 2017→2018 | spend: other | $238.9M | $335.4M | $96.5M (+40%) | `rule:capital-outlay` | F01 +$65.1M; E89 +$22.5M; E01 +$7.5M |
| 2254 | Jacksonville, FL | city | 2014→2015 | rev: state_aid | $168.7M | $265.1M | $96.4M (+57%) | `rule:state-local-aid` | C89 +$78.3M; C30 +$10.8M; C94 +$4.6M |
| 2255 | Denver, CO | city | 2018→2019 | rev: state_aid | $282.7M | $186.3M | -$96.4M (-34%) | `rule:state-local-aid` | C79 -$96.0M; C89 -$19.3M; C50 +$10.9M |
| 2256 | Houston, TX | city | 2015→2016 | spend: highways | $303.7M | $207.4M | -$96.3M (-32%) | `rule:capital-outlay` | F44 -$97.4M; E44 +$3.6M; G44 -$2.5M |
| 2257 | Des Moines, IA | city | 2021→2022 | spend: highways | $31.5M | $127.6M | $96.1M (+305%) | `rule:current-operations` | E44 +$96.1M |
| 2258 | Portland, OR | city | 2020→2021 | rev: federal_aid | $39.6M | $135.7M | $96.1M (+243%) | `rule:federal-relief-2020-2024` | B50 +$103.8M; B46 -$6.9M; B89 -$611K |
| 2259 | Detroit, MI | city | 2019→2020 | rev: federal_aid | $197.5M | $293.6M | $96.1M (+49%) | `rule:federal-relief-2020-2024` | B42 +$109.7M; B50 -$8.1M; B89 -$6.4M |
| 2260 | Honolulu, HI | city | 2018→2019 | spend: other | $192.1M | $288.1M | $96.1M (+50%) | `rule:current-operations` | E89 +$65.6M; G89 +$28.5M; F89 +$3.6M |
| 2261 | Albuquerque, NM | city | 2020→2021 | rev: federal_aid | $70.1M | $166.1M | $96.0M (+137%) | `rule:federal-relief-2020-2024` | B89 +$96.5M; B94 -$17.9M; B46 +$14.9M |
| 2262 | Nashville, TN | city | 2021→2022 | rev: other_taxes | $239.4M | $335.4M | $95.9M (+40%) | `rule:taxes` | T19 +$38.5M; T10 +$25.9M; T15 +$17.4M |
| 2263 | Oregon | state | 2022→2023 | spend: police | $329.4M | $425.3M | $95.9M (+29%) | `rule:current-operations` | E62 +$48.6M; F62 +$33.6M; M62 +$13.7M |
| 2264 | Baltimore, MD | city | 2019→2020 | rev: other_taxes | $302.3M | $206.5M | -$95.7M (-32%) | `rule:taxes` | T19 -$35.5M; T15 -$29.8M; T51 -$20.1M |
| 2265 | San Jose, CA | city | 2020→2021 | spend: government_administration | $206.4M | $302.0M | $95.6M (+46%) | `rule:current-operations` | E29 +$98.1M; E25 -$2.5M |
| 2266 | West Virginia | state | 2016→2017 | spend: interest_on_debt | $302.2M | $206.6M | -$95.6M (-32%) | `rule:interest-paid` | I89 -$95.6M |
| 2267 | Dallas, TX | city | 2020→2021 | rev: federal_aid | $362.9M | $458.4M | $95.6M (+26%) | `rule:federal-relief-2020-2024` | B89 +$447.6M; B42 -$295.5M; B01 -$43.6M |
| 2268 | Detroit, MI | city | 2012→2013 | spend: housing_community_development | $51.5M | $147.0M | $95.5M (+186%) | `rule:current-operations` | E50 +$77.6M; F50 +$18.4M; G50 -$454K |
| 2269 | Minneapolis, MN | city | 2020→2021 | spend: housing_community_development | $149.9M | $54.4M | -$95.5M (-64%) | `finding:minneapolis-housing-2021-2023` | E50 -$149.9M; F50 +$54.4M |
| 2270 | Jacksonville, FL | city | 2021→2022 | rev: state_aid | $192.7M | $288.1M | $95.4M (+50%) | `rule:state-local-aid` | C89 +$95.4M |
| 2271 | Nashville, TN | city | 2022→2023 | rev: other_revenue | $289.5M | $384.7M | $95.2M (+33%) | `rule:interest-earnings` | U20 +$79.7M; U99 -$10.8M; U11 +$10.7M |
| 2272 | Baltimore, MD | city | 2015→2016 | rev: other_taxes | $218.3M | $313.4M | $95.1M (+44%) | `rule:taxes` | T51 +$57.8M; T29 +$21.2M; T19 +$7.4M |
| 2273 | Houston, TX | city | 2022→2023 | spend: housing_community_development | $213.5M | $118.4M | -$95.1M (-45%) | `rule:pandemic-programs` | E50 -$96.1M; F50 +$1.0M |
| 2274 | Houston, TX | city | 2013→2014 | spend: government_administration | $318.7M | $413.7M | $95.0M (+30%) | `rule:current-operations` | E31 +$114.6M; E29 -$52.4M; E23 +$25.7M |
| 2275 | North Dakota | state+local | 2022→2023 | rev: corporate_income_tax | $229.2M | $324.1M | $94.9M (+41%) | `rule:income-taxes` | T41 +$94.9M |
| 2276 | North Dakota | state | 2022→2023 | rev: corporate_income_tax | $229.2M | $324.1M | $94.9M (+41%) | `rule:income-taxes` | T41 +$94.9M |
| 2277 | Denver, CO | city | 2022→2023 | rev: federal_aid | $216.2M | $121.3M | -$94.9M (-44%) | `rule:federal-relief-2020-2024` | B89 -$94.9M |
| 2278 | South Carolina | state | 2021→2022 | spend: parks_recreation | $137.8M | $232.7M | $94.9M (+69%) | `rule:current-operations` | E61 +$88.3M; M61 +$7.3M; G61 -$473K |
| 2279 | Nashville, TN | city | 2023→2024 | rev: federal_aid | $162.3M | $256.9M | $94.6M (+58%) | `rule:federal-relief-2020-2024` | B89 +$94.6M |
| 2280 | Maryland | state | 2012→2013 | spend: parks_recreation | $187.1M | $92.5M | -$94.6M (-51%) | `rule:current-operations` | M61 -$65.1M; G61 -$16.2M; F61 -$12.5M |
| 2281 | Virginia | state | 2021→2022 | spend: natural_resources | $370.0M | $464.6M | $94.6M (+26%) | `rule:current-operations` | M59 +$87.0M; F59 +$22.4M; G59 -$13.0M |
| 2282 | Nevada | state | 2013→2014 | rev: local_aid | $266.2M | $171.7M | -$94.6M (-36%) | `rule:state-local-aid` | D46 -$56.2M; D79 -$40.4M; D21 +$1.3M |
| 2283 | Michigan | state | 2012→2013 | spend: police | $306.5M | $401.0M | $94.5M (+31%) | `rule:current-operations` | E62 +$103.4M; M62 -$8.9M; G62 +$2.6M |
| 2284 | Philadelphia, PA | city | 2015→2016 | rev: other_revenue | $53.8M | $148.3M | $94.4M (+175%) | `rule:misc-revenue` | U50 +$68.1M; U01 +$15.6M; U99 +$8.0M |
| 2285 | Indianapolis, IN | city | 2011→2012 | spend: health | $255.0M | $349.3M | $94.3M (+37%) | `rule:capital-outlay` | F32 +$105.2M; G32 -$5.5M; E32 -$5.2M |
| 2286 | Phoenix, AZ | city | 2014→2015 | rev: federal_aid | $315.1M | $221.1M | -$94.0M (-30%) | `rule:federal-aid` | B94 -$81.5M; B50 -$20.4M; B46 +$17.0M |
| 2287 | Memphis, TN | city | 2019→2020 | spend: other | $246.1M | $340.1M | $94.0M (+38%) | `rule:capital-outlay` | F89 +$85.0M; E89 +$7.8M; E52 +$1.5M |
| 2288 | Los Angeles, CA | city | 2016→2017 | rev: federal_aid | $329.0M | $423.0M | $94.0M (+29%) | `rule:federal-aid` | B89 +$166.4M; B46 -$83.0M; B50 -$75.2M |
| 2289 | Charleston, WV | city | 2016→2017 | DEBT | $191.1M | $97.1M | -$94.0M (-49%) | `rule:borrowing` | 49U -$86.5M; 44T -$7.4M |
| 2290 | Portland, OR | city | 2023→2024 | rev: other_revenue | $94.3M | $188.1M | $93.8M (+100%) | `rule:interest-earnings` | U20 +$91.8M; U99 +$4.1M; U01 -$2.0M |
| 2291 | Idaho | state | 2015→2016 | spend: health | $248.2M | $154.5M | -$93.7M (-38%) | `rule:current-operations` | E32 -$89.8M; G32 -$2.4M; M32 -$1.5M |
| 2292 | Baltimore, MD | city | 2018→2019 | rev: individual_income_tax | $346.8M | $440.1M | $93.3M (+27%) | `rule:income-taxes` | T40 +$93.3M |
| 2293 | Phoenix, AZ | city | 2020→2021 | spend: parks_recreation | $223.9M | $130.6M | -$93.3M (-42%) | `rule:current-operations` | E61 -$121.3M; F61 +$31.9M; G61 -$3.8M |
| 2294 | Seattle, WA | city | 2014→2015 | spend: highways | $323.1M | $416.3M | $93.2M (+29%) | `rule:capital-outlay` | F44 +$69.8M; E44 +$10.8M; G44 +$8.3M |
| 2295 | Baltimore, MD | city | 2021→2022 | spend: fire | $258.3M | $351.4M | $93.1M (+36%) | `rule:current-operations` | E24 +$93.1M |
| 2296 | Minneapolis, MN | city | 2020→2021 | rev: other_revenue | $171.1M | $78.2M | -$92.9M (-54%) | `finding:minneapolis-conduit-debt` | U20 -$88.7M; U11 +$35.2M; U01 -$31.7M |
| 2297 | San Diego, CA | city | 2014→2015 | spend: housing_community_development | $329.4M | $422.2M | $92.8M (+28%) | `rule:current-operations` | E50 +$55.6M; F50 +$26.1M; G50 +$11.0M |
| 2298 | Denver, CO | city | 2021→2022 | spend: highways | $188.6M | $281.0M | $92.4M (+49%) | `rule:current-operations` | E44 +$65.7M; F44 +$26.7M |
| 2299 | San Diego, CA | city | 2020→2021 | spend: highways | $307.6M | $400.0M | $92.4M (+30%) | `rule:capital-outlay` | F44 +$89.7M; G44 +$2.3M; E44 +$420K |
| 2300 | Rhode Island | state+local | 2019→2020 | spend: hospitals | $55.4M | $147.6M | $92.1M (+166%) | `rule:current-operations` | E36 +$92.5M; G36 -$410K; F36 +$9K |
| 2301 | Rhode Island | state | 2019→2020 | spend: hospitals | $55.4M | $147.6M | $92.1M (+166%) | `rule:current-operations` | E36 +$92.5M; G36 -$410K; F36 +$9K |
| 2302 | North Dakota | state | 2016→2017 | spend: natural_resources | $141.8M | $233.9M | $92.1M (+65%) | `rule:current-operations` | E59 +$87.3M; F59 +$5.4M; G59 -$339K |
| 2303 | Fargo, ND | city | 2019→2020 | spend: other | $43.4M | $135.4M | $92.0M (+212%) | `rule:capital-outlay` | F89 +$70.7M; F60 +$15.4M; F01 +$5.2M |
| 2304 | Kansas City, MO | city | 2021→2022 | rev: state_aid | $71.4M | $163.4M | $92.0M (+129%) | `rule:state-local-aid` | C89 +$153.1M; C80 -$25.5M; C46 -$24.6M |
| 2305 | Charlotte, NC | city | 2022→2023 | rev: federal_aid | $314.3M | $222.3M | -$92.0M (-29%) | `rule:federal-relief-2020-2024` | B89 -$92.0M |
| 2306 | San Antonio, TX | city | 2015→2016 | spend: parks_recreation | $326.0M | $234.0M | -$92.0M (-28%) | `rule:capital-outlay` | F61 -$82.3M; G61 -$10.4M; E61 +$721K |
| 2307 | Detroit, MI | city | 2020→2021 | rev: individual_income_tax | $304.3M | $396.1M | $91.8M (+30%) | `rule:income-taxes` | T40 +$91.8M |
| 2308 | Bridgeport, CT | city | 2021→2022 | spend: other | $134.0M | $42.4M | -$91.6M (-68%) | `rule:pandemic-programs` | M89 -$52.2M; F89 -$28.1M; E89 -$12.3M |
| 2309 | Oklahoma City, OK | city | 2016→2017 | spend: other | $240.9M | $149.6M | -$91.3M (-38%) | `rule:current-operations` | E89 -$74.2M; F01 -$12.2M; G89 -$6.2M |
| 2310 | New Mexico | state+local | 2022→2023 | spend: parks_recreation | $363.6M | $454.8M | $91.2M (+25%) | `rule:capital-outlay` | F61 +$55.5M; E61 +$35.7M |
| 2311 | Jacksonville, FL | city | 2017→2018 | spend: government_administration | $172.2M | $263.3M | $91.2M (+53%) | `rule:current-operations` | E23 +$102.4M; E29 -$9.0M; E25 -$2.4M |
| 2312 | North Dakota | state+local | 2022→2023 | spend: interest_on_debt | $271.7M | $362.9M | $91.2M (+34%) | `rule:interest-paid` | I89 +$91.2M |
| 2313 | New Mexico | state+local | 2018→2019 | rev: corporate_income_tax | $111.3M | $202.4M | $91.1M (+82%) | `rule:income-taxes` | T41 +$91.1M |
| 2314 | New Mexico | state | 2018→2019 | rev: corporate_income_tax | $111.3M | $202.4M | $91.1M (+82%) | `rule:income-taxes` | T41 +$91.1M |
| 2315 | Delaware | state | 2012→2013 | spend: interest_on_debt | $311.4M | $402.4M | $91.0M (+29%) | `rule:interest-paid` | I89 +$91.0M |
| 2316 | Fresno, CA | city | 2017→2018 | spend: other | $31.3M | $122.0M | $90.7M (+290%) | `rule:current-operations` | E89 +$87.3M; E01 +$1.5M; E60 +$1.3M |
| 2317 | Oregon | state | 2012→2013 | spend: parks_recreation | $11.4M | $102.0M | $90.6M (+798%) | `rule:current-operations` | E61 +$66.4M; M61 +$13.5M; F61 +$6.9M |
| 2318 | Maryland | state | 2022→2023 | spend: parks_recreation | $218.6M | $309.0M | $90.4M (+41%) | `rule:current-operations` | E61 +$46.5M; M61 +$34.3M; F61 +$9.5M |
| 2319 | Fresno, CA | city | 2020→2021 | spend: other | $106.6M | $196.8M | $90.2M (+85%) | `rule:capital-outlay` | F01 +$39.2M; E89 +$30.8M; F89 +$11.8M |
| 2320 | Austin, TX | city | 2021→2022 | rev: sales_tax | $277.4M | $367.4M | $89.9M (+32%) | `rule:census-imputed` | T09 +$89.9M (imputed) |
| 2321 | Delaware | state | 2020→2021 | rev: corporate_income_tax | $244.9M | $334.8M | $89.9M (+37%) | `rule:income-taxes` | T41 +$89.9M |
| 2322 | Vermont | state | 2021→2022 | spend: sewerage_solid_waste | $6.3M | $96.2M | $89.9M (+1424%) | `rule:current-operations` | M80 +$90.0M; M81 +$881K; E81 -$878K |
| 2323 | Oregon | state | 2013→2014 | spend: housing_community_development | $241.1M | $151.2M | -$89.9M (-37%) | `rule:current-operations` | E50 -$65.7M; M50 -$24.2M |
| 2324 | Honolulu, HI | city | 2016→2017 | rev: other_revenue | $108.4M | $198.2M | $89.8M (+83%) | `rule:misc-revenue` | U99 +$72.6M; U01 +$10.3M; U20 +$6.5M |
| 2325 | Charlotte, NC | city | 2013→2014 | spend: other | $265.7M | $355.5M | $89.8M (+34%) | `rule:capital-outlay` | F01 +$82.2M; F89 -$12.5M; E01 +$9.0M |
| 2326 | Nashville, TN | city | 2015→2016 | rev: other_revenue | $213.8M | $124.1M | -$89.7M (-42%) | `rule:census-imputed` | U20 -$92.6M (imputed); U01 -$18.7M; U50 +$14.5M |
| 2327 | Delaware | state+local | 2020→2021 | rev: corporate_income_tax | $252.2M | $341.9M | $89.7M (+36%) | `rule:income-taxes` | T41 +$89.7M |
| 2328 | San Francisco, CA | city | 2016→2017 | spend: housing_community_development | $324.7M | $414.3M | $89.6M (+28%) | `rule:current-operations` | E50 +$105.7M; F50 -$18.9M; G50 +$1.5M |
| 2329 | Indianapolis, IN | city | 2016→2017 | rev: federal_aid | $150.3M | $60.8M | -$89.5M (-60%) | `rule:federal-aid` | B89 -$69.4M; B01 -$10.7M; B42 -$9.4M |
| 2330 | Denver, CO | city | 2014→2015 | rev: other_revenue | $253.0M | $342.5M | $89.5M (+35%) | `rule:misc-revenue` | U20 +$44.2M; U50 +$18.7M; U99 +$17.0M |
| 2331 | Baltimore, MD | city | 2013→2014 | rev: charges_fees | $322.8M | $412.1M | $89.3M (+28%) | `rule:charges` | A80 +$65.1M; A89 +$17.4M; A60 +$3.9M |
| 2332 | Minneapolis, MN | city | 2019→2020 | spend: government_administration | $63.3M | $152.6M | $89.3M (+141%) | `rule:capital-outlay` | F31 +$84.4M; E23 +$3.8M; E29 +$2.6M |
| 2333 | San Diego, CA | city | 2023→2024 | spend: health | $40.1M | $129.3M | $89.3M (+223%) | `rule:current-operations` | E32 +$96.6M; F32 -$7.4M |
| 2334 | Detroit, MI | city | 2017→2018 | rev: property_tax | $248.3M | $159.1M | -$89.1M (-36%) | `rule:taxes` | T01 -$89.1M |
| 2335 | Kansas City, MO | city | 2022→2023 | rev: other_revenue | $314.7M | $225.7M | -$89.0M (-28%) | `rule:misc-revenue` | U99 -$111.7M; U20 +$13.4M; U40 +$7.4M |
| 2336 | Kansas City, MO | city | 2021→2022 | spend: highways | $81.9M | $170.8M | $88.9M (+109%) | `rule:capital-outlay` | F44 +$56.2M; E44 +$32.7M |
| 2337 | South Carolina | state | 2022→2023 | spend: parks_recreation | $232.7M | $321.5M | $88.8M (+38%) | `rule:current-operations` | E61 +$95.9M; M61 -$11.3M; F61 +$4.2M |
| 2338 | West Virginia | state+local | 2018→2019 | rev: corporate_income_tax | $110.1M | $198.8M | $88.7M (+81%) | `rule:income-taxes` | T41 +$88.7M |
| 2339 | West Virginia | state | 2018→2019 | rev: corporate_income_tax | $110.1M | $198.8M | $88.7M (+81%) | `rule:income-taxes` | T41 +$88.7M |
| 2340 | Vermont | state | 2023→2024 | spend: sewerage_solid_waste | $96.4M | $7.7M | -$88.7M (-92%) | `rule:current-operations` | M80 -$89.6M; E80 +$497K; E81 +$371K |
| 2341 | Detroit, MI | city | 2014→2015 | rev: state_aid | $341.1M | $429.7M | $88.6M (+26%) | `rule:state-local-aid` | C89 +$129.9M; C42 -$26.2M; C30 -$16.7M |
| 2342 | Los Angeles, CA | city | 2017→2018 | rev: state_aid | $300.1M | $388.6M | $88.6M (+30%) | `rule:state-local-aid` | C30 +$40.9M; C89 +$28.1M; C46 +$21.3M |
| 2343 | Las Vegas, NV | city | 2015→2016 | rev: other_revenue | $44.9M | $133.4M | $88.5M (+197%) | `rule:misc-revenue` | U99 +$64.7M; U01 +$26.7M; U20 +$3.0M |
| 2344 | Virginia Beach, VA | city | 2022→2023 | spend: other | $203.6M | $291.9M | $88.4M (+43%) | `rule:capital-outlay` | F89 +$79.2M; E89 +$7.8M; F60 -$3.0M |
| 2345 | Detroit, MI | city | 2021→2022 | rev: other_taxes | $253.9M | $342.2M | $88.3M (+35%) | `rule:taxes` | T11 +$86.8M; T15 +$6.7M; T28 -$3.5M |
| 2346 | Columbus, OH | city | 2013→2014 | spend: sewerage_solid_waste | $312.8M | $224.5M | -$88.3M (-28%) | `rule:current-operations` | E80 -$51.3M; F80 -$17.9M; G81 -$10.1M |
| 2347 | Oklahoma City, OK | city | 2012→2013 | spend: other | $113.9M | $202.1M | $88.1M (+77%) | `rule:current-operations` | E89 +$42.3M; E60 +$24.6M; E01 +$15.1M |
| 2348 | Minneapolis, MN | city | 2018→2019 | spend: highways | $159.1M | $71.1M | -$88.0M (-55%) | `rule:capital-outlay` | F44 -$93.3M; E44 +$5.3M |
| 2349 | Charleston, WV | city | 2015→2016 | DEBT | $103.1M | $191.1M | $88.0M (+85%) | `rule:borrowing` | 49U +$88.0M |
| 2350 | New Jersey | state | 2022→2023 | spend: parks_recreation | $331.0M | $243.1M | -$88.0M (-27%) | `rule:capital-outlay` | F61 -$51.4M; E61 -$45.0M; M61 +$8.4M |
| 2351 | Las Vegas, NV | city | 2020→2021 | rev: other_revenue | $60.1M | $148.0M | $88.0M (+146%) | `rule:census-imputed` | U99 +$68.2M (imputed); U01 +$19.2M (imputed); U11 +$15.9M |
| 2352 | Minneapolis, MN | city | 2017→2018 | spend: highways | $247.0M | $159.1M | -$87.9M (-36%) | `rule:capital-outlay` | F44 -$75.0M; G44 -$21.9M; E44 +$8.9M |
| 2353 | Indianapolis, IN | city | 2013→2014 | spend: interest_on_debt | $315.8M | $227.9M | -$87.8M (-28%) | `rule:interest-paid` | I89 -$87.8M |
| 2354 | Newark, NJ | city | 2020→2021 | spend: other | $128.7M | $216.6M | $87.8M (+68%) | `rule:pandemic-programs` | E89 +$87.1M; M89 +$857K; E66 -$493K |
| 2355 | Mesa, AZ | city | 2023→2024 | spend: highways | $79.1M | $166.9M | $87.8M (+111%) | `rule:current-operations` | E44 +$75.8M; F44 +$12.0M |
| 2356 | Wichita, KS | city | 2022→2023 | spend: other | $60.4M | $148.2M | $87.8M (+145%) | `rule:capital-outlay` | F89 +$59.6M; E89 +$17.6M; F01 +$16.1M |
| 2357 | Memphis, TN | city | 2016→2017 | rev: other_revenue | $156.7M | $244.5M | $87.8M (+56%) | `rule:misc-revenue` | U99 +$59.0M; U01 +$33.2M; U50 -$12.1M |
| 2358 | Houston, TX | city | 2020→2021 | spend: housing_community_development | $113.0M | $200.7M | $87.7M (+78%) | `rule:pandemic-programs` | E50 +$89.2M; G50 -$1.2M; F50 -$330K |
| 2359 | San Jose, CA | city | 2020→2021 | spend: fire | $111.1M | $198.8M | $87.7M (+79%) | `rule:current-operations` | E24 +$87.7M |
| 2360 | Charlotte, NC | city | 2015→2016 | rev: sales_tax | $105.6M | $193.1M | $87.5M (+83%) | `rule:taxes` | T09 +$87.5M |
| 2361 | Baltimore, MD | city | 2023→2024 | spend: highways | $130.2M | $43.0M | -$87.3M (-67%) | `rule:capital-outlay` | F44 -$87.6M; E44 +$328K |
| 2362 | Louisville, KY | city | 2020→2021 | rev: federal_aid | $155.0M | $242.2M | $87.2M (+56%) | `rule:federal-relief-2020-2024` | B30 +$60.3M; B94 +$15.7M; B01 -$13.5M |
| 2363 | Chicago, IL | city | 2017→2018 | spend: housing_community_development | $187.7M | $274.9M | $87.1M (+46%) | `rule:current-operations` | E50 +$83.1M; F50 +$3.9M; G50 +$151K |
| 2364 | Baltimore, MD | city | 2023→2024 | rev: other_revenue | $252.1M | $339.2M | $87.1M (+35%) | `rule:interest-earnings` | U20 +$65.7M; U40 +$23.3M; U30 -$5.1M |
| 2365 | Charlotte, NC | city | 2021→2022 | rev: sales_tax | $270.0M | $182.9M | -$87.1M (-32%) | `rule:taxes` | T09 -$87.1M |
| 2366 | Los Angeles, CA | city | 2014→2015 | spend: health | $248.3M | $335.2M | $86.8M (+35%) | `rule:current-operations` | E32 +$86.3M; F32 +$541K |
| 2367 | San Jose, CA | city | 2019→2020 | spend: government_administration | $120.0M | $206.4M | $86.4M (+72%) | `rule:current-operations` | E29 +$83.9M; E25 +$2.5M |
| 2368 | Denver, CO | city | 2017→2018 | spend: parks_recreation | $268.4M | $354.8M | $86.4M (+32%) | `rule:capital-outlay` | F61 +$62.6M; E61 +$21.4M; G61 +$2.4M |
| 2369 | San Antonio, TX | city | 2013→2014 | spend: interest_on_debt | $31.8M | $118.1M | $86.3M (+272%) | `rule:interest-paid` | I89 +$86.3M |
| 2370 | South Carolina | state | 2016→2017 | rev: local_aid | $276.9M | $363.2M | $86.3M (+31%) | `rule:state-local-aid` | D46 +$76.7M; D21 +$14.8M; D89 -$2.9M |
| 2371 | Jacksonville, FL | city | 2022→2023 | rev: state_aid | $288.1M | $202.0M | -$86.1M (-30%) | `rule:state-local-aid` | C89 -$86.1M |
| 2372 | North Dakota | state | 2023→2024 | spend: interest_on_debt | $221.7M | $307.8M | $86.1M (+39%) | `rule:interest-paid` | I89 +$86.1M |
| 2373 | Utah | state | 2022→2023 | spend: natural_resources | $303.2M | $389.2M | $86.1M (+28%) | `rule:current-operations` | E59 +$90.7M; F59 -$4.6M |
| 2374 | South Dakota | state+local | 2022→2023 | spend: sewerage_solid_waste | $208.3M | $294.4M | $86.1M (+41%) | `rule:capital-outlay` | F80 +$60.3M; E81 +$9.5M; F81 +$8.2M |
| 2375 | Milwaukee, WI | city | 2015→2016 | spend: other | $213.5M | $127.7M | -$85.8M (-40%) | `rule:current-operations` | E89 -$71.5M; F89 -$6.5M; F52 -$5.0M |
| 2376 | San Francisco, CA | city | 2018→2019 | spend: highways | $168.3M | $254.1M | $85.8M (+51%) | `rule:current-operations` | E44 +$81.5M; M44 +$8.6M; F44 -$4.3M |
| 2377 | Memphis, TN | city | 2014→2015 | spend: interest_on_debt | $181.6M | $95.9M | -$85.7M (-47%) | `rule:interest-paid` | I89 -$85.7M |
| 2378 | West Virginia | state | 2020→2021 | spend: health | $332.1M | $417.7M | $85.7M (+26%) | `rule:current-operations` | E32 +$46.4M; M32 +$35.4M; G32 +$2.6M |
| 2379 | Phoenix, AZ | city | 2023→2024 | spend: housing_community_development | $283.9M | $369.5M | $85.6M (+30%) | `rule:current-operations` | E50 +$98.4M; F50 -$12.8M |
| 2380 | Columbus, OH | city | 2018→2019 | rev: other_revenue | $150.8M | $236.3M | $85.5M (+57%) | `rule:misc-revenue` | U99 +$65.3M; U20 +$15.6M; U30 +$7.7M |
| 2381 | Hawaii | state+local | 2013→2014 | spend: interest_on_debt | $295.0M | $380.4M | $85.4M (+29%) | `rule:interest-paid` | I89 +$85.4M |
| 2382 | Anchorage, AK | city | 2020→2021 | rev: federal_aid | $31.6M | $117.0M | $85.4M (+270%) | `rule:federal-relief-2020-2024` | B89 +$115.2M; B21 -$16.6M; B94 -$7.5M |
| 2383 | Arizona | state | 2015→2016 | rev: local_aid | $111.9M | $197.1M | $85.3M (+76%) | `rule:state-local-aid` | D79 +$81.4M; D89 +$16.3M; D46 -$13.8M |
| 2384 | Tennessee | state | 2021→2022 | spend: police | $251.6M | $336.5M | $84.9M (+34%) | `rule:current-operations` | E62 +$56.4M; F62 +$35.5M; G62 -$6.9M |
| 2385 | Minneapolis, MN | city | 2019→2020 | spend: highways | $71.1M | $155.9M | $84.8M (+119%) | `rule:capital-outlay` | F44 +$96.6M; E44 -$16.0M; M44 +$4.2M |
| 2386 | New York | state | 2018→2019 | spend: sewerage_solid_waste | $320.8M | $405.4M | $84.6M (+26%) | `rule:current-operations` | M80 +$69.8M; M81 +$7.2M; E81 +$6.2M |
| 2387 | New Jersey | state | 2016→2017 | spend: sewerage_solid_waste | $142.9M | $58.3M | -$84.6M (-59%) | `rule:current-operations` | E80 -$52.1M; M80 -$15.7M; M81 -$8.8M |
| 2388 | North Dakota | state+local | 2019→2020 | spend: natural_resources | $300.8M | $385.4M | $84.6M (+28%) | `rule:capital-outlay` | F59 +$65.2M; E59 +$16.0M; G59 +$3.4M |
| 2389 | Oklahoma | state | 2018→2019 | spend: interest_on_debt | $322.8M | $238.3M | -$84.5M (-26%) | `rule:interest-paid` | I89 -$84.5M |
| 2390 | Washington | state | 2014→2015 | spend: parks_recreation | $227.0M | $311.6M | $84.5M (+37%) | `rule:current-operations` | M61 +$67.3M; F61 +$9.8M; G61 +$4.4M |
| 2391 | San Jose, CA | city | 2019→2020 | rev: sales_tax | $187.8M | $272.1M | $84.2M (+45%) | `rule:taxes` | T09 +$84.2M |
| 2392 | Utah | state | 2021→2022 | spend: housing_community_development | $204.6M | $120.5M | -$84.2M (-41%) | `rule:pandemic-programs` | E50 -$84.0M; G50 -$233K; F50 +$101K |
| 2393 | San Diego, CA | city | 2021→2022 | spend: interest_on_debt | $226.6M | $142.4M | -$84.2M (-37%) | `rule:interest-paid` | I89 -$84.2M |
| 2394 | Kansas City, MO | city | 2021→2022 | rev: sales_tax | $273.4M | $357.5M | $84.1M (+31%) | `rule:taxes` | T09 +$84.1M |
| 2395 | Portland, OR | city | 2020→2021 | spend: housing_community_development | $130.2M | $214.1M | $84.0M (+65%) | `rule:current-operations` | E50 +$102.4M; F50 -$11.7M; G50 -$6.7M |
| 2396 | Baltimore, MD | city | 2023→2024 | rev: federal_aid | $247.8M | $331.7M | $83.9M (+34%) | `rule:federal-relief-2020-2024` | B89 +$83.9M |
| 2397 | Fargo, ND | city | 2022→2023 | REVENUE TOTAL | $328.7M | $412.5M | $83.8M (+25%) | `rule:unexplained` | C89 +$24.0M; B89 +$17.8M; U99 +$11.1M |
| 2398 | Missouri | state | 2019→2020 | spend: natural_resources | $314.4M | $398.1M | $83.8M (+27%) | `rule:current-operations` | E59 +$63.4M; F59 +$16.6M; M59 +$3.1M |
| 2399 | Denver, CO | city | 2015→2016 | spend: parks_recreation | $156.7M | $240.5M | $83.8M (+53%) | `rule:current-operations` | E61 +$72.2M; F61 +$7.8M; G61 +$3.7M |
| 2400 | Newark, NJ | city | 2018→2019 | rev: state_aid | $201.4M | $117.6M | -$83.7M (-42%) | `rule:state-local-aid` | C92 -$71.4M; C89 -$10.4M; C79 +$3.7M |
| 2401 | Connecticut | state | 2012→2013 | spend: police | $259.2M | $342.9M | $83.7M (+32%) | `rule:current-operations` | M62 +$83.0M; G62 +$6.2M; E62 -$5.5M |
| 2402 | San Jose, CA | city | 2019→2020 | spend: other | $300.4M | $216.7M | -$83.7M (-28%) | `rule:capital-outlay` | F01 -$77.6M; M94 -$7.8M; E60 +$6.4M |
| 2403 | San Antonio, TX | city | 2020→2021 | rev: federal_aid | $69.7M | $153.3M | $83.6M (+120%) | `rule:federal-relief-2020-2024` | B89 +$140.5M; B21 -$23.9M; B50 -$21.8M |
| 2404 | Arizona | state | 2020→2021 | rev: local_aid | $251.4M | $334.9M | $83.5M (+33%) | `rule:state-local-aid` | D79 +$52.1M; D89 +$27.2M; D46 +$3.5M |
| 2405 | Memphis, TN | city | 2013→2014 | spend: interest_on_debt | $98.1M | $181.6M | $83.5M (+85%) | `finding:memphis-schools` | I89 +$83.5M |
| 2406 | Nashville, TN | city | 2017→2018 | spend: government_administration | $222.4M | $305.8M | $83.5M (+38%) | `rule:capital-outlay` | G25 +$41.0M; F25 +$13.7M; E23 +$11.8M |
| 2407 | Atlanta, GA | city | 2021→2022 | rev: federal_aid | $177.4M | $94.1M | -$83.3M (-47%) | `rule:federal-relief-2020-2024` | B89 -$74.3M; B50 -$9.0M |
| 2408 | Dallas, TX | city | 2020→2021 | spend: fire | $303.6M | $386.7M | $83.2M (+27%) | `rule:current-operations` | E24 +$72.4M; F24 +$23.1M; G24 -$12.4M |
| 2409 | New Mexico | state | 2023→2024 | spend: natural_resources | $310.0M | $393.1M | $83.1M (+27%) | `rule:current-operations` | E59 +$49.1M; M59 +$30.0M; F59 +$3.9M |
| 2410 | Mississippi | state | 2023→2024 | spend: housing_community_development | $134.1M | $51.1M | -$83.0M (-62%) | `rule:pandemic-programs` | E50 -$83.0M |
| 2411 | Anchorage, AK | city | 2021→2022 | spend: other | $250.7M | $167.7M | -$83.0M (-33%) | `rule:capital-outlay` | F87 -$36.0M; E89 -$32.8M; F89 -$11.3M |
| 2412 | North Dakota | state+local | 2015→2016 | rev: corporate_income_tax | $186.0M | $103.1M | -$83.0M (-45%) | `rule:income-taxes` | T41 -$83.0M |
| 2413 | North Dakota | state | 2015→2016 | rev: corporate_income_tax | $186.0M | $103.1M | -$83.0M (-45%) | `rule:income-taxes` | T41 -$83.0M |
| 2414 | Washington | state | 2013→2014 | spend: housing_community_development | $73.9M | $156.8M | $82.9M (+112%) | `rule:capital-outlay` | F50 +$84.6M; E50 -$1.8M |
| 2415 | Indianapolis, IN | city | 2014→2015 | spend: other | $238.8M | $321.5M | $82.8M (+35%) | `rule:current-operations` | E89 +$56.1M; E60 +$7.3M; G89 +$7.2M |
| 2416 | Billings, MT | city | 2023→2024 | DEBT | $178.0M | $260.7M | $82.7M (+46%) | `rule:borrowing` | 49U +$82.7M |
| 2417 | Nebraska | state | 2015→2016 | spend: hospitals | $266.4M | $183.7M | -$82.7M (-31%) | `rule:current-operations` | E36 -$84.9M; M36 +$2.6M; G36 -$341K |
| 2418 | Jacksonville, FL | city | 2014→2015 | rev: other_revenue | $227.8M | $310.4M | $82.7M (+36%) | `rule:misc-revenue` | U99 +$154.1M; U20 -$78.7M; U01 +$2.4M |
| 2419 | Columbus, OH | city | 2015→2016 | spend: other | $138.7M | $221.3M | $82.6M (+60%) | `rule:current-operations` | E89 +$50.1M; F89 +$21.3M; G89 +$10.2M |
| 2420 | Fargo, ND | city | 2020→2021 | REVENUE TOTAL | $326.5M | $409.1M | $82.6M (+25%) | `rule:state-local-aid` | C89 +$109.1M; B89 +$27.5M; C42 -$23.6M |
| 2421 | Utah | state | 2020→2021 | spend: housing_community_development | $122.1M | $204.6M | $82.5M (+68%) | `rule:current-operations` | E50 +$82.7M; G50 -$123K |
| 2422 | Nashville, TN | city | 2020→2021 | rev: charges_fees | $319.2M | $401.7M | $82.5M (+26%) | `rule:charges` | A50 +$55.0M; A80 +$19.8M; A36 +$16.5M |
| 2423 | Detroit, MI | city | 2023→2024 | spend: government_administration | $213.1M | $295.5M | $82.4M (+39%) | `rule:current-operations` | E23 +$75.9M; E29 +$5.6M; E25 +$831K |
| 2424 | Montana | state+local | 2020→2021 | rev: corporate_income_tax | $186.3M | $268.4M | $82.1M (+44%) | `rule:income-taxes` | T41 +$82.1M |
| 2425 | Montana | state | 2020→2021 | rev: corporate_income_tax | $186.3M | $268.4M | $82.1M (+44%) | `rule:income-taxes` | T41 +$82.1M |
| 2426 | Louisiana | state+local | 2015→2016 | rev: corporate_income_tax | $253.7M | $171.6M | -$82.1M (-32%) | `rule:income-taxes` | T41 -$82.1M |
| 2427 | Louisiana | state | 2015→2016 | rev: corporate_income_tax | $253.7M | $171.6M | -$82.1M (-32%) | `rule:income-taxes` | T41 -$82.1M |
| 2428 | San Diego, CA | city | 2012→2013 | rev: other_revenue | $307.7M | $389.8M | $82.0M (+27%) | `rule:misc-revenue` | U99 +$69.8M; U50 +$56.4M; U30 -$30.6M |
| 2429 | Nebraska | state+local | 2018→2019 | spend: housing_community_development | $199.3M | $281.0M | $81.7M (+41%) | `rule:current-operations` | E50 +$58.8M; F50 +$25.2M; G50 -$2.4M |
| 2430 | Honolulu, HI | city | 2018→2019 | rev: other_revenue | $177.5M | $259.1M | $81.6M (+46%) | `rule:misc-revenue` | U99 +$46.0M; U20 +$37.2M; U01 -$2.6M |
| 2431 | Indianapolis, IN | city | 2015→2016 | spend: other | $321.5M | $239.9M | -$81.6M (-25%) | `rule:capital-outlay` | G89 -$32.9M; G01 -$28.7M; E89 -$20.5M |
| 2432 | Seattle, WA | city | 2011→2012 | rev: other_revenue | $190.7M | $109.4M | -$81.3M (-43%) | `rule:misc-revenue` | U11 -$39.2M; U30 -$31.9M; U99 -$15.9M |
| 2433 | Milwaukee, WI | city | 2011→2012 | rev: local_aid | $138.1M | $56.8M | -$81.3M (-59%) | `rule:state-local-aid` | D89 -$82.2M; D46 +$960K |
| 2434 | Bridgeport, CT | city | 2017→2018 | spend: other | $130.5M | $49.3M | -$81.2M (-62%) | `rule:capital-outlay` | F89 -$76.5M; E89 -$9.5M; E60 +$2.3M |
| 2435 | Phoenix, AZ | city | 2020→2021 | spend: highways | $136.9M | $218.0M | $81.1M (+59%) | `rule:capital-outlay` | G44 +$77.4M; F44 +$5.7M; E44 -$2.0M |
| 2436 | Missouri | state | 2019→2020 | rev: local_aid | $219.1M | $300.1M | $81.1M (+37%) | `rule:state-local-aid` | D79 +$79.6M; D46 +$8.4M; D89 -$5.7M |
| 2437 | Idaho | state | 2023→2024 | spend: interest_on_debt | $91.9M | $173.0M | $81.0M (+88%) | `rule:interest-paid` | I89 +$81.0M |
| 2438 | Los Angeles, CA | city | 2017→2018 | spend: public_welfare | $0K | $80.7M | $80.7M (new) | `rule:medicaid-welfare` | M79 +$80.7M |
| 2439 | Los Angeles, CA | city | 2019→2020 | spend: public_welfare | $80.7M | $0K | -$80.7M (-100%) | `rule:medicaid-welfare` | M79 -$80.7M |
| 2440 | New Orleans, LA | city | 2013→2014 | spend: corrections | $165.8M | $85.1M | -$80.7M (-49%) | `rule:capital-outlay` | F04 -$63.5M; E04 -$17.0M; G04 -$183K |
| 2441 | Tennessee | state+local | 2012→2013 | rev: individual_income_tax | $182.3M | $262.8M | $80.6M (+44%) | `rule:income-taxes` | T40 +$80.6M |
| 2442 | Tennessee | state | 2012→2013 | rev: individual_income_tax | $182.3M | $262.8M | $80.6M (+44%) | `rule:income-taxes` | T40 +$80.6M |
| 2443 | Connecticut | state | 2016→2017 | rev: local_aid | $44.8M | $125.3M | $80.6M (+180%) | `rule:state-local-aid` | D89 +$80.4M; D21 +$156K |
| 2444 | Minneapolis, MN | city | 2022→2023 | spend: police | $180.0M | $260.4M | $80.4M (+45%) | `finding:minneapolis-2023` | E62 +$84.0M; F62 -$3.6M |
| 2445 | Delaware | state+local | 2023→2024 | spend: housing_community_development | $289.9M | $209.6M | -$80.4M (-28%) | `rule:pandemic-programs` | E50 -$78.0M; F50 -$2.4M |
| 2446 | Vermont | state+local | 2020→2021 | spend: housing_community_development | $153.5M | $233.8M | $80.3M (+52%) | `rule:current-operations` | E50 +$80.4M; F50 -$166K; G50 +$67K |
| 2447 | Georgia | state | 2023→2024 | spend: parks_recreation | $209.6M | $289.9M | $80.3M (+38%) | `rule:capital-outlay` | F61 +$42.5M; E61 +$37.8M |
| 2448 | Denver, CO | city | 2014→2015 | rev: state_aid | $212.0M | $131.7M | -$80.3M (-38%) | `rule:state-local-aid` | C89 -$62.5M; C30 -$31.6M; C50 +$9.6M |
| 2449 | Sacramento, CA | city | 2015→2016 | rev: other_revenue | $98.4M | $178.6M | $80.2M (+82%) | `rule:misc-revenue` | U99 +$87.1M; U11 -$12.6M; U20 +$4.3M |
| 2450 | Indiana | state | 2021→2022 | spend: police | $294.6M | $374.8M | $80.2M (+27%) | `rule:current-operations` | E62 +$67.8M; F62 +$10.6M; M62 +$9.4M |
| 2451 | South Carolina | state+local | 2021→2022 | spend: natural_resources | $271.3M | $351.3M | $80.1M (+30%) | `rule:current-operations` | F59 +$51.0M; E59 +$40.8M; G59 -$11.7M |
| 2452 | Idaho | state+local | 2021→2022 | spend: natural_resources | $317.9M | $398.0M | $80.0M (+25%) | `rule:current-operations` | E59 +$80.9M; G59 -$12.6M; F59 +$11.8M |
| 2453 | Phoenix, AZ | city | 2016→2017 | spend: housing_community_development | $144.9M | $224.7M | $79.8M (+55%) | `rule:current-operations` | E50 +$79.9M; G50 -$841K; F50 +$768K |
| 2454 | Indianapolis, IN | city | 2021→2022 | spend: health | $225.7M | $305.2M | $79.5M (+35%) | `rule:census-imputed` | E32 +$59.0M (imputed); F32 +$20.5M (imputed) |
| 2455 | South Carolina | state | 2021→2022 | spend: natural_resources | $238.4M | $317.9M | $79.5M (+33%) | `rule:current-operations` | F59 +$44.7M; E59 +$43.6M; G59 -$9.0M |
| 2456 | New Orleans, LA | city | 2019→2020 | spend: police | $90.6M | $170.0M | $79.4M (+88%) | `rule:current-operations` | E62 +$79.4M |
| 2457 | Montana | state+local | 2012→2013 | spend: natural_resources | $275.1M | $354.5M | $79.4M (+29%) | `rule:current-operations` | E59 +$70.1M; G59 +$9.5M; F59 -$228K |
| 2458 | Montana | state | 2012→2013 | spend: natural_resources | $228.5M | $307.8M | $79.3M (+35%) | `rule:current-operations` | E59 +$72.0M; G59 +$7.8M; M59 -$673K |
| 2459 | Detroit, MI | city | 2014→2015 | spend: highways | $88.5M | $167.5M | $79.0M (+89%) | `rule:capital-outlay` | F44 +$69.0M; E44 +$11.8M; G44 -$1.8M |
| 2460 | Albuquerque, NM | city | 2022→2023 | rev: federal_aid | $156.9M | $77.9M | -$79.0M (-50%) | `rule:federal-relief-2020-2024` | B89 -$79.0M |
| 2461 | Philadelphia, PA | city | 2022→2023 | spend: natural_resources | $79.0M | $0K | -$79.0M (-100%) | `rule:current-operations` | E59 -$79.0M |
| 2462 | Delaware | state+local | 2021→2022 | spend: housing_community_development | $197.3M | $276.2M | $78.9M (+40%) | `rule:pandemic-programs` | E50 +$80.1M; G50 -$3.5M; F50 +$2.3M |
| 2463 | Jacksonville, FL | city | 2020→2021 | rev: sales_tax | $188.6M | $267.4M | $78.9M (+42%) | `rule:taxes` | T09 +$78.9M |
| 2464 | Massachusetts | state | 2021→2022 | spend: parks_recreation | $153.6M | $232.3M | $78.8M (+51%) | `rule:current-operations` | E61 +$39.4M; M61 +$39.1M; F61 +$1.5M |
| 2465 | Charlotte, NC | city | 2016→2017 | rev: state_aid | $156.3M | $235.0M | $78.7M (+50%) | `rule:state-local-aid` | C94 +$72.7M; C50 +$8.7M; C46 -$2.7M |
| 2466 | Minnesota | state | 2015→2016 | rev: local_aid | $211.5M | $290.1M | $78.6M (+37%) | `rule:state-local-aid` | D79 +$76.6M; D21 +$1.6M; D89 -$1.2M |
| 2467 | Philadelphia, PA | city | 2018→2019 | spend: k12_education | $134.7M | $213.3M | $78.5M (+58%) | `rule:current-operations` | M12 +$78.5M |
| 2468 | New Orleans, LA | city | 2018→2019 | spend: sewerage_solid_waste | $166.8M | $245.2M | $78.4M (+47%) | `rule:capital-outlay` | F80 +$77.3M; E81 +$1.9M; E80 -$834K |
| 2469 | Omaha, NE | city | 2015→2016 | spend: sewerage_solid_waste | $135.2M | $56.8M | -$78.4M (-58%) | `rule:capital-outlay` | F80 -$76.4M; E80 -$1.7M; G80 -$1.4M |
| 2470 | Denver, CO | city | 2020→2021 | rev: other_taxes | $272.8M | $351.1M | $78.3M (+29%) | `rule:taxes` | T19 +$48.6M; T11 +$10.9M; T15 +$7.0M |
| 2471 | Tucson, AZ | city | 2015→2016 | rev: federal_aid | $184.5M | $106.2M | -$78.2M (-42%) | `rule:census-imputed` | B94 -$63.0M (imputed); B50 -$11.1M (imputed); B89 -$5.2M (imputed) |
| 2472 | Louisville, KY | city | 2023→2024 | rev: local_aid | $37.1M | $115.3M | $78.2M (+211%) | `rule:state-local-aid` | D89 +$78.2M |
| 2473 | Vermont | state | 2020→2021 | spend: housing_community_development | $103.5M | $181.6M | $78.2M (+76%) | `rule:current-operations` | E50 +$76.4M; M50 +$1.8M; G50 -$71K |
| 2474 | El Paso, TX | city | 2022→2023 | spend: sewerage_solid_waste | $185.2M | $263.3M | $78.1M (+42%) | `rule:capital-outlay` | F80 +$59.9M; E81 +$8.6M; E80 +$6.8M |
| 2475 | Denver, CO | city | 2011→2012 | spend: highways | $257.1M | $179.1M | -$78.0M (-30%) | `rule:current-operations` | E44 -$59.1M; F44 -$19.2M; G44 +$296K |
| 2476 | Salt Lake City, UT | city | 2021→2022 | spend: interest_on_debt | $66.9M | $144.9M | $78.0M (+117%) | `rule:interest-paid` | I89 +$78.0M |
| 2477 | Oklahoma | state | 2021→2022 | spend: hospitals | $281.9M | $359.7M | $77.7M (+28%) | `rule:current-operations` | E36 +$73.4M; M36 +$4.5M; G36 -$2.1M |
| 2478 | Honolulu, HI | city | 2021→2022 | rev: other_revenue | $203.6M | $281.3M | $77.7M (+38%) | `rule:misc-revenue` | U99 +$87.4M; U20 -$9.0M; U50 -$1.1M |
| 2479 | Denver, CO | city | 2019→2020 | spend: housing_community_development | $166.0M | $243.7M | $77.6M (+47%) | `rule:current-operations` | E50 +$65.1M; M50 +$8.3M; F50 +$4.1M |
| 2480 | Nashville, TN | city | 2020→2021 | spend: parks_recreation | $134.9M | $57.5M | -$77.4M (-57%) | `rule:current-operations` | E61 -$57.8M; F61 -$15.7M; G61 -$3.8M |
| 2481 | Detroit, MI | city | 2018→2019 | rev: individual_income_tax | $299.3M | $376.7M | $77.3M (+26%) | `rule:income-taxes` | T40 +$77.3M |
| 2482 | North Carolina | state | 2021→2022 | spend: housing_community_development | $301.8M | $379.1M | $77.3M (+26%) | `rule:current-operations` | E50 +$77.0M; M50 +$244K; G50 -$24K |
| 2483 | New Orleans, LA | city | 2017→2018 | rev: state_aid | $64.4M | $141.7M | $77.2M (+120%) | `rule:state-local-aid` | C89 +$75.4M; C42 +$1.5M; C46 +$347K |
| 2484 | Tucson, AZ | city | 2021→2022 | spend: highways | $126.1M | $49.1M | -$77.0M (-61%) | `rule:census-imputed` | G44 -$44.3M (imputed); E44 -$16.9M (imputed); F44 -$15.8M (imputed) |
| 2485 | Maine | state | 2021→2022 | spend: natural_resources | $151.2M | $228.3M | $77.0M (+51%) | `rule:current-operations` | E59 +$65.1M; F59 +$10.7M; M59 +$4.3M |
| 2486 | Salt Lake City, UT | city | 2018→2019 | rev: other_revenue | $49.0M | $126.0M | $77.0M (+157%) | `rule:misc-revenue` | U99 +$57.3M; U20 +$19.7M; U50 -$1.1M |
| 2487 | New Jersey | state | 2012→2013 | spend: parks_recreation | $270.9M | $193.9M | -$77.0M (-28%) | `rule:current-operations` | E61 -$84.1M; G61 +$5.6M; M61 +$1.4M |
| 2488 | Oklahoma | state+local | 2017→2018 | rev: corporate_income_tax | $157.9M | $234.8M | $76.9M (+49%) | `rule:income-taxes` | T41 +$76.9M |
| 2489 | Oklahoma | state | 2017→2018 | rev: corporate_income_tax | $157.9M | $234.8M | $76.9M (+49%) | `rule:income-taxes` | T41 +$76.9M |
| 2490 | Hawaii | state+local | 2016→2017 | rev: corporate_income_tax | $108.2M | $184.8M | $76.7M (+71%) | `rule:income-taxes` | T41 +$76.7M |
| 2491 | Hawaii | state | 2016→2017 | rev: corporate_income_tax | $108.2M | $184.8M | $76.7M (+71%) | `rule:income-taxes` | T41 +$76.7M |
| 2492 | Charlotte, NC | city | 2021→2022 | rev: state_aid | $139.0M | $62.4M | -$76.6M (-55%) | `rule:state-local-aid` | C30 -$62.5M; C46 -$23.4M; C89 +$18.7M |
| 2493 | Utah | state | 2012→2013 | spend: housing_community_development | $13.2M | $89.6M | $76.4M (+580%) | `rule:current-operations` | E50 +$76.4M; G50 +$93K |
| 2494 | Milwaukee, WI | city | 2019→2020 | rev: federal_aid | $47.9M | $124.3M | $76.4M (+160%) | `rule:federal-relief-2020-2024` | B89 +$80.7M; B50 -$5.6M; B30 +$1.7M |
| 2495 | Florida | state | 2013→2014 | spend: sewerage_solid_waste | $283.2M | $206.8M | -$76.3M (-27%) | `rule:current-operations` | E81 -$47.9M; M80 -$20.6M; F81 -$4.8M |
| 2496 | Indianapolis, IN | city | 2017→2018 | spend: highways | $152.5M | $228.9M | $76.3M (+50%) | `rule:capital-outlay` | F44 +$71.6M; E44 +$4.7M |
| 2497 | Dallas, TX | city | 2021→2022 | spend: highways | $233.7M | $310.0M | $76.3M (+33%) | `rule:capital-outlay` | F44 +$39.8M; E44 +$36.5M |
| 2498 | Alaska | state | 2019→2020 | spend: health | $232.9M | $309.2M | $76.3M (+33%) | `rule:current-operations` | M32 +$58.8M; E32 +$20.9M; G32 -$3.4M |
| 2499 | Salt Lake City, UT | city | 2020→2021 | rev: federal_aid | $19.2M | $95.5M | $76.3M (+397%) | `rule:federal-relief-2020-2024` | B89 +$41.7M; B50 +$25.9M; B42 +$8.7M |
| 2500 | Las Vegas, NV | city | 2012→2013 | rev: charges_fees | $212.5M | $136.3M | -$76.2M (-36%) | `rule:charges` | A81 -$79.7M; A89 +$5.2M; A61 -$4.6M |
| 2501 | Mesa, AZ | city | 2023→2024 | spend: police | $224.4M | $300.4M | $76.0M (+34%) | `rule:current-operations` | E62 +$44.9M; F62 +$31.0M |
| 2502 | North Carolina | state | 2023→2024 | spend: sewerage_solid_waste | $32.5M | $108.4M | $76.0M (+234%) | `rule:current-operations` | M80 +$78.5M; E80 -$3.9M; E81 +$1.4M |
| 2503 | San Jose, CA | city | 2023→2024 | spend: housing_community_development | $207.8M | $283.7M | $75.9M (+37%) | `rule:current-operations` | E50 +$74.6M; F50 +$1.4M |
| 2504 | Manchester, NH | city | 2018→2019 | rev: property_tax | $196.6M | $120.7M | -$75.9M (-39%) | `rule:taxes` | T01 -$75.9M |
| 2505 | Michigan | state | 2022→2023 | spend: parks_recreation | $196.3M | $272.1M | $75.8M (+39%) | `rule:current-operations` | E61 +$42.7M; F61 +$28.3M; M61 +$4.9M |
| 2506 | Missouri | state | 2012→2013 | rev: corporate_income_tax | $301.7M | $377.3M | $75.6M (+25%) | `rule:income-taxes` | T41 +$75.6M |
| 2507 | Louisville, KY | city | 2022→2023 | spend: other | $301.2M | $376.8M | $75.5M (+25%) | `rule:pandemic-programs` | M89 +$51.4M; F89 +$42.0M; F01 -$18.4M |
| 2508 | Newark, NJ | city | 2017→2018 | rev: state_aid | $125.8M | $201.4M | $75.5M (+60%) | `rule:state-local-aid` | C92 +$71.4M; C89 +$3.5M; C46 +$1.4M |
| 2509 | Kansas | state | 2015→2016 | spend: health | $115.2M | $190.6M | $75.5M (+66%) | `rule:current-operations` | E32 +$70.3M; M32 +$3.3M; G32 +$2.2M |
| 2510 | Chicago, IL | city | 2021→2022 | rev: local_aid | $85.8M | $10.4M | -$75.4M (-88%) | `rule:state-local-aid` | D89 -$75.4M |
| 2511 | Phoenix, AZ | city | 2021→2022 | spend: highways | $218.0M | $142.7M | -$75.4M (-35%) | `rule:capital-outlay` | G44 -$77.4M; E44 +$3.9M; F44 -$1.9M |
| 2512 | Wichita, KS | city | 2017→2018 | spend: other | $117.1M | $41.9M | -$75.2M (-64%) | `rule:census-imputed` | E89 -$30.6M (imputed); F01 -$20.7M (imputed); F89 -$17.5M (imputed) |
| 2513 | Detroit, MI | city | 2015→2016 | rev: other_revenue | $171.1M | $96.1M | -$75.0M (-44%) | `rule:misc-revenue` | U99 -$76.3M; U20 +$14.5M; U11 -$13.0M |
| 2514 | Charlotte, NC | city | 2012→2013 | rev: state_aid | $109.5M | $184.4M | $74.9M (+68%) | `rule:state-local-aid` | C89 +$47.0M; C94 +$35.4M; C80 -$8.3M |
| 2515 | Phoenix, AZ | city | 2019→2020 | rev: federal_aid | $183.7M | $258.5M | $74.8M (+41%) | `rule:federal-relief-2020-2024` | B89 +$40.5M; B21 +$22.5M; B50 +$13.1M |
| 2516 | Nevada | state | 2016→2017 | spend: health | $250.9M | $325.7M | $74.8M (+30%) | `rule:current-operations` | E32 +$62.6M; M32 +$12.0M; G32 +$196K |
| 2517 | Sacramento, CA | city | 2021→2022 | rev: other_revenue | $183.3M | $108.6M | -$74.8M (-41%) | `rule:misc-revenue` | U50 -$58.0M; U99 -$23.2M; U40 +$7.3M |
| 2518 | San Antonio, TX | city | 2015→2016 | rev: local_aid | $93.4M | $168.1M | $74.7M (+80%) | `rule:state-local-aid` | D89 +$73.5M; D21 +$1.3M; D46 -$52K |
| 2519 | Boston, MA | city | 2012→2013 | spend: highways | $51.6M | $126.3M | $74.7M (+145%) | `rule:current-operations` | E44 +$41.8M; F44 +$29.9M; G44 +$3.1M |
| 2520 | Nashville, TN | city | 2015→2016 | spend: parks_recreation | $222.4M | $147.8M | -$74.6M (-34%) | `rule:capital-outlay` | F61 -$85.7M; G61 +$16.5M; E61 -$5.4M |
| 2521 | Denver, CO | city | 2016→2017 | spend: highways | $147.4M | $72.8M | -$74.6M (-51%) | `rule:capital-outlay` | F44 -$76.0M; E44 +$1.4M (imputed) |
| 2522 | Memphis, TN | city | 2012→2013 | spend: housing_community_development | $144.9M | $70.4M | -$74.6M (-51%) | `rule:capital-outlay` | F50 -$65.6M; E50 -$9.0M; G50 -$23K |
| 2523 | Kentucky | state | 2022→2023 | spend: parks_recreation | $156.8M | $231.4M | $74.5M (+48%) | `rule:current-operations` | M61 +$47.9M; E61 +$26.1M; F61 +$562K |
| 2524 | Maine | state+local | 2021→2022 | spend: natural_resources | $156.8M | $231.2M | $74.4M (+47%) | `rule:current-operations` | E59 +$67.4M; F59 +$10.1M; G59 -$3.1M |
| 2525 | Charlotte, NC | city | 2020→2021 | spend: housing_community_development | $166.8M | $241.2M | $74.4M (+45%) | `rule:capital-outlay` | F50 +$42.5M; E50 +$32.0M; G50 -$99K |
| 2526 | Columbus, OH | city | 2012→2013 | rev: other_revenue | $74.8M | $149.1M | $74.4M (+99%) | `rule:misc-revenue` | U99 +$66.6M; U30 +$7.5M; U01 +$696K |
| 2527 | Colorado | state | 2015→2016 | spend: housing_community_development | $128.3M | $202.6M | $74.3M (+58%) | `rule:current-operations` | E50 +$56.7M; M50 +$17.6M; F50 +$29K |
| 2528 | Jacksonville, FL | city | 2012→2013 | rev: other_taxes | $230.9M | $305.1M | $74.2M (+32%) | `rule:taxes` | T15 +$48.5M; T28 +$31.0M; T19 -$7.6M |
| 2529 | North Dakota | state+local | 2020→2021 | rev: corporate_income_tax | $81.5M | $155.5M | $74.0M (+91%) | `rule:income-taxes` | T41 +$74.0M |
| 2530 | North Dakota | state | 2020→2021 | rev: corporate_income_tax | $81.5M | $155.5M | $74.0M (+91%) | `rule:income-taxes` | T41 +$74.0M |
| 2531 | Fresno, CA | city | 2019→2020 | rev: federal_aid | $48.1M | $121.9M | $73.8M (+153%) | `rule:federal-relief-2020-2024` | B94 +$67.8M; B89 +$9.9M; B01 -$4.7M |
| 2532 | North Dakota | state+local | 2021→2022 | rev: corporate_income_tax | $155.5M | $229.2M | $73.7M (+47%) | `rule:income-taxes` | T41 +$73.7M |
| 2533 | North Dakota | state | 2021→2022 | rev: corporate_income_tax | $155.5M | $229.2M | $73.7M (+47%) | `rule:income-taxes` | T41 +$73.7M |
| 2534 | Vermont | state+local | 2021→2022 | rev: corporate_income_tax | $166.8M | $240.4M | $73.6M (+44%) | `rule:income-taxes` | T41 +$73.6M |
| 2535 | Vermont | state | 2021→2022 | rev: corporate_income_tax | $166.8M | $240.4M | $73.6M (+44%) | `rule:income-taxes` | T41 +$73.6M |
| 2536 | Indianapolis, IN | city | 2014→2015 | rev: federal_aid | $38.8M | $112.4M | $73.5M (+189%) | `rule:federal-aid` | B89 +$39.6M; B94 +$27.6M; B01 +$6.6M |
| 2537 | Mississippi | state | 2015→2016 | rev: local_aid | $163.3M | $89.8M | -$73.5M (-45%) | `rule:state-local-aid` | D46 -$71.4M; D89 -$2.1M; D79 -$92K |
| 2538 | Baltimore, MD | city | 2014→2015 | rev: federal_aid | $217.5M | $144.1M | -$73.4M (-34%) | `rule:federal-aid` | B89 -$80.8M; B50 +$33.0M; B42 -$27.8M |
| 2539 | Tucson, AZ | city | 2023→2024 | rev: federal_aid | $174.3M | $247.4M | $73.1M (+42%) | `rule:federal-relief-2020-2024` | B89 +$73.1M |
| 2540 | Houston, TX | city | 2023→2024 | rev: local_aid | $214.5M | $287.6M | $73.1M (+34%) | `rule:state-local-aid` | D89 +$73.1M |
| 2541 | Sacramento, CA | city | 2022→2023 | spend: housing_community_development | $209.0M | $136.1M | -$72.9M (-35%) | `rule:capital-outlay` | F50 -$53.5M; E50 -$19.4M |
| 2542 | Massachusetts | state | 2022→2023 | spend: parks_recreation | $232.3M | $305.2M | $72.9M (+31%) | `rule:current-operations` | E61 +$75.6M; M61 -$4.7M; F61 +$2.0M |
| 2543 | Louisville, KY | city | 2021→2022 | rev: local_aid | $72.0M | $144.9M | $72.8M (+101%) | `rule:state-local-aid` | D89 +$132.7M; D94 -$49.9M; D21 -$6.0M |
| 2544 | Alaska | state+local | 2020→2021 | spend: housing_community_development | $238.9M | $311.6M | $72.7M (+30%) | `rule:current-operations` | E50 +$60.3M; F50 +$15.4M; G50 -$3.0M |
| 2545 | Bridgeport, CT | city | 2023→2024 | spend: police | $101.4M | $28.8M | -$72.7M (-72%) | `finding:bridgeport-2024-police` | E62 -$72.7M |
| 2546 | Minneapolis, MN | city | 2020→2021 | spend: interest_on_debt | $91.6M | $19.0M | -$72.7M (-79%) | `finding:minneapolis-conduit-debt` | I89 -$72.7M |
| 2547 | Vermont | state | 2021→2022 | spend: police | $168.6M | $96.0M | -$72.6M (-43%) | `rule:current-operations` | E62 -$60.9M; G62 -$9.0M; M62 -$7.0M |
| 2548 | San Jose, CA | city | 2022→2023 | rev: other_revenue | $130.1M | $202.6M | $72.6M (+56%) | `rule:misc-revenue` | U99 +$30.4M; U20 +$18.6M; U40 +$16.6M |
| 2549 | Salt Lake City, UT | city | 2014→2015 | rev: charges_fees | $240.7M | $313.2M | $72.5M (+30%) | `rule:charges` | A89 +$49.6M; A81 +$12.4M; A01 +$7.0M |
| 2550 | Charlotte, NC | city | 2023→2024 | rev: federal_aid | $222.3M | $294.8M | $72.5M (+33%) | `rule:federal-relief-2020-2024` | B89 +$72.5M |
| 2551 | West Virginia | state+local | 2015→2016 | rev: corporate_income_tax | $188.8M | $116.3M | -$72.5M (-38%) | `rule:income-taxes` | T41 -$72.5M |
| 2552 | West Virginia | state | 2015→2016 | rev: corporate_income_tax | $188.8M | $116.3M | -$72.5M (-38%) | `rule:income-taxes` | T41 -$72.5M |
| 2553 | Fresno, CA | city | 2022→2023 | spend: other | $185.3M | $257.7M | $72.4M (+39%) | `rule:current-operations` | E89 +$62.8M; E01 +$4.6M; E66 +$4.5M |
| 2554 | Arkansas | state+local | 2021→2022 | spend: parks_recreation | $273.7M | $346.1M | $72.4M (+26%) | `rule:current-operations` | F61 +$40.0M; E61 +$37.7M; G61 -$5.2M |
| 2555 | San Diego, CA | city | 2014→2015 | spend: highways | $155.5M | $227.9M | $72.3M (+47%) | `rule:current-operations` | E44 +$54.9M; F44 +$16.9M; L44 +$524K |
| 2556 | Jacksonville, FL | city | 2021→2022 | rev: federal_aid | $198.3M | $270.6M | $72.2M (+36%) | `rule:federal-relief-2020-2024` | B89 +$72.2M |
| 2557 | Nebraska | state+local | 2022→2023 | spend: housing_community_development | $237.4M | $309.7M | $72.2M (+30%) | `rule:capital-outlay` | F50 +$47.1M; E50 +$25.1M |
| 2558 | Minneapolis, MN | city | 2022→2023 | rev: other_revenue | $100.8M | $28.6M | -$72.2M (-72%) | `finding:minneapolis-2023` | U11 -$37.6M; U20 -$31.2M; U40 -$3.0M |
| 2559 | Indianapolis, IN | city | 2012→2013 | rev: federal_aid | $96.9M | $24.7M | -$72.2M (-74%) | `rule:federal-aid` | B89 -$30.1M; B50 -$24.4M; B46 -$10.0M |
| 2560 | Utah | state+local | 2012→2013 | rev: corporate_income_tax | $258.6M | $330.7M | $72.1M (+28%) | `rule:income-taxes` | T41 +$72.1M |
| 2561 | Utah | state | 2012→2013 | rev: corporate_income_tax | $258.6M | $330.7M | $72.1M (+28%) | `rule:income-taxes` | T41 +$72.1M |
| 2562 | Tucson, AZ | city | 2015→2016 | spend: housing_community_development | $133.4M | $61.3M | -$72.1M (-54%) | `rule:census-imputed` | E50 -$70.7M (imputed); F50 -$1.4M (imputed); G50 +$53K |
| 2563 | Virginia | state | 2012→2013 | spend: parks_recreation | $190.4M | $118.4M | -$72.0M (-38%) | `rule:current-operations` | M61 -$76.8M; E61 +$3.1M; G61 +$1.9M |
| 2564 | San Francisco, CA | city | 2013→2014 | spend: government_administration | $234.7M | $306.6M | $71.9M (+31%) | `rule:capital-outlay` | G25 +$34.0M; F29 +$21.6M; G31 +$15.3M |
| 2565 | El Paso, TX | city | 2022→2023 | spend: other | $237.8M | $309.7M | $71.9M (+30%) | `rule:current-operations` | E89 +$39.4M; F89 +$16.0M; F01 +$12.6M |
| 2566 | Boston, MA | city | 2021→2022 | rev: other_revenue | $285.1M | $213.2M | -$71.8M (-25%) | `rule:misc-revenue` | U99 -$32.2M; U50 -$23.2M; U40 -$19.1M |
| 2567 | Denver, CO | city | 2017→2018 | spend: sewerage_solid_waste | $161.3M | $233.0M | $71.7M (+44%) | `rule:capital-outlay` | F80 +$74.3M; G81 -$7.8M; E80 +$3.2M |
| 2568 | Milwaukee, WI | city | 2019→2020 | spend: other | $106.9M | $178.6M | $71.6M (+67%) | `rule:current-operations` | E89 +$65.8M; G89 +$16.4M; E52 -$6.2M |
| 2569 | Jacksonville, FL | city | 2021→2022 | rev: other_revenue | $95.4M | $167.0M | $71.6M (+75%) | `rule:misc-revenue` | U01 +$42.1M; U20 +$11.9M; U11 +$8.1M |
| 2570 | Wyoming | state | 2014→2015 | spend: government_administration | $282.4M | $354.0M | $71.6M (+25%) | `rule:capital-outlay` | F31 +$40.6M; E31 +$14.5M; E23 +$9.8M |
| 2571 | West Virginia | state+local | 2022→2023 | spend: parks_recreation | $248.3M | $319.9M | $71.6M (+29%) | `rule:current-operations` | E61 +$52.6M; F61 +$19.0M |
| 2572 | Columbus, OH | city | 2012→2013 | rev: federal_aid | $104.3M | $32.8M | -$71.5M (-69%) | `rule:federal-aid` | B89 -$62.4M; B50 -$5.2M; B42 -$3.6M |
| 2573 | Louisville, KY | city | 2018→2019 | spend: other | $277.5M | $206.1M | -$71.4M (-26%) | `rule:capital-outlay` | E89 -$23.0M; G60 -$21.2M; F89 -$14.4M |
| 2574 | New Jersey | state | 2013→2014 | spend: sewerage_solid_waste | $124.6M | $195.9M | $71.3M (+57%) | `rule:current-operations` | E80 +$78.5M; M80 -$9.0M; G81 +$1.7M |
| 2575 | Sacramento, CA | city | 2018→2019 | rev: other_revenue | $160.2M | $231.3M | $71.2M (+44%) | `rule:misc-revenue` | U20 +$35.4M; U40 +$33.2M; U50 +$6.8M |
| 2576 | Omaha, NE | city | 2022→2023 | spend: sewerage_solid_waste | $203.0M | $274.1M | $71.1M (+35%) | `rule:capital-outlay` | F80 +$60.1M; E81 +$6.6M; E80 +$4.4M |
| 2577 | New Mexico | state | 2015→2016 | rev: property_tax | $108.8M | $37.8M | -$71.0M (-65%) | `rule:taxes` | T01 -$71.0M |
| 2578 | District of Columbia | state+local | 2021→2022 | spend: higher_education | $167.9M | $238.9M | $71.0M (+42%) | `rule:current-operations` | J19 +$46.5M; E18 +$20.0M; F18 +$4.9M |
| 2579 | Fargo, ND | city | 2015→2016 | spend: other | $95.0M | $166.0M | $71.0M (+75%) | `rule:capital-outlay` | F89 +$31.6M; F01 +$16.4M; E89 +$12.1M |
| 2580 | District of Columbia | state+local | 2017→2018 | spend: parks_recreation | $262.1M | $333.1M | $70.9M (+27%) | `rule:capital-outlay` | F61 +$50.8M; E61 +$17.7M; G61 +$2.4M |
| 2581 | Detroit, MI | city | 2015→2016 | spend: parks_recreation | $127.6M | $198.5M | $70.9M (+56%) | `rule:capital-outlay` | F61 +$105.2M; G61 -$38.1M; E61 +$3.8M |
| 2582 | Fargo, ND | city | 2018→2019 | spend: natural_resources | $2.1M | $73.0M | $70.9M (+3444%) | `rule:capital-outlay` | F59 +$71.0M; G59 -$107K; E59 +$28K |
| 2583 | Denver, CO | city | 2019→2020 | spend: sewerage_solid_waste | $207.2M | $278.1M | $70.9M (+34%) | `rule:current-operations` | M80 +$76.7M; F80 -$19.9M; E80 +$10.7M |
| 2584 | Minneapolis, MN | city | 2013→2014 | spend: sewerage_solid_waste | $177.3M | $106.5M | -$70.9M (-40%) | `rule:current-operations` | M80 -$52.1M; F80 -$15.2M; E81 -$4.4M |
| 2585 | New Orleans, LA | city | 2015→2016 | spend: sewerage_solid_waste | $209.1M | $138.4M | -$70.7M (-34%) | `rule:capital-outlay` | F80 -$83.6M; E80 +$12.0M; E81 +$877K |
| 2586 | Phoenix, AZ | city | 2021→2022 | rev: other_taxes | $264.2M | $334.7M | $70.5M (+27%) | `rule:taxes` | T19 +$34.4M; T29 +$34.2M; T15 +$2.3M |
| 2587 | Michigan | state | 2023→2024 | rev: local_aid | $208.8M | $279.3M | $70.5M (+34%) | `rule:state-local-aid` | D42 +$49.2M; D79 +$15.4M; D21 +$3.9M |
| 2588 | Maryland | state | 2021→2022 | spend: parks_recreation | $148.1M | $218.6M | $70.5M (+48%) | `rule:current-operations` | M61 +$60.2M; F61 +$14.8M; E61 -$3.5M |
| 2589 | San Francisco, CA | city | 2021→2022 | spend: highways | $237.7M | $308.1M | $70.4M (+30%) | `rule:capital-outlay` | F44 +$91.2M; E44 -$20.8M |
| 2590 | Fargo, ND | city | 2013→2014 | SPENDING TOTAL | $179.2M | $249.6M | $70.4M (+39%) | `rule:capital-outlay` | F89 +$37.2M; F44 +$34.7M; E61 -$4.3M |
| 2591 | Kansas City, MO | city | 2023→2024 | spend: fire | $263.1M | $333.4M | $70.3M (+27%) | `rule:capital-outlay` | F24 +$43.4M; E24 +$26.9M |
| 2592 | Delaware | state | 2021→2022 | spend: housing_community_development | $126.4M | $196.6M | $70.2M (+55%) | `rule:pandemic-programs` | E50 +$70.4M; G50 -$712K; F50 +$494K |
| 2593 | Fresno, CA | city | 2022→2023 | rev: federal_aid | $137.2M | $207.4M | $70.1M (+51%) | `rule:federal-relief-2020-2024` | B89 +$70.1M |
| 2594 | Montana | state+local | 2016→2017 | spend: natural_resources | $261.2M | $331.3M | $70.1M (+27%) | `rule:current-operations` | E59 +$71.0M; G59 -$1.3M; F59 +$326K |
| 2595 | Wichita, KS | city | 2022→2023 | rev: state_aid | $84.5M | $154.6M | $70.1M (+83%) | `finding:wichita-federal-and-state-aid` | C89 +$70.1M |
| 2596 | Indianapolis, IN | city | 2017→2018 | spend: health | $119.8M | $189.7M | $69.9M (+58%) | `rule:capital-outlay` | F32 +$49.4M; E32 +$20.0M; G32 +$464K |
| 2597 | Montana | state | 2016→2017 | spend: health | $220.8M | $290.7M | $69.9M (+32%) | `rule:current-operations` | E32 +$75.0M; M32 -$3.1M; G32 -$2.2M |
| 2598 | Nashville, TN | city | 2012→2013 | spend: parks_recreation | $81.0M | $150.9M | $69.9M (+86%) | `rule:capital-outlay` | E61 +$32.8M; F61 +$26.5M; G61 +$10.6M |
| 2599 | Nevada | state | 2023→2024 | spend: housing_community_development | $196.3M | $126.4M | -$69.9M (-36%) | `rule:pandemic-programs` | M50 -$99.3M; E50 +$29.5M; F50 +$3K |
| 2600 | Honolulu, HI | city | 2019→2020 | rev: other_revenue | $259.1M | $328.9M | $69.8M (+27%) | `rule:misc-revenue` | U99 +$79.9M; U01 -$6.4M; U20 -$2.6M |
| 2601 | Louisville, KY | city | 2015→2016 | spend: other | $259.2M | $329.0M | $69.8M (+27%) | `rule:current-operations` | E89 +$112.6M; M89 -$42.7M; G89 +$10.9M |
| 2602 | Louisville, KY | city | 2022→2023 | spend: highways | $65.2M | $134.9M | $69.7M (+107%) | `finding:louisville-police-and-highways` | E44 +$67.3M; F44 +$2.5M |
| 2603 | Baltimore, MD | city | 2021→2022 | spend: interest_on_debt | $106.6M | $36.9M | -$69.7M (-65%) | `rule:interest-paid` | I89 -$69.7M |
| 2604 | Rhode Island | state+local | 2014→2015 | spend: sewerage_solid_waste | $248.6M | $318.3M | $69.7M (+28%) | `rule:capital-outlay` | G81 +$34.5M; F80 +$19.0M; E81 +$7.5M |
| 2605 | Alaska | state+local | 2020→2021 | rev: corporate_income_tax | $194.7M | $125.0M | -$69.7M (-36%) | `rule:income-taxes` | T41 -$69.7M |
| 2606 | Alaska | state | 2020→2021 | rev: corporate_income_tax | $194.7M | $125.0M | -$69.7M (-36%) | `rule:income-taxes` | T41 -$69.7M |
| 2607 | Delaware | state | 2023→2024 | spend: housing_community_development | $196.0M | $126.4M | -$69.7M (-36%) | `rule:pandemic-programs` | E50 -$69.9M; F50 +$213K |
| 2608 | Phoenix, AZ | city | 2013→2014 | rev: federal_aid | $245.5M | $315.1M | $69.6M (+28%) | `rule:federal-aid` | B94 +$95.0M; B50 -$16.1M; B46 -$5.3M |
| 2609 | Charlotte, NC | city | 2021→2022 | spend: housing_community_development | $241.2M | $171.5M | -$69.6M (-29%) | `rule:capital-outlay` | F50 -$63.4M; E50 -$6.1M; G50 -$156K |
| 2610 | Salt Lake City, UT | city | 2022→2023 | rev: other_revenue | $93.1M | $162.3M | $69.2M (+74%) | `rule:interest-earnings` | U20 +$51.5M; U99 +$18.6M; U30 -$1.8M |
| 2611 | San Diego, CA | city | 2021→2022 | spend: fire | $254.0M | $323.2M | $69.2M (+27%) | `rule:current-operations` | E24 +$76.2M; G24 -$4.4M; F24 -$2.6M |
| 2612 | Tucson, AZ | city | 2022→2023 | spend: other | $77.9M | $146.9M | $69.1M (+89%) | `rule:capital-outlay` | F89 +$56.3M; F01 +$22.0M; E01 -$9.3M |
| 2613 | Idaho | state | 2021→2022 | spend: health | $222.2M | $291.2M | $69.0M (+31%) | `rule:current-operations` | E32 +$35.9M; M32 +$30.0M; F32 +$3.9M |
| 2614 | South Carolina | state | 2022→2023 | spend: police | $254.1M | $323.0M | $68.9M (+27%) | `rule:current-operations` | E62 +$63.2M; M62 +$4.1M; F62 +$1.7M |
| 2615 | Mississippi | state | 2018→2019 | rev: local_aid | $119.4M | $50.5M | -$68.9M (-58%) | `rule:state-local-aid` | D46 -$43.8M; D89 -$25.6M; D21 +$458K |
| 2616 | Charlotte, NC | city | 2012→2013 | rev: other_taxes | $102.7M | $171.5M | $68.8M (+67%) | `rule:taxes` | T15 +$45.7M; T19 +$27.8M; T29 -$6.5M |
| 2617 | Denver, CO | city | 2017→2018 | spend: highways | $72.8M | $141.5M | $68.7M (+94%) | `rule:capital-outlay` | F44 +$96.9M; E44 -$28.2M (imputed) |
| 2618 | Philadelphia, PA | city | 2015→2016 | spend: interest_on_debt | $162.1M | $230.8M | $68.7M (+42%) | `rule:interest-paid` | I89 +$68.7M |
| 2619 | Salt Lake City, UT | city | 2013→2014 | spend: government_administration | $94.4M | $25.7M | -$68.7M (-73%) | `rule:capital-outlay` | F31 -$62.4M; E31 -$6.8M; E29 -$2.9M |
| 2620 | Alaska | state | 2015→2016 | spend: interest_on_debt | $250.3M | $181.7M | -$68.6M (-27%) | `rule:interest-paid` | I89 -$68.6M |
| 2621 | North Dakota | state | 2015→2016 | spend: natural_resources | $210.3M | $141.8M | -$68.5M (-33%) | `rule:current-operations` | E59 -$71.7M; F59 +$4.2M; G59 -$1.4M |
| 2622 | Maine | state | 2022→2023 | spend: natural_resources | $228.3M | $296.7M | $68.5M (+30%) | `rule:current-operations` | E59 +$52.7M; F59 +$14.7M; M59 +$1.0M |
| 2623 | Memphis, TN | city | 2023→2024 | rev: federal_aid | $128.7M | $60.4M | -$68.3M (-53%) | `finding:memphis-2024-revenue` | B89 -$68.3M |
| 2624 | Maine | state+local | 2020→2021 | rev: corporate_income_tax | $216.1M | $284.3M | $68.2M (+32%) | `rule:income-taxes` | T41 +$68.2M |
| 2625 | Maine | state | 2020→2021 | rev: corporate_income_tax | $216.1M | $284.3M | $68.2M (+32%) | `rule:income-taxes` | T41 +$68.2M |
| 2626 | Maine | state+local | 2022→2023 | spend: natural_resources | $231.2M | $299.3M | $68.1M (+29%) | `rule:current-operations` | E59 +$53.7M; F59 +$14.5M |
| 2627 | Oklahoma | state+local | 2018→2019 | rev: corporate_income_tax | $234.8M | $302.9M | $68.1M (+29%) | `rule:income-taxes` | T41 +$68.1M |
| 2628 | Oklahoma | state | 2018→2019 | rev: corporate_income_tax | $234.8M | $302.9M | $68.1M (+29%) | `rule:income-taxes` | T41 +$68.1M |
| 2629 | Minneapolis, MN | city | 2021→2022 | spend: highways | $184.3M | $116.3M | -$68.0M (-37%) | `rule:capital-outlay` | F44 -$65.7M; E44 -$2.3M |
| 2630 | Arkansas | state | 2023→2024 | spend: sewerage_solid_waste | $27.1M | $95.0M | $68.0M (+251%) | `rule:current-operations` | M80 +$66.5M; E81 +$1.5M |
| 2631 | Montana | state | 2016→2017 | spend: natural_resources | $217.5M | $285.4M | $67.9M (+31%) | `rule:current-operations` | E59 +$68.5M; G59 -$1.8M; M59 +$995K |
| 2632 | Wichita, KS | city | 2017→2018 | spend: interest_on_debt | $86.0M | $18.2M | -$67.8M (-79%) | `rule:census-imputed` | I89 -$67.8M (imputed) |
| 2633 | Washington | state | 2015→2016 | spend: housing_community_development | $154.7M | $86.9M | -$67.8M (-44%) | `rule:capital-outlay` | F50 -$73.8M; E50 +$6.0M |
| 2634 | Las Vegas, NV | city | 2019→2020 | spend: highways | $104.8M | $172.5M | $67.7M (+65%) | `rule:census-imputed` | F44 +$65.9M (imputed); E44 +$1.8M (imputed) |
| 2635 | Illinois | state | 2016→2017 | spend: natural_resources | $169.9M | $237.6M | $67.7M (+40%) | `rule:current-operations` | M59 +$48.3M; E59 +$12.9M; G59 +$6.4M |
| 2636 | Anchorage, AK | city | 2022→2023 | rev: other_revenue | $57.2M | $124.7M | $67.5M (+118%) | `rule:interest-earnings` | U20 +$71.6M; U99 -$7.2M; U11 +$3.4M |
| 2637 | Arkansas | state+local | 2019→2020 | spend: housing_community_development | $248.9M | $316.4M | $67.4M (+27%) | `rule:capital-outlay` | F50 +$77.2M; E50 -$9.7M; G50 +$17K |
| 2638 | North Dakota | state+local | 2013→2014 | spend: parks_recreation | $199.0M | $266.4M | $67.4M (+34%) | `rule:capital-outlay` | F61 +$42.4M; E61 +$23.7M; G61 +$1.2M |
| 2639 | Maine | state+local | 2018→2019 | rev: corporate_income_tax | $185.7M | $252.9M | $67.1M (+36%) | `rule:income-taxes` | T41 +$67.1M |
| 2640 | Maine | state | 2018→2019 | rev: corporate_income_tax | $185.7M | $252.9M | $67.1M (+36%) | `rule:income-taxes` | T41 +$67.1M |
| 2641 | Milwaukee, WI | city | 2015→2016 | spend: government_administration | $193.0M | $260.0M | $67.0M (+35%) | `rule:current-operations` | E23 +$63.1M; E29 +$3.6M; E25 -$2.9M |
| 2642 | Anchorage, AK | city | 2011→2012 | spend: other | $77.7M | $144.6M | $66.9M (+86%) | `rule:current-operations` | E89 +$82.2M; F89 -$10.6M; G89 +$10.1M |
| 2643 | Charlotte, NC | city | 2013→2014 | rev: other_taxes | $171.5M | $238.4M | $66.9M (+39%) | `rule:taxes` | T29 +$53.1M; T28 +$7.4M; T19 +$5.3M |
| 2644 | Wichita, KS | city | 2017→2018 | rev: state_aid | $93.3M | $26.4M | -$66.9M (-72%) | `rule:census-imputed` | C89 -$38.8M (imputed); C46 -$35.6M (imputed); C30 +$13.3M (imputed) |
| 2645 | New Orleans, LA | city | 2021→2022 | spend: sewerage_solid_waste | $228.8M | $295.6M | $66.8M (+29%) | `rule:capital-outlay` | F80 +$45.1M; E81 +$13.8M; E80 +$7.9M |
| 2646 | Connecticut | state | 2014→2015 | spend: parks_recreation | $28.7M | $95.4M | $66.7M (+233%) | `rule:capital-outlay` | F61 +$52.2M; E61 +$11.5M; G61 +$5.1M |
| 2647 | Nashville, TN | city | 2016→2017 | spend: other | $232.6M | $299.2M | $66.6M (+29%) | `rule:current-operations` | M92 +$33.5M; E89 +$27.0M; F52 -$4.2M |
| 2648 | Indianapolis, IN | city | 2015→2016 | spend: interest_on_debt | $174.3M | $240.9M | $66.5M (+38%) | `rule:interest-paid` | I89 +$66.5M |
| 2649 | Portland, OR | city | 2022→2023 | rev: federal_aid | $177.9M | $111.4M | -$66.5M (-37%) | `rule:federal-relief-2020-2024` | B89 -$66.5M |
| 2650 | Seattle, WA | city | 2021→2022 | spend: housing_community_development | $227.8M | $294.1M | $66.3M (+29%) | `rule:current-operations` | E50 +$66.6M; F50 -$241K |
| 2651 | South Carolina | state | 2016→2017 | spend: natural_resources | $197.7M | $263.9M | $66.2M (+33%) | `rule:current-operations` | M59 +$34.9M; E59 +$20.2M; G59 +$9.4M |
| 2652 | Mesa, AZ | city | 2021→2022 | spend: police | $188.3M | $254.2M | $65.8M (+35%) | `rule:census-imputed` | E62 +$61.5M (imputed); F62 +$4.5M (imputed); G62 -$229K (imputed) |
| 2653 | Austin, TX | city | 2020→2021 | rev: other_taxes | $217.7M | $283.5M | $65.8M (+30%) | `rule:census-imputed` | T29 +$54.7M (imputed); T19 +$7.8M (imputed); T15 +$3.4M (imputed) |
| 2654 | Denver, CO | city | 2020→2021 | spend: housing_community_development | $243.7M | $309.4M | $65.8M (+27%) | `rule:capital-outlay` | F50 +$52.1M; E50 +$22.0M; M50 -$8.3M |
| 2655 | Newark, NJ | city | 2016→2017 | rev: local_aid | $80.5M | $146.3M | $65.7M (+82%) | `rule:census-imputed` | D89 +$27.5M (imputed); D30 +$24.9M; D91 +$8.7M |
| 2656 | Hawaii | state+local | 2023→2024 | spend: natural_resources | $159.4M | $225.1M | $65.7M (+41%) | `rule:current-operations` | E59 +$43.6M; F59 +$22.2M |
| 2657 | Arizona | state | 2016→2017 | spend: hospitals | $73.2M | $7.5M | -$65.7M (-90%) | `rule:current-operations` | E36 -$61.5M; M36 -$4.1M; G36 -$156K |
| 2658 | Nashville, TN | city | 2021→2022 | spend: public_welfare | $174.7M | $109.0M | -$65.7M (-38%) | `rule:medicaid-welfare` | E79 -$65.6M; F77 -$104K |
| 2659 | Louisville, KY | city | 2018→2019 | rev: local_aid | $25.5M | $91.2M | $65.7M (+257%) | `rule:state-local-aid` | D94 +$60.2M; D79 +$3.3M; D89 +$1.5M |
| 2660 | Maine | state | 2023→2024 | spend: health | $204.3M | $269.9M | $65.6M (+32%) | `rule:current-operations` | E32 +$63.6M; M32 +$2.2M; F32 -$142K |
| 2661 | Ohio | state | 2021→2022 | spend: housing_community_development | $181.6M | $247.2M | $65.6M (+36%) | `rule:current-operations` | E50 +$48.7M; M50 +$16.9M |
| 2662 | Minneapolis, MN | city | 2017→2018 | spend: parks_recreation | $194.3M | $128.7M | -$65.6M (-34%) | `rule:capital-outlay` | G61 -$35.7M; E61 -$22.6M; F61 -$7.3M |
| 2663 | Jacksonville, FL | city | 2011→2012 | spend: interest_on_debt | $161.7M | $96.1M | -$65.6M (-41%) | `rule:interest-paid` | I89 -$65.6M |
| 2664 | South Carolina | state | 2021→2022 | spend: police | $188.5M | $254.1M | $65.5M (+35%) | `rule:current-operations` | E62 +$65.8M; M62 -$1.1M; F62 +$1.0M |
| 2665 | Salt Lake City, UT | city | 2023→2024 | spend: interest_on_debt | $151.9M | $86.4M | -$65.5M (-43%) | `finding:salt-lake-city-2024-imputed` | I89 -$65.5M (imputed) |
| 2666 | Boston, MA | city | 2020→2021 | spend: hospitals | $261.1M | $326.6M | $65.5M (+25%) | `rule:current-operations` | E36 +$64.6M; G36 +$878K |
| 2667 | Oklahoma City, OK | city | 2021→2022 | spend: highways | $67.2M | $132.7M | $65.5M (+98%) | `rule:current-operations` | E44 +$34.0M; F44 +$31.5M |
| 2668 | Salt Lake City, UT | city | 2012→2013 | spend: government_administration | $28.9M | $94.4M | $65.5M (+227%) | `rule:capital-outlay` | F31 +$62.4M; E23 +$1.0M; E31 +$952K (imputed) |
| 2669 | Memphis, TN | city | 2017→2018 | spend: interest_on_debt | $93.4M | $27.9M | -$65.5M (-70%) | `rule:interest-paid` | I89 -$65.5M |
| 2670 | Charlotte, NC | city | 2017→2018 | rev: state_aid | $235.0M | $169.6M | -$65.4M (-28%) | `rule:state-local-aid` | C94 -$57.5M; C30 -$12.5M; C46 +$4.1M |
| 2671 | Nashville, TN | city | 2012→2013 | spend: sewerage_solid_waste | $157.9M | $92.5M | -$65.4M (-41%) | `rule:capital-outlay` | F80 -$65.5M; E80 -$1.2M; E81 +$1.1M |
| 2672 | Philadelphia, PA | city | 2022→2023 | spend: public_welfare | $251.1M | $316.4M | $65.3M (+26%) | `rule:medicaid-welfare` | E79 +$65.3M |
| 2673 | Vermont | state | 2020→2021 | spend: police | $103.3M | $168.6M | $65.3M (+63%) | `rule:current-operations` | E62 +$64.4M; M62 +$552K; G62 +$368K |
| 2674 | Idaho | state+local | 2021→2022 | spend: interest_on_debt | $254.6M | $189.4M | -$65.2M (-26%) | `rule:interest-paid` | I89 -$65.2M |
| 2675 | Indiana | state | 2022→2023 | rev: local_aid | $83.1M | $148.3M | $65.2M (+78%) | `rule:state-local-aid` | D46 +$62.1M; D21 +$3.3M; D79 -$216K |
| 2676 | Sioux Falls, SD | city | 2020→2021 | DEBT | $222.0M | $287.2M | $65.2M (+29%) | `rule:borrowing` | 49U +$119.7M; 44T -$53.6M; 64V -$992K |
| 2677 | Raleigh, NC | city | 2018→2019 | spend: sewerage_solid_waste | $102.1M | $167.2M | $65.1M (+64%) | `rule:capital-outlay` | F80 +$61.1M; E80 +$4.4M; E81 -$722K |
| 2678 | North Dakota | state+local | 2019→2020 | rev: corporate_income_tax | $146.5M | $81.5M | -$65.0M (-44%) | `rule:income-taxes` | T41 -$65.0M |
| 2679 | North Dakota | state | 2019→2020 | rev: corporate_income_tax | $146.5M | $81.5M | -$65.0M (-44%) | `rule:income-taxes` | T41 -$65.0M |
| 2680 | Seattle, WA | city | 2014→2015 | spend: parks_recreation | $160.2M | $225.2M | $65.0M (+41%) | `rule:current-operations` | E61 +$54.2M; F61 +$12.3M; G61 -$1.2M |
| 2681 | Baltimore, MD | city | 2017→2018 | spend: housing_community_development | $117.8M | $52.8M | -$65.0M (-55%) | `rule:capital-outlay` | F50 -$65.0M |
| 2682 | Mesa, AZ | city | 2022→2023 | rev: charges_fees | $187.7M | $252.7M | $65.0M (+35%) | `rule:charges` | A89 +$35.2M; A03 +$20.3M; A81 +$3.1M |
| 2683 | Indianapolis, IN | city | 2021→2022 | spend: fire | $156.1M | $221.0M | $65.0M (+42%) | `rule:census-imputed` | E24 +$63.5M (imputed); F24 +$1.5M (imputed) |
| 2684 | Columbus, OH | city | 2013→2014 | rev: other_revenue | $149.1M | $84.2M | -$64.9M (-44%) | `rule:misc-revenue` | U99 -$61.0M; U30 -$8.1M; U20 +$3.6M |
| 2685 | Boston, MA | city | 2016→2017 | spend: public_welfare | $68.2M | $3.3M | -$64.9M (-95%) | `rule:current-operations` | L67 -$64.3M; E79 -$626K; G79 +$29K |
| 2686 | Louisville, KY | city | 2023→2024 | rev: other_revenue | $104.1M | $169.0M | $64.8M (+62%) | `rule:interest-earnings` | U20 +$47.4M; U50 +$11.6M; U11 +$6.2M |
| 2687 | New Orleans, LA | city | 2013→2014 | rev: other_revenue | $97.8M | $162.6M | $64.8M (+66%) | `rule:misc-revenue` | U40 +$34.5M; U99 +$19.9M; U20 +$7.2M (imputed) |
| 2688 | El Paso, TX | city | 2021→2022 | rev: federal_aid | $207.6M | $142.9M | -$64.8M (-31%) | `rule:federal-relief-2020-2024` | B89 -$64.8M |
| 2689 | El Paso, TX | city | 2017→2018 | spend: other | $149.0M | $213.7M | $64.7M (+43%) | `rule:capital-outlay` | E89 +$28.5M; F01 +$20.8M; F89 +$18.5M |
| 2690 | Kansas City, MO | city | 2012→2013 | spend: sewerage_solid_waste | $90.6M | $155.3M | $64.7M (+71%) | `rule:capital-outlay` | F80 +$69.8M; E81 -$7.9M; E80 +$3.1M |
| 2691 | San Diego, CA | city | 2012→2013 | rev: state_aid | $148.6M | $84.0M | -$64.6M (-43%) | `rule:state-local-aid` | C91 -$39.6M; C89 -$30.0M; C46 +$5.3M |
| 2692 | Idaho | state+local | 2023→2024 | spend: interest_on_debt | $199.4M | $264.0M | $64.5M (+32%) | `rule:interest-paid` | I89 +$64.5M |
| 2693 | New Jersey | state | 2014→2015 | spend: sewerage_solid_waste | $195.9M | $131.4M | -$64.5M (-33%) | `rule:current-operations` | E80 -$78.7M; M81 +$6.2M; F81 +$4.9M |
| 2694 | Mesa, AZ | city | 2022→2023 | spend: other | $66.9M | $131.3M | $64.5M (+96%) | `rule:capital-outlay` | F89 +$41.3M; E89 +$19.7M; E52 +$3.0M |
| 2695 | Florida | state | 2014→2015 | spend: sewerage_solid_waste | $206.8M | $271.2M | $64.4M (+31%) | `rule:current-operations` | M80 +$82.3M; E81 -$11.9M; F81 -$4.6M |
| 2696 | North Dakota | state+local | 2014→2015 | rev: corporate_income_tax | $250.4M | $186.0M | -$64.4M (-26%) | `rule:income-taxes` | T41 -$64.4M |
| 2697 | North Dakota | state | 2014→2015 | rev: corporate_income_tax | $250.4M | $186.0M | -$64.4M (-26%) | `rule:income-taxes` | T41 -$64.4M |
| 2698 | Fresno, CA | city | 2023→2024 | spend: highways | $141.5M | $205.8M | $64.3M (+45%) | `rule:capital-outlay` | F44 +$56.5M; E44 +$7.9M |
| 2699 | Oklahoma | state | 2021→2022 | spend: interest_on_debt | $217.1M | $281.3M | $64.3M (+30%) | `rule:interest-paid` | I89 +$64.3M |
| 2700 | Minneapolis, MN | city | 2022→2023 | spend: other | $253.0M | $188.7M | -$64.3M (-25%) | `finding:minneapolis-2023` | E89 -$29.4M; E66 -$24.3M; M89 -$13.3M |
| 2701 | Denver, CO | city | 2014→2015 | rev: other_taxes | $214.2M | $278.4M | $64.2M (+30%) | `rule:taxes` | T29 +$47.7M; T19 +$6.8M; T11 +$3.3M |
| 2702 | North Dakota | state+local | 2016→2017 | spend: interest_on_debt | $175.3M | $239.5M | $64.2M (+37%) | `rule:interest-paid` | I89 +$64.2M |
| 2703 | Fargo, ND | city | 2022→2023 | spend: other | $78.1M | $142.3M | $64.1M (+82%) | `rule:capital-outlay` | F89 +$42.0M; F01 +$14.3M; E89 +$5.9M |
| 2704 | Kentucky | state | 2021→2022 | spend: parks_recreation | $92.8M | $156.8M | $64.1M (+69%) | `rule:current-operations` | E61 +$57.3M; M61 +$6.7M; F61 +$550K |
| 2705 | South Dakota | state | 2016→2017 | spend: health | $151.3M | $87.2M | -$64.1M (-42%) | `rule:current-operations` | E32 -$57.1M; M32 -$9.4M; F32 +$1.7M |
| 2706 | Atlanta, GA | city | 2023→2024 | spend: police | $244.4M | $308.4M | $64.0M (+26%) | `rule:current-operations` | E62 +$56.6M; F62 +$7.4M |
| 2707 | Indianapolis, IN | city | 2021→2022 | spend: housing_community_development | $152.4M | $216.3M | $64.0M (+42%) | `rule:census-imputed` | E50 +$64.0M (imputed) |
| 2708 | Newark, NJ | city | 2019→2020 | rev: federal_aid | $135.2M | $199.1M | $63.9M (+47%) | `rule:federal-relief-2020-2024` | B50 +$35.4M; B89 +$17.3M; B42 +$11.2M |
| 2709 | Connecticut | state | 2023→2024 | spend: natural_resources | $241.4M | $305.3M | $63.9M (+26%) | `rule:current-operations` | M59 +$32.3M; E59 +$26.3M; F59 +$5.2M |
| 2710 | Fort Worth, TX | city | 2021→2022 | spend: housing_community_development | $91.5M | $155.3M | $63.8M (+70%) | `rule:current-operations` | E50 +$63.8M |
| 2711 | Honolulu, HI | city | 2023→2024 | spend: housing_community_development | $123.8M | $187.5M | $63.7M (+51%) | `rule:capital-outlay` | F50 +$58.2M; E50 +$5.5M |
| 2712 | Jacksonville, FL | city | 2022→2023 | rev: other_revenue | $167.0M | $230.7M | $63.7M (+38%) | `rule:interest-earnings` | U20 +$45.5M; U99 +$20.6M; U11 -$6.9M |
| 2713 | Charleston, SC | city | 2017→2018 | spend: other | $26.6M | $90.2M | $63.7M (+240%) | `rule:census-imputed` | F89 +$24.0M; F60 +$22.6M; E89 +$10.2M (imputed) |
| 2714 | Nashville, TN | city | 2013→2014 | spend: government_administration | $131.4M | $195.1M | $63.7M (+48%) | `rule:capital-outlay` | E25 +$24.4M; G29 +$21.6M; G31 +$12.2M |
| 2715 | Oregon | state | 2022→2023 | spend: housing_community_development | $202.2M | $265.8M | $63.6M (+31%) | `rule:current-operations` | E50 +$75.4M; M50 -$11.8M |
| 2716 | Boston, MA | city | 2021→2022 | rev: federal_aid | $90.6M | $27.1M | -$63.5M (-70%) | `rule:federal-relief-2020-2024` | B50 -$87.2M; B89 +$27.1M; B21 -$1.6M |
| 2717 | Phoenix, AZ | city | 2015→2016 | spend: highways | $159.0M | $95.5M | -$63.5M (-40%) | `rule:capital-outlay` | F44 -$65.3M; E44 +$4.4M; G44 -$2.6M |
| 2718 | Fargo, ND | city | 2019→2020 | spend: natural_resources | $73.0M | $9.6M | -$63.4M (-87%) | `rule:capital-outlay` | F59 -$63.8M; G59 +$347K; E59 +$84K |
| 2719 | Baltimore, MD | city | 2014→2015 | spend: highways | $191.5M | $128.2M | -$63.4M (-33%) | `rule:capital-outlay` | F44 -$69.0M; E44 +$5.7M |
| 2720 | Salt Lake City, UT | city | 2023→2024 | rev: federal_aid | $141.3M | $204.5M | $63.3M (+45%) | `finding:salt-lake-city-2024-imputed` | B89 +$63.3M (imputed) |
| 2721 | Vermont | state+local | 2020→2021 | spend: police | $219.4M | $282.7M | $63.3M (+29%) | `rule:current-operations` | E62 +$63.4M; G62 -$303K; F62 +$157K |
| 2722 | Memphis, TN | city | 2022→2023 | spend: housing_community_development | $88.3M | $151.6M | $63.2M (+72%) | `rule:current-operations` | E50 +$63.9M; F50 -$701K |
| 2723 | Louisville, KY | city | 2019→2020 | spend: other | $206.1M | $269.3M | $63.2M (+31%) | `rule:capital-outlay` | F01 +$50.6M; M89 -$5.8M; G89 +$5.1M |
| 2724 | New Hampshire | state+local | 2020→2021 | spend: health | $156.5M | $219.6M | $63.2M (+40%) | `rule:current-operations` | E32 +$62.5M; G32 +$640K |
| 2725 | Nashville, TN | city | 2023→2024 | spend: health | $102.7M | $165.8M | $63.1M (+61%) | `rule:current-operations` | E32 +$63.1M; F32 +$86K |
| 2726 | Salt Lake City, UT | city | 2014→2015 | rev: other_revenue | $150.3M | $87.2M | -$63.1M (-42%) | `rule:misc-revenue` | U50 -$55.3M; U99 -$5.4M; U01 -$1.6M |
| 2727 | Huntsville, AL | city | 2020→2021 | spend: other | $235.0M | $298.1M | $63.1M (+27%) | `rule:capital-outlay` | F89 +$72.1M; E89 +$10.9M; F60 -$7.8M |
| 2728 | Las Vegas, NV | city | 2020→2021 | spend: other | $182.8M | $119.7M | -$63.1M (-34%) | `rule:census-imputed` | F89 -$76.1M (imputed); E89 +$7.7M (imputed); M89 +$5.0M (imputed) |
| 2729 | Nashville, TN | city | 2019→2020 | spend: sewerage_solid_waste | $183.5M | $246.5M | $63.0M (+34%) | `rule:capital-outlay` | F80 +$47.8M; E80 +$14.1M; E81 +$1.1M |
| 2730 | Tennessee | state+local | 2014→2015 | rev: individual_income_tax | $239.2M | $302.2M | $63.0M (+26%) | `rule:income-taxes` | T40 +$63.0M |
| 2731 | Tennessee | state | 2014→2015 | rev: individual_income_tax | $239.2M | $302.2M | $63.0M (+26%) | `rule:income-taxes` | T40 +$63.0M |
| 2732 | Columbus, OH | city | 2022→2023 | spend: parks_recreation | $217.9M | $280.8M | $62.9M (+29%) | `rule:capital-outlay` | F61 +$41.8M; E61 +$21.1M |
| 2733 | Honolulu, HI | city | 2018→2019 | spend: highways | $196.8M | $133.9M | -$62.9M (-32%) | `rule:capital-outlay` | F44 -$52.6M; E44 -$12.0M; G44 +$1.8M |
| 2734 | Columbus, OH | city | 2013→2014 | rev: state_aid | $134.9M | $72.1M | -$62.8M (-47%) | `rule:state-local-aid` | C30 -$38.2M; C89 -$13.3M; C46 -$7.4M |
| 2735 | Jacksonville, FL | city | 2012→2013 | spend: government_administration | $136.2M | $73.4M | -$62.8M (-46%) | `rule:current-operations` | E23 -$42.6M; E29 -$8.2M; M23 -$5.1M |
| 2736 | New Hampshire | state | 2020→2021 | spend: health | $140.5M | $203.3M | $62.8M (+45%) | `rule:current-operations` | E32 +$61.6M; G32 +$723K; M32 +$402K |
| 2737 | Las Vegas, NV | city | 2016→2017 | rev: other_revenue | $133.4M | $70.6M | -$62.7M (-47%) | `rule:misc-revenue` | U99 -$59.1M; U01 -$26.5M; U50 +$23.4M |
| 2738 | Wilmington, DE | city | 2016→2017 | rev: other_taxes | $9.1M | $71.6M | $62.5M (+685%) | `finding:wilmington-wage-tax` | T99 +$60.3M; T51 +$2.3M; T29 -$135K |
| 2739 | Louisville, KY | city | 2023→2024 | rev: federal_aid | $138.7M | $201.1M | $62.5M (+45%) | `rule:federal-relief-2020-2024` | B89 +$62.5M |
| 2740 | Texas | state | 2022→2023 | spend: sewerage_solid_waste | $237.3M | $174.9M | -$62.4M (-26%) | `rule:current-operations` | E80 -$71.8M; E81 +$7.0M; M81 +$2.2M |
| 2741 | North Dakota | state+local | 2021→2022 | spend: fire | $63.0M | $125.4M | $62.4M (+99%) | `rule:capital-outlay` | F24 +$43.9M; E24 +$21.9M; G24 -$3.5M |
| 2742 | Charlotte, NC | city | 2014→2015 | rev: federal_aid | $118.4M | $180.7M | $62.2M (+53%) | `rule:federal-aid` | B94 +$70.1M; B01 -$18.3M; B50 +$8.4M |
| 2743 | Alaska | state | 2022→2023 | spend: housing_community_development | $192.0M | $129.8M | -$62.2M (-32%) | `rule:pandemic-programs` | E50 -$62.2M; M50 +$30K |
| 2744 | El Paso, TX | city | 2022→2023 | rev: other_revenue | $64.0M | $126.2M | $62.2M (+97%) | `rule:interest-earnings` | U20 +$47.4M; U11 +$14.8M; U40 +$535K |
| 2745 | Chicago, IL | city | 2020→2021 | rev: local_aid | $23.7M | $85.8M | $62.1M (+262%) | `rule:state-local-aid` | D89 +$69.0M; D50 -$6.9M |
| 2746 | Seattle, WA | city | 2018→2019 | rev: other_revenue | $231.5M | $293.6M | $62.1M (+27%) | `rule:misc-revenue` | U20 +$21.3M; U99 +$16.4M; U11 +$15.4M |
| 2747 | New Orleans, LA | city | 2018→2019 | rev: state_aid | $141.7M | $203.7M | $62.0M (+44%) | `rule:state-local-aid` | C80 +$33.2M; C91 +$27.1M; C50 +$3.3M |
| 2748 | West Virginia | state | 2023→2024 | spend: interest_on_debt | $226.3M | $288.4M | $62.0M (+27%) | `rule:interest-paid` | I89 +$62.0M |
| 2749 | Portland, OR | city | 2023→2024 | rev: federal_aid | $111.4M | $173.4M | $62.0M (+56%) | `rule:federal-relief-2020-2024` | B89 +$62.0M |
| 2750 | Boise, ID | city | 2021→2022 | spend: other | $96.9M | $158.8M | $61.9M (+64%) | `rule:capital-outlay` | F01 +$37.1M; E01 +$12.6M; M89 +$6.0M |
| 2751 | Huntsville, AL | city | 2021→2022 | rev: property_tax | $76.4M | $138.1M | $61.7M (+81%) | `rule:taxes` | T01 +$61.7M |
| 2752 | Portland, OR | city | 2023→2024 | spend: parks_recreation | $189.3M | $251.0M | $61.7M (+33%) | `rule:current-operations` | E61 +$39.6M; F61 +$22.1M |
| 2753 | Illinois | state | 2018→2019 | spend: parks_recreation | $228.8M | $290.4M | $61.6M (+27%) | `rule:current-operations` | M61 +$55.3M; E61 +$4.7M; G61 +$3.6M |
| 2754 | Indianapolis, IN | city | 2021→2022 | spend: corrections | $146.4M | $208.0M | $61.6M (+42%) | `rule:census-imputed` | E04 +$53.1M (imputed); E05 +$8.5M (imputed) |
| 2755 | Boise, ID | city | 2011→2012 | DEBT | $79.7M | $141.1M | $61.5M (+77%) | `rule:borrowing` | 49U +$63.5M; 44T -$2.0M |
| 2756 | Ohio | state | 2014→2015 | spend: sewerage_solid_waste | $132.9M | $194.3M | $61.5M (+46%) | `rule:current-operations` | M80 +$62.0M; E81 -$465K; G81 -$25K |
| 2757 | Alabama | state | 2015→2016 | rev: local_aid | $192.6M | $131.3M | -$61.3M (-32%) | `rule:state-local-aid` | D46 -$45.0M; D79 -$21.1M; D21 +$7.0M |
| 2758 | Fresno, CA | city | 2021→2022 | spend: government_administration | $86.2M | $24.8M | -$61.3M (-71%) | `rule:pandemic-programs` | E29 -$33.2M; E25 -$19.0M; E23 -$8.8M |
| 2759 | Columbus, OH | city | 2013→2014 | rev: federal_aid | $32.8M | $94.2M | $61.3M (+187%) | `rule:federal-aid` | B89 +$50.9M; B42 +$12.6M; B50 -$6.2M |
| 2760 | San Jose, CA | city | 2021→2022 | spend: fire | $198.8M | $260.0M | $61.2M (+31%) | `rule:current-operations` | E24 +$61.2M |
| 2761 | San Diego, CA | city | 2015→2016 | spend: health | $31.6M | $92.8M | $61.2M (+194%) | `rule:current-operations` | E32 +$63.8M; F32 -$2.7M; G32 +$75K |
| 2762 | Boston, MA | city | 2014→2015 | spend: government_administration | $184.4M | $123.3M | -$61.1M (-33%) | `rule:capital-outlay` | F31 -$64.4M; E23 +$4.3M; E31 -$948K |
| 2763 | Minnesota | state | 2013→2014 | spend: housing_community_development | $79.8M | $140.8M | $61.0M (+76%) | `rule:current-operations` | E50 +$56.8M; M50 +$4.1M; G50 +$34K |
| 2764 | New Orleans, LA | city | 2013→2014 | spend: government_administration | $208.5M | $147.7M | -$60.8M (-29%) | `rule:capital-outlay` | F29 -$28.9M; F31 -$12.1M; E29 -$10.6M |
| 2765 | San Diego, CA | city | 2016→2017 | rev: federal_aid | $224.1M | $284.9M | $60.7M (+27%) | `rule:federal-aid` | B89 +$47.9M; B50 +$18.4M; B01 -$6.7M |
| 2766 | Baltimore, MD | city | 2022→2023 | spend: health | $191.0M | $251.7M | $60.7M (+32%) | `rule:current-operations` | E32 +$60.7M; F32 -$8K |
| 2767 | Baltimore, MD | city | 2013→2014 | spend: housing_community_development | $32.6M | $93.2M | $60.6M (+186%) | `rule:capital-outlay` | F50 +$36.1M; E50 +$24.6M |
| 2768 | Austin, TX | city | 2018→2019 | rev: other_revenue | $200.3M | $260.9M | $60.6M (+30%) | `rule:census-imputed` | U01 +$27.2M (imputed); U20 +$10.7M (imputed); U99 +$9.8M (imputed) |
| 2769 | Charlotte, NC | city | 2019→2020 | spend: housing_community_development | $106.2M | $166.8M | $60.6M (+57%) | `rule:capital-outlay` | F50 +$32.4M; E50 +$28.7M; L50 -$588K |
| 2770 | Minneapolis, MN | city | 2016→2017 | spend: highways | $186.5M | $247.0M | $60.5M (+32%) | `rule:capital-outlay` | F44 +$38.7M; G44 +$21.9M; E44 -$67K |
| 2771 | Tucson, AZ | city | 2022→2023 | rev: federal_aid | $113.8M | $174.3M | $60.5M (+53%) | `rule:federal-relief-2020-2024` | B89 +$60.5M |
| 2772 | Seattle, WA | city | 2014→2015 | rev: other_revenue | $155.7M | $216.2M | $60.5M (+39%) | `rule:misc-revenue` | U30 +$35.3M; U11 +$20.5M; U99 -$16.3M |
| 2773 | Nashville, TN | city | 2013→2014 | spend: interest_on_debt | $115.7M | $176.2M | $60.5M (+52%) | `rule:interest-paid` | I89 +$60.5M |
| 2774 | Seattle, WA | city | 2011→2012 | spend: highways | $195.1M | $255.6M | $60.5M (+31%) | `rule:capital-outlay` | F44 +$46.1M; E44 +$10.3M; G44 +$8.0M |
| 2775 | Indianapolis, IN | city | 2016→2017 | spend: interest_on_debt | $240.9M | $180.4M | -$60.5M (-25%) | `rule:interest-paid` | I89 -$60.5M |
| 2776 | Fargo, ND | city | 2021→2022 | rev: state_aid | $111.6M | $51.2M | -$60.4M (-54%) | `rule:state-local-aid` | C89 -$60.4M |
| 2777 | Denver, CO | city | 2018→2019 | spend: highways | $141.5M | $81.2M | -$60.3M (-43%) | `rule:capital-outlay` | F44 -$70.5M; E44 +$10.2M |
| 2778 | Maine | state+local | 2012→2013 | rev: corporate_income_tax | $232.1M | $172.0M | -$60.1M (-26%) | `rule:income-taxes` | T41 -$60.1M |
| 2779 | Maine | state | 2012→2013 | rev: corporate_income_tax | $232.1M | $172.0M | -$60.1M (-26%) | `rule:income-taxes` | T41 -$60.1M |
| 2780 | Boston, MA | city | 2018→2019 | rev: other_revenue | $204.8M | $264.9M | $60.1M (+29%) | `rule:misc-revenue` | U20 +$14.9M; U99 +$14.3M; U30 +$10.5M |
| 2781 | Tucson, AZ | city | 2012→2013 | rev: local_aid | $0K | $60.1M | $60.1M (new) | `rule:state-local-aid` | D94 +$49.9M; D46 +$7.0M; D91 +$3.2M |
| 2782 | Fresno, CA | city | 2016→2017 | spend: sewerage_solid_waste | $123.0M | $63.0M | -$60.1M (-49%) | `rule:capital-outlay` | F80 -$47.5M; F81 -$6.0M; E80 -$5.7M |
| 2783 | San Jose, CA | city | 2021→2022 | rev: state_aid | $143.6M | $83.6M | -$60.1M (-42%) | `rule:state-local-aid` | C46 -$43.2M; C89 -$9.2M; C79 -$6.6M |
| 2784 | Indianapolis, IN | city | 2016→2017 | spend: highways | $92.5M | $152.5M | $60.0M (+65%) | `rule:capital-outlay` | F44 +$50.4M; E44 +$9.6M |
| 2785 | Fresno, CA | city | 2020→2021 | spend: highways | $67.5M | $127.3M | $59.9M (+89%) | `rule:capital-outlay` | F44 +$42.1M; E44 +$17.8M |
| 2786 | Detroit, MI | city | 2020→2021 | rev: other_taxes | $194.1M | $253.9M | $59.8M (+31%) | `rule:taxes` | T11 +$44.8M; T28 +$8.6M; T15 +$5.0M |
| 2787 | Jacksonville, FL | city | 2012→2013 | spend: sewerage_solid_waste | $219.3M | $159.6M | -$59.7M (-27%) | `rule:capital-outlay` | F80 -$48.0M; G80 -$13.1M; E80 +$2.1M |
| 2788 | Minnesota | state | 2013→2014 | rev: local_aid | $173.5M | $233.2M | $59.7M (+34%) | `rule:state-local-aid` | D46 +$40.4M; D79 +$23.6M; D21 -$6.7M |
| 2789 | Connecticut | state | 2021→2022 | spend: natural_resources | $182.7M | $242.4M | $59.7M (+33%) | `rule:current-operations` | M59 +$34.9M; E59 +$19.3M; F59 +$10.2M |
| 2790 | San Jose, CA | city | 2021→2022 | rev: other_revenue | $189.7M | $130.1M | -$59.6M (-31%) | `rule:interest-earnings` | U20 -$79.5M; U40 +$20.4M; U30 +$6.9M |
| 2791 | Wichita, KS | city | 2017→2018 | rev: sales_tax | $0K | $59.6M | $59.6M (new) | `rule:census-imputed` | T09 +$59.6M |
| 2792 | Detroit, MI | city | 2016→2017 | spend: highways | $147.2M | $87.6M | -$59.6M (-40%) | `rule:capital-outlay` | F44 -$68.6M; E44 +$10.6M; G44 -$1.5M |
| 2793 | Detroit, MI | city | 2023→2024 | rev: other_revenue | $135.8M | $195.3M | $59.5M (+44%) | `rule:interest-earnings` | U20 +$70.1M; U11 -$3.8M; U30 -$3.5M |
| 2794 | Sacramento, CA | city | 2017→2018 | spend: sewerage_solid_waste | $108.1M | $167.6M | $59.5M (+55%) | `rule:current-operations` | M81 +$55.2M; E81 +$5.1M; E80 -$701K |
| 2795 | San Jose, CA | city | 2022→2023 | rev: local_aid | $54.2M | $113.7M | $59.5M (+110%) | `rule:state-local-aid` | D89 +$59.5M |
| 2796 | Atlanta, GA | city | 2022→2023 | spend: sewerage_solid_waste | $84.2M | $24.8M | -$59.3M (-70%) | `rule:current-operations` | E81 -$66.6M; E80 +$6.8M; F81 +$492K |
| 2797 | Dallas, TX | city | 2020→2021 | spend: housing_community_development | $22.8M | $82.1M | $59.3M (+260%) | `rule:current-operations` | E50 +$50.5M; F50 +$8.8M; G50 -$4K |
| 2798 | Texas | state | 2014→2015 | spend: sewerage_solid_waste | $73.8M | $133.1M | $59.3M (+80%) | `rule:current-operations` | E80 +$53.4M; E81 +$6.7M; M81 -$1.4M |
| 2799 | Minnesota | state | 2021→2022 | spend: sewerage_solid_waste | $185.8M | $126.5M | -$59.3M (-32%) | `rule:current-operations` | E80 -$53.1M; G80 -$11.8M; F80 +$11.7M |
| 2800 | Minneapolis, MN | city | 2012→2013 | spend: sewerage_solid_waste | $118.3M | $177.3M | $59.0M (+50%) | `rule:current-operations` | E80 +$54.0M; E81 +$3.3M; F80 +$3.2M |
| 2801 | Louisville, KY | city | 2013→2014 | spend: health | $32.3M | $91.2M | $58.9M (+182%) | `rule:census-imputed` | E32 +$58.0M (imputed); G32 +$640K (imputed); F32 +$287K |
| 2802 | Atlanta, GA | city | 2021→2022 | rev: state_aid | $14.1M | $73.0M | $58.9M (+419%) | `rule:state-local-aid` | C89 +$58.9M |
| 2803 | Fargo, ND | city | 2011→2012 | spend: highways | $91.6M | $32.7M | -$58.9M (-64%) | `rule:current-operations` | E44 -$42.5M; F44 -$16.4M |
| 2804 | Texas | state | 2021→2022 | spend: sewerage_solid_waste | $178.4M | $237.3M | $58.9M (+33%) | `rule:current-operations` | E80 +$54.8M; E81 +$4.2M; F80 +$1.4M |
| 2805 | Columbus, OH | city | 2012→2013 | rev: state_aid | $76.0M | $134.9M | $58.8M (+77%) | `rule:state-local-aid` | C30 +$37.2M; C89 +$15.6M; C46 +$9.3M |
| 2806 | West Virginia | state+local | 2021→2022 | spend: parks_recreation | $189.5M | $248.3M | $58.8M (+31%) | `rule:current-operations` | E61 +$47.6M; F61 +$14.6M; G61 -$3.5M |
| 2807 | Jacksonville, FL | city | 2012→2013 | rev: sales_tax | $199.8M | $141.1M | -$58.7M (-29%) | `rule:taxes` | T09 -$58.7M |
| 2808 | Iowa | state | 2022→2023 | spend: interest_on_debt | $179.3M | $237.9M | $58.6M (+33%) | `rule:interest-paid` | I89 +$58.6M |
| 2809 | Detroit, MI | city | 2012→2013 | spend: k12_education | $59.2M | $620K | -$58.6M (-99%) | `rule:current-operations` | E12 -$58.6M |
| 2810 | Baltimore, MD | city | 2016→2017 | spend: housing_community_development | $59.2M | $117.8M | $58.6M (+99%) | `rule:capital-outlay` | F50 +$117.8M; E50 -$59.2M |
| 2811 | Tucson, AZ | city | 2022→2023 | spend: parks_recreation | $14.3M | $72.6M | $58.4M (+409%) | `rule:current-operations` | E61 +$56.5M; F61 +$1.9M |
| 2812 | Rhode Island | state+local | 2018→2019 | rev: corporate_income_tax | $118.1M | $176.5M | $58.3M (+49%) | `rule:income-taxes` | T41 +$58.3M |
| 2813 | Rhode Island | state | 2018→2019 | rev: corporate_income_tax | $118.1M | $176.5M | $58.3M (+49%) | `rule:income-taxes` | T41 +$58.3M |
| 2814 | Louisville, KY | city | 2013→2014 | spend: interest_on_debt | $46.8M | $105.1M | $58.3M (+125%) | `rule:census-imputed` | I89 +$58.3M (imputed) |
| 2815 | Boston, MA | city | 2023→2024 | spend: parks_recreation | $158.1M | $216.4M | $58.3M (+37%) | `rule:capital-outlay` | F61 +$52.7M; E61 +$5.5M |
| 2816 | Denver, CO | city | 2019→2020 | rev: state_aid | $186.3M | $244.5M | $58.2M (+31%) | `rule:state-local-aid` | C79 +$90.1M; C30 -$33.7M; C50 -$16.9M |
| 2817 | Oklahoma City, OK | city | 2022→2023 | spend: fire | $141.1M | $199.3M | $58.2M (+41%) | `rule:current-operations` | E24 +$59.3M; F24 -$1.1M |
| 2818 | Jacksonville, FL | city | 2014→2015 | spend: highways | $91.6M | $33.7M | -$57.8M (-63%) | `rule:current-operations` | E44 -$59.7M; F44 +$1.9M |
| 2819 | Mesa, AZ | city | 2016→2017 | spend: government_administration | $42.4M | $100.1M | $57.7M (+136%) | `rule:current-operations` | E23 +$44.3M; E29 +$10.4M; G23 +$1.9M |
| 2820 | Indianapolis, IN | city | 2020→2021 | spend: highways | $111.6M | $169.3M | $57.7M (+52%) | `rule:census-imputed` | E44 +$56.0M; F44 +$1.7M (imputed) |
| 2821 | Salt Lake City, UT | city | 2014→2015 | spend: other | $210.4M | $268.0M | $57.6M (+27%) | `rule:capital-outlay` | F01 +$60.2M; E52 +$11.9M; E01 -$10.6M |
| 2822 | Sacramento, CA | city | 2022→2023 | rev: other_revenue | $108.6M | $166.2M | $57.6M (+53%) | `rule:misc-revenue` | U99 +$39.6M; U50 +$17.5M; U01 -$6.1M |
| 2823 | Jacksonville, FL | city | 2013→2014 | spend: government_administration | $73.4M | $131.0M | $57.6M (+78%) | `rule:current-operations` | E23 +$50.8M; E29 +$12.1M; E31 -$11.5M |
| 2824 | Las Vegas, NV | city | 2012→2013 | rev: local_aid | $108.5M | $50.9M | -$57.6M (-53%) | `rule:state-local-aid` | D89 -$57.7M; D94 +$261K; D30 -$132K |
| 2825 | Minneapolis, MN | city | 2012→2013 | spend: parks_recreation | $81.8M | $139.3M | $57.5M (+70%) | `rule:current-operations` | E61 +$59.8M; F61 -$2.3M |
| 2826 | Minnesota | state | 2013→2014 | spend: parks_recreation | $216.3M | $273.6M | $57.4M (+27%) | `rule:current-operations` | M61 +$47.1M; E61 +$10.5M; G61 -$2.1M |
| 2827 | Oklahoma City, OK | city | 2013→2014 | spend: other | $202.1M | $144.7M | -$57.4M (-28%) | `rule:current-operations` | E89 -$44.7M; E60 -$24.9M; F60 +$9.4M |
| 2828 | Alabama | state | 2022→2023 | rev: local_aid | $157.5M | $214.8M | $57.3M (+36%) | `rule:state-local-aid` | D42 +$32.0M; D21 +$17.7M; D89 +$7.2M |
| 2829 | Charleston, WV | city | 2018→2019 | SPENDING TOTAL | $174.9M | $117.7M | -$57.2M (-33%) | `rule:census-imputed` | F61 -$39.3M (imputed); E80 -$11.8M; F80 -$6.5M |
| 2830 | El Paso, TX | city | 2013→2014 | spend: parks_recreation | $54.5M | $111.7M | $57.2M (+105%) | `rule:capital-outlay` | F61 +$60.6M; E61 -$3.4M |
| 2831 | Detroit, MI | city | 2013→2014 | rev: other_revenue | $84.4M | $141.6M | $57.2M (+68%) | `rule:misc-revenue` | U99 +$64.2M; U20 -$3.5M; U30 -$3.3M |
| 2832 | New Mexico | state+local | 2020→2021 | rev: corporate_income_tax | $95.6M | $152.7M | $57.2M (+60%) | `rule:income-taxes` | T41 +$57.2M |
| 2833 | New Mexico | state | 2020→2021 | rev: corporate_income_tax | $95.6M | $152.7M | $57.2M (+60%) | `rule:income-taxes` | T41 +$57.2M |
| 2834 | Minnesota | state | 2012→2013 | rev: local_aid | $116.3M | $173.5M | $57.2M (+49%) | `rule:state-local-aid` | D46 +$31.3M; D79 +$12.0M; D21 +$11.0M |
| 2835 | Salt Lake City, UT | city | 2019→2020 | rev: other_revenue | $126.0M | $68.9M | -$57.1M (-45%) | `rule:interest-earnings` | U20 -$51.6M; U99 -$5.9M; U01 -$2.2M |
| 2836 | Philadelphia, PA | city | 2013→2014 | spend: interest_on_debt | $216.1M | $158.9M | -$57.1M (-26%) | `rule:interest-paid` | I89 -$57.1M |
| 2837 | San Jose, CA | city | 2019→2020 | rev: federal_aid | $36.5M | $93.5M | $57.0M (+156%) | `rule:federal-relief-2020-2024` | B89 +$73.6M; B01 -$16.4M; B50 -$159K |
| 2838 | San Antonio, TX | city | 2018→2019 | rev: local_aid | $35.2M | $92.1M | $56.9M (+162%) | `rule:state-local-aid` | D21 +$42.3M; D89 +$10.6M; D46 +$5.6M |
| 2839 | Maryland | state | 2017→2018 | rev: local_aid | $119.6M | $176.4M | $56.9M (+48%) | `rule:state-local-aid` | D94 +$40.0M; D46 +$9.3M; D89 +$6.9M |
| 2840 | Charleston, SC | city | 2022→2023 | rev: other_revenue | $52.0M | $108.9M | $56.8M (+109%) | `rule:census-imputed` | U20 +$31.5M; U50 +$23.4M (imputed); U30 +$1.2M (imputed) |
| 2841 | Portland, OR | city | 2016→2017 | spend: housing_community_development | $84.6M | $141.3M | $56.7M (+67%) | `rule:capital-outlay` | F50 +$38.8M; E50 +$17.9M |
| 2842 | Idaho | state | 2018→2019 | spend: health | $184.9M | $241.6M | $56.7M (+31%) | `rule:current-operations` | E32 +$31.4M; G32 +$23.8M; M32 +$1.5M |
| 2843 | Charlotte, NC | city | 2018→2019 | rev: federal_aid | $41.6M | $98.3M | $56.7M (+136%) | `rule:federal-aid` | B94 +$37.6M; B01 +$18.3M; B89 +$667K |
| 2844 | Maine | state | 2022→2023 | spend: interest_on_debt | $139.4M | $196.1M | $56.7M (+41%) | `rule:interest-paid` | I89 +$56.7M |
| 2845 | Arizona | state | 2023→2024 | spend: housing_community_development | $165.0M | $221.7M | $56.7M (+34%) | `rule:current-operations` | E50 +$43.4M; M50 +$13.2M; F50 +$127K |
| 2846 | Denver, CO | city | 2011→2012 | spend: housing_community_development | $131.0M | $74.4M | -$56.6M (-43%) | `rule:current-operations` | E50 -$42.1M; F50 -$14.5M |
| 2847 | Atlanta, GA | city | 2016→2017 | spend: police | $184.1M | $240.7M | $56.6M (+31%) | `rule:current-operations` | E62 +$48.8M; G62 +$8.0M; F62 -$211K |
| 2848 | Los Angeles, CA | city | 2019→2020 | spend: housing_community_development | $213.3M | $269.9M | $56.6M (+27%) | `rule:current-operations` | E50 +$61.1M; M50 -$4.5M |
| 2849 | Newark, NJ | city | 2017→2018 | spend: housing_community_development | $202.6M | $146.1M | -$56.5M (-28%) | `rule:capital-outlay` | F50 -$48.2M; E50 -$8.4M; M50 +$134K |
| 2850 | Providence, RI | city | 2022→2023 | spend: other | $87.3M | $143.8M | $56.5M (+65%) | `rule:capital-outlay` | F89 +$43.3M; E89 +$13.0M; E66 -$170K |
| 2851 | Louisville, KY | city | 2023→2024 | rev: other_taxes | $132.5M | $188.9M | $56.5M (+43%) | `rule:taxes` | T99 +$87.5M; T19 -$39.5M; T12 +$8.3M |
| 2852 | Jacksonville, FL | city | 2013→2014 | spend: highways | $148.0M | $91.6M | -$56.4M (-38%) | `rule:current-operations` | E44 -$46.3M; F44 -$10.2M |
| 2853 | Rhode Island | state+local | 2023→2024 | spend: hospitals | $69.4M | $125.8M | $56.4M (+81%) | `rule:current-operations` | E36 +$56.3M; F36 +$111K |
| 2854 | Rhode Island | state | 2023→2024 | spend: hospitals | $69.4M | $125.8M | $56.4M (+81%) | `rule:current-operations` | E36 +$56.3M; F36 +$111K |
| 2855 | Philadelphia, PA | city | 2020→2021 | spend: natural_resources | $0K | $56.4M | $56.4M (new) | `rule:current-operations` | E59 +$56.4M |
| 2856 | Anchorage, AK | city | 2011→2012 | rev: charges_fees | $137.1M | $193.4M | $56.3M (+41%) | `rule:charges` | A89 +$41.3M; A44 +$14.6M; A60 -$8.3M |
| 2857 | Indianapolis, IN | city | 2019→2020 | rev: federal_aid | $66.5M | $122.7M | $56.2M (+84%) | `rule:federal-relief-2020-2024` | B94 +$42.3M; B01 +$38.3M; B89 -$24.4M |
| 2858 | Honolulu, HI | city | 2015→2016 | rev: other_revenue | $164.5M | $108.4M | -$56.1M (-34%) | `rule:misc-revenue` | U99 -$64.2M; U20 +$5.5M; U01 +$2.3M |
| 2859 | New Orleans, LA | city | 2019→2020 | spend: parks_recreation | $123.6M | $67.5M | -$56.1M (-45%) | `rule:current-operations` | E61 -$47.8M; F61 -$8.2M; G61 -$132K |
| 2860 | Minneapolis, MN | city | 2015→2016 | spend: highways | $130.4M | $186.5M | $56.1M (+43%) | `rule:capital-outlay` | F44 +$53.2M; E44 +$2.9M |
| 2861 | Virginia Beach, VA | city | 2023→2024 | rev: federal_aid | $96.7M | $40.7M | -$56.0M (-58%) | `rule:federal-relief-2020-2024` | B89 -$56.0M |
| 2862 | New Mexico | state+local | 2018→2019 | spend: housing_community_development | $126.7M | $182.7M | $56.0M (+44%) | `rule:current-operations` | E50 +$48.6M; F50 +$7.4M; G50 -$43K |
| 2863 | Fresno, CA | city | 2023→2024 | rev: other_revenue | $23.6M | $79.5M | $55.9M (+237%) | `rule:interest-earnings` | U20 +$35.5M; U99 +$22.0M; U11 -$1.7M |
| 2864 | Kansas City, MO | city | 2012→2013 | spend: highways | $150.6M | $94.8M | -$55.8M (-37%) | `rule:capital-outlay` | F44 -$72.0M; E44 +$16.2M |
| 2865 | Oklahoma City, OK | city | 2020→2021 | spend: sewerage_solid_waste | $87.3M | $143.0M | $55.8M (+64%) | `rule:census-imputed` | E80 +$40.1M (imputed); E81 +$16.9M; G81 -$1.2M |
| 2866 | Anchorage, AK | city | 2018→2019 | rev: other_revenue | $38.3M | $94.0M | $55.7M (+145%) | `rule:interest-earnings` | U20 +$46.4M; U99 +$9.3M; U30 +$1.3M |
| 2867 | District of Columbia | state+local | 2017→2018 | spend: corrections | $197.2M | $252.8M | $55.6M (+28%) | `rule:current-operations` | E04 +$56.3M; F04 -$729K; G04 +$51K |
| 2868 | Mississippi | state | 2012→2013 | rev: local_aid | $84.2M | $139.7M | $55.5M (+66%) | `rule:state-local-aid` | D46 +$66.8M; D89 -$11.3M; D21 +$35K |
| 2869 | Texas | state | 2018→2019 | spend: sewerage_solid_waste | $79.0M | $134.4M | $55.4M (+70%) | `rule:current-operations` | E80 +$51.7M; E81 +$3.5M; F81 +$253K |
| 2870 | Nevada | state | 2021→2022 | spend: housing_community_development | $21.2M | $76.5M | $55.3M (+261%) | `rule:current-operations` | M50 +$44.8M; E50 +$10.5M; F50 +$10K |
| 2871 | Phoenix, AZ | city | 2018→2019 | spend: parks_recreation | $176.7M | $231.9M | $55.2M (+31%) | `rule:current-operations` | E61 +$37.3M; F61 +$18.6M; G61 -$630K |
| 2872 | Detroit, MI | city | 2022→2023 | spend: parks_recreation | $57.8M | $113.0M | $55.2M (+96%) | `rule:capital-outlay` | F61 +$37.6M; E61 +$17.6M |
| 2873 | Minneapolis, MN | city | 2016→2017 | rev: state_aid | $92.0M | $147.0M | $55.0M (+60%) | `rule:state-local-aid` | C89 +$54.5M; C80 +$311K; C30 +$179K |
| 2874 | Atlanta, GA | city | 2023→2024 | rev: other_revenue | $98.0M | $152.9M | $54.9M (+56%) | `rule:interest-earnings` | U20 +$47.4M; U40 +$5.5M; U50 +$2.6M |
| 2875 | San Antonio, TX | city | 2012→2013 | spend: parks_recreation | $116.8M | $171.6M | $54.9M (+47%) | `rule:capital-outlay` | F61 +$26.0M; G61 +$20.9M; E61 +$7.9M |
| 2876 | Des Moines, IA | city | 2022→2023 | spend: other | $117.2M | $171.9M | $54.7M (+47%) | `rule:capital-outlay` | F01 +$31.8M; F60 +$5.9M; E66 +$4.8M |
| 2877 | San Jose, CA | city | 2018→2019 | spend: parks_recreation | $145.9M | $200.6M | $54.7M (+37%) | `rule:capital-outlay` | F61 +$47.7M; E61 +$7.0M |
| 2878 | Las Vegas, NV | city | 2018→2019 | spend: other | $77.5M | $132.1M | $54.7M (+71%) | `rule:capital-outlay` | F89 +$30.9M; M89 +$13.1M; E89 +$8.0M |
| 2879 | Denver, CO | city | 2021→2022 | spend: fire | $124.6M | $179.2M | $54.6M (+44%) | `rule:current-operations` | E24 +$51.0M; F24 +$3.7M |
| 2880 | North Dakota | state+local | 2016→2017 | spend: corrections | $174.0M | $228.6M | $54.6M (+31%) | `rule:capital-outlay` | F04 +$43.9M; E04 +$11.9M; E05 -$1.3M |
| 2881 | Minneapolis, MN | city | 2020→2021 | spend: government_administration | $152.6M | $98.0M | -$54.6M (-36%) | `rule:capital-outlay` | F31 -$54.4M; E23 -$3.4M; E29 +$2.0M |
| 2882 | Detroit, MI | city | 2020→2021 | spend: health | $75.8M | $130.4M | $54.6M (+72%) | `rule:pandemic-programs` | E32 +$53.9M; G32 +$662K |
| 2883 | San Diego, CA | city | 2022→2023 | rev: state_aid | $82.2M | $136.8M | $54.6M (+66%) | `rule:state-local-aid` | C89 +$54.6M |
| 2884 | Las Vegas, NV | city | 2022→2023 | rev: other_revenue | $142.4M | $87.8M | -$54.5M (-38%) | `rule:misc-revenue` | U01 -$46.4M; U20 +$15.5M; U11 -$14.1M |
| 2885 | Idaho | state+local | 2016→2017 | spend: fire | $173.4M | $227.7M | $54.3M (+31%) | `rule:current-operations` | E24 +$40.5M; G24 +$9.2M; F24 +$4.6M |
| 2886 | Manchester, NH | city | 2014→2015 | rev: local_aid | $65.5M | $11.2M | -$54.3M (-83%) | `rule:state-local-aid` | D21 -$51.3M; D94 -$1.1M; D50 -$993K |
| 2887 | Las Vegas, NV | city | 2015→2016 | spend: sewerage_solid_waste | $117.5M | $63.2M | -$54.3M (-46%) | `rule:capital-outlay` | F80 -$58.9M; E80 +$3.1M; E81 +$1.5M |
| 2888 | Louisville, KY | city | 2022→2023 | spend: police | $207.6M | $153.4M | -$54.2M (-26%) | `finding:louisville-police-and-highways` | E62 -$49.9M; F62 -$4.3M |
| 2889 | Wichita, KS | city | 2017→2018 | spend: highways | $86.3M | $32.1M | -$54.2M (-63%) | `rule:census-imputed` | F44 -$66.0M (imputed); E44 +$11.8M (imputed) |
| 2890 | Minneapolis, MN | city | 2012→2013 | rev: local_aid | $18.4M | $72.5M | $54.1M (+295%) | `rule:state-local-aid` | D89 +$54.1M |
| 2891 | Maine | state | 2019→2020 | spend: interest_on_debt | $130.3M | $184.4M | $54.1M (+42%) | `rule:interest-paid` | I89 +$54.1M |
| 2892 | Des Moines, IA | city | 2020→2021 | spend: highways | $85.6M | $31.5M | -$54.1M (-63%) | `rule:capital-outlay` | F44 -$53.3M; E44 -$804K |
| 2893 | Phoenix, AZ | city | 2015→2016 | rev: property_tax | $188.2M | $242.3M | $54.1M (+29%) | `rule:taxes` | T01 +$54.1M |
| 2894 | Wyoming | state+local | 2023→2024 | spend: parks_recreation | $164.2M | $218.3M | $54.0M (+33%) | `rule:capital-outlay` | F61 +$36.6M; E61 +$17.4M |
| 2895 | San Diego, CA | city | 2017→2018 | rev: state_aid | $41.7M | $95.5M | $53.9M (+129%) | `rule:state-local-aid` | C89 +$38.6M; C46 +$15.2M; C30 +$202K |
| 2896 | Florida | state | 2022→2023 | spend: parks_recreation | $198.4M | $252.3M | $53.8M (+27%) | `rule:current-operations` | E61 +$45.3M; F61 +$8.6M |
| 2897 | Sacramento, CA | city | 2012→2013 | rev: property_tax | $198.7M | $144.9M | -$53.8M (-27%) | `rule:taxes` | T01 -$53.8M |
| 2898 | Hawaii | state+local | 2014→2015 | rev: corporate_income_tax | $126.0M | $72.2M | -$53.8M (-43%) | `rule:income-taxes` | T41 -$53.8M |
| 2899 | Hawaii | state | 2014→2015 | rev: corporate_income_tax | $126.0M | $72.2M | -$53.8M (-43%) | `rule:income-taxes` | T41 -$53.8M |
| 2900 | Philadelphia, PA | city | 2014→2015 | spend: fire | $206.9M | $260.7M | $53.8M (+26%) | `rule:current-operations` | E24 +$53.6M; F24 +$170K |
| 2901 | Newark, NJ | city | 2016→2017 | spend: sewerage_solid_waste | $126.4M | $72.6M | -$53.8M (-43%) | `rule:census-imputed` | M80 -$39.7M (imputed); F80 -$9.9M (imputed); E81 -$4.2M (imputed) |
| 2902 | Jacksonville, FL | city | 2018→2019 | spend: corrections | $54.0M | $236K | -$53.8M (-100%) | `rule:current-operations` | E04 -$53.8M |
| 2903 | Dallas, TX | city | 2018→2019 | rev: other_revenue | $179.7M | $233.3M | $53.7M (+30%) | `rule:interest-earnings` | U20 +$55.5M; U01 +$12.9M; U99 -$8.2M |
| 2904 | Nashville, TN | city | 2014→2015 | spend: parks_recreation | $168.7M | $222.4M | $53.6M (+32%) | `rule:capital-outlay` | F61 +$37.4M; E61 +$12.4M; G61 +$3.8M |
| 2905 | Idaho | state | 2021→2022 | spend: interest_on_debt | $140.9M | $87.4M | -$53.5M (-38%) | `rule:interest-paid` | I89 -$53.5M |
| 2906 | Sacramento, CA | city | 2022→2023 | spend: highways | $87.3M | $140.8M | $53.5M (+61%) | `rule:capital-outlay` | F44 +$50.4M; E44 +$3.2M |
| 2907 | Minnesota | state | 2023→2024 | rev: local_aid | $195.7M | $249.1M | $53.4M (+27%) | `rule:state-local-aid` | D79 +$29.6M; D46 +$11.5M; D21 +$11.2M |
| 2908 | Boston, MA | city | 2015→2016 | rev: other_taxes | $186.0M | $239.4M | $53.3M (+29%) | `rule:taxes` | T19 +$41.0M; T29 +$12.9M; T27 -$978K |
| 2909 | Wyoming | state+local | 2023→2024 | spend: sewerage_solid_waste | $199.8M | $253.1M | $53.3M (+27%) | `rule:capital-outlay` | F80 +$32.9M; E81 +$16.7M; E80 +$2.4M |
| 2910 | Columbus, OH | city | 2012→2013 | spend: fire | $183.2M | $236.5M | $53.3M (+29%) | `rule:current-operations` | E24 +$50.0M; F24 +$4.3M; G24 -$1.0M |
| 2911 | Charlotte, NC | city | 2012→2013 | spend: parks_recreation | $28.1M | $81.2M | $53.1M (+189%) | `rule:current-operations` | E61 +$49.0M; M61 +$4.9M; F61 -$920K |
| 2912 | Louisville, KY | city | 2019→2020 | spend: k12_education | $111.5M | $58.5M | -$53.0M (-48%) | `rule:capital-outlay` | G12 -$42.6M; E12 -$10.4M; F12 +$39K |
| 2913 | Las Vegas, NV | city | 2021→2022 | rev: local_aid | $39.0M | $92.0M | $53.0M (+136%) | `rule:state-local-aid` | D89 +$57.8M; D30 -$3.1M; D46 -$1.7M |
| 2914 | Idaho | state+local | 2018→2019 | spend: fire | $196.4M | $249.2M | $52.8M (+27%) | `rule:current-operations` | E24 +$48.2M; F24 +$2.6M; G24 +$2.0M |
| 2915 | Hawaii | state | 2023→2024 | spend: natural_resources | $146.9M | $199.6M | $52.7M (+36%) | `rule:current-operations` | E59 +$42.2M; F59 +$13.5M; M59 -$3.0M |
| 2916 | Nebraska | state+local | 2014→2015 | spend: housing_community_development | $163.6M | $216.3M | $52.6M (+32%) | `rule:current-operations` | E50 +$49.9M; F50 +$3.9M; G50 -$1.1M |
| 2917 | Anchorage, AK | city | 2019→2020 | spend: health | $23.6M | $76.2M | $52.6M (+223%) | `rule:pandemic-programs` | E32 +$52.6M |
| 2918 | Minneapolis, MN | city | 2012→2013 | rev: state_aid | $125.3M | $72.7M | -$52.6M (-42%) | `rule:state-local-aid` | C89 -$51.5M; C80 -$919K; C30 -$189K |
| 2919 | Tennessee | state | 2023→2024 | spend: parks_recreation | $171.4M | $223.9M | $52.5M (+31%) | `rule:current-operations` | E61 +$40.9M; M61 +$14.3M; F61 -$2.7M |
| 2920 | Louisville, KY | city | 2021→2022 | spend: parks_recreation | $17.3M | $69.6M | $52.3M (+302%) | `rule:current-operations` | E61 +$56.1M; G61 -$3.8M; F61 +$91K |
| 2921 | District of Columbia | state+local | 2016→2017 | spend: corrections | $144.9M | $197.2M | $52.3M (+36%) | `rule:current-operations` | E04 +$54.0M; F04 -$1.6M; E05 -$178K |
| 2922 | Seattle, WA | city | 2012→2013 | spend: parks_recreation | $141.2M | $193.5M | $52.3M (+37%) | `rule:capital-outlay` | E61 +$24.1M; F61 +$21.7M; G61 +$6.5M |
| 2923 | Maine | state | 2014→2015 | spend: hospitals | $146.1M | $94.0M | -$52.1M (-36%) | `rule:current-operations` | E36 -$52.1M; G36 -$26K |
| 2924 | Charleston, WV | city | 2022→2023 | SPENDING TOTAL | $148.2M | $200.2M | $52.0M (+35%) | `rule:current-operations` | E24 +$21.2M; E62 +$19.7M; F89 -$11.4M |
| 2925 | New Hampshire | state+local | 2021→2022 | spend: natural_resources | $49.0M | $100.8M | $51.8M (+106%) | `rule:current-operations` | E59 +$44.9M; F59 +$9.8M; G59 -$2.9M |
| 2926 | Oklahoma City, OK | city | 2013→2014 | spend: government_administration | $53.0M | $104.7M | $51.7M (+98%) | `rule:current-operations` | E29 +$43.4M; E23 +$9.7M; F29 -$2.0M |
| 2927 | Portland, OR | city | 2012→2013 | rev: other_taxes | $185.5M | $237.3M | $51.7M (+28%) | `rule:taxes` | T15 +$23.5M; T19 +$15.2M; T29 +$7.4M |
| 2928 | Indianapolis, IN | city | 2021→2022 | spend: government_administration | $173.3M | $225.0M | $51.7M (+30%) | `rule:census-imputed` | E25 +$49.9M (imputed); E23 +$1.0M; E29 +$700K |
| 2929 | Memphis, TN | city | 2020→2021 | rev: local_aid | $49.3M | $101.0M | $51.7M (+105%) | `rule:state-local-aid` | D89 +$51.7M |
| 2930 | Wichita, KS | city | 2012→2013 | spend: other | $109.7M | $161.4M | $51.7M (+47%) | `rule:capital-outlay` | F01 +$37.4M; F89 +$15.2M; E89 -$2.5M |
| 2931 | Atlanta, GA | city | 2022→2023 | rev: other_revenue | $46.5M | $98.0M | $51.5M (+111%) | `rule:interest-earnings` | U20 +$30.9M; U99 +$6.9M; U40 +$6.2M |
| 2932 | Jacksonville, FL | city | 2021→2022 | spend: sewerage_solid_waste | $201.0M | $252.5M | $51.5M (+26%) | `rule:current-operations` | E80 +$39.2M; E81 +$12.3M; F80 +$53K |
| 2933 | Omaha, NE | city | 2020→2021 | spend: highways | $145.9M | $94.4M | -$51.5M (-35%) | `rule:capital-outlay` | F44 -$54.7M; E44 +$6.3M; G44 -$3.1M |
| 2934 | Milwaukee, WI | city | 2013→2014 | spend: highways | $126.6M | $178.0M | $51.4M (+41%) | `rule:current-operations` | E44 +$40.7M; F44 +$10.6M |
| 2935 | Sacramento, CA | city | 2023→2024 | rev: other_revenue | $166.2M | $217.5M | $51.3M (+31%) | `rule:misc-revenue` | U99 +$34.0M; U20 +$22.9M; U50 -$7.6M |
| 2936 | Fort Worth, TX | city | 2021→2022 | rev: federal_aid | $156.9M | $105.6M | -$51.3M (-33%) | `rule:federal-relief-2020-2024` | B89 -$51.3M |
| 2937 | Minneapolis, MN | city | 2014→2015 | spend: housing_community_development | $148.4M | $199.6M | $51.3M (+35%) | `rule:current-operations` | E50 +$51.3M |
| 2938 | San Antonio, TX | city | 2018→2019 | spend: k12_education | $52.2M | $103.4M | $51.3M (+98%) | `rule:current-operations` | E12 +$50.4M; F12 +$520K; G12 +$365K |
| 2939 | Dallas, TX | city | 2017→2018 | rev: other_revenue | $128.4M | $179.7M | $51.3M (+40%) | `rule:misc-revenue` | U01 +$30.6M; U20 +$8.0M; U11 +$7.9M |
| 2940 | Omaha, NE | city | 2016→2017 | spend: sewerage_solid_waste | $56.8M | $108.0M | $51.2M (+90%) | `rule:capital-outlay` | F80 +$41.1M; E80 +$8.2M; G80 +$1.3M |
| 2941 | Montana | state+local | 2017→2018 | rev: corporate_income_tax | $124.8M | $176.0M | $51.1M (+41%) | `rule:income-taxes` | T41 +$51.1M |
| 2942 | Montana | state | 2017→2018 | rev: corporate_income_tax | $124.8M | $176.0M | $51.1M (+41%) | `rule:income-taxes` | T41 +$51.1M |
| 2943 | Billings, MT | city | 2016→2017 | DEBT | $147.2M | $198.4M | $51.1M (+35%) | `rule:borrowing` | 49U +$55.6M; 44T -$4.5M |
| 2944 | Louisville, KY | city | 2012→2013 | spend: interest_on_debt | $97.8M | $46.8M | -$51.0M (-52%) | `rule:census-imputed` | I89 -$51.0M (imputed) |
| 2945 | Arkansas | state+local | 2018→2019 | spend: housing_community_development | $198.0M | $248.9M | $50.9M (+26%) | `rule:current-operations` | E50 +$34.4M; F50 +$17.8M; G50 -$1.2M |
| 2946 | Tucson, AZ | city | 2012→2013 | spend: housing_community_development | $74.3M | $125.2M | $50.9M (+68%) | `rule:current-operations` | E50 +$52.4M; F50 -$1.5M; G50 -$7K |
| 2947 | Colorado | state | 2016→2017 | spend: police | $192.4M | $243.3M | $50.9M (+26%) | `rule:current-operations` | E62 +$49.4M; M62 +$1.6M; G62 -$1.0M |
| 2948 | San Jose, CA | city | 2022→2023 | rev: state_aid | $83.6M | $134.4M | $50.9M (+61%) | `rule:state-local-aid` | C89 +$50.9M |
| 2949 | Albuquerque, NM | city | 2021→2022 | rev: state_aid | $88.1M | $37.3M | -$50.8M (-58%) | `rule:state-local-aid` | C79 -$27.9M; C89 -$9.8M; C30 -$4.9M |
| 2950 | Ohio | state | 2022→2023 | spend: parks_recreation | $117.4M | $168.2M | $50.8M (+43%) | `rule:current-operations` | E61 +$29.7M; F61 +$21.3M; M61 -$171K |
| 2951 | Huntsville, AL | city | 2021→2022 | spend: parks_recreation | $27.1M | $77.9M | $50.8M (+188%) | `rule:capital-outlay` | F61 +$43.1M; E61 +$7.7M |
| 2952 | Boston, MA | city | 2016→2017 | rev: other_revenue | $159.5M | $210.2M | $50.8M (+32%) | `rule:misc-revenue` | U99 +$24.7M; U20 +$11.2M; U40 +$9.5M |
| 2953 | South Dakota | state | 2020→2021 | spend: health | $106.0M | $156.6M | $50.7M (+48%) | `rule:current-operations` | E32 +$49.5M; F32 +$968K; M32 +$215K |
| 2954 | Las Vegas, NV | city | 2019→2020 | spend: other | $132.1M | $182.8M | $50.7M (+38%) | `rule:census-imputed` | F89 +$47.9M (imputed); E89 +$1.5M (imputed); E66 +$801K (imputed) |
| 2955 | Alabama | state | 2014→2015 | rev: local_aid | $142.0M | $192.6M | $50.6M (+36%) | `rule:state-local-aid` | D46 +$42.2M; D42 -$21.3M; D79 +$21.1M |
| 2956 | Burlington, VT | city | 2021→2022 | REVENUE TOTAL | $143.4M | $193.9M | $50.5M (+35%) | `rule:charges` | C89 +$30.1M; B89 +$24.0M; B01 -$18.0M |
| 2957 | New Orleans, LA | city | 2015→2016 | spend: police | $136.6M | $86.1M | -$50.5M (-37%) | `rule:current-operations` | E62 -$53.0M; F62 +$2.5M |
| 2958 | Albuquerque, NM | city | 2018→2019 | spend: housing_community_development | $0K | $50.4M | $50.4M (new) | `rule:current-operations` | E50 +$44.1M; F50 +$6.3M |
| 2959 | Oklahoma City, OK | city | 2015→2016 | spend: other | $190.5M | $240.9M | $50.4M (+26%) | `rule:current-operations` | E89 +$47.8M; G89 +$6.7M; F60 -$6.6M |
| 2960 | Idaho | state | 2023→2024 | spend: hospitals | $86.3M | $36.0M | -$50.3M (-58%) | `rule:pandemic-programs` | E36 -$49.6M; F36 -$582K; M36 -$86K |
| 2961 | Sacramento, CA | city | 2019→2020 | spend: sewerage_solid_waste | $171.3M | $121.0M | -$50.3M (-29%) | `rule:current-operations` | M81 -$55.2M; E80 +$3.2M; E81 +$1.9M |
| 2962 | Salt Lake City, UT | city | 2021→2022 | spend: health | $58.1M | $7.8M | -$50.3M (-87%) | `rule:current-operations` | E32 -$49.8M; M32 -$246K; G32 -$208K |
| 2963 | Honolulu, HI | city | 2013→2014 | spend: interest_on_debt | $155.4M | $205.6M | $50.2M (+32%) | `rule:interest-paid` | I89 +$50.2M |
| 2964 | New Hampshire | state | 2021→2022 | spend: natural_resources | $45.4M | $95.6M | $50.2M (+111%) | `rule:current-operations` | E59 +$43.9M; F59 +$9.1M; G59 -$2.9M |
| 2965 | Sioux Falls, SD | city | 2019→2020 | rev: federal_aid | $23.9M | $74.0M | $50.2M (+210%) | `rule:federal-relief-2020-2024` | B42 +$48.4M; B89 +$1.9M; B79 -$1.7M |
| 2966 | Sacramento, CA | city | 2016→2017 | rev: state_aid | $77.8M | $27.6M | -$50.2M (-64%) | `rule:state-local-aid` | C30 -$28.1M; C89 -$21.6M; C80 +$2.2M |
| 2967 | San Antonio, TX | city | 2011→2012 | rev: federal_aid | $90.0M | $140.2M | $50.2M (+56%) | `rule:federal-aid` | B21 +$67.2M; B89 -$19.7M; B50 +$4.1M |
| 2968 | Oklahoma City, OK | city | 2014→2015 | spend: government_administration | $104.7M | $54.6M | -$50.2M (-48%) | `rule:current-operations` | E29 -$42.5M; E23 -$10.3M; E25 +$2.7M |
| 2969 | Austin, TX | city | 2011→2012 | spend: highways | $113.8M | $164.0M | $50.1M (+44%) | `rule:capital-outlay` | F44 +$47.8M; E44 +$2.5M; G44 -$224K |
| 2970 | Tucson, AZ | city | 2016→2017 | spend: police | $155.9M | $206.0M | $50.1M (+32%) | `rule:current-operations` | E62 +$48.8M; G62 +$1.3M |
| 2971 | Virginia | state | 2014→2015 | spend: sewerage_solid_waste | $53.7M | $3.6M | -$50.1M (-93%) | `rule:current-operations` | E80 -$39.6M; M80 -$7.3M; M81 -$1.9M |
| 2972 | Virginia | state | 2018→2019 | spend: housing_community_development | $163.9M | $213.9M | $50.1M (+31%) | `rule:current-operations` | E50 +$42.1M; M50 +$7.9M; F50 +$31K |
| 2973 | West Virginia | state+local | 2012→2013 | rev: corporate_income_tax | $192.4M | $242.4M | $50.0M (+26%) | `rule:income-taxes` | T41 +$50.0M |
| 2974 | West Virginia | state | 2012→2013 | rev: corporate_income_tax | $192.4M | $242.4M | $50.0M (+26%) | `rule:income-taxes` | T41 +$50.0M |
| 2975 | Tucson, AZ | city | 2016→2017 | spend: other | $132.6M | $82.6M | -$50.0M (-38%) | `rule:current-operations` | E89 -$48.1M; F89 -$6.6M; E01 +$6.3M |
| 2976 | Oklahoma City, OK | city | 2020→2021 | spend: highways | $117.1M | $67.2M | -$50.0M (-43%) | `rule:capital-outlay` | F44 -$37.1M; E44 -$7.3M; G44 -$5.5M |
| 2977 | New Orleans, LA | city | 2011→2012 | rev: other_revenue | $140.8M | $90.8M | -$49.9M (-35%) | `rule:misc-revenue` | U01 -$46.4M; U99 +$18.5M; U40 -$16.4M |
| 2978 | Manchester, NH | city | 2013→2014 | rev: local_aid | $15.7M | $65.5M | $49.8M (+317%) | `rule:state-local-aid` | D21 +$48.7M; D50 +$993K; D94 +$68K |
| 2979 | Charleston, SC | city | 2021→2022 | rev: other_taxes | $110.2M | $160.0M | $49.8M (+45%) | `rule:census-imputed` | T29 +$59.1M (imputed); T28 -$9.0M (imputed); T15 -$4.2M (imputed) |
| 2980 | Albuquerque, NM | city | 2018→2019 | rev: sales_tax | $193.8M | $243.5M | $49.6M (+26%) | `rule:taxes` | T09 +$49.6M |
| 2981 | Indianapolis, IN | city | 2012→2013 | rev: other_revenue | $149.9M | $100.4M | -$49.5M (-33%) | `rule:misc-revenue` | U99 -$37.5M; U40 -$22.4M; U20 +$7.4M |
| 2982 | San Antonio, TX | city | 2019→2020 | spend: housing_community_development | $68.7M | $118.2M | $49.5M (+72%) | `rule:current-operations` | E50 +$49.9M; F50 -$731K; G50 +$323K |
| 2983 | New Orleans, LA | city | 2019→2020 | spend: highways | $83.2M | $33.8M | -$49.4M (-59%) | `rule:current-operations` | E44 -$49.4M |
| 2984 | El Paso, TX | city | 2014→2015 | spend: parks_recreation | $111.7M | $62.3M | -$49.4M (-44%) | `rule:capital-outlay` | F61 -$57.3M; E61 +$7.0M; G61 +$825K |
| 2985 | San Diego, CA | city | 2016→2017 | spend: interest_on_debt | $114.6M | $164.0M | $49.4M (+43%) | `rule:interest-paid` | I89 +$49.4M |
| 2986 | Omaha, NE | city | 2018→2019 | spend: highways | $80.5M | $129.8M | $49.3M (+61%) | `rule:capital-outlay` | F44 +$33.5M; E44 +$16.1M; G44 -$238K |
| 2987 | Huntsville, AL | city | 2014→2015 | spend: other | $130.6M | $179.9M | $49.3M (+38%) | `rule:capital-outlay` | F89 +$62.5M; M89 -$17.4M; G03 +$2.1M |
| 2988 | Fresno, CA | city | 2022→2023 | rev: other_taxes | $69.6M | $118.8M | $49.3M (+71%) | `rule:taxes` | T99 +$45.7M; T28 +$4.5M; T29 -$2.4M |
| 2989 | Los Angeles, CA | city | 2016→2017 | spend: housing_community_development | $193.9M | $243.1M | $49.2M (+25%) | `rule:capital-outlay` | F50 +$31.6M; E50 +$14.2M; G50 +$3.4M |
| 2990 | Louisville, KY | city | 2013→2014 | spend: k12_education | $54.2M | $5.0M | -$49.2M (-91%) | `rule:census-imputed` | E12 -$28.5M (imputed); G12 -$20.7M (imputed) |
| 2991 | Jacksonville, FL | city | 2019→2020 | spend: highways | $92.8M | $43.7M | -$49.1M (-53%) | `rule:capital-outlay` | F44 -$50.3M; E44 +$1.1M |
| 2992 | Minneapolis, MN | city | 2011→2012 | rev: state_aid | $76.2M | $125.3M | $49.0M (+64%) | `rule:state-local-aid` | C89 +$48.6M; C80 +$919K; C30 -$326K |
| 2993 | Charlotte, NC | city | 2013→2014 | rev: state_aid | $184.4M | $135.4M | -$49.0M (-27%) | `rule:state-local-aid` | C89 -$40.3M; C94 -$10.8M; C50 +$1.3M |
| 2994 | San Antonio, TX | city | 2022→2023 | spend: housing_community_development | $144.4M | $95.5M | -$48.9M (-34%) | `rule:pandemic-programs` | E50 -$49.3M; F50 +$434K |
| 2995 | Anchorage, AK | city | 2021→2022 | spend: health | $122.8M | $73.9M | -$48.9M (-40%) | `rule:pandemic-programs` | E32 -$48.9M |
| 2996 | El Paso, TX | city | 2012→2013 | spend: other | $133.8M | $182.5M | $48.8M (+36%) | `rule:capital-outlay` | F01 +$22.1M; F89 +$15.2M; E89 +$9.7M |
| 2997 | Newark, NJ | city | 2017→2018 | rev: local_aid | $146.3M | $97.7M | -$48.6M (-33%) | `rule:state-local-aid` | D30 -$24.9M; D89 -$9.0M; D91 -$8.7M |
| 2998 | San Antonio, TX | city | 2020→2021 | rev: local_aid | $80.4M | $128.9M | $48.5M (+60%) | `rule:state-local-aid` | D89 +$113.5M; D21 -$40.3M; D46 -$15.9M |
| 2999 | Seattle, WA | city | 2019→2020 | rev: state_aid | $172.3M | $220.8M | $48.4M (+28%) | `rule:state-local-aid` | C79 +$25.2M; C80 +$15.3M; C46 +$7.2M |
| 3000 | Omaha, NE | city | 2011→2012 | spend: parks_recreation | $75.9M | $27.5M | -$48.4M (-64%) | `rule:capital-outlay` | F61 -$41.2M; E61 -$7.2M; G61 +$174K |
| 3001 | Anchorage, AK | city | 2021→2022 | rev: other_revenue | $105.6M | $57.2M | -$48.4M (-46%) | `rule:interest-earnings` | U20 -$50.0M; U99 -$4.2M; U11 +$3.3M |
| 3002 | Anchorage, AK | city | 2022→2023 | rev: federal_aid | $78.2M | $29.9M | -$48.3M (-62%) | `rule:federal-relief-2020-2024` | B89 -$48.3M |
| 3003 | Virginia Beach, VA | city | 2012→2013 | spend: other | $137.5M | $89.5M | -$48.0M (-35%) | `rule:capital-outlay` | G89 -$33.0M; E89 -$15.8M; E52 +$571K |
| 3004 | Newark, NJ | city | 2020→2021 | rev: other_taxes | $69.7M | $21.7M | -$48.0M (-69%) | `rule:taxes` | T99 -$54.8M; T29 +$4.8M; T19 +$2.1M |
| 3005 | Memphis, TN | city | 2020→2021 | rev: sales_tax | $153.1M | $201.0M | $48.0M (+31%) | `rule:taxes` | T09 +$48.0M |
| 3006 | Milwaukee, WI | city | 2016→2017 | spend: sewerage_solid_waste | $89.7M | $137.7M | $48.0M (+53%) | `rule:capital-outlay` | F80 +$31.6M; E80 +$11.0M; E81 +$5.4M |
| 3007 | San Antonio, TX | city | 2020→2021 | spend: housing_community_development | $118.2M | $166.1M | $47.9M (+41%) | `rule:pandemic-programs` | E50 +$48.1M; G50 -$512K; F50 +$376K |
| 3008 | Austin, TX | city | 2014→2015 | rev: other_revenue | $115.7M | $163.6M | $47.9M (+41%) | `rule:misc-revenue` | U01 +$30.3M; U99 +$7.1M; U11 +$5.7M |
| 3009 | Louisville, KY | city | 2023→2024 | spend: police | $153.4M | $105.7M | -$47.7M (-31%) | `finding:louisville-police-and-highways` | E62 -$49.5M; F62 +$1.8M |
| 3010 | El Paso, TX | city | 2020→2021 | spend: fire | $109.7M | $157.3M | $47.7M (+43%) | `rule:current-operations` | E24 +$41.8M; F24 +$10.3M; G24 -$4.5M |
| 3011 | Sioux Falls, SD | city | 2022→2023 | spend: sewerage_solid_waste | $86.7M | $134.4M | $47.7M (+55%) | `rule:capital-outlay` | F80 +$50.1M; F81 -$3.6M; E80 +$1.0M |
| 3012 | Anchorage, AK | city | 2020→2021 | spend: housing_community_development | $39K | $47.7M | $47.6M (+122092%) | `rule:pandemic-programs` | E50 +$47.6M |
| 3013 | Las Vegas, NV | city | 2022→2023 | rev: federal_aid | $40.7M | $88.3M | $47.6M (+117%) | `rule:federal-relief-2020-2024` | B89 +$47.6M |
| 3014 | San Antonio, TX | city | 2013→2014 | spend: parks_recreation | $171.6M | $219.2M | $47.6M (+28%) | `rule:capital-outlay` | F61 +$31.4M; E61 +$11.6M; G61 +$4.5M |
| 3015 | Honolulu, HI | city | 2018→2019 | spend: government_administration | $142.7M | $190.3M | $47.5M (+33%) | `rule:capital-outlay` | F29 +$40.9M; E29 +$3.6M; G23 +$2.4M |
| 3016 | Salt Lake City, UT | city | 2021→2022 | rev: federal_aid | $95.5M | $142.9M | $47.4M (+50%) | `rule:federal-relief-2020-2024` | B89 +$99.1M; B50 -$31.0M; B42 -$20.7M |
| 3017 | Atlanta, GA | city | 2023→2024 | spend: parks_recreation | $80.1M | $127.5M | $47.4M (+59%) | `rule:current-operations` | E61 +$59.2M; F61 -$11.8M |
| 3018 | Albuquerque, NM | city | 2022→2023 | spend: other | $82.9M | $130.2M | $47.3M (+57%) | `rule:current-operations` | L89 +$42.7M; E60 +$1.8M; E01 +$1.7M |
| 3019 | Houston, TX | city | 2017→2018 | rev: state_aid | $114.6M | $161.8M | $47.2M (+41%) | `rule:state-local-aid` | C89 +$33.8M; C50 +$14.2M; C42 -$1.6M |
| 3020 | Minneapolis, MN | city | 2016→2017 | spend: parks_recreation | $147.1M | $194.3M | $47.1M (+32%) | `rule:capital-outlay` | G61 +$35.7M; F61 +$8.2M; E61 +$3.3M |
| 3021 | Dallas, TX | city | 2021→2022 | rev: other_taxes | $176.3M | $223.3M | $47.0M (+27%) | `rule:taxes` | T19 +$29.1M; T29 +$9.1M; T15 +$7.7M |
| 3022 | Louisville, KY | city | 2020→2021 | rev: corporate_income_tax | $53.4M | $100.3M | $47.0M (+88%) | `rule:income-taxes` | T41 +$47.0M |
| 3023 | Las Vegas, NV | city | 2017→2018 | rev: local_aid | $82.2M | $129.1M | $46.9M (+57%) | `rule:state-local-aid` | D89 +$51.0M; D94 -$4.2M; D30 +$188K |
| 3024 | Raleigh, NC | city | 2016→2017 | spend: parks_recreation | $139.1M | $92.3M | -$46.9M (-34%) | `rule:capital-outlay` | G61 -$50.2M; E61 +$5.4M; F61 -$2.0M |
| 3025 | Denver, CO | city | 2012→2013 | rev: local_aid | $74.2M | $27.3M | -$46.8M (-63%) | `rule:state-local-aid` | D91 -$31.2M; D89 -$15.7M; D50 +$6K |
| 3026 | Charlotte, NC | city | 2021→2022 | rev: other_revenue | $135.8M | $89.1M | -$46.7M (-34%) | `rule:census-imputed` | U20 -$60.0M (imputed); U99 +$10.4M; U11 +$1.1M |
| 3027 | San Jose, CA | city | 2017→2018 | rev: state_aid | $50.6M | $97.3M | $46.7M (+92%) | `rule:state-local-aid` | C89 +$41.9M; C30 +$4.5M; C46 +$305K |
| 3028 | San Antonio, TX | city | 2019→2020 | spend: government_administration | $142.7M | $189.3M | $46.6M (+33%) | `rule:current-operations` | E23 +$41.6M; E29 +$3.3M; F23 -$2.7M |
| 3029 | Anchorage, AK | city | 2020→2021 | spend: health | $76.2M | $122.8M | $46.6M (+61%) | `rule:pandemic-programs` | E32 +$46.6M |
| 3030 | Atlanta, GA | city | 2017→2018 | spend: highways | $101.0M | $147.5M | $46.5M (+46%) | `rule:capital-outlay` | F44 +$37.9M; E44 +$10.7M; G44 -$2.1M |
| 3031 | Columbus, OH | city | 2011→2012 | rev: state_aid | $122.6M | $76.0M | -$46.5M (-38%) | `rule:state-local-aid` | C30 -$35.9M; C46 -$7.1M; C89 -$1.8M |
| 3032 | Salt Lake City, UT | city | 2017→2018 | spend: interest_on_debt | $19.0M | $65.5M | $46.5M (+245%) | `rule:census-imputed` | I89 +$46.5M (imputed) |
| 3033 | Louisville, KY | city | 2023→2024 | rev: state_aid | $67.9M | $114.3M | $46.5M (+69%) | `rule:state-local-aid` | C89 +$46.5M |
| 3034 | Albuquerque, NM | city | 2020→2021 | spend: public_welfare | $20.9M | $67.4M | $46.4M (+222%) | `rule:medicaid-welfare` | E79 +$46.4M |
| 3035 | Bridgeport, CT | city | 2023→2024 | spend: other | $62.6M | $109.0M | $46.4M (+74%) | `finding:bridgeport-2024-police` | E89 +$28.4M; F89 +$16.4M; F52 +$680K |
| 3036 | Little Rock, AR | city | 2011→2012 | rev: sales_tax | $23.3M | $69.6M | $46.4M (+199%) | `rule:taxes` | T09 +$46.4M |
| 3037 | San Antonio, TX | city | 2014→2015 | spend: highways | $97.7M | $144.0M | $46.3M (+47%) | `rule:current-operations` | E44 +$32.1M; G44 +$14.3M |
| 3038 | Denver, CO | city | 2021→2022 | spend: public_welfare | $153.8M | $200.0M | $46.2M (+30%) | `rule:medicaid-welfare` | E79 +$44.9M; F77 +$1.4M |
| 3039 | Minneapolis, MN | city | 2019→2020 | spend: interest_on_debt | $137.8M | $91.6M | -$46.1M (-33%) | `finding:minneapolis-conduit-debt` | I89 -$46.1M |
| 3040 | Wichita, KS | city | 2021→2022 | rev: state_aid | $38.5M | $84.5M | $46.0M (+120%) | `finding:wichita-federal-and-state-aid` | C89 +$46.0M |
| 3041 | Louisville, KY | city | 2013→2014 | rev: local_aid | $63.3M | $17.2M | -$46.0M (-73%) | `rule:census-imputed` | D94 -$56.6M (imputed); D89 +$5.5M (imputed); D21 +$3.5M (imputed) |
| 3042 | Sacramento, CA | city | 2013→2014 | rev: sales_tax | $67.8M | $113.7M | $45.9M (+68%) | `rule:taxes` | T09 +$45.9M |
| 3043 | Salt Lake City, UT | city | 2016→2017 | rev: other_revenue | $81.0M | $35.2M | -$45.9M (-57%) | `rule:misc-revenue` | U50 -$52.5M; U20 +$9.4M; U11 -$2.6M |
| 3044 | Oklahoma City, OK | city | 2014→2015 | spend: other | $144.7M | $190.5M | $45.8M (+32%) | `rule:current-operations` | E89 +$34.4M; F01 +$21.3M; F60 -$8.6M |
| 3045 | New Orleans, LA | city | 2011→2012 | spend: highways | $122.4M | $76.6M | -$45.8M (-37%) | `rule:capital-outlay` | F44 -$67.8M; E44 +$22.5M; L44 -$500K |
| 3046 | Milwaukee, WI | city | 2019→2020 | spend: sewerage_solid_waste | $153.8M | $108.0M | -$45.8M (-30%) | `rule:capital-outlay` | F80 -$42.7M; E80 -$2.1M; E81 -$989K |
| 3047 | Portland, ME | city | 2021→2022 | rev: state_aid | $69.6M | $115.3M | $45.7M (+66%) | `rule:state-local-aid` | C89 +$103.8M; C21 -$39.5M; C79 -$9.6M |
| 3048 | Sacramento, CA | city | 2022→2023 | rev: state_aid | $95.4M | $49.7M | -$45.7M (-48%) | `rule:state-local-aid` | C89 -$45.7M |
| 3049 | Oklahoma City, OK | city | 2015→2016 | rev: other_revenue | $131.9M | $177.5M | $45.6M (+35%) | `rule:misc-revenue` | U50 +$47.2M; U99 +$4.5M; U30 -$2.4M |
| 3050 | Salt Lake City, UT | city | 2022→2023 | rev: property_tax | $151.6M | $197.1M | $45.6M (+30%) | `rule:taxes` | T01 +$45.6M |
| 3051 | Oklahoma City, OK | city | 2022→2023 | rev: federal_aid | $150.1M | $104.5M | -$45.6M (-30%) | `rule:federal-relief-2020-2024` | B89 -$45.6M |
| 3052 | Minneapolis, MN | city | 2022→2023 | spend: highways | $116.3M | $70.7M | -$45.6M (-39%) | `rule:capital-outlay` | F44 -$52.2M; E44 +$6.7M |
| 3053 | Louisville, KY | city | 2016→2017 | spend: k12_education | $7.8M | $53.3M | $45.6M (+585%) | `rule:current-operations` | E12 +$35.1M; G12 +$10.1M; F12 +$319K |
| 3054 | Baltimore, MD | city | 2012→2013 | spend: housing_community_development | $78.0M | $32.6M | -$45.5M (-58%) | `rule:capital-outlay` | F50 -$45.8M; E50 +$274K |
| 3055 | Philadelphia, PA | city | 2019→2020 | rev: other_revenue | $122.8M | $168.2M | $45.4M (+37%) | `rule:interest-earnings` | U20 +$33.5M; U99 +$13.8M; U50 -$6.2M |
| 3056 | Charlotte, NC | city | 2019→2020 | rev: federal_aid | $98.3M | $143.6M | $45.3M (+46%) | `rule:federal-relief-2020-2024` | B89 +$30.9M; B94 +$20.9M; B01 -$4.3M |
| 3057 | Fargo, ND | city | 2022→2023 | spend: highways | $93.5M | $48.2M | -$45.3M (-48%) | `rule:capital-outlay` | F44 -$40.3M; E44 -$5.0M |
| 3058 | Denver, CO | city | 2013→2014 | spend: housing_community_development | $83.1M | $128.2M | $45.1M (+54%) | `rule:current-operations` | E50 +$45.1M |
| 3059 | Fort Worth, TX | city | 2020→2021 | spend: other | $173.6M | $218.6M | $45.0M (+26%) | `rule:current-operations` | E89 +$31.2M; F01 +$9.7M; F89 +$6.6M |
| 3060 | Memphis, TN | city | 2015→2016 | spend: other | $175.1M | $220.1M | $45.0M (+26%) | `rule:capital-outlay` | F89 +$31.3M; E89 +$13.1M; F87 +$1.1M |
| 3061 | Minneapolis, MN | city | 2020→2021 | rev: sales_tax | $69.4M | $24.6M | -$44.8M (-65%) | `finding:minneapolis-sales-tax-is-tax-increment` | T09 -$44.8M |
| 3062 | Portland, OR | city | 2022→2023 | rev: other_revenue | $49.4M | $94.3M | $44.8M (+91%) | `rule:interest-earnings` | U20 +$51.2M; U01 -$6.6M; U99 +$2.1M |
| 3063 | Jackson, MS | city | 2014→2015 | spend: sewerage_solid_waste | $84.1M | $39.3M | -$44.8M (-53%) | `rule:capital-outlay` | F80 -$39.2M; G80 -$3.5M; E80 -$2.5M |
| 3064 | Mesa, AZ | city | 2023→2024 | spend: fire | $94.9M | $139.6M | $44.6M (+47%) | `rule:current-operations` | E24 +$46.5M; F24 -$1.8M |
| 3065 | Honolulu, HI | city | 2013→2014 | rev: sales_tax | $173.8M | $218.4M | $44.6M (+26%) | `rule:taxes` | T09 +$44.6M |
| 3066 | Boise, ID | city | 2021→2022 | DEBT | $118.8M | $163.4M | $44.6M (+37%) | `rule:borrowing` | 49U +$44.6M |
| 3067 | Wichita, KS | city | 2014→2015 | rev: state_aid | $26.6M | $71.1M | $44.5M (+167%) | `rule:state-local-aid` | C89 +$39.1M; C46 +$4.7M; C30 +$363K |
| 3068 | Honolulu, HI | city | 2019→2020 | rev: federal_aid | $117.7M | $162.1M | $44.5M (+38%) | `rule:federal-relief-2020-2024` | B42 +$29.2M; B50 +$10.3M; B94 +$4.6M |
| 3069 | Los Angeles, CA | city | 2014→2015 | rev: local_aid | $1.8M | $46.3M | $44.5M (+2449%) | `rule:state-local-aid` | D89 +$44.5M |
| 3070 | San Jose, CA | city | 2018→2019 | spend: highways | $57.3M | $101.7M | $44.4M (+78%) | `rule:current-operations` | M44 +$16.9M; E44 +$16.6M; F44 +$10.9M |
| 3071 | Memphis, TN | city | 2020→2021 | rev: federal_aid | $92.6M | $136.9M | $44.3M (+48%) | `rule:federal-relief-2020-2024` | B89 +$63.3M; B94 -$24.8M; B50 +$7.3M |
| 3072 | Little Rock, AR | city | 2020→2021 | spend: parks_recreation | $58.3M | $102.6M | $44.3M (+76%) | `rule:capital-outlay` | F61 +$40.0M; E61 +$4.4M |
| 3073 | Memphis, TN | city | 2021→2022 | spend: housing_community_development | $44.1M | $88.3M | $44.2M (+100%) | `rule:capital-outlay` | F50 +$28.0M; E50 +$16.2M |
| 3074 | Fargo, ND | city | 2020→2021 | rev: state_aid | $67.4M | $111.6M | $44.1M (+65%) | `rule:state-local-aid` | C89 +$109.1M; C42 -$23.6M; C80 -$19.1M |
| 3075 | Albuquerque, NM | city | 2022→2023 | spend: parks_recreation | $113.0M | $157.2M | $44.1M (+39%) | `rule:capital-outlay` | F61 +$31.2M; E61 +$12.9M |
| 3076 | Raleigh, NC | city | 2017→2018 | rev: other_revenue | $10.7M | $54.8M | $44.1M (+411%) | `rule:interest-earnings` | U20 +$34.8M; U99 +$5.2M; U50 +$3.6M |
| 3077 | Atlanta, GA | city | 2021→2022 | spend: government_administration | $110.2M | $154.3M | $44.1M (+40%) | `rule:current-operations` | F23 +$19.0M; E29 +$9.6M; E25 +$7.6M |
| 3078 | Cheyenne, WY | city | 2013→2014 | REVENUE TOTAL | $92.7M | $136.8M | $44.1M (+48%) | `rule:unexplained` | D30 +$16.6M; B91 +$15.2M; A81 +$7.3M |
| 3079 | Honolulu, HI | city | 2017→2018 | rev: state_aid | $161.8M | $205.8M | $44.0M (+27%) | `rule:state-local-aid` | C30 +$52.6M; C46 -$9.3M; C42 +$711K |
| 3080 | San Antonio, TX | city | 2018→2019 | spend: interest_on_debt | $135.4M | $179.3M | $43.9M (+32%) | `rule:interest-paid` | I89 +$43.9M |
| 3081 | Salt Lake City, UT | city | 2020→2021 | spend: interest_on_debt | $110.8M | $66.9M | -$43.9M (-40%) | `rule:interest-paid` | I89 -$43.9M |
| 3082 | Albuquerque, NM | city | 2014→2015 | spend: highways | $110.2M | $66.4M | -$43.8M (-40%) | `rule:capital-outlay` | F44 -$36.6M; E44 -$7.4M; G44 +$163K |
| 3083 | El Paso, TX | city | 2017→2018 | rev: federal_aid | $48.6M | $92.4M | $43.8M (+90%) | `rule:federal-aid` | B94 +$27.2M; B01 +$17.8M; B89 -$1.8M |
| 3084 | San Antonio, TX | city | 2020→2021 | spend: health | $39.8M | $83.4M | $43.6M (+109%) | `rule:current-operations` | E32 +$41.7M; F32 +$2.6M; G32 -$703K |
| 3085 | Minneapolis, MN | city | 2012→2013 | rev: federal_aid | $68.7M | $25.2M | -$43.5M (-63%) | `rule:federal-aid` | B89 -$29.7M; B50 -$13.6M; B80 -$173K |
| 3086 | San Jose, CA | city | 2015→2016 | spend: housing_community_development | $14.4M | $57.9M | $43.5M (+303%) | `rule:current-operations` | E50 +$46.3M; F50 -$2.7M; G50 -$39K |
| 3087 | Raleigh, NC | city | 2015→2016 | spend: parks_recreation | $95.6M | $139.1M | $43.5M (+46%) | `rule:capital-outlay` | G61 +$50.0M; F61 -$6.8M; E61 +$305K |
| 3088 | Albuquerque, NM | city | 2021→2022 | rev: other_revenue | $48.6M | $92.0M | $43.4M (+89%) | `rule:misc-revenue` | U99 +$44.7M; U40 +$3.0M; U01 -$2.1M |
| 3089 | Detroit, MI | city | 2021→2022 | spend: health | $130.4M | $87.0M | -$43.4M (-33%) | `rule:pandemic-programs` | E32 -$42.7M; G32 -$716K |
| 3090 | San Jose, CA | city | 2019→2020 | spend: fire | $154.5M | $111.1M | -$43.4M (-28%) | `rule:current-operations` | E24 -$43.4M |
| 3091 | Indianapolis, IN | city | 2014→2015 | rev: other_revenue | $96.3M | $139.6M | $43.3M (+45%) | `rule:interest-earnings` | U20 +$24.6M; U99 +$13.7M; U30 +$3.6M |
| 3092 | Baltimore, MD | city | 2018→2019 | spend: housing_community_development | $52.8M | $96.1M | $43.3M (+82%) | `rule:capital-outlay` | F50 +$43.3M |
| 3093 | San Jose, CA | city | 2021→2022 | rev: local_aid | $10.9M | $54.2M | $43.3M (+397%) | `rule:state-local-aid` | D89 +$43.3M |
| 3094 | Dallas, TX | city | 2018→2019 | rev: federal_aid | $52.0M | $95.2M | $43.2M (+83%) | `rule:federal-aid` | B01 +$45.9M; B50 -$7.3M; B89 +$4.5M |
| 3095 | Jacksonville, FL | city | 2014→2015 | spend: public_welfare | $55.6M | $12.5M | -$43.2M (-78%) | `rule:medicaid-welfare` | E79 -$38.8M; E75 -$2.3M; E74 -$2.1M |
| 3096 | New Orleans, LA | city | 2015→2016 | spend: highways | $100.4M | $57.3M | -$43.2M (-43%) | `rule:current-operations` | E44 -$28.9M; F44 -$14.2M |
| 3097 | Virginia Beach, VA | city | 2019→2020 | rev: federal_aid | $71.1M | $114.3M | $43.2M (+61%) | `rule:federal-relief-2020-2024` | B89 +$36.9M; B79 +$2.5M; B50 +$2.1M |
| 3098 | Indianapolis, IN | city | 2014→2015 | spend: parks_recreation | $68.2M | $111.3M | $43.2M (+63%) | `rule:current-operations` | E61 +$28.0M; F61 +$9.0M; G61 +$6.2M |
| 3099 | Houston, TX | city | 2012→2013 | rev: state_aid | $87.8M | $130.9M | $43.1M (+49%) | `rule:state-local-aid` | C89 +$31.7M; C42 +$19.2M; C50 -$8.0M |
| 3100 | Raleigh, NC | city | 2019→2020 | spend: sewerage_solid_waste | $167.2M | $210.3M | $43.1M (+26%) | `rule:capital-outlay` | F80 +$37.1M; E80 +$4.2M; E81 +$2.5M |
| 3101 | San Diego, CA | city | 2016→2017 | spend: health | $92.8M | $49.7M | -$43.0M (-46%) | `rule:current-operations` | E32 -$52.2M; M32 +$9.6M; F32 -$259K |
| 3102 | Raleigh, NC | city | 2023→2024 | rev: other_revenue | $42.7M | $85.7M | $43.0M (+101%) | `rule:interest-earnings` | U20 +$45.5M; U11 -$3.4M; U99 +$1.4M |
| 3103 | Houston, TX | city | 2013→2014 | spend: health | $79.9M | $122.9M | $43.0M (+54%) | `rule:current-operations` | E32 +$43.6M; F32 -$617K; G32 +$38K |
| 3104 | San Antonio, TX | city | 2022→2023 | rev: federal_aid | $129.2M | $86.2M | -$43.0M (-33%) | `rule:federal-relief-2020-2024` | B89 -$43.0M |
| 3105 | Des Moines, IA | city | 2022→2023 | rev: federal_aid | $46.2M | $89.1M | $43.0M (+93%) | `rule:federal-relief-2020-2024` | B89 +$43.0M |
| 3106 | Philadelphia, PA | city | 2016→2017 | rev: other_revenue | $148.3M | $105.4M | -$42.8M (-29%) | `rule:misc-revenue` | U50 -$44.8M; U20 +$6.2M; U99 -$4.0M |
| 3107 | Omaha, NE | city | 2022→2023 | spend: highways | $133.3M | $176.2M | $42.8M (+32%) | `rule:capital-outlay` | F44 +$32.4M; E44 +$10.4M |
| 3108 | Detroit, MI | city | 2012→2013 | spend: health | $71.6M | $29.0M | -$42.6M (-60%) | `rule:current-operations` | E32 -$42.1M; F32 -$486K; G32 -$4K |
| 3109 | Fresno, CA | city | 2023→2024 | spend: sewerage_solid_waste | $91.2M | $133.8M | $42.6M (+47%) | `rule:capital-outlay` | F80 +$27.7M; E81 +$10.6M; E80 +$4.3M |
| 3110 | Nashville, TN | city | 2021→2022 | spend: highways | $81.9M | $124.4M | $42.6M (+52%) | `rule:capital-outlay` | F44 +$41.9M; E44 +$623K |
| 3111 | Sacramento, CA | city | 2021→2022 | spend: interest_on_debt | $93.9M | $51.4M | -$42.5M (-45%) | `rule:interest-paid` | I89 -$42.5M |
| 3112 | Mesa, AZ | city | 2016→2017 | spend: other | $99.0M | $56.5M | -$42.5M (-43%) | `rule:current-operations` | F89 -$29.3M; E89 -$22.9M; G89 +$9.1M |
| 3113 | Raleigh, NC | city | 2021→2022 | rev: federal_aid | $20.7M | $63.0M | $42.3M (+204%) | `rule:federal-relief-2020-2024` | B89 +$60.5M; B94 -$14.4M; B50 -$3.6M |
| 3114 | San Antonio, TX | city | 2021→2022 | spend: parks_recreation | $163.3M | $205.5M | $42.2M (+26%) | `rule:current-operations` | E61 +$30.6M; F61 +$11.6M |
| 3115 | Portland, OR | city | 2021→2022 | rev: federal_aid | $135.7M | $177.9M | $42.2M (+31%) | `rule:federal-relief-2020-2024` | B89 +$168.3M; B50 -$113.9M; B46 -$11.6M |
| 3116 | Mesa, AZ | city | 2022→2023 | spend: sewerage_solid_waste | $80.9M | $123.2M | $42.2M (+52%) | `rule:census-imputed` | F81 +$15.6M (imputed); F80 +$14.8M (imputed); E81 +$8.8M |
| 3117 | San Jose, CA | city | 2016→2017 | rev: sales_tax | $165.3M | $207.5M | $42.2M (+26%) | `rule:taxes` | T09 +$42.2M |
| 3118 | San Antonio, TX | city | 2021→2022 | spend: public_welfare | $137.9M | $180.0M | $42.2M (+31%) | `rule:medicaid-welfare` | E79 +$44.2M; F79 -$2.0M |
| 3119 | Kansas City, MO | city | 2021→2022 | rev: local_aid | $48.6M | $6.4M | -$42.1M (-87%) | `rule:state-local-aid` | D30 -$48.1M; D89 +$6.4M; D79 -$405K |
| 3120 | San Antonio, TX | city | 2013→2014 | rev: other_revenue | $160.5M | $202.7M | $42.1M (+26%) | `rule:misc-revenue` | U99 +$30.0M; U20 +$7.2M; U11 +$2.4M |
| 3121 | Indianapolis, IN | city | 2019→2020 | rev: other_taxes | $132.6M | $90.5M | -$42.1M (-32%) | `rule:taxes` | T19 -$31.3M; T11 -$5.4M; T99 -$4.5M |
| 3122 | Albuquerque, NM | city | 2014→2015 | rev: other_revenue | $94.6M | $52.5M | -$42.1M (-44%) | `rule:misc-revenue` | U99 -$20.4M; U20 -$19.9M (imputed); U40 -$2.0M |
| 3123 | Manchester, NH | city | 2023→2024 | spend: other | $125.1M | $83.0M | -$42.0M (-34%) | `rule:pandemic-programs` | E89 -$40.0M; F89 -$7.2M; E01 +$3.2M |
| 3124 | Las Vegas, NV | city | 2020→2021 | spend: sewerage_solid_waste | $71.7M | $113.7M | $42.0M (+59%) | `rule:census-imputed` | F80 +$36.2M; E80 +$3.6M (imputed); G80 +$2.1M |
| 3125 | Sacramento, CA | city | 2023→2024 | spend: highways | $140.8M | $182.8M | $42.0M (+30%) | `rule:capital-outlay` | F44 +$40.3M; E44 +$1.7M |
| 3126 | Des Moines, IA | city | 2021→2022 | rev: sales_tax | $34.2M | $76.1M | $41.9M (+122%) | `rule:taxes` | T09 +$41.9M |
| 3127 | Albuquerque, NM | city | 2015→2016 | spend: highways | $66.4M | $24.6M | -$41.8M (-63%) | `rule:capital-outlay` | F44 -$51.2M; E44 +$9.6M; G44 -$169K |
| 3128 | Newark, NJ | city | 2015→2016 | spend: sewerage_solid_waste | $84.6M | $126.4M | $41.8M (+49%) | `rule:census-imputed` | E80 +$40.7M (imputed); E81 +$1.1M (imputed) |
| 3129 | Sacramento, CA | city | 2012→2013 | rev: other_revenue | $73.5M | $115.3M | $41.8M (+57%) | `rule:misc-revenue` | U11 +$22.8M; U01 +$13.7M; U99 -$11.4M |
| 3130 | Jackson, MS | city | 2013→2014 | spend: sewerage_solid_waste | $42.4M | $84.1M | $41.6M (+98%) | `rule:capital-outlay` | F80 +$39.6M; G80 +$4.0M; E81 -$854K |
| 3131 | Fargo, ND | city | 2021→2022 | spend: other | $119.7M | $78.1M | -$41.6M (-35%) | `rule:capital-outlay` | F89 -$33.8M; F01 -$5.0M; E89 -$4.4M |
| 3132 | Atlanta, GA | city | 2022→2023 | rev: state_aid | $73.0M | $31.4M | -$41.6M (-57%) | `rule:state-local-aid` | C89 -$41.6M |
| 3133 | El Paso, TX | city | 2017→2018 | spend: highways | $38.5M | $80.0M | $41.5M (+108%) | `rule:current-operations` | E44 +$22.5M; F44 +$11.6M; G44 +$7.9M |
| 3134 | Seattle, WA | city | 2019→2020 | spend: public_welfare | $123.6M | $165.1M | $41.5M (+34%) | `rule:medicaid-welfare` | E75 +$24.1M; E79 +$17.4M |
| 3135 | Indianapolis, IN | city | 2012→2013 | rev: other_taxes | $123.3M | $81.9M | -$41.5M (-34%) | `rule:taxes` | T24 -$25.1M; T15 -$8.9M; T19 -$4.3M |
| 3136 | Fresno, CA | city | 2021→2022 | spend: housing_community_development | $32.9M | $74.4M | $41.5M (+126%) | `rule:current-operations` | E50 +$38.1M; F50 +$7.0M; G50 -$3.7M |
| 3137 | Mesa, AZ | city | 2021→2022 | spend: government_administration | $114.4M | $73.0M | -$41.5M (-36%) | `rule:census-imputed` | E23 -$19.1M (imputed); E29 -$8.4M (imputed); E25 -$6.1M (imputed) |
| 3138 | Des Moines, IA | city | 2019→2020 | rev: sales_tax | $0K | $41.3M | $41.3M (new) | `rule:taxes` | T09 +$41.3M |
| 3139 | Atlanta, GA | city | 2014→2015 | spend: government_administration | $132.5M | $91.4M | -$41.2M (-31%) | `rule:capital-outlay` | G29 -$23.4M; F29 -$18.8M; E23 -$7.6M |
| 3140 | Kansas City, MO | city | 2020→2021 | rev: federal_aid | $71.5M | $112.6M | $41.1M (+58%) | `rule:federal-relief-2020-2024` | B79 +$35.6M; B50 +$7.3M; B46 -$7.0M |
| 3141 | Las Vegas, NV | city | 2014→2015 | rev: charges_fees | $113.5M | $154.6M | $41.1M (+36%) | `rule:charges` | A80 +$32.0M; A89 +$7.6M; A60 +$888K |
| 3142 | Albuquerque, NM | city | 2023→2024 | spend: parks_recreation | $157.2M | $116.2M | -$40.9M (-26%) | `rule:capital-outlay` | F61 -$45.2M; E61 +$4.3M |
| 3143 | New Orleans, LA | city | 2021→2022 | rev: other_revenue | $125.6M | $84.7M | -$40.9M (-33%) | `rule:misc-revenue` | U99 -$44.2M; U30 +$3.3M; U20 +$612K |
| 3144 | Virginia Beach, VA | city | 2016→2017 | spend: parks_recreation | $147.6M | $106.8M | -$40.8M (-28%) | `rule:current-operations` | E61 -$39.9M; F61 -$888K |
| 3145 | Oklahoma City, OK | city | 2023→2024 | rev: federal_aid | $104.5M | $63.7M | -$40.8M (-39%) | `rule:federal-relief-2020-2024` | B89 -$40.8M |
| 3146 | Phoenix, AZ | city | 2021→2022 | spend: government_administration | $122.8M | $163.5M | $40.7M (+33%) | `rule:current-operations` | E29 +$25.8M; E23 +$5.8M; F23 +$5.5M |
| 3147 | Minneapolis, MN | city | 2018→2019 | spend: sewerage_solid_waste | $135.9M | $176.6M | $40.6M (+30%) | `rule:capital-outlay` | F80 +$29.9M; E80 +$6.1M; E81 +$3.4M |
| 3148 | Anchorage, AK | city | 2021→2022 | spend: housing_community_development | $47.7M | $7.0M | -$40.6M (-85%) | `rule:pandemic-programs` | E50 -$40.6M |
| 3149 | Albuquerque, NM | city | 2022→2023 | spend: sewerage_solid_waste | $147.5M | $188.1M | $40.6M (+28%) | `rule:capital-outlay` | F80 +$47.9M; F81 -$4.9M; E81 -$4.6M |
| 3150 | Anchorage, AK | city | 2011→2012 | spend: highways | $74.1M | $114.7M | $40.6M (+55%) | `rule:current-operations` | G44 +$51.2M; F44 -$43.8M; E44 +$33.1M |
| 3151 | Albuquerque, NM | city | 2018→2019 | spend: government_administration | $96.0M | $55.4M | -$40.6M (-42%) | `rule:current-operations` | E29 -$15.5M; E23 -$13.5M; G31 -$6.0M |
| 3152 | Columbus, OH | city | 2014→2015 | spend: other | $98.1M | $138.7M | $40.6M (+41%) | `rule:capital-outlay` | F89 +$33.6M; E89 +$18.4M; G89 -$10.7M |
| 3153 | Las Vegas, NV | city | 2017→2018 | rev: other_revenue | $70.6M | $111.2M | $40.5M (+57%) | `rule:misc-revenue` | U50 +$22.1M; U99 +$18.4M; U20 +$2.4M |
| 3154 | Little Rock, AR | city | 2017→2018 | rev: other_revenue | $20.3M | $60.7M | $40.5M (+199%) | `rule:misc-revenue` | U99 +$29.5M; U50 +$8.8M; U20 +$1.7M |
| 3155 | San Jose, CA | city | 2012→2013 | rev: other_revenue | $144.8M | $185.2M | $40.4M (+28%) | `rule:misc-revenue` | U40 +$44.3M; U99 +$24.5M; U20 -$9.1M |
| 3156 | Tucson, AZ | city | 2017→2018 | rev: charges_fees | $160.8M | $120.4M | -$40.4M (-25%) | `rule:census-imputed` | A01 -$48.0M; A81 +$3.6M (imputed); A89 +$3.0M (imputed) |
| 3157 | Philadelphia, PA | city | 2019→2020 | spend: parks_recreation | $115.0M | $74.6M | -$40.4M (-35%) | `rule:capital-outlay` | F61 -$33.4M; E61 -$7.0M |
| 3158 | Denver, CO | city | 2017→2018 | spend: housing_community_development | $116.1M | $156.5M | $40.3M (+35%) | `rule:capital-outlay` | F50 +$56.5M; E50 -$16.3M; G50 +$100K |
| 3159 | Minneapolis, MN | city | 2013→2014 | spend: highways | $115.6M | $155.9M | $40.3M (+35%) | `rule:capital-outlay` | F44 +$39.4M; E44 +$883K |
| 3160 | Milwaukee, WI | city | 2022→2023 | spend: government_administration | $160.6M | $120.3M | -$40.3M (-25%) | `rule:current-operations` | E23 -$37.2M; F31 -$6.3M; E29 +$5.0M |
| 3161 | Fort Worth, TX | city | 2020→2021 | spend: housing_community_development | $51.3M | $91.5M | $40.2M (+78%) | `rule:current-operations` | E50 +$40.2M |
| 3162 | Philadelphia, PA | city | 2015→2016 | spend: k12_education | $64.0M | $104.2M | $40.2M (+63%) | `rule:current-operations` | M12 +$40.2M |
| 3163 | Sacramento, CA | city | 2021→2022 | rev: state_aid | $55.2M | $95.4M | $40.2M (+73%) | `rule:state-local-aid` | C89 +$61.3M; C46 -$19.9M; C30 -$936K |
| 3164 | Albuquerque, NM | city | 2023→2024 | spend: other | $130.2M | $170.4M | $40.2M (+31%) | `rule:current-operations` | F89 +$25.2M; E01 +$13.7M; L89 +$8.2M |
| 3165 | Boise, ID | city | 2020→2021 | DEBT | $78.7M | $118.8M | $40.1M (+51%) | `rule:borrowing` | 49U +$40.1M |
| 3166 | Charlotte, NC | city | 2015→2016 | rev: other_revenue | $61.4M | $101.4M | $40.1M (+65%) | `rule:misc-revenue` | U11 +$32.9M; U99 +$4.9M; U40 +$2.8M |
| 3167 | New Orleans, LA | city | 2016→2017 | spend: sewerage_solid_waste | $138.4M | $178.5M | $40.1M (+29%) | `rule:current-operations` | E80 +$43.8M; E81 -$3.8M |
| 3168 | Atlanta, GA | city | 2018→2019 | spend: highways | $147.5M | $107.5M | -$40.1M (-27%) | `rule:capital-outlay` | F44 -$40.6M; G44 +$2.2M; E44 -$1.7M |
| 3169 | Portland, OR | city | 2012→2013 | rev: state_aid | $117.8M | $77.7M | -$40.0M (-34%) | `rule:state-local-aid` | C46 -$25.5M; C89 -$15.6M; C30 +$1.1M |
| 3170 | Detroit, MI | city | 2019→2020 | spend: health | $35.9M | $75.8M | $40.0M (+112%) | `rule:current-operations` | E32 +$39.9M; G32 +$54K |
| 3171 | Wichita, KS | city | 2013→2014 | spend: interest_on_debt | $143.0M | $103.1M | -$39.9M (-28%) | `rule:interest-paid` | I89 -$39.9M |
| 3172 | Sioux Falls, SD | city | 2012→2013 | spend: parks_recreation | $47.8M | $87.6M | $39.8M (+83%) | `rule:capital-outlay` | F61 +$42.7M; E61 -$2.9M |
| 3173 | Albuquerque, NM | city | 2013→2014 | spend: highways | $70.4M | $110.2M | $39.8M (+57%) | `rule:capital-outlay` | F44 +$40.5M; E44 -$479K; G44 -$192K |
| 3174 | San Jose, CA | city | 2017→2018 | spend: highways | $97.0M | $57.3M | -$39.7M (-41%) | `rule:current-operations` | E44 -$20.8M; M44 -$16.9M; F44 -$2.0M |
| 3175 | Kansas City, MO | city | 2020→2021 | rev: local_aid | $8.9M | $48.6M | $39.7M (+447%) | `rule:state-local-aid` | D30 +$41.2M; D46 -$1.9M; D79 +$405K |
| 3176 | Jacksonville, FL | city | 2018→2019 | rev: other_revenue | $101.6M | $141.1M | $39.6M (+39%) | `rule:interest-earnings` | U20 +$41.8M; U99 -$6.3M; U50 +$5.8M |
| 3177 | Salt Lake City, UT | city | 2022→2023 | spend: sewerage_solid_waste | $117.0M | $156.5M | $39.5M (+34%) | `rule:capital-outlay` | F80 +$51.4M; E80 -$12.0M; F81 +$173K |
| 3178 | Oklahoma City, OK | city | 2018→2019 | rev: local_aid | $26.5M | $66.0M | $39.5M (+149%) | `rule:state-local-aid` | D89 +$39.5M |
| 3179 | Jackson, MS | city | 2022→2023 | rev: state_aid | $75.3M | $114.7M | $39.4M (+52%) | `rule:state-local-aid` | C89 +$39.4M |
| 3180 | Sacramento, CA | city | 2012→2013 | spend: sewerage_solid_waste | $122.7M | $83.3M | -$39.4M (-32%) | `rule:current-operations` | M80 -$35.5M; M81 -$6.9M; E80 +$2.9M |
| 3181 | Atlanta, GA | city | 2015→2016 | spend: highways | $51.8M | $91.2M | $39.3M (+76%) | `rule:current-operations` | E44 +$27.8M; F44 +$27.1M; G44 -$15.6M |
| 3182 | Louisville, KY | city | 2014→2015 | spend: highways | $94.1M | $54.8M | -$39.3M (-42%) | `rule:current-operations` | E44 -$22.9M; F44 -$13.5M; G44 -$2.8M |
| 3183 | Columbus, OH | city | 2014→2015 | spend: interest_on_debt | $76.6M | $115.8M | $39.3M (+51%) | `rule:interest-paid` | I89 +$39.3M |
| 3184 | Charleston, WV | city | 2018→2019 | spend: parks_recreation | $49.4M | $10.1M | -$39.3M (-80%) | `rule:census-imputed` | F61 -$39.3M (imputed); E61 +$29K (imputed) |
| 3185 | Virginia Beach, VA | city | 2023→2024 | rev: other_revenue | $61.6M | $100.8M | $39.2M (+64%) | `rule:interest-earnings` | U20 +$25.2M; U99 +$12.2M; U50 +$1.4M |
| 3186 | Jacksonville, FL | city | 2020→2021 | spend: housing_community_development | $21.6M | $60.8M | $39.2M (+182%) | `rule:pandemic-programs` | E50 +$39.2M |
| 3187 | Mesa, AZ | city | 2021→2022 | spend: interest_on_debt | $58.5M | $19.3M | -$39.2M (-67%) | `rule:census-imputed` | I89 -$39.2M (imputed) |
| 3188 | El Paso, TX | city | 2011→2012 | rev: federal_aid | $67.1M | $28.0M | -$39.1M (-58%) | `rule:federal-aid` | B89 -$10.8M; B94 -$9.9M; B50 -$9.3M |
| 3189 | El Paso, TX | city | 2018→2019 | rev: federal_aid | $92.4M | $131.5M | $39.1M (+42%) | `rule:federal-aid` | B94 +$53.3M; B01 -$22.3M; B42 +$9.0M |
| 3190 | Virginia Beach, VA | city | 2013→2014 | spend: parks_recreation | $101.7M | $140.8M | $39.1M (+38%) | `rule:current-operations` | E61 +$37.0M; F61 +$2.1M; G61 -$35K |
| 3191 | El Paso, TX | city | 2016→2017 | spend: other | $109.9M | $149.0M | $39.1M (+36%) | `rule:capital-outlay` | F89 +$49.2M; F01 -$15.8M; E66 +$2.3M |
| 3192 | Omaha, NE | city | 2021→2022 | spend: highways | $94.4M | $133.3M | $39.0M (+41%) | `rule:capital-outlay` | F44 +$40.7M; E44 -$1.7M |
| 3193 | Jacksonville, FL | city | 2020→2021 | rev: other_revenue | $134.3M | $95.4M | -$38.9M (-29%) | `rule:interest-earnings` | U20 -$52.0M; U99 +$5.7M; U01 +$4.9M |
| 3194 | Milwaukee, WI | city | 2021→2022 | rev: federal_aid | $151.8M | $190.6M | $38.9M (+26%) | `rule:federal-relief-2020-2024` | B89 +$38.9M |
| 3195 | Tucson, AZ | city | 2015→2016 | spend: police | $117.0M | $155.9M | $38.9M (+33%) | `rule:census-imputed` | E62 +$38.9M (imputed) |
| 3196 | Anchorage, AK | city | 2021→2022 | rev: federal_aid | $117.0M | $78.2M | -$38.8M (-33%) | `rule:federal-relief-2020-2024` | B89 -$38.8M |
| 3197 | Boston, MA | city | 2012→2013 | spend: government_administration | $123.8M | $162.5M | $38.8M (+31%) | `rule:capital-outlay` | F31 +$13.7M; G31 +$11.6M; E31 +$7.5M |
| 3198 | Providence, RI | city | 2022→2023 | rev: local_aid | $80.1M | $118.8M | $38.7M (+48%) | `rule:state-local-aid` | D89 +$38.7M |
| 3199 | San Diego, CA | city | 2016→2017 | rev: state_aid | $80.4M | $41.7M | -$38.7M (-48%) | `rule:state-local-aid` | C89 -$37.0M; C46 -$3.1M; C91 +$1.4M |
| 3200 | Memphis, TN | city | 2023→2024 | spend: highways | $75.6M | $36.9M | -$38.6M (-51%) | `rule:capital-outlay` | F44 -$35.9M; E44 -$2.8M |
| 3201 | Houston, TX | city | 2014→2015 | rev: state_aid | $138.2M | $99.6M | -$38.6M (-28%) | `rule:state-local-aid` | C89 -$37.9M; C46 -$10.6M; C50 +$10.6M |
| 3202 | Los Angeles, CA | city | 2013→2014 | rev: local_aid | $40.4M | $1.8M | -$38.6M (-96%) | `rule:state-local-aid` | D89 -$38.6M |
| 3203 | San Diego, CA | city | 2020→2021 | rev: local_aid | $2.7M | $41.3M | $38.6M (+1416%) | `rule:state-local-aid` | D89 +$38.6M |
| 3204 | Columbus, OH | city | 2015→2016 | spend: government_administration | $116.3M | $154.9M | $38.6M (+33%) | `rule:current-operations` | E29 +$18.0M; E23 +$17.4M; G23 -$5.8M |
| 3205 | Sacramento, CA | city | 2020→2021 | spend: highways | $65.1M | $103.6M | $38.6M (+59%) | `rule:capital-outlay` | F44 +$36.2M; E44 +$2.4M |
| 3206 | San Francisco, CA | city | 2017→2018 | spend: highways | $129.8M | $168.3M | $38.4M (+30%) | `rule:capital-outlay` | F44 +$29.2M; E44 +$17.9M; M44 -$8.6M |
| 3207 | Louisville, KY | city | 2018→2019 | spend: k12_education | $73.1M | $111.5M | $38.4M (+53%) | `rule:capital-outlay` | G12 +$30.4M; E12 +$7.9M; F12 +$109K |
| 3208 | Sacramento, CA | city | 2015→2016 | spend: housing_community_development | $69.1M | $30.8M | -$38.3M (-55%) | `rule:capital-outlay` | F50 -$34.7M; E50 -$3.6M |
| 3209 | Las Vegas, NV | city | 2013→2014 | spend: sewerage_solid_waste | $113.5M | $151.8M | $38.3M (+34%) | `rule:capital-outlay` | F80 +$31.2M; E80 +$7.4M; E81 -$327K |
| 3210 | Detroit, MI | city | 2019→2020 | rev: other_revenue | $108.0M | $146.2M | $38.2M (+35%) | `rule:misc-revenue` | U11 +$29.9M; U40 +$14.9M; U99 -$7.0M |
| 3211 | Raleigh, NC | city | 2018→2019 | rev: state_aid | $23.7M | $61.9M | $38.2M (+161%) | `rule:state-local-aid` | C30 +$32.1M; C94 +$4.3M; C46 +$1.2M |
| 3212 | Raleigh, NC | city | 2013→2014 | spend: government_administration | $33.3M | $71.5M | $38.2M (+115%) | `rule:capital-outlay` | F31 +$32.3M; E31 +$5.9M; G31 +$2.1M |
| 3213 | Fresno, CA | city | 2020→2021 | spend: government_administration | $48.0M | $86.2M | $38.2M (+79%) | `rule:current-operations` | E29 +$26.2M; E23 +$8.8M; E25 +$2.8M |
| 3214 | Memphis, TN | city | 2022→2023 | spend: parks_recreation | $80.8M | $118.9M | $38.1M (+47%) | `rule:current-operations` | E61 +$28.3M; F61 +$9.9M |
| 3215 | Nashville, TN | city | 2016→2017 | spend: highways | $97.0M | $135.1M | $38.1M (+39%) | `rule:capital-outlay` | F44 +$31.6M; E44 +$3.3M; G44 +$3.2M |
| 3216 | Indianapolis, IN | city | 2022→2023 | rev: federal_aid | $95.9M | $57.8M | -$38.1M (-40%) | `rule:census-imputed` | B89 -$38.1M (imputed) |
| 3217 | Atlanta, GA | city | 2013→2014 | spend: government_administration | $94.4M | $132.5M | $38.1M (+40%) | `rule:capital-outlay` | F29 +$25.3M; G29 +$21.8M; G31 -$6.9M |
| 3218 | Honolulu, HI | city | 2013→2014 | rev: state_aid | $87.1M | $125.1M | $38.0M (+44%) | `rule:state-local-aid` | C42 +$33.5M; C89 +$3.3M; C46 +$1.1M |
| 3219 | Indianapolis, IN | city | 2015→2016 | rev: federal_aid | $112.4M | $150.3M | $38.0M (+34%) | `rule:federal-aid` | B89 +$59.8M; B94 -$32.3M; B01 +$10.8M |
| 3220 | Memphis, TN | city | 2022→2023 | rev: state_aid | $131.8M | $169.7M | $37.9M (+29%) | `rule:state-local-aid` | C89 +$37.9M |
| 3221 | Albuquerque, NM | city | 2013→2014 | spend: other | $147.6M | $109.8M | -$37.8M (-26%) | `rule:capital-outlay` | F89 -$31.4M; G01 +$12.1M; E01 -$9.0M |
| 3222 | Charlotte, NC | city | 2017→2018 | spend: interest_on_debt | $121.8M | $159.5M | $37.7M (+31%) | `rule:interest-paid` | I89 +$37.7M |
| 3223 | Atlanta, GA | city | 2015→2016 | rev: other_revenue | $95.8M | $58.2M | -$37.7M (-39%) | `rule:census-imputed` | U20 -$30.5M (imputed); U41 -$8.8M; U99 -$8.5M |
| 3224 | Denver, CO | city | 2015→2016 | spend: corrections | $95.1M | $132.8M | $37.7M (+40%) | `rule:current-operations` | E04 +$37.7M; G04 -$50K |
| 3225 | San Jose, CA | city | 2023→2024 | rev: state_aid | $134.4M | $172.1M | $37.7M (+28%) | `rule:state-local-aid` | C89 +$37.7M |
| 3226 | Sacramento, CA | city | 2013→2014 | rev: other_revenue | $115.3M | $77.7M | -$37.6M (-33%) | `rule:misc-revenue` | U11 -$17.9M; U30 -$7.8M; U20 -$4.9M (imputed) |
| 3227 | Boston, MA | city | 2021→2022 | spend: housing_community_development | $119.7M | $157.2M | $37.6M (+31%) | `rule:current-operations` | E50 +$37.3M; F50 +$299K |
| 3228 | Fargo, ND | city | 2016→2017 | rev: state_aid | $71.6M | $34.0M | -$37.5M (-52%) | `rule:state-local-aid` | C46 -$32.0M; C89 -$5.2M; C30 -$636K |
| 3229 | Baltimore, MD | city | 2012→2013 | rev: other_revenue | $126.9M | $89.5M | -$37.5M (-30%) | `rule:misc-revenue` | U99 -$20.2M; U20 -$9.1M; U30 -$8.8M |
| 3230 | Charlotte, NC | city | 2019→2020 | rev: other_revenue | $95.7M | $133.2M | $37.4M (+39%) | `rule:interest-earnings` | U20 +$36.9M; U11 -$4.9M; U99 +$4.3M |
| 3231 | San Antonio, TX | city | 2012→2013 | spend: public_welfare | $138.4M | $101.0M | -$37.4M (-27%) | `rule:medicaid-welfare` | E79 -$37.5M; G79 +$116K; F79 +$12K |
| 3232 | Baltimore, MD | city | 2017→2018 | spend: interest_on_debt | $33.0M | $70.4M | $37.4M (+113%) | `rule:interest-paid` | I89 +$37.4M |
| 3233 | Detroit, MI | city | 2013→2014 | spend: highways | $125.9M | $88.5M | -$37.4M (-30%) | `rule:current-operations` | E44 -$77.5M; F44 +$37.4M; G44 +$2.7M |
| 3234 | San Jose, CA | city | 2013→2014 | spend: parks_recreation | $99.3M | $136.6M | $37.3M (+38%) | `rule:capital-outlay` | F61 +$29.3M; E61 +$8.0M; G61 +$42K |
| 3235 | Nashville, TN | city | 2022→2023 | spend: public_welfare | $109.0M | $71.7M | -$37.3M (-34%) | `rule:medicaid-welfare` | E79 -$37.3M |
| 3236 | Wichita, KS | city | 2022→2023 | spend: health | $3.2M | $40.3M | $37.1M (+1174%) | `rule:current-operations` | E32 +$37.1M |
| 3237 | Minneapolis, MN | city | 2022→2023 | rev: federal_aid | $62.4M | $99.5M | $37.1M (+59%) | `rule:federal-relief-2020-2024` | B89 +$37.1M |
| 3238 | Virginia Beach, VA | city | 2020→2021 | spend: parks_recreation | $138.2M | $101.2M | -$37.0M (-27%) | `rule:census-imputed` | F61 -$27.1M (imputed); E61 -$10.0M |
| 3239 | Mesa, AZ | city | 2021→2022 | spend: sewerage_solid_waste | $118.0M | $80.9M | -$37.0M (-31%) | `rule:census-imputed` | F80 -$28.1M (imputed); E81 -$3.2M; G81 -$3.1M (imputed) |
| 3240 | Fargo, ND | city | 2013→2014 | spend: other | $48.9M | $85.9M | $36.9M (+75%) | `rule:capital-outlay` | F89 +$37.2M; E89 -$898K; E66 +$340K |
| 3241 | Kansas City, MO | city | 2019→2020 | spend: interest_on_debt | $89.4M | $126.2M | $36.9M (+41%) | `rule:interest-paid` | I89 +$36.9M |
| 3242 | Charleston, WV | city | 2016→2017 | SPENDING TOTAL | $134.6M | $171.3M | $36.7M (+27%) | `rule:capital-outlay` | F61 +$21.1M; E62 +$4.8M; E23 +$4.5M |
| 3243 | Kansas City, MO | city | 2021→2022 | rev: other_taxes | $56.4M | $93.1M | $36.7M (+65%) | `rule:taxes` | T19 +$23.3M; T29 +$11.0M; T14 +$3.4M |
| 3244 | Little Rock, AR | city | 2022→2023 | rev: other_revenue | $23.0M | $59.7M | $36.7M (+159%) | `rule:interest-earnings` | U20 +$24.7M; U99 +$11.6M; U30 +$250K |
| 3245 | Boise, ID | city | 2022→2023 | spend: sewerage_solid_waste | $113.9M | $150.5M | $36.6M (+32%) | `rule:current-operations` | E80 +$30.7M; F80 +$3.9M; E81 +$2.0M |
| 3246 | Indianapolis, IN | city | 2015→2016 | spend: highways | $129.1M | $92.5M | -$36.5M (-28%) | `rule:capital-outlay` | F44 -$28.6M; E44 -$7.9M |
| 3247 | Sacramento, CA | city | 2012→2013 | rev: state_aid | $85.1M | $121.7M | $36.5M (+43%) | `rule:state-local-aid` | C89 +$39.1M; C46 -$2.7M; C91 -$847K |
| 3248 | Phoenix, AZ | city | 2016→2017 | spend: highways | $95.5M | $132.0M | $36.5M (+38%) | `rule:capital-outlay` | F44 +$45.9M; E44 -$10.4M; G44 +$1.0M |
| 3249 | Austin, TX | city | 2013→2014 | spend: natural_resources | $78.0M | $114.4M | $36.5M (+47%) | `rule:census-imputed` | G59 +$20.9M (imputed); F59 +$13.4M (imputed); E59 +$2.1M (imputed) |
| 3250 | New Orleans, LA | city | 2019→2020 | spend: interest_on_debt | $40.1M | $76.6M | $36.5M (+91%) | `rule:interest-paid` | I89 +$36.5M |
| 3251 | Portland, OR | city | 2020→2021 | rev: other_revenue | $78.5M | $42.1M | -$36.3M (-46%) | `rule:interest-earnings` | U20 -$30.7M; U40 -$7.1M; U99 +$2.0M |
| 3252 | Huntsville, AL | city | 2022→2023 | spend: parks_recreation | $77.9M | $41.6M | -$36.2M (-47%) | `rule:capital-outlay` | F61 -$42.4M; E61 +$6.2M |
| 3253 | Milwaukee, WI | city | 2022→2023 | rev: other_revenue | $55.0M | $91.2M | $36.2M (+66%) | `rule:interest-earnings` | U20 +$23.4M; U99 +$10.1M; U01 +$3.1M |
| 3254 | Indianapolis, IN | city | 2011→2012 | spend: housing_community_development | $136.5M | $100.3M | -$36.2M (-27%) | `rule:current-operations` | E50 -$16.1M; F50 -$10.6M; M50 -$9.2M |
| 3255 | Portland, OR | city | 2017→2018 | spend: housing_community_development | $141.3M | $105.2M | -$36.1M (-26%) | `rule:capital-outlay` | F50 -$49.6M; E50 +$13.5M |
| 3256 | Oklahoma City, OK | city | 2018→2019 | spend: other | $120.2M | $156.3M | $36.1M (+30%) | `rule:current-operations` | E89 +$23.2M; F01 +$11.2M; G89 -$3.1M |
| 3257 | Louisville, KY | city | 2021→2022 | rev: other_revenue | $52.1M | $88.2M | $36.1M (+69%) | `rule:misc-revenue` | U11 +$17.7M; U20 +$12.7M; U50 +$5.7M |
| 3258 | Indianapolis, IN | city | 2018→2019 | rev: other_revenue | $129.1M | $165.1M | $36.0M (+28%) | `rule:interest-earnings` | U20 +$21.1M; U99 +$11.8M; U11 +$3.9M |
| 3259 | Milwaukee, WI | city | 2019→2020 | rev: local_aid | $49.7M | $85.7M | $36.0M (+72%) | `rule:state-local-aid` | D89 +$36.8M; D46 -$837K |
| 3260 | Fort Worth, TX | city | 2017→2018 | spend: parks_recreation | $95.8M | $131.8M | $36.0M (+38%) | `rule:census-imputed` | F61 +$32.5M (imputed); E61 +$2.8M (imputed); G61 +$667K |
| 3261 | Anchorage, AK | city | 2020→2021 | rev: other_taxes | $81.1M | $117.0M | $35.9M (+44%) | `rule:taxes` | T19 +$16.8M; T10 +$14.0M; T24 +$3.7M |
| 3262 | Fargo, ND | city | 2016→2017 | spend: highways | $110.7M | $74.8M | -$35.9M (-32%) | `rule:capital-outlay` | F44 -$35.9M; E44 +$47K |
| 3263 | New Orleans, LA | city | 2012→2013 | spend: hospitals | $19.1M | $55.0M | $35.8M (+187%) | `rule:capital-outlay` | F36 +$31.5M; E36 +$4.2M; G36 +$105K |
| 3264 | Charlotte, NC | city | 2022→2023 | spend: government_administration | $101.5M | $137.3M | $35.8M (+35%) | `rule:current-operations` | E29 +$14.8M; F29 +$12.5M; E23 +$6.5M |
| 3265 | Jacksonville, FL | city | 2016→2017 | spend: highways | $47.5M | $83.2M | $35.8M (+75%) | `rule:capital-outlay` | F44 +$38.0M; E44 -$2.3M |
| 3266 | San Antonio, TX | city | 2019→2020 | rev: federal_aid | $105.4M | $69.7M | -$35.8M (-34%) | `rule:federal-relief-2020-2024` | B50 -$35.8M; B01 -$1.7M; B89 +$1.2M |
| 3267 | Indianapolis, IN | city | 2021→2022 | rev: local_aid | $27.4M | $63.1M | $35.7M (+130%) | `rule:census-imputed` | D89 +$35.7M (imputed) |
| 3268 | Oklahoma City, OK | city | 2019→2020 | spend: highways | $81.4M | $117.1M | $35.7M (+44%) | `rule:current-operations` | E44 +$22.8M; F44 +$12.2M; G44 +$680K |
| 3269 | Sacramento, CA | city | 2020→2021 | spend: parks_recreation | $97.9M | $133.5M | $35.6M (+36%) | `rule:capital-outlay` | F61 +$38.5M; E61 -$3.0M; G61 +$78K |
| 3270 | Detroit, MI | city | 2019→2020 | spend: government_administration | $130.8M | $95.2M | -$35.6M (-27%) | `rule:current-operations` | E29 -$45.0M; E25 +$9.8M; E23 -$381K |
| 3271 | Fargo, ND | city | 2013→2014 | spend: highways | $28.3M | $63.9M | $35.6M (+126%) | `rule:capital-outlay` | F44 +$34.7M; E44 +$894K |
| 3272 | Fresno, CA | city | 2022→2023 | spend: government_administration | $24.8M | $60.4M | $35.6M (+143%) | `rule:current-operations` | E29 +$35.6M |
| 3273 | Boston, MA | city | 2015→2016 | spend: highways | $121.9M | $86.3M | -$35.5M (-29%) | `rule:current-operations` | E44 -$22.8M; F44 -$12.8M; G44 +$43K |
| 3274 | Wichita, KS | city | 2011→2012 | spend: other | $74.2M | $109.7M | $35.5M (+48%) | `rule:capital-outlay` | F89 +$20.6M; E89 +$7.4M; F01 +$7.0M |
| 3275 | Portland, OR | city | 2021→2022 | spend: interest_on_debt | $104.4M | $139.9M | $35.5M (+34%) | `rule:interest-paid` | I89 +$35.5M |
| 3276 | Wichita, KS | city | 2020→2021 | spend: highways | $32.7M | $68.1M | $35.5M (+109%) | `rule:capital-outlay` | F44 +$34.6M; E44 +$837K |
| 3277 | Raleigh, NC | city | 2017→2018 | rev: state_aid | $59.1M | $23.7M | -$35.4M (-60%) | `rule:state-local-aid` | C30 -$30.7M; C94 -$4.0M; C89 -$812K |
| 3278 | Denver, CO | city | 2016→2017 | spend: sewerage_solid_waste | $125.9M | $161.3M | $35.3M (+28%) | `rule:capital-outlay` | F80 +$21.9M; G81 +$7.6M; E80 +$6.9M |
| 3279 | Albuquerque, NM | city | 2016→2017 | spend: housing_community_development | $37.2M | $1.9M | -$35.3M (-95%) | `rule:current-operations` | E50 -$35.3M |
| 3280 | El Paso, TX | city | 2014→2015 | spend: highways | $63.6M | $28.2M | -$35.3M (-56%) | `rule:capital-outlay` | F44 -$37.6M; G44 +$2.2M; E44 -$1.1M |
| 3281 | Des Moines, IA | city | 2023→2024 | spend: highways | $131.6M | $166.9M | $35.3M (+27%) | `rule:current-operations` | E44 +$35.3M |
| 3282 | Huntsville, AL | city | 2022→2023 | spend: other | $128.7M | $164.0M | $35.2M (+27%) | `rule:capital-outlay` | F89 +$32.3M; E66 +$1.6M; E89 +$1.2M |
| 3283 | Boston, MA | city | 2015→2016 | rev: federal_aid | $56.7M | $92.0M | $35.2M (+62%) | `rule:federal-aid` | B50 +$15.2M; B80 +$10.6M; B91 +$9.8M |
| 3284 | Des Moines, IA | city | 2023→2024 | spend: sewerage_solid_waste | $103.8M | $68.6M | -$35.2M (-34%) | `rule:capital-outlay` | F80 -$19.1M; E80 -$16.2M; E81 +$81K |
| 3285 | Portland, OR | city | 2019→2020 | spend: government_administration | $134.8M | $169.9M | $35.1M (+26%) | `rule:current-operations` | F31 +$14.0M; E23 +$12.8M; E29 +$5.2M |
| 3286 | Chicago, IL | city | 2019→2020 | spend: health | $137.7M | $172.8M | $35.1M (+26%) | `rule:current-operations` | E32 +$35.1M; G32 +$43K |
| 3287 | Seattle, WA | city | 2014→2015 | spend: government_administration | $73.8M | $108.8M | $35.0M (+47%) | `rule:current-operations` | E25 +$27.0M; M25 +$3.2M; E23 +$2.7M |
| 3288 | Virginia Beach, VA | city | 2019→2020 | spend: government_administration | $120.8M | $155.8M | $35.0M (+29%) | `rule:capital-outlay` | F31 +$24.0M; E29 +$10.9M; E25 +$646K (imputed) |
| 3289 | Tucson, AZ | city | 2021→2022 | rev: other_taxes | $72.5M | $107.5M | $35.0M (+48%) | `rule:census-imputed` | T29 +$17.0M (imputed); T28 +$15.7M; T15 +$1.3M (imputed) |
| 3290 | Omaha, NE | city | 2018→2019 | spend: sewerage_solid_waste | $110.4M | $145.3M | $35.0M (+32%) | `rule:capital-outlay` | F80 +$71.6M; G80 -$45.2M; E80 +$8.2M |
| 3291 | Los Angeles, CA | city | 2023→2024 | spend: public_welfare | $8.6M | $43.6M | $35.0M (+406%) | `rule:capital-outlay` | F79 +$35.0M |
| 3292 | Sioux Falls, SD | city | 2014→2015 | spend: parks_recreation | $68.4M | $33.5M | -$34.9M (-51%) | `rule:capital-outlay` | F61 -$32.8M; E61 -$3.8M; G61 +$1.7M |
| 3293 | New Orleans, LA | city | 2014→2015 | spend: highways | $65.7M | $100.4M | $34.8M (+53%) | `rule:capital-outlay` | F44 +$26.9M; E44 +$7.9M |
| 3294 | Boise, ID | city | 2017→2018 | spend: other | $68.7M | $103.5M | $34.7M (+51%) | `rule:census-imputed` | F89 +$25.4M; E89 +$15.7M (imputed); F01 -$6.9M (imputed) |
| 3295 | Detroit, MI | city | 2021→2022 | spend: housing_community_development | $123.1M | $157.8M | $34.7M (+28%) | `rule:pandemic-programs` | E50 +$27.6M; F50 +$7.1M |
| 3296 | Louisville, KY | city | 2014→2015 | spend: fire | $92.1M | $57.5M | -$34.6M (-38%) | `rule:capital-outlay` | G24 -$34.2M; E24 -$485K |
| 3297 | Detroit, MI | city | 2012→2013 | spend: highways | $91.3M | $125.9M | $34.6M (+38%) | `rule:current-operations` | E44 +$39.0M; F44 -$3.7M; G44 -$669K |
| 3298 | Newark, NJ | city | 2019→2020 | rev: other_taxes | $104.3M | $69.7M | -$34.6M (-33%) | `rule:taxes` | T19 -$30.9M; T99 -$2.8M; T29 -$839K |
| 3299 | San Antonio, TX | city | 2018→2019 | spend: government_administration | $108.1M | $142.7M | $34.6M (+32%) | `rule:current-operations` | E23 +$21.4M; E29 +$9.1M; E31 +$1.8M |
| 3300 | Houston, TX | city | 2017→2018 | rev: federal_aid | $102.5M | $137.0M | $34.5M (+34%) | `rule:federal-aid` | B89 +$35.6M; B01 -$21.6M; B42 +$14.0M |
| 3301 | Columbus, OH | city | 2012→2013 | spend: highways | $115.8M | $150.2M | $34.4M (+30%) | `rule:capital-outlay` | F44 +$39.8M; E44 -$3.3M; G44 -$2.1M |
| 3302 | Kansas City, MO | city | 2015→2016 | spend: highways | $118.0M | $83.7M | -$34.3M (-29%) | `rule:capital-outlay` | F44 -$31.4M; E44 -$2.9M |
| 3303 | San Jose, CA | city | 2012→2013 | spend: housing_community_development | $51.0M | $16.7M | -$34.3M (-67%) | `rule:current-operations` | E50 -$26.3M; M50 -$7.5M; F50 -$445K |
| 3304 | Kansas City, MO | city | 2019→2020 | rev: federal_aid | $37.2M | $71.5M | $34.2M (+92%) | `rule:federal-relief-2020-2024` | B01 +$32.0M; B46 +$8.4M; B50 -$5.7M |
| 3305 | Kansas City, MO | city | 2020→2021 | spend: housing_community_development | $77.0M | $111.3M | $34.2M (+44%) | `rule:pandemic-programs` | E50 +$34.6M; F50 -$368K |
| 3306 | Albuquerque, NM | city | 2022→2023 | spend: highways | $83.2M | $49.0M | -$34.2M (-41%) | `rule:capital-outlay` | F44 -$34.6M; E44 +$384K |
| 3307 | Sioux Falls, SD | city | 2021→2022 | spend: sewerage_solid_waste | $52.7M | $86.7M | $34.0M (+65%) | `rule:capital-outlay` | F80 +$24.8M; F81 +$5.1M; E80 +$2.7M |
| 3308 | Fargo, ND | city | 2021→2022 | spend: highways | $59.4M | $93.5M | $34.0M (+57%) | `rule:capital-outlay` | F44 +$25.5M; E44 +$8.6M |
| 3309 | Omaha, NE | city | 2011→2012 | spend: sewerage_solid_waste | $110.3M | $144.3M | $33.9M (+31%) | `rule:capital-outlay` | F80 +$32.8M; E81 +$1.7M; E80 -$550K |
| 3310 | Phoenix, AZ | city | 2022→2023 | spend: parks_recreation | $126.8M | $160.7M | $33.8M (+27%) | `rule:current-operations` | E61 +$17.6M; F61 +$16.2M |
| 3311 | Memphis, TN | city | 2023→2024 | spend: parks_recreation | $118.9M | $85.1M | -$33.8M (-28%) | `rule:capital-outlay` | F61 -$30.9M; E61 -$2.9M |
| 3312 | Las Vegas, NV | city | 2019→2020 | rev: federal_aid | $37.0M | $70.8M | $33.8M (+91%) | `rule:census-imputed` | B89 +$27.1M (imputed); B50 +$6.7M (imputed) |
| 3313 | Anchorage, AK | city | 2017→2018 | spend: other | $116.6M | $150.3M | $33.7M (+29%) | `rule:current-operations` | E89 +$28.6M; F89 -$19.3M; F60 +$15.1M |
| 3314 | Mesa, AZ | city | 2023→2024 | spend: interest_on_debt | $35.2M | $68.8M | $33.6M (+96%) | `rule:interest-paid` | I89 +$33.6M |
| 3315 | Albuquerque, NM | city | 2014→2015 | spend: sewerage_solid_waste | $127.7M | $161.3M | $33.6M (+26%) | `rule:capital-outlay` | F80 +$18.9M; E81 +$8.0M; E80 +$7.1M |
| 3316 | Tucson, AZ | city | 2021→2022 | rev: charges_fees | $129.6M | $163.2M | $33.6M (+26%) | `rule:census-imputed` | A01 +$40.6M; A89 -$8.2M (imputed); A50 +$2.2M (imputed) |
| 3317 | Omaha, NE | city | 2020→2021 | spend: government_administration | $57.8M | $91.2M | $33.4M (+58%) | `rule:capital-outlay` | F31 +$35.5M; M23 -$2.4M; E29 +$791K |
| 3318 | Sacramento, CA | city | 2019→2020 | spend: highways | $31.7M | $65.1M | $33.4M (+105%) | `rule:capital-outlay` | F44 +$38.8M; E44 -$3.4M; M44 -$2.0M |
| 3319 | Louisville, KY | city | 2014→2015 | spend: government_administration | $69.0M | $102.4M | $33.4M (+48%) | `rule:current-operations` | E23 +$32.8M; E29 +$1.7M; G29 -$1.2M |
| 3320 | Las Vegas, NV | city | 2022→2023 | spend: government_administration | $88.6M | $121.9M | $33.3M (+38%) | `rule:capital-outlay` | F31 +$18.1M; E23 +$7.2M; E29 +$5.3M |
| 3321 | Fresno, CA | city | 2022→2023 | spend: housing_community_development | $74.4M | $107.7M | $33.3M (+45%) | `rule:pandemic-programs` | E50 +$41.2M; F50 -$7.9M |
| 3322 | Tucson, AZ | city | 2021→2022 | rev: federal_aid | $80.5M | $113.8M | $33.3M (+41%) | `rule:census-imputed` | B89 +$99.8M (imputed); B50 -$50.7M (imputed); B01 -$15.8M (imputed) |
| 3323 | New Orleans, LA | city | 2019→2020 | rev: other_taxes | $119.8M | $86.6M | -$33.3M (-28%) | `rule:taxes` | T19 -$20.2M; T15 -$7.8M; T28 -$4.9M |
| 3324 | Mesa, AZ | city | 2016→2017 | spend: interest_on_debt | $31.7M | $65.0M | $33.2M (+105%) | `rule:interest-paid` | I89 +$33.2M |
| 3325 | Mesa, AZ | city | 2013→2014 | spend: highways | $51.1M | $84.4M | $33.2M (+65%) | `rule:capital-outlay` | F44 +$36.2M; G44 -$15.9M; E44 +$13.0M |
| 3326 | Phoenix, AZ | city | 2019→2020 | spend: government_administration | $121.2M | $154.4M | $33.2M (+27%) | `rule:current-operations` | E29 +$21.4M; E23 +$16.3M; F31 -$4.6M |
| 3327 | Indianapolis, IN | city | 2015→2016 | rev: local_aid | $12.1M | $45.2M | $33.0M (+272%) | `rule:state-local-aid` | D89 +$42.5M; D94 -$9.5M |
| 3328 | Raleigh, NC | city | 2021→2022 | spend: parks_recreation | $81.8M | $114.8M | $33.0M (+40%) | `rule:capital-outlay` | F61 +$26.4M; E61 +$6.7M; G61 -$123K |
| 3329 | Tucson, AZ | city | 2016→2017 | spend: highways | $65.3M | $98.2M | $33.0M (+51%) | `rule:capital-outlay` | G44 +$28.5M; F44 +$6.7M; E44 -$2.2M |
| 3330 | Huntsville, AL | city | 2020→2021 | spend: highways | $64.7M | $31.8M | -$32.9M (-51%) | `rule:capital-outlay` | F44 -$37.8M; E44 +$5.0M; G44 -$62K |
| 3331 | Fort Worth, TX | city | 2020→2021 | rev: state_aid | $77.6M | $44.7M | -$32.8M (-42%) | `rule:state-local-aid` | C50 -$12.3M; C89 -$11.7M; C46 -$4.7M |
| 3332 | Las Vegas, NV | city | 2012→2013 | spend: parks_recreation | $96.3M | $63.5M | -$32.8M (-34%) | `rule:capital-outlay` | F61 -$30.6M; M61 -$2.0M; E61 -$245K |
| 3333 | Sacramento, CA | city | 2019→2020 | spend: housing_community_development | $44.3M | $77.0M | $32.7M (+74%) | `rule:current-operations` | E50 +$32.7M |
| 3334 | Newark, NJ | city | 2015→2016 | rev: charges_fees | $87.0M | $54.4M | -$32.6M (-37%) | `rule:census-imputed` | A50 -$28.2M (imputed); A60 -$4.9M (imputed); A80 +$505K (imputed) |
| 3335 | Phoenix, AZ | city | 2023→2024 | spend: k12_education | $35.5M | $3.0M | -$32.6M (-92%) | `rule:current-operations` | E12 -$31.7M; F12 -$901K |
| 3336 | Portland, OR | city | 2016→2017 | rev: local_aid | $71.0M | $103.6M | $32.6M (+46%) | `rule:state-local-aid` | D89 +$31.8M; D50 +$5.5M; D46 -$2.6M |
| 3337 | Albuquerque, NM | city | 2018→2019 | rev: federal_aid | $35.5M | $68.1M | $32.6M (+92%) | `rule:federal-aid` | B94 +$11.2M; B50 +$10.4M; B42 +$7.2M |
| 3338 | Sacramento, CA | city | 2012→2013 | spend: interest_on_debt | $46.4M | $79.0M | $32.5M (+70%) | `rule:interest-paid` | I89 +$32.5M |
| 3339 | Fresno, CA | city | 2016→2017 | rev: local_aid | $0K | $32.5M | $32.5M (new) | `rule:state-local-aid` | D94 +$32.2M; D89 +$261K |
| 3340 | Oklahoma City, OK | city | 2013→2014 | rev: local_aid | $5.3M | $37.7M | $32.4M (+614%) | `rule:state-local-aid` | D50 +$14.2M; D94 +$11.8M; D89 +$11.3M |
| 3341 | Memphis, TN | city | 2015→2016 | rev: state_aid | $111.3M | $143.7M | $32.4M (+29%) | `rule:state-local-aid` | C91 +$36.7M; C89 -$9.4M; C30 +$4.6M |
| 3342 | Louisville, KY | city | 2015→2016 | spend: fire | $57.5M | $89.8M | $32.3M (+56%) | `rule:capital-outlay` | G24 +$30.7M; E24 +$1.6M |
| 3343 | Virginia Beach, VA | city | 2013→2014 | spend: highways | $104.5M | $136.8M | $32.3M (+31%) | `rule:current-operations` | E44 +$19.2M; F44 +$13.1M |
| 3344 | Philadelphia, PA | city | 2014→2015 | rev: other_revenue | $86.1M | $53.8M | -$32.3M (-37%) | `rule:misc-revenue` | U01 -$14.7M; U20 -$12.8M; U99 -$3.3M |
| 3345 | Salt Lake City, UT | city | 2013→2014 | spend: interest_on_debt | $37.8M | $5.6M | -$32.3M (-85%) | `rule:interest-paid` | I89 -$32.3M |
| 3346 | Huntsville, AL | city | 2021→2022 | rev: state_aid | $54.8M | $22.5M | -$32.3M (-59%) | `rule:state-local-aid` | C89 -$32.3M |
| 3347 | Memphis, TN | city | 2015→2016 | rev: local_aid | $121.7M | $153.9M | $32.2M (+26%) | `rule:state-local-aid` | D89 +$27.5M; D30 +$4.6M; D94 +$154K |
| 3348 | Portland, OR | city | 2022→2023 | rev: local_aid | $124.2M | $92.0M | -$32.2M (-26%) | `rule:state-local-aid` | D89 -$32.2M |
| 3349 | Oklahoma City, OK | city | 2019→2020 | rev: local_aid | $66.0M | $33.9M | -$32.1M (-49%) | `rule:state-local-aid` | D89 -$32.1M |
| 3350 | Louisville, KY | city | 2014→2015 | rev: other_revenue | $90.6M | $58.5M | -$32.1M (-35%) | `rule:census-imputed` | U20 -$29.1M (imputed); U01 -$6.2M; U11 +$3.9M |
| 3351 | Louisville, KY | city | 2014→2015 | spend: interest_on_debt | $105.1M | $137.2M | $32.1M (+31%) | `rule:census-imputed` | I89 +$32.1M (imputed) |
| 3352 | Houston, TX | city | 2012→2013 | spend: health | $111.9M | $79.9M | -$32.0M (-29%) | `rule:current-operations` | E32 -$24.3M; F32 -$6.9M; G32 -$859K |
| 3353 | Little Rock, AR | city | 2019→2020 | spend: sewerage_solid_waste | $75.1M | $107.0M | $32.0M (+43%) | `rule:census-imputed` | F80 +$25.3M (imputed); F81 +$9.1M; E81 +$3.8M (imputed) |
| 3354 | Columbus, OH | city | 2013→2014 | spend: other | $66.2M | $98.1M | $32.0M (+48%) | `rule:capital-outlay` | E89 +$21.3M; G89 +$16.6M; E66 -$7.8M |
| 3355 | Atlanta, GA | city | 2023→2024 | spend: public_welfare | $27.7M | $59.6M | $31.9M (+115%) | `rule:medicaid-welfare` | E79 +$31.9M |
| 3356 | Nashville, TN | city | 2014→2015 | spend: health | $88.4M | $56.6M | -$31.9M (-36%) | `rule:capital-outlay` | F32 -$29.4M; E32 -$2.9M; G32 +$469K |
| 3357 | Wichita, KS | city | 2022→2023 | spend: housing_community_development | $32.1M | $305K | -$31.8M (-99%) | `rule:capital-outlay` | F50 -$31.8M; E50 +$14K |
| 3358 | Salt Lake City, UT | city | 2017→2018 | spend: sewerage_solid_waste | $43.2M | $75.0M | $31.8M (+74%) | `rule:census-imputed` | F80 +$28.6M (imputed); E80 +$1.7M; G80 +$747K |
| 3359 | Sacramento, CA | city | 2019→2020 | rev: state_aid | $41.7M | $73.4M | $31.7M (+76%) | `rule:state-local-aid` | C89 +$32.4M; C91 -$1.4M; C46 +$727K |
| 3360 | Philadelphia, PA | city | 2022→2023 | rev: local_aid | $26.6M | $58.3M | $31.6M (+119%) | `rule:state-local-aid` | D89 +$31.6M |
| 3361 | Memphis, TN | city | 2021→2022 | spend: parks_recreation | $49.1M | $80.8M | $31.6M (+64%) | `rule:current-operations` | E61 +$19.7M; F61 +$11.9M; G61 -$23K |
| 3362 | Tucson, AZ | city | 2023→2024 | spend: parks_recreation | $72.6M | $41.1M | -$31.6M (-43%) | `rule:current-operations` | E61 -$25.5M; F61 -$6.1M |
| 3363 | Columbus, OH | city | 2022→2023 | spend: housing_community_development | $87.3M | $118.9M | $31.6M (+36%) | `rule:current-operations` | E50 +$22.8M; F50 +$8.8M |
| 3364 | Salt Lake City, UT | city | 2016→2017 | spend: health | $5.3M | $36.8M | $31.5M (+600%) | `rule:census-imputed` | E32 +$31.4M (imputed); F32 +$89K; G32 +$89K |
| 3365 | Fargo, ND | city | 2021→2022 | spend: sewerage_solid_waste | $60.9M | $92.4M | $31.5M (+52%) | `rule:capital-outlay` | F80 +$26.8M; E81 +$2.9M; E80 +$1.5M |
| 3366 | Tucson, AZ | city | 2021→2022 | spend: parks_recreation | $45.8M | $14.3M | -$31.5M (-69%) | `rule:census-imputed` | E61 -$33.7M (imputed); F61 +$2.7M (imputed); G61 -$533K (imputed) |
| 3367 | Boston, MA | city | 2016→2017 | spend: highways | $86.3M | $117.8M | $31.5M (+37%) | `rule:capital-outlay` | F44 +$28.2M; E44 +$3.1M; G44 +$221K |
| 3368 | Philadelphia, PA | city | 2020→2021 | spend: parks_recreation | $74.6M | $106.1M | $31.4M (+42%) | `rule:current-operations` | E61 +$25.3M; F61 +$5.8M; G61 +$400K |
| 3369 | New Orleans, LA | city | 2014→2015 | spend: hospitals | $63.7M | $32.3M | -$31.4M (-49%) | `rule:capital-outlay` | F36 -$23.0M; G36 -$17.7M; E36 +$9.3M |
| 3370 | Fresno, CA | city | 2016→2017 | rev: state_aid | $28.9M | $60.3M | $31.4M (+109%) | `rule:state-local-aid` | C94 +$25.0M; C89 +$6.7M; C50 -$688K |
| 3371 | El Paso, TX | city | 2013→2014 | spend: sewerage_solid_waste | $110.1M | $141.4M | $31.3M (+28%) | `rule:capital-outlay` | F80 +$23.7M; G80 +$7.6M; E81 +$5.9M |
| 3372 | Wichita, KS | city | 2022→2023 | spend: sewerage_solid_waste | $44.0M | $75.3M | $31.3M (+71%) | `rule:capital-outlay` | F80 +$24.7M; E80 +$6.9M; E81 -$366K |
| 3373 | Des Moines, IA | city | 2017→2018 | spend: other | $110.2M | $141.5M | $31.3M (+28%) | `rule:capital-outlay` | F01 +$10.3M; F89 +$8.6M; E89 +$6.0M |
| 3374 | Honolulu, HI | city | 2022→2023 | spend: highways | $108.5M | $139.7M | $31.3M (+29%) | `rule:capital-outlay` | F44 +$20.7M; E44 +$10.6M |
| 3375 | Huntsville, AL | city | 2020→2021 | rev: state_aid | $23.6M | $54.8M | $31.2M (+132%) | `rule:state-local-aid` | C89 +$42.4M; C30 -$7.1M; C46 -$4.0M |
| 3376 | Nashville, TN | city | 2012→2013 | spend: highways | $39.2M | $70.4M | $31.2M (+79%) | `rule:capital-outlay` | F44 +$27.1M; E44 +$2.3M; G44 +$1.7M |
| 3377 | Portland, ME | city | 2022→2023 | spend: other | $40.3M | $71.4M | $31.1M (+77%) | `rule:capital-outlay` | F89 +$40.5M; E89 -$8.9M; F01 -$4.7M |
| 3378 | Austin, TX | city | 2020→2021 | rev: federal_aid | $89.5M | $120.6M | $31.1M (+35%) | `rule:census-imputed` | B89 +$105.9M (imputed); B50 -$40.7M (imputed); B42 -$17.3M (imputed) |
| 3379 | Anchorage, AK | city | 2017→2018 | rev: other_revenue | $69.4M | $38.3M | -$31.1M (-45%) | `rule:interest-earnings` | U20 -$33.2M; U99 +$6.5M; U01 -$4.3M |
| 3380 | Austin, TX | city | 2013→2014 | rev: other_taxes | $121.4M | $152.4M | $31.0M (+26%) | `rule:census-imputed` | T19 +$17.8M (imputed); T29 +$9.9M (imputed); T15 +$3.3M (imputed) |
| 3381 | Columbus, OH | city | 2017→2018 | rev: federal_aid | $100.1M | $131.0M | $31.0M (+31%) | `rule:federal-aid` | B89 +$19.0M; B42 +$6.5M; B46 +$6.2M |
| 3382 | San Antonio, TX | city | 2012→2013 | rev: local_aid | $54.3M | $85.3M | $31.0M (+57%) | `rule:state-local-aid` | D89 +$17.7M; D21 +$15.2M; D50 -$1.0M |
| 3383 | Anchorage, AK | city | 2021→2022 | rev: other_taxes | $117.0M | $148.0M | $31.0M (+26%) | `rule:taxes` | T19 +$18.9M; T24 +$6.0M; T10 +$2.2M |
| 3384 | Denver, CO | city | 2017→2018 | rev: local_aid | $22.0M | $53.0M | $31.0M (+141%) | `rule:state-local-aid` | D89 +$30.9M; D50 +$52K |
| 3385 | Columbus, OH | city | 2021→2022 | spend: housing_community_development | $56.4M | $87.3M | $30.9M (+55%) | `rule:current-operations` | E50 +$30.5M; F50 +$446K |
| 3386 | Columbus, OH | city | 2016→2017 | rev: other_revenue | $101.6M | $132.5M | $30.9M (+30%) | `rule:misc-revenue` | U99 +$23.4M; U11 +$3.8M; U20 +$3.5M |
| 3387 | Albuquerque, NM | city | 2022→2023 | rev: state_aid | $37.3M | $68.2M | $30.9M (+83%) | `rule:state-local-aid` | C89 +$30.9M |
| 3388 | Des Moines, IA | city | 2020→2021 | rev: federal_aid | $44.1M | $75.0M | $30.9M (+70%) | `rule:federal-relief-2020-2024` | B01 +$24.3M; B89 +$6.9M; B50 -$320K |
| 3389 | Fresno, CA | city | 2016→2017 | rev: federal_aid | $31.1M | $61.9M | $30.9M (+99%) | `rule:federal-aid` | B94 +$30.9M; B89 +$23.8M; B46 -$12.8M |
| 3390 | Portland, ME | city | 2021→2022 | spend: other | $71.2M | $40.3M | -$30.8M (-43%) | `rule:capital-outlay` | F89 -$26.5M; F01 -$4.9M; E89 -$2.0M |
| 3391 | Baltimore, MD | city | 2022→2023 | spend: highways | $99.4M | $130.2M | $30.8M (+31%) | `rule:capital-outlay` | F44 +$22.1M; E44 +$8.7M |
| 3392 | Raleigh, NC | city | 2023→2024 | spend: parks_recreation | $104.8M | $135.6M | $30.8M (+29%) | `rule:capital-outlay` | F61 +$20.1M; E61 +$10.7M |
| 3393 | Houston, TX | city | 2014→2015 | spend: parks_recreation | $81.5M | $112.2M | $30.7M (+38%) | `rule:capital-outlay` | G61 +$21.4M; F61 +$12.5M; E61 -$3.2M |
| 3394 | El Paso, TX | city | 2013→2014 | rev: federal_aid | $44.0M | $74.8M | $30.7M (+70%) | `rule:federal-aid` | B94 +$28.9M; B01 +$8.8M; B89 -$5.5M |
| 3395 | Sacramento, CA | city | 2019→2020 | spend: parks_recreation | $67.2M | $97.9M | $30.7M (+46%) | `rule:capital-outlay` | F61 +$34.4M; E61 -$2.7M; M61 -$999K |
| 3396 | Baltimore, MD | city | 2020→2021 | spend: parks_recreation | $49.1M | $79.8M | $30.7M (+63%) | `rule:current-operations` | E61 +$25.3M; F61 +$5.4M |
| 3397 | Atlanta, GA | city | 2023→2024 | spend: highways | $104.6M | $135.1M | $30.6M (+29%) | `rule:current-operations` | E44 +$23.4M; F44 +$7.1M |
| 3398 | Wichita, KS | city | 2013→2014 | spend: highways | $105.2M | $74.7M | -$30.5M (-29%) | `rule:capital-outlay` | F44 -$32.1M; E44 +$1.7M; G44 -$86K |
| 3399 | Charleston, SC | city | 2021→2022 | spend: other | $96.3M | $65.8M | -$30.5M (-32%) | `rule:census-imputed` | F60 -$22.5M (imputed); E89 -$8.2M (imputed); M89 +$7.1M |
| 3400 | Detroit, MI | city | 2022→2023 | rev: other_revenue | $105.4M | $135.8M | $30.4M (+29%) | `rule:interest-earnings` | U20 +$27.8M; U40 -$4.0M; U30 +$3.4M |
| 3401 | Sacramento, CA | city | 2013→2014 | rev: state_aid | $121.7M | $91.2M | -$30.4M (-25%) | `rule:state-local-aid` | C89 -$36.2M; C46 +$3.8M; C30 +$1.0M |
| 3402 | Salt Lake City, UT | city | 2018→2019 | rev: sales_tax | $62.7M | $93.1M | $30.4M (+48%) | `rule:taxes` | T09 +$30.4M |
| 3403 | Mesa, AZ | city | 2021→2022 | spend: parks_recreation | $48.0M | $78.4M | $30.4M (+63%) | `rule:census-imputed` | E61 +$25.5M (imputed); F61 +$5.0M (imputed); G61 -$119K (imputed) |
| 3404 | Memphis, TN | city | 2015→2016 | spend: housing_community_development | $61.7M | $31.4M | -$30.3M (-49%) | `rule:capital-outlay` | F50 -$21.9M; E50 -$8.4M; G50 +$5K |
| 3405 | Jacksonville, FL | city | 2013→2014 | spend: health | $48.9M | $79.3M | $30.3M (+62%) | `rule:current-operations` | E32 +$30.1M; G32 +$492K; F32 -$258K |
| 3406 | Louisville, KY | city | 2013→2014 | spend: highways | $63.8M | $94.1M | $30.3M (+48%) | `rule:census-imputed` | E44 +$14.0M (imputed); G44 +$10.9M (imputed); F44 +$5.4M (imputed) |
| 3407 | Fort Worth, TX | city | 2020→2021 | spend: health | $34.7M | $65.0M | $30.3M (+87%) | `rule:current-operations` | E32 +$30.3M |
| 3408 | Nashville, TN | city | 2013→2014 | spend: health | $58.2M | $88.4M | $30.3M (+52%) | `rule:capital-outlay` | F32 +$29.4M; E32 +$694K; G32 +$159K |
| 3409 | Kansas City, MO | city | 2023→2024 | spend: government_administration | $86.7M | $116.9M | $30.2M (+35%) | `rule:current-operations` | E29 +$26.8M; E23 +$1.5M; F29 +$1.5M |
| 3410 | Albuquerque, NM | city | 2023→2024 | spend: highways | $49.0M | $18.8M | -$30.2M (-62%) | `rule:capital-outlay` | F44 -$25.4M; E44 -$4.8M |
| 3411 | Baltimore, MD | city | 2022→2023 | spend: interest_on_debt | $36.9M | $67.0M | $30.2M (+82%) | `rule:interest-paid` | I89 +$30.2M |
| 3412 | Sacramento, CA | city | 2023→2024 | rev: state_aid | $49.7M | $79.9M | $30.1M (+61%) | `rule:state-local-aid` | C89 +$30.1M |
| 3413 | Albuquerque, NM | city | 2023→2024 | rev: other_revenue | $94.6M | $124.7M | $30.1M (+32%) | `rule:interest-earnings` | U20 +$40.2M; U99 -$10.0M; U40 -$155K |
| 3414 | Philadelphia, PA | city | 2021→2022 | rev: local_aid | $56.7M | $26.6M | -$30.1M (-53%) | `rule:state-local-aid` | D89 -$29.6M; D92 -$518K |
| 3415 | Minneapolis, MN | city | 2021→2022 | rev: other_taxes | $86.9M | $117.0M | $30.1M (+35%) | `rule:taxes` | T29 +$12.6M; T19 +$9.1M; T15 +$7.1M |
| 3416 | Philadelphia, PA | city | 2013→2014 | spend: parks_recreation | $84.2M | $114.2M | $30.1M (+36%) | `rule:current-operations` | E61 +$40.1M; F61 -$9.5M; G61 -$469K |
| 3417 | Albuquerque, NM | city | 2023→2024 | rev: state_aid | $68.2M | $98.2M | $30.0M (+44%) | `rule:state-local-aid` | C89 +$30.0M |
| 3418 | Philadelphia, PA | city | 2016→2017 | spend: k12_education | $104.2M | $134.2M | $30.0M (+29%) | `rule:current-operations` | M12 +$30.0M |
| 3419 | El Paso, TX | city | 2012→2013 | spend: sewerage_solid_waste | $80.1M | $110.1M | $30.0M (+37%) | `rule:capital-outlay` | F80 +$17.6M; G81 +$8.7M; E80 +$5.4M |
| 3420 | Nashville, TN | city | 2012→2013 | spend: government_administration | $101.5M | $131.4M | $29.9M (+29%) | `rule:capital-outlay` | F29 +$9.5M; G29 +$8.4M; F31 +$3.8M |
| 3421 | Houston, TX | city | 2014→2015 | rev: local_aid | $58.0M | $87.9M | $29.8M (+51%) | `rule:state-local-aid` | D42 +$29.0M; D89 +$870K |
| 3422 | Milwaukee, WI | city | 2018→2019 | rev: other_revenue | $106.9M | $77.1M | -$29.8M (-28%) | `rule:misc-revenue` | U99 -$19.8M; U20 -$8.9M; U11 -$872K |
| 3423 | Salt Lake City, UT | city | 2021→2022 | spend: government_administration | $44.5M | $74.3M | $29.8M (+67%) | `rule:current-operations` | E29 +$17.7M; E31 +$7.3M; E23 +$3.0M |
| 3424 | Louisville, KY | city | 2017→2018 | spend: health | $97.9M | $68.1M | -$29.8M (-30%) | `rule:current-operations` | E32 -$29.4M; F32 -$1.0M; G32 +$600K |
| 3425 | New Orleans, LA | city | 2021→2022 | spend: parks_recreation | $66.5M | $36.8M | -$29.7M (-45%) | `rule:current-operations` | E61 -$29.7M; F61 -$43K |
| 3426 | Oklahoma City, OK | city | 2021→2022 | rev: other_revenue | $70.4M | $40.7M | -$29.7M (-42%) | `rule:interest-earnings` | U20 -$47.7M; U01 +$9.7M; U50 +$8.5M |
| 3427 | Sacramento, CA | city | 2014→2015 | spend: housing_community_development | $39.4M | $69.1M | $29.7M (+75%) | `rule:capital-outlay` | F50 +$27.1M; E50 +$2.6M |
| 3428 | Sacramento, CA | city | 2015→2016 | rev: sales_tax | $116.6M | $146.3M | $29.7M (+25%) | `rule:taxes` | T09 +$29.7M |
| 3429 | Virginia Beach, VA | city | 2016→2017 | spend: other | $98.8M | $128.5M | $29.7M (+30%) | `rule:current-operations` | E89 +$37.2M; E60 -$9.5M; F89 +$4.2M |
| 3430 | Fargo, ND | city | 2014→2015 | spend: highways | $63.9M | $93.5M | $29.7M (+46%) | `rule:capital-outlay` | F44 +$29.0M; E44 +$685K |
| 3431 | Detroit, MI | city | 2012→2013 | rev: other_revenue | $54.8M | $84.4M | $29.7M (+54%) | `rule:misc-revenue` | U99 +$14.2M; U11 +$7.9M; U30 +$4.7M |
| 3432 | Raleigh, NC | city | 2023→2024 | spend: housing_community_development | $31.2M | $60.8M | $29.6M (+95%) | `rule:capital-outlay` | F50 +$20.4M; E50 +$9.2M |
| 3433 | Minneapolis, MN | city | 2019→2020 | rev: federal_aid | $30.9M | $60.5M | $29.6M (+96%) | `rule:federal-relief-2020-2024` | B42 +$31.5M; B46 -$4.1M; B89 +$2.1M |
| 3434 | Portland, ME | city | 2023→2024 | spend: other | $71.4M | $101.0M | $29.6M (+41%) | `rule:current-operations` | E89 +$41.7M; F89 -$34.9M; F01 +$14.7M |
| 3435 | Charleston, SC | city | 2017→2018 | spend: sewerage_solid_waste | $10.0M | $39.6M | $29.6M (+295%) | `rule:census-imputed` | F80 +$17.3M; E80 +$11.1M (imputed); E81 +$1.1M (imputed) |
| 3436 | Houston, TX | city | 2019→2020 | spend: parks_recreation | $118.1M | $88.5M | -$29.5M (-25%) | `rule:capital-outlay` | F61 -$27.9M; E61 -$1.2M; G61 -$453K |
| 3437 | Boston, MA | city | 2014→2015 | rev: federal_aid | $86.3M | $56.7M | -$29.5M (-34%) | `rule:federal-aid` | B50 -$20.7M; B80 -$6.3M; B91 -$5.8M |
| 3438 | Mesa, AZ | city | 2023→2024 | spend: government_administration | $71.6M | $101.1M | $29.5M (+41%) | `rule:current-operations` | E23 +$32.4M; E25 +$10.0M; E31 -$9.7M (imputed) |
| 3439 | Kansas City, MO | city | 2019→2020 | spend: housing_community_development | $47.5M | $77.0M | $29.5M (+62%) | `rule:current-operations` | E50 +$33.7M; F50 -$4.2M |
| 3440 | Houston, TX | city | 2019→2020 | spend: housing_community_development | $83.7M | $113.0M | $29.4M (+35%) | `rule:current-operations` | E50 +$28.1M; G50 +$1.0M; F50 +$230K |
| 3441 | San Antonio, TX | city | 2013→2014 | spend: government_administration | $81.2M | $110.6M | $29.3M (+36%) | `rule:current-operations` | E31 +$16.6M; E23 +$9.0M; F31 +$3.4M |
| 3442 | Louisville, KY | city | 2013→2014 | rev: other_taxes | $57.8M | $87.1M | $29.3M (+51%) | `rule:census-imputed` | T19 +$20.4M; T29 +$7.1M (imputed); T12 +$2.2M |
| 3443 | Louisville, KY | city | 2017→2018 | spend: highways | $82.6M | $111.9M | $29.2M (+35%) | `rule:current-operations` | E44 +$25.8M; G44 +$2.4M; F44 +$937K |
| 3444 | Jacksonville, FL | city | 2012→2013 | spend: interest_on_debt | $96.1M | $125.3M | $29.2M (+30%) | `rule:interest-paid` | I89 +$29.2M |
| 3445 | Minneapolis, MN | city | 2014→2015 | rev: local_aid | $64.8M | $94.0M | $29.2M (+45%) | `rule:state-local-aid` | D89 +$29.2M |
| 3446 | Minneapolis, MN | city | 2011→2012 | spend: highways | $94.6M | $123.7M | $29.2M (+31%) | `rule:capital-outlay` | F44 +$29.3M; E44 -$159K |
| 3447 | Fargo, ND | city | 2021→2022 | rev: other_revenue | $80.3M | $51.2M | -$29.1M (-36%) | `rule:misc-revenue` | U01 -$13.8M; U99 -$10.8M; U20 -$5.3M |
| 3448 | Louisville, KY | city | 2015→2016 | spend: highways | $54.8M | $83.9M | $29.1M (+53%) | `rule:current-operations` | E44 +$15.7M; F44 +$15.5M; G44 -$2.1M |
| 3449 | San Diego, CA | city | 2013→2014 | spend: health | $5.3M | $34.4M | $29.1M (+547%) | `rule:current-operations` | E32 +$30.1M; F32 -$971K; G32 -$29K |
| 3450 | Seattle, WA | city | 2019→2020 | spend: housing_community_development | $94.1M | $123.1M | $29.0M (+31%) | `rule:current-operations` | E50 +$20.9M; F50 +$6.0M; G50 +$2.2M |
| 3451 | Albuquerque, NM | city | 2012→2013 | spend: sewerage_solid_waste | $91.2M | $120.1M | $29.0M (+32%) | `rule:current-operations` | E80 +$14.0M; E81 +$13.9M; F80 +$1.3M |
| 3452 | Raleigh, NC | city | 2023→2024 | rev: federal_aid | $57.9M | $86.8M | $28.9M (+50%) | `rule:federal-relief-2020-2024` | B89 +$28.9M |
| 3453 | Baltimore, MD | city | 2019→2020 | spend: housing_community_development | $96.1M | $67.3M | -$28.8M (-30%) | `rule:capital-outlay` | F50 -$46.6M; E50 +$17.8M |
| 3454 | Des Moines, IA | city | 2021→2022 | rev: federal_aid | $75.0M | $46.2M | -$28.8M (-38%) | `rule:federal-relief-2020-2024` | B89 +$34.5M; B01 -$33.2M; B50 -$30.2M |
| 3455 | Indianapolis, IN | city | 2016→2017 | rev: local_aid | $45.2M | $16.4M | -$28.8M (-64%) | `rule:state-local-aid` | D89 -$38.3M; D94 +$9.5M |
| 3456 | Louisville, KY | city | 2016→2017 | spend: fire | $89.8M | $61.0M | -$28.8M (-32%) | `rule:capital-outlay` | G24 -$30.9M; E24 +$2.2M |
| 3457 | Memphis, TN | city | 2018→2019 | spend: highways | $37.2M | $66.0M | $28.8M (+77%) | `rule:capital-outlay` | F44 +$32.8M; E44 -$4.1M; G44 +$84K |
| 3458 | Albuquerque, NM | city | 2022→2023 | spend: housing_community_development | $51.5M | $22.7M | -$28.7M (-56%) | `rule:capital-outlay` | F50 -$14.7M; E50 -$14.0M |
| 3459 | Omaha, NE | city | 2021→2022 | spend: government_administration | $91.2M | $62.5M | -$28.7M (-32%) | `rule:capital-outlay` | F31 -$35.9M; E31 +$5.7M; E29 +$1.2M |
| 3460 | Huntsville, AL | city | 2020→2021 | rev: other_revenue | $37.9M | $66.6M | $28.7M (+76%) | `rule:misc-revenue` | U01 +$17.9M; U99 +$15.2M; U20 -$6.9M |
| 3461 | Raleigh, NC | city | 2015→2016 | spend: government_administration | $71.1M | $42.5M | -$28.7M (-40%) | `rule:capital-outlay` | F31 -$30.3M; E29 +$10.1M; E31 -$8.4M |
| 3462 | Denver, CO | city | 2011→2012 | spend: sewerage_solid_waste | $86.6M | $115.2M | $28.7M (+33%) | `rule:capital-outlay` | F80 +$25.4M; E80 +$1.9M; E81 +$1.4M |
| 3463 | Milwaukee, WI | city | 2019→2020 | spend: interest_on_debt | $93.6M | $65.0M | -$28.7M (-31%) | `rule:interest-paid` | I89 -$28.7M |
| 3464 | Fresno, CA | city | 2017→2018 | rev: other_revenue | $54.1M | $25.5M | -$28.6M (-53%) | `rule:misc-revenue` | U99 -$24.7M; U20 -$1.9M; U11 -$1.8M |
| 3465 | Raleigh, NC | city | 2022→2023 | rev: other_revenue | $14.1M | $42.7M | $28.6M (+203%) | `rule:interest-earnings` | U20 +$27.6M; U11 +$3.3M; U99 -$1.6M |
| 3466 | Portland, OR | city | 2013→2014 | rev: other_revenue | $42.1M | $70.7M | $28.6M (+68%) | `rule:misc-revenue` | U01 +$11.8M; U11 +$9.8M; U50 +$4.2M |
| 3467 | Louisville, KY | city | 2020→2021 | spend: housing_community_development | $52.9M | $81.5M | $28.6M (+54%) | `rule:pandemic-programs` | E50 +$22.7M; G50 +$5.9M |
| 3468 | Mesa, AZ | city | 2014→2015 | spend: highways | $84.4M | $55.8M | -$28.6M (-34%) | `rule:capital-outlay` | F44 -$29.8M; E44 +$1.2M |
| 3469 | Kansas City, MO | city | 2013→2014 | spend: highways | $94.8M | $123.3M | $28.6M (+30%) | `rule:current-operations` | E44 +$24.1M; F44 +$4.4M |
| 3470 | Virginia Beach, VA | city | 2022→2023 | spend: highways | $113.6M | $142.1M | $28.5M (+25%) | `rule:capital-outlay` | F44 +$24.8M; E44 +$3.7M |
| 3471 | Charlotte, NC | city | 2013→2014 | spend: parks_recreation | $81.2M | $109.6M | $28.3M (+35%) | `rule:capital-outlay` | F61 +$25.1M; E61 +$3.3M; G61 -$74K |
| 3472 | Portland, OR | city | 2013→2014 | rev: local_aid | $90.7M | $62.4M | -$28.3M (-31%) | `rule:state-local-aid` | D89 -$20.3M; D46 -$8.2M; D30 +$183K |
| 3473 | Albuquerque, NM | city | 2022→2023 | spend: public_welfare | $82.1M | $110.4M | $28.3M (+34%) | `rule:medicaid-welfare` | E79 +$28.3M |
| 3474 | Mesa, AZ | city | 2021→2022 | spend: fire | $91.4M | $119.6M | $28.3M (+31%) | `rule:census-imputed` | E24 +$28.2M (imputed); F24 +$1.1M (imputed); G24 -$1.1M (imputed) |
| 3475 | Raleigh, NC | city | 2014→2015 | spend: police | $101.2M | $129.4M | $28.3M (+28%) | `rule:capital-outlay` | F62 +$27.5M; E62 +$913K; G62 -$195K |
| 3476 | Las Vegas, NV | city | 2019→2020 | rev: other_revenue | $88.3M | $60.1M | -$28.2M (-32%) | `rule:census-imputed` | U20 -$8.6M (imputed); U99 -$8.6M (imputed); U30 -$5.1M (imputed) |
| 3477 | Boston, MA | city | 2020→2021 | spend: housing_community_development | $91.4M | $119.7M | $28.2M (+31%) | `rule:current-operations` | E50 +$23.6M; F50 +$4.7M |
| 3478 | Fresno, CA | city | 2022→2023 | rev: local_aid | $7.2M | $35.4M | $28.2M (+391%) | `rule:state-local-aid` | D89 +$28.2M |
| 3479 | Denver, CO | city | 2014→2015 | rev: federal_aid | $2.7M | $30.9M | $28.2M (+1041%) | `rule:federal-aid` | B01 +$20.6M; B42 +$8.5M; B89 -$1.2M |
| 3480 | Milwaukee, WI | city | 2016→2017 | rev: other_revenue | $66.7M | $94.8M | $28.1M (+42%) | `rule:misc-revenue` | U99 +$21.7M; U20 +$6.0M; U50 +$645K |
| 3481 | Phoenix, AZ | city | 2018→2019 | spend: k12_education | $30.8M | $2.7M | -$28.1M (-91%) | `rule:current-operations` | E12 -$27.8M; G12 -$237K; F12 -$7K |
| 3482 | Baltimore, MD | city | 2022→2023 | spend: housing_community_development | $73.2M | $45.2M | -$28.1M (-38%) | `rule:capital-outlay` | F50 -$19.3M; E50 -$8.8M |
| 3483 | Tucson, AZ | city | 2015→2016 | spend: government_administration | $63.3M | $91.4M | $28.1M (+44%) | `rule:census-imputed` | E29 +$15.3M (imputed); E25 +$11.1M (imputed); E23 +$7.6M (imputed) |
| 3484 | Fresno, CA | city | 2015→2016 | spend: sewerage_solid_waste | $95.0M | $123.0M | $28.0M (+29%) | `rule:capital-outlay` | F80 +$31.8M; E81 -$7.2M; F81 +$4.9M |
| 3485 | Houston, TX | city | 2013→2014 | spend: housing_community_development | $86.0M | $58.0M | -$28.0M (-33%) | `rule:current-operations` | E50 -$26.7M; F50 -$1.5M; G50 +$201K |
| 3486 | Oklahoma City, OK | city | 2013→2014 | spend: highways | $62.5M | $90.5M | $28.0M (+45%) | `rule:capital-outlay` | F44 +$20.8M; E44 +$5.9M; G44 +$1.3M |
| 3487 | Baltimore, MD | city | 2013→2014 | spend: parks_recreation | $80.9M | $53.0M | -$27.9M (-34%) | `rule:capital-outlay` | F61 -$23.5M; E61 -$4.3M |
| 3488 | Nashville, TN | city | 2012→2013 | spend: health | $86.0M | $58.2M | -$27.8M (-32%) | `rule:current-operations` | E32 -$27.9M; F32 +$100K; G32 +$14K |
| 3489 | Louisville, KY | city | 2013→2014 | spend: housing_community_development | $63.0M | $35.3M | -$27.7M (-44%) | `rule:census-imputed` | E50 -$24.9M (imputed); G50 -$2.4M (imputed); F50 -$438K (imputed) |
| 3490 | Fresno, CA | city | 2012→2013 | spend: government_administration | $15.5M | $43.1M | $27.6M (+178%) | `rule:current-operations` | E29 +$13.6M; E23 +$8.8M; E25 +$4.1M |
| 3491 | Sioux Falls, SD | city | 2020→2021 | rev: federal_aid | $74.0M | $46.5M | -$27.5M (-37%) | `rule:federal-relief-2020-2024` | B42 -$52.2M; B89 +$44.5M; B50 -$14.4M |
| 3492 | El Paso, TX | city | 2019→2020 | rev: other_revenue | $91.4M | $63.9M | -$27.5M (-30%) | `rule:misc-revenue` | U11 -$18.2M; U20 -$6.7M; U99 +$4.0M |
| 3493 | Salt Lake City, UT | city | 2018→2019 | spend: interest_on_debt | $65.5M | $93.0M | $27.5M (+42%) | `rule:census-imputed` | I89 +$27.5M (imputed) |
| 3494 | Las Vegas, NV | city | 2012→2013 | spend: natural_resources | $51.6M | $24.1M | -$27.5M (-53%) | `rule:capital-outlay` | F59 -$27.7M; E59 +$135K; G59 +$29K |
| 3495 | Tucson, AZ | city | 2016→2017 | rev: other_revenue | $41.6M | $14.1M | -$27.5M (-66%) | `rule:misc-revenue` | U99 -$21.4M; U20 -$4.3M; U30 -$3.1M |
| 3496 | Anchorage, AK | city | 2011→2012 | spend: government_administration | $56.7M | $29.2M | -$27.4M (-48%) | `rule:current-operations` | E23 -$22.6M; E31 -$4.1M; E25 -$466K |
| 3497 | Salt Lake City, UT | city | 2021→2022 | rev: local_aid | $39.3M | $12.0M | -$27.3M (-70%) | `rule:state-local-aid` | D42 -$30.6M; D89 +$10.1M; D50 -$5.5M |
| 3498 | Wichita, KS | city | 2020→2021 | spend: housing_community_development | $148K | $27.4M | $27.2M (+18388%) | `rule:capital-outlay` | F50 +$27.4M; E50 -$148K |
| 3499 | Columbus, OH | city | 2012→2013 | spend: other | $93.3M | $66.2M | -$27.2M (-29%) | `rule:capital-outlay` | F89 -$29.4M; E89 +$9.1M; G89 -$3.7M |
| 3500 | Portland, OR | city | 2013→2014 | spend: housing_community_development | $106.7M | $79.5M | -$27.1M (-25%) | `rule:current-operations` | E50 -$20.1M; F50 -$6.8M; G50 -$253K |
| 3501 | Albuquerque, NM | city | 2012→2013 | spend: interest_on_debt | $26.8M | $53.9M | $27.1M (+101%) | `rule:interest-paid` | I89 +$27.1M |
| 3502 | Anchorage, AK | city | 2014→2015 | rev: other_revenue | $81.1M | $54.0M | -$27.1M (-33%) | `rule:interest-earnings` | U20 -$22.1M; U11 -$5.0M; U01 -$2.3M |
| 3503 | El Paso, TX | city | 2019→2020 | spend: highways | $89.2M | $62.3M | -$26.9M (-30%) | `rule:capital-outlay` | F44 -$12.6M; G44 -$10.9M; E44 -$2.5M |
| 3504 | Las Vegas, NV | city | 2017→2018 | spend: natural_resources | $10.9M | $37.9M | $26.9M (+246%) | `rule:capital-outlay` | F59 +$27.7M; E59 -$782K |
| 3505 | Albuquerque, NM | city | 2023→2024 | spend: government_administration | $74.8M | $47.9M | -$26.9M (-36%) | `rule:pandemic-programs` | E23 -$12.8M; E31 -$9.7M; E25 -$4.1M |
| 3506 | Philadelphia, PA | city | 2017→2018 | spend: parks_recreation | $102.0M | $128.9M | $26.9M (+26%) | `rule:capital-outlay` | F61 +$20.7M; E61 +$6.2M |
| 3507 | Wichita, KS | city | 2011→2012 | spend: highways | $72.9M | $99.8M | $26.8M (+37%) | `rule:capital-outlay` | F44 +$30.4M; E44 -$3.6M |
| 3508 | Philadelphia, PA | city | 2018→2019 | rev: other_revenue | $96.0M | $122.8M | $26.8M (+28%) | `rule:interest-earnings` | U20 +$16.5M; U50 +$16.5M; U99 -$5.4M |
| 3509 | Atlanta, GA | city | 2018→2019 | spend: fire | $65.3M | $92.0M | $26.7M (+41%) | `rule:current-operations` | E24 +$19.2M; G24 +$7.7M; F24 -$206K |
| 3510 | Louisville, KY | city | 2020→2021 | spend: health | $87.8M | $114.5M | $26.7M (+30%) | `rule:current-operations` | E32 +$31.0M; G32 -$2.7M; F32 -$1.6M |
| 3511 | Providence, RI | city | 2021→2022 | spend: other | $60.7M | $87.3M | $26.7M (+44%) | `rule:capital-outlay` | F89 +$31.9M; E89 -$6.1M; E66 +$530K |
| 3512 | Denver, CO | city | 2015→2016 | rev: federal_aid | $30.9M | $4.3M | -$26.6M (-86%) | `rule:federal-aid` | B01 -$17.0M; B42 -$8.5M; B89 -$765K |
| 3513 | Milwaukee, WI | city | 2015→2016 | spend: interest_on_debt | $46.4M | $72.8M | $26.4M (+57%) | `rule:interest-paid` | I89 +$26.4M |
| 3514 | Oklahoma City, OK | city | 2021→2022 | rev: local_aid | $40.0M | $66.5M | $26.4M (+66%) | `rule:state-local-aid` | D89 +$26.4M |
| 3515 | Boise, ID | city | 2017→2018 | spend: sewerage_solid_waste | $95.9M | $69.5M | -$26.4M (-28%) | `rule:census-imputed` | F80 -$27.4M (imputed); G80 -$5.2M (imputed); E80 +$4.6M (imputed) |
| 3516 | Salt Lake City, UT | city | 2020→2021 | rev: local_aid | $13.0M | $39.3M | $26.4M (+203%) | `rule:state-local-aid` | D42 +$23.3M; D46 +$1.4M; D50 +$1.3M |
| 3517 | Oklahoma City, OK | city | 2022→2023 | rev: local_aid | $66.5M | $92.8M | $26.4M (+40%) | `rule:state-local-aid` | D89 +$26.4M |
| 3518 | Memphis, TN | city | 2020→2021 | spend: highways | $91.0M | $64.6M | -$26.4M (-29%) | `rule:capital-outlay` | F44 -$17.2M; E44 -$9.2M; G44 +$76K |
| 3519 | Virginia Beach, VA | city | 2018→2019 | rev: federal_aid | $97.4M | $71.1M | -$26.3M (-27%) | `rule:federal-aid` | B89 -$23.1M; B80 -$5.0M; B21 +$2.8M |
| 3520 | Memphis, TN | city | 2015→2016 | rev: federal_aid | $59.8M | $33.5M | -$26.3M (-44%) | `rule:federal-aid` | B89 -$20.6M; B50 -$7.4M; B94 +$1.4M |
| 3521 | Memphis, TN | city | 2016→2017 | rev: federal_aid | $33.5M | $59.8M | $26.3M (+79%) | `rule:federal-aid` | B91 +$26.4M; B80 -$1.7M; B94 +$1.0M |
| 3522 | Mesa, AZ | city | 2016→2017 | rev: other_revenue | $19.9M | $46.2M | $26.3M (+132%) | `rule:misc-revenue` | U11 +$23.4M; U99 -$6.7M; U40 +$5.8M |
| 3523 | Des Moines, IA | city | 2023→2024 | rev: other_revenue | $39.3M | $65.6M | $26.3M (+67%) | `rule:census-imputed` | U20 +$29.7M (imputed); U99 -$12.8M (imputed); U50 +$7.9M |
| 3524 | Sioux Falls, SD | city | 2013→2014 | spend: sewerage_solid_waste | $42.7M | $16.5M | -$26.2M (-61%) | `rule:capital-outlay` | F80 -$21.4M; F81 -$4.6M; E80 -$1.3M |
| 3525 | Fresno, CA | city | 2015→2016 | spend: highways | $84.9M | $58.7M | -$26.2M (-31%) | `rule:capital-outlay` | E44 -$12.7M; F44 -$12.0M; G44 -$1.5M |
| 3526 | Fort Worth, TX | city | 2021→2022 | rev: other_taxes | $96.0M | $122.2M | $26.2M (+27%) | `rule:taxes` | T19 +$16.7M; T15 +$4.8M; T29 +$4.4M |
| 3527 | Las Vegas, NV | city | 2014→2015 | rev: local_aid | $69.2M | $95.3M | $26.1M (+38%) | `rule:state-local-aid` | D94 +$19.4M; D89 +$7.1M; D30 -$306K |
| 3528 | El Paso, TX | city | 2017→2018 | spend: government_administration | $51.3M | $25.4M | -$26.0M (-51%) | `rule:current-operations` | E31 -$22.4M; E29 -$3.2M; E23 -$1.9M |
| 3529 | Burlington, VT | city | 2021→2022 | rev: charges_fees | $47.2M | $73.2M | $26.0M (+55%) | `rule:charges` | A01 +$10.2M; A44 +$6.0M; A50 +$5.1M |
| 3530 | Austin, TX | city | 2021→2022 | rev: state_aid | $17.4M | $43.3M | $25.9M (+149%) | `rule:census-imputed` | C89 +$25.9M (imputed) |
| 3531 | Fresno, CA | city | 2020→2021 | spend: sewerage_solid_waste | $80.3M | $106.1M | $25.8M (+32%) | `rule:capital-outlay` | G80 +$10.1M; E80 +$7.7M; F80 +$6.0M |
| 3532 | Fresno, CA | city | 2017→2018 | rev: local_aid | $32.5M | $6.8M | -$25.7M (-79%) | `rule:state-local-aid` | D94 -$26.5M; D89 +$845K |
| 3533 | Columbus, OH | city | 2019→2020 | spend: housing_community_development | $35.4M | $61.0M | $25.6M (+72%) | `rule:current-operations` | E50 +$32.6M; F50 -$7.0M |
| 3534 | Philadelphia, PA | city | 2023→2024 | rev: local_aid | $58.3M | $83.8M | $25.6M (+44%) | `rule:state-local-aid` | D89 +$25.6M |
| 3535 | Louisville, KY | city | 2022→2023 | spend: fire | $77.7M | $103.2M | $25.5M (+33%) | `rule:current-operations` | E24 +$25.9M; F24 -$323K |
| 3536 | Albuquerque, NM | city | 2020→2021 | spend: highways | $60.3M | $85.8M | $25.5M (+42%) | `rule:capital-outlay` | F44 +$26.2M; E44 -$2.5M; G44 +$1.9M |
| 3537 | Fort Worth, TX | city | 2013→2014 | rev: state_aid | $40.4M | $65.8M | $25.5M (+63%) | `rule:state-local-aid` | C89 +$13.5M; C46 +$10.3M; C30 +$914K |
| 3538 | Salt Lake City, UT | city | 2015→2016 | spend: police | $57.7M | $83.1M | $25.4M (+44%) | `rule:current-operations` | E62 +$25.4M |
| 3539 | Charlotte, NC | city | 2017→2018 | spend: housing_community_development | $70.2M | $95.6M | $25.4M (+36%) | `rule:capital-outlay` | F50 +$16.6M; E50 +$8.6M; G50 +$124K |
| 3540 | Kansas City, MO | city | 2020→2021 | rev: state_aid | $46.0M | $71.4M | $25.4M (+55%) | `rule:state-local-aid` | C80 +$11.4M; C46 +$6.4M; C89 +$5.4M |
| 3541 | San Antonio, TX | city | 2017→2018 | rev: local_aid | $60.6M | $35.2M | -$25.4M (-42%) | `rule:state-local-aid` | D89 -$30.2M; D46 +$3.7M; D50 +$1.5M |
| 3542 | Jacksonville, FL | city | 2012→2013 | rev: federal_aid | $84.2M | $58.9M | -$25.4M (-30%) | `rule:federal-aid` | B42 -$22.2M; B89 -$2.1M; B79 -$1.8M |
| 3543 | Manchester, NH | city | 2015→2016 | spend: other | $83.3M | $108.6M | $25.3M (+30%) | `rule:capital-outlay` | F89 +$13.6M; F01 +$11.4M; E89 +$451K |
| 3544 | Chicago, IL | city | 2022→2023 | spend: parks_recreation | $33.3M | $58.5M | $25.3M (+76%) | `rule:current-operations` | E61 +$25.3M |
| 3545 | Tucson, AZ | city | 2022→2023 | spend: housing_community_development | $50.4M | $75.6M | $25.3M (+50%) | `rule:current-operations` | E50 +$25.3M; F50 -$26K |
| 3546 | Sioux Falls, SD | city | 2022→2023 | rev: other_revenue | $15.6M | $40.8M | $25.2M (+162%) | `rule:misc-revenue` | U50 +$18.3M; U01 +$4.5M; U20 +$1.7M |
| 3547 | Indianapolis, IN | city | 2013→2014 | rev: other_taxes | $81.9M | $107.0M | $25.2M (+31%) | `rule:taxes` | T99 +$15.1M; T11 +$6.5M; T19 +$6.3M |
| 3548 | Salt Lake City, UT | city | 2017→2018 | spend: parks_recreation | $9.6M | $34.7M | $25.1M (+262%) | `rule:current-operations` | E61 +$24.2M; G61 +$801K; F61 +$67K |
| 3549 | Denver, CO | city | 2017→2018 | spend: health | $59.3M | $84.3M | $25.0M (+42%) | `rule:capital-outlay` | F32 +$24.8M; E32 +$192K |
| 3550 | Tucson, AZ | city | 2017→2018 | spend: other | $82.6M | $57.6M | -$25.0M (-30%) | `rule:census-imputed` | E01 -$34.6M; F01 +$12.6M (imputed); F89 -$1.6M |
| 3551 | Memphis, TN | city | 2019→2020 | spend: highways | $66.0M | $91.0M | $25.0M (+38%) | `rule:capital-outlay` | F44 +$19.6M; E44 +$5.3M; G44 +$37K |
| 3552 | San Antonio, TX | city | 2013→2014 | spend: k12_education | $62.2M | $37.3M | -$25.0M (-40%) | `rule:current-operations` | E12 -$25.8M; F12 +$600K; G12 +$240K |
| 3553 | Fresno, CA | city | 2020→2021 | rev: other_revenue | $45.1M | $20.2M | -$25.0M (-55%) | `rule:interest-earnings` | U20 -$25.8M; U99 +$2.0M; U30 -$959K |
| 3554 | Denver, CO | city | 2018→2019 | spend: health | $84.3M | $109.3M | $24.9M (+30%) | `rule:current-operations` | E32 +$46.9M; F32 -$22.0M |
| 3555 | Cheyenne, WY | city | 2019→2020 | SPENDING TOTAL | $96.9M | $121.8M | $24.9M (+26%) | `rule:capital-outlay` | F44 +$13.1M; F25 +$6.0M; E44 +$5.1M |
| 3556 | Fresno, CA | city | 2016→2017 | rev: other_revenue | $29.3M | $54.1M | $24.8M (+85%) | `rule:misc-revenue` | U99 +$22.3M; U01 +$3.5M; U30 -$3.3M |
| 3557 | Minneapolis, MN | city | 2013→2014 | spend: government_administration | $60.3M | $35.5M | -$24.8M (-41%) | `rule:current-operations` | E29 -$18.6M; E31 -$6.2M; E23 -$280K |
| 3558 | Salt Lake City, UT | city | 2021→2022 | rev: other_revenue | $68.3M | $93.1M | $24.8M (+36%) | `rule:interest-earnings` | U20 +$13.0M; U99 +$8.0M; U30 +$3.5M |
| 3559 | Anchorage, AK | city | 2022→2023 | spend: health | $73.9M | $49.3M | -$24.6M (-33%) | `rule:pandemic-programs` | E32 -$24.6M; F32 +$2K |
| 3560 | Anchorage, AK | city | 2012→2013 | rev: other_revenue | $37.4M | $62.0M | $24.6M (+66%) | `rule:misc-revenue` | U99 +$9.2M; U11 +$6.4M; U20 +$5.0M |
| 3561 | Newark, NJ | city | 2016→2017 | rev: charges_fees | $54.4M | $79.0M | $24.6M (+45%) | `rule:census-imputed` | A50 +$20.9M; A80 +$4.5M (imputed); A89 -$836K (imputed) |
| 3562 | Wichita, KS | city | 2017→2018 | spend: sewerage_solid_waste | $66.9M | $42.4M | -$24.5M (-37%) | `rule:census-imputed` | F80 -$27.3M (imputed); E80 +$2.5M (imputed); E81 +$351K (imputed) |
| 3563 | Mesa, AZ | city | 2017→2018 | rev: other_revenue | $46.2M | $21.7M | -$24.5M (-53%) | `rule:misc-revenue` | U11 -$23.4M; U01 -$951K; U20 -$822K |
| 3564 | Raleigh, NC | city | 2021→2022 | rev: local_aid | $55.9M | $80.4M | $24.5M (+44%) | `rule:state-local-aid` | D89 +$69.8M; D30 -$23.8M; D94 -$21.3M |
| 3565 | Newark, NJ | city | 2016→2017 | rev: other_revenue | $57.5M | $33.2M | -$24.3M (-42%) | `rule:census-imputed` | U30 -$11.5M (imputed); U99 -$5.7M (imputed); U20 -$3.7M (imputed) |
| 3566 | Mesa, AZ | city | 2017→2018 | spend: sewerage_solid_waste | $94.9M | $119.2M | $24.3M (+26%) | `rule:current-operations` | E80 +$13.4M; F80 +$7.5M; G81 +$3.0M |
| 3567 | El Paso, TX | city | 2018→2019 | rev: other_revenue | $67.2M | $91.4M | $24.2M (+36%) | `rule:misc-revenue` | U11 +$17.8M; U20 +$3.3M; U01 +$2.3M |
| 3568 | Mesa, AZ | city | 2021→2022 | spend: highways | $47.5M | $71.8M | $24.2M (+51%) | `rule:census-imputed` | F44 +$22.1M (imputed); E44 +$2.2M (imputed) |
| 3569 | Baltimore, MD | city | 2016→2017 | rev: other_revenue | $66.9M | $91.1M | $24.2M (+36%) | `rule:misc-revenue` | U99 +$24.0M; U20 -$7.8M; U01 +$7.4M |
| 3570 | Burlington, VT | city | 2021→2022 | rev: state_aid | $7.6M | $31.8M | $24.2M (+318%) | `rule:state-local-aid` | C89 +$30.1M; C46 -$2.8M; C30 -$1.4M |
| 3571 | El Paso, TX | city | 2012→2013 | spend: parks_recreation | $30.4M | $54.5M | $24.1M (+79%) | `rule:capital-outlay` | F61 +$21.1M; E61 +$3.0M |
| 3572 | Milwaukee, WI | city | 2014→2015 | rev: federal_aid | $18.7M | $42.7M | $24.1M (+129%) | `rule:federal-aid` | B89 +$14.3M; B42 +$7.3M; B46 +$3.5M |
| 3573 | Las Vegas, NV | city | 2020→2021 | spend: housing_community_development | $21.2M | $45.3M | $24.1M (+113%) | `rule:census-imputed` | E50 +$23.3M (imputed); G50 +$743K (imputed) |
| 3574 | Fargo, ND | city | 2022→2023 | rev: state_aid | $51.2M | $75.2M | $24.0M (+47%) | `rule:state-local-aid` | C89 +$24.0M |
| 3575 | Tucson, AZ | city | 2015→2016 | spend: highways | $41.3M | $65.3M | $24.0M (+58%) | `rule:census-imputed` | F44 +$28.3M (imputed); E44 -$5.1M (imputed); G44 +$849K (imputed) |
| 3576 | Providence, RI | city | 2020→2021 | rev: local_aid | $49.3M | $73.3M | $24.0M (+49%) | `rule:state-local-aid` | D21 +$24.0M |
| 3577 | New Orleans, LA | city | 2018→2019 | spend: interest_on_debt | $64.1M | $40.1M | -$23.9M (-37%) | `rule:interest-paid` | I89 -$23.9M |
| 3578 | Seattle, WA | city | 2011→2012 | spend: housing_community_development | $29.5M | $53.4M | $23.9M (+81%) | `rule:current-operations` | E50 +$24.7M; M50 -$803K |
| 3579 | Wilmington, DE | city | 2018→2019 | rev: charges_fees | $24.2M | $48.0M | $23.8M (+98%) | `rule:charges` | A80 +$12.8M; A03 +$8.2M; A89 +$2.6M |
| 3580 | Omaha, NE | city | 2015→2016 | spend: fire | $74.9M | $98.6M | $23.8M (+32%) | `rule:current-operations` | E24 +$24.1M; G24 -$827K; F24 +$484K |
| 3581 | Providence, RI | city | 2019→2020 | spend: government_administration | $48.5M | $72.2M | $23.8M (+49%) | `rule:capital-outlay` | G31 +$19.9M; E23 +$4.8M; E31 -$1.2M |
| 3582 | Atlanta, GA | city | 2022→2023 | spend: highways | $80.8M | $104.6M | $23.7M (+29%) | `rule:current-operations` | E44 +$21.0M; F44 +$2.7M |
| 3583 | Dallas, TX | city | 2021→2022 | spend: natural_resources | $66.7M | $43.0M | -$23.7M (-36%) | `rule:capital-outlay` | F59 -$24.6M; E59 +$954K |
| 3584 | Fargo, ND | city | 2022→2023 | rev: other_revenue | $51.2M | $74.9M | $23.7M (+46%) | `rule:misc-revenue` | U99 +$11.1M; U20 +$10.8M; U01 +$2.3M |
| 3585 | Fort Worth, TX | city | 2019→2020 | spend: health | $11.0M | $34.7M | $23.7M (+215%) | `rule:current-operations` | E32 +$23.7M |
| 3586 | Bridgeport, CT | city | 2021→2022 | rev: other_revenue | $2.4M | $26.0M | $23.6M (+984%) | `rule:misc-revenue` | U99 +$7.4M; U01 +$6.0M; U11 +$5.3M |
| 3587 | Louisville, KY | city | 2014→2015 | spend: health | $91.2M | $114.8M | $23.6M (+26%) | `rule:capital-outlay` | G32 +$20.8M; F32 +$4.7M; E32 -$2.0M |
| 3588 | Jacksonville, FL | city | 2016→2017 | rev: federal_aid | $88.9M | $112.5M | $23.6M (+27%) | `rule:federal-aid` | B89 +$23.8M; B94 +$1.9M; B46 -$1.2M |
| 3589 | Salt Lake City, UT | city | 2016→2017 | spend: sewerage_solid_waste | $19.6M | $43.2M | $23.6M (+120%) | `rule:current-operations` | E81 +$19.4M; F80 +$4.6M (imputed); G80 -$1.6M |
| 3590 | Huntsville, AL | city | 2013→2014 | rev: other_revenue | $45.6M | $22.0M | -$23.6M (-52%) | `rule:census-imputed` | U20 -$19.7M (imputed); U01 -$4.5M (imputed); U99 +$1.5M (imputed) |
| 3591 | New Orleans, LA | city | 2017→2018 | spend: parks_recreation | $77.0M | $100.5M | $23.5M (+31%) | `rule:current-operations` | E61 +$23.5M |
| 3592 | Fort Worth, TX | city | 2022→2023 | spend: parks_recreation | $71.1M | $94.6M | $23.5M (+33%) | `rule:current-operations` | E61 +$20.4M; F61 +$3.1M |
| 3593 | Denver, CO | city | 2017→2018 | rev: federal_aid | $1.5M | $25.0M | $23.5M (+1583%) | `rule:federal-aid` | B01 +$23.1M; B89 +$413K |
| 3594 | Baltimore, MD | city | 2021→2022 | rev: local_aid | $26.5M | $49.9M | $23.4M (+88%) | `rule:state-local-aid` | D89 +$23.4M |
| 3595 | Jackson, MS | city | 2016→2017 | rev: state_aid | $39.3M | $62.7M | $23.4M (+60%) | `rule:state-local-aid` | C30 +$18.9M; C46 +$2.7M; C42 +$1.1M |
| 3596 | Sioux Falls, SD | city | 2021→2022 | spend: fire | $37.9M | $61.3M | $23.4M (+62%) | `rule:capital-outlay` | F24 +$21.4M; E24 +$2.0M |
| 3597 | Atlanta, GA | city | 2017→2018 | spend: parks_recreation | $54.1M | $77.4M | $23.4M (+43%) | `rule:current-operations` | E61 +$17.0M; F61 +$6.3M; G61 +$119K |
| 3598 | Indianapolis, IN | city | 2014→2015 | spend: sewerage_solid_waste | $42.6M | $65.9M | $23.3M (+55%) | `rule:current-operations` | E80 +$22.1M; E81 +$1.2M |
| 3599 | San Diego, CA | city | 2022→2023 | spend: health | $16.8M | $40.1M | $23.2M (+138%) | `rule:current-operations` | E32 +$15.8M; F32 +$7.5M |
| 3600 | Fargo, ND | city | 2018→2019 | spend: sewerage_solid_waste | $25.6M | $48.8M | $23.2M (+91%) | `rule:capital-outlay` | F80 +$13.0M; G80 +$6.9M; E80 +$3.2M |
| 3601 | Honolulu, HI | city | 2017→2018 | spend: housing_community_development | $71.8M | $95.0M | $23.2M (+32%) | `rule:current-operations` | E50 +$19.2M; G50 +$4.1M; F50 -$70K |
| 3602 | Burlington, VT | city | 2021→2022 | spend: other | $62.1M | $85.3M | $23.2M (+37%) | `rule:capital-outlay` | E01 +$11.1M; F89 +$10.0M; F01 +$5.2M |
| 3603 | Fresno, CA | city | 2012→2013 | rev: state_aid | $54.6M | $31.4M | -$23.2M (-42%) | `rule:state-local-aid` | C89 -$10.3M; C80 -$6.8M; C91 -$6.3M |
| 3604 | Salt Lake City, UT | city | 2012→2013 | spend: interest_on_debt | $14.7M | $37.8M | $23.2M (+158%) | `rule:census-imputed` | I89 +$23.2M (imputed) |
| 3605 | Fargo, ND | city | 2015→2016 | rev: other_revenue | $39.9M | $63.0M | $23.1M (+58%) | `rule:misc-revenue` | U01 +$10.0M; U99 +$8.8M; U20 +$5.5M |
| 3606 | Minneapolis, MN | city | 2021→2022 | spend: health | $18.6M | $41.7M | $23.1M (+124%) | `rule:current-operations` | E32 +$23.1M |
| 3607 | Jackson, MS | city | 2021→2022 | spend: other | $65.9M | $42.8M | -$23.1M (-35%) | `rule:capital-outlay` | F89 -$9.7M; E89 -$8.2M; F01 -$7.5M |
| 3608 | Charleston, WV | city | 2016→2017 | spend: parks_recreation | $23.5M | $46.6M | $23.1M (+98%) | `rule:capital-outlay` | F61 +$21.1M; E61 +$2.3M; G61 -$275K |
| 3609 | Fresno, CA | city | 2021→2022 | rev: state_aid | $89.2M | $112.3M | $23.1M (+26%) | `rule:state-local-aid` | C89 +$86.1M; C94 -$40.5M; C46 -$21.9M |
| 3610 | Portland, ME | city | 2023→2024 | rev: charges_fees | $89.5M | $112.4M | $22.9M (+26%) | `rule:charges` | A89 +$23.1M; A36 +$13.8M; A01 -$10.1M |
| 3611 | Atlanta, GA | city | 2022→2023 | spend: parks_recreation | $57.2M | $80.1M | $22.9M (+40%) | `rule:capital-outlay` | F61 +$14.2M; E61 +$8.7M |
| 3612 | Boise, ID | city | 2018→2019 | spend: sewerage_solid_waste | $69.5M | $92.3M | $22.8M (+33%) | `rule:capital-outlay` | F80 +$17.9M; E80 +$4.8M; G81 +$203K |
| 3613 | El Paso, TX | city | 2015→2016 | spend: interest_on_debt | $64.7M | $87.5M | $22.8M (+35%) | `rule:interest-paid` | I89 +$22.8M |
| 3614 | Providence, RI | city | 2022→2023 | rev: federal_aid | $27.9M | $50.7M | $22.8M (+82%) | `rule:federal-relief-2020-2024` | B89 +$22.8M |
| 3615 | El Paso, TX | city | 2013→2014 | spend: highways | $40.8M | $63.6M | $22.8M (+56%) | `rule:capital-outlay` | F44 +$24.6M; F45 -$2.8M; E45 +$553K |
| 3616 | Jacksonville, FL | city | 2018→2019 | spend: highways | $70.1M | $92.8M | $22.7M (+32%) | `rule:capital-outlay` | F44 +$20.4M; E44 +$2.3M |
| 3617 | Portland, OR | city | 2014→2015 | spend: housing_community_development | $79.5M | $102.2M | $22.7M (+29%) | `rule:capital-outlay` | F50 +$11.8M; E50 +$10.9M |
| 3618 | Omaha, NE | city | 2022→2023 | spend: government_administration | $62.5M | $39.8M | -$22.7M (-36%) | `rule:capital-outlay` | F31 -$15.7M; E31 -$8.5M; E29 +$1.2M |
| 3619 | Portland, ME | city | 2020→2021 | rev: state_aid | $46.9M | $69.6M | $22.7M (+48%) | `rule:state-local-aid` | C21 +$15.4M; C89 +$5.4M; C30 +$928K |
| 3620 | Philadelphia, PA | city | 2021→2022 | spend: natural_resources | $56.4M | $79.0M | $22.6M (+40%) | `rule:current-operations` | E59 +$22.6M |
| 3621 | Minneapolis, MN | city | 2021→2022 | rev: other_revenue | $78.2M | $100.8M | $22.6M (+29%) | `rule:interest-earnings` | U20 +$24.0M; U99 +$2.4M; U40 -$2.4M (imputed) |
| 3622 | Tucson, AZ | city | 2016→2017 | spend: housing_community_development | $61.3M | $38.7M | -$22.6M (-37%) | `rule:census-imputed` | E50 -$23.0M (imputed); G50 +$560K; F50 -$137K |
| 3623 | Albuquerque, NM | city | 2021→2022 | rev: other_taxes | $45.8M | $68.3M | $22.5M (+49%) | `rule:taxes` | T28 +$34.8M; T15 -$34.5M; T29 +$13.3M |
| 3624 | Anchorage, AK | city | 2014→2015 | spend: sewerage_solid_waste | $73.2M | $50.8M | -$22.5M (-31%) | `rule:capital-outlay` | F80 -$13.7M; F81 -$13.3M; E80 +$3.9M |
| 3625 | Salt Lake City, UT | city | 2020→2021 | spend: sewerage_solid_waste | $81.5M | $104.0M | $22.5M (+28%) | `rule:capital-outlay` | G80 +$28.1M; F80 -$3.1M; E80 -$1.4M |
| 3626 | Fresno, CA | city | 2021→2022 | spend: interest_on_debt | $40.0M | $17.5M | -$22.5M (-56%) | `rule:interest-paid` | I89 -$22.5M |
| 3627 | Indianapolis, IN | city | 2021→2022 | spend: parks_recreation | $75.9M | $98.3M | $22.5M (+30%) | `rule:census-imputed` | E61 +$16.8M (imputed); F61 +$5.7M (imputed) |
| 3628 | Mesa, AZ | city | 2023→2024 | rev: other_revenue | $47.1M | $24.7M | -$22.5M (-48%) | `rule:misc-revenue` | U01 -$25.5M; U20 +$4.6M; U99 +$4.3M |
| 3629 | Louisville, KY | city | 2013→2014 | rev: other_revenue | $68.2M | $90.6M | $22.4M (+33%) | `rule:census-imputed` | U11 +$26.5M (imputed); U20 -$7.8M (imputed); U01 +$6.2M |
| 3630 | San Antonio, TX | city | 2011→2012 | spend: government_administration | $66.2M | $88.5M | $22.4M (+34%) | `rule:current-operations` | E23 +$21.6M; E31 -$2.1M; E25 +$1.5M |
| 3631 | Albuquerque, NM | city | 2020→2021 | rev: other_revenue | $70.9M | $48.6M | -$22.4M (-32%) | `rule:interest-earnings` | U20 -$12.8M; U99 -$9.1M; U01 -$534K |
| 3632 | Anchorage, AK | city | 2017→2018 | spend: sewerage_solid_waste | $73.1M | $95.5M | $22.3M (+31%) | `rule:capital-outlay` | F80 +$16.7M; F81 +$4.0M; E81 +$1.1M |
| 3633 | Columbus, OH | city | 2011→2012 | rev: local_aid | $13.8M | $36.1M | $22.3M (+162%) | `rule:state-local-aid` | D30 +$23.6M; D89 -$720K; D42 -$397K |
| 3634 | El Paso, TX | city | 2012→2013 | rev: other_revenue | $59.4M | $37.1M | -$22.3M (-38%) | `rule:misc-revenue` | U99 -$26.4M; U20 +$3.3M; U40 +$987K |
| 3635 | Charleston, WV | city | 2018→2019 | rev: charges_fees | $52.4M | $30.2M | -$22.3M (-42%) | `rule:census-imputed` | A80 -$23.2M; A89 +$594K (imputed); A81 +$132K (imputed) |
| 3636 | Virginia Beach, VA | city | 2017→2018 | spend: interest_on_debt | $24.7M | $46.9M | $22.2M (+90%) | `rule:interest-paid` | I89 +$22.2M |
| 3637 | Baltimore, MD | city | 2012→2013 | spend: parks_recreation | $58.7M | $80.9M | $22.2M (+38%) | `rule:capital-outlay` | F61 +$17.0M; E61 +$5.3M |
| 3638 | Chicago, IL | city | 2022→2023 | spend: natural_resources | $105K | $22.3M | $22.2M (+21150%) | `rule:current-operations` | E59 +$22.2M |
| 3639 | Albuquerque, NM | city | 2020→2021 | spend: government_administration | $46.8M | $69.0M | $22.2M (+47%) | `rule:pandemic-programs` | E23 +$17.5M; E29 +$2.8M; E31 +$2.7M |
| 3640 | Mesa, AZ | city | 2021→2022 | rev: other_revenue | $20.9M | $43.1M | $22.2M (+106%) | `rule:census-imputed` | U01 +$21.7M (imputed); U99 +$5.2M; U40 -$3.9M (imputed) |
| 3641 | Austin, TX | city | 2019→2020 | rev: federal_aid | $67.5M | $89.5M | $22.1M (+33%) | `rule:census-imputed` | B50 +$10.0M (imputed); B42 +$4.3M (imputed); B89 +$3.6M (imputed) |
| 3642 | Boise, ID | city | 2022→2023 | spend: housing_community_development | $42.2M | $64.2M | $22.0M (+52%) | `rule:capital-outlay` | F50 +$25.9M; E50 -$3.9M |
| 3643 | Kansas City, MO | city | 2020→2021 | rev: other_taxes | $78.4M | $56.4M | -$22.0M (-28%) | `rule:taxes` | T19 -$21.6M; T14 -$1.3M; T29 +$669K |
| 3644 | Tucson, AZ | city | 2022→2023 | spend: highways | $49.1M | $71.0M | $22.0M (+45%) | `rule:current-operations` | E44 +$42.7M; F44 -$20.7M |
| 3645 | Albuquerque, NM | city | 2015→2016 | rev: other_revenue | $52.5M | $74.4M | $21.9M (+42%) | `rule:misc-revenue` | U99 +$21.9M; U01 +$888K; U20 -$857K (imputed) |
| 3646 | Memphis, TN | city | 2017→2018 | spend: housing_community_development | $27.1M | $49.0M | $21.9M (+81%) | `rule:capital-outlay` | F50 +$14.9M; E50 +$7.1M; G50 -$138K |
| 3647 | Baltimore, MD | city | 2015→2016 | spend: parks_recreation | $58.9M | $37.1M | -$21.8M (-37%) | `rule:current-operations` | E61 -$14.3M; F61 -$7.6M |
| 3648 | Louisville, KY | city | 2023→2024 | spend: public_welfare | $24.9M | $46.7M | $21.8M (+87%) | `rule:medicaid-welfare` | E79 +$21.9M; F79 -$140K |
| 3649 | Atlanta, GA | city | 2017→2018 | spend: sewerage_solid_waste | $55.0M | $76.7M | $21.7M (+40%) | `rule:current-operations` | E81 +$16.7M; E80 +$5.1M |
| 3650 | Columbus, OH | city | 2013→2014 | spend: housing_community_development | $40.4M | $18.7M | -$21.7M (-54%) | `rule:current-operations` | E50 -$11.7M; F50 -$8.3M; G50 -$1.7M |
| 3651 | Anchorage, AK | city | 2015→2016 | spend: sewerage_solid_waste | $50.8M | $72.5M | $21.7M (+43%) | `rule:capital-outlay` | F80 +$15.1M; F81 +$4.5M; E81 +$1.5M |
| 3652 | Bridgeport, CT | city | 2017→2018 | spend: fire | $64.7M | $43.0M | -$21.7M (-34%) | `rule:current-operations` | E24 -$22.1M; F24 +$450K |
| 3653 | Fresno, CA | city | 2019→2020 | rev: state_aid | $78.1M | $99.7M | $21.7M (+28%) | `rule:state-local-aid` | C94 +$13.5M; C89 +$10.0M; C91 -$3.0M |
| 3654 | Baltimore, MD | city | 2015→2016 | rev: local_aid | $43.6M | $22.0M | -$21.6M (-50%) | `rule:state-local-aid` | D89 -$21.6M |
| 3655 | Baltimore, MD | city | 2018→2019 | rev: federal_aid | $25.7M | $47.3M | $21.6M (+84%) | `rule:federal-aid` | B21 +$11.5M; B50 +$10.9M; B89 -$837K |
| 3656 | Dallas, TX | city | 2017→2018 | spend: natural_resources | $13.5M | $35.1M | $21.6M (+160%) | `rule:capital-outlay` | F59 +$24.4M; E59 -$2.9M; G59 +$78K |
| 3657 | Honolulu, HI | city | 2021→2022 | rev: local_aid | $3.1M | $24.6M | $21.5M (+694%) | `rule:state-local-aid` | D89 +$24.2M; D91 -$2.7M |
| 3658 | Little Rock, AR | city | 2021→2022 | rev: other_revenue | $44.6M | $23.0M | -$21.5M (-48%) | `rule:misc-revenue` | U99 -$12.5M; U20 -$7.5M; U50 -$2.1M |
| 3659 | Kansas City, MO | city | 2023→2024 | rev: corporate_income_tax | $72.8M | $94.3M | $21.5M (+30%) | `rule:income-taxes` | T41 +$21.5M |
| 3660 | Fargo, ND | city | 2013→2014 | rev: state_aid | $46.8M | $68.3M | $21.5M (+46%) | `rule:state-local-aid` | C89 +$21.5M; C46 +$3.8M; C30 -$3.6M |
| 3661 | Louisville, KY | city | 2019→2020 | rev: corporate_income_tax | $74.9M | $53.4M | -$21.5M (-29%) | `rule:income-taxes` | T41 -$21.5M |
| 3662 | Jacksonville, FL | city | 2013→2014 | rev: federal_aid | $58.9M | $80.4M | $21.5M (+36%) | `rule:federal-aid` | B89 +$36.8M; B50 -$15.8M; B46 +$1.6M |
| 3663 | Baltimore, MD | city | 2019→2020 | spend: interest_on_debt | $72.9M | $94.4M | $21.5M (+29%) | `rule:interest-paid` | I89 +$21.5M |
| 3664 | Wichita, KS | city | 2017→2018 | rev: federal_aid | $29.2M | $7.8M | -$21.4M (-73%) | `rule:census-imputed` | B01 -$19.0M (imputed); B94 -$2.2M (imputed); B50 -$166K (imputed) |
| 3665 | San Diego, CA | city | 2017→2018 | spend: natural_resources | $21.4M | $0K | -$21.4M (-100%) | `rule:current-operations` | E59 -$21.2M; M59 -$161K |
| 3666 | Fresno, CA | city | 2023→2024 | spend: government_administration | $60.4M | $81.8M | $21.3M (+35%) | `rule:current-operations` | E25 +$12.4M; E23 +$8.8M; E29 +$150K |
| 3667 | Baltimore, MD | city | 2022→2023 | rev: local_aid | $49.9M | $28.6M | -$21.3M (-43%) | `rule:state-local-aid` | D89 -$21.3M |
| 3668 | Newark, NJ | city | 2015→2016 | rev: other_revenue | $36.2M | $57.5M | $21.3M (+59%) | `rule:census-imputed` | U99 +$8.5M (imputed); U30 +$8.0M (imputed); U20 +$2.9M (imputed) |
| 3669 | Fargo, ND | city | 2019→2020 | rev: state_aid | $46.1M | $67.4M | $21.3M (+46%) | `rule:state-local-aid` | C42 +$19.5M; C80 +$19.1M; C46 -$18.4M |
| 3670 | Boise, ID | city | 2021→2022 | rev: federal_aid | $30.0M | $51.2M | $21.2M (+71%) | `rule:federal-relief-2020-2024` | B89 +$21.2M |
| 3671 | Albuquerque, NM | city | 2012→2013 | rev: other_revenue | $52.7M | $73.9M | $21.2M (+40%) | `rule:interest-earnings` | U20 +$28.1M; U99 -$10.1M; U40 +$2.2M |
| 3672 | Salt Lake City, UT | city | 2021→2022 | spend: highways | $37.6M | $58.8M | $21.2M (+56%) | `rule:current-operations` | E44 +$18.5M; F44 +$8.2M; G44 -$5.5M |
| 3673 | Charleston, WV | city | 2022→2023 | spend: fire | $26.1M | $47.3M | $21.2M (+81%) | `rule:current-operations` | E24 +$21.2M |
| 3674 | Seattle, WA | city | 2019→2020 | spend: k12_education | $64.9M | $86.1M | $21.2M (+33%) | `rule:current-operations` | E12 +$21.2M; G12 -$3K |
| 3675 | Des Moines, IA | city | 2018→2019 | rev: other_revenue | $24.5M | $45.6M | $21.1M (+86%) | `rule:misc-revenue` | U11 +$10.8M; U30 +$3.9M; U20 +$3.3M |
| 3676 | Kansas City, MO | city | 2014→2015 | spend: housing_community_development | $36.5M | $57.5M | $21.0M (+58%) | `rule:current-operations` | E50 +$17.0M; F50 +$4.1M; M50 -$89K |
| 3677 | Dallas, TX | city | 2015→2016 | rev: state_aid | $67.6M | $88.5M | $20.9M (+31%) | `rule:state-local-aid` | C89 +$17.3M; C46 +$5.4M; C42 -$966K |
| 3678 | Boise, ID | city | 2014→2015 | spend: sewerage_solid_waste | $67.3M | $88.1M | $20.8M (+31%) | `rule:capital-outlay` | F80 +$9.6M; E81 +$5.4M; G80 +$5.2M |
| 3679 | Anchorage, AK | city | 2013→2014 | spend: parks_recreation | $16.1M | $36.9M | $20.8M (+129%) | `rule:current-operations` | E61 +$19.2M; F61 +$1.6M |
| 3680 | Dallas, TX | city | 2014→2015 | spend: natural_resources | $40.0M | $19.2M | -$20.8M (-52%) | `rule:capital-outlay` | F59 -$17.4M; G59 -$3.4M; E59 -$8K |
| 3681 | Bridgeport, CT | city | 2021→2022 | rev: federal_aid | $8.6M | $29.3M | $20.8M (+242%) | `rule:federal-relief-2020-2024` | B89 +$27.4M; B50 -$4.5M; B42 -$781K |
| 3682 | San Antonio, TX | city | 2014→2015 | spend: k12_education | $37.3M | $58.0M | $20.7M (+56%) | `rule:current-operations` | E12 +$20.8M; F12 -$410K; G12 +$335K |
| 3683 | Fresno, CA | city | 2015→2016 | rev: state_aid | $49.6M | $28.9M | -$20.7M (-42%) | `rule:state-local-aid` | C89 -$17.5M; C94 -$2.8M; C46 -$633K |
| 3684 | Albuquerque, NM | city | 2014→2015 | rev: federal_aid | $44.2M | $23.5M | -$20.7M (-47%) | `rule:federal-aid` | B50 -$26.0M; B89 +$5.8M; B94 -$1.3M |
| 3685 | Albuquerque, NM | city | 2013→2014 | rev: other_revenue | $73.9M | $94.6M | $20.7M (+28%) | `rule:misc-revenue` | U99 +$18.5M; U01 +$1.7M; U40 +$501K |
| 3686 | Sacramento, CA | city | 2014→2015 | rev: other_revenue | $77.7M | $98.4M | $20.7M (+27%) | `rule:misc-revenue` | U50 +$10.1M; U11 +$7.7M; U99 +$7.4M |
| 3687 | Louisville, KY | city | 2012→2013 | rev: other_revenue | $47.6M | $68.2M | $20.6M (+43%) | `rule:census-imputed` | U20 +$50.4M (imputed); U99 -$18.9M; U40 -$5.9M (imputed) |
| 3688 | Louisville, KY | city | 2022→2023 | spend: public_welfare | $4.3M | $24.9M | $20.6M (+477%) | `rule:medicaid-welfare` | E79 +$20.4M; F79 +$216K |
| 3689 | Charleston, WV | city | 2020→2021 | spend: sewerage_solid_waste | $5.3M | $25.9M | $20.6M (+390%) | `rule:census-imputed` | E80 +$12.2M; F80 +$8.9M; E81 -$493K (imputed) |
| 3690 | Sacramento, CA | city | 2012→2013 | rev: federal_aid | $43.6M | $23.1M | -$20.6M (-47%) | `rule:federal-aid` | B46 -$19.1M; B50 -$1.6M; B59 +$609K |
| 3691 | Memphis, TN | city | 2014→2015 | rev: federal_aid | $80.3M | $59.8M | -$20.5M (-26%) | `rule:federal-aid` | B89 -$10.6M; B94 -$9.7M; B50 -$1.7M |
| 3692 | Portland, ME | city | 2023→2024 | rev: other_revenue | $20.9M | $41.5M | $20.5M (+98%) | `rule:interest-earnings` | U20 +$12.0M; U40 +$4.5M; U99 +$4.2M |
| 3693 | Sacramento, CA | city | 2023→2024 | rev: federal_aid | $71.8M | $92.3M | $20.5M (+29%) | `rule:federal-relief-2020-2024` | B89 +$20.5M |
| 3694 | Bridgeport, CT | city | 2018→2019 | spend: fire | $43.0M | $63.5M | $20.5M (+48%) | `rule:current-operations` | E24 +$21.0M; F24 -$450K |
| 3695 | Boise, ID | city | 2019→2020 | rev: state_aid | $35.5M | $56.1M | $20.5M (+58%) | `rule:state-local-aid` | C89 +$25.4M; C80 -$6.3M; C50 +$946K |
| 3696 | Jacksonville, FL | city | 2013→2014 | spend: natural_resources | $50.3M | $70.8M | $20.5M (+41%) | `rule:current-operations` | E59 +$23.1M; F59 -$2.5M; G59 -$51K |
| 3697 | Fresno, CA | city | 2023→2024 | spend: parks_recreation | $59.1M | $79.6M | $20.5M (+35%) | `rule:current-operations` | E61 +$18.1M; F61 +$2.4M |
| 3698 | Fresno, CA | city | 2012→2013 | rev: federal_aid | $72.7M | $52.2M | -$20.5M (-28%) | `rule:federal-aid` | B01 -$9.6M; B94 -$5.3M; B50 -$3.9M |
| 3699 | Tucson, AZ | city | 2022→2023 | spend: interest_on_debt | $9.6M | $30.1M | $20.5M (+212%) | `rule:interest-paid` | I89 +$20.5M |
| 3700 | Charlotte, NC | city | 2013→2014 | rev: other_revenue | $49.0M | $69.4M | $20.4M (+42%) | `rule:interest-earnings` | U20 +$12.2M; U50 +$6.3M; U99 +$4.3M |
| 3701 | Milwaukee, WI | city | 2016→2017 | rev: federal_aid | $44.4M | $64.8M | $20.4M (+46%) | `rule:federal-aid` | B89 +$18.8M; B42 +$970K; B46 +$712K |
| 3702 | Honolulu, HI | city | 2022→2023 | rev: local_aid | $24.6M | $4.3M | -$20.4M (-83%) | `rule:state-local-aid` | D89 -$20.4M |
| 3703 | Charleston, WV | city | 2022→2023 | spend: police | $27.9M | $48.2M | $20.4M (+73%) | `rule:current-operations` | E62 +$19.7M; F62 +$698K |
| 3704 | Raleigh, NC | city | 2015→2016 | spend: highways | $26.4M | $46.7M | $20.3M (+77%) | `rule:capital-outlay` | F44 +$21.3M; G44 -$1.7M; E44 +$761K |
| 3705 | Bridgeport, CT | city | 2022→2023 | spend: other | $42.4M | $62.6M | $20.3M (+48%) | `rule:current-operations` | E89 +$19.0M; F52 -$3.4M; M89 +$1.8M |
| 3706 | Providence, RI | city | 2018→2019 | rev: local_aid | $15.2M | $35.4M | $20.2M (+133%) | `rule:state-local-aid` | D21 +$20.2M |
| 3707 | Omaha, NE | city | 2019→2020 | spend: government_administration | $37.6M | $57.8M | $20.2M (+54%) | `rule:capital-outlay` | F31 +$19.7M; E29 +$809K; E31 -$778K |
| 3708 | Omaha, NE | city | 2020→2021 | rev: state_aid | $59.7M | $79.9M | $20.2M (+34%) | `rule:state-local-aid` | C89 +$72.9M; C46 -$49.2M; C30 -$3.6M |
| 3709 | Nashville, TN | city | 2019→2020 | rev: federal_aid | $42.4M | $62.6M | $20.2M (+48%) | `rule:federal-relief-2020-2024` | B79 +$18.5M; B50 +$10.4M; B80 -$5.0M |
| 3710 | Charlotte, NC | city | 2018→2019 | rev: other_revenue | $75.6M | $95.7M | $20.2M (+27%) | `rule:interest-earnings` | U20 +$13.0M; U11 +$8.1M; U40 -$2.6M |
| 3711 | Virginia Beach, VA | city | 2012→2013 | spend: natural_resources | $23.7M | $3.5M | -$20.1M (-85%) | `rule:capital-outlay` | G59 -$22.5M; E59 +$2.4M |
| 3712 | Memphis, TN | city | 2017→2018 | rev: local_aid | $40.3M | $60.4M | $20.1M (+50%) | `rule:state-local-aid` | D89 +$15.2M; D30 +$5.0M |
| 3713 | Portland, ME | city | 2021→2022 | spend: sewerage_solid_waste | $46.9M | $26.8M | -$20.1M (-43%) | `rule:capital-outlay` | F80 -$23.3M; E81 +$4.9M; E80 -$1.7M |
| 3714 | Omaha, NE | city | 2019→2020 | rev: federal_aid | $24.3M | $4.2M | -$20.1M (-83%) | `rule:federal-relief-2020-2024` | B50 -$12.2M; B79 -$4.6M; B89 -$3.0M |
| 3715 | Albuquerque, NM | city | 2018→2019 | spend: highways | $28.4M | $48.5M | $20.1M (+71%) | `rule:capital-outlay` | F44 +$19.9M; G44 +$2.3M; E44 -$2.1M |
| 3716 | Seattle, WA | city | 2019→2020 | spend: natural_resources | $9.6M | $29.7M | $20.1M (+209%) | `rule:current-operations` | E59 +$20.1M; G59 +$16K |
| 3717 | Philadelphia, PA | city | 2012→2013 | spend: k12_education | $48.9M | $69.0M | $20.1M (+41%) | `rule:current-operations` | M12 +$20.1M |
| 3718 | Huntsville, AL | city | 2012→2013 | rev: other_revenue | $25.5M | $45.6M | $20.1M (+79%) | `rule:census-imputed` | U20 +$18.5M (imputed); U01 +$571K (imputed); U99 +$458K (imputed) |
| 3719 | Las Vegas, NV | city | 2015→2016 | spend: natural_resources | $45.0M | $25.0M | -$20.0M (-44%) | `rule:capital-outlay` | F59 -$19.8M; E59 -$203K |
| 3720 | Milwaukee, WI | city | 2014→2015 | rev: local_aid | $72.6M | $52.6M | -$20.0M (-28%) | `rule:state-local-aid` | D89 -$23.3M; D46 +$3.4M |
| 3721 | Louisville, KY | city | 2021→2022 | spend: k12_education | $61.5M | $81.4M | $19.9M (+32%) | `rule:capital-outlay` | F12 +$22.9M; G12 -$2.5M; E12 -$521K |
| 3722 | Burlington, VT | city | 2020→2021 | rev: federal_aid | $10.1M | $30.0M | $19.9M (+197%) | `rule:federal-relief-2020-2024` | B01 +$12.4M; B42 +$7.4M; B50 +$615K |
| 3723 | Boise, ID | city | 2021→2022 | rev: state_aid | $53.8M | $33.9M | -$19.9M (-37%) | `rule:state-local-aid` | C89 -$19.9M |
| 3724 | Fargo, ND | city | 2011→2012 | rev: state_aid | $63.9M | $44.0M | -$19.9M (-31%) | `rule:state-local-aid` | C46 -$16.8M; C42 -$3.3M; C30 +$1.5M |
| 3725 | Burlington, VT | city | 2012→2013 | rev: state_aid | $6.7M | $26.6M | $19.9M (+295%) | `rule:state-local-aid` | C92 +$13.1M; C46 +$5.3M; C50 +$2.2M |
| 3726 | Providence, RI | city | 2012→2013 | spend: government_administration | $63.6M | $43.7M | -$19.9M (-31%) | `rule:capital-outlay` | F31 -$17.4M; E23 -$2.6M; E29 +$2.5M |
| 3727 | Atlanta, GA | city | 2017→2018 | rev: other_revenue | $71.5M | $51.7M | -$19.8M (-28%) | `rule:misc-revenue` | U99 -$18.8M; U20 +$4.9M; U30 -$3.8M |
| 3728 | Fresno, CA | city | 2013→2014 | spend: other | $59.4M | $39.6M | -$19.8M (-33%) | `rule:current-operations` | E89 -$9.2M; F01 -$4.2M; E66 -$3.7M |
| 3729 | Louisville, KY | city | 2017→2018 | spend: k12_education | $53.3M | $73.1M | $19.8M (+37%) | `rule:current-operations` | E12 +$17.7M; G12 +$2.4M; F12 -$299K |
| 3730 | Providence, RI | city | 2020→2021 | spend: government_administration | $72.2M | $52.5M | -$19.8M (-27%) | `rule:capital-outlay` | G31 -$11.7M; E29 -$5.3M; E23 -$4.6M |
| 3731 | Fresno, CA | city | 2019→2020 | spend: government_administration | $28.3M | $48.0M | $19.7M (+70%) | `rule:current-operations` | E29 +$15.1M; E25 +$9.8M; E23 -$5.2M |
| 3732 | Louisville, KY | city | 2017→2018 | spend: housing_community_development | $53.9M | $73.6M | $19.7M (+37%) | `rule:current-operations` | E50 +$23.7M; G50 -$4.0M |
| 3733 | Mesa, AZ | city | 2016→2017 | spend: parks_recreation | $39.3M | $58.9M | $19.7M (+50%) | `rule:current-operations` | E61 +$10.3M; F61 +$9.1M; G61 +$239K |
| 3734 | Des Moines, IA | city | 2016→2017 | spend: sewerage_solid_waste | $51.5M | $71.2M | $19.6M (+38%) | `rule:capital-outlay` | F80 +$10.0M; E80 +$5.7M; G80 +$3.7M |
| 3735 | Atlanta, GA | city | 2016→2017 | spend: public_welfare | $0K | $19.6M | $19.6M (new) | `rule:medicaid-welfare` | E79 +$19.6M |
| 3736 | Tucson, AZ | city | 2020→2021 | spend: other | $45.0M | $64.6M | $19.6M (+43%) | `rule:census-imputed` | F01 +$20.8M (imputed); E89 -$835K (imputed); G89 -$304K (imputed) |
| 3737 | Des Moines, IA | city | 2019→2020 | rev: state_aid | $36.5M | $56.0M | $19.6M (+54%) | `rule:state-local-aid` | C30 +$13.7M; C89 +$5.3M; C46 +$562K |
| 3738 | Wichita, KS | city | 2021→2022 | rev: other_taxes | $58.7M | $78.2M | $19.5M (+33%) | `rule:taxes` | T15 +$19.5M; T29 +$218K; T19 -$212K |
| 3739 | Virginia Beach, VA | city | 2012→2013 | spend: interest_on_debt | $54.5M | $35.1M | -$19.5M (-36%) | `rule:interest-paid` | I89 -$19.5M |
| 3740 | Burlington, VT | city | 2013→2014 | rev: state_aid | $26.6M | $7.1M | -$19.5M (-73%) | `rule:state-local-aid` | C92 -$15.0M; C46 -$4.3M; C50 -$2.3M |
| 3741 | Little Rock, AR | city | 2022→2023 | rev: state_aid | $54.9M | $35.4M | -$19.5M (-35%) | `rule:state-local-aid` | C89 -$19.5M |
| 3742 | Omaha, NE | city | 2022→2023 | rev: other_revenue | $2.9M | $22.3M | $19.4M (+667%) | `rule:misc-revenue` | U99 +$19.3M; U20 +$179K; U50 -$50K |
| 3743 | San Jose, CA | city | 2016→2017 | spend: housing_community_development | $57.9M | $38.6M | -$19.3M (-33%) | `rule:current-operations` | E50 -$17.8M; F50 -$1.5M; G50 -$9K |
| 3744 | Fargo, ND | city | 2019→2020 | spend: sewerage_solid_waste | $48.8M | $68.1M | $19.3M (+40%) | `rule:capital-outlay` | F80 +$29.8M; G80 -$7.1M; G81 -$4.5M |
| 3745 | Minneapolis, MN | city | 2022→2023 | rev: sales_tax | $31.9M | $51.2M | $19.3M (+60%) | `rule:taxes` | T09 +$19.3M |
| 3746 | Cheyenne, WY | city | 2022→2023 | rev: local_aid | $26.1M | $45.4M | $19.3M (+74%) | `rule:state-local-aid` | D89 +$19.3M |
| 3747 | Wichita, KS | city | 2020→2021 | spend: other | $68.5M | $49.2M | -$19.3M (-28%) | `rule:capital-outlay` | F01 -$14.7M; E01 -$4.0M; E89 -$880K |
| 3748 | Mesa, AZ | city | 2022→2023 | rev: other_taxes | $66.9M | $47.6M | -$19.3M (-29%) | `rule:taxes` | T29 -$12.4M; T21 -$4.5M (imputed); T28 -$2.6M (imputed) |
| 3749 | Portland, ME | city | 2015→2016 | rev: federal_aid | $21.0M | $1.8M | -$19.2M (-92%) | `rule:federal-aid` | B89 -$15.8M; B01 -$1.7M; B50 -$1.0M |
| 3750 | Sioux Falls, SD | city | 2015→2016 | spend: sewerage_solid_waste | $23.4M | $42.6M | $19.2M (+82%) | `rule:capital-outlay` | F80 +$19.9M; G80 -$522K; E80 -$336K |
| 3751 | Portland, ME | city | 2023→2024 | spend: sewerage_solid_waste | $28.5M | $47.7M | $19.2M (+67%) | `rule:current-operations` | E80 +$16.7M; F80 +$7.1M; E81 -$4.7M |
| 3752 | Anchorage, AK | city | 2013→2014 | rev: other_revenue | $62.0M | $81.1M | $19.1M (+31%) | `rule:misc-revenue` | U99 +$22.5M; U50 -$3.8M; U11 -$1.2M |
| 3753 | Seattle, WA | city | 2014→2015 | rev: local_aid | $5.6M | $24.7M | $19.1M (+342%) | `rule:state-local-aid` | D89 +$18.8M; D79 +$227K; D46 +$61K |
| 3754 | Charleston, SC | city | 2017→2018 | spend: government_administration | $17.3M | $36.4M | $19.1M (+110%) | `rule:census-imputed` | E23 +$10.7M (imputed); E29 +$5.3M (imputed); E25 +$3.0M (imputed) |
| 3755 | Des Moines, IA | city | 2013→2014 | rev: state_aid | $35.6M | $54.7M | $19.0M (+53%) | `rule:state-local-aid` | C46 +$24.9M; C89 -$4.4M; C79 -$1.4M |
| 3756 | Fort Worth, TX | city | 2019→2020 | spend: housing_community_development | $32.3M | $51.3M | $19.0M (+59%) | `rule:current-operations` | E50 +$19.0M |
| 3757 | Fresno, CA | city | 2018→2019 | rev: other_revenue | $25.5M | $44.5M | $19.0M (+75%) | `rule:interest-earnings` | U20 +$21.0M; U01 -$2.3M; U11 +$2.1M |
| 3758 | Des Moines, IA | city | 2012→2013 | rev: other_revenue | $37.5M | $18.5M | -$19.0M (-51%) | `rule:misc-revenue` | U99 -$18.7M; U20 -$1.0M; U40 +$751K |
| 3759 | Salt Lake City, UT | city | 2016→2017 | spend: interest_on_debt | $16K | $19.0M | $19.0M (+118494%) | `rule:interest-paid` | I89 +$19.0M |
| 3760 | Las Vegas, NV | city | 2020→2021 | rev: federal_aid | $70.8M | $51.9M | -$18.9M (-27%) | `rule:census-imputed` | B89 -$56.0M (imputed); B42 +$40.4M; B50 -$3.3M (imputed) |
| 3761 | Phoenix, AZ | city | 2023→2024 | spend: public_welfare | $19.2M | $387K | -$18.9M (-98%) | `rule:medicaid-welfare` | E79 -$18.9M |
| 3762 | Des Moines, IA | city | 2014→2015 | spend: sewerage_solid_waste | $69.3M | $50.5M | -$18.8M (-27%) | `rule:current-operations` | M80 -$10.4M; F80 -$8.9M; E81 +$464K |
| 3763 | Mesa, AZ | city | 2022→2023 | spend: housing_community_development | $45.8M | $27.0M | -$18.8M (-41%) | `rule:capital-outlay` | F50 -$12.7M; E50 -$6.1M (imputed) |
| 3764 | Oklahoma City, OK | city | 2017→2018 | spend: housing_community_development | $50.5M | $31.7M | -$18.7M (-37%) | `rule:current-operations` | E50 -$11.5M; F50 -$7.3M; G50 +$23K |
| 3765 | Jacksonville, FL | city | 2022→2023 | spend: housing_community_development | $53.0M | $34.3M | -$18.7M (-35%) | `rule:pandemic-programs` | E50 -$18.7M; F50 -$1K |
| 3766 | Phoenix, AZ | city | 2023→2024 | rev: local_aid | $45.4M | $64.1M | $18.7M (+41%) | `rule:state-local-aid` | D89 +$18.7M |
| 3767 | Las Vegas, NV | city | 2022→2023 | spend: housing_community_development | $42.6M | $23.9M | -$18.7M (-44%) | `rule:pandemic-programs` | E50 -$14.7M; F50 -$4.0M |
| 3768 | Mesa, AZ | city | 2013→2014 | spend: parks_recreation | $46.4M | $65.1M | $18.7M (+40%) | `rule:capital-outlay` | F61 +$12.8M; E61 +$9.2M; G61 -$3.3M |
| 3769 | Dallas, TX | city | 2019→2020 | spend: natural_resources | $33.2M | $51.8M | $18.6M (+56%) | `rule:capital-outlay` | F59 +$18.7M; G59 -$99K; E59 +$78K |
| 3770 | Newark, NJ | city | 2017→2018 | spend: interest_on_debt | $25.1M | $6.5M | -$18.6M (-74%) | `rule:interest-paid` | I89 -$18.6M |
| 3771 | Dallas, TX | city | 2014→2015 | spend: housing_community_development | $31.7M | $50.3M | $18.6M (+59%) | `rule:current-operations` | E50 +$20.7M; F50 -$2.0M; G50 -$104K |
| 3772 | Columbus, OH | city | 2019→2020 | rev: other_taxes | $70.8M | $52.3M | -$18.5M (-26%) | `rule:taxes` | T19 -$13.6M; T28 -$4.9M; T29 +$418K |
| 3773 | Sioux Falls, SD | city | 2017→2018 | spend: highways | $58.0M | $76.5M | $18.5M (+32%) | `rule:capital-outlay` | F44 +$9.3M; E44 +$7.7M; G44 +$1.6M |
| 3774 | Kansas City, MO | city | 2013→2014 | rev: federal_aid | $60.5M | $42.0M | -$18.5M (-31%) | `rule:federal-aid` | B50 -$12.6M; B46 +$10.4M (imputed); B42 -$6.9M |
| 3775 | Salt Lake City, UT | city | 2015→2016 | rev: other_taxes | $60.2M | $41.7M | -$18.5M (-31%) | `rule:taxes` | T29 -$22.6M; T15 +$4.2M |
| 3776 | Fargo, ND | city | 2019→2020 | rev: federal_aid | $4.8M | $23.3M | $18.5M (+382%) | `rule:federal-relief-2020-2024` | B01 +$9.0M; B42 +$5.3M; B94 +$4.1M |
| 3777 | Kansas City, MO | city | 2014→2015 | rev: state_aid | $50.4M | $32.0M | -$18.4M (-37%) | `rule:state-local-aid` | C42 -$5.3M; C46 -$4.3M; C50 -$3.5M |
| 3778 | Chicago, IL | city | 2019→2020 | rev: local_aid | $5.3M | $23.7M | $18.4M (+348%) | `rule:state-local-aid` | D89 +$11.5M; D50 +$6.9M |
| 3779 | Newark, NJ | city | 2020→2021 | spend: health | $25.8M | $7.4M | -$18.4M (-71%) | `rule:census-imputed` | E32 -$18.4M (imputed) |
| 3780 | Mesa, AZ | city | 2016→2017 | spend: highways | $65.7M | $47.4M | -$18.4M (-28%) | `rule:capital-outlay` | F44 -$17.3M; E44 -$1.1M; G44 +$34K |
| 3781 | Las Vegas, NV | city | 2018→2019 | spend: natural_resources | $37.9M | $19.5M | -$18.3M (-48%) | `rule:capital-outlay` | F59 -$19.9M; E59 +$1.6M |
| 3782 | Fresno, CA | city | 2015→2016 | rev: federal_aid | $49.4M | $31.1M | -$18.3M (-37%) | `rule:federal-aid` | B94 -$16.3M; B50 -$3.3M; B01 +$2.6M |
| 3783 | Minneapolis, MN | city | 2014→2015 | spend: government_administration | $35.5M | $53.8M | $18.3M (+51%) | `rule:current-operations` | E29 +$18.0M; E25 +$301K; E23 -$24K |
| 3784 | Boise, ID | city | 2013→2014 | rev: state_aid | $18.2M | $36.5M | $18.3M (+101%) | `rule:state-local-aid` | C30 +$18.8M; C89 -$874K; C46 +$361K |
| 3785 | Little Rock, AR | city | 2019→2020 | spend: parks_recreation | $40.0M | $58.3M | $18.3M (+46%) | `rule:census-imputed` | F61 +$25.3M (imputed); E61 -$6.2M (imputed); G61 -$863K (imputed) |
| 3786 | Seattle, WA | city | 2015→2016 | spend: housing_community_development | $53.9M | $72.2M | $18.3M (+34%) | `rule:capital-outlay` | G50 +$10.7M; E50 +$6.8M; F50 +$884K |
| 3787 | New Orleans, LA | city | 2011→2012 | spend: health | $10.8M | $29.1M | $18.3M (+170%) | `rule:current-operations` | E32 +$17.7M; F32 +$621K |
| 3788 | El Paso, TX | city | 2015→2016 | rev: other_revenue | $32.5M | $50.8M | $18.3M (+56%) | `rule:misc-revenue` | U99 +$9.5M; U20 +$4.0M (imputed); U11 +$3.8M |
| 3789 | Las Vegas, NV | city | 2013→2014 | rev: local_aid | $50.9M | $69.2M | $18.2M (+36%) | `rule:state-local-aid` | D89 +$25.2M; D94 -$7.3M; D30 +$296K |
| 3790 | Charleston, WV | city | 2018→2019 | spend: sewerage_solid_waste | $23.4M | $5.2M | -$18.2M (-78%) | `rule:census-imputed` | E80 -$11.8M; F80 -$6.5M; E81 +$15K (imputed) |
| 3791 | Cheyenne, WY | city | 2019→2020 | spend: highways | $3.4M | $21.6M | $18.2M (+531%) | `rule:capital-outlay` | F44 +$13.1M; E44 +$5.1M; G44 -$32K |
| 3792 | Sioux Falls, SD | city | 2019→2020 | spend: sewerage_solid_waste | $35.7M | $53.8M | $18.2M (+51%) | `rule:capital-outlay` | F80 +$12.3M; F81 +$4.7M; G81 +$1.4M |
| 3793 | Providence, RI | city | 2021→2022 | rev: federal_aid | $9.8M | $27.9M | $18.1M (+185%) | `rule:federal-relief-2020-2024` | B89 +$18.1M |
| 3794 | Oklahoma City, OK | city | 2021→2022 | spend: housing_community_development | $21.4M | $39.6M | $18.1M (+84%) | `rule:current-operations` | E50 +$15.7M; F50 +$2.4M |
| 3795 | Fresno, CA | city | 2016→2017 | spend: highways | $58.7M | $40.6M | -$18.1M (-31%) | `rule:capital-outlay` | F44 -$16.5M; E44 -$1.6M |
| 3796 | Fresno, CA | city | 2022→2023 | spend: parks_recreation | $41.0M | $59.1M | $18.1M (+44%) | `rule:current-operations` | E61 +$14.4M; F61 +$3.7M |
| 3797 | Baltimore, MD | city | 2019→2020 | rev: federal_aid | $47.3M | $29.2M | -$18.1M (-38%) | `rule:federal-relief-2020-2024` | B50 -$10.6M; B21 -$7.0M; B89 -$513K |
| 3798 | El Paso, TX | city | 2012→2013 | spend: highways | $22.7M | $40.8M | $18.1M (+80%) | `rule:capital-outlay` | F44 +$20.6M; F45 -$3.5M; E44 +$692K |
| 3799 | Boise, ID | city | 2018→2019 | spend: parks_recreation | $39.1M | $57.2M | $18.0M (+46%) | `rule:capital-outlay` | F61 +$15.0M; E61 +$3.0M |
| 3800 | Milwaukee, WI | city | 2013→2014 | rev: federal_aid | $36.6M | $18.7M | -$18.0M (-49%) | `rule:federal-aid` | B50 -$18.3M; B46 +$344K |
| 3801 | Tucson, AZ | city | 2012→2013 | spend: government_administration | $41.3M | $59.2M | $17.9M (+43%) | `rule:current-operations` | E29 +$20.3M; E23 -$5.8M; F31 +$5.2M |
| 3802 | Milwaukee, WI | city | 2011→2012 | rev: other_revenue | $38.3M | $56.3M | $17.9M (+47%) | `rule:misc-revenue` | U99 +$17.4M; U01 +$2.3M; U20 -$1.6M |
| 3803 | Detroit, MI | city | 2013→2014 | spend: health | $29.0M | $46.9M | $17.9M (+62%) | `rule:current-operations` | E32 +$18.1M; F32 -$179K |
| 3804 | Mesa, AZ | city | 2020→2021 | rev: other_taxes | $48.0M | $65.9M | $17.9M (+37%) | `rule:census-imputed` | T29 +$15.7M; T28 +$886K (imputed); T19 +$633K (imputed) |
| 3805 | Las Vegas, NV | city | 2014→2015 | spend: other | $58.6M | $76.4M | $17.9M (+30%) | `rule:current-operations` | F89 +$7.9M; E89 +$6.1M; E66 +$3.1M |
| 3806 | Virginia Beach, VA | city | 2020→2021 | spend: fire | $48.9M | $66.7M | $17.8M (+36%) | `rule:current-operations` | E24 +$17.8M |
| 3807 | Fargo, ND | city | 2022→2023 | rev: federal_aid | $20.7M | $38.5M | $17.8M (+86%) | `rule:federal-relief-2020-2024` | B89 +$17.8M |
| 3808 | Cheyenne, WY | city | 2013→2014 | rev: local_aid | $11.7M | $29.4M | $17.8M (+152%) | `rule:state-local-aid` | D30 +$16.6M; D89 +$1.2M |
| 3809 | Bridgeport, CT | city | 2019→2020 | rev: federal_aid | $930K | $18.7M | $17.8M (+1909%) | `rule:federal-relief-2020-2024` | B89 +$12.9M; B01 +$2.3M; B50 +$1.3M |
| 3810 | El Paso, TX | city | 2022→2023 | spend: parks_recreation | $59.0M | $76.7M | $17.7M (+30%) | `rule:current-operations` | E61 +$13.7M; F61 +$4.0M |
| 3811 | Charleston, SC | city | 2021→2022 | spend: government_administration | $41.8M | $24.1M | -$17.7M (-42%) | `rule:census-imputed` | E23 -$11.6M (imputed); E29 -$8.0M (imputed); E31 +$2.5M (imputed) |
| 3812 | Virginia Beach, VA | city | 2021→2022 | spend: fire | $66.7M | $84.4M | $17.6M (+26%) | `rule:current-operations` | E24 +$17.6M |
| 3813 | New Orleans, LA | city | 2011→2012 | spend: hospitals | $1.5M | $19.1M | $17.6M (+1177%) | `rule:capital-outlay` | F36 +$15.6M; E36 +$2.0M |
| 3814 | Tucson, AZ | city | 2012→2013 | rev: other_revenue | $14.3M | $32.0M | $17.6M (+123%) | `rule:misc-revenue` | U30 +$20.5M; U20 -$2.9M; U99 +$590K |
| 3815 | Las Vegas, NV | city | 2017→2018 | spend: other | $59.9M | $77.5M | $17.6M (+29%) | `rule:capital-outlay` | F89 +$16.6M; M89 +$7.7M; E89 -$6.6M |
| 3816 | Charleston, SC | city | 2011→2012 | spend: other | $38.9M | $21.3M | -$17.6M (-45%) | `rule:capital-outlay` | F89 -$15.8M; G89 -$3.6M; M91 +$1.1M |
| 3817 | Billings, MT | city | 2023→2024 | rev: other_revenue | $38.0M | $55.6M | $17.6M (+46%) | `rule:interest-earnings` | U20 +$14.2M; U99 +$4.7M; U01 -$1.7M |
| 3818 | Mesa, AZ | city | 2021→2022 | rev: federal_aid | $38.3M | $55.8M | $17.6M (+46%) | `rule:census-imputed` | B89 +$50.1M (imputed); B50 -$32.5M (imputed) |
| 3819 | Las Vegas, NV | city | 2014→2015 | spend: natural_resources | $27.5M | $45.0M | $17.6M (+64%) | `rule:capital-outlay` | F59 +$14.9M; E59 +$2.6M |
| 3820 | Las Vegas, NV | city | 2013→2014 | spend: highways | $46.1M | $63.6M | $17.5M (+38%) | `rule:capital-outlay` | F44 +$18.2M; E44 -$734K; G44 +$13K |
| 3821 | Oklahoma City, OK | city | 2013→2014 | rev: federal_aid | $51.9M | $34.4M | -$17.5M (-34%) | `rule:federal-aid` | B89 -$14.3M; B94 +$11.4M; B01 -$9.2M |
| 3822 | Fresno, CA | city | 2017→2018 | rev: state_aid | $60.3M | $77.7M | $17.5M (+29%) | `rule:state-local-aid` | C94 +$9.2M; C46 +$4.2M; C89 +$3.1M |
| 3823 | Little Rock, AR | city | 2013→2014 | spend: sewerage_solid_waste | $42.7M | $60.2M | $17.4M (+41%) | `rule:capital-outlay` | F80 +$12.8M; F81 +$2.9M; E80 +$1.0M |
| 3824 | Charleston, WV | city | 2020→2021 | rev: charges_fees | $29.7M | $47.1M | $17.4M (+59%) | `rule:census-imputed` | A80 +$21.6M; A89 -$4.3M (imputed); A61 +$974K (imputed) |
| 3825 | Seattle, WA | city | 2016→2017 | spend: interest_on_debt | $61.7M | $79.0M | $17.3M (+28%) | `rule:interest-paid` | I89 +$17.3M |
| 3826 | Phoenix, AZ | city | 2020→2021 | rev: local_aid | $33.4M | $50.7M | $17.3M (+52%) | `rule:state-local-aid` | D89 +$6.3M; D91 +$5.9M; D80 +$2.4M |
| 3827 | Providence, RI | city | 2022→2023 | spend: government_administration | $54.6M | $71.9M | $17.3M (+32%) | `rule:capital-outlay` | F31 +$11.4M; E25 +$2.4M; E31 +$1.9M |
| 3828 | Fresno, CA | city | 2016→2017 | spend: other | $48.6M | $31.3M | -$17.2M (-36%) | `rule:capital-outlay` | F01 -$8.1M; G89 -$6.9M; E89 +$2.6M |
| 3829 | Atlanta, GA | city | 2014→2015 | spend: public_welfare | $17.6M | $364K | -$17.2M (-98%) | `rule:medicaid-welfare` | E79 -$17.6M; G79 +$364K |
| 3830 | Fresno, CA | city | 2021→2022 | spend: fire | $63.3M | $80.5M | $17.2M (+27%) | `rule:current-operations` | E24 +$17.3M; G24 -$78K |
| 3831 | Kansas City, MO | city | 2020→2021 | spend: highways | $64.7M | $81.9M | $17.2M (+27%) | `rule:current-operations` | E44 +$17.2M |
| 3832 | Providence, RI | city | 2012→2013 | spend: other | $36.7M | $53.8M | $17.1M (+47%) | `rule:current-operations` | E89 +$15.4M; F89 +$2.1M; E52 -$205K |
| 3833 | Seattle, WA | city | 2014→2015 | spend: k12_education | $26.1M | $43.2M | $17.1M (+65%) | `rule:current-operations` | E12 +$17.1M |
| 3834 | Raleigh, NC | city | 2021→2022 | rev: other_revenue | $31.1M | $14.1M | -$17.0M (-55%) | `rule:interest-earnings` | U20 -$17.9M; U99 +$1.2M; U40 +$853K |
| 3835 | Las Vegas, NV | city | 2020→2021 | spend: parks_recreation | $53.7M | $70.7M | $17.0M (+32%) | `rule:census-imputed` | F61 +$14.8M; E61 +$2.1M (imputed); G61 +$69K |
| 3836 | Providence, RI | city | 2014→2015 | spend: other | $65.7M | $48.7M | -$17.0M (-26%) | `rule:current-operations` | E89 -$11.1M; F89 -$5.8M; E66 -$125K |
| 3837 | Manchester, NH | city | 2020→2021 | spend: highways | $16.0M | $32.9M | $16.9M (+106%) | `rule:current-operations` | E44 +$16.9M |
| 3838 | San Jose, CA | city | 2015→2016 | rev: state_aid | $64.5M | $47.6M | -$16.9M (-26%) | `rule:state-local-aid` | C89 -$9.1M; C46 -$7.4M; C50 -$486K |
| 3839 | Wichita, KS | city | 2022→2023 | rev: other_revenue | $54.2M | $71.1M | $16.9M (+31%) | `rule:interest-earnings` | U20 +$26.8M; U99 -$8.8M; U01 -$1.5M |
| 3840 | Denver, CO | city | 2019→2020 | spend: natural_resources | $0K | $16.9M | $16.9M (new) | `rule:current-operations` | M59 +$10.2M; F59 +$5.5M; E59 +$1.1M |
| 3841 | Newark, NJ | city | 2018→2019 | spend: highways | $1.6M | $18.5M | $16.9M (+1063%) | `rule:current-operations` | E44 +$16.9M |
| 3842 | Salt Lake City, UT | city | 2017→2018 | rev: federal_aid | $4.2M | $21.1M | $16.9M (+398%) | `rule:federal-aid` | B42 +$13.0M; B89 +$2.8M; B50 +$1.1M |
| 3843 | Omaha, NE | city | 2012→2013 | spend: highways | $64.0M | $80.8M | $16.9M (+26%) | `rule:current-operations` | E44 +$15.0M; F44 +$4.6M; G44 -$2.7M |
| 3844 | Jacksonville, FL | city | 2015→2016 | spend: natural_resources | $61.3M | $78.2M | $16.9M (+28%) | `rule:capital-outlay` | F59 +$12.7M; E59 +$4.2M |
| 3845 | Jackson, MS | city | 2022→2023 | spend: sewerage_solid_waste | $48.3M | $65.1M | $16.9M (+35%) | `rule:current-operations` | E80 +$17.5M; F80 -$1.6M; E81 +$970K |
| 3846 | Fort Worth, TX | city | 2019→2020 | rev: state_aid | $60.8M | $77.6M | $16.8M (+28%) | `rule:state-local-aid` | C50 +$12.3M; C89 +$4.4M; C46 +$1.3M |
| 3847 | Billings, MT | city | 2017→2018 | spend: sewerage_solid_waste | $33.4M | $50.2M | $16.8M (+50%) | `rule:capital-outlay` | F80 +$14.1M; F81 +$2.1M; E81 +$1.2M |
| 3848 | Tucson, AZ | city | 2022→2023 | spend: sewerage_solid_waste | $49.7M | $66.5M | $16.8M (+34%) | `rule:current-operations` | F81 +$8.1M; E81 +$7.2M; E80 +$1.4M |
| 3849 | Jackson, MS | city | 2020→2021 | rev: other_revenue | $25.6M | $8.8M | -$16.8M (-65%) | `rule:misc-revenue` | U99 -$15.0M; U20 -$1.6M; U50 -$446K |
| 3850 | Manchester, NH | city | 2012→2013 | rev: other_revenue | $34.2M | $17.5M | -$16.7M (-49%) | `rule:misc-revenue` | U99 -$17.8M; U20 -$3.0M; U40 +$1.9M |
| 3851 | Sioux Falls, SD | city | 2022→2023 | rev: state_aid | $20.4M | $37.1M | $16.7M (+82%) | `rule:state-local-aid` | C89 +$16.7M |
| 3852 | Las Vegas, NV | city | 2019→2020 | spend: natural_resources | $19.5M | $36.2M | $16.7M (+85%) | `rule:census-imputed` | F59 +$16.5M (imputed); E59 +$143K (imputed) |
| 3853 | Minneapolis, MN | city | 2019→2020 | rev: local_aid | $0K | $16.6M | $16.6M (new) | `rule:state-local-aid` | D80 +$10.5M; D89 +$6.2M |
| 3854 | Huntsville, AL | city | 2021→2022 | spend: highways | $31.8M | $15.2M | -$16.6M (-52%) | `rule:current-operations` | E44 -$16.6M; F44 -$22K |
| 3855 | Nashville, TN | city | 2015→2016 | spend: corrections | $64.7M | $81.3M | $16.6M (+26%) | `rule:current-operations` | E04 +$15.9M; G04 +$435K; E05 +$229K |
| 3856 | Newark, NJ | city | 2018→2019 | spend: interest_on_debt | $6.5M | $23.1M | $16.6M (+256%) | `rule:interest-paid` | I89 +$16.6M |
| 3857 | Omaha, NE | city | 2018→2019 | rev: local_aid | $23.5M | $7.0M | -$16.6M (-70%) | `rule:state-local-aid` | D89 -$13.3M; D30 -$3.3M |
| 3858 | Oklahoma City, OK | city | 2015→2016 | spend: housing_community_development | $34.3M | $50.8M | $16.6M (+48%) | `rule:capital-outlay` | F50 +$14.9M; E50 +$1.4M; G50 +$276K |
| 3859 | El Paso, TX | city | 2017→2018 | rev: other_revenue | $50.6M | $67.2M | $16.5M (+33%) | `rule:misc-revenue` | U99 +$12.7M; U20 +$5.5M; U40 -$2.5M |
| 3860 | Oklahoma City, OK | city | 2023→2024 | rev: state_aid | $59.0M | $42.4M | -$16.5M (-28%) | `rule:state-local-aid` | C89 -$16.5M |
| 3861 | Louisville, KY | city | 2018→2019 | rev: other_revenue | $57.6M | $74.1M | $16.5M (+29%) | `rule:misc-revenue` | U11 +$7.6M; U50 +$7.0M; U20 +$1.1M |
| 3862 | Portland, OR | city | 2017→2018 | rev: federal_aid | $15.9M | $32.4M | $16.5M (+104%) | `rule:federal-aid` | B46 +$8.2M; B89 +$4.4M; B50 +$4.0M |
| 3863 | Las Vegas, NV | city | 2014→2015 | spend: highways | $63.6M | $80.1M | $16.5M (+26%) | `rule:capital-outlay` | F44 +$13.2M; E44 +$3.3M; G44 +$53K |
| 3864 | Milwaukee, WI | city | 2017→2018 | rev: federal_aid | $64.8M | $48.3M | -$16.5M (-25%) | `rule:federal-aid` | B89 -$6.7M; B46 -$6.6M; B50 -$1.7M |
| 3865 | Manchester, NH | city | 2012→2013 | spend: sewerage_solid_waste | $18.8M | $35.2M | $16.5M (+88%) | `rule:capital-outlay` | F80 +$12.7M; E80 +$3.7M; G80 +$81K |
| 3866 | Jackson, MS | city | 2022→2023 | rev: charges_fees | $58.0M | $74.5M | $16.4M (+28%) | `rule:charges` | A01 +$11.3M; A81 +$7.4M; A80 -$1.8M |
| 3867 | Fort Worth, TX | city | 2011→2012 | rev: state_aid | $43.8M | $27.4M | -$16.4M (-37%) | `rule:state-local-aid` | C89 -$15.5M; C46 -$506K; C30 -$339K |
| 3868 | Wichita, KS | city | 2022→2023 | spend: interest_on_debt | $13.8M | $30.1M | $16.4M (+119%) | `rule:interest-paid` | I89 +$16.4M |
| 3869 | Atlanta, GA | city | 2012→2013 | spend: parks_recreation | $63.6M | $47.2M | -$16.4M (-26%) | `rule:current-operations` | E61 -$15.3M; G61 -$1.0M |
| 3870 | Atlanta, GA | city | 2012→2013 | rev: other_revenue | $62.7M | $79.0M | $16.4M (+26%) | `rule:census-imputed` | U20 +$15.9M (imputed); U11 -$14.6M; U99 +$8.6M |
| 3871 | Mesa, AZ | city | 2016→2017 | rev: other_taxes | $20.4M | $36.8M | $16.4M (+80%) | `rule:taxes` | T29 +$14.3M; T19 +$1.3M; T28 +$631K |
| 3872 | Jackson, MS | city | 2013→2014 | rev: charges_fees | $56.2M | $72.6M | $16.3M (+29%) | `rule:charges` | A80 +$17.5M; A89 -$661K; A81 -$488K |
| 3873 | New Orleans, LA | city | 2016→2017 | spend: hospitals | $45.7M | $62.0M | $16.3M (+36%) | `rule:current-operations` | E36 +$14.3M; F36 +$1.7M; G36 +$300K |
| 3874 | Little Rock, AR | city | 2019→2020 | rev: federal_aid | $11.7M | $28.0M | $16.3M (+139%) | `rule:census-imputed` | B42 +$10.7M; B80 +$3.4M; B01 +$1.9M (imputed) |
| 3875 | Dallas, TX | city | 2013→2014 | spend: natural_resources | $56.3M | $40.0M | -$16.3M (-29%) | `rule:capital-outlay` | F59 -$20.8M; G59 +$2.5M; E59 +$2.0M |
| 3876 | Dallas, TX | city | 2015→2016 | spend: health | $14.4M | $30.7M | $16.2M (+113%) | `rule:current-operations` | E32 +$16.4M; F32 -$210K; G32 +$42K |
| 3877 | Atlanta, GA | city | 2020→2021 | spend: corrections | $20.4M | $4.2M | -$16.2M (-79%) | `rule:current-operations` | E04 -$16.2M |
| 3878 | Raleigh, NC | city | 2015→2016 | rev: other_revenue | $7.4M | $23.6M | $16.2M (+220%) | `rule:misc-revenue` | U20 +$8.0M; U11 +$7.9M; U40 -$413K |
| 3879 | Salt Lake City, UT | city | 2012→2013 | rev: other_taxes | $29.8M | $45.9M | $16.1M (+54%) | `rule:taxes` | T15 +$16.7M; T19 -$2.1M; T28 +$2.1M |
| 3880 | Detroit, MI | city | 2021→2022 | rev: local_aid | $19.7M | $35.8M | $16.1M (+82%) | `rule:state-local-aid` | D89 +$26.5M; D92 -$10.4M |
| 3881 | Columbus, OH | city | 2022→2023 | rev: property_tax | $61.8M | $77.9M | $16.1M (+26%) | `rule:taxes` | T01 +$16.1M |
| 3882 | Fresno, CA | city | 2020→2021 | spend: housing_community_development | $16.8M | $32.9M | $16.1M (+96%) | `rule:current-operations` | E50 +$13.4M; G50 +$3.7M; F50 -$937K |
| 3883 | Denver, CO | city | 2020→2021 | spend: natural_resources | $16.9M | $759K | -$16.1M (-96%) | `rule:census-2022-codes` | M59 -$10.2M; F59 -$5.5M; E59 -$384K |
| 3884 | Dallas, TX | city | 2021→2022 | spend: public_welfare | $19.0M | $35.2M | $16.1M (+85%) | `rule:capital-outlay` | F79 +$11.1M; E79 +$5.0M |
| 3885 | Detroit, MI | city | 2014→2015 | rev: local_aid | $55.0M | $38.9M | -$16.1M (-29%) | `rule:state-local-aid` | D94 -$11.4M; D92 -$4.6M; D89 -$75K |
| 3886 | Charleston, WV | city | 2023→2024 | spend: fire | $47.3M | $31.1M | -$16.1M (-34%) | `rule:current-operations` | E24 -$17.4M; F24 +$1.3M |
| 3887 | El Paso, TX | city | 2012→2013 | rev: federal_aid | $28.0M | $44.0M | $16.1M (+57%) | `rule:federal-aid` | B89 +$8.9M; B50 +$5.8M; B30 +$2.4M |
| 3888 | Sioux Falls, SD | city | 2021→2022 | spend: other | $21.0M | $37.0M | $16.0M (+77%) | `rule:current-operations` | E89 +$10.5M; F89 +$3.4M; E52 +$1.6M |
| 3889 | Huntsville, AL | city | 2019→2020 | spend: highways | $48.7M | $64.7M | $16.0M (+33%) | `rule:capital-outlay` | F44 +$14.0M; E44 +$2.0M; G44 -$1K |
| 3890 | Phoenix, AZ | city | 2016→2017 | spend: public_welfare | $146K | $16.1M | $16.0M (+10943%) | `rule:medicaid-welfare` | E79 +$16.0M; J68 -$19K |
| 3891 | Newark, NJ | city | 2021→2022 | rev: other_revenue | $42.4M | $26.4M | -$16.0M (-38%) | `rule:misc-revenue` | U99 -$12.0M; U30 -$6.7M; U20 +$2.9M |
| 3892 | Des Moines, IA | city | 2014→2015 | spend: government_administration | $29.1M | $13.2M | -$16.0M (-55%) | `rule:capital-outlay` | F31 -$15.9M; E31 +$134K; E25 -$110K |
| 3893 | Raleigh, NC | city | 2019→2020 | spend: highways | $45.2M | $61.1M | $15.9M (+35%) | `rule:current-operations` | E44 +$11.0M; F44 +$5.2M; G44 -$296K |
| 3894 | Sacramento, CA | city | 2015→2016 | rev: federal_aid | $10.2M | $26.2M | $15.9M (+155%) | `rule:federal-aid` | B46 +$16.0M; B91 -$50K; B80 -$11K |
| 3895 | Sioux Falls, SD | city | 2017→2018 | spend: housing_community_development | $1.6M | $17.5M | $15.9M (+981%) | `rule:current-operations` | E50 +$14.9M; F50 +$672K; G50 +$323K |
| 3896 | Mesa, AZ | city | 2022→2023 | spend: interest_on_debt | $19.3M | $35.2M | $15.9M (+82%) | `rule:interest-paid` | I89 +$15.9M |
| 3897 | Charleston, WV | city | 2013→2014 | rev: charges_fees | $33.1M | $49.0M | $15.9M (+48%) | `rule:charges` | A89 +$17.1M; A80 -$1.2M; A61 +$244K |
| 3898 | Wilmington, DE | city | 2023→2024 | rev: charges_fees | $57.9M | $73.8M | $15.8M (+27%) | `rule:census-imputed` | A80 +$7.5M (imputed); A03 +$3.1M (imputed); A89 +$3.1M (imputed) |
| 3899 | Raleigh, NC | city | 2018→2019 | rev: local_aid | $37.0M | $52.8M | $15.8M (+43%) | `rule:state-local-aid` | D94 +$11.5M; D30 +$4.0M; D89 +$190K |
| 3900 | Milwaukee, WI | city | 2013→2014 | rev: local_aid | $56.8M | $72.6M | $15.8M (+28%) | `rule:state-local-aid` | D89 +$13.1M; D46 +$2.7M |
| 3901 | Las Vegas, NV | city | 2014→2015 | rev: federal_aid | $34.4M | $18.6M | -$15.8M (-46%) | `rule:federal-aid` | B89 -$12.9M; B50 -$2.8M; B59 -$116K |
| 3902 | Dallas, TX | city | 2022→2023 | rev: state_aid | $49.6M | $65.4M | $15.7M (+32%) | `rule:state-local-aid` | C89 +$15.7M |
| 3903 | Albuquerque, NM | city | 2013→2014 | spend: interest_on_debt | $53.9M | $38.2M | -$15.7M (-29%) | `rule:interest-paid` | I89 -$15.7M |
| 3904 | Salt Lake City, UT | city | 2020→2021 | rev: other_taxes | $46.2M | $61.9M | $15.7M (+34%) | `rule:taxes` | T29 +$17.0M; T19 -$1.3M; T15 -$98K |
| 3905 | Mesa, AZ | city | 2012→2013 | rev: other_revenue | $42.7M | $27.0M | -$15.7M (-37%) | `rule:misc-revenue` | U99 -$9.6M; U30 -$7.1M; U01 +$897K |
| 3906 | Des Moines, IA | city | 2016→2017 | rev: other_revenue | $20.8M | $36.5M | $15.7M (+75%) | `rule:misc-revenue` | U99 +$9.9M; U01 +$3.1M; U11 +$1.7M |
| 3907 | Providence, RI | city | 2016→2017 | rev: federal_aid | $25.5M | $9.8M | -$15.7M (-62%) | `rule:federal-aid` | B50 -$12.3M; B89 -$2.4M; B21 -$1.0M |
| 3908 | Sioux Falls, SD | city | 2011→2012 | spend: parks_recreation | $32.1M | $47.8M | $15.7M (+49%) | `rule:capital-outlay` | F61 +$12.5M; E61 +$3.1M |
| 3909 | San Jose, CA | city | 2016→2017 | rev: local_aid | $19.0M | $3.4M | -$15.6M (-82%) | `rule:state-local-aid` | D89 -$15.6M |
| 3910 | Boise, ID | city | 2014→2015 | rev: state_aid | $36.5M | $20.9M | -$15.6M (-43%) | `rule:state-local-aid` | C30 -$15.8M; C89 +$160K; C46 +$78K |
| 3911 | Jackson, MS | city | 2019→2020 | rev: other_revenue | $10.0M | $25.6M | $15.6M (+155%) | `rule:misc-revenue` | U99 +$15.0M; U20 +$484K; U50 +$416K |
| 3912 | Virginia Beach, VA | city | 2021→2022 | rev: other_revenue | $31.9M | $47.4M | $15.6M (+49%) | `rule:misc-revenue` | U99 +$13.1M; U40 +$5.0M; U20 -$3.0M |
| 3913 | Mesa, AZ | city | 2013→2014 | rev: federal_aid | $33.5M | $18.0M | -$15.5M (-46%) | `rule:federal-aid` | B89 -$17.4M; B50 +$1.8M |
| 3914 | Memphis, TN | city | 2017→2018 | spend: highways | $21.7M | $37.2M | $15.5M (+72%) | `rule:current-operations` | E44 +$15.6M; G44 -$57K; F44 -$3K |
| 3915 | Bridgeport, CT | city | 2023→2024 | spend: sewerage_solid_waste | $51.4M | $67.0M | $15.5M (+30%) | `rule:capital-outlay` | F81 +$9.4M; E81 +$5.6M; F80 +$1.6M |
| 3916 | Fort Worth, TX | city | 2022→2023 | rev: state_aid | $48.9M | $64.4M | $15.5M (+32%) | `rule:state-local-aid` | C89 +$15.5M |
| 3917 | Phoenix, AZ | city | 2020→2021 | spend: corrections | $21.8M | $6.3M | -$15.5M (-71%) | `rule:current-operations` | M04 -$15.5M |
| 3918 | Albuquerque, NM | city | 2012→2013 | spend: government_administration | $61.6M | $77.0M | $15.4M (+25%) | `rule:current-operations` | E29 +$20.4M; F31 -$4.5M; E31 -$1.5M |
| 3919 | San Jose, CA | city | 2013→2014 | rev: local_aid | $3.9M | $19.3M | $15.4M (+399%) | `rule:state-local-aid` | D89 +$15.4M |
| 3920 | Mesa, AZ | city | 2015→2016 | spend: parks_recreation | $54.7M | $39.3M | -$15.4M (-28%) | `rule:capital-outlay` | F61 -$11.2M; E61 -$4.2M |
| 3921 | Cheyenne, WY | city | 2014→2015 | rev: federal_aid | $20.8M | $5.4M | -$15.4M (-74%) | `rule:federal-aid` | B91 -$13.8M; B89 -$1.8M; B50 +$134K |
| 3922 | Providence, RI | city | 2015→2016 | spend: housing_community_development | $13.4M | $28.8M | $15.4M (+115%) | `rule:current-operations` | E50 +$15.4M |
| 3923 | Mesa, AZ | city | 2017→2018 | spend: parks_recreation | $58.9M | $43.5M | -$15.4M (-26%) | `rule:current-operations` | E61 -$13.2M; F61 -$2.1M; G61 -$120K |
| 3924 | Sioux Falls, SD | city | 2016→2017 | spend: parks_recreation | $44.1M | $28.8M | -$15.3M (-35%) | `rule:capital-outlay` | F61 -$16.5M; E61 +$649K; G61 +$522K |
| 3925 | Manchester, NH | city | 2016→2017 | spend: sewerage_solid_waste | $28.1M | $12.8M | -$15.3M (-55%) | `rule:capital-outlay` | F80 -$17.1M; E80 +$1.5M; E81 +$278K |
| 3926 | Bridgeport, CT | city | 2017→2018 | spend: highways | $33.6M | $18.3M | -$15.3M (-46%) | `rule:current-operations` | E44 -$18.0M; F44 +$2.8M |
| 3927 | Sioux Falls, SD | city | 2022→2023 | spend: parks_recreation | $36.1M | $51.4M | $15.3M (+42%) | `rule:capital-outlay` | F61 +$13.9M; E61 +$1.3M |
| 3928 | Huntsville, AL | city | 2019→2020 | spend: sewerage_solid_waste | $30.0M | $45.3M | $15.2M (+51%) | `rule:capital-outlay` | F80 +$15.3M; E80 -$380K; E81 +$297K |
| 3929 | Providence, RI | city | 2019→2020 | spend: interest_on_debt | $30.6M | $45.9M | $15.2M (+50%) | `rule:interest-paid` | I89 +$15.2M |
| 3930 | Minneapolis, MN | city | 2012→2013 | rev: sales_tax | $31.7M | $46.9M | $15.2M (+48%) | `rule:taxes` | T09 +$15.2M |
| 3931 | Raleigh, NC | city | 2017→2018 | rev: federal_aid | $20.4M | $35.5M | $15.2M (+75%) | `rule:federal-aid` | B94 +$15.3M; B50 -$4.4M; B89 +$4.3M |
| 3932 | Charleston, SC | city | 2011→2012 | rev: state_aid | $20.1M | $4.9M | -$15.2M (-76%) | `rule:state-local-aid` | C30 -$12.6M; C89 -$2.6M |
| 3933 | Charleston, SC | city | 2017→2018 | spend: parks_recreation | $18.2M | $33.3M | $15.2M (+84%) | `rule:census-imputed` | E61 +$13.4M (imputed); G61 +$1.8M |
| 3934 | Wichita, KS | city | 2015→2016 | spend: sewerage_solid_waste | $50.7M | $65.9M | $15.2M (+30%) | `rule:capital-outlay` | F80 +$12.0M; E80 +$3.5M; F81 -$1.1M |
| 3935 | Little Rock, AR | city | 2015→2016 | rev: state_aid | $19.8M | $35.0M | $15.2M (+76%) | `rule:state-local-aid` | C46 +$14.3M; C89 +$2.6M; C42 -$1.7M |
| 3936 | Portland, ME | city | 2014→2015 | rev: federal_aid | $5.9M | $21.0M | $15.1M (+258%) | `rule:federal-aid` | B89 +$15.8M; B01 -$3.8M; B50 +$2.8M |
| 3937 | Tucson, AZ | city | 2016→2017 | spend: parks_recreation | $53.9M | $38.8M | -$15.1M (-28%) | `rule:current-operations` | E61 -$16.2M; F61 +$1.1M; G61 -$89K |
| 3938 | Fresno, CA | city | 2013→2014 | spend: housing_community_development | $11.6M | $26.8M | $15.1M (+130%) | `rule:current-operations` | E50 +$12.2M; F50 +$3.0M |
| 3939 | Salt Lake City, UT | city | 2017→2018 | rev: sales_tax | $47.6M | $62.7M | $15.1M (+32%) | `rule:taxes` | T09 +$15.1M |
| 3940 | Raleigh, NC | city | 2023→2024 | spend: government_administration | $52.8M | $67.8M | $15.1M (+29%) | `rule:capital-outlay` | F31 +$9.3M; E29 +$1.9M; E23 +$1.9M |
| 3941 | Huntsville, AL | city | 2015→2016 | spend: highways | $21.7M | $36.7M | $15.0M (+69%) | `rule:capital-outlay` | F44 +$10.4M; E44 +$4.7M; G44 -$45K |
| 3942 | Billings, MT | city | 2020→2021 | spend: sewerage_solid_waste | $56.5M | $41.5M | -$15.0M (-27%) | `rule:capital-outlay` | F80 -$9.7M; F81 -$6.4M; E81 +$724K |
| 3943 | Fargo, ND | city | 2011→2012 | rev: other_revenue | $39.0M | $54.0M | $14.9M (+38%) | `rule:misc-revenue` | U99 +$5.9M; U01 +$5.2M; U20 +$3.6M |
| 3944 | Charleston, WV | city | 2021→2022 | rev: charges_fees | $47.1M | $62.0M | $14.9M (+32%) | `rule:charges` | A61 +$13.6M; A89 +$1.9M; A80 -$447K |
| 3945 | Kansas City, MO | city | 2016→2017 | spend: housing_community_development | $58.9M | $44.0M | -$14.9M (-25%) | `rule:current-operations` | E50 -$16.1M; F50 +$1.0M; M50 +$159K (imputed) |
| 3946 | Sioux Falls, SD | city | 2017→2018 | rev: federal_aid | $9.2M | $24.1M | $14.9M (+161%) | `rule:federal-aid` | B50 +$12.9M; B79 +$1.2M; B46 +$894K |
| 3947 | Dallas, TX | city | 2020→2021 | spend: natural_resources | $51.8M | $66.7M | $14.9M (+29%) | `rule:capital-outlay` | F59 +$13.0M; E59 +$1.8M; G59 -$6K |
| 3948 | Anchorage, AK | city | 2022→2023 | spend: government_administration | $36.2M | $21.4M | -$14.9M (-41%) | `rule:current-operations` | E29 -$18.3M; E23 +$1.8M; E25 +$1.6M |
| 3949 | Boston, MA | city | 2023→2024 | spend: health | $31.2M | $46.0M | $14.8M (+48%) | `rule:capital-outlay` | F32 +$14.8M |
| 3950 | Raleigh, NC | city | 2017→2018 | spend: other | $54.8M | $69.6M | $14.8M (+27%) | `rule:current-operations` | E89 +$12.9M; F60 +$5.4M; E66 -$2.2M |
| 3951 | Salt Lake City, UT | city | 2016→2017 | spend: highways | $3.2M | $18.0M | $14.8M (+456%) | `rule:current-operations` | E44 +$14.8M; F44 -$22K |
| 3952 | Columbus, OH | city | 2012→2013 | spend: housing_community_development | $25.6M | $40.4M | $14.8M (+58%) | `rule:capital-outlay` | F50 +$9.9M; E50 +$3.1M; G50 +$1.7M |
| 3953 | Fresno, CA | city | 2014→2015 | spend: government_administration | $31.5M | $46.2M | $14.7M (+47%) | `rule:current-operations` | E23 +$7.4M; E29 +$6.1M; E25 +$3.8M |
| 3954 | New Orleans, LA | city | 2017→2018 | rev: local_aid | $4.2M | $18.9M | $14.7M (+352%) | `rule:state-local-aid` | D89 +$7.8M; D50 +$6.9M |
| 3955 | Fargo, ND | city | 2020→2021 | rev: sales_tax | $49.1M | $63.8M | $14.7M (+30%) | `rule:taxes` | T09 +$14.7M |
| 3956 | Louisville, KY | city | 2017→2018 | spend: parks_recreation | $43.1M | $28.4M | -$14.7M (-34%) | `rule:current-operations` | E61 -$17.0M; G61 +$2.3M |
| 3957 | Seattle, WA | city | 2011→2012 | rev: federal_aid | $53.3M | $38.6M | -$14.7M (-28%) | `rule:federal-aid` | B59 -$4.0M; B89 -$3.9M; B79 -$3.5M |
| 3958 | Fresno, CA | city | 2013→2014 | spend: highways | $54.1M | $68.7M | $14.6M (+27%) | `rule:capital-outlay` | F44 +$10.1M; E44 +$4.6M; G44 -$50K |
| 3959 | Salt Lake City, UT | city | 2017→2018 | rev: other_taxes | $44.4M | $29.7M | -$14.6M (-33%) | `rule:census-imputed` | T15 -$13.4M (imputed); T29 -$2.3M; T19 +$845K |
| 3960 | Louisville, KY | city | 2020→2021 | spend: public_welfare | $17.9M | $3.3M | -$14.6M (-82%) | `rule:census-imputed` | E79 -$14.2M (imputed); F79 -$317K; G79 -$70K |
| 3961 | Raleigh, NC | city | 2014→2015 | rev: other_revenue | $22.0M | $7.4M | -$14.6M (-66%) | `rule:interest-earnings` | U20 -$7.5M; U11 -$5.6M; U40 -$1.0M |
| 3962 | Burlington, VT | city | 2018→2019 | spend: other | $52.1M | $66.7M | $14.6M (+28%) | `rule:capital-outlay` | F89 +$8.2M; G03 +$5.1M; E60 -$2.0M |
| 3963 | Fargo, ND | city | 2015→2016 | rev: state_aid | $57.0M | $71.6M | $14.6M (+26%) | `rule:state-local-aid` | C89 +$10.5M; C46 +$8.1M; C30 -$5.2M |
| 3964 | Newark, NJ | city | 2020→2021 | spend: government_administration | $45.0M | $59.6M | $14.6M (+32%) | `rule:current-operations` | E23 +$19.2M; E29 -$4.5M; E25 -$4.2M |
| 3965 | Manchester, NH | city | 2018→2019 | rev: other_revenue | $7.3M | $21.8M | $14.5M (+199%) | `rule:misc-revenue` | U99 +$12.8M; U20 +$2.3M; U30 -$1.2M |
| 3966 | Charleston, WV | city | 2023→2024 | spend: police | $48.2M | $33.7M | -$14.5M (-30%) | `rule:current-operations` | E62 -$15.3M; F62 +$803K |
| 3967 | Oklahoma City, OK | city | 2017→2018 | rev: federal_aid | $55.4M | $40.9M | -$14.5M (-26%) | `rule:federal-aid` | B50 -$21.8M; B01 +$5.9M; B94 +$1.2M |
| 3968 | Albuquerque, NM | city | 2022→2023 | spend: health | $34.5M | $49.0M | $14.5M (+42%) | `rule:capital-outlay` | F32 +$9.8M; E32 +$4.7M |
| 3969 | Bridgeport, CT | city | 2013→2014 | spend: highways | $17.1M | $31.5M | $14.4M (+85%) | `rule:current-operations` | E44 +$14.4M |
| 3970 | Boise, ID | city | 2015→2016 | spend: housing_community_development | $3.0M | $17.5M | $14.4M (+474%) | `rule:census-imputed` | F50 +$8.7M; E50 +$5.7M; G50 +$112K |
| 3971 | Wichita, KS | city | 2020→2021 | spend: fire | $37.5M | $51.9M | $14.4M (+38%) | `rule:current-operations` | E24 +$14.4M |
| 3972 | Charleston, WV | city | 2015→2016 | spend: parks_recreation | $9.1M | $23.5M | $14.4M (+158%) | `rule:capital-outlay` | F61 +$14.0M; E61 +$265K; G61 +$81K |
| 3973 | Sacramento, CA | city | 2013→2014 | rev: federal_aid | $23.1M | $8.7M | -$14.4M (-62%) | `rule:federal-aid` | B46 -$14.1M; B59 -$609K; B80 +$430K |
| 3974 | Denver, CO | city | 2021→2022 | spend: natural_resources | $759K | $15.1M | $14.4M (+1895%) | `rule:capital-outlay` | F59 +$14.6M; E59 -$206K |
| 3975 | Tucson, AZ | city | 2016→2017 | spend: interest_on_debt | $24.9M | $10.6M | -$14.4M (-58%) | `rule:interest-paid` | I89 -$14.4M |
| 3976 | Albuquerque, NM | city | 2019→2020 | spend: health | $27.6M | $42.0M | $14.3M (+52%) | `rule:current-operations` | E32 +$11.0M; F32 +$3.3M |
| 3977 | San Diego, CA | city | 2021→2022 | spend: health | $31.2M | $16.8M | -$14.3M (-46%) | `rule:current-operations` | E32 -$14.3M |
| 3978 | Manchester, NH | city | 2013→2014 | spend: sewerage_solid_waste | $35.2M | $20.9M | -$14.3M (-41%) | `rule:current-operations` | F80 -$7.8M; E81 -$3.9M; E80 -$3.5M |
| 3979 | Manchester, NH | city | 2021→2022 | spend: sewerage_solid_waste | $20.4M | $34.8M | $14.3M (+70%) | `rule:capital-outlay` | F80 +$14.8M; E80 -$426K |
| 3980 | Anchorage, AK | city | 2012→2013 | spend: health | $36.5M | $22.2M | -$14.3M (-39%) | `rule:current-operations` | E32 -$14.3M |
| 3981 | Detroit, MI | city | 2014→2015 | spend: health | $46.9M | $32.6M | -$14.3M (-30%) | `rule:current-operations` | E32 -$14.3M; F32 -$24K |
| 3982 | Raleigh, NC | city | 2014→2015 | spend: housing_community_development | $31.7M | $17.4M | -$14.3M (-45%) | `rule:current-operations` | E50 -$7.8M; F50 -$6.5M |
| 3983 | Louisville, KY | city | 2013→2014 | spend: corrections | $48.8M | $63.0M | $14.3M (+29%) | `rule:census-imputed` | E04 +$13.5M (imputed); G04 +$835K; G05 -$95K (imputed) |
| 3984 | Minneapolis, MN | city | 2017→2018 | rev: federal_aid | $40.5M | $26.2M | -$14.2M (-35%) | `rule:federal-aid` | B89 -$21.7M; B50 +$7.5M |
| 3985 | Los Angeles, CA | city | 2017→2018 | rev: local_aid | $55.8M | $41.6M | -$14.2M (-25%) | `rule:state-local-aid` | D89 -$13.4M; D91 -$727K |
| 3986 | Charleston, SC | city | 2021→2022 | rev: other_revenue | $37.9M | $52.0M | $14.1M (+37%) | `rule:census-imputed` | U50 +$16.5M (imputed); U11 -$3.0M (imputed); U99 -$2.3M (imputed) |
| 3987 | Virginia Beach, VA | city | 2022→2023 | rev: other_revenue | $47.4M | $61.6M | $14.1M (+30%) | `rule:interest-earnings` | U20 +$17.9M; U99 -$4.4M; U11 -$2.5M |
| 3988 | Indianapolis, IN | city | 2013→2014 | rev: federal_aid | $24.7M | $38.8M | $14.1M (+57%) | `rule:federal-aid` | B01 +$9.7M; B94 +$4.3M; B42 +$76K |
| 3989 | Little Rock, AR | city | 2011→2012 | spend: police | $55.4M | $69.5M | $14.1M (+25%) | `rule:current-operations` | E62 +$7.8M; F62 +$6.6M; G62 -$323K |
| 3990 | Wichita, KS | city | 2019→2020 | spend: other | $54.4M | $68.5M | $14.1M (+26%) | `rule:current-operations` | E89 +$9.4M; F01 +$5.6M; E60 -$450K |
| 3991 | Las Vegas, NV | city | 2016→2017 | spend: natural_resources | $25.0M | $10.9M | -$14.1M (-56%) | `rule:capital-outlay` | F59 -$11.1M; E59 -$3.0M |
| 3992 | Billings, MT | city | 2023→2024 | spend: sewerage_solid_waste | $43.1M | $57.1M | $14.0M (+33%) | `rule:capital-outlay` | F80 +$10.1M; F81 +$4.7M; E80 -$932K |
| 3993 | Atlanta, GA | city | 2012→2013 | rev: state_aid | $22.6M | $8.6M | -$14.0M (-62%) | `rule:state-local-aid` | C89 -$13.5M; C46 -$449K; C50 -$359K |
| 3994 | Sioux Falls, SD | city | 2017→2018 | spend: other | $40.6M | $26.7M | -$14.0M (-34%) | `rule:capital-outlay` | E89 -$7.0M; F89 -$6.2M; G89 -$1.2M |
| 3995 | El Paso, TX | city | 2020→2021 | spend: health | $27.5M | $41.5M | $14.0M (+51%) | `rule:capital-outlay` | F32 +$13.2M; E32 +$1.5M; G32 -$682K |
| 3996 | Honolulu, HI | city | 2016→2017 | spend: health | $28.8M | $42.7M | $14.0M (+49%) | `rule:capital-outlay` | F32 +$11.5M; E32 +$1.7M; G32 +$815K |
| 3997 | Salt Lake City, UT | city | 2018→2019 | spend: highways | $17.1M | $31.0M | $14.0M (+82%) | `rule:capital-outlay` | E44 +$6.7M; G44 +$6.5M; F44 +$749K |
| 3998 | Oklahoma City, OK | city | 2012→2013 | spend: government_administration | $39.0M | $53.0M | $14.0M (+36%) | `rule:current-operations` | E23 +$12.7M; F29 +$2.3M; G29 -$1.5M |
| 3999 | Providence, RI | city | 2019→2020 | rev: local_aid | $35.4M | $49.3M | $13.9M (+39%) | `rule:state-local-aid` | D21 +$13.9M |
| 4000 | Raleigh, NC | city | 2020→2021 | rev: other_revenue | $45.0M | $31.1M | -$13.9M (-31%) | `rule:interest-earnings` | U20 -$17.1M; U50 +$2.3M; U40 +$1.1M |
| 4001 | Jacksonville, FL | city | 2011→2012 | spend: public_welfare | $47.9M | $61.8M | $13.9M (+29%) | `rule:medicaid-welfare` | E79 +$14.5M; M79 -$1.7M; E75 +$869K |
| 4002 | Denver, CO | city | 2020→2021 | rev: local_aid | $49.2M | $35.3M | -$13.9M (-28%) | `rule:state-local-aid` | D46 -$10.3M; D89 -$3.0M; D50 -$312K |
| 4003 | Raleigh, NC | city | 2017→2018 | spend: interest_on_debt | $32.0M | $45.9M | $13.9M (+43%) | `rule:interest-paid` | I89 +$13.9M |
| 4004 | San Diego, CA | city | 2020→2021 | spend: health | $45.1M | $31.2M | -$13.9M (-31%) | `rule:current-operations` | E32 -$13.9M |
| 4005 | Des Moines, IA | city | 2014→2015 | rev: state_aid | $54.7M | $40.8M | -$13.9M (-25%) | `rule:state-local-aid` | C46 -$21.8M; C89 +$4.6M; C30 +$2.7M |
| 4006 | Milwaukee, WI | city | 2020→2021 | spend: health | $34.9M | $48.8M | $13.9M (+40%) | `rule:current-operations` | E32 +$13.9M |
| 4007 | Cheyenne, WY | city | 2022→2023 | spend: fire | $13.9M | $27.8M | $13.9M (+99%) | `rule:capital-outlay` | F24 +$13.8M; E24 +$29K |
| 4008 | Salt Lake City, UT | city | 2017→2018 | rev: other_revenue | $35.2M | $49.0M | $13.8M (+39%) | `rule:interest-earnings` | U20 +$15.0M; U50 -$1.2M; U99 -$962K |
| 4009 | Billings, MT | city | 2012→2013 | spend: other | $22.6M | $36.5M | $13.8M (+61%) | `rule:capital-outlay` | F52 +$10.2M; F89 +$4.5M; F01 -$1.2M |
| 4010 | Virginia Beach, VA | city | 2019→2020 | rev: other_revenue | $49.7M | $35.9M | -$13.8M (-28%) | `rule:misc-revenue` | U99 -$5.8M; U20 -$4.3M; U30 -$1.9M |
| 4011 | Newark, NJ | city | 2016→2017 | spend: highways | $16.1M | $2.3M | -$13.8M (-86%) | `rule:census-imputed` | F44 -$8.2M (imputed); E44 -$5.6M (imputed) |
| 4012 | Portland, OR | city | 2013→2014 | rev: federal_aid | $40.7M | $26.9M | -$13.8M (-34%) | `rule:federal-aid` | B50 -$13.1M; B89 -$918K; B30 +$171K |
| 4013 | Kansas City, MO | city | 2016→2017 | rev: state_aid | $26.3M | $40.1M | $13.7M (+52%) | `rule:state-local-aid` | C80 +$7.5M; C91 +$3.5M; C42 +$2.6M |
| 4014 | Jacksonville, FL | city | 2015→2016 | spend: highways | $33.7M | $47.5M | $13.7M (+41%) | `rule:capital-outlay` | F44 +$10.3M; E44 +$3.5M |
| 4015 | Minneapolis, MN | city | 2016→2017 | rev: federal_aid | $26.8M | $40.5M | $13.7M (+51%) | `rule:federal-aid` | B89 +$21.7M; B50 -$8.0M |
| 4016 | Anchorage, AK | city | 2011→2012 | spend: parks_recreation | $21.0M | $7.4M | -$13.7M (-65%) | `rule:current-operations` | E61 -$16.3M; G61 +$7.4M; F61 -$4.8M |
| 4017 | Billings, MT | city | 2022→2023 | spend: highways | $16.8M | $30.5M | $13.7M (+81%) | `rule:current-operations` | E44 +$7.0M; F44 +$6.7M |
| 4018 | Oklahoma City, OK | city | 2016→2017 | rev: federal_aid | $41.8M | $55.4M | $13.6M (+33%) | `rule:federal-aid` | B50 +$17.8M; B89 -$6.6M; B94 +$2.7M |
| 4019 | Newark, NJ | city | 2011→2012 | spend: interest_on_debt | $27.6M | $14.0M | -$13.6M (-49%) | `rule:interest-paid` | I89 -$13.6M |
| 4020 | Raleigh, NC | city | 2014→2015 | spend: interest_on_debt | $28.6M | $42.2M | $13.6M (+47%) | `rule:interest-paid` | I89 +$13.6M |
| 4021 | Anchorage, AK | city | 2019→2020 | spend: government_administration | $47.0M | $60.5M | $13.5M (+29%) | `rule:pandemic-programs` | E23 +$7.7M; E29 +$5.4M; E25 +$252K |
| 4022 | Burlington, VT | city | 2022→2023 | rev: federal_aid | $24.0M | $10.5M | -$13.5M (-56%) | `rule:federal-relief-2020-2024` | B89 -$13.5M |
| 4023 | Raleigh, NC | city | 2014→2015 | rev: federal_aid | $12.6M | $26.1M | $13.5M (+107%) | `rule:federal-aid` | B94 +$7.5M; B89 +$4.9M; B46 +$1.5M |
| 4024 | Dallas, TX | city | 2022→2023 | spend: natural_resources | $43.0M | $29.5M | -$13.4M (-31%) | `rule:capital-outlay` | F59 -$14.1M; E59 +$635K |
| 4025 | Detroit, MI | city | 2023→2024 | rev: local_aid | $40.4M | $53.8M | $13.4M (+33%) | `rule:state-local-aid` | D89 +$13.4M |
| 4026 | Wilmington, DE | city | 2014→2015 | rev: local_aid | $14.9M | $28.4M | $13.4M (+90%) | `rule:state-local-aid` | D80 +$12.5M; D46 +$964K; D79 -$814K |
| 4027 | Manchester, NH | city | 2023→2024 | spend: parks_recreation | $16.6M | $29.9M | $13.3M (+81%) | `rule:current-operations` | E61 +$12.0M; F61 +$1.4M |
| 4028 | Omaha, NE | city | 2011→2012 | rev: state_aid | $48.6M | $35.3M | -$13.3M (-27%) | `rule:state-local-aid` | C50 -$6.9M; C30 -$6.6M; C46 +$2.5M |
| 4029 | New Orleans, LA | city | 2015→2016 | spend: hospitals | $32.3M | $45.7M | $13.3M (+41%) | `rule:current-operations` | E36 +$16.2M; G36 -$2.3M; F36 -$553K |
| 4030 | Phoenix, AZ | city | 2017→2018 | rev: local_aid | $23.4M | $36.7M | $13.3M (+57%) | `rule:state-local-aid` | D80 +$9.7M; D91 +$3.6M |
| 4031 | Fargo, ND | city | 2011→2012 | spend: other | $43.7M | $57.0M | $13.3M (+30%) | `rule:capital-outlay` | F89 +$10.8M; E52 +$3.4M; E89 -$729K |
| 4032 | Providence, RI | city | 2016→2017 | rev: other_revenue | $40.8M | $27.6M | -$13.2M (-32%) | `rule:misc-revenue` | U40 -$8.0M; U99 -$5.7M; U20 +$2.2M |
| 4033 | Providence, RI | city | 2016→2017 | spend: housing_community_development | $28.8M | $15.6M | -$13.2M (-46%) | `rule:current-operations` | E50 -$13.2M |
| 4034 | Cheyenne, WY | city | 2012→2013 | rev: state_aid | $27.2M | $40.4M | $13.2M (+48%) | `rule:state-local-aid` | C89 +$8.1M; C30 +$5.8M; C46 -$730K |
| 4035 | Kansas City, MO | city | 2021→2022 | rev: corporate_income_tax | $51.5M | $64.7M | $13.1M (+25%) | `rule:income-taxes` | T41 +$13.1M |
| 4036 | Wichita, KS | city | 2017→2018 | spend: government_administration | $38.9M | $25.8M | -$13.1M (-34%) | `rule:census-imputed` | E31 -$12.3M (imputed); E29 -$1.0M (imputed); E23 +$234K (imputed) |
| 4037 | Providence, RI | city | 2023→2024 | rev: other_revenue | $42.4M | $55.5M | $13.1M (+31%) | `rule:interest-earnings` | U20 +$9.1M; U99 +$4.2M; U40 -$1.2M |
| 4038 | San Jose, CA | city | 2016→2017 | rev: federal_aid | $31.4M | $44.5M | $13.1M (+42%) | `rule:federal-aid` | B89 +$11.3M; B01 +$10.8M; B50 -$6.8M |
| 4039 | Fort Worth, TX | city | 2019→2020 | rev: federal_aid | $40.0M | $53.0M | $13.1M (+33%) | `rule:federal-relief-2020-2024` | B42 +$26.4M; B01 -$9.1M; B46 -$2.8M |
| 4040 | Anchorage, AK | city | 2017→2018 | rev: federal_aid | $33.4M | $46.4M | $13.1M (+39%) | `rule:federal-aid` | B21 +$6.5M; B94 +$3.7M; B01 +$2.6M |
| 4041 | Little Rock, AR | city | 2020→2021 | rev: state_aid | $44.0M | $57.1M | $13.0M (+30%) | `rule:state-local-aid` | C89 +$47.0M; C46 -$19.0M; C42 -$12.2M |
| 4042 | Omaha, NE | city | 2019→2020 | rev: local_aid | $7.0M | $20.0M | $13.0M (+186%) | `rule:state-local-aid` | D89 +$12.8M; D30 +$249K |
| 4043 | Fort Worth, TX | city | 2012→2013 | rev: state_aid | $27.4M | $40.4M | $13.0M (+47%) | `rule:state-local-aid` | C89 +$8.9M; C50 +$4.2M; C46 -$469K |
| 4044 | El Paso, TX | city | 2019→2020 | rev: state_aid | $20.8M | $33.8M | $13.0M (+62%) | `rule:state-local-aid` | C89 +$8.7M; C42 +$5.5M; C46 -$1.8M |
| 4045 | Jacksonville, FL | city | 2020→2021 | spend: highways | $43.7M | $56.7M | $13.0M (+30%) | `rule:capital-outlay` | F44 +$11.8M; E44 +$1.2M |
| 4046 | Newark, NJ | city | 2011→2012 | spend: parks_recreation | $21.8M | $8.9M | -$13.0M (-59%) | `rule:capital-outlay` | F61 -$11.9M; E61 -$1.0M |
| 4047 | Portland, ME | city | 2023→2024 | spend: hospitals | $0K | $13.0M | $13.0M (new) | `rule:current-operations` | E36 +$12.9M; F36 +$51K |
| 4048 | Raleigh, NC | city | 2014→2015 | spend: highways | $39.3M | $26.4M | -$12.9M (-33%) | `rule:capital-outlay` | F44 -$11.9M; E44 -$3.2M; G44 +$2.2M |
| 4049 | Boston, MA | city | 2012→2013 | spend: public_welfare | $46.9M | $59.8M | $12.9M (+27%) | `rule:current-operations` | L67 +$13.0M; E79 -$120K; G79 -$10K |
| 4050 | Wichita, KS | city | 2012→2013 | rev: federal_aid | $30.9M | $43.7M | $12.8M (+42%) | `rule:federal-aid` | B01 +$9.0M; B89 +$3.4M; B94 +$450K |
| 4051 | Raleigh, NC | city | 2016→2017 | rev: other_revenue | $23.6M | $10.7M | -$12.8M (-54%) | `rule:interest-earnings` | U20 -$8.4M; U11 -$4.5M; U40 -$278K |
| 4052 | Manchester, NH | city | 2012→2013 | spend: government_administration | $14.3M | $27.0M | $12.8M (+90%) | `rule:capital-outlay` | F31 +$8.9M; E23 +$4.7M; G31 -$774K |
| 4053 | Omaha, NE | city | 2013→2014 | rev: federal_aid | $23.9M | $11.2M | -$12.8M (-53%) | `rule:federal-aid` | B89 -$4.9M; B79 -$4.8M; B50 -$2.9M |
| 4054 | Raleigh, NC | city | 2022→2023 | rev: other_taxes | $43.2M | $30.5M | -$12.7M (-29%) | `rule:taxes` | T29 -$14.5M; T28 +$1.5M; T24 +$332K |
| 4055 | Seattle, WA | city | 2013→2014 | spend: health | $15.1M | $2.4M | -$12.7M (-84%) | `rule:current-operations` | M32 -$12.7M; E32 +$51K; G32 -$9K |
| 4056 | Des Moines, IA | city | 2012→2013 | rev: state_aid | $22.9M | $35.6M | $12.7M (+55%) | `rule:state-local-aid` | C79 +$8.9M; C89 +$3.5M; C46 +$319K |
| 4057 | Cheyenne, WY | city | 2023→2024 | rev: other_revenue | $3.8M | $16.4M | $12.6M (+335%) | `rule:interest-earnings` | U20 +$7.9M; U99 +$2.7M; U30 +$2.0M |
| 4058 | Wichita, KS | city | 2018→2019 | spend: other | $41.9M | $54.4M | $12.6M (+30%) | `rule:capital-outlay` | F01 +$9.3M; E01 +$2.2M; E52 +$500K |
| 4059 | Seattle, WA | city | 2014→2015 | rev: federal_aid | $40.4M | $53.0M | $12.6M (+31%) | `rule:federal-aid` | B46 +$6.9M; B50 +$4.9M; B89 +$3.3M |
| 4060 | Raleigh, NC | city | 2018→2019 | rev: federal_aid | $35.5M | $23.0M | -$12.5M (-35%) | `rule:federal-aid` | B94 -$10.9M; B89 -$3.4M; B50 +$1.8M |
| 4061 | Little Rock, AR | city | 2022→2023 | spend: highways | $29.7M | $42.2M | $12.5M (+42%) | `rule:current-operations` | E44 +$7.3M; F44 +$5.1M |
| 4062 | Bridgeport, CT | city | 2016→2017 | spend: government_administration | $20.1M | $32.5M | $12.5M (+62%) | `rule:current-operations` | E31 +$16.0M; E23 -$3.6M; E25 +$595K |
| 4063 | Oklahoma City, OK | city | 2018→2019 | spend: housing_community_development | $31.7M | $19.3M | -$12.5M (-39%) | `rule:current-operations` | E50 -$7.1M; F50 -$5.5M; G50 +$124K |
| 4064 | Anchorage, AK | city | 2019→2020 | rev: federal_aid | $44.1M | $31.6M | -$12.4M (-28%) | `rule:federal-relief-2020-2024` | B21 -$8.2M; B01 -$6.2M; B89 +$1.3M |
| 4065 | Portland, OR | city | 2019→2020 | rev: federal_aid | $27.1M | $39.6M | $12.4M (+46%) | `rule:federal-relief-2020-2024` | B46 +$10.5M; B89 +$6.1M; B50 -$4.6M |
| 4066 | Seattle, WA | city | 2014→2015 | spend: housing_community_development | $41.5M | $53.9M | $12.4M (+30%) | `rule:current-operations` | E50 +$10.8M; G50 +$1.9M; M50 -$317K |
| 4067 | Dallas, TX | city | 2014→2015 | spend: health | $26.8M | $14.4M | -$12.4M (-46%) | `rule:current-operations` | E32 -$13.3M; F32 +$942K; G32 -$61K |
| 4068 | Kansas City, MO | city | 2017→2018 | spend: housing_community_development | $44.0M | $56.4M | $12.4M (+28%) | `rule:capital-outlay` | F50 +$11.0M; E50 +$1.4M |
| 4069 | Honolulu, HI | city | 2017→2018 | spend: health | $42.7M | $30.4M | -$12.4M (-29%) | `rule:capital-outlay` | F32 -$11.5M; G32 -$1.1M; E32 +$206K |
| 4070 | Anchorage, AK | city | 2013→2014 | spend: government_administration | $40.4M | $52.7M | $12.3M (+31%) | `rule:current-operations` | E23 +$10.7M; E29 +$1.3M; E25 +$310K |
| 4071 | Manchester, NH | city | 2017→2018 | spend: sewerage_solid_waste | $12.8M | $25.1M | $12.3M (+96%) | `rule:capital-outlay` | F80 +$12.2M; E81 +$60K; E80 +$22K |
| 4072 | Atlanta, GA | city | 2013→2014 | spend: highways | $40.4M | $52.7M | $12.3M (+30%) | `rule:current-operations` | E44 +$12.3M; G44 -$10.6M; F44 +$10.6M |
| 4073 | Huntsville, AL | city | 2015→2016 | spend: parks_recreation | $26.6M | $38.9M | $12.3M (+46%) | `rule:capital-outlay` | F61 +$15.1M; M61 -$2.2M; G61 -$637K |
| 4074 | Des Moines, IA | city | 2020→2021 | rev: other_revenue | $34.2M | $21.9M | -$12.3M (-36%) | `rule:misc-revenue` | U01 -$7.2M; U20 -$5.0M; U30 +$353K |
| 4075 | Jackson, MS | city | 2017→2018 | spend: other | $43.7M | $55.9M | $12.2M (+28%) | `rule:capital-outlay` | F89 +$6.6M; F01 +$3.6M; E52 +$2.1M |
| 4076 | Billings, MT | city | 2022→2023 | rev: federal_aid | $18.8M | $31.0M | $12.2M (+65%) | `rule:federal-relief-2020-2024` | B89 +$12.2M |
| 4077 | Mesa, AZ | city | 2018→2019 | rev: federal_aid | $26.1M | $38.3M | $12.2M (+47%) | `rule:census-imputed` | B50 +$10.4M (imputed); B89 +$1.8M (imputed) |
| 4078 | Des Moines, IA | city | 2014→2015 | rev: federal_aid | $43.3M | $55.4M | $12.1M (+28%) | `rule:federal-aid` | B89 +$25.1M; B50 -$15.3M; B01 +$4.9M |
| 4079 | Sacramento, CA | city | 2021→2022 | spend: health | $26.9M | $39.0M | $12.1M (+45%) | `rule:capital-outlay` | F32 +$13.3M; G32 -$620K; E32 -$504K |
| 4080 | Raleigh, NC | city | 2016→2017 | spend: other | $42.7M | $54.8M | $12.1M (+28%) | `rule:current-operations` | E89 +$14.0M; F60 -$1.8M; F89 -$737K |
| 4081 | Mesa, AZ | city | 2020→2021 | rev: other_revenue | $33.0M | $20.9M | -$12.1M (-37%) | `rule:census-imputed` | U30 -$5.8M (imputed); U40 -$3.5M (imputed); U20 -$2.0M (imputed) |
| 4082 | Mesa, AZ | city | 2016→2017 | rev: federal_aid | $16.7M | $28.8M | $12.1M (+72%) | `rule:federal-aid` | B89 +$9.0M; B01 +$1.8M; B50 +$1.2M |
| 4083 | Detroit, MI | city | 2021→2022 | spend: parks_recreation | $45.7M | $57.8M | $12.0M (+26%) | `rule:current-operations` | E61 +$7.9M; F61 +$4.1M |
| 4084 | Huntsville, AL | city | 2020→2021 | spend: parks_recreation | $39.1M | $27.1M | -$12.0M (-31%) | `rule:capital-outlay` | F61 -$13.8M; E61 +$1.9M; G61 -$64K |
| 4085 | Atlanta, GA | city | 2015→2016 | rev: federal_aid | $34.7M | $46.7M | $12.0M (+35%) | `rule:federal-aid` | B89 +$28.2M; B79 -$10.5M; B46 -$4.6M |
| 4086 | Dallas, TX | city | 2016→2017 | rev: local_aid | $8.6M | $20.6M | $12.0M (+139%) | `rule:state-local-aid` | D89 +$11.8M; D46 +$647K; D79 -$451K |
| 4087 | Virginia Beach, VA | city | 2016→2017 | rev: other_revenue | $34.4M | $46.3M | $12.0M (+35%) | `rule:misc-revenue` | U01 +$5.2M; U99 +$4.5M; U11 +$3.2M |
| 4088 | Des Moines, IA | city | 2017→2018 | rev: other_revenue | $36.5M | $24.5M | -$12.0M (-33%) | `rule:misc-revenue` | U99 -$15.4M; U11 +$3.9M; U30 -$2.9M |
| 4089 | Providence, RI | city | 2015→2016 | rev: federal_aid | $13.5M | $25.5M | $11.9M (+88%) | `rule:federal-aid` | B50 +$6.4M; B89 +$5.9M; B21 -$322K |
| 4090 | Bridgeport, CT | city | 2016→2017 | rev: other_revenue | $16.1M | $4.2M | -$11.9M (-74%) | `rule:misc-revenue` | U11 -$6.7M; U99 -$5.3M; U20 +$475K |
| 4091 | San Jose, CA | city | 2019→2020 | spend: housing_community_development | $31.3M | $43.2M | $11.9M (+38%) | `rule:current-operations` | E50 +$12.0M; F50 -$60K |
| 4092 | Newark, NJ | city | 2012→2013 | rev: other_revenue | $26.4M | $38.3M | $11.9M (+45%) | `rule:misc-revenue` | U99 +$13.7M; U20 -$2.6M; U11 +$659K |
| 4093 | San Jose, CA | city | 2017→2018 | spend: housing_community_development | $38.6M | $26.7M | -$11.9M (-31%) | `rule:current-operations` | E50 -$9.1M; F50 -$2.8M |
| 4094 | Burlington, VT | city | 2019→2020 | rev: other_revenue | $22.9M | $11.0M | -$11.9M (-52%) | `rule:misc-revenue` | U11 -$11.9M; U01 +$748K; U99 -$479K |
| 4095 | Wichita, KS | city | 2020→2021 | rev: state_aid | $26.6M | $38.5M | $11.9M (+45%) | `rule:state-local-aid` | C89 +$26.5M; C30 -$14.6M |
| 4096 | Sioux Falls, SD | city | 2016→2017 | spend: government_administration | $10.8M | $22.7M | $11.9M (+109%) | `rule:capital-outlay` | F31 +$10.5M; G29 +$857K; E23 +$285K |
| 4097 | Billings, MT | city | 2021→2022 | rev: state_aid | $36.7M | $24.9M | -$11.8M (-32%) | `rule:state-local-aid` | C30 -$12.3M; C89 +$1.2M; C46 -$744K |
| 4098 | Huntsville, AL | city | 2013→2014 | spend: sewerage_solid_waste | $35.0M | $23.1M | -$11.8M (-34%) | `rule:census-imputed` | F80 -$8.5M (imputed); E80 -$3.4M (imputed) |
| 4099 | Bridgeport, CT | city | 2023→2024 | spend: highways | $10.8M | $22.5M | $11.8M (+109%) | `rule:current-operations` | E44 +$9.9M; F44 +$1.9M |
| 4100 | Fresno, CA | city | 2018→2019 | spend: highways | $44.2M | $56.0M | $11.8M (+27%) | `rule:current-operations` | E44 +$11.8M |
| 4101 | Little Rock, AR | city | 2013→2014 | rev: federal_aid | $19.5M | $7.8M | -$11.7M (-60%) | `rule:federal-aid` | B01 -$11.9M; B50 +$126K |
| 4102 | Salt Lake City, UT | city | 2018→2019 | spend: housing_community_development | $17.4M | $5.7M | -$11.6M (-67%) | `rule:capital-outlay` | G50 -$7.5M; E50 -$4.5M; F50 +$314K |
| 4103 | Des Moines, IA | city | 2018→2019 | rev: federal_aid | $37.5M | $49.1M | $11.6M (+31%) | `rule:federal-aid` | B01 +$8.3M; B89 +$3.0M; B50 +$323K |
| 4104 | Nashville, TN | city | 2013→2014 | rev: federal_aid | $14.8M | $26.5M | $11.6M (+78%) | `rule:federal-aid` | B89 +$5.8M; B80 +$4.9M; B59 +$2.4M |
| 4105 | Fresno, CA | city | 2013→2014 | spend: government_administration | $43.1M | $31.5M | -$11.6M (-27%) | `rule:current-operations` | E23 -$8.8M; E25 -$4.1M; F29 +$1.6M |
| 4106 | Wichita, KS | city | 2015→2016 | rev: federal_aid | $40.9M | $29.2M | -$11.6M (-28%) | `rule:federal-aid` | B46 -$14.6M; B01 +$7.3M; B94 -$4.2M |
| 4107 | Burlington, VT | city | 2018→2019 | rev: other_revenue | $11.3M | $22.9M | $11.6M (+103%) | `rule:misc-revenue` | U11 +$11.9M; U20 +$687K; U99 -$525K |
| 4108 | San Diego, CA | city | 2022→2023 | rev: local_aid | $35.4M | $23.8M | -$11.6M (-33%) | `rule:state-local-aid` | D89 -$11.6M |
| 4109 | Cheyenne, WY | city | 2021→2022 | rev: other_revenue | $13.1M | $1.5M | -$11.6M (-88%) | `rule:misc-revenue` | U99 -$9.1M; U20 -$2.4M; U30 -$30K |
| 4110 | Wilmington, DE | city | 2021→2022 | rev: local_aid | $32.9M | $21.3M | -$11.6M (-35%) | `rule:census-imputed` | D80 -$22.5M (imputed); D89 +$17.7M (imputed); D46 -$3.9M (imputed) |
| 4111 | Wichita, KS | city | 2019→2020 | rev: federal_aid | $7.8M | $19.4M | $11.6M (+147%) | `rule:federal-relief-2020-2024` | B01 +$11.5M; B94 +$161K; B59 -$93K |
| 4112 | Honolulu, HI | city | 2015→2016 | spend: public_welfare | $5.6M | $17.1M | $11.5M (+207%) | `rule:capital-outlay` | G79 +$6.8M; E79 +$2.9M; F79 +$1.8M |
| 4113 | Huntsville, AL | city | 2016→2017 | rev: state_aid | $33.5M | $22.0M | -$11.5M (-34%) | `rule:state-local-aid` | C89 -$10.4M; C30 -$1.2M; C46 +$43K |
| 4114 | El Paso, TX | city | 2018→2019 | rev: state_aid | $32.3M | $20.8M | -$11.5M (-36%) | `rule:state-local-aid` | C42 -$8.1M; C46 -$3.9M; C91 +$254K |
| 4115 | San Jose, CA | city | 2013→2014 | rev: federal_aid | $39.5M | $28.0M | -$11.5M (-29%) | `rule:federal-aid` | B89 -$7.0M; B50 -$5.5M; B46 +$1.0M |
| 4116 | Mesa, AZ | city | 2014→2015 | rev: property_tax | $22.5M | $34.0M | $11.5M (+51%) | `rule:taxes` | T01 +$11.5M |
| 4117 | Charlotte, NC | city | 2022→2023 | rev: local_aid | $28.9M | $40.3M | $11.4M (+40%) | `rule:state-local-aid` | D89 +$11.4M |
| 4118 | Des Moines, IA | city | 2019→2020 | rev: other_revenue | $45.6M | $34.2M | -$11.4M (-25%) | `rule:misc-revenue` | U11 -$15.9M; U99 +$3.8M; U01 +$2.6M |
| 4119 | Billings, MT | city | 2014→2015 | spend: other | $40.5M | $29.1M | -$11.4M (-28%) | `rule:capital-outlay` | F89 -$7.9M; F52 -$4.7M; F01 +$1.7M |
| 4120 | Boise, ID | city | 2020→2021 | rev: federal_aid | $18.6M | $30.0M | $11.4M (+61%) | `rule:federal-relief-2020-2024` | B89 +$30.0M; B01 -$16.9M; B50 -$1.5M |
| 4121 | Des Moines, IA | city | 2013→2014 | spend: government_administration | $17.7M | $29.1M | $11.4M (+64%) | `rule:capital-outlay` | F31 +$12.4M; E31 -$576K; E23 -$239K |
| 4122 | Tucson, AZ | city | 2013→2014 | rev: other_revenue | $32.0M | $43.3M | $11.4M (+36%) | `rule:census-imputed` | U20 +$14.3M (imputed); U30 -$1.9M (imputed); U99 -$876K (imputed) |
| 4123 | Anchorage, AK | city | 2015→2016 | spend: housing_community_development | $11.4M | $0K | -$11.4M (-100%) | `rule:current-operations` | E50 -$11.4M |
| 4124 | Salt Lake City, UT | city | 2018→2019 | rev: other_taxes | $29.7M | $41.1M | $11.3M (+38%) | `rule:census-imputed` | T15 +$10.7M (imputed); T29 +$615K; T28 +$78K |
| 4125 | Mesa, AZ | city | 2018→2019 | rev: other_revenue | $21.7M | $33.0M | $11.3M (+52%) | `rule:census-imputed` | U30 +$5.4M (imputed); U40 +$3.3M (imputed); U20 +$1.9M (imputed) |
| 4126 | Las Vegas, NV | city | 2018→2019 | rev: federal_aid | $25.7M | $37.0M | $11.3M (+44%) | `rule:federal-aid` | B89 +$12.3M; B50 -$1.0M |
| 4127 | New Orleans, LA | city | 2021→2022 | spend: highways | $34.2M | $45.5M | $11.3M (+33%) | `rule:current-operations` | E44 +$11.3M |
| 4128 | Charleston, WV | city | 2023→2024 | spend: parks_recreation | $23.8M | $35.0M | $11.2M (+47%) | `rule:current-operations` | E61 +$11.2M |
| 4129 | Huntsville, AL | city | 2018→2019 | spend: sewerage_solid_waste | $41.3M | $30.0M | -$11.2M (-27%) | `rule:current-operations` | E80 -$6.6M; F80 -$5.0M; E81 +$350K |
| 4130 | Portland, ME | city | 2023→2024 | rev: other_taxes | $10.6M | $21.8M | $11.2M (+106%) | `rule:taxes` | T24 +$13.6M; T29 -$1.3M; T28 -$1.0M |
| 4131 | Tucson, AZ | city | 2015→2016 | spend: sewerage_solid_waste | $40.5M | $51.7M | $11.2M (+28%) | `rule:census-imputed` | F81 +$12.4M; E81 -$1.3M (imputed) |
| 4132 | Fargo, ND | city | 2017→2018 | rev: state_aid | $34.0M | $45.2M | $11.2M (+33%) | `rule:state-local-aid` | C46 +$18.2M; C30 -$11.1M; C42 +$2.5M |
| 4133 | Salt Lake City, UT | city | 2015→2016 | rev: local_aid | $19K | $11.2M | $11.1M (+58679%) | `rule:state-local-aid` | D50 +$6.0M; D89 +$5.1M |
| 4134 | Anchorage, AK | city | 2012→2013 | spend: government_administration | $29.2M | $40.4M | $11.1M (+38%) | `rule:current-operations` | E23 +$8.7M; E29 +$2.2M; E25 +$216K |
| 4135 | Mesa, AZ | city | 2016→2017 | spend: housing_community_development | $16.3M | $27.4M | $11.1M (+68%) | `rule:current-operations` | E50 +$11.5M; F50 -$357K |
| 4136 | Billings, MT | city | 2018→2019 | spend: highways | $25.9M | $14.9M | -$11.1M (-43%) | `rule:current-operations` | E44 -$12.3M; F44 +$1.2M |
| 4137 | Bridgeport, CT | city | 2022→2023 | spend: sewerage_solid_waste | $40.4M | $51.4M | $11.0M (+27%) | `rule:current-operations` | E80 +$10.0M; E81 +$1.1M |
| 4138 | Bridgeport, CT | city | 2023→2024 | rev: other_revenue | $20.6M | $9.5M | -$11.0M (-54%) | `rule:misc-revenue` | U99 -$7.2M; U20 -$2.9M; U11 -$553K |
| 4139 | Salt Lake City, UT | city | 2016→2017 | spend: government_administration | $24.0M | $35.0M | $11.0M (+46%) | `rule:capital-outlay` | F29 +$6.8M; E25 +$3.0M; E29 +$941K |
| 4140 | Newark, NJ | city | 2019→2020 | spend: interest_on_debt | $23.1M | $12.1M | -$11.0M (-48%) | `rule:interest-paid` | I89 -$11.0M |
| 4141 | Mesa, AZ | city | 2021→2022 | spend: housing_community_development | $34.9M | $45.8M | $10.9M (+31%) | `rule:census-imputed` | F50 +$12.7M; E50 -$1.7M (imputed) |
| 4142 | Los Angeles, CA | city | 2020→2021 | spend: public_welfare | $0K | $10.9M | $10.9M (new) | `rule:capital-outlay` | G79 +$10.8M; F79 +$60K |
| 4143 | Oklahoma City, OK | city | 2013→2014 | rev: state_aid | $40.4M | $51.3M | $10.9M (+27%) | `rule:state-local-aid` | C46 +$5.7M; C89 +$4.9M; C94 +$1.1M |
| 4144 | Raleigh, NC | city | 2016→2017 | rev: other_taxes | $21.1M | $32.0M | $10.9M (+52%) | `rule:taxes` | T29 +$12.2M; T28 -$1.6M; T24 +$297K |
| 4145 | Des Moines, IA | city | 2021→2022 | spend: government_administration | $17.8M | $28.7M | $10.9M (+61%) | `rule:current-operations` | E29 +$7.6M; E23 +$1.7M; E31 +$1.5M |
| 4146 | Sacramento, CA | city | 2017→2018 | rev: state_aid | $27.6M | $38.5M | $10.9M (+39%) | `rule:state-local-aid` | C30 +$8.3M; C46 +$4.1M; C80 -$2.2M |
| 4147 | El Paso, TX | city | 2022→2023 | rev: state_aid | $38.8M | $49.6M | $10.9M (+28%) | `rule:state-local-aid` | C89 +$10.9M |
| 4148 | Huntsville, AL | city | 2018→2019 | spend: highways | $37.8M | $48.7M | $10.9M (+29%) | `rule:capital-outlay` | F44 +$10.4M; E44 +$355K; G44 +$58K |
| 4149 | Fresno, CA | city | 2016→2017 | spend: interest_on_debt | $36.3M | $47.1M | $10.9M (+30%) | `rule:interest-paid` | I89 +$10.9M |
| 4150 | Milwaukee, WI | city | 2019→2020 | spend: health | $24.0M | $34.9M | $10.8M (+45%) | `rule:current-operations` | E32 +$10.8M |
| 4151 | Bridgeport, CT | city | 2021→2022 | spend: government_administration | $31.5M | $42.3M | $10.8M (+34%) | `rule:capital-outlay` | F31 +$6.5M; E31 +$3.0M; E29 +$1.3M |
| 4152 | Indianapolis, IN | city | 2020→2021 | rev: local_aid | $16.6M | $27.4M | $10.8M (+65%) | `rule:census-imputed` | D89 +$22.2M (imputed); D94 -$11.4M |
| 4153 | Atlanta, GA | city | 2023→2024 | spend: sewerage_solid_waste | $24.8M | $35.7M | $10.8M (+44%) | `rule:current-operations` | E80 +$6.2M; E81 +$4.9M; F81 -$343K |
| 4154 | Nashville, TN | city | 2012→2013 | spend: public_welfare | $31.6M | $42.4M | $10.8M (+34%) | `rule:medicaid-welfare` | E79 +$10.4M; G77 +$423K; G79 -$54K |
| 4155 | Anchorage, AK | city | 2012→2013 | spend: housing_community_development | $0K | $10.8M | $10.8M (new) | `rule:current-operations` | E50 +$10.8M |
| 4156 | Seattle, WA | city | 2020→2021 | spend: natural_resources | $29.7M | $18.9M | -$10.8M (-36%) | `rule:current-operations` | E59 -$10.8M; G59 -$16K |
| 4157 | Manchester, NH | city | 2022→2023 | spend: sewerage_solid_waste | $34.8M | $45.5M | $10.7M (+31%) | `rule:capital-outlay` | F80 +$8.5M; E80 +$2.2M |
| 4158 | Atlanta, GA | city | 2012→2013 | spend: housing_community_development | $15.0M | $25.8M | $10.7M (+71%) | `rule:current-operations` | E50 +$10.7M |
| 4159 | Albuquerque, NM | city | 2014→2015 | spend: public_welfare | $19.8M | $30.5M | $10.7M (+54%) | `rule:medicaid-welfare` | E79 +$10.7M |
| 4160 | Baltimore, MD | city | 2016→2017 | rev: federal_aid | $41.0M | $30.3M | -$10.7M (-26%) | `rule:federal-aid` | B21 -$7.4M; B50 -$2.8M; B89 -$220K |
| 4161 | Sioux Falls, SD | city | 2019→2020 | rev: other_revenue | $20.2M | $9.5M | -$10.7M (-53%) | `rule:misc-revenue` | U01 -$6.0M; U20 -$3.1M; U99 -$1.1M |
| 4162 | Seattle, WA | city | 2012→2013 | spend: k12_education | $8.0M | $18.7M | $10.7M (+133%) | `rule:current-operations` | E12 +$10.7M |
| 4163 | Charleston, WV | city | 2020→2021 | rev: federal_aid | $4.8M | $15.5M | $10.7M (+220%) | `rule:census-imputed` | B89 +$10.0M (imputed); B50 +$698K (imputed) |
| 4164 | Oklahoma City, OK | city | 2022→2023 | spend: government_administration | $42.2M | $52.9M | $10.7M (+25%) | `rule:current-operations` | E29 +$4.4M; F23 +$3.7M; E25 +$2.3M |
| 4165 | Fargo, ND | city | 2018→2019 | spend: other | $32.8M | $43.4M | $10.6M (+32%) | `rule:capital-outlay` | F01 +$5.8M; F60 +$2.2M; F89 +$1.3M |
| 4166 | Fresno, CA | city | 2021→2022 | spend: parks_recreation | $30.3M | $41.0M | $10.6M (+35%) | `rule:current-operations` | E61 +$5.7M; F61 +$5.0M; G61 -$96K |
| 4167 | Sioux Falls, SD | city | 2015→2016 | spend: parks_recreation | $33.5M | $44.1M | $10.6M (+32%) | `rule:capital-outlay` | F61 +$8.8M; E61 +$3.2M; G61 -$1.4M |
| 4168 | Wilmington, DE | city | 2021→2022 | rev: state_aid | $29.7M | $19.1M | -$10.6M (-36%) | `rule:census-imputed` | C30 -$29.7M (imputed); C89 +$19.1M (imputed) |
| 4169 | Phoenix, AZ | city | 2012→2013 | rev: local_aid | $36.6M | $25.9M | -$10.6M (-29%) | `rule:state-local-aid` | D91 -$5.5M; D94 -$4.4M; D80 -$662K |
| 4170 | Boise, ID | city | 2017→2018 | rev: federal_aid | $13.6M | $3.0M | -$10.6M (-78%) | `rule:census-imputed` | B01 -$5.8M (imputed); B46 -$3.6M (imputed); B89 -$623K (imputed) |
| 4171 | Cheyenne, WY | city | 2022→2023 | spend: sewerage_solid_waste | $30.7M | $20.0M | -$10.6M (-35%) | `rule:capital-outlay` | F81 -$7.0M; F80 -$4.5M; E80 +$1.0M |
| 4172 | Baltimore, MD | city | 2013→2014 | rev: local_aid | $40.7M | $51.3M | $10.6M (+26%) | `rule:state-local-aid` | D89 +$10.6M |
| 4173 | Charleston, WV | city | 2021→2022 | spend: parks_recreation | $9.1M | $19.7M | $10.6M (+117%) | `rule:current-operations` | E61 +$10.5M; F61 +$112K |
| 4174 | Mesa, AZ | city | 2019→2020 | rev: other_taxes | $37.4M | $48.0M | $10.6M (+28%) | `rule:census-imputed` | T29 +$10.2M; T28 +$167K (imputed); T19 +$119K (imputed) |
| 4175 | Newark, NJ | city | 2011→2012 | spend: health | $36.8M | $26.2M | -$10.6M (-29%) | `rule:current-operations` | E32 -$10.5M; F32 -$57K |
| 4176 | Boise, ID | city | 2020→2021 | spend: housing_community_development | $21.4M | $31.9M | $10.5M (+49%) | `rule:current-operations` | E50 +$8.7M; F50 +$1.8M |
| 4177 | Columbus, OH | city | 2015→2016 | spend: housing_community_development | $28.7M | $18.2M | -$10.5M (-37%) | `rule:current-operations` | E50 -$10.1M; F50 -$458K; G50 -$3K |
| 4178 | Portland, ME | city | 2013→2014 | spend: public_welfare | $25.6M | $36.1M | $10.5M (+41%) | `rule:census-imputed` | J68 +$9.2M; E75 -$2.6M (imputed); E79 +$2.5M (imputed) |
| 4179 | Seattle, WA | city | 2014→2015 | spend: health | $2.4M | $12.9M | $10.5M (+441%) | `rule:current-operations` | E32 +$10.5M |
| 4180 | Raleigh, NC | city | 2013→2014 | rev: other_revenue | $11.5M | $22.0M | $10.5M (+91%) | `rule:interest-earnings` | U20 +$7.5M; U11 +$6.4M; U99 -$2.5M |
| 4181 | Billings, MT | city | 2021→2022 | rev: federal_aid | $8.3M | $18.8M | $10.4M (+125%) | `rule:federal-relief-2020-2024` | B89 +$17.6M; B01 -$3.3M; B94 -$3.0M |
| 4182 | Huntsville, AL | city | 2018→2019 | spend: parks_recreation | $38.8M | $49.2M | $10.4M (+27%) | `rule:capital-outlay` | F61 +$8.6M; E61 +$1.9M; G61 -$63K |
| 4183 | Sioux Falls, SD | city | 2012→2013 | rev: state_aid | $8.6M | $19.0M | $10.4M (+121%) | `rule:state-local-aid` | C89 +$11.7M; C46 -$1.1M; C30 -$102K |
| 4184 | Sacramento, CA | city | 2017→2018 | spend: housing_community_development | $26.5M | $36.8M | $10.4M (+39%) | `rule:current-operations` | E50 +$10.4M |
| 4185 | Chicago, IL | city | 2022→2023 | rev: local_aid | $10.4M | $0K | -$10.4M (-100%) | `rule:state-local-aid` | D89 -$10.4M |
| 4186 | Billings, MT | city | 2015→2016 | spend: other | $29.1M | $18.7M | -$10.3M (-36%) | `rule:capital-outlay` | F01 -$6.6M; F89 -$1.6M; E01 -$615K |
| 4187 | Austin, TX | city | 2014→2015 | rev: state_aid | $31.4M | $21.1M | -$10.3M (-33%) | `rule:state-local-aid` | C89 -$6.8M; C46 -$3.4M; C30 +$997K |
| 4188 | Newark, NJ | city | 2017→2018 | rev: other_revenue | $33.2M | $43.5M | $10.3M (+31%) | `rule:misc-revenue` | U99 +$12.6M; U11 -$1.3M; U20 -$1.0M |
| 4189 | Bridgeport, CT | city | 2013→2014 | spend: government_administration | $29.4M | $19.0M | -$10.3M (-35%) | `rule:current-operations` | E31 -$10.5M; E29 +$94K; E25 +$74K |
| 4190 | Huntsville, AL | city | 2014→2015 | rev: state_aid | $26.7M | $37.0M | $10.3M (+39%) | `rule:state-local-aid` | C89 +$10.7M; C80 -$498K (imputed); C46 +$163K |
| 4191 | Boise, ID | city | 2020→2021 | spend: government_administration | $36.3M | $46.6M | $10.3M (+28%) | `rule:current-operations` | E29 +$4.0M; E25 +$1.6M; E31 +$1.6M |
| 4192 | Albuquerque, NM | city | 2023→2024 | spend: housing_community_development | $22.7M | $12.4M | -$10.3M (-45%) | `rule:current-operations` | E50 -$6.0M; F50 -$4.3M |
| 4193 | Fargo, ND | city | 2021→2022 | spend: natural_resources | $12.7M | $2.4M | -$10.3M (-81%) | `rule:capital-outlay` | F59 -$10.6M; E59 +$292K |
| 4194 | Manchester, NH | city | 2023→2024 | spend: highways | $38.4M | $48.7M | $10.3M (+27%) | `rule:current-operations` | E44 +$10.7M; F44 -$393K |
| 4195 | Sioux Falls, SD | city | 2016→2017 | spend: other | $30.3M | $40.6M | $10.3M (+34%) | `rule:capital-outlay` | G89 +$6.7M; E89 +$2.9M; F89 +$955K |
| 4196 | Boise, ID | city | 2021→2022 | spend: housing_community_development | $31.9M | $42.2M | $10.3M (+32%) | `rule:current-operations` | E50 +$10.4M; F50 -$126K |
| 4197 | Anchorage, AK | city | 2022→2023 | spend: parks_recreation | $40.6M | $50.9M | $10.2M (+25%) | `rule:current-operations` | E61 +$10.2M; F61 +$92K |
| 4198 | Dallas, TX | city | 2011→2012 | spend: public_welfare | $18.3M | $8.1M | -$10.2M (-56%) | `rule:medicaid-welfare` | E79 -$9.8M; F79 -$506K; J68 +$65K |
| 4199 | Boise, ID | city | 2018→2019 | rev: state_aid | $25.4M | $35.5M | $10.2M (+40%) | `rule:state-local-aid` | C80 +$6.5M; C89 +$2.4M; C30 +$1.3M |
| 4200 | Sioux Falls, SD | city | 2021→2022 | rev: state_aid | $10.3M | $20.4M | $10.1M (+98%) | `rule:state-local-aid` | C89 +$10.1M |
| 4201 | Kansas City, MO | city | 2014→2015 | rev: local_aid | $4.7M | $14.8M | $10.1M (+215%) | `rule:state-local-aid` | D80 +$5.6M; D30 +$3.3M; D46 +$1.9M |
| 4202 | Manchester, NH | city | 2014→2015 | spend: fire | $29.8M | $19.6M | -$10.1M (-34%) | `rule:current-operations` | E24 -$8.5M; G24 -$1.0M; F24 -$565K |
| 4203 | Detroit, MI | city | 2018→2019 | rev: local_aid | $0K | $10.1M | $10.1M (new) | `rule:state-local-aid` | D92 +$10.1M |
| 4204 | Bridgeport, CT | city | 2020→2021 | rev: federal_aid | $18.7M | $8.6M | -$10.1M (-54%) | `rule:federal-relief-2020-2024` | B89 -$11.8M; B50 +$3.2M; B01 -$1.6M |
| 4205 | Columbus, OH | city | 2016→2017 | spend: housing_community_development | $18.2M | $28.3M | $10.1M (+56%) | `rule:current-operations` | E50 +$8.8M; F50 +$1.3M |
| 4206 | Des Moines, IA | city | 2022→2023 | rev: other_revenue | $29.2M | $39.3M | $10.1M (+35%) | `rule:census-imputed` | U20 +$3.5M (imputed); U01 +$2.6M; U99 +$2.4M (imputed) |
| 4207 | Manchester, NH | city | 2014→2015 | spend: sewerage_solid_waste | $20.9M | $31.0M | $10.1M (+48%) | `rule:capital-outlay` | F80 +$10.0M; G81 -$936K; E80 +$613K |
| 4208 | Tucson, AZ | city | 2023→2024 | rev: other_revenue | $26.8M | $36.9M | $10.1M (+38%) | `rule:misc-revenue` | U01 +$14.1M; U99 -$5.5M; U20 +$2.5M |
| 4209 | Wichita, KS | city | 2020→2021 | spend: parks_recreation | $32.1M | $42.2M | $10.0M (+31%) | `rule:capital-outlay` | F61 +$12.1M; E61 -$2.1M |
| 4210 | Columbus, OH | city | 2014→2015 | spend: housing_community_development | $18.7M | $28.7M | $10.0M (+54%) | `rule:current-operations` | E50 +$10.3M; F50 -$191K; G50 -$78K |
| 4211 | Sioux Falls, SD | city | 2015→2016 | rev: other_revenue | $7.2M | $17.3M | $10.0M (+139%) | `rule:misc-revenue` | U50 +$4.2M; U99 +$2.4M; U40 +$1.4M |
| 4212 | Virginia Beach, VA | city | 2021→2022 | spend: housing_community_development | $38.9M | $49.0M | $10.0M (+26%) | `rule:pandemic-programs` | E50 +$8.6M; F50 +$1.4M |
| 4213 | Bridgeport, CT | city | 2013→2014 | rev: charges_fees | $39.3M | $49.3M | $10.0M (+25%) | `rule:charges` | A80 +$7.9M; A89 +$2.0M; A61 +$104K |
| 4214 | El Paso, TX | city | 2015→2016 | spend: highways | $28.2M | $38.2M | $10.0M (+35%) | `rule:capital-outlay` | F44 +$5.9M; E44 +$3.9M; E45 +$772K |
| 4215 | Virginia Beach, VA | city | 2018→2019 | rev: other_revenue | $39.7M | $49.7M | $10.0M (+25%) | `rule:interest-earnings` | U20 +$7.3M; U99 +$1.6M; U01 +$1.1M |
| 4216 | Seattle, WA | city | 2019→2020 | spend: corrections | $17.9M | $7.9M | -$10.0M (-56%) | `rule:current-operations` | M04 -$10.0M |

## All revenue/spending ratios outside 0.75-1.35, largest gap first (85)

| # | Place | Scope | FY | Field | Before | After | Change | Group | Items that moved |
| ---: | --- | --- | ---: | --- | ---: | ---: | ---: | --- | --- |
| 1 | Connecticut | state+local | 2021 | ratio 1.39 | rev $52.69B | spend $37.92B | $14.76B | `rule:ratio-surplus` | gap +$14.8B; utility and transit spending above their revenue $833.4M; general capital outlay $3.6B |
| 2 | New Mexico | state+local | 2023 | ratio 1.38 | rev $47.51B | spend $34.41B | $13.10B | `rule:ratio-surplus` | gap +$13.1B; utility and transit spending above their revenue $216.9M; general capital outlay $3.5B |
| 3 | Connecticut | state | 2021 | ratio 1.49 | rev $38.94B | spend $26.08B | $12.87B | `rule:ratio-surplus` | gap +$12.9B; utility and transit spending above their revenue $811.0M; general capital outlay $1.4B |
| 4 | Connecticut | state | 2020 | ratio 1.36 | rev $32.78B | spend $24.13B | $8.65B | `rule:ratio-surplus` | gap +$8.6B; utility and transit spending above their revenue $547.6M; general capital outlay $1.5B |
| 5 | Connecticut | state | 2019 | ratio 1.35 | rev $32.15B | spend $23.81B | $8.34B | `rule:ratio-surplus` | gap +$8.3B; utility and transit spending above their revenue $440.7M; general capital outlay $1.7B |
| 6 | Nevada | state | 2022 | ratio 1.37 | rev $25.15B | spend $18.42B | $6.73B | `rule:ratio-surplus` | gap +$6.7B; utility and transit spending above their revenue $0K; general capital outlay $829.2M |
| 7 | Alaska | state+local | 2012 | ratio 1.36 | rev $17.19B | spend $12.61B | $4.59B | `rule:ratio-surplus` | gap +$4.6B; utility and transit spending above their revenue $344.9M; general capital outlay $1.9B |
| 8 | Alaska | state | 2012 | ratio 1.40 | rev $14.32B | spend $10.26B | $4.06B | `rule:ratio-surplus` | gap +$4.1B; utility and transit spending above their revenue $149.8M; general capital outlay $1.3B |
| 9 | Alaska | state+local | 2015 | ratio 0.73 | rev $10.81B | spend $14.80B | -$3.99B | `rule:ratio-deficit` | gap -$4.0B; utility and transit spending above their revenue $346.4M; general capital outlay $2.5B |
| 10 | Alaska | state | 2015 | ratio 0.66 | rev $7.66B | spend $11.58B | -$3.92B | `rule:ratio-deficit` | gap -$3.9B; utility and transit spending above their revenue $147.3M; general capital outlay $1.5B |
| 11 | Alaska | state | 2018 | ratio 0.71 | rev $8.17B | spend $11.55B | -$3.39B | `rule:ratio-deficit` | gap -$3.4B; utility and transit spending above their revenue $103.9M; general capital outlay $1.1B |
| 12 | Alaska | state | 2016 | ratio 0.69 | rev $7.48B | spend $10.80B | -$3.31B | `rule:ratio-deficit` | gap -$3.3B; utility and transit spending above their revenue $214.1M; general capital outlay $1.5B |
| 13 | North Dakota | state+local | 2013 | ratio 1.36 | rev $10.11B | spend $7.44B | $2.67B | `rule:ratio-surplus` | gap +$2.7B; utility and transit spending above their revenue $91.3M; general capital outlay $1.5B |
| 14 | North Dakota | state | 2013 | ratio 1.40 | rev $8.06B | spend $5.75B | $2.32B | `rule:ratio-surplus` | gap +$2.3B; utility and transit spending above their revenue $42.7M; general capital outlay $739.5M |
| 15 | Wyoming | state | 2023 | ratio 1.35 | rev $7.86B | spend $5.82B | $2.04B | `rule:ratio-surplus` | gap +$2.0B; utility and transit spending above their revenue $0K; general capital outlay $543.0M |
| 16 | Wyoming | state | 2012 | ratio 1.39 | rev $6.72B | spend $4.82B | $1.90B | `rule:ratio-surplus` | gap +$1.9B; utility and transit spending above their revenue $0K; general capital outlay $464.5M |
| 17 | Phoenix, AZ | city | 2024 | ratio 1.54 | rev $5.39B | spend $3.49B | $1.90B | `rule:ratio-surplus` | gap +$1.9B; utility and transit spending above their revenue $318.1M; general capital outlay $461.5M; 8% of items imputed |
| 18 | Wyoming | state | 2014 | ratio 1.36 | rev $6.61B | spend $4.85B | $1.76B | `rule:ratio-surplus` | gap +$1.8B; utility and transit spending above their revenue $0K; general capital outlay $394.6M |
| 19 | Wyoming | state | 2013 | ratio 1.36 | rev $6.61B | spend $4.86B | $1.75B | `rule:ratio-surplus` | gap +$1.8B; utility and transit spending above their revenue $0K; general capital outlay $454.9M |
| 20 | Phoenix, AZ | city | 2023 | ratio 1.50 | rev $4.75B | spend $3.18B | $1.58B | `rule:ratio-surplus` | gap +$1.6B; utility and transit spending above their revenue $413.2M; general capital outlay $501.9M; 8% of items imputed |
| 21 | Honolulu, HI | city | 2023 | ratio 1.49 | rev $3.75B | spend $2.52B | $1.23B | `rule:ratio-surplus` | gap +$1.2B; utility and transit spending above their revenue $607.1M; general capital outlay $476.8M |
| 22 | Phoenix, AZ | city | 2022 | ratio 1.40 | rev $4.23B | spend $3.02B | $1.21B | `rule:ratio-surplus` | gap +$1.2B; utility and transit spending above their revenue $553.0M; general capital outlay $563.0M; 1% of items imputed |
| 23 | Honolulu, HI | city | 2022 | ratio 1.50 | rev $3.63B | spend $2.42B | $1.21B | `rule:ratio-surplus` | gap +$1.2B; utility and transit spending above their revenue $783.2M; general capital outlay $433.3M |
| 24 | Honolulu, HI | city | 2020 | ratio 1.49 | rev $3.45B | spend $2.31B | $1.14B | `rule:ratio-surplus` | gap +$1.1B; utility and transit spending above their revenue $872.6M; general capital outlay $581.9M |
| 25 | Honolulu, HI | city | 2019 | ratio 1.49 | rev $3.14B | spend $2.11B | $1.03B | `rule:ratio-surplus` | gap +$1.0B; utility and transit spending above their revenue $789.9M; general capital outlay $494.4M |
| 26 | Indianapolis, IN | city | 2013 | ratio 0.72 | rev $2.56B | spend $3.58B | -$1.02B | `rule:ratio-capital` | gap -$1.0B; utility and transit spending above their revenue $317.8M; general capital outlay $1.2B; 7% of items imputed |
| 27 | Atlanta, GA | city | 2023 | ratio 1.64 | rev $2.54B | spend $1.55B | $996.3M | `rule:ratio-surplus` | gap +$996.3M; utility and transit spending above their revenue $205.4M; general capital outlay $91.5M |
| 28 | Honolulu, HI | city | 2017 | ratio 1.51 | rev $2.92B | spend $1.93B | $984.4M | `rule:ratio-surplus` | gap +$984.4M; utility and transit spending above their revenue $827.2M; general capital outlay $487.3M |
| 29 | Honolulu, HI | city | 2016 | ratio 1.52 | rev $2.74B | spend $1.81B | $937.5M | `rule:ratio-surplus` | gap +$937.5M; utility and transit spending above their revenue $769.0M; general capital outlay $453.9M |
| 30 | Honolulu, HI | city | 2015 | ratio 1.53 | rev $2.68B | spend $1.75B | $933.7M | `rule:ratio-surplus` | gap +$933.7M; utility and transit spending above their revenue $697.7M; general capital outlay $391.5M |
| 31 | San Jose, CA | city | 2020 | ratio 1.50 | rev $2.80B | spend $1.87B | $930.6M | `rule:ratio-surplus` | gap +$930.6M; utility and transit spending above their revenue $0K; general capital outlay $291.6M |
| 32 | Honolulu, HI | city | 2018 | ratio 1.46 | rev $2.92B | spend $2.00B | $927.0M | `rule:ratio-surplus` | gap +$927.0M; utility and transit spending above their revenue $697.8M; general capital outlay $465.1M |
| 33 | Indianapolis, IN | city | 2011 | ratio 0.74 | rev $2.34B | spend $3.15B | -$814.3M | `rule:ratio-capital` | gap -$814.3M; utility and transit spending above their revenue $228.6M; general capital outlay $866.3M; 1% of items imputed |
| 34 | Honolulu, HI | city | 2013 | ratio 1.53 | rev $2.30B | spend $1.50B | $792.0M | `rule:ratio-surplus` | gap +$792.0M; utility and transit spending above their revenue $499.1M; general capital outlay $333.5M |
| 35 | San Jose, CA | city | 2019 | ratio 1.40 | rev $2.57B | spend $1.84B | $734.3M | `rule:ratio-surplus` | gap +$734.3M; utility and transit spending above their revenue $0K; general capital outlay $349.7M |
| 36 | Jacksonville, FL | city | 2015 | ratio 1.43 | rev $2.41B | spend $1.68B | $729.6M | `rule:ratio-surplus` | gap +$729.6M; utility and transit spending above their revenue $233.7M; general capital outlay $141.8M; 2% of items imputed |
| 37 | Salt Lake City, UT | city | 2020 | ratio 0.53 | rev $821.6M | spend $1.54B | -$722.3M | `finding:salt-lake-city-airport` | gap -$722.3M; utility and transit spending above their revenue $30.0M; general capital outlay $852.2M; 3% of items imputed |
| 38 | Anchorage, AK | city | 2020 | ratio 1.44 | rev $2.35B | spend $1.63B | $714.7M | `finding:anchorage-utility-sale` | gap +$714.7M; utility and transit spending above their revenue $28.2M; general capital outlay $251.1M; 1% of items imputed |
| 39 | San Jose, CA | city | 2017 | ratio 1.44 | rev $2.35B | spend $1.64B | $714.6M | `rule:ratio-surplus` | gap +$714.6M; utility and transit spending above their revenue $0K; general capital outlay $179.8M |
| 40 | Atlanta, GA | city | 2022 | ratio 1.52 | rev $2.04B | spend $1.34B | $693.9M | `rule:ratio-surplus` | gap +$693.9M; utility and transit spending above their revenue $144.2M; general capital outlay $54.4M |
| 41 | Atlanta, GA | city | 2018 | ratio 1.38 | rev $2.47B | spend $1.79B | $675.8M | `rule:ratio-surplus` | gap +$675.8M; utility and transit spending above their revenue $180.5M; general capital outlay $517.6M; 5% of items imputed |
| 42 | San Jose, CA | city | 2018 | ratio 1.39 | rev $2.36B | spend $1.70B | $656.3M | `rule:ratio-surplus` | gap +$656.3M; utility and transit spending above their revenue $0K; general capital outlay $228.2M |
| 43 | Honolulu, HI | city | 2014 | ratio 1.37 | rev $2.40B | spend $1.76B | $645.2M | `rule:ratio-surplus` | gap +$645.2M; utility and transit spending above their revenue $491.0M; general capital outlay $401.1M |
| 44 | Honolulu, HI | city | 2012 | ratio 1.41 | rev $2.20B | spend $1.55B | $641.2M | `rule:ratio-surplus` | gap +$641.2M; utility and transit spending above their revenue $553.1M; general capital outlay $367.5M |
| 45 | Sacramento, CA | city | 2024 | ratio 0.71 | rev $1.48B | spend $2.08B | -$598.2M | `rule:ratio-deficit` | gap -$598.2M; utility and transit spending above their revenue $0K; general capital outlay $342.5M |
| 46 | Charlotte, NC | city | 2016 | ratio 1.42 | rev $2.00B | spend $1.40B | $596.5M | `rule:ratio-surplus` | gap +$596.5M; utility and transit spending above their revenue $371.8M; general capital outlay $345.9M; 2% of items imputed |
| 47 | Salt Lake City, UT | city | 2024 | ratio 1.84 | rev $1.30B | spend $704.0M | $593.6M | `finding:salt-lake-city-2024-imputed` | gap +$593.6M; utility and transit spending above their revenue $0K; general capital outlay $0K; 100% of items imputed |
| 48 | Louisville, KY | city | 2020 | ratio 0.70 | rev $1.36B | spend $1.94B | -$579.6M | `rule:ratio-deficit` | gap -$579.6M; utility and transit spending above their revenue $289.6M; general capital outlay $568.4M; 5% of items imputed |
| 49 | Charlotte, NC | city | 2017 | ratio 1.37 | rev $2.08B | spend $1.53B | $559.2M | `rule:ratio-surplus` | gap +$559.2M; utility and transit spending above their revenue $329.6M; general capital outlay $417.2M |
| 50 | Sacramento, CA | city | 2023 | ratio 0.72 | rev $1.38B | spend $1.91B | -$533.2M | `rule:ratio-deficit` | gap -$533.2M; utility and transit spending above their revenue $0K; general capital outlay $256.1M |
| 51 | Tucson, AZ | city | 2024 | ratio 1.62 | rev $1.39B | spend $856.1M | $529.5M | `rule:ratio-surplus` | gap +$529.5M; utility and transit spending above their revenue $142.3M; general capital outlay $27.4M |
| 52 | Salt Lake City, UT | city | 2019 | ratio 0.63 | rev $870.1M | spend $1.38B | -$507.2M | `finding:salt-lake-city-airport` | gap -$507.2M; utility and transit spending above their revenue $21.7M; general capital outlay $788.4M; 5% of items imputed |
| 53 | Charlotte, NC | city | 2015 | ratio 1.38 | rev $1.76B | spend $1.27B | $487.1M | `rule:ratio-surplus` | gap +$487.1M; utility and transit spending above their revenue $262.2M; general capital outlay $245.9M; 1% of items imputed |
| 54 | Salt Lake City, UT | city | 2021 | ratio 0.66 | rev $929.2M | spend $1.41B | -$485.5M | `finding:salt-lake-city-airport` | gap -$485.5M; utility and transit spending above their revenue $26.1M; general capital outlay $761.6M; 2% of items imputed |
| 55 | Tucson, AZ | city | 2023 | ratio 1.58 | rev $1.29B | spend $818.0M | $475.7M | `rule:ratio-surplus` | gap +$475.7M; utility and transit spending above their revenue $111.0M; general capital outlay $136.4M |
| 56 | Salt Lake City, UT | city | 2018 | ratio 0.61 | rev $714.9M | spend $1.18B | -$463.9M | `finding:salt-lake-city-airport` | gap -$463.9M; utility and transit spending above their revenue $11.7M; general capital outlay $646.7M; 3% of items imputed |
| 57 | Oklahoma City, OK | city | 2022 | ratio 1.43 | rev $1.54B | spend $1.08B | $460.5M | `rule:ratio-surplus` | gap +$460.5M; utility and transit spending above their revenue $109.6M; general capital outlay $201.2M |
| 58 | Oklahoma City, OK | city | 2019 | ratio 1.42 | rev $1.45B | spend $1.03B | $426.8M | `rule:ratio-surplus` | gap +$426.8M; utility and transit spending above their revenue $163.8M; general capital outlay $239.2M; 2% of items imputed |
| 59 | Albuquerque, NM | city | 2020 | ratio 1.46 | rev $1.35B | spend $921.0M | $424.7M | `rule:ratio-surplus` | gap +$424.7M; utility and transit spending above their revenue $51.8M; general capital outlay $170.0M |
| 60 | Oklahoma City, OK | city | 2020 | ratio 1.37 | rev $1.42B | spend $1.03B | $387.7M | `rule:ratio-surplus` | gap +$387.7M; utility and transit spending above their revenue $182.1M; general capital outlay $253.1M; 2% of items imputed |
| 61 | Fresno, CA | city | 2017 | ratio 1.72 | rev $767.4M | spend $445.5M | $321.9M | `rule:ratio-surplus` | gap +$321.9M; utility and transit spending above their revenue $167.0M; general capital outlay $2.4M; 6% of items imputed |
| 62 | Oklahoma City, OK | city | 2012 | ratio 1.36 | rev $1.14B | spend $835.1M | $300.0M | `rule:ratio-surplus` | gap +$300.0M; utility and transit spending above their revenue $68.3M; general capital outlay $163.4M; 11% of items imputed |
| 63 | Huntsville, AL | city | 2022 | ratio 1.64 | rev $738.8M | spend $451.6M | $287.2M | `finding:huntsville-2022-2023-spending` | gap +$287.2M; utility and transit spending above their revenue $5.5M; general capital outlay $90.9M; 2% of items imputed |
| 64 | Huntsville, AL | city | 2023 | ratio 1.57 | rev $757.8M | spend $484.1M | $273.7M | `finding:huntsville-2022-2023-spending` | gap +$273.7M; utility and transit spending above their revenue $52.5M; general capital outlay $87.1M; 2% of items imputed |
| 65 | Newark, NJ | city | 2018 | ratio 1.41 | rev $915.6M | spend $649.2M | $266.4M | `rule:ratio-surplus` | gap +$266.4M; utility and transit spending above their revenue $1.5M; general capital outlay $4.2M; 6% of items imputed |
| 66 | Tucson, AZ | city | 2015 | ratio 1.36 | rev $965.4M | spend $710.3M | $255.1M | `rule:census-imputed` | gap +$255.1M; utility and transit spending above their revenue $90.0M; general capital outlay $59.0M; 74% of items imputed |
| 67 | Tucson, AZ | city | 2014 | ratio 1.38 | rev $931.4M | spend $676.6M | $254.8M | `rule:census-imputed` | gap +$254.8M; utility and transit spending above their revenue $126.4M; general capital outlay $52.2M; 78% of items imputed |
| 68 | Fresno, CA | city | 2020 | ratio 1.41 | rev $866.6M | spend $615.2M | $251.4M | `rule:ratio-surplus` | gap +$251.4M; utility and transit spending above their revenue $195.1M; general capital outlay $30.1M; 6% of items imputed |
| 69 | Salt Lake City, UT | city | 2014 | ratio 1.62 | rev $648.2M | spend $401.2M | $247.0M | `rule:ratio-surplus` | gap +$247.0M; utility and transit spending above their revenue $0K; general capital outlay $92.1M |
| 70 | Salt Lake City, UT | city | 2015 | ratio 1.47 | rev $652.5M | spend $444.4M | $208.2M | `rule:ratio-surplus` | gap +$208.2M; utility and transit spending above their revenue $0K; general capital outlay $139.4M |
| 71 | Fresno, CA | city | 2019 | ratio 1.37 | rev $761.4M | spend $556.3M | $205.1M | `rule:ratio-surplus` | gap +$205.1M; utility and transit spending above their revenue $179.0M; general capital outlay $2.9M; 6% of items imputed |
| 72 | Wichita, KS | city | 2022 | ratio 1.38 | rev $614.2M | spend $446.2M | $167.9M | `rule:ratio-surplus` | gap +$167.9M; utility and transit spending above their revenue $0K; general capital outlay $73.8M |
| 73 | Charleston, SC | city | 2023 | ratio 1.48 | rev $487.8M | spend $330.0M | $157.9M | `rule:census-imputed` | gap +$157.9M; utility and transit spending above their revenue $61.6M; general capital outlay $88.9M; 78% of items imputed |
| 74 | Manchester, NH | city | 2023 | ratio 0.72 | rev $395.9M | spend $548.0M | -$152.1M | `rule:ratio-deficit` | gap -$152.1M; utility and transit spending above their revenue $19.7M; general capital outlay $90.6M; 2% of items imputed |
| 75 | Manchester, NH | city | 2024 | ratio 0.74 | rev $421.5M | spend $566.8M | -$145.3M | `rule:ratio-deficit` | gap -$145.3M; utility and transit spending above their revenue $67.0M; general capital outlay $95.8M; 3% of items imputed |
| 76 | Wichita, KS | city | 2018 | ratio 1.42 | rev $473.1M | spend $332.4M | $140.7M | `rule:ratio-surplus` | gap +$140.7M; utility and transit spending above their revenue $0K; general capital outlay $0K |
| 77 | Wichita, KS | city | 2020 | ratio 1.38 | rev $491.5M | spend $356.3M | $135.2M | `rule:ratio-surplus` | gap +$135.2M; utility and transit spending above their revenue $0K; general capital outlay $17.2M |
| 78 | Wichita, KS | city | 2019 | ratio 1.38 | rev $488.2M | spend $353.1M | $135.1M | `rule:ratio-surplus` | gap +$135.1M; utility and transit spending above their revenue $0K; general capital outlay $13.1M; 1% of items imputed |
| 79 | Charleston, SC | city | 2022 | ratio 1.38 | rev $403.6M | spend $291.7M | $111.9M | `rule:ratio-surplus` | gap +$111.9M; utility and transit spending above their revenue $0K; general capital outlay $71.7M; 4% of items imputed |
| 80 | Fargo, ND | city | 2017 | ratio 0.72 | rev $259.6M | spend $361.9M | -$102.3M | `rule:ratio-capital` | gap -$102.3M; utility and transit spending above their revenue $0K; general capital outlay $208.5M; 4% of items imputed |
| 81 | Charleston, SC | city | 2017 | ratio 1.49 | rev $273.8M | spend $183.6M | $90.2M | `rule:census-imputed` | gap +$90.2M; utility and transit spending above their revenue $40.9M; general capital outlay $16.4M; 98% of items imputed |
| 82 | Charleston, SC | city | 2016 | ratio 1.50 | rev $262.8M | spend $175.8M | $87.0M | `rule:census-imputed` | gap +$87.0M; utility and transit spending above their revenue $40.8M; general capital outlay $15.8M; 100% of items imputed |
| 83 | Charleston, SC | city | 2014 | ratio 1.47 | rev $230.2M | spend $156.4M | $73.8M | `rule:census-imputed` | gap +$73.8M; utility and transit spending above their revenue $3.2M; general capital outlay $15.8M; 100% of items imputed |
| 84 | Charleston, SC | city | 2015 | ratio 1.43 | rev $240.9M | spend $168.8M | $72.1M | `rule:census-imputed` | gap +$72.1M; utility and transit spending above their revenue $1.0M; general capital outlay $15.8M; 100% of items imputed |
| 85 | Charleston, SC | city | 2013 | ratio 1.39 | rev $216.1M | spend $155.2M | $60.9M | `rule:census-imputed` | gap +$60.9M; utility and transit spending above their revenue $5.6M; general capital outlay $15.8M; 100% of items imputed |
