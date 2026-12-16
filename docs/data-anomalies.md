# Data anomalies: every big jump, explained or flagged (December 2026)

Citizens see these figures as trend lines, so a jump in a line has to be either explained or flagged. This file lists every year-over-year swing and every lopsided year in the Census figures in `data/places`, with what caused it. Census's numbers are never changed. Where Census coded or estimated something oddly, or a real event would puzzle a reader, the record carries a short note.

## Open items

Generated. 1210 of the 4301 cases are open: their cause is `unexplained` (the items that moved are listed, but no audited report or Census note has been checked), or they are in no group. They are in the tables at the end of this file, by group:

| Group | Checked | Open cases |
| --- | --- | ---: |
| `rule:current-operations` | rule | 1130 |
| `rule:ratio-surplus` | rule | 57 |
| `rule:ratio-deficit` | rule | 9 |
| `rule:unexplained` | rule | 8 |
| `finding:memphis-2024-revenue` | yes | 3 |
| `finding:atlanta-2024-interest` | yes | 2 |
| `finding:nashville-2024-property-tax` | yes | 1 |

The 3091 explained cases, checked case by case or given a likely cause by rule, are listed in [archive/data-anomalies-2026.md](archive/data-anomalies-2026.md).

## What is flagged

`pipeline/census/anomalies.ts` scans all 51 state files (both scopes, `state_government` and `state_and_local`, fiscal 2012-2024) and all 64 city files (13 records each). It flags:

- **Swings.** A change from one record to the next of the same place and scope, in the revenue total, the spending total, debt outstanding, or any single revenue source or spending function, that is more than 25% of the earlier value **and** more than $50 million for a state or $10 million for a city. Only values are compared: a field that is `not_reported`, `not_applicable` or `outside_basis` in either year is skipped.
- **Ratios.** A record whose revenue total is less than 0.75 or more than 1.35 times its spending total.

The result is 4,301 cases: 4,216 swings and 85 ratios. The open cases, largest first, are below ("Open year-over-year swings" and "Open revenue/spending ratios"); the explained ones are in [archive/data-anomalies-2026.md](archive/data-anomalies-2026.md). Each row names the Census items that moved, read from the raw files in `data/raw/`.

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
3. Run `npx tsx pipeline/census/anomalies-run.ts --classify` (needs `data/raw/`) to redraft the allowlist, this file and the archive of explained cases. Without `--classify` it only rewrites the generated parts from the committed allowlist.

"Open items" at the top and everything from "Counts" down are generated, as is [archive/data-anomalies-2026.md](archive/data-anomalies-2026.md).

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

## Open year-over-year swings, largest first (1144)

| # | Place | Scope | FY | Field | Before | After | Change | Group | Items that moved |
| ---: | --- | --- | ---: | --- | ---: | ---: | ---: | --- | --- |
| 36 | Illinois | state+local | 2021→2022 | spend: k12_education | $30.43B | $45.30B | $14.87B (+49%) | `rule:current-operations` | E12 +$14.4B; F12 +$1.0B; G12 -$506.1M |
| 48 | New Jersey | state+local | 2021→2022 | spend: k12_education | $29.21B | $41.13B | $11.92B (+41%) | `rule:current-operations` | E12 +$11.9B; F12 +$300.3M; G12 -$290.1M |
| 55 | New York | state | 2021→2022 | spend: other | $11.73B | $22.91B | $11.18B (+95%) | `rule:current-operations` | E89 +$9.1B; M89 +$5.1B; M94 -$3.5B |
| 60 | New Mexico | state | 2021→2022 | REVENUE TOTAL | $25.40B | $35.40B | $10.00B (+39%) | `rule:unexplained` | T53 +$2.9B; U41 +$2.6B; A36 +$1.7B |
| 64 | New York | state+local | 2021→2022 | spend: other | $30.97B | $40.57B | $9.60B (+31%) | `rule:current-operations` | E89 +$10.1B; F89 -$202.8M; E52 +$167.2M |
| 67 | California | state | 2023→2024 | spend: natural_resources | $22.29B | $12.95B | -$9.34B (-42%) | `rule:current-operations` | M59 -$6.7B; E59 -$2.2B; F59 -$496.6M |
| 71 | California | state | 2022→2023 | spend: natural_resources | $13.64B | $22.29B | $8.65B (+63%) | `rule:current-operations` | M59 +$8.1B; F59 +$519.7M; E59 +$28.8M |
| 81 | Illinois | state | 2021→2022 | spend: k12_education | $12.10B | $19.78B | $7.68B (+63%) | `rule:current-operations` | E12 +$6.0B; Q12 +$1.7B |
| 83 | Massachusetts | state | 2014→2015 | spend: government_administration | $9.84B | $2.44B | -$7.40B (-75%) | `rule:current-operations` | M23 -$6.6B; E23 -$702.4M; F31 -$97.2M |
| 85 | Massachusetts | state | 2013→2014 | spend: government_administration | $2.56B | $9.84B | $7.28B (+284%) | `rule:current-operations` | M23 +$6.5B; E23 +$671.3M; F31 +$96.4M |
| 88 | California | state | 2021→2022 | spend: natural_resources | $6.64B | $13.64B | $6.99B (+105%) | `rule:current-operations` | E59 +$5.6B; M59 +$1.5B; F59 -$105.2M |
| 89 | New Jersey | state | 2021→2022 | spend: k12_education | $13.60B | $20.40B | $6.81B (+50%) | `rule:current-operations` | E12 +$4.9B; Q12 +$1.5B; M12 +$531.6M |
| 91 | New York City, NY | city | 2021→2022 | spend: other | $15.60B | $22.33B | $6.73B (+43%) | `rule:current-operations` | L89 +$8.2B; L94 -$1.9B; E89 +$516.9M |
| 110 | Illinois | state | 2021→2022 | spend: other | $16.61B | $22.38B | $5.77B (+35%) | `rule:current-operations` | M30 +$2.6B; E89 +$2.5B; M89 +$1.9B |
| 112 | California | state+local | 2021→2022 | spend: natural_resources | $7.80B | $13.49B | $5.68B (+73%) | `rule:current-operations` | E59 +$5.8B; F59 -$119.9M; G59 -$45.7M |
| 113 | Massachusetts | state | 2016→2017 | spend: k12_education | $11.94B | $6.30B | -$5.64B (-47%) | `rule:current-operations` | M12 -$4.8B; Q12 -$845.3M; G12 +$169K |
| 115 | New Jersey | state | 2016→2017 | spend: other | $5.01B | $10.63B | $5.62B (+112%) | `rule:current-operations` | E89 +$3.6B; E21 +$2.0B; E66 +$42.1M |
| 121 | Nevada | state | 2022→2023 | SPENDING TOTAL | $18.42B | $23.71B | $5.29B (+29%) | `rule:current-operations` | Q12 +$3.6B; E79 +$1.0B; M89 +$192.7M |
| 127 | Illinois | state+local | 2017→2018 | spend: other | $10.94B | $15.85B | $4.91B (+45%) | `rule:current-operations` | E89 +$4.4B; F01 +$294.7M; E52 +$294.0M |
| 135 | California | state | 2018→2019 | spend: highways | $10.93B | $15.63B | $4.70B (+43%) | `rule:current-operations` | F44 +$2.2B; M44 +$2.0B; E44 +$763.1M |
| 137 | New Jersey | state+local | 2016→2017 | spend: other | $11.23B | $15.80B | $4.57B (+41%) | `rule:current-operations` | E89 +$3.0B; E21 +$2.0B; F89 -$378.9M |
| 146 | New York City, NY | city | 2013→2014 | spend: other | $10.88B | $15.29B | $4.42B (+41%) | `rule:current-operations` | E89 +$4.2B; L94 +$267.7M; L89 +$12.2M |
| 148 | California | state | 2021→2022 | spend: highways | $17.12B | $12.78B | -$4.35B (-25%) | `rule:current-operations` | M44 -$2.0B; F44 -$1.5B; E44 -$567.8M |
| 149 | Massachusetts | state | 2014→2015 | spend: k12_education | $7.25B | $11.59B | $4.34B (+60%) | `rule:current-operations` | M12 +$3.6B; Q12 +$669.6M; E12 +$45.8M |
| 151 | Connecticut | state | 2016→2017 | spend: k12_education | $7.96B | $3.64B | -$4.32B (-54%) | `rule:current-operations` | M12 -$4.3B; Q12 -$56.8M |
| 152 | Georgia | state+local | 2022→2023 | spend: other | $8.78B | $13.08B | $4.31B (+49%) | `rule:current-operations` | E89 +$3.0B; E21 +$526.3M; E66 +$492.3M |
| 156 | Massachusetts | state | 2013→2014 | spend: k12_education | $11.46B | $7.25B | -$4.21B (-37%) | `rule:current-operations` | M12 -$3.7B; Q12 -$678.8M; E12 +$157.8M |
| 158 | Illinois | state | 2015→2016 | spend: other | $13.55B | $9.36B | -$4.19B (-31%) | `rule:current-operations` | E89 -$3.6B; M89 -$315.8M; M21 -$100.0M |
| 159 | Connecticut | state+local | 2021→2022 | spend: other | $5.51B | $9.70B | $4.19B (+76%) | `rule:current-operations` | E89 +$4.1B; G89 -$197.2M; F89 +$189.1M |
| 167 | California | state | 2022→2023 | spend: highways | $12.78B | $16.76B | $3.99B (+31%) | `rule:current-operations` | M44 +$1.8B; E44 +$1.1B; F44 +$1.1B |
| 174 | Georgia | state | 2022→2023 | spend: other | $5.54B | $9.41B | $3.87B (+70%) | `rule:current-operations` | E89 +$2.6B; E21 +$526.3M; E66 +$488.0M |
| 177 | California | state | 2013→2014 | spend: other | $12.33B | $8.57B | -$3.76B (-30%) | `rule:current-operations` | M30 -$2.1B; E89 -$1.0B; M94 -$532.6M |
| 178 | Illinois | state+local | 2015→2016 | spend: other | $12.09B | $8.37B | -$3.71B (-31%) | `rule:current-operations` | E89 -$3.7B; E01 -$90.0M; F01 +$84.9M |
| 180 | Nevada | state | 2022→2023 | spend: k12_education | $3.66B | $7.29B | $3.64B (+99%) | `rule:current-operations` | Q12 +$3.6B; E12 +$33.3M; F12 +$5K |
| 185 | Georgia | state | 2020→2021 | spend: k12_education | $12.92B | $16.49B | $3.57B (+28%) | `rule:current-operations` | Q12 +$3.6B |
| 188 | Illinois | state | 2017→2018 | spend: other | $12.37B | $15.89B | $3.52B (+28%) | `rule:current-operations` | E89 +$4.0B; M30 -$228.4M; M94 -$224.5M |
| 199 | Connecticut | state | 2021→2022 | spend: other | $3.33B | $6.62B | $3.29B (+99%) | `rule:current-operations` | E89 +$3.5B; M30 -$431.7M; M87 +$124.9M |
| 200 | Florida | state | 2017→2018 | spend: other | $5.77B | $9.03B | $3.26B (+57%) | `rule:current-operations` | E03 +$2.7B; E89 +$422.7M; M30 +$91.3M |
| 210 | California | state | 2015→2016 | spend: natural_resources | $3.81B | $6.90B | $3.09B (+81%) | `rule:current-operations` | E59 +$1.6B; F59 +$1.1B; M59 +$362.5M |
| 214 | Illinois | state | 2016→2017 | spend: other | $9.36B | $12.37B | $3.01B (+32%) | `rule:current-operations` | E89 +$2.6B; M30 +$300.9M; M94 +$213.4M |
| 227 | Michigan | state+local | 2021→2022 | spend: higher_education | $11.56B | $14.49B | $2.94B (+25%) | `rule:current-operations` | E18 +$2.1B; J19 +$462.8M; E16 +$428.1M |
| 232 | California | state+local | 2015→2016 | spend: natural_resources | $4.83B | $7.71B | $2.88B (+60%) | `rule:current-operations` | E59 +$1.6B; F59 +$1.3B; G59 +$22.0M |
| 233 | Georgia | state+local | 2020→2021 | spend: other | $5.87B | $8.73B | $2.86B (+49%) | `rule:current-operations` | E89 +$2.4B; E21 +$162.7M; E87 +$113.1M |
| 237 | Kentucky | state+local | 2021→2022 | spend: k12_education | $7.91B | $10.75B | $2.84B (+36%) | `rule:current-operations` | E12 +$2.7B; F12 +$376.0M; G12 -$239.3M |
| 239 | California | state | 2021→2022 | spend: health | $9.46B | $12.28B | $2.82B (+30%) | `rule:current-operations` | M32 +$3.7B; E32 -$844.8M; F32 +$341K |
| 240 | Michigan | state | 2021→2022 | spend: higher_education | $10.29B | $13.10B | $2.80B (+27%) | `rule:current-operations` | E18 +$2.3B; E16 +$419.7M; G18 -$236.0M |
| 255 | Florida | state | 2020→2021 | spend: other | $10.10B | $12.73B | $2.63B (+26%) | `rule:current-operations` | E89 +$2.2B; E21 +$253.9M; M89 +$93.0M |
| 256 | California | state | 2018→2019 | spend: natural_resources | $5.88B | $8.51B | $2.63B (+45%) | `rule:current-operations` | M59 +$1.2B; F59 +$799.1M; E59 +$599.8M |
| 264 | Illinois | state+local | 2016→2017 | spend: other | $8.37B | $10.94B | $2.57B (+31%) | `rule:current-operations` | E89 +$2.5B; E01 +$124.5M; F89 -$112.9M |
| 265 | South Carolina | state+local | 2021→2022 | spend: hospitals | $8.52B | $5.97B | -$2.55B (-30%) | `rule:current-operations` | E36 -$2.4B; G36 -$142.8M; F36 -$8.3M |
| 271 | North Carolina | state | 2012→2013 | spend: other | $2.58B | $5.06B | $2.48B (+96%) | `rule:current-operations` | E89 +$2.3B; E66 +$108.2M; M89 +$50.3M |
| 272 | Georgia | state | 2020→2021 | spend: other | $2.76B | $5.23B | $2.47B (+89%) | `rule:current-operations` | E89 +$2.1B; E21 +$162.7M; E87 +$113.1M |
| 276 | Florida | state | 2018→2019 | spend: other | $9.03B | $11.43B | $2.40B (+27%) | `rule:current-operations` | E03 +$1.4B; E89 +$736.6M; E21 +$136.0M |
| 282 | New Jersey | state+local | 2021→2022 | spend: higher_education | $7.99B | $10.34B | $2.35B (+29%) | `rule:current-operations` | J19 +$1.9B; E18 +$334.2M; F18 +$195.9M |
| 293 | California | state | 2023→2024 | spend: sewerage_solid_waste | $5.83B | $3.59B | -$2.24B (-39%) | `rule:current-operations` | M80 -$1.7B; M81 -$371.0M; E81 -$156.0M |
| 304 | New Jersey | state | 2021→2022 | spend: higher_education | $6.87B | $9.07B | $2.20B (+32%) | `rule:current-operations` | J19 +$1.7B; E18 +$334.5M; F18 +$170.2M |
| 308 | North Carolina | state+local | 2012→2013 | spend: other | $3.29B | $5.47B | $2.18B (+66%) | `rule:current-operations` | E89 +$2.1B; E66 +$104.7M; G89 -$75.0M |
| 309 | Florida | state | 2013→2014 | spend: other | $7.70B | $5.54B | -$2.15B (-28%) | `rule:current-operations` | M30 -$896.9M; E03 -$391.9M; M94 -$264.3M |
| 310 | North Carolina | state+local | 2021→2022 | spend: government_administration | $4.62B | $6.76B | $2.14B (+46%) | `rule:current-operations` | E23 +$1.4B; E29 +$484.1M; E25 +$190.9M |
| 313 | San Francisco, CA | city | 2016→2017 | SPENDING TOTAL | $8.44B | $10.56B | $2.12B (+25%) | `rule:current-operations` | F01 +$401.3M; E32 +$328.6M; E36 +$252.1M |
| 314 | New Mexico | state+local | 2021→2022 | spend: hospitals | $1.84B | $3.96B | $2.12B (+115%) | `rule:current-operations` | E36 +$1.8B; F36 +$350.8M; G36 -$22.0M |
| 322 | New Mexico | state | 2021→2022 | spend: hospitals | $1.61B | $3.67B | $2.06B (+129%) | `rule:current-operations` | E36 +$1.7B; F36 +$353.0M; G36 -$21.0M |
| 323 | Minnesota | state | 2012→2013 | spend: k12_education | $7.29B | $9.34B | $2.05B (+28%) | `rule:current-operations` | Q12 +$2.0B |
| 327 | Texas | state | 2020→2021 | spend: other | $6.88B | $8.89B | $2.01B (+29%) | `rule:current-operations` | M89 +$1.1B; E89 +$931.7M; G85 -$234.0M |
| 330 | Michigan | state+local | 2022→2023 | spend: hospitals | $6.68B | $8.68B | $2.00B (+30%) | `rule:current-operations` | E36 +$2.0B; F36 +$17.2M |
| 338 | Michigan | state | 2022→2023 | spend: hospitals | $5.78B | $7.67B | $1.89B (+33%) | `rule:current-operations` | E36 +$1.9B; M36 -$78K; F36 -$37K |
| 339 | California | state | 2022→2023 | spend: sewerage_solid_waste | $3.95B | $5.83B | $1.88B (+48%) | `rule:current-operations` | M80 +$1.5B; M81 +$542.6M; E80 -$103.9M |
| 342 | Georgia | state | 2023→2024 | spend: government_administration | $1.47B | $3.35B | $1.88B (+127%) | `rule:current-operations` | E29 +$926.4M; M23 +$850.0M; E23 +$44.2M |
| 360 | Washington | state+local | 2019→2020 | spend: other | $6.35B | $8.12B | $1.77B (+28%) | `rule:current-operations` | E89 +$1.1B; E21 +$386.4M; G87 +$137.1M |
| 363 | Texas | state | 2016→2017 | spend: other | $5.87B | $4.11B | -$1.76B (-30%) | `rule:current-operations` | E89 -$927.8M; G85 -$609.2M; M89 -$153.0M |
| 366 | North Carolina | state | 2013→2014 | spend: other | $5.06B | $3.31B | -$1.75B (-35%) | `rule:current-operations` | E89 -$1.8B; M94 +$37.4M; M30 +$29.6M |
| 368 | Texas | state+local | 2021→2022 | spend: housing_community_development | $3.03B | $4.78B | $1.75B (+58%) | `rule:current-operations` | E50 +$1.7B; F50 +$90.1M; G50 -$57.6M |
| 373 | Arizona | state | 2016→2017 | spend: higher_education | $5.42B | $7.16B | $1.74B (+32%) | `rule:current-operations` | J19 +$1.6B; E18 +$96.4M; F16 +$28.2M |
| 377 | North Carolina | state | 2023→2024 | spend: other | $4.54B | $6.24B | $1.70B (+38%) | `rule:current-operations` | E89 +$1.1B; M30 +$298.0M; M01 +$294.7M |
| 379 | Texas | state | 2019→2020 | spend: other | $5.18B | $6.88B | $1.69B (+33%) | `rule:current-operations` | E89 +$1.7B; G85 -$351.8M; M89 +$213.4M |
| 385 | Arizona | state+local | 2016→2017 | spend: higher_education | $6.62B | $8.29B | $1.67B (+25%) | `rule:current-operations` | J19 +$1.6B; E18 +$51.3M; F16 +$28.2M |
| 386 | Wisconsin | state | 2015→2016 | spend: other | $6.52B | $4.86B | -$1.66B (-25%) | `rule:current-operations` | M30 -$1.3B; E21 -$175.0M; M94 -$140.5M |
| 387 | Minnesota | state | 2020→2021 | spend: other | $3.13B | $4.79B | $1.66B (+53%) | `rule:current-operations` | M89 +$937.2M; E21 +$291.3M; E89 +$154.4M |
| 402 | North Carolina | state | 2020→2021 | spend: other | $3.33B | $4.93B | $1.60B (+48%) | `rule:current-operations` | E89 +$715.4M; M89 +$702.2M; E22 +$116.0M |
| 405 | Ohio | state | 2020→2021 | spend: other | $3.58B | $5.17B | $1.60B (+45%) | `rule:current-operations` | M89 +$1.4B; E22 +$103.4M; M30 +$61.5M |
| 408 | North Carolina | state+local | 2013→2014 | spend: other | $5.47B | $3.88B | -$1.59B (-29%) | `rule:current-operations` | E89 -$1.7B; F01 +$93.3M; F89 -$27.2M |
| 418 | Arizona | state | 2014→2015 | spend: k12_education | $3.99B | $5.53B | $1.54B (+39%) | `rule:current-operations` | Q12 +$1.5B; G12 -$66K; F12 -$1K |
| 423 | Missouri | state+local | 2021→2022 | spend: hospitals | $4.15B | $5.68B | $1.53B (+37%) | `rule:current-operations` | E36 +$1.5B; F36 +$139.5M; G36 -$80.0M |
| 430 | Texas | state | 2017→2018 | spend: other | $4.11B | $5.59B | $1.48B (+36%) | `rule:current-operations` | E89 +$563.2M; G85 +$485.5M; M89 +$368.8M |
| 431 | Louisiana | state | 2020→2021 | spend: other | $3.02B | $4.51B | $1.48B (+49%) | `rule:current-operations` | M89 +$815.3M; S89 +$400.0M; E89 +$128.3M |
| 434 | New York City, NY | city | 2013→2014 | spend: higher_education | $1.20B | $2.68B | $1.48B (+123%) | `rule:current-operations` | E18 +$1.4B; F18 +$37.0M; L18 -$21.5M |
| 437 | Alabama | state | 2015→2016 | spend: other | $3.50B | $2.03B | -$1.47B (-42%) | `rule:current-operations` | E21 -$1.4B; E89 -$41.5M; M21 +$38.0M |
| 446 | South Carolina | state | 2016→2017 | spend: k12_education | $3.82B | $5.26B | $1.44B (+38%) | `rule:current-operations` | Q12 +$1.4B |
| 448 | Nevada | state+local | 2023→2024 | spend: k12_education | $5.68B | $7.11B | $1.43B (+25%) | `rule:current-operations` | E12 +$1.2B; F12 +$221.3M |
| 450 | Tennessee | state | 2020→2021 | spend: government_administration | $1.37B | $2.79B | $1.42B (+104%) | `rule:current-operations` | M23 +$1.4B; E23 +$55.4M; F31 -$25.3M |
| 454 | Colorado | state | 2021→2022 | spend: k12_education | $5.31B | $6.72B | $1.41B (+27%) | `rule:current-operations` | Q12 +$1.4B |
| 460 | Alabama | state+local | 2015→2016 | spend: other | $3.87B | $2.47B | -$1.40B (-36%) | `rule:current-operations` | E21 -$1.4B; F89 +$135.0M; E89 -$57.8M |
| 464 | Louisiana | state | 2014→2015 | spend: hospitals | $1.75B | $355.8M | -$1.39B (-80%) | `rule:current-operations` | E36 -$1.4B; G36 -$988K; F36 -$78K |
| 469 | Chicago, IL | city | 2022→2023 | spend: government_administration | $3.29B | $4.66B | $1.37B (+42%) | `rule:current-operations` | E23 +$1.5B; E31 -$162.2M; E29 -$2.5M |
| 470 | Washington | state | 2019→2020 | spend: other | $2.44B | $3.81B | $1.37B (+56%) | `rule:current-operations` | E89 +$620.2M; E21 +$386.4M; M89 +$309.0M |
| 471 | Missouri | state+local | 2020→2021 | spend: other | $3.87B | $5.23B | $1.37B (+35%) | `rule:current-operations` | E89 +$1.1B; F01 +$183.2M; F89 +$89.3M |
| 474 | Wisconsin | state+local | 2020→2021 | spend: other | $2.66B | $4.02B | $1.36B (+51%) | `rule:current-operations` | E89 +$1.1B; G89 +$154.5M; E22 +$74.2M |
| 476 | Hawaii | state+local | 2021→2022 | spend: higher_education | $1.35B | $2.71B | $1.36B (+101%) | `rule:current-operations` | E18 +$1.3B; J19 +$52.6M; G18 -$17.9M |
| 477 | Hawaii | state | 2021→2022 | spend: higher_education | $1.35B | $2.71B | $1.36B (+101%) | `rule:current-operations` | E18 +$1.3B; J19 +$52.6M; G18 -$17.9M |
| 479 | Washington | state | 2020→2021 | spend: other | $3.81B | $5.17B | $1.36B (+36%) | `rule:current-operations` | M89 +$1.6B; E89 -$473.6M; E21 +$136.9M |
| 480 | Arizona | state | 2014→2015 | spend: health | $2.05B | $691.7M | -$1.36B (-66%) | `rule:current-operations` | E32 -$1.3B; M32 -$9.7M; G32 -$4.5M |
| 481 | California | state | 2021→2022 | spend: sewerage_solid_waste | $2.59B | $3.95B | $1.36B (+52%) | `rule:current-operations` | M80 +$820.6M; E80 +$262.1M; E81 +$153.5M |
| 485 | Arizona | state+local | 2014→2015 | spend: health | $2.25B | $907.5M | -$1.34B (-60%) | `rule:current-operations` | E32 -$1.3B; G32 -$4.3M; F32 -$25K |
| 506 | California | state | 2018→2019 | spend: sewerage_solid_waste | $2.44B | $3.71B | $1.28B (+52%) | `rule:current-operations` | M80 +$1.3B; E80 -$14.5M; E81 +$11.3M |
| 509 | Alaska | state | 2022→2023 | spend: k12_education | $632.2M | $1.90B | $1.27B (+201%) | `rule:current-operations` | M12 +$1.2B; F12 +$44.6M; E12 +$24.8M |
| 510 | Colorado | state | 2021→2022 | spend: health | $1.18B | $2.44B | $1.27B (+108%) | `rule:current-operations` | E32 +$1.1B; F32 +$241.8M; G32 -$76.7M |
| 511 | Louisiana | state+local | 2014→2015 | spend: hospitals | $4.18B | $2.91B | -$1.26B (-30%) | `rule:current-operations` | E36 -$1.2B; F36 -$53.2M; G36 +$32.7M |
| 517 | New Jersey | state | 2016→2017 | spend: health | $3.00B | $1.75B | -$1.26B (-42%) | `rule:current-operations` | E32 -$1.2B; M32 -$96.9M; F32 +$59.0M |
| 521 | Colorado | state+local | 2021→2022 | spend: health | $1.56B | $2.80B | $1.25B (+80%) | `rule:current-operations` | E32 +$1.1B; F32 +$240.6M; G32 -$87.8M |
| 529 | Wisconsin | state | 2020→2021 | spend: other | $4.23B | $5.45B | $1.22B (+29%) | `rule:current-operations` | E89 +$876.6M; M89 +$323.7M; E22 +$74.2M |
| 535 | Tennessee | state | 2021→2022 | spend: other | $2.57B | $3.78B | $1.21B (+47%) | `rule:current-operations` | M30 +$1.5B; E89 -$347.3M; E21 +$72.1M |
| 537 | Indiana | state | 2020→2021 | spend: other | $1.64B | $2.85B | $1.21B (+73%) | `rule:current-operations` | E89 +$848.0M; M89 +$186.8M; E21 +$151.5M |
| 539 | Arizona | state | 2012→2013 | spend: higher_education | $4.02B | $5.22B | $1.20B (+30%) | `rule:current-operations` | J19 +$1.0B; E18 +$123.4M; F18 -$49.7M |
| 541 | Alaska | state | 2019→2020 | spend: k12_education | $500.9M | $1.70B | $1.20B (+239%) | `rule:current-operations` | M12 +$1.2B; G12 +$6.6M; E12 +$3.8M |
| 543 | New York City, NY | city | 2014→2015 | spend: higher_education | $2.68B | $1.48B | -$1.19B (-45%) | `rule:current-operations` | E18 -$1.1B; F18 -$51.4M; L18 +$21.8M |
| 547 | Alaska | state | 2018→2019 | spend: k12_education | $1.68B | $500.9M | -$1.18B (-70%) | `rule:current-operations` | M12 -$1.2B; E12 +$17.0M; G12 +$14.3M |
| 553 | South Carolina | state | 2023→2024 | spend: other | $4.04B | $5.19B | $1.15B (+29%) | `rule:current-operations` | M30 +$434.8M; M89 +$398.5M; E89 +$200.9M |
| 554 | North Carolina | state+local | 2015→2016 | spend: health | $3.85B | $5.00B | $1.15B (+30%) | `rule:current-operations` | E32 +$1.1B; F32 +$12.6M; G32 +$4.8M |
| 556 | New Jersey | state | 2013→2014 | spend: other | $4.42B | $5.57B | $1.15B (+26%) | `rule:current-operations` | E89 +$717.7M; M30 +$316.7M; E21 +$58.7M |
| 557 | Alaska | state+local | 2015→2016 | spend: other | $3.41B | $2.26B | -$1.15B (-34%) | `rule:current-operations` | E89 -$821.1M; F03 -$191.4M; E21 -$73.6M |
| 560 | Maryland | state+local | 2019→2020 | spend: health | $1.84B | $2.98B | $1.14B (+62%) | `rule:current-operations` | E32 +$1.1B; G32 +$46.3M; F32 +$10.6M |
| 564 | New Jersey | state+local | 2016→2017 | spend: health | $3.23B | $2.10B | -$1.13B (-35%) | `rule:current-operations` | E32 -$1.2B; F32 +$60.1M; G32 +$1.5M |
| 576 | North Carolina | state | 2013→2014 | spend: hospitals | $672.9M | $1.77B | $1.10B (+164%) | `rule:current-operations` | E36 +$1.0B; F36 +$38.1M; G36 +$23.4M |
| 577 | Indiana | state | 2023→2024 | spend: other | $2.75B | $3.85B | $1.10B (+40%) | `rule:current-operations` | M30 +$583.4M; E89 +$412.1M; M89 +$67.7M |
| 584 | California | state | 2019→2020 | spend: housing_community_development | $1.16B | $2.25B | $1.08B (+93%) | `rule:current-operations` | M50 +$1.1B; E50 -$13.5M |
| 586 | Washington | state+local | 2021→2022 | spend: housing_community_development | $1.78B | $2.85B | $1.08B (+61%) | `rule:current-operations` | E50 +$610.4M; F50 +$492.4M; G50 -$24.3M |
| 587 | Alaska | state | 2015→2016 | spend: other | $3.19B | $2.11B | -$1.08B (-34%) | `rule:current-operations` | E89 -$774.8M; F03 -$190.0M; E21 -$73.6M |
| 596 | South Carolina | state | 2016→2017 | spend: other | $3.43B | $2.37B | -$1.06B (-31%) | `rule:current-operations` | M30 -$1.1B; F87 +$66.6M; E89 -$50.8M |
| 601 | Colorado | state | 2023→2024 | spend: other | $2.73B | $3.79B | $1.06B (+39%) | `rule:current-operations` | E89 +$577.4M; E21 +$267.2M; M30 +$117.0M |
| 611 | Oregon | state | 2020→2021 | spend: other | $3.59B | $4.62B | $1.04B (+29%) | `rule:current-operations` | E89 +$451.4M; M89 +$230.9M; E21 +$221.1M |
| 622 | Nevada | state | 2021→2022 | spend: other | $2.40B | $3.40B | $997.5M (+42%) | `rule:current-operations` | E89 +$381.2M; M30 +$346.5M; M89 +$217.4M |
| 639 | California | state | 2020→2021 | spend: sewerage_solid_waste | $3.56B | $2.59B | -$965.3M (-27%) | `rule:current-operations` | E81 -$501.3M; M80 -$448.1M; M81 -$33.5M |
| 641 | Alaska | state | 2021→2022 | spend: k12_education | $1.59B | $632.2M | -$961.1M (-60%) | `rule:current-operations` | M12 -$1.0B; E12 +$67.8M; F12 +$55.7M |
| 644 | Kansas | state | 2022→2023 | spend: hospitals | $3.44B | $4.39B | $949.4M (+28%) | `rule:current-operations` | E36 +$825.7M; F36 +$123.7M |
| 646 | South Carolina | state | 2020→2021 | spend: other | $2.38B | $3.33B | $946.3M (+40%) | `rule:current-operations` | E89 +$701.4M; M30 +$105.6M; E21 +$87.0M |
| 662 | Illinois | state+local | 2018→2019 | spend: hospitals | $3.41B | $4.33B | $921.4M (+27%) | `rule:current-operations` | E36 +$857.4M; F36 +$57.2M; G36 +$6.8M |
| 664 | Florida | state+local | 2016→2017 | spend: natural_resources | $3.11B | $4.02B | $915.2M (+29%) | `rule:current-operations` | E59 +$594.6M; G59 +$265.1M; F59 +$55.5M |
| 671 | Hawaii | state+local | 2020→2021 | spend: other | $2.87B | $3.77B | $900.9M (+31%) | `rule:current-operations` | E89 +$897.7M; F87 -$48.4M; G01 +$28.8M |
| 681 | Nebraska | state | 2020→2021 | spend: other | $1.44B | $2.32B | $881.4M (+61%) | `rule:current-operations` | E89 +$567.3M; M89 +$268.3M; E22 +$22.8M |
| 682 | Alaska | state | 2018→2019 | spend: other | $2.08B | $1.20B | -$880.3M (-42%) | `rule:current-operations` | E89 -$800.2M; F01 +$70.7M; E01 -$64.9M |
| 686 | Kentucky | state+local | 2022→2023 | spend: hospitals | $3.22B | $4.09B | $870.2M (+27%) | `rule:current-operations` | E36 +$843.5M; F36 +$26.8M |
| 691 | Arizona | state | 2014→2015 | spend: other | $3.01B | $2.15B | -$856.0M (-28%) | `rule:current-operations` | M30 -$340.1M; E21 -$220.9M; E89 -$120.8M |
| 695 | West Virginia | state+local | 2021→2022 | spend: k12_education | $3.35B | $4.21B | $852.1M (+25%) | `rule:current-operations` | E12 +$849.2M; F12 +$148.6M; G12 -$145.7M |
| 696 | Oregon | state | 2013→2014 | spend: health | $1.72B | $871.0M | -$851.6M (-49%) | `rule:current-operations` | E32 -$859.4M; M32 +$7.6M; G32 +$207K |
| 697 | Massachusetts | state+local | 2013→2014 | spend: government_administration | $3.31B | $4.16B | $850.8M (+26%) | `rule:current-operations` | E23 +$665.7M; F31 +$151.3M; E25 -$75.5M |
| 698 | Kentucky | state | 2022→2023 | spend: hospitals | $2.87B | $3.72B | $849.7M (+30%) | `rule:current-operations` | E36 +$827.2M; F36 +$21.1M; M36 +$1.4M |
| 703 | Connecticut | state | 2020→2021 | spend: other | $2.49B | $3.33B | $841.9M (+34%) | `rule:current-operations` | M30 +$550.0M; M89 +$158.1M; E89 +$102.3M |
| 709 | Missouri | state | 2022→2023 | spend: other | $3.14B | $3.97B | $830.8M (+26%) | `rule:current-operations` | E89 +$557.2M; E21 +$215.2M; M30 +$47.4M |
| 713 | Texas | state | 2019→2020 | spend: health | $3.30B | $4.13B | $826.7M (+25%) | `rule:current-operations` | E32 +$866.2M; M32 -$41.3M; G32 +$1.6M |
| 719 | Tennessee | state+local | 2016→2017 | spend: health | $965.1M | $1.77B | $809.4M (+84%) | `rule:current-operations` | E32 +$810.5M; F32 -$9.5M; G32 +$8.4M |
| 721 | Alaska | state | 2016→2017 | spend: other | $2.11B | $1.31B | -$803.5M (-38%) | `rule:current-operations` | E89 -$659.4M; M89 -$186.9M; F01 +$67.4M |
| 722 | Oregon | state+local | 2013→2014 | spend: health | $2.25B | $1.45B | -$800.8M (-36%) | `rule:current-operations` | E32 -$820.1M; F32 +$20.1M; G32 -$795K |
| 724 | Los Angeles, CA | city | 2023→2024 | spend: housing_community_development | $1.03B | $1.83B | $798.8M (+77%) | `rule:current-operations` | E50 +$763.0M; F50 +$35.8M |
| 726 | Alaska | state+local | 2017→2018 | spend: other | $1.61B | $2.41B | $795.7M (+49%) | `rule:current-operations` | E89 +$729.7M; F89 -$31.7M; E22 +$31.2M |
| 727 | Philadelphia, PA | city | 2023→2024 | spend: health | $2.28B | $3.08B | $793.7M (+35%) | `rule:current-operations` | E32 +$795.8M; F32 -$2.1M |
| 729 | Tennessee | state | 2016→2017 | spend: health | $653.7M | $1.45B | $793.3M (+121%) | `rule:current-operations` | E32 +$783.4M; M32 +$6.0M; G32 +$3.3M |
| 731 | Arizona | state | 2014→2015 | spend: hospitals | $854.9M | $64.6M | -$790.3M (-92%) | `rule:current-operations` | E36 -$731.8M; F36 -$58.3M; G36 -$252K |
| 733 | Michigan | state | 2022→2023 | spend: government_administration | $2.22B | $3.01B | $788.5M (+36%) | `rule:current-operations` | M23 +$584.0M; E23 +$110.2M; M25 +$48.2M |
| 738 | Oklahoma | state | 2020→2021 | spend: other | $986.3M | $1.76B | $777.7M (+79%) | `rule:current-operations` | M89 +$419.4M; E89 +$266.1M; E22 +$52.7M |
| 739 | Maryland | state | 2020→2021 | spend: other | $2.58B | $3.35B | $777.7M (+30%) | `rule:current-operations` | E89 +$559.0M; E22 +$109.0M; M89 +$80.2M |
| 740 | Alaska | state | 2017→2018 | spend: other | $1.31B | $2.08B | $774.1M (+59%) | `rule:current-operations` | E89 +$749.4M; M89 -$58.3M; E22 +$31.2M |
| 741 | Missouri | state | 2022→2023 | spend: hospitals | $3.09B | $3.87B | $773.7M (+25%) | `rule:current-operations` | E36 +$677.0M; F36 +$96.7M |
| 743 | Arizona | state+local | 2014→2015 | spend: hospitals | $1.72B | $951.0M | -$767.2M (-45%) | `rule:current-operations` | E36 -$698.5M; F36 -$65.7M; G36 -$2.9M |
| 744 | District of Columbia | state+local | 2021→2022 | spend: other | $1.50B | $2.27B | $766.8M (+51%) | `rule:current-operations` | E89 +$679.0M; F89 +$69.4M; E66 +$20.4M |
| 749 | Alaska | state+local | 2018→2019 | spend: other | $2.41B | $1.65B | -$760.7M (-32%) | `rule:current-operations` | E89 -$752.8M; F01 +$66.7M; E01 -$65.8M |
| 750 | Florida | state | 2023→2024 | spend: natural_resources | $2.17B | $2.93B | $760.6M (+35%) | `rule:current-operations` | E59 +$384.2M; F59 +$292.0M; M59 +$84.5M |
| 755 | Colorado | state+local | 2021→2022 | spend: fire | $2.16B | $1.41B | -$751.6M (-35%) | `rule:current-operations` | E24 -$497.8M; G24 -$291.5M; F24 +$37.8M |
| 765 | Hawaii | state+local | 2017→2018 | spend: other | $2.03B | $2.77B | $738.5M (+36%) | `rule:current-operations` | E89 +$499.1M; G01 +$133.7M; F87 +$36.6M |
| 766 | Tennessee | state | 2020→2021 | spend: other | $1.83B | $2.57B | $736.7M (+40%) | `rule:current-operations` | E89 +$451.9M; M30 +$173.3M; E22 +$49.9M |
| 767 | West Virginia | state | 2020→2021 | spend: other | $1.11B | $1.85B | $735.8M (+66%) | `rule:current-operations` | M89 +$645.4M; E89 +$43.0M; G89 +$22.0M |
| 769 | Chicago, IL | city | 2021→2022 | spend: government_administration | $2.55B | $3.29B | $734.7M (+29%) | `rule:current-operations` | E23 +$700.1M; E29 +$17.3M; E31 +$16.6M |
| 771 | South Carolina | state+local | 2020→2021 | spend: other | $2.68B | $3.41B | $732.2M (+27%) | `rule:current-operations` | E89 +$675.3M; E21 +$87.0M; F01 -$61.8M |
| 772 | Colorado | state | 2020→2021 | spend: other | $2.20B | $2.93B | $731.2M (+33%) | `rule:current-operations` | M30 +$314.2M; M89 +$303.4M; M21 +$114.2M |
| 774 | Indianapolis, IN | city | 2014→2015 | REVENUE TOTAL | $2.60B | $3.33B | $727.6M (+28%) | `rule:unexplained` | A36 +$288.0M; C79 +$183.9M; C50 -$69.2M |
| 775 | Arizona | state | 2016→2017 | spend: other | $2.22B | $2.95B | $726.5M (+33%) | `rule:current-operations` | M30 +$570.8M; E22 +$112.7M; E89 +$60.8M |
| 778 | Nebraska | state+local | 2020→2021 | spend: other | $1.44B | $2.16B | $722.6M (+50%) | `rule:current-operations` | E89 +$648.6M; G89 +$98.6M; F89 -$31.7M |
| 783 | California | state | 2015→2016 | spend: sewerage_solid_waste | $2.15B | $2.87B | $715.0M (+33%) | `rule:current-operations` | M80 +$314.4M; E81 +$283.9M; E80 +$146.2M |
| 787 | Colorado | state+local | 2022→2023 | spend: fire | $1.41B | $2.11B | $705.0M (+50%) | `rule:current-operations` | E24 +$514.4M; F24 +$190.6M |
| 788 | Oregon | state+local | 2021→2022 | spend: health | $2.24B | $2.94B | $699.1M (+31%) | `rule:current-operations` | E32 +$701.8M; G32 -$8.6M; F32 +$5.9M |
| 790 | California | state | 2021→2022 | spend: parks_recreation | $1.26B | $1.95B | $698.2M (+56%) | `rule:current-operations` | E61 +$703.7M; F61 -$172.7M; M61 +$167.1M |
| 798 | New Mexico | state+local | 2020→2021 | spend: other | $1.43B | $2.12B | $691.2M (+48%) | `rule:current-operations` | E89 +$557.8M; G89 +$89.7M; E21 +$39.9M |
| 811 | Tennessee | state | 2022→2023 | spend: government_administration | $1.63B | $2.31B | $682.3M (+42%) | `rule:current-operations` | E31 +$501.2M; E23 +$90.9M; F31 +$53.8M |
| 814 | Illinois | state+local | 2020→2021 | spend: health | $2.26B | $2.93B | $675.3M (+30%) | `rule:current-operations` | E32 +$676.3M; G32 -$930K; F32 -$151K |
| 817 | Florida | state | 2022→2023 | spend: housing_community_development | $737.9M | $1.41B | $672.6M (+91%) | `rule:current-operations` | M50 +$743.9M; E50 -$71.3M; F50 -$1K |
| 818 | Hawaii | state | 2017→2018 | spend: other | $1.94B | $2.62B | $672.6M (+35%) | `rule:current-operations` | E89 +$451.8M; G01 +$133.7M; F87 +$36.6M |
| 820 | Kansas | state | 2020→2021 | spend: other | $647.7M | $1.32B | $671.8M (+104%) | `rule:current-operations` | M89 +$455.1M; E89 +$145.4M; E22 +$77.7M |
| 825 | Hawaii | state+local | 2013→2014 | spend: government_administration | $1.63B | $968.5M | -$663.9M (-41%) | `rule:current-operations` | E23 -$733.3M; E25 +$37.5M; F31 -$10.6M |
| 828 | Hawaii | state | 2013→2014 | spend: government_administration | $1.32B | $660.6M | -$661.2M (-50%) | `rule:current-operations` | E23 -$729.6M; E25 +$33.5M; E31 +$8.7M |
| 829 | Vermont | state+local | 2021→2022 | spend: k12_education | $1.90B | $2.56B | $657.4M (+35%) | `rule:current-operations` | E12 +$662.1M; G12 -$28.5M; F12 +$23.7M |
| 838 | Illinois | state+local | 2021→2022 | spend: housing_community_development | $2.57B | $3.22B | $649.3M (+25%) | `rule:current-operations` | E50 +$740.4M; G50 -$99.4M; F50 +$8.4M |
| 840 | Missouri | state | 2019→2020 | spend: other | $1.67B | $2.32B | $647.5M (+39%) | `rule:current-operations` | M89 +$538.1M; E89 +$49.9M; F89 +$12.9M |
| 842 | Alaska | state+local | 2016→2017 | spend: other | $2.26B | $1.61B | -$646.4M (-29%) | `rule:current-operations` | E89 -$676.3M; F01 +$63.5M; G89 +$33.3M |
| 843 | Atlanta, GA | city | 2023→2024 | SPENDING TOTAL | $1.55B | $2.19B | $643.8M (+42%) | `finding:atlanta-2024-interest` | I89 +$271.5M; E23 +$100.3M; E61 +$59.2M |
| 847 | Colorado | state | 2014→2015 | spend: health | $1.08B | $435.8M | -$642.8M (-60%) | `rule:current-operations` | E32 -$637.6M; M32 -$8.7M; G32 +$3.7M |
| 848 | District of Columbia | state+local | 2019→2020 | spend: other | $965.8M | $1.61B | $642.4M (+67%) | `rule:current-operations` | E89 +$627.6M; G89 +$21.7M; E22 -$5.3M |
| 851 | Michigan | state | 2017→2018 | spend: health | $1.81B | $2.45B | $635.5M (+35%) | `rule:current-operations` | M32 +$422.6M; E32 +$208.8M; F32 +$3.4M |
| 857 | Alabama | state | 2019→2020 | spend: other | $2.35B | $2.98B | $630.1M (+27%) | `rule:current-operations` | M89 +$270.4M; E89 +$251.5M; M21 +$62.8M |
| 861 | New Mexico | state | 2014→2015 | spend: other | $1.93B | $2.55B | $627.1M (+33%) | `rule:current-operations` | E89 +$469.1M; M30 +$126.1M; F89 +$19.5M |
| 862 | Massachusetts | state | 2022→2023 | spend: housing_community_development | $1.97B | $2.59B | $626.9M (+32%) | `rule:current-operations` | E50 +$331.7M; M50 +$296.4M; F50 -$1.2M |
| 864 | Colorado | state+local | 2014→2015 | spend: health | $1.37B | $741.2M | -$623.9M (-46%) | `rule:current-operations` | E32 -$626.6M; G32 +$2.9M; F32 -$231K |
| 867 | Alaska | state | 2013→2014 | spend: other | $2.41B | $3.03B | $620.5M (+26%) | `rule:current-operations` | E89 +$666.9M; M66 +$91.5M; M89 -$53.5M |
| 870 | Texas | state+local | 2017→2018 | spend: housing_community_development | $2.05B | $2.66B | $617.4M (+30%) | `rule:current-operations` | E50 +$488.1M; G50 +$93.6M; F50 +$35.7M |
| 871 | Nevada | state+local | 2021→2022 | spend: other | $1.88B | $2.50B | $613.4M (+33%) | `rule:current-operations` | E89 +$424.4M; F01 +$102.9M; E22 +$40.2M |
| 878 | Colorado | state+local | 2020→2021 | spend: health | $950.6M | $1.56B | $606.8M (+64%) | `rule:current-operations` | E32 +$520.3M; G32 +$74.0M; F32 +$12.6M |
| 880 | California | state | 2023→2024 | spend: parks_recreation | $1.67B | $1.06B | -$604.1M (-36%) | `rule:current-operations` | M61 -$533.6M; E61 -$58.0M; F61 -$12.6M |
| 883 | Wisconsin | state+local | 2023→2024 | spend: housing_community_development | $362.3M | $964.4M | $602.2M (+166%) | `rule:current-operations` | E50 +$554.9M; F50 +$47.3M |
| 884 | Louisiana | state+local | 2021→2022 | spend: police | $1.69B | $2.29B | $600.9M (+35%) | `rule:current-operations` | E62 +$547.2M; F62 +$87.5M; G62 -$33.8M |
| 886 | Illinois | state+local | 2017→2018 | spend: corrections | $2.11B | $2.71B | $594.9M (+28%) | `rule:current-operations` | E04 +$541.8M; E05 +$26.7M; F04 +$26.3M |
| 889 | Colorado | state+local | 2018→2019 | spend: fire | $1.03B | $1.61B | $589.4M (+57%) | `rule:current-operations` | E24 +$551.6M; G24 +$24.0M; F24 +$13.8M |
| 890 | Nashville, TN | city | 2023→2024 | rev: property_tax | $1.68B | $1.09B | -$588.9M (-35%) | `finding:nashville-2024-property-tax` | T01 -$588.9M |
| 891 | Vermont | state+local | 2020→2021 | spend: other | $408.6M | $997.3M | $588.6M (+144%) | `rule:current-operations` | E89 +$543.0M; E66 +$18.8M; E21 +$15.9M |
| 893 | Oregon | state+local | 2013→2014 | spend: hospitals | $1.83B | $2.42B | $586.9M (+32%) | `rule:current-operations` | E36 +$527.6M; G36 +$40.3M; F36 +$19.0M |
| 897 | Boston, MA | city | 2021→2022 | spend: other | $912.1M | $1.50B | $585.1M (+64%) | `rule:current-operations` | E89 +$420.8M; L89 +$337.5M; L91 -$95.5M |
| 898 | Oregon | state | 2013→2014 | spend: hospitals | $1.54B | $2.12B | $584.5M (+38%) | `rule:current-operations` | E36 +$513.1M; F36 +$38.0M; G36 +$33.4M |
| 906 | Illinois | state | 2017→2018 | spend: corrections | $1.38B | $1.96B | $577.1M (+42%) | `rule:current-operations` | E04 +$565.8M; F04 +$9.9M; G04 +$1.5M |
| 909 | Vermont | state | 2020→2021 | spend: other | $305.2M | $880.2M | $575.0M (+188%) | `rule:current-operations` | E89 +$536.5M; E66 +$18.7M; E21 +$15.9M |
| 911 | Illinois | state | 2020→2021 | spend: health | $1.45B | $2.02B | $573.0M (+40%) | `rule:current-operations` | E32 +$488.9M; M32 +$85.8M; G32 -$1.7M |
| 912 | Wisconsin | state+local | 2021→2022 | spend: health | $2.01B | $2.58B | $572.8M (+29%) | `rule:current-operations` | E32 +$561.3M; F32 +$14.3M; G32 -$2.8M |
| 913 | Colorado | state | 2020→2021 | spend: health | $603.7M | $1.18B | $572.8M (+95%) | `rule:current-operations` | E32 +$433.9M; M32 +$71.9M; G32 +$67.6M |
| 914 | Virginia | state+local | 2020→2021 | spend: housing_community_development | $996.8M | $1.57B | $572.2M (+57%) | `rule:current-operations` | E50 +$569.9M; F50 +$1.4M; G50 +$888K |
| 915 | Virginia | state | 2021→2022 | spend: government_administration | $2.17B | $2.74B | $570.4M (+26%) | `rule:current-operations` | M25 +$230.2M; E23 +$164.0M; M23 +$116.8M |
| 920 | Oklahoma | state+local | 2020→2021 | spend: other | $1.60B | $2.16B | $564.8M (+35%) | `rule:current-operations` | E89 +$360.2M; F89 +$130.9M; E22 +$52.7M |
| 923 | Pennsylvania | state | 2020→2021 | spend: police | $1.25B | $1.81B | $561.0M (+45%) | `rule:current-operations` | E62 +$568.8M; F62 -$21.2M; M62 +$7.2M |
| 926 | Massachusetts | state+local | 2014→2015 | spend: hospitals | $1.02B | $1.58B | $556.6M (+55%) | `rule:current-operations` | E36 +$480.0M; F36 +$61.2M; G36 +$15.4M |
| 929 | Maryland | state | 2020→2021 | spend: housing_community_development | $497.7M | $1.05B | $556.3M (+112%) | `rule:current-operations` | E50 +$548.7M; M50 +$7.5M; G50 +$105K |
| 932 | Mississippi | state | 2020→2021 | spend: other | $2.17B | $2.72B | $551.8M (+25%) | `rule:current-operations` | M89 +$359.7M; M30 +$128.0M; E89 +$103.1M |
| 941 | Michigan | state | 2017→2018 | spend: government_administration | $1.09B | $1.63B | $547.0M (+50%) | `rule:current-operations` | E23 +$380.5M; M25 +$141.8M; E25 +$47.2M |
| 950 | Colorado | state+local | 2023→2024 | spend: fire | $2.11B | $1.58B | -$539.3M (-25%) | `rule:current-operations` | E24 -$357.6M; F24 -$181.7M |
| 954 | Massachusetts | state+local | 2016→2017 | spend: corrections | $914.6M | $1.45B | $537.6M (+59%) | `rule:current-operations` | E04 +$371.0M; E05 +$147.9M; F04 +$11.7M |
| 955 | Georgia | state+local | 2021→2022 | spend: corrections | $2.12B | $2.66B | $537.3M (+25%) | `rule:current-operations` | E04 +$413.2M; E05 +$119.6M; G04 -$24.8M |
| 956 | Massachusetts | state | 2016→2017 | spend: corrections | $917.5M | $1.45B | $537.1M (+59%) | `rule:current-operations` | E04 +$371.0M; E05 +$147.9M; F04 +$11.7M |
| 957 | San Francisco, CA | city | 2014→2015 | spend: health | $993.2M | $1.53B | $535.6M (+54%) | `rule:current-operations` | E32 +$535.8M; F32 -$190K |
| 964 | Louisiana | state+local | 2012→2013 | spend: housing_community_development | $1.65B | $1.13B | -$520.8M (-32%) | `rule:current-operations` | E50 -$353.3M; F50 -$100.9M; G50 -$66.6M |
| 966 | Wisconsin | state | 2023→2024 | spend: housing_community_development | $45.0M | $564.6M | $519.7M (+1156%) | `rule:current-operations` | E50 +$519.5M; F50 +$183K |
| 970 | Minnesota | state+local | 2019→2020 | spend: health | $1.31B | $1.82B | $517.1M (+40%) | `rule:current-operations` | E32 +$512.2M; G32 +$9.1M; F32 -$4.3M |
| 973 | Philadelphia, PA | city | 2022→2023 | spend: other | $2.00B | $2.52B | $515.6M (+26%) | `rule:current-operations` | E89 +$288.7M; M89 +$264.5M; F01 -$32.2M |
| 977 | Kentucky | state | 2021→2022 | spend: government_administration | $1.12B | $1.63B | $513.4M (+46%) | `rule:current-operations` | E25 +$153.9M; E23 +$140.1M; E29 +$92.9M |
| 978 | Massachusetts | state | 2014→2015 | spend: hospitals | $247.0M | $760.1M | $513.1M (+208%) | `rule:current-operations` | E36 +$435.6M; F36 +$56.5M; G36 +$15.3M |
| 979 | Maryland | state+local | 2020→2021 | spend: housing_community_development | $1.84B | $2.35B | $512.5M (+28%) | `rule:current-operations` | E50 +$493.1M; F50 +$18.1M; G50 +$1.3M |
| 988 | San Francisco, CA | city | 2016→2017 | spend: health | $1.58B | $2.08B | $500.6M (+32%) | `rule:current-operations` | E32 +$328.6M; L32 +$163.7M; M32 +$14.1M |
| 998 | Wisconsin | state | 2020→2021 | spend: health | $712.1M | $1.21B | $495.4M (+70%) | `rule:current-operations` | E32 +$457.2M; M32 +$48.2M; F32 -$9.8M |
| 999 | Wisconsin | state+local | 2020→2021 | spend: health | $1.51B | $2.01B | $495.0M (+33%) | `rule:current-operations` | E32 +$507.2M; F32 -$14.6M; G32 +$2.4M |
| 1000 | Los Angeles, CA | city | 2018→2019 | spend: police | $1.88B | $2.37B | $491.6M (+26%) | `rule:current-operations` | E62 +$509.6M; G62 -$18.0M (imputed) |
| 1001 | Arizona | state | 2022→2023 | spend: government_administration | $920.4M | $1.41B | $489.8M (+53%) | `rule:current-operations` | M29 +$264.9M; E23 +$103.2M; E25 +$45.4M |
| 1003 | Alaska | state+local | 2020→2021 | spend: other | $1.56B | $2.05B | $486.7M (+31%) | `rule:current-operations` | E89 +$384.0M; G03 +$93.9M; F87 -$44.0M |
| 1004 | New York City, NY | city | 2021→2022 | spend: health | $1.65B | $2.13B | $486.5M (+30%) | `rule:current-operations` | E32 +$485.4M; F32 +$1.2M |
| 1007 | Georgia | state | 2021→2022 | spend: corrections | $1.25B | $1.73B | $483.3M (+39%) | `rule:current-operations` | E04 +$354.1M; E05 +$119.6M; F05 +$21.4M |
| 1009 | North Dakota | state | 2013→2014 | spend: other | $1.02B | $1.50B | $480.6M (+47%) | `rule:current-operations` | M30 +$392.1M; E89 +$86.4M; E03 -$13.1M |
| 1014 | Michigan | state | 2019→2020 | spend: government_administration | $1.76B | $1.29B | -$472.2M (-27%) | `rule:current-operations` | E23 -$433.7M; M25 -$21.8M; F29 -$19.1M |
| 1017 | Seattle, WA | city | 2014→2015 | SPENDING TOTAL | $1.86B | $2.33B | $470.8M (+25%) | `rule:current-operations` | F44 +$69.8M; E89 +$64.9M; E61 +$54.2M |
| 1022 | Massachusetts | state | 2013→2014 | spend: health | $852.6M | $1.32B | $469.7M (+55%) | `rule:current-operations` | E32 +$402.6M; M32 +$52.8M; G32 +$14.5M |
| 1034 | Missouri | state+local | 2018→2019 | spend: fire | $827.7M | $1.29B | $459.4M (+56%) | `rule:current-operations` | E24 +$383.0M; G24 +$61.7M; F24 +$14.7M |
| 1036 | New Mexico | state+local | 2014→2015 | spend: other | $947.8M | $1.40B | $455.8M (+48%) | `rule:current-operations` | E89 +$463.9M; E21 +$15.2M; G01 -$13.3M |
| 1037 | Utah | state+local | 2020→2021 | spend: health | $966.3M | $1.42B | $455.6M (+47%) | `rule:current-operations` | E32 +$365.9M; G32 +$78.4M; F32 +$11.2M |
| 1040 | Louisiana | state | 2012→2013 | spend: housing_community_development | $950.0M | $495.1M | -$454.9M (-48%) | `rule:current-operations` | E50 -$341.9M; F50 -$63.8M; G50 -$54.9M |
| 1046 | Kentucky | state+local | 2021→2022 | spend: government_administration | $1.73B | $2.18B | $450.5M (+26%) | `rule:current-operations` | E25 +$150.8M; E23 +$139.9M; E29 +$124.5M |
| 1047 | Virginia | state | 2021→2022 | spend: corrections | $1.69B | $2.14B | $449.7M (+27%) | `rule:current-operations` | M05 +$326.2M; E04 +$86.2M; E05 +$38.6M |
| 1049 | Rhode Island | state | 2020→2021 | spend: other | $589.5M | $1.04B | $448.1M (+76%) | `rule:current-operations` | E89 +$390.2M; M89 +$137.3M; M30 -$89.0M |
| 1051 | Georgia | state | 2021→2022 | spend: housing_community_development | $342.9M | $789.4M | $446.5M (+130%) | `rule:current-operations` | E50 +$334.5M; M50 +$108.9M; F50 +$3.1M |
| 1052 | Kentucky | state | 2021→2022 | spend: other | $1.55B | $1.99B | $446.0M (+29%) | `rule:current-operations` | M89 +$236.9M; M21 +$98.8M; E66 +$75.6M |
| 1054 | Georgia | state+local | 2021→2022 | spend: housing_community_development | $1.11B | $1.55B | $441.0M (+40%) | `rule:current-operations` | E50 +$427.3M; F50 +$37.9M; G50 -$24.1M |
| 1055 | Washington | state+local | 2017→2018 | spend: fire | $1.63B | $1.19B | -$440.1M (-27%) | `rule:current-operations` | E24 -$442.6M; F24 +$45.0M; G24 -$42.5M |
| 1056 | Indiana | state+local | 2020→2021 | spend: health | $1.06B | $1.50B | $439.4M (+41%) | `rule:current-operations` | E32 +$430.4M; G32 +$9.0M; F32 -$105K |
| 1058 | Virginia | state | 2012→2013 | spend: natural_resources | $685.8M | $248.9M | -$436.8M (-64%) | `rule:current-operations` | M59 -$426.7M; E59 -$10.5M; G59 +$1.1M |
| 1061 | Connecticut | state | 2020→2021 | spend: health | $1.07B | $1.50B | $434.0M (+41%) | `rule:current-operations` | E32 +$253.5M; M32 +$181.9M; G32 -$1.6M |
| 1063 | New Mexico | state | 2023→2024 | spend: government_administration | $1.16B | $1.59B | $429.5M (+37%) | `rule:current-operations` | E23 +$382.1M; E25 +$31.6M; F31 -$13.5M |
| 1071 | Illinois | state | 2016→2017 | spend: government_administration | $1.70B | $2.13B | $425.7M (+25%) | `rule:current-operations` | E23 +$401.6M; E25 +$28.5M; G31 -$16.7M |
| 1072 | New Orleans, LA | city | 2017→2018 | SPENDING TOTAL | $1.58B | $2.00B | $422.5M (+27%) | `rule:current-operations` | E25 +$95.6M; E04 +$83.6M; F89 +$51.2M |
| 1074 | Minnesota | state | 2016→2017 | spend: government_administration | $1.27B | $1.69B | $422.0M (+33%) | `rule:current-operations` | E23 +$457.9M; G31 -$104.8M; G23 +$26.7M |
| 1075 | Kentucky | state | 2020→2021 | spend: other | $1.12B | $1.55B | $421.2M (+37%) | `rule:current-operations` | M89 +$372.9M; E89 +$29.9M; E22 +$19.4M |
| 1076 | Massachusetts | state+local | 2013→2014 | spend: health | $929.2M | $1.35B | $420.8M (+45%) | `rule:current-operations` | E32 +$406.5M; G32 +$16.2M; F32 -$1.9M |
| 1077 | Virginia | state+local | 2012→2013 | spend: health | $1.65B | $2.07B | $419.4M (+25%) | `rule:current-operations` | E32 +$393.7M; G32 +$21.6M; F32 +$4.2M |
| 1079 | Oregon | state | 2021→2022 | spend: highways | $1.49B | $1.91B | $414.7M (+28%) | `rule:current-operations` | E44 +$339.1M; M44 +$130.9M; G44 -$30.0M |
| 1080 | Illinois | state | 2015→2016 | spend: corrections | $1.50B | $1.09B | -$414.6M (-28%) | `rule:current-operations` | E04 -$296.8M; E05 -$108.0M; G04 -$8.4M |
| 1084 | Massachusetts | state | 2013→2014 | spend: hospitals | $659.5M | $247.0M | -$412.5M (-63%) | `rule:current-operations` | E36 -$336.9M; F36 -$57.2M; G36 -$12.3M |
| 1085 | Massachusetts | state+local | 2013→2014 | spend: hospitals | $1.43B | $1.02B | -$412.4M (-29%) | `rule:current-operations` | E36 -$341.1M; F36 -$59.4M; G36 -$11.8M |
| 1086 | Virginia | state | 2016→2017 | spend: government_administration | $1.44B | $1.86B | $412.3M (+29%) | `rule:current-operations` | E23 +$369.7M; F31 +$17.8M; E29 +$8.8M |
| 1087 | New Hampshire | state+local | 2016→2017 | spend: government_administration | $578.3M | $989.4M | $411.1M (+71%) | `rule:current-operations` | E23 +$369.9M; E29 +$16.0M; G23 +$12.4M |
| 1088 | Oregon | state | 2020→2021 | spend: health | $1.20B | $1.61B | $410.6M (+34%) | `rule:current-operations` | E32 +$267.3M; M32 +$142.3M; G32 +$954K |
| 1090 | Florida | state | 2016→2017 | spend: natural_resources | $1.06B | $1.47B | $409.1M (+38%) | `rule:current-operations` | E59 +$353.2M; G59 +$37.1M; F59 +$19.5M |
| 1091 | New Orleans, LA | city | 2017→2018 | REVENUE TOTAL | $1.46B | $1.87B | $408.0M (+28%) | `rule:unexplained` | A89 +$113.8M; T01 +$99.0M; C89 +$75.4M |
| 1097 | Kentucky | state+local | 2019→2020 | spend: sewerage_solid_waste | $1.29B | $1.69B | $400.0M (+31%) | `rule:current-operations` | E80 +$344.8M; F80 +$224.5M; G80 -$180.6M |
| 1104 | Louisiana | state | 2021→2022 | spend: government_administration | $942.4M | $1.34B | $395.3M (+42%) | `rule:current-operations` | E23 +$422.9M; M23 -$27.8M; E25 +$15.0M |
| 1106 | Indiana | state+local | 2022→2023 | spend: housing_community_development | $1.10B | $1.49B | $394.4M (+36%) | `rule:current-operations` | E50 +$377.8M; F50 +$16.7M |
| 1108 | New Hampshire | state | 2019→2020 | spend: other | $460.9M | $854.3M | $393.4M (+85%) | `rule:current-operations` | E89 +$344.8M; M30 +$20.0M; M89 +$13.0M |
| 1111 | Rhode Island | state+local | 2020→2021 | spend: other | $841.5M | $1.23B | $389.6M (+46%) | `rule:current-operations` | E89 +$381.6M; F01 +$15.0M; E66 +$10.3M |
| 1114 | New Hampshire | state | 2016→2017 | spend: government_administration | $275.3M | $664.5M | $389.2M (+141%) | `rule:current-operations` | E23 +$358.2M; G23 +$12.6M; E25 +$10.0M |
| 1115 | New Hampshire | state+local | 2019→2020 | spend: other | $652.4M | $1.04B | $389.0M (+60%) | `rule:current-operations` | E89 +$344.0M; G89 +$20.7M; F01 +$20.3M |
| 1119 | San Francisco, CA | city | 2023→2024 | spend: sewerage_solid_waste | $865.5M | $1.25B | $386.0M (+45%) | `rule:current-operations` | E80 +$195.9M; F80 +$190.1M |
| 1120 | California | state | 2018→2019 | spend: parks_recreation | $759.8M | $1.15B | $386.0M (+51%) | `rule:current-operations` | M61 +$364.6M; E61 +$86.2M; F61 -$44.2M |
| 1125 | New Hampshire | state+local | 2016→2017 | spend: other | $1.03B | $648.6M | -$384.6M (-37%) | `rule:current-operations` | E89 -$331.2M; F89 -$40.3M; F01 -$9.6M |
| 1135 | Idaho | state | 2020→2021 | spend: other | $875.8M | $1.26B | $382.2M (+44%) | `rule:current-operations` | M89 +$268.6M; E89 +$63.8M; E21 +$49.6M |
| 1143 | Illinois | state | 2012→2013 | spend: sewerage_solid_waste | $397.7M | $20.7M | -$376.9M (-95%) | `rule:current-operations` | M80 -$376.5M; E81 -$1.1M; M81 +$709K |
| 1144 | California | state | 2013→2014 | spend: housing_community_development | $255.9M | $632.5M | $376.7M (+147%) | `rule:current-operations` | M50 +$317.4M; E50 +$59.2M; G50 +$75K |
| 1148 | Arizona | state | 2023→2024 | spend: government_administration | $1.41B | $1.79B | $375.5M (+27%) | `rule:current-operations` | M29 +$237.8M; M23 +$110.6M; E29 +$59.9M |
| 1156 | Indiana | state | 2020→2021 | spend: health | $720.8M | $1.09B | $370.6M (+51%) | `rule:current-operations` | E32 +$355.4M; M32 +$10.7M; G32 +$4.8M |
| 1163 | Alaska | state | 2023→2024 | spend: other | $1.44B | $1.80B | $363.7M (+25%) | `rule:current-operations` | M89 +$149.6M; F01 +$118.8M; F03 +$28.3M |
| 1164 | California | state | 2017→2018 | spend: housing_community_development | $688.5M | $1.05B | $363.3M (+53%) | `rule:current-operations` | M50 +$392.0M; E50 -$28.8M |
| 1165 | Louisiana | state | 2023→2024 | spend: government_administration | $1.10B | $1.47B | $363.2M (+33%) | `rule:current-operations` | E23 +$353.4M; E29 +$4.9M; M25 +$4.4M |
| 1166 | Louisville, KY | city | 2019→2020 | spend: sewerage_solid_waste | $386.4M | $749.3M | $362.9M (+94%) | `rule:current-operations` | E80 +$316.3M; F80 +$219.1M; G80 -$179.0M |
| 1171 | New Hampshire | state | 2016→2017 | spend: other | $784.3M | $426.1M | -$358.2M (-46%) | `rule:current-operations` | E89 -$325.4M; F89 -$15.6M; G89 -$10.7M |
| 1175 | Hawaii | state | 2013→2014 | spend: other | $1.39B | $1.75B | $354.7M (+25%) | `rule:current-operations` | E89 +$191.3M; E66 +$50.8M; G01 +$44.9M |
| 1181 | Nevada | state+local | 2020→2021 | spend: health | $507.1M | $858.8M | $351.8M (+69%) | `rule:current-operations` | E32 +$343.1M; G32 +$11.1M; F32 -$2.4M |
| 1184 | Arizona | state+local | 2020→2021 | spend: health | $1.10B | $1.45B | $349.1M (+32%) | `rule:current-operations` | E32 +$342.2M; G32 +$6.3M; F32 +$698K |
| 1186 | Los Angeles, CA | city | 2018→2019 | spend: government_administration | $456.2M | $803.3M | $347.1M (+76%) | `rule:current-operations` | E29 +$346.9M; E25 +$7.9M; E23 -$7.6M |
| 1187 | Massachusetts | state | 2016→2017 | spend: police | $918.5M | $571.9M | -$346.6M (-38%) | `rule:current-operations` | E62 -$322.7M; M62 -$12.4M; G62 -$11.8M |
| 1188 | Los Angeles, CA | city | 2023→2024 | spend: highways | $966.2M | $1.31B | $345.8M (+36%) | `rule:current-operations` | E44 +$235.5M; F44 +$110.3M |
| 1190 | Wyoming | state | 2021→2022 | spend: k12_education | $982.9M | $1.33B | $345.4M (+35%) | `rule:current-operations` | Q12 +$345.4M |
| 1193 | Virginia | state | 2020→2021 | spend: housing_community_development | $240.5M | $584.0M | $343.4M (+143%) | `rule:current-operations` | E50 +$305.3M; M50 +$38.3M; F50 -$180K |
| 1199 | Arizona | state | 2020→2021 | spend: health | $696.8M | $1.04B | $338.5M (+49%) | `rule:current-operations` | E32 +$341.4M; M32 -$7.4M; G32 +$4.6M |
| 1202 | Washington | state+local | 2018→2019 | spend: fire | $1.19B | $1.53B | $338.0M (+28%) | `rule:current-operations` | E24 +$274.9M; F24 +$63.4M; G24 -$316K |
| 1209 | Alaska | state | 2019→2020 | spend: other | $1.20B | $1.54B | $335.5M (+28%) | `rule:current-operations` | M89 +$333.3M; F01 -$75.7M; E89 +$74.8M |
| 1210 | Washington | state | 2022→2023 | spend: natural_resources | $1.04B | $1.37B | $335.1M (+32%) | `rule:current-operations` | E59 +$144.4M; M59 +$121.8M; F59 +$69.0M |
| 1211 | Delaware | state+local | 2022→2023 | spend: government_administration | $909.0M | $1.24B | $335.0M (+37%) | `rule:current-operations` | E23 +$261.4M; E29 +$45.0M; E25 +$24.4M |
| 1213 | Maine | state | 2020→2021 | spend: k12_education | $1.17B | $1.50B | $334.4M (+29%) | `rule:current-operations` | Q12 +$203.7M; M12 +$130.3M; E12 +$526K |
| 1215 | Massachusetts | state | 2023→2024 | spend: natural_resources | $365.6M | $697.9M | $332.2M (+91%) | `rule:current-operations` | E59 +$267.3M; M59 +$60.5M; F59 +$4.5M |
| 1217 | Delaware | state | 2022→2023 | spend: government_administration | $740.9M | $1.07B | $331.1M (+45%) | `rule:current-operations` | E23 +$257.0M; E29 +$32.9M; E25 +$24.5M |
| 1223 | South Dakota | state | 2020→2021 | spend: other | $446.3M | $775.7M | $329.4M (+74%) | `rule:current-operations` | M89 +$236.7M; E89 +$42.7M; F01 +$34.6M |
| 1225 | San Diego, CA | city | 2018→2019 | spend: government_administration | $228.8M | $557.6M | $328.7M (+144%) | `rule:current-operations` | E29 +$290.3M; E25 +$24.1M; E23 +$9.4M |
| 1226 | Maryland | state+local | 2022→2023 | spend: parks_recreation | $1.27B | $1.60B | $328.5M (+26%) | `rule:current-operations` | E61 +$264.4M; F61 +$64.1M |
| 1230 | Washington | state | 2016→2017 | spend: government_administration | $1.22B | $899.0M | -$325.4M (-27%) | `rule:current-operations` | E31 -$177.0M; E23 -$96.3M; G31 -$29.9M |
| 1232 | Missouri | state | 2021→2022 | spend: housing_community_development | $280.6M | $605.0M | $324.5M (+116%) | `rule:current-operations` | E50 +$311.8M; M50 +$12.6M; F50 +$23K |
| 1240 | Utah | state | 2020→2021 | spend: health | $530.0M | $851.6M | $321.5M (+61%) | `rule:current-operations` | M32 +$175.4M; E32 +$73.2M; G32 +$72.9M |
| 1244 | Missouri | state+local | 2021→2022 | spend: housing_community_development | $836.6M | $1.15B | $317.4M (+38%) | `rule:current-operations` | E50 +$314.8M; F50 +$5.5M; G50 -$2.9M |
| 1245 | Georgia | state+local | 2022→2023 | spend: parks_recreation | $1.03B | $1.35B | $317.2M (+31%) | `rule:current-operations` | E61 +$179.8M; F61 +$137.3M |
| 1255 | Memphis, TN | city | 2023→2024 | rev: state_aid | $169.7M | $479.6M | $309.8M (+183%) | `finding:memphis-2024-revenue` | C89 +$309.8M |
| 1260 | Florida | state | 2020→2021 | spend: housing_community_development | $455.6M | $764.8M | $309.2M (+68%) | `rule:current-operations` | M50 +$195.3M; E50 +$113.9M; G50 +$6K |
| 1261 | District of Columbia | state+local | 2016→2017 | spend: housing_community_development | $679.0M | $988.1M | $309.1M (+46%) | `rule:current-operations` | E50 +$299.8M; F50 +$11.2M; G50 -$1.8M |
| 1263 | Alaska | state+local | 2017→2018 | spend: government_administration | $930.1M | $1.24B | $307.3M (+33%) | `rule:current-operations` | E23 +$108.5M; E29 +$80.0M; E25 +$62.6M |
| 1265 | San Diego, CA | city | 2020→2021 | spend: housing_community_development | $389.3M | $694.5M | $305.2M (+78%) | `rule:current-operations` | E50 +$194.1M; F50 +$111.3M; G50 -$216K |
| 1271 | Los Angeles, CA | city | 2022→2023 | spend: housing_community_development | $732.2M | $1.03B | $302.6M (+41%) | `rule:current-operations` | E50 +$291.1M; F50 +$11.5M |
| 1273 | Los Angeles, CA | city | 2022→2023 | spend: government_administration | $1.17B | $1.47B | $301.9M (+26%) | `rule:current-operations` | E23 +$216.2M; E29 +$66.4M; E25 +$13.2M |
| 1279 | Alaska | state | 2017→2018 | spend: government_administration | $665.1M | $961.8M | $296.7M (+45%) | `rule:current-operations` | E23 +$109.4M; E29 +$69.1M; E25 +$65.0M |
| 1280 | Philadelphia, PA | city | 2018→2019 | spend: police | $677.7M | $974.2M | $296.5M (+44%) | `rule:current-operations` | E62 +$297.9M; G62 -$2.6M; F62 +$1.2M |
| 1289 | Arizona | state+local | 2022→2023 | spend: parks_recreation | $807.3M | $1.10B | $294.6M (+36%) | `rule:current-operations` | E61 +$246.9M; F61 +$47.6M |
| 1294 | Illinois | state | 2016→2017 | spend: corrections | $1.09B | $1.38B | $293.4M (+27%) | `rule:current-operations` | E04 +$326.9M; E05 -$31.3M; F04 -$4.9M |
| 1297 | Utah | state | 2021→2022 | spend: other | $912.8M | $1.21B | $292.6M (+32%) | `rule:current-operations` | E89 +$173.2M; M89 +$55.0M; M30 +$18.0M |
| 1298 | Rhode Island | state+local | 2021→2022 | spend: housing_community_development | $265.9M | $557.0M | $291.1M (+109%) | `rule:current-operations` | E50 +$289.0M; F50 +$8.5M; G50 -$6.4M |
| 1305 | Louisiana | state+local | 2021→2022 | spend: housing_community_development | $584.9M | $874.3M | $289.4M (+49%) | `rule:current-operations` | E50 +$267.4M; F50 +$36.9M; G50 -$14.9M |
| 1311 | San Diego, CA | city | 2020→2021 | spend: other | $447.4M | $734.9M | $287.5M (+64%) | `rule:current-operations` | E89 +$230.0M; G89 +$49.3M; F89 +$36.1M |
| 1313 | Washington | state | 2013→2014 | spend: government_administration | $854.3M | $1.14B | $286.5M (+34%) | `rule:current-operations` | E31 +$257.5M; M23 +$36.8M; G31 -$12.8M |
| 1316 | South Carolina | state+local | 2021→2022 | spend: housing_community_development | $563.7M | $849.2M | $285.5M (+51%) | `rule:current-operations` | E50 +$266.6M; F50 +$41.2M; G50 -$22.2M |
| 1318 | Indiana | state+local | 2012→2013 | spend: housing_community_development | $1.11B | $829.3M | -$283.6M (-25%) | `rule:current-operations` | E50 -$276.4M; F50 -$15.1M; G50 +$7.9M |
| 1319 | Tennessee | state+local | 2020→2021 | spend: housing_community_development | $855.5M | $1.14B | $283.0M (+33%) | `rule:current-operations` | E50 +$291.8M; F50 -$6.8M; G50 -$1.9M |
| 1321 | Virginia | state | 2012→2013 | spend: health | $1.06B | $1.34B | $281.9M (+27%) | `rule:current-operations` | E32 +$245.0M; M32 +$33.9M; G32 +$2.8M |
| 1326 | Detroit, MI | city | 2014→2015 | spend: sewerage_solid_waste | $640.7M | $361.3M | -$279.4M (-44%) | `rule:current-operations` | E80 -$319.9M; F80 +$24.1M; E81 +$15.2M |
| 1327 | Kentucky | state+local | 2020→2021 | spend: health | $807.6M | $1.09B | $278.6M (+34%) | `rule:current-operations` | E32 +$273.2M; G32 +$6.1M; F32 -$766K |
| 1328 | Rhode Island | state+local | 2020→2021 | spend: health | $420.0M | $697.6M | $277.6M (+66%) | `rule:current-operations` | E32 +$275.1M; G32 +$2.5M; F32 +$17K |
| 1330 | North Carolina | state+local | 2022→2023 | spend: natural_resources | $900.4M | $1.18B | $277.1M (+31%) | `rule:current-operations` | E59 +$201.6M; F59 +$75.5M |
| 1332 | Rhode Island | state | 2020→2021 | spend: health | $399.9M | $676.1M | $276.2M (+69%) | `rule:current-operations` | E32 +$273.2M; G32 +$3.0M; F32 +$17K |
| 1337 | Arkansas | state | 2019→2020 | spend: other | $840.3M | $1.11B | $274.5M (+33%) | `rule:current-operations` | M89 +$257.3M; E89 +$15.1M; E21 -$10.2M |
| 1339 | Detroit, MI | city | 2013→2014 | spend: sewerage_solid_waste | $367.7M | $640.7M | $273.1M (+74%) | `rule:current-operations` | E80 +$254.9M; F80 +$16.9M; E81 +$1.4M |
| 1340 | Fresno, CA | city | 2022→2023 | REVENUE TOTAL | $972.0M | $1.24B | $272.1M (+28%) | `rule:unexplained` | C89 +$102.8M; B89 +$70.1M; T99 +$45.7M |
| 1341 | Atlanta, GA | city | 2023→2024 | spend: interest_on_debt | $168.9M | $440.3M | $271.5M (+161%) | `finding:atlanta-2024-interest` | I89 +$271.5M |
| 1343 | Connecticut | state+local | 2020→2021 | spend: health | $1.04B | $1.31B | $270.7M (+26%) | `rule:current-operations` | E32 +$273.3M; G32 -$2.7M; F32 +$122K |
| 1344 | Minnesota | state+local | 2023→2024 | spend: natural_resources | $976.0M | $1.25B | $270.7M (+28%) | `rule:current-operations` | E59 +$191.7M; F59 +$79.1M |
| 1347 | Massachusetts | state+local | 2023→2024 | spend: natural_resources | $361.0M | $630.2M | $269.1M (+75%) | `rule:current-operations` | E59 +$264.5M; F59 +$4.6M |
| 1357 | Oregon | state | 2012→2013 | spend: natural_resources | $176.5M | $442.6M | $266.1M (+151%) | `rule:current-operations` | E59 +$252.1M; M59 +$5.4M; F59 +$4.9M |
| 1358 | Nebraska | state+local | 2017→2018 | spend: hospitals | $1.05B | $783.2M | -$265.6M (-25%) | `rule:current-operations` | E36 -$266.6M; F36 +$12.4M; G36 -$11.3M |
| 1361 | Fresno, CA | city | 2020→2021 | SPENDING TOTAL | $615.2M | $879.6M | $264.4M (+43%) | `rule:current-operations` | F44 +$42.1M; F01 +$39.2M; E89 +$30.8M |
| 1362 | Minnesota | state | 2012→2013 | spend: hospitals | $518.0M | $255.0M | -$263.0M (-51%) | `rule:current-operations` | E36 -$257.4M; G36 -$5.8M; F36 +$246K |
| 1366 | Tennessee | state | 2012→2013 | spend: health | $872.9M | $610.8M | -$262.2M (-30%) | `rule:current-operations` | E32 -$269.0M; M32 +$3.6M; G32 +$3.1M |
| 1368 | New York | state | 2020→2021 | spend: sewerage_solid_waste | $404.4M | $144.6M | -$259.8M (-64%) | `rule:current-operations` | M80 -$255.0M; M81 -$11.4M; E81 +$6.6M |
| 1370 | Wisconsin | state | 2015→2016 | spend: natural_resources | $780.9M | $521.9M | -$259.0M (-33%) | `rule:current-operations` | E59 -$216.5M; M59 -$34.1M; G59 -$9.6M |
| 1371 | Oregon | state+local | 2012→2013 | spend: natural_resources | $293.3M | $551.3M | $258.0M (+88%) | `rule:current-operations` | E59 +$250.1M; F59 +$12.4M; G59 -$4.5M |
| 1375 | Oregon | state | 2021→2022 | spend: natural_resources | $555.3M | $812.1M | $256.8M (+46%) | `rule:current-operations` | E59 +$242.3M; F59 +$12.3M; M59 +$8.6M |
| 1378 | Kansas | state+local | 2016→2017 | spend: health | $420.8M | $676.5M | $255.7M (+61%) | `rule:current-operations` | E32 +$253.8M; F32 +$1.6M; G32 +$270K |
| 1379 | Phoenix, AZ | city | 2018→2019 | spend: police | $457.5M | $712.6M | $255.1M (+56%) | `rule:current-operations` | E62 +$252.3M; G62 +$2.1M; F62 +$645K |
| 1380 | San Francisco, CA | city | 2023→2024 | spend: housing_community_development | $594.0M | $848.9M | $254.9M (+43%) | `rule:current-operations` | E50 +$252.1M; F50 +$2.9M |
| 1384 | Baltimore, MD | city | 2023→2024 | spend: sewerage_solid_waste | $631.0M | $884.6M | $253.7M (+40%) | `rule:current-operations` | E81 +$117.3M; F80 +$108.2M; E80 +$29.9M |
| 1386 | Rhode Island | state | 2021→2022 | spend: housing_community_development | $93.2M | $345.3M | $252.1M (+270%) | `rule:current-operations` | E50 +$252.1M; F50 +$9K; G50 -$8K |
| 1387 | Oklahoma | state | 2020→2021 | spend: government_administration | $769.9M | $1.02B | $251.5M (+33%) | `rule:current-operations` | E29 +$85.0M; G29 +$70.3M; E23 +$65.3M |
| 1388 | West Virginia | state | 2021→2022 | spend: government_administration | $651.9M | $903.4M | $251.5M (+39%) | `rule:current-operations` | E29 +$163.3M; E23 +$47.3M; E25 +$42.3M |
| 1394 | Kentucky | state | 2020→2021 | spend: health | $536.2M | $785.3M | $249.1M (+46%) | `rule:current-operations` | E32 +$213.8M; M32 +$28.7M; G32 +$7.3M |
| 1395 | San Francisco, CA | city | 2016→2017 | spend: hospitals | $947.9M | $1.20B | $248.9M (+26%) | `rule:current-operations` | E36 +$252.1M; G36 -$2.3M; F36 -$857K |
| 1400 | Sacramento, CA | city | 2017→2018 | SPENDING TOTAL | $781.6M | $1.03B | $247.6M (+32%) | `rule:current-operations` | E89 +$80.1M; M81 +$55.2M; E29 +$14.4M |
| 1403 | Mesa, AZ | city | 2023→2024 | SPENDING TOTAL | $869.3M | $1.12B | $246.3M (+28%) | `rule:current-operations` | E44 +$75.8M; E24 +$46.5M; E62 +$44.9M |
| 1406 | Iowa | state | 2019→2020 | spend: other | $816.4M | $1.06B | $245.8M (+30%) | `rule:current-operations` | M89 +$131.9M; E89 +$81.4M; M94 +$14.0M |
| 1407 | North Carolina | state | 2018→2019 | spend: natural_resources | $519.6M | $765.3M | $245.8M (+47%) | `rule:current-operations` | E59 +$227.1M; F59 +$18.4M; M59 +$6.2M |
| 1408 | Tennessee | state | 2023→2024 | spend: police | $345.2M | $590.9M | $245.6M (+71%) | `rule:current-operations` | E62 +$113.1M; M62 +$93.9M; F62 +$38.6M |
| 1409 | Alaska | state | 2018→2019 | spend: government_administration | $961.8M | $716.9M | -$244.9M (-25%) | `rule:current-operations` | E29 -$78.3M; E25 -$66.1M; E31 -$61.6M |
| 1411 | North Carolina | state | 2022→2023 | spend: natural_resources | $759.6M | $1.00B | $244.1M (+32%) | `rule:current-operations` | E59 +$202.8M; F59 +$46.5M; M59 -$5.3M |
| 1415 | Albuquerque, NM | city | 2020→2021 | SPENDING TOTAL | $921.0M | $1.16B | $242.6M (+26%) | `rule:current-operations` | G89 +$83.7M; E89 +$81.9M; E79 +$46.4M |
| 1419 | Oregon | state+local | 2020→2021 | spend: housing_community_development | $941.3M | $1.18B | $242.3M (+26%) | `rule:current-operations` | E50 +$274.5M; F50 -$26.3M; G50 -$6.0M |
| 1420 | Oklahoma | state | 2022→2023 | spend: natural_resources | $243.3M | $485.1M | $241.8M (+99%) | `rule:current-operations` | M59 +$219.3M; E59 +$25.3M; F59 -$2.9M |
| 1427 | Illinois | state | 2012→2013 | spend: hospitals | $720.4M | $959.4M | $239.0M (+33%) | `rule:current-operations` | E36 +$248.4M; G36 -$12.5M; F36 +$3.1M |
| 1433 | Philadelphia, PA | city | 2013→2014 | spend: housing_community_development | $180.3M | $416.8M | $236.4M (+131%) | `rule:current-operations` | E50 +$236.4M; G50 -$15K |
| 1435 | Virginia | state | 2016→2017 | spend: police | $435.1M | $670.5M | $235.4M (+54%) | `rule:current-operations` | M62 +$204.5M; E62 +$18.2M; F62 +$8.1M |
| 1438 | Indiana | state | 2012→2013 | spend: housing_community_development | $708.3M | $473.4M | -$234.9M (-33%) | `rule:current-operations` | E50 -$235.0M; M50 +$146K; G50 -$15K |
| 1439 | Kansas | state | 2014→2015 | spend: health | $349.1M | $115.2M | -$234.0M (-67%) | `rule:current-operations` | E32 -$225.1M; M32 -$6.2M; F32 -$2.2M |
| 1442 | Oregon | state+local | 2021→2022 | spend: natural_resources | $759.4M | $992.4M | $233.0M (+31%) | `rule:current-operations` | E59 +$286.0M; F59 -$37.2M; G59 -$15.8M |
| 1443 | Oregon | state | 2015→2016 | spend: health | $682.1M | $914.7M | $232.6M (+34%) | `rule:current-operations` | E32 +$227.5M; M32 +$6.2M; G32 -$1.1M |
| 1444 | Louisiana | state+local | 2020→2021 | spend: health | $830.1M | $1.06B | $232.2M (+28%) | `rule:current-operations` | E32 +$229.1M; F32 +$3.6M; G32 -$564K |
| 1446 | Kansas | state | 2016→2017 | spend: health | $190.6M | $422.1M | $231.4M (+121%) | `rule:current-operations` | E32 +$227.7M; M32 +$5.6M; G32 -$1.8M |
| 1450 | Detroit, MI | city | 2023→2024 | spend: other | $664.5M | $894.3M | $229.8M (+35%) | `rule:current-operations` | E89 +$139.3M; F89 +$80.8M; E66 +$3.7M |
| 1452 | Kansas | state+local | 2014→2015 | spend: health | $582.4M | $353.1M | -$229.3M (-39%) | `rule:current-operations` | E32 -$229.6M; G32 +$2.4M; F32 -$2.1M |
| 1455 | Baltimore, MD | city | 2013→2014 | spend: other | $703.5M | $474.5M | -$229.0M (-33%) | `rule:current-operations` | E89 -$258.5M; E66 +$16.2M; E52 +$8.2M |
| 1468 | Arizona | state+local | 2019→2020 | spend: hospitals | $757.9M | $983.5M | $225.6M (+30%) | `rule:current-operations` | E36 +$145.5M; F36 +$78.3M; G36 +$1.8M |
| 1473 | New Mexico | state | 2014→2015 | spend: health | $488.4M | $713.0M | $224.6M (+46%) | `rule:current-operations` | E32 +$220.5M; M32 +$4.2M; F32 -$492K |
| 1474 | Utah | state | 2020→2021 | spend: other | $688.4M | $912.8M | $224.4M (+33%) | `rule:current-operations` | E89 +$211.3M; M89 +$24.3M; M01 +$9.3M |
| 1476 | San Francisco, CA | city | 2021→2022 | spend: government_administration | $709.5M | $933.2M | $223.8M (+32%) | `rule:current-operations` | E23 +$106.5M; E29 +$86.6M; E25 +$28.4M |
| 1479 | Indiana | state | 2023→2024 | spend: health | $802.2M | $1.03B | $223.0M (+28%) | `rule:current-operations` | E32 +$142.8M; M32 +$77.0M; F32 +$3.3M |
| 1480 | Massachusetts | state | 2013→2014 | spend: police | $846.3M | $1.07B | $223.0M (+26%) | `rule:current-operations` | E62 +$244.6M; M62 -$29.9M; G62 +$10.5M |
| 1488 | New Jersey | state+local | 2021→2022 | spend: parks_recreation | $645.6M | $866.2M | $220.5M (+34%) | `rule:current-operations` | F61 +$121.3M; E61 +$119.1M; G61 -$19.9M |
| 1492 | Maine | state | 2016→2017 | spend: other | $820.4M | $600.1M | -$220.3M (-27%) | `rule:current-operations` | M21 -$192.8M; E89 -$55.3M; E21 +$16.5M |
| 1494 | New York | state | 2012→2013 | spend: sewerage_solid_waste | $249.9M | $468.6M | $218.7M (+88%) | `rule:current-operations` | M80 +$290.3M; F81 -$84.3M; M81 +$25.0M |
| 1497 | Massachusetts | state+local | 2014→2015 | spend: corrections | $695.2M | $913.6M | $218.4M (+31%) | `rule:current-operations` | E04 +$194.7M; F04 +$22.1M; G04 +$2.9M |
| 1498 | Detroit, MI | city | 2015→2016 | spend: other | $609.5M | $391.4M | -$218.1M (-36%) | `rule:current-operations` | E89 -$242.0M; E52 +$11.4M; F89 +$5.8M |
| 1503 | Alabama | state | 2022→2023 | spend: health | $685.7M | $902.3M | $216.6M (+32%) | `rule:current-operations` | M32 +$134.7M; E32 +$72.2M; F32 +$9.7M |
| 1504 | North Carolina | state+local | 2018→2019 | spend: natural_resources | $659.5M | $875.9M | $216.4M (+33%) | `rule:current-operations` | E59 +$249.8M; F59 -$27.7M; G59 -$5.6M |
| 1510 | Wyoming | state | 2021→2022 | spend: natural_resources | $393.7M | $177.6M | -$216.1M (-55%) | `rule:current-operations` | M59 -$246.1M; E59 +$23.8M; F59 +$7.4M |
| 1513 | Massachusetts | state | 2014→2015 | spend: corrections | $697.8M | $913.6M | $215.8M (+31%) | `rule:current-operations` | E04 +$194.7M; F04 +$22.1M; G04 +$2.9M |
| 1517 | New York | state | 2021→2022 | spend: sewerage_solid_waste | $144.6M | $358.9M | $214.3M (+148%) | `rule:current-operations` | M80 +$203.9M; M81 +$13.2M; E81 -$3.0M |
| 1518 | Michigan | state | 2020→2021 | spend: housing_community_development | $686.6M | $900.3M | $213.7M (+31%) | `rule:current-operations` | E50 +$232.2M; M50 -$18.4M; G50 +$1K |
| 1519 | New Mexico | state+local | 2014→2015 | spend: health | $554.7M | $768.3M | $213.6M (+38%) | `rule:current-operations` | E32 +$215.8M; F32 -$2.0M; G32 -$234K |
| 1525 | Colorado | state+local | 2018→2019 | spend: health | $743.2M | $955.2M | $212.1M (+29%) | `rule:current-operations` | E32 +$183.8M; F32 +$27.4M; G32 +$800K |
| 1526 | Florida | state | 2012→2013 | spend: housing_community_development | $542.1M | $330.4M | -$211.7M (-39%) | `rule:current-operations` | E50 -$124.4M; M50 -$84.4M; F50 -$2.8M |
| 1529 | Houston, TX | city | 2012→2013 | spend: government_administration | $529.3M | $318.7M | -$210.6M (-40%) | `rule:current-operations` | E31 -$145.0M; E29 -$33.6M; E23 -$28.3M |
| 1532 | Utah | state+local | 2021→2022 | spend: sewerage_solid_waste | $765.9M | $975.9M | $210.0M (+27%) | `rule:current-operations` | F80 +$153.4M; E80 +$61.1M; G80 -$59.4M |
| 1534 | San Francisco, CA | city | 2016→2017 | spend: government_administration | $329.0M | $538.7M | $209.7M (+64%) | `rule:current-operations` | E29 +$246.1M; F29 -$77.3M; E25 +$40.7M |
| 1543 | Baltimore, MD | city | 2020→2021 | spend: other | $599.4M | $806.1M | $206.8M (+34%) | `rule:current-operations` | E89 +$331.9M; F89 -$201.7M; E66 +$81.4M |
| 1546 | Maine | state | 2016→2017 | spend: k12_education | $824.9M | $1.03B | $206.3M (+25%) | `rule:current-operations` | Q12 +$130.1M; M12 +$79.7M; E12 -$3.9M |
| 1548 | District of Columbia | state+local | 2023→2024 | spend: sewerage_solid_waste | $565.8M | $771.9M | $206.1M (+36%) | `rule:current-operations` | E80 +$112.2M; F80 +$84.5M; E81 +$40.6M |
| 1550 | Maryland | state+local | 2018→2019 | spend: hospitals | $605.0M | $399.3M | -$205.7M (-34%) | `rule:current-operations` | E36 -$210.6M; G36 +$6.1M; F36 -$1.2M |
| 1553 | District of Columbia | state+local | 2016→2017 | spend: health | $455.6M | $659.4M | $203.9M (+45%) | `rule:current-operations` | E32 +$199.3M; F32 +$5.3M; G32 -$780K |
| 1558 | New Mexico | state+local | 2016→2017 | spend: health | $720.7M | $518.8M | -$201.9M (-28%) | `rule:current-operations` | E32 -$200.5M; F32 -$1.1M; G32 -$297K |
| 1561 | Baltimore, MD | city | 2022→2023 | spend: other | $559.3M | $760.2M | $200.9M (+36%) | `rule:current-operations` | E89 +$201.8M; E66 -$37.0M; F89 +$23.2M |
| 1564 | Mississippi | state | 2023→2024 | spend: health | $464.9M | $665.2M | $200.3M (+43%) | `rule:current-operations` | M32 +$205.6M; E32 -$9.4M; F32 +$4.1M |
| 1570 | Utah | state | 2023→2024 | spend: health | $575.4M | $773.9M | $198.5M (+34%) | `rule:current-operations` | E32 +$183.8M; F32 +$9.8M; M32 +$4.9M |
| 1579 | Louisiana | state | 2013→2014 | spend: housing_community_development | $495.1M | $298.7M | -$196.4M (-40%) | `rule:current-operations` | E50 -$171.9M; G50 -$15.7M; M50 -$7.9M |
| 1580 | Maryland | state | 2018→2019 | spend: hospitals | $546.4M | $350.8M | -$195.6M (-36%) | `rule:current-operations` | E36 -$202.0M; G36 +$6.6M; M36 -$165K |
| 1583 | Kansas | state | 2022→2023 | spend: government_administration | $737.9M | $931.6M | $193.6M (+26%) | `rule:current-operations` | E25 +$72.2M; E23 +$48.9M; E29 +$26.8M |
| 1587 | Idaho | state | 2015→2016 | spend: corrections | $455.6M | $263.0M | -$192.7M (-42%) | `rule:current-operations` | E04 -$156.3M; E05 -$34.6M; F04 -$4.5M |
| 1591 | Chicago, IL | city | 2020→2021 | spend: health | $172.8M | $364.6M | $191.8M (+111%) | `rule:current-operations` | E32 +$191.3M; F32 +$548K; G32 -$68K |
| 1593 | North Dakota | state+local | 2016→2017 | spend: natural_resources | $221.7M | $412.9M | $191.1M (+86%) | `rule:current-operations` | E59 +$122.6M; G59 +$43.3M; F59 +$25.3M |
| 1594 | Indiana | state | 2022→2023 | spend: housing_community_development | $582.3M | $773.3M | $191.0M (+33%) | `rule:current-operations` | E50 +$202.9M; M50 -$11.9M; F50 +$3K |
| 1609 | South Dakota | state+local | 2015→2016 | spend: higher_education | $735.2M | $923.0M | $187.8M (+26%) | `rule:current-operations` | F18 +$84.7M; E18 +$77.9M; E16 +$13.4M |
| 1611 | Detroit, MI | city | 2013→2014 | spend: police | $479.1M | $291.5M | -$187.6M (-39%) | `rule:current-operations` | E62 -$157.2M; F62 -$33.7M; G62 +$3.3M |
| 1613 | Wisconsin | state | 2015→2016 | spend: health | $736.6M | $550.0M | -$186.6M (-25%) | `rule:current-operations` | E32 -$258.4M; M32 +$77.6M; F32 -$5.8M |
| 1615 | Iowa | state+local | 2016→2017 | spend: natural_resources | $414.9M | $600.6M | $185.8M (+45%) | `rule:current-operations` | E59 +$154.9M; F59 +$27.6M; G59 +$3.2M |
| 1616 | South Carolina | state+local | 2023→2024 | spend: natural_resources | $420.5M | $605.9M | $185.4M (+44%) | `rule:current-operations` | E59 +$100.9M; F59 +$84.5M |
| 1617 | Baltimore, MD | city | 2022→2023 | spend: fire | $351.4M | $166.1M | -$185.3M (-53%) | `rule:current-operations` | E24 -$185.3M |
| 1619 | Wyoming | state | 2020→2021 | spend: natural_resources | $208.5M | $393.7M | $185.2M (+89%) | `rule:current-operations` | M59 +$170.5M; E59 +$17.1M; F59 -$2.4M |
| 1620 | Arizona | state+local | 2022→2023 | spend: natural_resources | $572.9M | $758.2M | $185.2M (+32%) | `rule:current-operations` | E59 +$113.4M; F59 +$71.8M |
| 1624 | California | state | 2012→2013 | spend: housing_community_development | $440.7M | $255.9M | -$184.8M (-42%) | `rule:current-operations` | M50 -$110.8M; E50 -$74.0M; G50 -$59K |
| 1625 | Idaho | state+local | 2015→2016 | spend: corrections | $546.7M | $362.9M | -$183.8M (-34%) | `rule:current-operations` | E04 -$151.4M; E05 -$34.7M; G04 +$2.4M |
| 1626 | South Carolina | state+local | 2021→2022 | spend: parks_recreation | $674.3M | $857.7M | $183.4M (+27%) | `rule:current-operations` | E61 +$217.4M; G61 -$34.0M; F61 +$6K |
| 1628 | Mississippi | state | 2020→2021 | spend: health | $477.8M | $661.0M | $183.2M (+38%) | `rule:current-operations` | E32 +$175.1M; M32 +$16.1M; G32 -$9.9M |
| 1634 | New Hampshire | state | 2022→2023 | spend: highways | $492.6M | $674.0M | $181.5M (+37%) | `rule:current-operations` | F44 +$71.8M; M44 +$69.9M; E44 +$16.6M |
| 1635 | Wyoming | state+local | 2016→2017 | spend: health | $424.4M | $605.9M | $181.4M (+43%) | `rule:current-operations` | E32 +$186.4M; G32 -$3.4M; F32 -$1.6M |
| 1638 | Wyoming | state | 2016→2017 | spend: health | $372.1M | $552.6M | $180.5M (+49%) | `rule:current-operations` | E32 +$180.4M; M32 +$220K; G32 -$172K |
| 1647 | Tennessee | state | 2023→2024 | spend: natural_resources | $704.8M | $883.5M | $178.8M (+25%) | `rule:current-operations` | M59 +$102.8M; E59 +$74.6M; F59 +$1.4M |
| 1648 | South Dakota | state+local | 2020→2021 | spend: government_administration | $441.4M | $620.0M | $178.6M (+40%) | `rule:current-operations` | E23 +$169.9M; E31 +$5.3M; E29 +$4.2M |
| 1650 | Wichita, KS | city | 2022→2023 | SPENDING TOTAL | $446.2M | $624.0M | $177.7M (+40%) | `rule:unexplained` | F89 +$59.6M; E32 +$37.1M; F50 -$31.8M |
| 1652 | Alaska | state+local | 2017→2018 | spend: natural_resources | $369.2M | $546.2M | $176.9M (+48%) | `rule:current-operations` | E59 +$146.0M; G59 +$31.3M; F59 -$422K |
| 1654 | San Francisco, CA | city | 2013→2014 | spend: housing_community_development | $343.6M | $166.8M | -$176.7M (-51%) | `rule:current-operations` | E50 -$186.8M; F50 +$9.9M; G50 +$146K |
| 1656 | Chicago, IL | city | 2014→2015 | spend: housing_community_development | $406.1M | $229.8M | -$176.3M (-43%) | `rule:current-operations` | E50 -$170.0M; F50 -$6.3M; G50 -$6K |
| 1659 | Utah | state+local | 2016→2017 | spend: health | $570.9M | $746.4M | $175.5M (+31%) | `rule:current-operations` | E32 +$164.3M; F32 +$7.6M; G32 +$3.7M |
| 1661 | Wyoming | state | 2018→2019 | spend: health | $548.3M | $373.0M | -$175.3M (-32%) | `rule:current-operations` | E32 -$175.6M; M32 +$280K; F32 +$22K |
| 1662 | New Mexico | state | 2016→2017 | spend: health | $669.3M | $494.3M | -$175.0M (-26%) | `rule:current-operations` | E32 -$211.6M; M32 +$36.7M; G32 -$79K |
| 1666 | Detroit, MI | city | 2020→2021 | spend: other | $327.8M | $501.3M | $173.5M (+53%) | `rule:current-operations` | E89 +$145.2M; F89 +$41.0M; E52 -$8.1M |
| 1671 | Utah | state+local | 2021→2022 | spend: parks_recreation | $675.1M | $847.5M | $172.4M (+26%) | `rule:current-operations` | E61 +$132.8M; F61 +$85.0M; G61 -$45.5M |
| 1676 | West Virginia | state+local | 2019→2020 | spend: hospitals | $366.4M | $537.8M | $171.4M (+47%) | `rule:current-operations` | E36 +$168.8M; G36 +$2.3M; F36 +$369K |
| 1681 | Arizona | state | 2013→2014 | spend: hospitals | $683.8M | $854.9M | $171.1M (+25%) | `rule:current-operations` | E36 +$172.8M; G36 -$3.5M; F36 +$1.8M |
| 1684 | Baltimore, MD | city | 2015→2016 | spend: other | $423.7M | $252.9M | -$170.8M (-40%) | `rule:current-operations` | E89 -$160.1M; E52 -$12.6M; F60 +$1.2M |
| 1685 | San Diego, CA | city | 2022→2023 | spend: parks_recreation | $389.2M | $559.8M | $170.6M (+44%) | `rule:current-operations` | E61 +$95.9M; F61 +$74.7M |
| 1695 | New Jersey | state | 2021→2022 | spend: parks_recreation | $161.4M | $331.0M | $169.6M (+105%) | `rule:current-operations` | E61 +$99.8M; F61 +$86.8M; G61 -$15.9M |
| 1698 | Virginia | state | 2023→2024 | spend: natural_resources | $587.4M | $756.4M | $169.0M (+29%) | `rule:current-operations` | E59 +$140.5M; M59 +$50.6M; F59 -$22.2M |
| 1699 | New Mexico | state+local | 2014→2015 | spend: corrections | $588.5M | $757.3M | $168.8M (+29%) | `rule:current-operations` | E05 +$99.3M; E04 +$71.9M; F04 -$1.4M |
| 1703 | New Mexico | state | 2014→2015 | spend: corrections | $377.2M | $545.4M | $168.2M (+45%) | `rule:current-operations` | E05 +$98.2M; E04 +$70.6M; M05 -$3.4M |
| 1707 | South Carolina | state | 2023→2024 | spend: natural_resources | $388.4M | $556.2M | $167.8M (+43%) | `rule:current-operations` | E59 +$93.2M; F59 +$75.2M; M59 -$586K |
| 1708 | New York | state | 2014→2015 | spend: sewerage_solid_waste | $501.3M | $333.7M | -$167.6M (-33%) | `rule:current-operations` | M80 -$163.3M; M81 -$3.7M; E81 -$328K |
| 1712 | Nebraska | state | 2022→2023 | spend: natural_resources | $214.2M | $381.5M | $167.3M (+78%) | `rule:current-operations` | E59 +$139.1M; M59 +$16.0M; F59 +$12.2M |
| 1718 | South Dakota | state | 2020→2021 | spend: government_administration | $248.0M | $414.6M | $166.6M (+67%) | `rule:current-operations` | E23 +$168.3M; F31 -$1.6M; E25 -$901K |
| 1719 | Utah | state+local | 2012→2013 | spend: parks_recreation | $644.2M | $478.5M | -$165.7M (-26%) | `rule:current-operations` | E61 -$133.2M; F61 -$25.6M; G61 -$6.9M |
| 1721 | New York | state+local | 2018→2019 | spend: natural_resources | $544.5M | $710.0M | $165.5M (+30%) | `rule:current-operations` | E59 +$100.6M; G59 +$35.4M; F59 +$29.4M |
| 1722 | Wyoming | state+local | 2018→2019 | spend: health | $590.7M | $425.3M | -$165.4M (-28%) | `rule:current-operations` | E32 -$166.6M; G32 +$798K; F32 +$424K |
| 1726 | Philadelphia, PA | city | 2022→2023 | spend: housing_community_development | $479.9M | $645.0M | $165.1M (+34%) | `rule:current-operations` | E50 +$165.1M |
| 1728 | Alabama | state+local | 2022→2023 | spend: parks_recreation | $472.2M | $636.5M | $164.3M (+35%) | `rule:current-operations` | E61 +$94.2M; F61 +$70.1M |
| 1733 | Honolulu, HI | city | 2020→2021 | spend: government_administration | $208.9M | $372.5M | $163.7M (+78%) | `rule:current-operations` | E29 +$190.8M; F29 -$25.2M; G23 -$7.2M |
| 1737 | Arizona | state | 2021→2022 | spend: police | $335.4M | $498.7M | $163.3M (+49%) | `rule:current-operations` | E62 +$140.0M; F62 +$44.5M; G62 -$26.2M |
| 1739 | North Dakota | state+local | 2016→2017 | spend: parks_recreation | $241.9M | $404.5M | $162.6M (+67%) | `rule:current-operations` | E61 +$88.5M; F61 +$61.0M; G61 +$13.1M |
| 1746 | Iowa | state+local | 2012→2013 | spend: health | $567.3M | $406.1M | -$161.2M (-28%) | `rule:current-operations` | E32 -$160.4M; G32 -$887K; F32 +$71K |
| 1748 | Florida | state | 2015→2016 | spend: housing_community_development | $586.0M | $425.1M | -$160.9M (-27%) | `rule:current-operations` | E50 -$122.8M; M50 -$38.1M; G50 +$1K |
| 1758 | New York | state | 2023→2024 | spend: sewerage_solid_waste | $510.6M | $670.4M | $159.8M (+31%) | `rule:current-operations` | M80 +$155.9M; E81 +$6.1M; E80 -$4.0M |
| 1760 | Alaska | state | 2017→2018 | spend: natural_resources | $405.1M | $564.5M | $159.4M (+39%) | `rule:current-operations` | E59 +$147.3M; G59 +$31.0M; M59 -$19.6M |
| 1764 | Florida | state | 2014→2015 | spend: housing_community_development | $427.5M | $586.0M | $158.5M (+37%) | `rule:current-operations` | E50 +$155.3M; M50 +$3.3M; G50 -$2K |
| 1766 | Illinois | state+local | 2020→2021 | spend: natural_resources | $577.0M | $735.0M | $158.0M (+27%) | `rule:current-operations` | E59 +$147.2M; G59 +$14.2M; F59 -$3.5M |
| 1772 | North Dakota | state+local | 2020→2021 | spend: health | $216.9M | $372.9M | $155.9M (+72%) | `rule:current-operations` | E32 +$147.8M; G32 +$7.0M; F32 +$1.2M |
| 1777 | Kentucky | state | 2021→2022 | spend: corrections | $590.1M | $745.0M | $154.9M (+26%) | `rule:current-operations` | E04 +$121.0M; E05 +$18.2M; M04 +$12.7M |
| 1779 | Kansas | state | 2020→2021 | spend: health | $459.3M | $613.7M | $154.4M (+34%) | `rule:current-operations` | E32 +$140.0M; M32 +$9.7M; G32 +$4.8M |
| 1781 | Hawaii | state | 2020→2021 | spend: highways | $533.4M | $687.4M | $154.0M (+29%) | `rule:current-operations` | E44 +$142.7M; M44 +$20.7M; F44 -$18.5M |
| 1782 | New York | state+local | 2023→2024 | spend: natural_resources | $613.7M | $767.6M | $153.9M (+25%) | `rule:current-operations` | E59 +$94.6M; F59 +$59.3M |
| 1785 | Oklahoma | state+local | 2015→2016 | spend: natural_resources | $318.8M | $165.8M | -$153.0M (-48%) | `rule:current-operations` | E59 -$142.4M; G59 -$8.1M; F59 -$2.5M |
| 1788 | New York | state | 2022→2023 | spend: sewerage_solid_waste | $358.9M | $510.6M | $151.7M (+42%) | `rule:current-operations` | M80 +$154.1M; M81 -$6.0M; E80 +$4.0M |
| 1790 | Jacksonville, FL | city | 2018→2019 | spend: other | $364.5M | $516.0M | $151.4M (+42%) | `rule:current-operations` | E89 +$83.1M; F89 +$37.1M; F01 +$16.8M |
| 1792 | Connecticut | state | 2013→2014 | spend: housing_community_development | $133.9M | $284.2M | $150.3M (+112%) | `rule:current-operations` | M50 +$139.1M; E50 +$11.2M; G50 +$11K |
| 1794 | Virginia | state | 2014→2015 | spend: police | $575.7M | $426.1M | -$149.7M (-26%) | `rule:current-operations` | M62 -$172.7M; E62 +$34.1M; G62 -$10.8M |
| 1796 | Nashville, TN | city | 2020→2021 | spend: housing_community_development | $0K | $149.5M | $149.5M (new) | `rule:current-operations` | E50 +$149.5M |
| 1797 | Honolulu, HI | city | 2023→2024 | spend: other | $418.8M | $568.3M | $149.5M (+36%) | `rule:current-operations` | E89 +$186.8M; F89 -$35.3M; L89 -$3.2M |
| 1804 | Louisiana | state | 2014→2015 | spend: housing_community_development | $298.7M | $149.9M | -$148.8M (-50%) | `rule:current-operations` | E50 -$146.9M; F50 -$856K; G50 -$760K |
| 1805 | Nashville, TN | city | 2023→2024 | spend: government_administration | $280.5M | $429.0M | $148.6M (+53%) | `rule:current-operations` | E29 +$81.4M; F29 +$31.5M; E25 +$13.2M |
| 1806 | Colorado | state | 2023→2024 | spend: housing_community_development | $274.1M | $422.5M | $148.4M (+54%) | `rule:current-operations` | E50 +$174.8M; M50 -$26.4M |
| 1808 | Iowa | state+local | 2020→2021 | spend: housing_community_development | $279.7M | $427.9M | $148.2M (+53%) | `rule:current-operations` | E50 +$146.2M; G50 +$6.9M; F50 -$4.9M |
| 1810 | Nebraska | state+local | 2022→2023 | spend: natural_resources | $318.7M | $466.8M | $148.1M (+46%) | `rule:current-operations` | E59 +$143.0M; F59 +$5.0M |
| 1812 | Colorado | state | 2023→2024 | spend: natural_resources | $520.9M | $668.8M | $147.9M (+28%) | `rule:current-operations` | E59 +$79.9M; M59 +$40.1M; F59 +$27.9M |
| 1819 | San Francisco, CA | city | 2019→2020 | spend: housing_community_development | $413.6M | $560.9M | $147.3M (+36%) | `rule:current-operations` | E50 +$148.9M; M50 -$1.7M |
| 1820 | District of Columbia | state+local | 2017→2018 | spend: highways | $454.3M | $601.1M | $146.8M (+32%) | `rule:current-operations` | E44 +$87.2M; F44 +$62.3M; G44 -$2.7M |
| 1823 | Oklahoma | state | 2015→2016 | spend: natural_resources | $302.8M | $156.0M | -$146.8M (-48%) | `rule:current-operations` | E59 -$140.1M; G59 -$8.2M; M59 +$3.3M |
| 1824 | Tennessee | state | 2023→2024 | spend: hospitals | $573.4M | $720.1M | $146.8M (+26%) | `rule:current-operations` | E36 +$142.6M; M36 +$4.2M; F36 -$72K |
| 1825 | New Hampshire | state+local | 2021→2022 | spend: housing_community_development | $296.7M | $443.4M | $146.8M (+49%) | `rule:current-operations` | E50 +$149.3M; G50 -$6.3M; F50 +$3.8M |
| 1826 | Seattle, WA | city | 2015→2016 | spend: other | $356.4M | $503.0M | $146.6M (+41%) | `rule:current-operations` | E89 +$112.2M; F89 +$31.4M; E66 +$5.2M |
| 1830 | New York | state | 2018→2019 | spend: natural_resources | $564.6M | $710.6M | $146.0M (+26%) | `rule:current-operations` | M59 +$56.6M; E59 +$31.8M; F59 +$29.2M |
| 1832 | Rhode Island | state | 2019→2020 | spend: health | $254.0M | $399.9M | $145.9M (+57%) | `rule:current-operations` | E32 +$144.5M; G32 +$1.3M; F32 +$93K |
| 1843 | Ohio | state | 2021→2022 | spend: sewerage_solid_waste | $107.8M | $253.0M | $145.3M (+135%) | `rule:current-operations` | M80 +$141.3M; E81 +$4.0M; G81 -$64K |
| 1849 | Rhode Island | state+local | 2019→2020 | spend: health | $275.4M | $420.0M | $144.6M (+52%) | `rule:current-operations` | E32 +$143.1M; G32 +$1.3M; F32 +$93K |
| 1850 | Phoenix, AZ | city | 2023→2024 | spend: parks_recreation | $160.7M | $305.1M | $144.4M (+90%) | `rule:current-operations` | E61 +$113.3M; F61 +$31.1M |
| 1856 | Atlanta, GA | city | 2022→2023 | spend: other | $475.2M | $618.9M | $143.7M (+30%) | `rule:current-operations` | E01 +$70.7M; E89 +$69.2M; F89 +$6.3M |
| 1860 | Alaska | state+local | 2018→2019 | spend: natural_resources | $546.2M | $403.5M | -$142.7M (-26%) | `rule:current-operations` | E59 -$123.6M; G59 -$14.1M; F59 -$5.0M |
| 1870 | San Jose, CA | city | 2020→2021 | spend: housing_community_development | $43.2M | $184.4M | $141.1M (+327%) | `rule:current-operations` | E50 +$86.7M; F50 +$54.5M |
| 1871 | Pennsylvania | state | 2019→2020 | spend: parks_recreation | $354.8M | $495.7M | $140.9M (+40%) | `rule:current-operations` | E61 +$83.4M; F61 +$36.4M; G61 +$18.7M |
| 1873 | Louisiana | state | 2021→2022 | spend: police | $395.0M | $535.5M | $140.5M (+36%) | `rule:current-operations` | E62 +$127.1M; M62 +$15.3M; G62 -$9.0M |
| 1875 | Pennsylvania | state | 2022→2023 | spend: housing_community_development | $324.4M | $464.7M | $140.4M (+43%) | `rule:current-operations` | M50 +$99.2M; E50 +$41.4M; F50 -$229K |
| 1876 | Las Vegas, NV | city | 2021→2022 | spend: other | $119.7M | $259.7M | $140.0M (+117%) | `rule:current-operations` | M89 +$124.5M; E89 +$10.2M; F89 +$1.8M |
| 1878 | Iowa | state | 2016→2017 | spend: natural_resources | $292.5M | $432.1M | $139.7M (+48%) | `rule:current-operations` | E59 +$145.6M; G59 -$3.1M; F59 -$1.7M |
| 1894 | Vermont | state+local | 2021→2022 | spend: government_administration | $379.8M | $517.3M | $137.5M (+36%) | `rule:current-operations` | E23 +$93.8M; E31 +$17.9M; E29 +$14.7M |
| 1895 | Indiana | state | 2023→2024 | spend: police | $401.6M | $539.1M | $137.5M (+34%) | `rule:current-operations` | E62 +$77.3M; F62 +$56.4M; M62 +$3.8M |
| 1902 | Georgia | state | 2021→2022 | spend: police | $519.4M | $656.4M | $137.1M (+26%) | `rule:current-operations` | E62 +$93.4M; F62 +$68.8M; G62 -$25.6M |
| 1903 | Oklahoma | state+local | 2018→2019 | spend: housing_community_development | $507.7M | $644.6M | $136.9M (+27%) | `rule:current-operations` | E50 +$109.2M; F50 +$32.0M; G50 -$4.3M |
| 1904 | Seattle, WA | city | 2014→2015 | spend: other | $219.5M | $356.4M | $136.9M (+62%) | `rule:current-operations` | E89 +$64.9M; F89 +$53.6M; E52 +$17.0M |
| 1907 | Salt Lake City, UT | city | 2013→2014 | SPENDING TOTAL | $537.9M | $401.2M | -$136.7M (-25%) | `rule:unexplained` | F31 -$62.4M; I89 -$32.3M; F01 +$24.9M |
| 1914 | Maine | state | 2023→2024 | spend: government_administration | $510.5M | $646.5M | $135.9M (+27%) | `rule:current-operations` | E23 +$55.0M; M23 +$28.0M; E25 +$23.8M |
| 1915 | Minnesota | state | 2013→2014 | spend: sewerage_solid_waste | $27.6M | $163.5M | $135.8M (+492%) | `rule:current-operations` | E80 +$114.5M; G80 +$8.4M; E81 +$7.4M |
| 1919 | Oregon | state | 2020→2021 | spend: housing_community_development | $173.8M | $309.0M | $135.2M (+78%) | `rule:current-operations` | E50 +$92.1M; M50 +$43.1M |
| 1924 | West Virginia | state | 2022→2023 | spend: hospitals | $97.8M | $231.9M | $134.1M (+137%) | `rule:current-operations` | E36 +$133.7M; F36 +$476K |
| 1927 | West Virginia | state+local | 2016→2017 | spend: hospitals | $480.8M | $346.7M | -$134.0M (-28%) | `rule:current-operations` | E36 -$130.2M; F36 -$3.2M; G36 -$686K |
| 1933 | District of Columbia | state+local | 2014→2015 | spend: government_administration | $508.5M | $641.8M | $133.3M (+26%) | `rule:current-operations` | F31 +$48.2M; E31 +$42.4M; E23 +$40.5M |
| 1939 | Kentucky | state+local | 2021→2022 | spend: housing_community_development | $461.9M | $594.0M | $132.2M (+29%) | `rule:current-operations` | E50 +$129.3M; F50 +$10.0M; G50 -$7.2M |
| 1941 | San Diego, CA | city | 2021→2022 | spend: police | $497.4M | $629.1M | $131.8M (+26%) | `rule:current-operations` | E62 +$143.3M; F62 -$7.4M; G62 -$4.2M |
| 1942 | Alabama | state | 2016→2017 | spend: health | $517.7M | $649.4M | $131.7M (+25%) | `rule:current-operations` | M32 +$79.4M; E32 +$46.6M; F32 +$7.0M |
| 1946 | Idaho | state+local | 2022→2023 | spend: natural_resources | $398.0M | $529.2M | $131.2M (+33%) | `rule:current-operations` | E59 +$70.0M; F59 +$61.3M |
| 1947 | Utah | state | 2012→2013 | spend: parks_recreation | $170.1M | $38.9M | -$131.2M (-77%) | `rule:current-operations` | E61 -$130.2M; G61 -$693K; M61 -$266K |
| 1953 | Illinois | state | 2015→2016 | spend: housing_community_development | $395.0M | $265.2M | -$129.8M (-33%) | `rule:current-operations` | E50 -$123.6M; M50 -$6.2M; G50 +$1K |
| 1955 | Idaho | state | 2022→2023 | spend: natural_resources | $307.7M | $437.2M | $129.5M (+42%) | `rule:current-operations` | E59 +$67.9M; F59 +$61.5M; M59 +$46K |
| 1956 | Utah | state+local | 2020→2021 | spend: housing_community_development | $431.0M | $560.4M | $129.4M (+30%) | `rule:current-operations` | E50 +$114.6M; F50 +$14.6M; G50 +$134K |
| 1961 | San Francisco, CA | city | 2021→2022 | spend: fire | $365.8M | $494.2M | $128.4M (+35%) | `rule:current-operations` | E24 +$88.9M; F24 +$39.5M |
| 1978 | Nevada | state | 2016→2017 | spend: government_administration | $353.0M | $479.9M | $126.9M (+36%) | `rule:current-operations` | E23 +$80.7M; E29 +$27.0M; E25 +$9.5M |
| 1980 | District of Columbia | state+local | 2013→2014 | spend: housing_community_development | $497.7M | $624.3M | $126.7M (+25%) | `rule:current-operations` | E50 +$105.2M; F50 +$19.9M; G50 +$1.6M |
| 1985 | Chicago, IL | city | 2013→2014 | spend: housing_community_development | $280.4M | $406.1M | $125.7M (+45%) | `rule:current-operations` | E50 +$123.0M; F50 +$2.7M; G50 -$10K |
| 1987 | Memphis, TN | city | 2023→2024 | rev: property_tax | $412.9M | $287.3M | -$125.6M (-30%) | `finding:memphis-2024-revenue` | T01 -$125.6M |
| 1988 | South Dakota | state | 2022→2023 | spend: natural_resources | $200.5M | $325.9M | $125.4M (+63%) | `rule:current-operations` | M59 +$82.5M; E59 +$21.5M; F59 +$21.4M |
| 1990 | Jacksonville, FL | city | 2022→2023 | spend: natural_resources | $200.7M | $75.3M | -$125.3M (-62%) | `rule:current-operations` | E59 -$128.8M; F59 +$3.5M |
| 1997 | San Jose, CA | city | 2020→2021 | spend: police | $312.5M | $437.0M | $124.5M (+40%) | `rule:current-operations` | E62 +$73.7M; F62 +$50.8M |
| 2001 | Ohio | state | 2022→2023 | spend: housing_community_development | $247.2M | $371.2M | $124.1M (+50%) | `rule:current-operations` | E50 +$133.1M; M50 -$9.2M; F50 +$172K |
| 2004 | Missouri | state | 2021→2022 | spend: police | $219.2M | $342.5M | $123.3M (+56%) | `rule:current-operations` | E62 +$125.2M; G62 -$22.0M; F62 +$19.0M |
| 2006 | Virginia | state | 2022→2023 | spend: natural_resources | $464.6M | $587.4M | $122.8M (+26%) | `rule:current-operations` | M59 +$61.7M; E59 +$39.3M; F59 +$21.8M |
| 2008 | West Virginia | state | 2022→2023 | spend: corrections | $339.5M | $462.3M | $122.7M (+36%) | `rule:current-operations` | E04 +$113.5M; F04 +$5.1M; E05 +$4.2M |
| 2009 | New Orleans, LA | city | 2017→2018 | spend: government_administration | $136.0M | $258.4M | $122.4M (+90%) | `rule:current-operations` | E25 +$95.6M; E29 +$17.8M; E31 +$10.1M |
| 2011 | North Dakota | state+local | 2020→2021 | spend: government_administration | $455.5M | $577.6M | $122.0M (+27%) | `rule:current-operations` | E23 +$88.8M; F31 -$10.5M; G31 +$10.5M |
| 2023 | West Virginia | state+local | 2022→2023 | spend: corrections | $392.6M | $513.4M | $120.8M (+31%) | `rule:current-operations` | E04 +$109.6M; E05 +$6.0M; F04 +$5.1M |
| 2025 | North Carolina | state | 2022→2023 | spend: housing_community_development | $379.1M | $499.7M | $120.7M (+32%) | `rule:current-operations` | E50 +$123.9M; M50 -$3.2M; F50 -$3K |
| 2030 | Maine | state | 2021→2022 | spend: housing_community_development | $198.9M | $319.1M | $120.2M (+60%) | `rule:current-operations` | E50 +$120.2M |
| 2034 | San Francisco, CA | city | 2015→2016 | spend: housing_community_development | $204.8M | $324.7M | $119.9M (+59%) | `rule:current-operations` | E50 +$87.5M; F50 +$32.1M; G50 +$256K |
| 2043 | Alaska | state | 2017→2018 | spend: corrections | $316.4M | $435.8M | $119.5M (+38%) | `rule:current-operations` | E04 +$112.0M; E05 +$5.3M; F04 +$1.1M |
| 2048 | Alaska | state+local | 2017→2018 | spend: corrections | $323.9M | $443.1M | $119.2M (+37%) | `rule:current-operations` | E04 +$111.8M; E05 +$5.3M; F04 +$1.1M |
| 2049 | Hawaii | state+local | 2023→2024 | spend: hospitals | $456.3M | $575.4M | $119.2M (+26%) | `rule:current-operations` | E36 +$123.2M; F36 -$4.0M |
| 2051 | Utah | state | 2023→2024 | spend: natural_resources | $389.2M | $508.1M | $118.9M (+31%) | `rule:current-operations` | E59 +$118.2M; F59 +$672K |
| 2053 | Kentucky | state | 2022→2023 | spend: police | $360.2M | $479.0M | $118.8M (+33%) | `rule:current-operations` | E62 +$106.1M; F62 +$9.4M; M62 +$3.3M |
| 2055 | San Antonio, TX | city | 2021→2022 | spend: other | $462.6M | $581.3M | $118.7M (+26%) | `rule:current-operations` | E89 +$80.3M; F01 +$14.6M; E01 +$11.6M |
| 2056 | New Mexico | state | 2019→2020 | spend: health | $454.8M | $573.6M | $118.7M (+26%) | `rule:current-operations` | E32 +$110.4M; M32 +$9.1M; G32 -$531K |
| 2057 | Hawaii | state | 2023→2024 | spend: hospitals | $458.5M | $577.2M | $118.7M (+26%) | `rule:current-operations` | E36 +$123.2M; F36 -$4.0M; M36 -$488K |
| 2060 | Sacramento, CA | city | 2017→2018 | spend: other | $60.5M | $178.9M | $118.5M (+196%) | `rule:current-operations` | E89 +$80.1M; M89 +$13.7M; M52 +$8.9M |
| 2062 | Honolulu, HI | city | 2013→2014 | spend: sewerage_solid_waste | $416.8M | $535.2M | $118.4M (+28%) | `rule:current-operations` | E81 +$47.7M; E80 +$45.2M; F80 +$40.6M |
| 2064 | Massachusetts | state+local | 2014→2015 | spend: parks_recreation | $359.4M | $477.5M | $118.1M (+33%) | `rule:current-operations` | E61 +$64.6M; F61 +$36.2M; G61 +$17.3M |
| 2072 | Virginia | state+local | 2023→2024 | spend: natural_resources | $458.9M | $576.0M | $117.2M (+26%) | `rule:current-operations` | E59 +$135.9M; F59 -$18.7M |
| 2073 | Nebraska | state+local | 2015→2016 | spend: natural_resources | $395.6M | $278.5M | -$117.1M (-30%) | `rule:current-operations` | E59 -$97.3M; G59 -$13.9M; F59 -$5.9M |
| 2074 | Virginia | state | 2022→2023 | spend: housing_community_development | $357.3M | $474.2M | $116.9M (+33%) | `rule:current-operations` | M50 +$93.5M; E50 +$23.3M; F50 +$90K |
| 2076 | Vermont | state | 2021→2022 | spend: government_administration | $244.2M | $361.1M | $116.8M (+48%) | `rule:current-operations` | E23 +$90.2M; E31 +$16.6M; E25 +$14.4M |
| 2079 | Maine | state+local | 2022→2023 | spend: housing_community_development | $461.4M | $577.5M | $116.1M (+25%) | `rule:current-operations` | E50 +$117.0M; F50 -$902K |
| 2084 | Connecticut | state | 2020→2021 | spend: housing_community_development | $346.1M | $461.8M | $115.7M (+33%) | `rule:current-operations` | M50 +$118.1M; E50 -$2.2M; F50 -$216K |
| 2089 | Atlanta, GA | city | 2023→2024 | spend: government_administration | $151.3M | $266.0M | $114.7M (+76%) | `rule:current-operations` | E23 +$100.3M; E31 +$6.9M; F29 -$6.5M |
| 2090 | Illinois | state | 2015→2016 | spend: natural_resources | $284.1M | $169.9M | -$114.3M (-40%) | `rule:current-operations` | M59 -$50.0M; E59 -$30.3M; G59 -$28.9M |
| 2092 | Fresno, CA | city | 2017→2018 | SPENDING TOTAL | $445.5M | $559.2M | $113.7M (+26%) | `rule:current-operations` | E89 +$87.3M; E29 -$6.4M; E81 +$6.2M |
| 2096 | Florida | state | 2017→2018 | spend: sewerage_solid_waste | $306.5M | $193.0M | -$113.5M (-37%) | `rule:current-operations` | M80 -$110.0M; E81 -$108.6M; F81 +$105.2M |
| 2097 | Chicago, IL | city | 2011→2012 | spend: government_administration | $298.1M | $411.6M | $113.5M (+38%) | `rule:current-operations` | E31 +$92.7M; E25 +$10.8M; E23 +$7.4M |
| 2104 | Massachusetts | state | 2023→2024 | spend: parks_recreation | $305.2M | $417.8M | $112.6M (+37%) | `rule:current-operations` | M61 +$92.1M; E61 +$21.6M; F61 -$1.1M |
| 2110 | Ohio | state | 2017→2018 | spend: sewerage_solid_waste | $275.7M | $163.9M | -$111.7M (-41%) | `rule:current-operations` | M80 -$109.3M; E81 -$2.8M; M81 +$375K |
| 2114 | Utah | state+local | 2016→2017 | spend: sewerage_solid_waste | $429.0M | $539.6M | $110.6M (+26%) | `rule:current-operations` | E80 +$56.4M; E81 +$36.5M; F80 +$23.3M |
| 2116 | Nebraska | state | 2015→2016 | spend: natural_resources | $309.2M | $198.7M | -$110.5M (-36%) | `rule:current-operations` | E59 -$105.8M; M59 -$5.5M; G59 +$866K |
| 2120 | Massachusetts | state | 2013→2014 | spend: natural_resources | $266.1M | $376.4M | $110.3M (+41%) | `rule:current-operations` | E59 +$80.8M; F59 +$33.4M; G59 -$8.3M |
| 2121 | Tucson, AZ | city | 2023→2024 | spend: other | $146.9M | $257.2M | $110.2M (+75%) | `rule:current-operations` | E89 +$196.5M; F89 -$59.9M; F01 -$17.5M |
| 2124 | Maryland | state | 2014→2015 | spend: sewerage_solid_waste | $303.9M | $414.0M | $110.1M (+36%) | `rule:current-operations` | M80 +$76.9M; E80 +$30.3M; E81 +$2.8M |
| 2128 | Baltimore, MD | city | 2023→2024 | spend: fire | $166.1M | $275.8M | $109.7M (+66%) | `rule:current-operations` | E24 +$109.7M |
| 2129 | Iowa | state+local | 2020→2021 | spend: health | $404.5M | $514.0M | $109.4M (+27%) | `rule:current-operations` | E32 +$90.1M; F32 +$20.4M; G32 -$1.0M |
| 2131 | South Carolina | state | 2023→2024 | spend: parks_recreation | $321.5M | $430.4M | $108.9M (+34%) | `rule:current-operations` | E61 +$100.3M; F61 +$6.3M; M61 +$2.4M |
| 2134 | North Dakota | state | 2020→2021 | spend: natural_resources | $219.1M | $327.8M | $108.7M (+50%) | `rule:current-operations` | E59 +$101.0M; F59 +$4.3M; G59 +$3.0M |
| 2138 | Maine | state+local | 2021→2022 | spend: housing_community_development | $352.9M | $461.4M | $108.5M (+31%) | `rule:current-operations` | E50 +$111.4M; G50 -$2.3M; F50 -$600K |
| 2139 | Honolulu, HI | city | 2020→2021 | spend: other | $281.5M | $390.0M | $108.5M (+39%) | `rule:current-operations` | E89 +$110.7M; G89 -$10.3M; M91 +$3.3M |
| 2141 | Phoenix, AZ | city | 2023→2024 | spend: highways | $155.4M | $263.6M | $108.2M (+70%) | `rule:current-operations` | E44 +$76.3M; F44 +$31.9M |
| 2150 | Minneapolis, MN | city | 2017→2018 | spend: other | $150.2M | $257.8M | $107.6M (+72%) | `rule:current-operations` | E89 +$136.4M; G89 -$29.2M; E66 +$2.6M |
| 2151 | Detroit, MI | city | 2012→2013 | spend: police | $371.6M | $479.1M | $107.6M (+29%) | `rule:current-operations` | E62 +$82.1M; F62 +$31.0M; G62 -$5.6M |
| 2156 | Indianapolis, IN | city | 2019→2020 | spend: highways | $218.6M | $111.6M | -$107.0M (-49%) | `rule:current-operations` | E44 -$57.4M; F44 -$49.6M |
| 2157 | Ohio | state | 2016→2017 | spend: sewerage_solid_waste | $168.7M | $275.7M | $107.0M (+63%) | `rule:current-operations` | M80 +$108.0M; E81 -$873K; G81 -$174K |
| 2162 | Massachusetts | state+local | 2013→2014 | spend: natural_resources | $262.7M | $369.3M | $106.6M (+41%) | `rule:current-operations` | E59 +$81.8M; F59 +$33.4M; G59 -$8.7M |
| 2163 | Tennessee | state | 2019→2020 | spend: natural_resources | $392.9M | $499.0M | $106.1M (+27%) | `rule:current-operations` | E59 +$94.4M; F59 +$10.9M; M59 +$3.4M |
| 2164 | Arizona | state | 2022→2023 | spend: parks_recreation | $117.1M | $223.0M | $105.9M (+90%) | `rule:current-operations` | E61 +$100.4M; M61 +$8.8M; F61 -$3.2M |
| 2166 | District of Columbia | state+local | 2013→2014 | spend: corrections | $251.0M | $145.3M | -$105.7M (-42%) | `rule:current-operations` | E04 -$96.4M; F04 -$8.3M; G04 -$2.7M |
| 2174 | Seattle, WA | city | 2020→2021 | spend: housing_community_development | $123.1M | $227.8M | $104.7M (+85%) | `rule:current-operations` | E50 +$114.9M; F50 -$7.7M; G50 -$2.5M |
| 2176 | Newark, NJ | city | 2022→2023 | spend: other | $23.4M | $128.1M | $104.6M (+446%) | `rule:current-operations` | E89 +$107.8M; E66 -$3.5M; E52 +$453K |
| 2177 | Illinois | state | 2022→2023 | spend: parks_recreation | $230.7M | $335.3M | $104.6M (+45%) | `rule:current-operations` | M61 +$77.3M; E61 +$23.4M; F61 +$3.9M |
| 2180 | Alaska | state | 2015→2016 | spend: natural_resources | $375.3M | $479.7M | $104.4M (+28%) | `rule:current-operations` | M59 +$61.2M; E59 +$21.2M; G59 +$13.9M |
| 2184 | North Dakota | state | 2020→2021 | spend: government_administration | $227.0M | $330.8M | $103.9M (+46%) | `rule:current-operations` | E23 +$80.4M; E29 +$6.5M; G23 +$6.0M |
| 2187 | Tucson, AZ | city | 2022→2023 | spend: police | $283.0M | $179.5M | -$103.6M (-37%) | `rule:current-operations` | E62 -$115.8M; F62 +$12.2M |
| 2188 | Huntsville, AL | city | 2014→2015 | spend: k12_education | $124.5M | $21.0M | -$103.5M (-83%) | `rule:current-operations` | M12 -$103.5M |
| 2190 | Kentucky | state+local | 2021→2022 | spend: parks_recreation | $319.2M | $422.6M | $103.4M (+32%) | `rule:current-operations` | E61 +$107.2M; G61 -$34.7M; F61 +$30.8M |
| 2193 | New Orleans, LA | city | 2016→2017 | spend: highways | $57.3M | $160.4M | $103.1M (+180%) | `rule:current-operations` | E44 +$88.3M; F44 +$14.8M |
| 2196 | Philadelphia, PA | city | 2019→2020 | spend: housing_community_development | $360.2M | $463.0M | $102.8M (+29%) | `rule:current-operations` | E50 +$97.0M; G50 +$5.7M |
| 2201 | Massachusetts | state | 2014→2015 | spend: parks_recreation | $90.5M | $193.0M | $102.5M (+113%) | `rule:current-operations` | E61 +$59.6M; M61 +$32.9M; F61 +$6.5M |
| 2203 | Wisconsin | state | 2016→2017 | spend: police | $153.3M | $51.3M | -$102.1M (-67%) | `rule:current-operations` | E62 -$102.0M; G62 -$430K; M62 +$331K |
| 2204 | Oklahoma | state | 2016→2017 | spend: hospitals | $185.3M | $287.4M | $102.1M (+55%) | `rule:current-operations` | E36 +$102.1M; F36 -$175K; G36 +$96K |
| 2205 | San Francisco, CA | city | 2012→2013 | spend: housing_community_development | $241.6M | $343.6M | $102.0M (+42%) | `rule:current-operations` | E50 +$136.1M; F50 -$33.4M; G50 -$692K |
| 2207 | Ohio | state | 2017→2018 | spend: police | $396.5M | $498.2M | $101.8M (+26%) | `rule:current-operations` | E62 +$110.0M; M62 -$6.3M; G62 -$979K |
| 2208 | Newark, NJ | city | 2017→2018 | spend: other | $212.4M | $110.7M | -$101.7M (-48%) | `rule:current-operations` | E89 -$98.2M; E66 -$3.7M; F52 +$200K |
| 2211 | Anchorage, AK | city | 2019→2020 | spend: other | $137.5M | $238.9M | $101.4M (+74%) | `rule:current-operations` | E89 +$78.1M; F89 +$11.4M; F87 +$8.2M |
| 2214 | Bridgeport, CT | city | 2020→2021 | spend: other | $32.9M | $134.0M | $101.1M (+307%) | `rule:current-operations` | M89 +$67.1M; F89 +$20.4M; E89 +$18.0M |
| 2218 | Philadelphia, PA | city | 2012→2013 | spend: highways | $112.4M | $213.0M | $100.6M (+89%) | `rule:current-operations` | E44 +$100.4M; G44 +$1.0M; F44 -$910K |
| 2220 | San Jose, CA | city | 2021→2022 | spend: other | $163.7M | $263.9M | $100.2M (+61%) | `rule:current-operations` | E01 +$40.4M; E89 +$35.5M; E52 +$12.7M |
| 2221 | Colorado | state | 2020→2021 | spend: housing_community_development | $216.1M | $316.2M | $100.1M (+46%) | `rule:current-operations` | E50 +$93.9M; M50 +$6.2M |
| 2227 | Jacksonville, FL | city | 2020→2021 | spend: natural_resources | $86.3M | $185.8M | $99.5M (+115%) | `rule:current-operations` | E59 +$98.8M; F59 +$679K |
| 2238 | Kentucky | state | 2021→2022 | spend: police | $261.9M | $360.2M | $98.3M (+38%) | `rule:current-operations` | E62 +$97.7M; F62 +$11.7M; G62 -$11.1M |
| 2244 | District of Columbia | state+local | 2023→2024 | spend: fire | $385.2M | $287.8M | -$97.4M (-25%) | `rule:current-operations` | E24 -$83.9M; F24 -$13.5M |
| 2245 | Honolulu, HI | city | 2022→2023 | spend: other | $321.5M | $418.8M | $97.3M (+30%) | `rule:current-operations` | E89 +$55.1M; F89 +$41.2M; L89 +$3.3M |
| 2247 | Atlanta, GA | city | 2016→2017 | spend: sewerage_solid_waste | $152.1M | $55.0M | -$97.2M (-64%) | `rule:current-operations` | E80 -$75.7M; E81 -$21.4M |
| 2249 | Florida | state | 2013→2014 | spend: housing_community_development | $330.4M | $427.5M | $97.1M (+29%) | `rule:current-operations` | M50 +$106.3M; E50 -$8.0M; F50 -$1.2M |
| 2250 | West Virginia | state | 2021→2022 | spend: hospitals | $194.3M | $97.8M | -$96.5M (-50%) | `rule:current-operations` | E36 -$95.5M; G36 -$1.4M; F36 +$412K |
| 2257 | Des Moines, IA | city | 2021→2022 | spend: highways | $31.5M | $127.6M | $96.1M (+305%) | `rule:current-operations` | E44 +$96.1M |
| 2260 | Honolulu, HI | city | 2018→2019 | spend: other | $192.1M | $288.1M | $96.1M (+50%) | `rule:current-operations` | E89 +$65.6M; G89 +$28.5M; F89 +$3.6M |
| 2263 | Oregon | state | 2022→2023 | spend: police | $329.4M | $425.3M | $95.9M (+29%) | `rule:current-operations` | E62 +$48.6M; F62 +$33.6M; M62 +$13.7M |
| 2265 | San Jose, CA | city | 2020→2021 | spend: government_administration | $206.4M | $302.0M | $95.6M (+46%) | `rule:current-operations` | E29 +$98.1M; E25 -$2.5M |
| 2268 | Detroit, MI | city | 2012→2013 | spend: housing_community_development | $51.5M | $147.0M | $95.5M (+186%) | `rule:current-operations` | E50 +$77.6M; F50 +$18.4M; G50 -$454K |
| 2274 | Houston, TX | city | 2013→2014 | spend: government_administration | $318.7M | $413.7M | $95.0M (+30%) | `rule:current-operations` | E31 +$114.6M; E29 -$52.4M; E23 +$25.7M |
| 2278 | South Carolina | state | 2021→2022 | spend: parks_recreation | $137.8M | $232.7M | $94.9M (+69%) | `rule:current-operations` | E61 +$88.3M; M61 +$7.3M; G61 -$473K |
| 2280 | Maryland | state | 2012→2013 | spend: parks_recreation | $187.1M | $92.5M | -$94.6M (-51%) | `rule:current-operations` | M61 -$65.1M; G61 -$16.2M; F61 -$12.5M |
| 2281 | Virginia | state | 2021→2022 | spend: natural_resources | $370.0M | $464.6M | $94.6M (+26%) | `rule:current-operations` | M59 +$87.0M; F59 +$22.4M; G59 -$13.0M |
| 2283 | Michigan | state | 2012→2013 | spend: police | $306.5M | $401.0M | $94.5M (+31%) | `rule:current-operations` | E62 +$103.4M; M62 -$8.9M; G62 +$2.6M |
| 2291 | Idaho | state | 2015→2016 | spend: health | $248.2M | $154.5M | -$93.7M (-38%) | `rule:current-operations` | E32 -$89.8M; G32 -$2.4M; M32 -$1.5M |
| 2293 | Phoenix, AZ | city | 2020→2021 | spend: parks_recreation | $223.9M | $130.6M | -$93.3M (-42%) | `rule:current-operations` | E61 -$121.3M; F61 +$31.9M; G61 -$3.8M |
| 2295 | Baltimore, MD | city | 2021→2022 | spend: fire | $258.3M | $351.4M | $93.1M (+36%) | `rule:current-operations` | E24 +$93.1M |
| 2297 | San Diego, CA | city | 2014→2015 | spend: housing_community_development | $329.4M | $422.2M | $92.8M (+28%) | `rule:current-operations` | E50 +$55.6M; F50 +$26.1M; G50 +$11.0M |
| 2298 | Denver, CO | city | 2021→2022 | spend: highways | $188.6M | $281.0M | $92.4M (+49%) | `rule:current-operations` | E44 +$65.7M; F44 +$26.7M |
| 2300 | Rhode Island | state+local | 2019→2020 | spend: hospitals | $55.4M | $147.6M | $92.1M (+166%) | `rule:current-operations` | E36 +$92.5M; G36 -$410K; F36 +$9K |
| 2301 | Rhode Island | state | 2019→2020 | spend: hospitals | $55.4M | $147.6M | $92.1M (+166%) | `rule:current-operations` | E36 +$92.5M; G36 -$410K; F36 +$9K |
| 2302 | North Dakota | state | 2016→2017 | spend: natural_resources | $141.8M | $233.9M | $92.1M (+65%) | `rule:current-operations` | E59 +$87.3M; F59 +$5.4M; G59 -$339K |
| 2309 | Oklahoma City, OK | city | 2016→2017 | spend: other | $240.9M | $149.6M | -$91.3M (-38%) | `rule:current-operations` | E89 -$74.2M; F01 -$12.2M; G89 -$6.2M |
| 2311 | Jacksonville, FL | city | 2017→2018 | spend: government_administration | $172.2M | $263.3M | $91.2M (+53%) | `rule:current-operations` | E23 +$102.4M; E29 -$9.0M; E25 -$2.4M |
| 2316 | Fresno, CA | city | 2017→2018 | spend: other | $31.3M | $122.0M | $90.7M (+290%) | `rule:current-operations` | E89 +$87.3M; E01 +$1.5M; E60 +$1.3M |
| 2317 | Oregon | state | 2012→2013 | spend: parks_recreation | $11.4M | $102.0M | $90.6M (+798%) | `rule:current-operations` | E61 +$66.4M; M61 +$13.5M; F61 +$6.9M |
| 2318 | Maryland | state | 2022→2023 | spend: parks_recreation | $218.6M | $309.0M | $90.4M (+41%) | `rule:current-operations` | E61 +$46.5M; M61 +$34.3M; F61 +$9.5M |
| 2322 | Vermont | state | 2021→2022 | spend: sewerage_solid_waste | $6.3M | $96.2M | $89.9M (+1424%) | `rule:current-operations` | M80 +$90.0M; M81 +$881K; E81 -$878K |
| 2323 | Oregon | state | 2013→2014 | spend: housing_community_development | $241.1M | $151.2M | -$89.9M (-37%) | `rule:current-operations` | E50 -$65.7M; M50 -$24.2M |
| 2328 | San Francisco, CA | city | 2016→2017 | spend: housing_community_development | $324.7M | $414.3M | $89.6M (+28%) | `rule:current-operations` | E50 +$105.7M; F50 -$18.9M; G50 +$1.5M |
| 2333 | San Diego, CA | city | 2023→2024 | spend: health | $40.1M | $129.3M | $89.3M (+223%) | `rule:current-operations` | E32 +$96.6M; F32 -$7.4M |
| 2337 | South Carolina | state | 2022→2023 | spend: parks_recreation | $232.7M | $321.5M | $88.8M (+38%) | `rule:current-operations` | E61 +$95.9M; M61 -$11.3M; F61 +$4.2M |
| 2340 | Vermont | state | 2023→2024 | spend: sewerage_solid_waste | $96.4M | $7.7M | -$88.7M (-92%) | `rule:current-operations` | M80 -$89.6M; E80 +$497K; E81 +$371K |
| 2346 | Columbus, OH | city | 2013→2014 | spend: sewerage_solid_waste | $312.8M | $224.5M | -$88.3M (-28%) | `rule:current-operations` | E80 -$51.3M; F80 -$17.9M; G81 -$10.1M |
| 2347 | Oklahoma City, OK | city | 2012→2013 | spend: other | $113.9M | $202.1M | $88.1M (+77%) | `rule:current-operations` | E89 +$42.3M; E60 +$24.6M; E01 +$15.1M |
| 2355 | Mesa, AZ | city | 2023→2024 | spend: highways | $79.1M | $166.9M | $87.8M (+111%) | `rule:current-operations` | E44 +$75.8M; F44 +$12.0M |
| 2359 | San Jose, CA | city | 2020→2021 | spend: fire | $111.1M | $198.8M | $87.7M (+79%) | `rule:current-operations` | E24 +$87.7M |
| 2363 | Chicago, IL | city | 2017→2018 | spend: housing_community_development | $187.7M | $274.9M | $87.1M (+46%) | `rule:current-operations` | E50 +$83.1M; F50 +$3.9M; G50 +$151K |
| 2366 | Los Angeles, CA | city | 2014→2015 | spend: health | $248.3M | $335.2M | $86.8M (+35%) | `rule:current-operations` | E32 +$86.3M; F32 +$541K |
| 2367 | San Jose, CA | city | 2019→2020 | spend: government_administration | $120.0M | $206.4M | $86.4M (+72%) | `rule:current-operations` | E29 +$83.9M; E25 +$2.5M |
| 2373 | Utah | state | 2022→2023 | spend: natural_resources | $303.2M | $389.2M | $86.1M (+28%) | `rule:current-operations` | E59 +$90.7M; F59 -$4.6M |
| 2375 | Milwaukee, WI | city | 2015→2016 | spend: other | $213.5M | $127.7M | -$85.8M (-40%) | `rule:current-operations` | E89 -$71.5M; F89 -$6.5M; F52 -$5.0M |
| 2376 | San Francisco, CA | city | 2018→2019 | spend: highways | $168.3M | $254.1M | $85.8M (+51%) | `rule:current-operations` | E44 +$81.5M; M44 +$8.6M; F44 -$4.3M |
| 2378 | West Virginia | state | 2020→2021 | spend: health | $332.1M | $417.7M | $85.7M (+26%) | `rule:current-operations` | E32 +$46.4M; M32 +$35.4M; G32 +$2.6M |
| 2379 | Phoenix, AZ | city | 2023→2024 | spend: housing_community_development | $283.9M | $369.5M | $85.6M (+30%) | `rule:current-operations` | E50 +$98.4M; F50 -$12.8M |
| 2384 | Tennessee | state | 2021→2022 | spend: police | $251.6M | $336.5M | $84.9M (+34%) | `rule:current-operations` | E62 +$56.4M; F62 +$35.5M; G62 -$6.9M |
| 2386 | New York | state | 2018→2019 | spend: sewerage_solid_waste | $320.8M | $405.4M | $84.6M (+26%) | `rule:current-operations` | M80 +$69.8M; M81 +$7.2M; E81 +$6.2M |
| 2387 | New Jersey | state | 2016→2017 | spend: sewerage_solid_waste | $142.9M | $58.3M | -$84.6M (-59%) | `rule:current-operations` | E80 -$52.1M; M80 -$15.7M; M81 -$8.8M |
| 2390 | Washington | state | 2014→2015 | spend: parks_recreation | $227.0M | $311.6M | $84.5M (+37%) | `rule:current-operations` | M61 +$67.3M; F61 +$9.8M; G61 +$4.4M |
| 2395 | Portland, OR | city | 2020→2021 | spend: housing_community_development | $130.2M | $214.1M | $84.0M (+65%) | `rule:current-operations` | E50 +$102.4M; F50 -$11.7M; G50 -$6.7M |
| 2397 | Fargo, ND | city | 2022→2023 | REVENUE TOTAL | $328.7M | $412.5M | $83.8M (+25%) | `rule:unexplained` | C89 +$24.0M; B89 +$17.8M; U99 +$11.1M |
| 2398 | Missouri | state | 2019→2020 | spend: natural_resources | $314.4M | $398.1M | $83.8M (+27%) | `rule:current-operations` | E59 +$63.4M; F59 +$16.6M; M59 +$3.1M |
| 2399 | Denver, CO | city | 2015→2016 | spend: parks_recreation | $156.7M | $240.5M | $83.8M (+53%) | `rule:current-operations` | E61 +$72.2M; F61 +$7.8M; G61 +$3.7M |
| 2401 | Connecticut | state | 2012→2013 | spend: police | $259.2M | $342.9M | $83.7M (+32%) | `rule:current-operations` | M62 +$83.0M; G62 +$6.2M; E62 -$5.5M |
| 2408 | Dallas, TX | city | 2020→2021 | spend: fire | $303.6M | $386.7M | $83.2M (+27%) | `rule:current-operations` | E24 +$72.4M; F24 +$23.1M; G24 -$12.4M |
| 2409 | New Mexico | state | 2023→2024 | spend: natural_resources | $310.0M | $393.1M | $83.1M (+27%) | `rule:current-operations` | E59 +$49.1M; M59 +$30.0M; F59 +$3.9M |
| 2415 | Indianapolis, IN | city | 2014→2015 | spend: other | $238.8M | $321.5M | $82.8M (+35%) | `rule:current-operations` | E89 +$56.1M; E60 +$7.3M; G89 +$7.2M |
| 2417 | Nebraska | state | 2015→2016 | spend: hospitals | $266.4M | $183.7M | -$82.7M (-31%) | `rule:current-operations` | E36 -$84.9M; M36 +$2.6M; G36 -$341K |
| 2419 | Columbus, OH | city | 2015→2016 | spend: other | $138.7M | $221.3M | $82.6M (+60%) | `rule:current-operations` | E89 +$50.1M; F89 +$21.3M; G89 +$10.2M |
| 2421 | Utah | state | 2020→2021 | spend: housing_community_development | $122.1M | $204.6M | $82.5M (+68%) | `rule:current-operations` | E50 +$82.7M; G50 -$123K |
| 2423 | Detroit, MI | city | 2023→2024 | spend: government_administration | $213.1M | $295.5M | $82.4M (+39%) | `rule:current-operations` | E23 +$75.9M; E29 +$5.6M; E25 +$831K |
| 2429 | Nebraska | state+local | 2018→2019 | spend: housing_community_development | $199.3M | $281.0M | $81.7M (+41%) | `rule:current-operations` | E50 +$58.8M; F50 +$25.2M; G50 -$2.4M |
| 2446 | Vermont | state+local | 2020→2021 | spend: housing_community_development | $153.5M | $233.8M | $80.3M (+52%) | `rule:current-operations` | E50 +$80.4M; F50 -$166K; G50 +$67K |
| 2450 | Indiana | state | 2021→2022 | spend: police | $294.6M | $374.8M | $80.2M (+27%) | `rule:current-operations` | E62 +$67.8M; F62 +$10.6M; M62 +$9.4M |
| 2451 | South Carolina | state+local | 2021→2022 | spend: natural_resources | $271.3M | $351.3M | $80.1M (+30%) | `rule:current-operations` | F59 +$51.0M; E59 +$40.8M; G59 -$11.7M |
| 2452 | Idaho | state+local | 2021→2022 | spend: natural_resources | $317.9M | $398.0M | $80.0M (+25%) | `rule:current-operations` | E59 +$80.9M; G59 -$12.6M; F59 +$11.8M |
| 2453 | Phoenix, AZ | city | 2016→2017 | spend: housing_community_development | $144.9M | $224.7M | $79.8M (+55%) | `rule:current-operations` | E50 +$79.9M; G50 -$841K; F50 +$768K |
| 2455 | South Carolina | state | 2021→2022 | spend: natural_resources | $238.4M | $317.9M | $79.5M (+33%) | `rule:current-operations` | F59 +$44.7M; E59 +$43.6M; G59 -$9.0M |
| 2456 | New Orleans, LA | city | 2019→2020 | spend: police | $90.6M | $170.0M | $79.4M (+88%) | `rule:current-operations` | E62 +$79.4M |
| 2457 | Montana | state+local | 2012→2013 | spend: natural_resources | $275.1M | $354.5M | $79.4M (+29%) | `rule:current-operations` | E59 +$70.1M; G59 +$9.5M; F59 -$228K |
| 2458 | Montana | state | 2012→2013 | spend: natural_resources | $228.5M | $307.8M | $79.3M (+35%) | `rule:current-operations` | E59 +$72.0M; G59 +$7.8M; M59 -$673K |
| 2461 | Philadelphia, PA | city | 2022→2023 | spend: natural_resources | $79.0M | $0K | -$79.0M (-100%) | `rule:current-operations` | E59 -$79.0M |
| 2464 | Massachusetts | state | 2021→2022 | spend: parks_recreation | $153.6M | $232.3M | $78.8M (+51%) | `rule:current-operations` | E61 +$39.4M; M61 +$39.1M; F61 +$1.5M |
| 2467 | Philadelphia, PA | city | 2018→2019 | spend: k12_education | $134.7M | $213.3M | $78.5M (+58%) | `rule:current-operations` | M12 +$78.5M |
| 2473 | Vermont | state | 2020→2021 | spend: housing_community_development | $103.5M | $181.6M | $78.2M (+76%) | `rule:current-operations` | E50 +$76.4M; M50 +$1.8M; G50 -$71K |
| 2475 | Denver, CO | city | 2011→2012 | spend: highways | $257.1M | $179.1M | -$78.0M (-30%) | `rule:current-operations` | E44 -$59.1M; F44 -$19.2M; G44 +$296K |
| 2477 | Oklahoma | state | 2021→2022 | spend: hospitals | $281.9M | $359.7M | $77.7M (+28%) | `rule:current-operations` | E36 +$73.4M; M36 +$4.5M; G36 -$2.1M |
| 2479 | Denver, CO | city | 2019→2020 | spend: housing_community_development | $166.0M | $243.7M | $77.6M (+47%) | `rule:current-operations` | E50 +$65.1M; M50 +$8.3M; F50 +$4.1M |
| 2480 | Nashville, TN | city | 2020→2021 | spend: parks_recreation | $134.9M | $57.5M | -$77.4M (-57%) | `rule:current-operations` | E61 -$57.8M; F61 -$15.7M; G61 -$3.8M |
| 2482 | North Carolina | state | 2021→2022 | spend: housing_community_development | $301.8M | $379.1M | $77.3M (+26%) | `rule:current-operations` | E50 +$77.0M; M50 +$244K; G50 -$24K |
| 2485 | Maine | state | 2021→2022 | spend: natural_resources | $151.2M | $228.3M | $77.0M (+51%) | `rule:current-operations` | E59 +$65.1M; F59 +$10.7M; M59 +$4.3M |
| 2487 | New Jersey | state | 2012→2013 | spend: parks_recreation | $270.9M | $193.9M | -$77.0M (-28%) | `rule:current-operations` | E61 -$84.1M; G61 +$5.6M; M61 +$1.4M |
| 2493 | Utah | state | 2012→2013 | spend: housing_community_development | $13.2M | $89.6M | $76.4M (+580%) | `rule:current-operations` | E50 +$76.4M; G50 +$93K |
| 2495 | Florida | state | 2013→2014 | spend: sewerage_solid_waste | $283.2M | $206.8M | -$76.3M (-27%) | `rule:current-operations` | E81 -$47.9M; M80 -$20.6M; F81 -$4.8M |
| 2498 | Alaska | state | 2019→2020 | spend: health | $232.9M | $309.2M | $76.3M (+33%) | `rule:current-operations` | M32 +$58.8M; E32 +$20.9M; G32 -$3.4M |
| 2501 | Mesa, AZ | city | 2023→2024 | spend: police | $224.4M | $300.4M | $76.0M (+34%) | `rule:current-operations` | E62 +$44.9M; F62 +$31.0M |
| 2502 | North Carolina | state | 2023→2024 | spend: sewerage_solid_waste | $32.5M | $108.4M | $76.0M (+234%) | `rule:current-operations` | M80 +$78.5M; E80 -$3.9M; E81 +$1.4M |
| 2503 | San Jose, CA | city | 2023→2024 | spend: housing_community_development | $207.8M | $283.7M | $75.9M (+37%) | `rule:current-operations` | E50 +$74.6M; F50 +$1.4M |
| 2505 | Michigan | state | 2022→2023 | spend: parks_recreation | $196.3M | $272.1M | $75.8M (+39%) | `rule:current-operations` | E61 +$42.7M; F61 +$28.3M; M61 +$4.9M |
| 2509 | Kansas | state | 2015→2016 | spend: health | $115.2M | $190.6M | $75.5M (+66%) | `rule:current-operations` | E32 +$70.3M; M32 +$3.3M; G32 +$2.2M |
| 2516 | Nevada | state | 2016→2017 | spend: health | $250.9M | $325.7M | $74.8M (+30%) | `rule:current-operations` | E32 +$62.6M; M32 +$12.0M; G32 +$196K |
| 2519 | Boston, MA | city | 2012→2013 | spend: highways | $51.6M | $126.3M | $74.7M (+145%) | `rule:current-operations` | E44 +$41.8M; F44 +$29.9M; G44 +$3.1M |
| 2523 | Kentucky | state | 2022→2023 | spend: parks_recreation | $156.8M | $231.4M | $74.5M (+48%) | `rule:current-operations` | M61 +$47.9M; E61 +$26.1M; F61 +$562K |
| 2524 | Maine | state+local | 2021→2022 | spend: natural_resources | $156.8M | $231.2M | $74.4M (+47%) | `rule:current-operations` | E59 +$67.4M; F59 +$10.1M; G59 -$3.1M |
| 2527 | Colorado | state | 2015→2016 | spend: housing_community_development | $128.3M | $202.6M | $74.3M (+58%) | `rule:current-operations` | E50 +$56.7M; M50 +$17.6M; F50 +$29K |
| 2542 | Massachusetts | state | 2022→2023 | spend: parks_recreation | $232.3M | $305.2M | $72.9M (+31%) | `rule:current-operations` | E61 +$75.6M; M61 -$4.7M; F61 +$2.0M |
| 2544 | Alaska | state+local | 2020→2021 | spend: housing_community_development | $238.9M | $311.6M | $72.7M (+30%) | `rule:current-operations` | E50 +$60.3M; F50 +$15.4M; G50 -$3.0M |
| 2547 | Vermont | state | 2021→2022 | spend: police | $168.6M | $96.0M | -$72.6M (-43%) | `rule:current-operations` | E62 -$60.9M; G62 -$9.0M; M62 -$7.0M |
| 2553 | Fresno, CA | city | 2022→2023 | spend: other | $185.3M | $257.7M | $72.4M (+39%) | `rule:current-operations` | E89 +$62.8M; E01 +$4.6M; E66 +$4.5M |
| 2554 | Arkansas | state+local | 2021→2022 | spend: parks_recreation | $273.7M | $346.1M | $72.4M (+26%) | `rule:current-operations` | F61 +$40.0M; E61 +$37.7M; G61 -$5.2M |
| 2555 | San Diego, CA | city | 2014→2015 | spend: highways | $155.5M | $227.9M | $72.3M (+47%) | `rule:current-operations` | E44 +$54.9M; F44 +$16.9M; L44 +$524K |
| 2563 | Virginia | state | 2012→2013 | spend: parks_recreation | $190.4M | $118.4M | -$72.0M (-38%) | `rule:current-operations` | M61 -$76.8M; E61 +$3.1M; G61 +$1.9M |
| 2565 | El Paso, TX | city | 2022→2023 | spend: other | $237.8M | $309.7M | $71.9M (+30%) | `rule:current-operations` | E89 +$39.4M; F89 +$16.0M; F01 +$12.6M |
| 2568 | Milwaukee, WI | city | 2019→2020 | spend: other | $106.9M | $178.6M | $71.6M (+67%) | `rule:current-operations` | E89 +$65.8M; G89 +$16.4M; E52 -$6.2M |
| 2571 | West Virginia | state+local | 2022→2023 | spend: parks_recreation | $248.3M | $319.9M | $71.6M (+29%) | `rule:current-operations` | E61 +$52.6M; F61 +$19.0M |
| 2574 | New Jersey | state | 2013→2014 | spend: sewerage_solid_waste | $124.6M | $195.9M | $71.3M (+57%) | `rule:current-operations` | E80 +$78.5M; M80 -$9.0M; G81 +$1.7M |
| 2578 | District of Columbia | state+local | 2021→2022 | spend: higher_education | $167.9M | $238.9M | $71.0M (+42%) | `rule:current-operations` | J19 +$46.5M; E18 +$20.0M; F18 +$4.9M |
| 2583 | Denver, CO | city | 2019→2020 | spend: sewerage_solid_waste | $207.2M | $278.1M | $70.9M (+34%) | `rule:current-operations` | M80 +$76.7M; F80 -$19.9M; E80 +$10.7M |
| 2584 | Minneapolis, MN | city | 2013→2014 | spend: sewerage_solid_waste | $177.3M | $106.5M | -$70.9M (-40%) | `rule:current-operations` | M80 -$52.1M; F80 -$15.2M; E81 -$4.4M |
| 2588 | Maryland | state | 2021→2022 | spend: parks_recreation | $148.1M | $218.6M | $70.5M (+48%) | `rule:current-operations` | M61 +$60.2M; F61 +$14.8M; E61 -$3.5M |
| 2594 | Montana | state+local | 2016→2017 | spend: natural_resources | $261.2M | $331.3M | $70.1M (+27%) | `rule:current-operations` | E59 +$71.0M; G59 -$1.3M; F59 +$326K |
| 2597 | Montana | state | 2016→2017 | spend: health | $220.8M | $290.7M | $69.9M (+32%) | `rule:current-operations` | E32 +$75.0M; M32 -$3.1M; G32 -$2.2M |
| 2601 | Louisville, KY | city | 2015→2016 | spend: other | $259.2M | $329.0M | $69.8M (+27%) | `rule:current-operations` | E89 +$112.6M; M89 -$42.7M; G89 +$10.9M |
| 2611 | San Diego, CA | city | 2021→2022 | spend: fire | $254.0M | $323.2M | $69.2M (+27%) | `rule:current-operations` | E24 +$76.2M; G24 -$4.4M; F24 -$2.6M |
| 2613 | Idaho | state | 2021→2022 | spend: health | $222.2M | $291.2M | $69.0M (+31%) | `rule:current-operations` | E32 +$35.9M; M32 +$30.0M; F32 +$3.9M |
| 2614 | South Carolina | state | 2022→2023 | spend: police | $254.1M | $323.0M | $68.9M (+27%) | `rule:current-operations` | E62 +$63.2M; M62 +$4.1M; F62 +$1.7M |
| 2621 | North Dakota | state | 2015→2016 | spend: natural_resources | $210.3M | $141.8M | -$68.5M (-33%) | `rule:current-operations` | E59 -$71.7M; F59 +$4.2M; G59 -$1.4M |
| 2622 | Maine | state | 2022→2023 | spend: natural_resources | $228.3M | $296.7M | $68.5M (+30%) | `rule:current-operations` | E59 +$52.7M; F59 +$14.7M; M59 +$1.0M |
| 2623 | Memphis, TN | city | 2023→2024 | rev: federal_aid | $128.7M | $60.4M | -$68.3M (-53%) | `finding:memphis-2024-revenue` | B89 -$68.3M |
| 2626 | Maine | state+local | 2022→2023 | spend: natural_resources | $231.2M | $299.3M | $68.1M (+29%) | `rule:current-operations` | E59 +$53.7M; F59 +$14.5M |
| 2630 | Arkansas | state | 2023→2024 | spend: sewerage_solid_waste | $27.1M | $95.0M | $68.0M (+251%) | `rule:current-operations` | M80 +$66.5M; E81 +$1.5M |
| 2631 | Montana | state | 2016→2017 | spend: natural_resources | $217.5M | $285.4M | $67.9M (+31%) | `rule:current-operations` | E59 +$68.5M; G59 -$1.8M; M59 +$995K |
| 2635 | Illinois | state | 2016→2017 | spend: natural_resources | $169.9M | $237.6M | $67.7M (+40%) | `rule:current-operations` | M59 +$48.3M; E59 +$12.9M; G59 +$6.4M |
| 2641 | Milwaukee, WI | city | 2015→2016 | spend: government_administration | $193.0M | $260.0M | $67.0M (+35%) | `rule:current-operations` | E23 +$63.1M; E29 +$3.6M; E25 -$2.9M |
| 2642 | Anchorage, AK | city | 2011→2012 | spend: other | $77.7M | $144.6M | $66.9M (+86%) | `rule:current-operations` | E89 +$82.2M; F89 -$10.6M; G89 +$10.1M |
| 2647 | Nashville, TN | city | 2016→2017 | spend: other | $232.6M | $299.2M | $66.6M (+29%) | `rule:current-operations` | M92 +$33.5M; E89 +$27.0M; F52 -$4.2M |
| 2650 | Seattle, WA | city | 2021→2022 | spend: housing_community_development | $227.8M | $294.1M | $66.3M (+29%) | `rule:current-operations` | E50 +$66.6M; F50 -$241K |
| 2651 | South Carolina | state | 2016→2017 | spend: natural_resources | $197.7M | $263.9M | $66.2M (+33%) | `rule:current-operations` | M59 +$34.9M; E59 +$20.2M; G59 +$9.4M |
| 2656 | Hawaii | state+local | 2023→2024 | spend: natural_resources | $159.4M | $225.1M | $65.7M (+41%) | `rule:current-operations` | E59 +$43.6M; F59 +$22.2M |
| 2657 | Arizona | state | 2016→2017 | spend: hospitals | $73.2M | $7.5M | -$65.7M (-90%) | `rule:current-operations` | E36 -$61.5M; M36 -$4.1M; G36 -$156K |
| 2660 | Maine | state | 2023→2024 | spend: health | $204.3M | $269.9M | $65.6M (+32%) | `rule:current-operations` | E32 +$63.6M; M32 +$2.2M; F32 -$142K |
| 2661 | Ohio | state | 2021→2022 | spend: housing_community_development | $181.6M | $247.2M | $65.6M (+36%) | `rule:current-operations` | E50 +$48.7M; M50 +$16.9M |
| 2664 | South Carolina | state | 2021→2022 | spend: police | $188.5M | $254.1M | $65.5M (+35%) | `rule:current-operations` | E62 +$65.8M; M62 -$1.1M; F62 +$1.0M |
| 2666 | Boston, MA | city | 2020→2021 | spend: hospitals | $261.1M | $326.6M | $65.5M (+25%) | `rule:current-operations` | E36 +$64.6M; G36 +$878K |
| 2667 | Oklahoma City, OK | city | 2021→2022 | spend: highways | $67.2M | $132.7M | $65.5M (+98%) | `rule:current-operations` | E44 +$34.0M; F44 +$31.5M |
| 2673 | Vermont | state | 2020→2021 | spend: police | $103.3M | $168.6M | $65.3M (+63%) | `rule:current-operations` | E62 +$64.4M; M62 +$552K; G62 +$368K |
| 2680 | Seattle, WA | city | 2014→2015 | spend: parks_recreation | $160.2M | $225.2M | $65.0M (+41%) | `rule:current-operations` | E61 +$54.2M; F61 +$12.3M; G61 -$1.2M |
| 2685 | Boston, MA | city | 2016→2017 | spend: public_welfare | $68.2M | $3.3M | -$64.9M (-95%) | `rule:current-operations` | L67 -$64.3M; E79 -$626K; G79 +$29K |
| 2693 | New Jersey | state | 2014→2015 | spend: sewerage_solid_waste | $195.9M | $131.4M | -$64.5M (-33%) | `rule:current-operations` | E80 -$78.7M; M81 +$6.2M; F81 +$4.9M |
| 2695 | Florida | state | 2014→2015 | spend: sewerage_solid_waste | $206.8M | $271.2M | $64.4M (+31%) | `rule:current-operations` | M80 +$82.3M; E81 -$11.9M; F81 -$4.6M |
| 2704 | Kentucky | state | 2021→2022 | spend: parks_recreation | $92.8M | $156.8M | $64.1M (+69%) | `rule:current-operations` | E61 +$57.3M; M61 +$6.7M; F61 +$550K |
| 2705 | South Dakota | state | 2016→2017 | spend: health | $151.3M | $87.2M | -$64.1M (-42%) | `rule:current-operations` | E32 -$57.1M; M32 -$9.4M; F32 +$1.7M |
| 2706 | Atlanta, GA | city | 2023→2024 | spend: police | $244.4M | $308.4M | $64.0M (+26%) | `rule:current-operations` | E62 +$56.6M; F62 +$7.4M |
| 2709 | Connecticut | state | 2023→2024 | spend: natural_resources | $241.4M | $305.3M | $63.9M (+26%) | `rule:current-operations` | M59 +$32.3M; E59 +$26.3M; F59 +$5.2M |
| 2710 | Fort Worth, TX | city | 2021→2022 | spend: housing_community_development | $91.5M | $155.3M | $63.8M (+70%) | `rule:current-operations` | E50 +$63.8M |
| 2715 | Oregon | state | 2022→2023 | spend: housing_community_development | $202.2M | $265.8M | $63.6M (+31%) | `rule:current-operations` | E50 +$75.4M; M50 -$11.8M |
| 2721 | Vermont | state+local | 2020→2021 | spend: police | $219.4M | $282.7M | $63.3M (+29%) | `rule:current-operations` | E62 +$63.4M; G62 -$303K; F62 +$157K |
| 2722 | Memphis, TN | city | 2022→2023 | spend: housing_community_development | $88.3M | $151.6M | $63.2M (+72%) | `rule:current-operations` | E50 +$63.9M; F50 -$701K |
| 2724 | New Hampshire | state+local | 2020→2021 | spend: health | $156.5M | $219.6M | $63.2M (+40%) | `rule:current-operations` | E32 +$62.5M; G32 +$640K |
| 2725 | Nashville, TN | city | 2023→2024 | spend: health | $102.7M | $165.8M | $63.1M (+61%) | `rule:current-operations` | E32 +$63.1M; F32 +$86K |
| 2735 | Jacksonville, FL | city | 2012→2013 | spend: government_administration | $136.2M | $73.4M | -$62.8M (-46%) | `rule:current-operations` | E23 -$42.6M; E29 -$8.2M; M23 -$5.1M |
| 2736 | New Hampshire | state | 2020→2021 | spend: health | $140.5M | $203.3M | $62.8M (+45%) | `rule:current-operations` | E32 +$61.6M; G32 +$723K; M32 +$402K |
| 2740 | Texas | state | 2022→2023 | spend: sewerage_solid_waste | $237.3M | $174.9M | -$62.4M (-26%) | `rule:current-operations` | E80 -$71.8M; E81 +$7.0M; M81 +$2.2M |
| 2752 | Portland, OR | city | 2023→2024 | spend: parks_recreation | $189.3M | $251.0M | $61.7M (+33%) | `rule:current-operations` | E61 +$39.6M; F61 +$22.1M |
| 2753 | Illinois | state | 2018→2019 | spend: parks_recreation | $228.8M | $290.4M | $61.6M (+27%) | `rule:current-operations` | M61 +$55.3M; E61 +$4.7M; G61 +$3.6M |
| 2756 | Ohio | state | 2014→2015 | spend: sewerage_solid_waste | $132.9M | $194.3M | $61.5M (+46%) | `rule:current-operations` | M80 +$62.0M; E81 -$465K; G81 -$25K |
| 2760 | San Jose, CA | city | 2021→2022 | spend: fire | $198.8M | $260.0M | $61.2M (+31%) | `rule:current-operations` | E24 +$61.2M |
| 2761 | San Diego, CA | city | 2015→2016 | spend: health | $31.6M | $92.8M | $61.2M (+194%) | `rule:current-operations` | E32 +$63.8M; F32 -$2.7M; G32 +$75K |
| 2763 | Minnesota | state | 2013→2014 | spend: housing_community_development | $79.8M | $140.8M | $61.0M (+76%) | `rule:current-operations` | E50 +$56.8M; M50 +$4.1M; G50 +$34K |
| 2766 | Baltimore, MD | city | 2022→2023 | spend: health | $191.0M | $251.7M | $60.7M (+32%) | `rule:current-operations` | E32 +$60.7M; F32 -$8K |
| 2789 | Connecticut | state | 2021→2022 | spend: natural_resources | $182.7M | $242.4M | $59.7M (+33%) | `rule:current-operations` | M59 +$34.9M; E59 +$19.3M; F59 +$10.2M |
| 2794 | Sacramento, CA | city | 2017→2018 | spend: sewerage_solid_waste | $108.1M | $167.6M | $59.5M (+55%) | `rule:current-operations` | M81 +$55.2M; E81 +$5.1M; E80 -$701K |
| 2796 | Atlanta, GA | city | 2022→2023 | spend: sewerage_solid_waste | $84.2M | $24.8M | -$59.3M (-70%) | `rule:current-operations` | E81 -$66.6M; E80 +$6.8M; F81 +$492K |
| 2797 | Dallas, TX | city | 2020→2021 | spend: housing_community_development | $22.8M | $82.1M | $59.3M (+260%) | `rule:current-operations` | E50 +$50.5M; F50 +$8.8M; G50 -$4K |
| 2798 | Texas | state | 2014→2015 | spend: sewerage_solid_waste | $73.8M | $133.1M | $59.3M (+80%) | `rule:current-operations` | E80 +$53.4M; E81 +$6.7M; M81 -$1.4M |
| 2799 | Minnesota | state | 2021→2022 | spend: sewerage_solid_waste | $185.8M | $126.5M | -$59.3M (-32%) | `rule:current-operations` | E80 -$53.1M; G80 -$11.8M; F80 +$11.7M |
| 2800 | Minneapolis, MN | city | 2012→2013 | spend: sewerage_solid_waste | $118.3M | $177.3M | $59.0M (+50%) | `rule:current-operations` | E80 +$54.0M; E81 +$3.3M; F80 +$3.2M |
| 2803 | Fargo, ND | city | 2011→2012 | spend: highways | $91.6M | $32.7M | -$58.9M (-64%) | `rule:current-operations` | E44 -$42.5M; F44 -$16.4M |
| 2804 | Texas | state | 2021→2022 | spend: sewerage_solid_waste | $178.4M | $237.3M | $58.9M (+33%) | `rule:current-operations` | E80 +$54.8M; E81 +$4.2M; F80 +$1.4M |
| 2806 | West Virginia | state+local | 2021→2022 | spend: parks_recreation | $189.5M | $248.3M | $58.8M (+31%) | `rule:current-operations` | E61 +$47.6M; F61 +$14.6M; G61 -$3.5M |
| 2809 | Detroit, MI | city | 2012→2013 | spend: k12_education | $59.2M | $620K | -$58.6M (-99%) | `rule:current-operations` | E12 -$58.6M |
| 2811 | Tucson, AZ | city | 2022→2023 | spend: parks_recreation | $14.3M | $72.6M | $58.4M (+409%) | `rule:current-operations` | E61 +$56.5M; F61 +$1.9M |
| 2817 | Oklahoma City, OK | city | 2022→2023 | spend: fire | $141.1M | $199.3M | $58.2M (+41%) | `rule:current-operations` | E24 +$59.3M; F24 -$1.1M |
| 2818 | Jacksonville, FL | city | 2014→2015 | spend: highways | $91.6M | $33.7M | -$57.8M (-63%) | `rule:current-operations` | E44 -$59.7M; F44 +$1.9M |
| 2819 | Mesa, AZ | city | 2016→2017 | spend: government_administration | $42.4M | $100.1M | $57.7M (+136%) | `rule:current-operations` | E23 +$44.3M; E29 +$10.4M; G23 +$1.9M |
| 2823 | Jacksonville, FL | city | 2013→2014 | spend: government_administration | $73.4M | $131.0M | $57.6M (+78%) | `rule:current-operations` | E23 +$50.8M; E29 +$12.1M; E31 -$11.5M |
| 2825 | Minneapolis, MN | city | 2012→2013 | spend: parks_recreation | $81.8M | $139.3M | $57.5M (+70%) | `rule:current-operations` | E61 +$59.8M; F61 -$2.3M |
| 2826 | Minnesota | state | 2013→2014 | spend: parks_recreation | $216.3M | $273.6M | $57.4M (+27%) | `rule:current-operations` | M61 +$47.1M; E61 +$10.5M; G61 -$2.1M |
| 2827 | Oklahoma City, OK | city | 2013→2014 | spend: other | $202.1M | $144.7M | -$57.4M (-28%) | `rule:current-operations` | E89 -$44.7M; E60 -$24.9M; F60 +$9.4M |
| 2842 | Idaho | state | 2018→2019 | spend: health | $184.9M | $241.6M | $56.7M (+31%) | `rule:current-operations` | E32 +$31.4M; G32 +$23.8M; M32 +$1.5M |
| 2845 | Arizona | state | 2023→2024 | spend: housing_community_development | $165.0M | $221.7M | $56.7M (+34%) | `rule:current-operations` | E50 +$43.4M; M50 +$13.2M; F50 +$127K |
| 2846 | Denver, CO | city | 2011→2012 | spend: housing_community_development | $131.0M | $74.4M | -$56.6M (-43%) | `rule:current-operations` | E50 -$42.1M; F50 -$14.5M |
| 2847 | Atlanta, GA | city | 2016→2017 | spend: police | $184.1M | $240.7M | $56.6M (+31%) | `rule:current-operations` | E62 +$48.8M; G62 +$8.0M; F62 -$211K |
| 2848 | Los Angeles, CA | city | 2019→2020 | spend: housing_community_development | $213.3M | $269.9M | $56.6M (+27%) | `rule:current-operations` | E50 +$61.1M; M50 -$4.5M |
| 2852 | Jacksonville, FL | city | 2013→2014 | spend: highways | $148.0M | $91.6M | -$56.4M (-38%) | `rule:current-operations` | E44 -$46.3M; F44 -$10.2M |
| 2853 | Rhode Island | state+local | 2023→2024 | spend: hospitals | $69.4M | $125.8M | $56.4M (+81%) | `rule:current-operations` | E36 +$56.3M; F36 +$111K |
| 2854 | Rhode Island | state | 2023→2024 | spend: hospitals | $69.4M | $125.8M | $56.4M (+81%) | `rule:current-operations` | E36 +$56.3M; F36 +$111K |
| 2855 | Philadelphia, PA | city | 2020→2021 | spend: natural_resources | $0K | $56.4M | $56.4M (new) | `rule:current-operations` | E59 +$56.4M |
| 2859 | New Orleans, LA | city | 2019→2020 | spend: parks_recreation | $123.6M | $67.5M | -$56.1M (-45%) | `rule:current-operations` | E61 -$47.8M; F61 -$8.2M; G61 -$132K |
| 2862 | New Mexico | state+local | 2018→2019 | spend: housing_community_development | $126.7M | $182.7M | $56.0M (+44%) | `rule:current-operations` | E50 +$48.6M; F50 +$7.4M; G50 -$43K |
| 2867 | District of Columbia | state+local | 2017→2018 | spend: corrections | $197.2M | $252.8M | $55.6M (+28%) | `rule:current-operations` | E04 +$56.3M; F04 -$729K; G04 +$51K |
| 2869 | Texas | state | 2018→2019 | spend: sewerage_solid_waste | $79.0M | $134.4M | $55.4M (+70%) | `rule:current-operations` | E80 +$51.7M; E81 +$3.5M; F81 +$253K |
| 2870 | Nevada | state | 2021→2022 | spend: housing_community_development | $21.2M | $76.5M | $55.3M (+261%) | `rule:current-operations` | M50 +$44.8M; E50 +$10.5M; F50 +$10K |
| 2871 | Phoenix, AZ | city | 2018→2019 | spend: parks_recreation | $176.7M | $231.9M | $55.2M (+31%) | `rule:current-operations` | E61 +$37.3M; F61 +$18.6M; G61 -$630K |
| 2879 | Denver, CO | city | 2021→2022 | spend: fire | $124.6M | $179.2M | $54.6M (+44%) | `rule:current-operations` | E24 +$51.0M; F24 +$3.7M |
| 2885 | Idaho | state+local | 2016→2017 | spend: fire | $173.4M | $227.7M | $54.3M (+31%) | `rule:current-operations` | E24 +$40.5M; G24 +$9.2M; F24 +$4.6M |
| 2896 | Florida | state | 2022→2023 | spend: parks_recreation | $198.4M | $252.3M | $53.8M (+27%) | `rule:current-operations` | E61 +$45.3M; F61 +$8.6M |
| 2900 | Philadelphia, PA | city | 2014→2015 | spend: fire | $206.9M | $260.7M | $53.8M (+26%) | `rule:current-operations` | E24 +$53.6M; F24 +$170K |
| 2902 | Jacksonville, FL | city | 2018→2019 | spend: corrections | $54.0M | $236K | -$53.8M (-100%) | `rule:current-operations` | E04 -$53.8M |
| 2910 | Columbus, OH | city | 2012→2013 | spend: fire | $183.2M | $236.5M | $53.3M (+29%) | `rule:current-operations` | E24 +$50.0M; F24 +$4.3M; G24 -$1.0M |
| 2911 | Charlotte, NC | city | 2012→2013 | spend: parks_recreation | $28.1M | $81.2M | $53.1M (+189%) | `rule:current-operations` | E61 +$49.0M; M61 +$4.9M; F61 -$920K |
| 2914 | Idaho | state+local | 2018→2019 | spend: fire | $196.4M | $249.2M | $52.8M (+27%) | `rule:current-operations` | E24 +$48.2M; F24 +$2.6M; G24 +$2.0M |
| 2915 | Hawaii | state | 2023→2024 | spend: natural_resources | $146.9M | $199.6M | $52.7M (+36%) | `rule:current-operations` | E59 +$42.2M; F59 +$13.5M; M59 -$3.0M |
| 2916 | Nebraska | state+local | 2014→2015 | spend: housing_community_development | $163.6M | $216.3M | $52.6M (+32%) | `rule:current-operations` | E50 +$49.9M; F50 +$3.9M; G50 -$1.1M |
| 2919 | Tennessee | state | 2023→2024 | spend: parks_recreation | $171.4M | $223.9M | $52.5M (+31%) | `rule:current-operations` | E61 +$40.9M; M61 +$14.3M; F61 -$2.7M |
| 2920 | Louisville, KY | city | 2021→2022 | spend: parks_recreation | $17.3M | $69.6M | $52.3M (+302%) | `rule:current-operations` | E61 +$56.1M; G61 -$3.8M; F61 +$91K |
| 2921 | District of Columbia | state+local | 2016→2017 | spend: corrections | $144.9M | $197.2M | $52.3M (+36%) | `rule:current-operations` | E04 +$54.0M; F04 -$1.6M; E05 -$178K |
| 2923 | Maine | state | 2014→2015 | spend: hospitals | $146.1M | $94.0M | -$52.1M (-36%) | `rule:current-operations` | E36 -$52.1M; G36 -$26K |
| 2924 | Charleston, WV | city | 2022→2023 | SPENDING TOTAL | $148.2M | $200.2M | $52.0M (+35%) | `rule:current-operations` | E24 +$21.2M; E62 +$19.7M; F89 -$11.4M |
| 2925 | New Hampshire | state+local | 2021→2022 | spend: natural_resources | $49.0M | $100.8M | $51.8M (+106%) | `rule:current-operations` | E59 +$44.9M; F59 +$9.8M; G59 -$2.9M |
| 2926 | Oklahoma City, OK | city | 2013→2014 | spend: government_administration | $53.0M | $104.7M | $51.7M (+98%) | `rule:current-operations` | E29 +$43.4M; E23 +$9.7M; F29 -$2.0M |
| 2932 | Jacksonville, FL | city | 2021→2022 | spend: sewerage_solid_waste | $201.0M | $252.5M | $51.5M (+26%) | `rule:current-operations` | E80 +$39.2M; E81 +$12.3M; F80 +$53K |
| 2934 | Milwaukee, WI | city | 2013→2014 | spend: highways | $126.6M | $178.0M | $51.4M (+41%) | `rule:current-operations` | E44 +$40.7M; F44 +$10.6M |
| 2937 | Minneapolis, MN | city | 2014→2015 | spend: housing_community_development | $148.4M | $199.6M | $51.3M (+35%) | `rule:current-operations` | E50 +$51.3M |
| 2938 | San Antonio, TX | city | 2018→2019 | spend: k12_education | $52.2M | $103.4M | $51.3M (+98%) | `rule:current-operations` | E12 +$50.4M; F12 +$520K; G12 +$365K |
| 2945 | Arkansas | state+local | 2018→2019 | spend: housing_community_development | $198.0M | $248.9M | $50.9M (+26%) | `rule:current-operations` | E50 +$34.4M; F50 +$17.8M; G50 -$1.2M |
| 2946 | Tucson, AZ | city | 2012→2013 | spend: housing_community_development | $74.3M | $125.2M | $50.9M (+68%) | `rule:current-operations` | E50 +$52.4M; F50 -$1.5M; G50 -$7K |
| 2947 | Colorado | state | 2016→2017 | spend: police | $192.4M | $243.3M | $50.9M (+26%) | `rule:current-operations` | E62 +$49.4M; M62 +$1.6M; G62 -$1.0M |
| 2950 | Ohio | state | 2022→2023 | spend: parks_recreation | $117.4M | $168.2M | $50.8M (+43%) | `rule:current-operations` | E61 +$29.7M; F61 +$21.3M; M61 -$171K |
| 2953 | South Dakota | state | 2020→2021 | spend: health | $106.0M | $156.6M | $50.7M (+48%) | `rule:current-operations` | E32 +$49.5M; F32 +$968K; M32 +$215K |
| 2957 | New Orleans, LA | city | 2015→2016 | spend: police | $136.6M | $86.1M | -$50.5M (-37%) | `rule:current-operations` | E62 -$53.0M; F62 +$2.5M |
| 2958 | Albuquerque, NM | city | 2018→2019 | spend: housing_community_development | $0K | $50.4M | $50.4M (new) | `rule:current-operations` | E50 +$44.1M; F50 +$6.3M |
| 2959 | Oklahoma City, OK | city | 2015→2016 | spend: other | $190.5M | $240.9M | $50.4M (+26%) | `rule:current-operations` | E89 +$47.8M; G89 +$6.7M; F60 -$6.6M |
| 2961 | Sacramento, CA | city | 2019→2020 | spend: sewerage_solid_waste | $171.3M | $121.0M | -$50.3M (-29%) | `rule:current-operations` | M81 -$55.2M; E80 +$3.2M; E81 +$1.9M |
| 2962 | Salt Lake City, UT | city | 2021→2022 | spend: health | $58.1M | $7.8M | -$50.3M (-87%) | `rule:current-operations` | E32 -$49.8M; M32 -$246K; G32 -$208K |
| 2964 | New Hampshire | state | 2021→2022 | spend: natural_resources | $45.4M | $95.6M | $50.2M (+111%) | `rule:current-operations` | E59 +$43.9M; F59 +$9.1M; G59 -$2.9M |
| 2968 | Oklahoma City, OK | city | 2014→2015 | spend: government_administration | $104.7M | $54.6M | -$50.2M (-48%) | `rule:current-operations` | E29 -$42.5M; E23 -$10.3M; E25 +$2.7M |
| 2970 | Tucson, AZ | city | 2016→2017 | spend: police | $155.9M | $206.0M | $50.1M (+32%) | `rule:current-operations` | E62 +$48.8M; G62 +$1.3M |
| 2971 | Virginia | state | 2014→2015 | spend: sewerage_solid_waste | $53.7M | $3.6M | -$50.1M (-93%) | `rule:current-operations` | E80 -$39.6M; M80 -$7.3M; M81 -$1.9M |
| 2972 | Virginia | state | 2018→2019 | spend: housing_community_development | $163.9M | $213.9M | $50.1M (+31%) | `rule:current-operations` | E50 +$42.1M; M50 +$7.9M; F50 +$31K |
| 2975 | Tucson, AZ | city | 2016→2017 | spend: other | $132.6M | $82.6M | -$50.0M (-38%) | `rule:current-operations` | E89 -$48.1M; F89 -$6.6M; E01 +$6.3M |
| 2982 | San Antonio, TX | city | 2019→2020 | spend: housing_community_development | $68.7M | $118.2M | $49.5M (+72%) | `rule:current-operations` | E50 +$49.9M; F50 -$731K; G50 +$323K |
| 2983 | New Orleans, LA | city | 2019→2020 | spend: highways | $83.2M | $33.8M | -$49.4M (-59%) | `rule:current-operations` | E44 -$49.4M |
| 3010 | El Paso, TX | city | 2020→2021 | spend: fire | $109.7M | $157.3M | $47.7M (+43%) | `rule:current-operations` | E24 +$41.8M; F24 +$10.3M; G24 -$4.5M |
| 3017 | Atlanta, GA | city | 2023→2024 | spend: parks_recreation | $80.1M | $127.5M | $47.4M (+59%) | `rule:current-operations` | E61 +$59.2M; F61 -$11.8M |
| 3018 | Albuquerque, NM | city | 2022→2023 | spend: other | $82.9M | $130.2M | $47.3M (+57%) | `rule:current-operations` | L89 +$42.7M; E60 +$1.8M; E01 +$1.7M |
| 3028 | San Antonio, TX | city | 2019→2020 | spend: government_administration | $142.7M | $189.3M | $46.6M (+33%) | `rule:current-operations` | E23 +$41.6M; E29 +$3.3M; F23 -$2.7M |
| 3037 | San Antonio, TX | city | 2014→2015 | spend: highways | $97.7M | $144.0M | $46.3M (+47%) | `rule:current-operations` | E44 +$32.1M; G44 +$14.3M |
| 3044 | Oklahoma City, OK | city | 2014→2015 | spend: other | $144.7M | $190.5M | $45.8M (+32%) | `rule:current-operations` | E89 +$34.4M; F01 +$21.3M; F60 -$8.6M |
| 3053 | Louisville, KY | city | 2016→2017 | spend: k12_education | $7.8M | $53.3M | $45.6M (+585%) | `rule:current-operations` | E12 +$35.1M; G12 +$10.1M; F12 +$319K |
| 3058 | Denver, CO | city | 2013→2014 | spend: housing_community_development | $83.1M | $128.2M | $45.1M (+54%) | `rule:current-operations` | E50 +$45.1M |
| 3059 | Fort Worth, TX | city | 2020→2021 | spend: other | $173.6M | $218.6M | $45.0M (+26%) | `rule:current-operations` | E89 +$31.2M; F01 +$9.7M; F89 +$6.6M |
| 3064 | Mesa, AZ | city | 2023→2024 | spend: fire | $94.9M | $139.6M | $44.6M (+47%) | `rule:current-operations` | E24 +$46.5M; F24 -$1.8M |
| 3070 | San Jose, CA | city | 2018→2019 | spend: highways | $57.3M | $101.7M | $44.4M (+78%) | `rule:current-operations` | M44 +$16.9M; E44 +$16.6M; F44 +$10.9M |
| 3077 | Atlanta, GA | city | 2021→2022 | spend: government_administration | $110.2M | $154.3M | $44.1M (+40%) | `rule:current-operations` | F23 +$19.0M; E29 +$9.6M; E25 +$7.6M |
| 3078 | Cheyenne, WY | city | 2013→2014 | REVENUE TOTAL | $92.7M | $136.8M | $44.1M (+48%) | `rule:unexplained` | D30 +$16.6M; B91 +$15.2M; A81 +$7.3M |
| 3084 | San Antonio, TX | city | 2020→2021 | spend: health | $39.8M | $83.4M | $43.6M (+109%) | `rule:current-operations` | E32 +$41.7M; F32 +$2.6M; G32 -$703K |
| 3086 | San Jose, CA | city | 2015→2016 | spend: housing_community_development | $14.4M | $57.9M | $43.5M (+303%) | `rule:current-operations` | E50 +$46.3M; F50 -$2.7M; G50 -$39K |
| 3090 | San Jose, CA | city | 2019→2020 | spend: fire | $154.5M | $111.1M | -$43.4M (-28%) | `rule:current-operations` | E24 -$43.4M |
| 3096 | New Orleans, LA | city | 2015→2016 | spend: highways | $100.4M | $57.3M | -$43.2M (-43%) | `rule:current-operations` | E44 -$28.9M; F44 -$14.2M |
| 3098 | Indianapolis, IN | city | 2014→2015 | spend: parks_recreation | $68.2M | $111.3M | $43.2M (+63%) | `rule:current-operations` | E61 +$28.0M; F61 +$9.0M; G61 +$6.2M |
| 3101 | San Diego, CA | city | 2016→2017 | spend: health | $92.8M | $49.7M | -$43.0M (-46%) | `rule:current-operations` | E32 -$52.2M; M32 +$9.6M; F32 -$259K |
| 3103 | Houston, TX | city | 2013→2014 | spend: health | $79.9M | $122.9M | $43.0M (+54%) | `rule:current-operations` | E32 +$43.6M; F32 -$617K; G32 +$38K |
| 3108 | Detroit, MI | city | 2012→2013 | spend: health | $71.6M | $29.0M | -$42.6M (-60%) | `rule:current-operations` | E32 -$42.1M; F32 -$486K; G32 -$4K |
| 3112 | Mesa, AZ | city | 2016→2017 | spend: other | $99.0M | $56.5M | -$42.5M (-43%) | `rule:current-operations` | F89 -$29.3M; E89 -$22.9M; G89 +$9.1M |
| 3114 | San Antonio, TX | city | 2021→2022 | spend: parks_recreation | $163.3M | $205.5M | $42.2M (+26%) | `rule:current-operations` | E61 +$30.6M; F61 +$11.6M |
| 3133 | El Paso, TX | city | 2017→2018 | spend: highways | $38.5M | $80.0M | $41.5M (+108%) | `rule:current-operations` | E44 +$22.5M; F44 +$11.6M; G44 +$7.9M |
| 3136 | Fresno, CA | city | 2021→2022 | spend: housing_community_development | $32.9M | $74.4M | $41.5M (+126%) | `rule:current-operations` | E50 +$38.1M; F50 +$7.0M; G50 -$3.7M |
| 3144 | Virginia Beach, VA | city | 2016→2017 | spend: parks_recreation | $147.6M | $106.8M | -$40.8M (-28%) | `rule:current-operations` | E61 -$39.9M; F61 -$888K |
| 3146 | Phoenix, AZ | city | 2021→2022 | spend: government_administration | $122.8M | $163.5M | $40.7M (+33%) | `rule:current-operations` | E29 +$25.8M; E23 +$5.8M; F23 +$5.5M |
| 3150 | Anchorage, AK | city | 2011→2012 | spend: highways | $74.1M | $114.7M | $40.6M (+55%) | `rule:current-operations` | G44 +$51.2M; F44 -$43.8M; E44 +$33.1M |
| 3151 | Albuquerque, NM | city | 2018→2019 | spend: government_administration | $96.0M | $55.4M | -$40.6M (-42%) | `rule:current-operations` | E29 -$15.5M; E23 -$13.5M; G31 -$6.0M |
| 3160 | Milwaukee, WI | city | 2022→2023 | spend: government_administration | $160.6M | $120.3M | -$40.3M (-25%) | `rule:current-operations` | E23 -$37.2M; F31 -$6.3M; E29 +$5.0M |
| 3161 | Fort Worth, TX | city | 2020→2021 | spend: housing_community_development | $51.3M | $91.5M | $40.2M (+78%) | `rule:current-operations` | E50 +$40.2M |
| 3162 | Philadelphia, PA | city | 2015→2016 | spend: k12_education | $64.0M | $104.2M | $40.2M (+63%) | `rule:current-operations` | M12 +$40.2M |
| 3164 | Albuquerque, NM | city | 2023→2024 | spend: other | $130.2M | $170.4M | $40.2M (+31%) | `rule:current-operations` | F89 +$25.2M; E01 +$13.7M; L89 +$8.2M |
| 3167 | New Orleans, LA | city | 2016→2017 | spend: sewerage_solid_waste | $138.4M | $178.5M | $40.1M (+29%) | `rule:current-operations` | E80 +$43.8M; E81 -$3.8M |
| 3170 | Detroit, MI | city | 2019→2020 | spend: health | $35.9M | $75.8M | $40.0M (+112%) | `rule:current-operations` | E32 +$39.9M; G32 +$54K |
| 3174 | San Jose, CA | city | 2017→2018 | spend: highways | $97.0M | $57.3M | -$39.7M (-41%) | `rule:current-operations` | E44 -$20.8M; M44 -$16.9M; F44 -$2.0M |
| 3180 | Sacramento, CA | city | 2012→2013 | spend: sewerage_solid_waste | $122.7M | $83.3M | -$39.4M (-32%) | `rule:current-operations` | M80 -$35.5M; M81 -$6.9M; E80 +$2.9M |
| 3181 | Atlanta, GA | city | 2015→2016 | spend: highways | $51.8M | $91.2M | $39.3M (+76%) | `rule:current-operations` | E44 +$27.8M; F44 +$27.1M; G44 -$15.6M |
| 3182 | Louisville, KY | city | 2014→2015 | spend: highways | $94.1M | $54.8M | -$39.3M (-42%) | `rule:current-operations` | E44 -$22.9M; F44 -$13.5M; G44 -$2.8M |
| 3190 | Virginia Beach, VA | city | 2013→2014 | spend: parks_recreation | $101.7M | $140.8M | $39.1M (+38%) | `rule:current-operations` | E61 +$37.0M; F61 +$2.1M; G61 -$35K |
| 3204 | Columbus, OH | city | 2015→2016 | spend: government_administration | $116.3M | $154.9M | $38.6M (+33%) | `rule:current-operations` | E29 +$18.0M; E23 +$17.4M; G23 -$5.8M |
| 3213 | Fresno, CA | city | 2020→2021 | spend: government_administration | $48.0M | $86.2M | $38.2M (+79%) | `rule:current-operations` | E29 +$26.2M; E23 +$8.8M; E25 +$2.8M |
| 3214 | Memphis, TN | city | 2022→2023 | spend: parks_recreation | $80.8M | $118.9M | $38.1M (+47%) | `rule:current-operations` | E61 +$28.3M; F61 +$9.9M |
| 3224 | Denver, CO | city | 2015→2016 | spend: corrections | $95.1M | $132.8M | $37.7M (+40%) | `rule:current-operations` | E04 +$37.7M; G04 -$50K |
| 3227 | Boston, MA | city | 2021→2022 | spend: housing_community_development | $119.7M | $157.2M | $37.6M (+31%) | `rule:current-operations` | E50 +$37.3M; F50 +$299K |
| 3233 | Detroit, MI | city | 2013→2014 | spend: highways | $125.9M | $88.5M | -$37.4M (-30%) | `rule:current-operations` | E44 -$77.5M; F44 +$37.4M; G44 +$2.7M |
| 3236 | Wichita, KS | city | 2022→2023 | spend: health | $3.2M | $40.3M | $37.1M (+1174%) | `rule:current-operations` | E32 +$37.1M |
| 3245 | Boise, ID | city | 2022→2023 | spend: sewerage_solid_waste | $113.9M | $150.5M | $36.6M (+32%) | `rule:current-operations` | E80 +$30.7M; F80 +$3.9M; E81 +$2.0M |
| 3254 | Indianapolis, IN | city | 2011→2012 | spend: housing_community_development | $136.5M | $100.3M | -$36.2M (-27%) | `rule:current-operations` | E50 -$16.1M; F50 -$10.6M; M50 -$9.2M |
| 3256 | Oklahoma City, OK | city | 2018→2019 | spend: other | $120.2M | $156.3M | $36.1M (+30%) | `rule:current-operations` | E89 +$23.2M; F01 +$11.2M; G89 -$3.1M |
| 3264 | Charlotte, NC | city | 2022→2023 | spend: government_administration | $101.5M | $137.3M | $35.8M (+35%) | `rule:current-operations` | E29 +$14.8M; F29 +$12.5M; E23 +$6.5M |
| 3268 | Oklahoma City, OK | city | 2019→2020 | spend: highways | $81.4M | $117.1M | $35.7M (+44%) | `rule:current-operations` | E44 +$22.8M; F44 +$12.2M; G44 +$680K |
| 3270 | Detroit, MI | city | 2019→2020 | spend: government_administration | $130.8M | $95.2M | -$35.6M (-27%) | `rule:current-operations` | E29 -$45.0M; E25 +$9.8M; E23 -$381K |
| 3272 | Fresno, CA | city | 2022→2023 | spend: government_administration | $24.8M | $60.4M | $35.6M (+143%) | `rule:current-operations` | E29 +$35.6M |
| 3273 | Boston, MA | city | 2015→2016 | spend: highways | $121.9M | $86.3M | -$35.5M (-29%) | `rule:current-operations` | E44 -$22.8M; F44 -$12.8M; G44 +$43K |
| 3279 | Albuquerque, NM | city | 2016→2017 | spend: housing_community_development | $37.2M | $1.9M | -$35.3M (-95%) | `rule:current-operations` | E50 -$35.3M |
| 3281 | Des Moines, IA | city | 2023→2024 | spend: highways | $131.6M | $166.9M | $35.3M (+27%) | `rule:current-operations` | E44 +$35.3M |
| 3285 | Portland, OR | city | 2019→2020 | spend: government_administration | $134.8M | $169.9M | $35.1M (+26%) | `rule:current-operations` | F31 +$14.0M; E23 +$12.8M; E29 +$5.2M |
| 3286 | Chicago, IL | city | 2019→2020 | spend: health | $137.7M | $172.8M | $35.1M (+26%) | `rule:current-operations` | E32 +$35.1M; G32 +$43K |
| 3287 | Seattle, WA | city | 2014→2015 | spend: government_administration | $73.8M | $108.8M | $35.0M (+47%) | `rule:current-operations` | E25 +$27.0M; M25 +$3.2M; E23 +$2.7M |
| 3297 | Detroit, MI | city | 2012→2013 | spend: highways | $91.3M | $125.9M | $34.6M (+38%) | `rule:current-operations` | E44 +$39.0M; F44 -$3.7M; G44 -$669K |
| 3299 | San Antonio, TX | city | 2018→2019 | spend: government_administration | $108.1M | $142.7M | $34.6M (+32%) | `rule:current-operations` | E23 +$21.4M; E29 +$9.1M; E31 +$1.8M |
| 3303 | San Jose, CA | city | 2012→2013 | spend: housing_community_development | $51.0M | $16.7M | -$34.3M (-67%) | `rule:current-operations` | E50 -$26.3M; M50 -$7.5M; F50 -$445K |
| 3310 | Phoenix, AZ | city | 2022→2023 | spend: parks_recreation | $126.8M | $160.7M | $33.8M (+27%) | `rule:current-operations` | E61 +$17.6M; F61 +$16.2M |
| 3313 | Anchorage, AK | city | 2017→2018 | spend: other | $116.6M | $150.3M | $33.7M (+29%) | `rule:current-operations` | E89 +$28.6M; F89 -$19.3M; F60 +$15.1M |
| 3319 | Louisville, KY | city | 2014→2015 | spend: government_administration | $69.0M | $102.4M | $33.4M (+48%) | `rule:current-operations` | E23 +$32.8M; E29 +$1.7M; G29 -$1.2M |
| 3326 | Phoenix, AZ | city | 2019→2020 | spend: government_administration | $121.2M | $154.4M | $33.2M (+27%) | `rule:current-operations` | E29 +$21.4M; E23 +$16.3M; F31 -$4.6M |
| 3333 | Sacramento, CA | city | 2019→2020 | spend: housing_community_development | $44.3M | $77.0M | $32.7M (+74%) | `rule:current-operations` | E50 +$32.7M |
| 3335 | Phoenix, AZ | city | 2023→2024 | spend: k12_education | $35.5M | $3.0M | -$32.6M (-92%) | `rule:current-operations` | E12 -$31.7M; F12 -$901K |
| 3343 | Virginia Beach, VA | city | 2013→2014 | spend: highways | $104.5M | $136.8M | $32.3M (+31%) | `rule:current-operations` | E44 +$19.2M; F44 +$13.1M |
| 3352 | Houston, TX | city | 2012→2013 | spend: health | $111.9M | $79.9M | -$32.0M (-29%) | `rule:current-operations` | E32 -$24.3M; F32 -$6.9M; G32 -$859K |
| 3361 | Memphis, TN | city | 2021→2022 | spend: parks_recreation | $49.1M | $80.8M | $31.6M (+64%) | `rule:current-operations` | E61 +$19.7M; F61 +$11.9M; G61 -$23K |
| 3362 | Tucson, AZ | city | 2023→2024 | spend: parks_recreation | $72.6M | $41.1M | -$31.6M (-43%) | `rule:current-operations` | E61 -$25.5M; F61 -$6.1M |
| 3363 | Columbus, OH | city | 2022→2023 | spend: housing_community_development | $87.3M | $118.9M | $31.6M (+36%) | `rule:current-operations` | E50 +$22.8M; F50 +$8.8M |
| 3368 | Philadelphia, PA | city | 2020→2021 | spend: parks_recreation | $74.6M | $106.1M | $31.4M (+42%) | `rule:current-operations` | E61 +$25.3M; F61 +$5.8M; G61 +$400K |
| 3385 | Columbus, OH | city | 2021→2022 | spend: housing_community_development | $56.4M | $87.3M | $30.9M (+55%) | `rule:current-operations` | E50 +$30.5M; F50 +$446K |
| 3396 | Baltimore, MD | city | 2020→2021 | spend: parks_recreation | $49.1M | $79.8M | $30.7M (+63%) | `rule:current-operations` | E61 +$25.3M; F61 +$5.4M |
| 3397 | Atlanta, GA | city | 2023→2024 | spend: highways | $104.6M | $135.1M | $30.6M (+29%) | `rule:current-operations` | E44 +$23.4M; F44 +$7.1M |
| 3405 | Jacksonville, FL | city | 2013→2014 | spend: health | $48.9M | $79.3M | $30.3M (+62%) | `rule:current-operations` | E32 +$30.1M; G32 +$492K; F32 -$258K |
| 3407 | Fort Worth, TX | city | 2020→2021 | spend: health | $34.7M | $65.0M | $30.3M (+87%) | `rule:current-operations` | E32 +$30.3M |
| 3409 | Kansas City, MO | city | 2023→2024 | spend: government_administration | $86.7M | $116.9M | $30.2M (+35%) | `rule:current-operations` | E29 +$26.8M; E23 +$1.5M; F29 +$1.5M |
| 3416 | Philadelphia, PA | city | 2013→2014 | spend: parks_recreation | $84.2M | $114.2M | $30.1M (+36%) | `rule:current-operations` | E61 +$40.1M; F61 -$9.5M; G61 -$469K |
| 3418 | Philadelphia, PA | city | 2016→2017 | spend: k12_education | $104.2M | $134.2M | $30.0M (+29%) | `rule:current-operations` | M12 +$30.0M |
| 3423 | Salt Lake City, UT | city | 2021→2022 | spend: government_administration | $44.5M | $74.3M | $29.8M (+67%) | `rule:current-operations` | E29 +$17.7M; E31 +$7.3M; E23 +$3.0M |
| 3424 | Louisville, KY | city | 2017→2018 | spend: health | $97.9M | $68.1M | -$29.8M (-30%) | `rule:current-operations` | E32 -$29.4M; F32 -$1.0M; G32 +$600K |
| 3425 | New Orleans, LA | city | 2021→2022 | spend: parks_recreation | $66.5M | $36.8M | -$29.7M (-45%) | `rule:current-operations` | E61 -$29.7M; F61 -$43K |
| 3429 | Virginia Beach, VA | city | 2016→2017 | spend: other | $98.8M | $128.5M | $29.7M (+30%) | `rule:current-operations` | E89 +$37.2M; E60 -$9.5M; F89 +$4.2M |
| 3434 | Portland, ME | city | 2023→2024 | spend: other | $71.4M | $101.0M | $29.6M (+41%) | `rule:current-operations` | E89 +$41.7M; F89 -$34.9M; F01 +$14.7M |
| 3438 | Mesa, AZ | city | 2023→2024 | spend: government_administration | $71.6M | $101.1M | $29.5M (+41%) | `rule:current-operations` | E23 +$32.4M; E25 +$10.0M; E31 -$9.7M (imputed) |
| 3439 | Kansas City, MO | city | 2019→2020 | spend: housing_community_development | $47.5M | $77.0M | $29.5M (+62%) | `rule:current-operations` | E50 +$33.7M; F50 -$4.2M |
| 3440 | Houston, TX | city | 2019→2020 | spend: housing_community_development | $83.7M | $113.0M | $29.4M (+35%) | `rule:current-operations` | E50 +$28.1M; G50 +$1.0M; F50 +$230K |
| 3441 | San Antonio, TX | city | 2013→2014 | spend: government_administration | $81.2M | $110.6M | $29.3M (+36%) | `rule:current-operations` | E31 +$16.6M; E23 +$9.0M; F31 +$3.4M |
| 3443 | Louisville, KY | city | 2017→2018 | spend: highways | $82.6M | $111.9M | $29.2M (+35%) | `rule:current-operations` | E44 +$25.8M; G44 +$2.4M; F44 +$937K |
| 3448 | Louisville, KY | city | 2015→2016 | spend: highways | $54.8M | $83.9M | $29.1M (+53%) | `rule:current-operations` | E44 +$15.7M; F44 +$15.5M; G44 -$2.1M |
| 3449 | San Diego, CA | city | 2013→2014 | spend: health | $5.3M | $34.4M | $29.1M (+547%) | `rule:current-operations` | E32 +$30.1M; F32 -$971K; G32 -$29K |
| 3450 | Seattle, WA | city | 2019→2020 | spend: housing_community_development | $94.1M | $123.1M | $29.0M (+31%) | `rule:current-operations` | E50 +$20.9M; F50 +$6.0M; G50 +$2.2M |
| 3451 | Albuquerque, NM | city | 2012→2013 | spend: sewerage_solid_waste | $91.2M | $120.1M | $29.0M (+32%) | `rule:current-operations` | E80 +$14.0M; E81 +$13.9M; F80 +$1.3M |
| 3469 | Kansas City, MO | city | 2013→2014 | spend: highways | $94.8M | $123.3M | $28.6M (+30%) | `rule:current-operations` | E44 +$24.1M; F44 +$4.4M |
| 3477 | Boston, MA | city | 2020→2021 | spend: housing_community_development | $91.4M | $119.7M | $28.2M (+31%) | `rule:current-operations` | E50 +$23.6M; F50 +$4.7M |
| 3481 | Phoenix, AZ | city | 2018→2019 | spend: k12_education | $30.8M | $2.7M | -$28.1M (-91%) | `rule:current-operations` | E12 -$27.8M; G12 -$237K; F12 -$7K |
| 3485 | Houston, TX | city | 2013→2014 | spend: housing_community_development | $86.0M | $58.0M | -$28.0M (-33%) | `rule:current-operations` | E50 -$26.7M; F50 -$1.5M; G50 +$201K |
| 3488 | Nashville, TN | city | 2012→2013 | spend: health | $86.0M | $58.2M | -$27.8M (-32%) | `rule:current-operations` | E32 -$27.9M; F32 +$100K; G32 +$14K |
| 3490 | Fresno, CA | city | 2012→2013 | spend: government_administration | $15.5M | $43.1M | $27.6M (+178%) | `rule:current-operations` | E29 +$13.6M; E23 +$8.8M; E25 +$4.1M |
| 3496 | Anchorage, AK | city | 2011→2012 | spend: government_administration | $56.7M | $29.2M | -$27.4M (-48%) | `rule:current-operations` | E23 -$22.6M; E31 -$4.1M; E25 -$466K |
| 3500 | Portland, OR | city | 2013→2014 | spend: housing_community_development | $106.7M | $79.5M | -$27.1M (-25%) | `rule:current-operations` | E50 -$20.1M; F50 -$6.8M; G50 -$253K |
| 3509 | Atlanta, GA | city | 2018→2019 | spend: fire | $65.3M | $92.0M | $26.7M (+41%) | `rule:current-operations` | E24 +$19.2M; G24 +$7.7M; F24 -$206K |
| 3510 | Louisville, KY | city | 2020→2021 | spend: health | $87.8M | $114.5M | $26.7M (+30%) | `rule:current-operations` | E32 +$31.0M; G32 -$2.7M; F32 -$1.6M |
| 3528 | El Paso, TX | city | 2017→2018 | spend: government_administration | $51.3M | $25.4M | -$26.0M (-51%) | `rule:current-operations` | E31 -$22.4M; E29 -$3.2M; E23 -$1.9M |
| 3533 | Columbus, OH | city | 2019→2020 | spend: housing_community_development | $35.4M | $61.0M | $25.6M (+72%) | `rule:current-operations` | E50 +$32.6M; F50 -$7.0M |
| 3535 | Louisville, KY | city | 2022→2023 | spend: fire | $77.7M | $103.2M | $25.5M (+33%) | `rule:current-operations` | E24 +$25.9M; F24 -$323K |
| 3538 | Salt Lake City, UT | city | 2015→2016 | spend: police | $57.7M | $83.1M | $25.4M (+44%) | `rule:current-operations` | E62 +$25.4M |
| 3544 | Chicago, IL | city | 2022→2023 | spend: parks_recreation | $33.3M | $58.5M | $25.3M (+76%) | `rule:current-operations` | E61 +$25.3M |
| 3545 | Tucson, AZ | city | 2022→2023 | spend: housing_community_development | $50.4M | $75.6M | $25.3M (+50%) | `rule:current-operations` | E50 +$25.3M; F50 -$26K |
| 3548 | Salt Lake City, UT | city | 2017→2018 | spend: parks_recreation | $9.6M | $34.7M | $25.1M (+262%) | `rule:current-operations` | E61 +$24.2M; G61 +$801K; F61 +$67K |
| 3552 | San Antonio, TX | city | 2013→2014 | spend: k12_education | $62.2M | $37.3M | -$25.0M (-40%) | `rule:current-operations` | E12 -$25.8M; F12 +$600K; G12 +$240K |
| 3554 | Denver, CO | city | 2018→2019 | spend: health | $84.3M | $109.3M | $24.9M (+30%) | `rule:current-operations` | E32 +$46.9M; F32 -$22.0M |
| 3557 | Minneapolis, MN | city | 2013→2014 | spend: government_administration | $60.3M | $35.5M | -$24.8M (-41%) | `rule:current-operations` | E29 -$18.6M; E31 -$6.2M; E23 -$280K |
| 3566 | Mesa, AZ | city | 2017→2018 | spend: sewerage_solid_waste | $94.9M | $119.2M | $24.3M (+26%) | `rule:current-operations` | E80 +$13.4M; F80 +$7.5M; G81 +$3.0M |
| 3578 | Seattle, WA | city | 2011→2012 | spend: housing_community_development | $29.5M | $53.4M | $23.9M (+81%) | `rule:current-operations` | E50 +$24.7M; M50 -$803K |
| 3580 | Omaha, NE | city | 2015→2016 | spend: fire | $74.9M | $98.6M | $23.8M (+32%) | `rule:current-operations` | E24 +$24.1M; G24 -$827K; F24 +$484K |
| 3582 | Atlanta, GA | city | 2022→2023 | spend: highways | $80.8M | $104.6M | $23.7M (+29%) | `rule:current-operations` | E44 +$21.0M; F44 +$2.7M |
| 3585 | Fort Worth, TX | city | 2019→2020 | spend: health | $11.0M | $34.7M | $23.7M (+215%) | `rule:current-operations` | E32 +$23.7M |
| 3589 | Salt Lake City, UT | city | 2016→2017 | spend: sewerage_solid_waste | $19.6M | $43.2M | $23.6M (+120%) | `rule:current-operations` | E81 +$19.4M; F80 +$4.6M (imputed); G80 -$1.6M |
| 3591 | New Orleans, LA | city | 2017→2018 | spend: parks_recreation | $77.0M | $100.5M | $23.5M (+31%) | `rule:current-operations` | E61 +$23.5M |
| 3592 | Fort Worth, TX | city | 2022→2023 | spend: parks_recreation | $71.1M | $94.6M | $23.5M (+33%) | `rule:current-operations` | E61 +$20.4M; F61 +$3.1M |
| 3597 | Atlanta, GA | city | 2017→2018 | spend: parks_recreation | $54.1M | $77.4M | $23.4M (+43%) | `rule:current-operations` | E61 +$17.0M; F61 +$6.3M; G61 +$119K |
| 3598 | Indianapolis, IN | city | 2014→2015 | spend: sewerage_solid_waste | $42.6M | $65.9M | $23.3M (+55%) | `rule:current-operations` | E80 +$22.1M; E81 +$1.2M |
| 3599 | San Diego, CA | city | 2022→2023 | spend: health | $16.8M | $40.1M | $23.2M (+138%) | `rule:current-operations` | E32 +$15.8M; F32 +$7.5M |
| 3601 | Honolulu, HI | city | 2017→2018 | spend: housing_community_development | $71.8M | $95.0M | $23.2M (+32%) | `rule:current-operations` | E50 +$19.2M; G50 +$4.1M; F50 -$70K |
| 3606 | Minneapolis, MN | city | 2021→2022 | spend: health | $18.6M | $41.7M | $23.1M (+124%) | `rule:current-operations` | E32 +$23.1M |
| 3620 | Philadelphia, PA | city | 2021→2022 | spend: natural_resources | $56.4M | $79.0M | $22.6M (+40%) | `rule:current-operations` | E59 +$22.6M |
| 3630 | San Antonio, TX | city | 2011→2012 | spend: government_administration | $66.2M | $88.5M | $22.4M (+34%) | `rule:current-operations` | E23 +$21.6M; E31 -$2.1M; E25 +$1.5M |
| 3638 | Chicago, IL | city | 2022→2023 | spend: natural_resources | $105K | $22.3M | $22.2M (+21150%) | `rule:current-operations` | E59 +$22.2M |
| 3644 | Tucson, AZ | city | 2022→2023 | spend: highways | $49.1M | $71.0M | $22.0M (+45%) | `rule:current-operations` | E44 +$42.7M; F44 -$20.7M |
| 3647 | Baltimore, MD | city | 2015→2016 | spend: parks_recreation | $58.9M | $37.1M | -$21.8M (-37%) | `rule:current-operations` | E61 -$14.3M; F61 -$7.6M |
| 3649 | Atlanta, GA | city | 2017→2018 | spend: sewerage_solid_waste | $55.0M | $76.7M | $21.7M (+40%) | `rule:current-operations` | E81 +$16.7M; E80 +$5.1M |
| 3650 | Columbus, OH | city | 2013→2014 | spend: housing_community_development | $40.4M | $18.7M | -$21.7M (-54%) | `rule:current-operations` | E50 -$11.7M; F50 -$8.3M; G50 -$1.7M |
| 3652 | Bridgeport, CT | city | 2017→2018 | spend: fire | $64.7M | $43.0M | -$21.7M (-34%) | `rule:current-operations` | E24 -$22.1M; F24 +$450K |
| 3665 | San Diego, CA | city | 2017→2018 | spend: natural_resources | $21.4M | $0K | -$21.4M (-100%) | `rule:current-operations` | E59 -$21.2M; M59 -$161K |
| 3666 | Fresno, CA | city | 2023→2024 | spend: government_administration | $60.4M | $81.8M | $21.3M (+35%) | `rule:current-operations` | E25 +$12.4M; E23 +$8.8M; E29 +$150K |
| 3672 | Salt Lake City, UT | city | 2021→2022 | spend: highways | $37.6M | $58.8M | $21.2M (+56%) | `rule:current-operations` | E44 +$18.5M; F44 +$8.2M; G44 -$5.5M |
| 3673 | Charleston, WV | city | 2022→2023 | spend: fire | $26.1M | $47.3M | $21.2M (+81%) | `rule:current-operations` | E24 +$21.2M |
| 3674 | Seattle, WA | city | 2019→2020 | spend: k12_education | $64.9M | $86.1M | $21.2M (+33%) | `rule:current-operations` | E12 +$21.2M; G12 -$3K |
| 3676 | Kansas City, MO | city | 2014→2015 | spend: housing_community_development | $36.5M | $57.5M | $21.0M (+58%) | `rule:current-operations` | E50 +$17.0M; F50 +$4.1M; M50 -$89K |
| 3679 | Anchorage, AK | city | 2013→2014 | spend: parks_recreation | $16.1M | $36.9M | $20.8M (+129%) | `rule:current-operations` | E61 +$19.2M; F61 +$1.6M |
| 3682 | San Antonio, TX | city | 2014→2015 | spend: k12_education | $37.3M | $58.0M | $20.7M (+56%) | `rule:current-operations` | E12 +$20.8M; F12 -$410K; G12 +$335K |
| 3694 | Bridgeport, CT | city | 2018→2019 | spend: fire | $43.0M | $63.5M | $20.5M (+48%) | `rule:current-operations` | E24 +$21.0M; F24 -$450K |
| 3696 | Jacksonville, FL | city | 2013→2014 | spend: natural_resources | $50.3M | $70.8M | $20.5M (+41%) | `rule:current-operations` | E59 +$23.1M; F59 -$2.5M; G59 -$51K |
| 3697 | Fresno, CA | city | 2023→2024 | spend: parks_recreation | $59.1M | $79.6M | $20.5M (+35%) | `rule:current-operations` | E61 +$18.1M; F61 +$2.4M |
| 3703 | Charleston, WV | city | 2022→2023 | spend: police | $27.9M | $48.2M | $20.4M (+73%) | `rule:current-operations` | E62 +$19.7M; F62 +$698K |
| 3705 | Bridgeport, CT | city | 2022→2023 | spend: other | $42.4M | $62.6M | $20.3M (+48%) | `rule:current-operations` | E89 +$19.0M; F52 -$3.4M; M89 +$1.8M |
| 3716 | Seattle, WA | city | 2019→2020 | spend: natural_resources | $9.6M | $29.7M | $20.1M (+209%) | `rule:current-operations` | E59 +$20.1M; G59 +$16K |
| 3717 | Philadelphia, PA | city | 2012→2013 | spend: k12_education | $48.9M | $69.0M | $20.1M (+41%) | `rule:current-operations` | M12 +$20.1M |
| 3728 | Fresno, CA | city | 2013→2014 | spend: other | $59.4M | $39.6M | -$19.8M (-33%) | `rule:current-operations` | E89 -$9.2M; F01 -$4.2M; E66 -$3.7M |
| 3729 | Louisville, KY | city | 2017→2018 | spend: k12_education | $53.3M | $73.1M | $19.8M (+37%) | `rule:current-operations` | E12 +$17.7M; G12 +$2.4M; F12 -$299K |
| 3731 | Fresno, CA | city | 2019→2020 | spend: government_administration | $28.3M | $48.0M | $19.7M (+70%) | `rule:current-operations` | E29 +$15.1M; E25 +$9.8M; E23 -$5.2M |
| 3732 | Louisville, KY | city | 2017→2018 | spend: housing_community_development | $53.9M | $73.6M | $19.7M (+37%) | `rule:current-operations` | E50 +$23.7M; G50 -$4.0M |
| 3733 | Mesa, AZ | city | 2016→2017 | spend: parks_recreation | $39.3M | $58.9M | $19.7M (+50%) | `rule:current-operations` | E61 +$10.3M; F61 +$9.1M; G61 +$239K |
| 3743 | San Jose, CA | city | 2016→2017 | spend: housing_community_development | $57.9M | $38.6M | -$19.3M (-33%) | `rule:current-operations` | E50 -$17.8M; F50 -$1.5M; G50 -$9K |
| 3751 | Portland, ME | city | 2023→2024 | spend: sewerage_solid_waste | $28.5M | $47.7M | $19.2M (+67%) | `rule:current-operations` | E80 +$16.7M; F80 +$7.1M; E81 -$4.7M |
| 3756 | Fort Worth, TX | city | 2019→2020 | spend: housing_community_development | $32.3M | $51.3M | $19.0M (+59%) | `rule:current-operations` | E50 +$19.0M |
| 3762 | Des Moines, IA | city | 2014→2015 | spend: sewerage_solid_waste | $69.3M | $50.5M | -$18.8M (-27%) | `rule:current-operations` | M80 -$10.4M; F80 -$8.9M; E81 +$464K |
| 3764 | Oklahoma City, OK | city | 2017→2018 | spend: housing_community_development | $50.5M | $31.7M | -$18.7M (-37%) | `rule:current-operations` | E50 -$11.5M; F50 -$7.3M; G50 +$23K |
| 3771 | Dallas, TX | city | 2014→2015 | spend: housing_community_development | $31.7M | $50.3M | $18.6M (+59%) | `rule:current-operations` | E50 +$20.7M; F50 -$2.0M; G50 -$104K |
| 3783 | Minneapolis, MN | city | 2014→2015 | spend: government_administration | $35.5M | $53.8M | $18.3M (+51%) | `rule:current-operations` | E29 +$18.0M; E25 +$301K; E23 -$24K |
| 3787 | New Orleans, LA | city | 2011→2012 | spend: health | $10.8M | $29.1M | $18.3M (+170%) | `rule:current-operations` | E32 +$17.7M; F32 +$621K |
| 3794 | Oklahoma City, OK | city | 2021→2022 | spend: housing_community_development | $21.4M | $39.6M | $18.1M (+84%) | `rule:current-operations` | E50 +$15.7M; F50 +$2.4M |
| 3796 | Fresno, CA | city | 2022→2023 | spend: parks_recreation | $41.0M | $59.1M | $18.1M (+44%) | `rule:current-operations` | E61 +$14.4M; F61 +$3.7M |
| 3801 | Tucson, AZ | city | 2012→2013 | spend: government_administration | $41.3M | $59.2M | $17.9M (+43%) | `rule:current-operations` | E29 +$20.3M; E23 -$5.8M; F31 +$5.2M |
| 3803 | Detroit, MI | city | 2013→2014 | spend: health | $29.0M | $46.9M | $17.9M (+62%) | `rule:current-operations` | E32 +$18.1M; F32 -$179K |
| 3805 | Las Vegas, NV | city | 2014→2015 | spend: other | $58.6M | $76.4M | $17.9M (+30%) | `rule:current-operations` | F89 +$7.9M; E89 +$6.1M; E66 +$3.1M |
| 3806 | Virginia Beach, VA | city | 2020→2021 | spend: fire | $48.9M | $66.7M | $17.8M (+36%) | `rule:current-operations` | E24 +$17.8M |
| 3810 | El Paso, TX | city | 2022→2023 | spend: parks_recreation | $59.0M | $76.7M | $17.7M (+30%) | `rule:current-operations` | E61 +$13.7M; F61 +$4.0M |
| 3812 | Virginia Beach, VA | city | 2021→2022 | spend: fire | $66.7M | $84.4M | $17.6M (+26%) | `rule:current-operations` | E24 +$17.6M |
| 3830 | Fresno, CA | city | 2021→2022 | spend: fire | $63.3M | $80.5M | $17.2M (+27%) | `rule:current-operations` | E24 +$17.3M; G24 -$78K |
| 3831 | Kansas City, MO | city | 2020→2021 | spend: highways | $64.7M | $81.9M | $17.2M (+27%) | `rule:current-operations` | E44 +$17.2M |
| 3832 | Providence, RI | city | 2012→2013 | spend: other | $36.7M | $53.8M | $17.1M (+47%) | `rule:current-operations` | E89 +$15.4M; F89 +$2.1M; E52 -$205K |
| 3833 | Seattle, WA | city | 2014→2015 | spend: k12_education | $26.1M | $43.2M | $17.1M (+65%) | `rule:current-operations` | E12 +$17.1M |
| 3836 | Providence, RI | city | 2014→2015 | spend: other | $65.7M | $48.7M | -$17.0M (-26%) | `rule:current-operations` | E89 -$11.1M; F89 -$5.8M; E66 -$125K |
| 3837 | Manchester, NH | city | 2020→2021 | spend: highways | $16.0M | $32.9M | $16.9M (+106%) | `rule:current-operations` | E44 +$16.9M |
| 3840 | Denver, CO | city | 2019→2020 | spend: natural_resources | $0K | $16.9M | $16.9M (new) | `rule:current-operations` | M59 +$10.2M; F59 +$5.5M; E59 +$1.1M |
| 3841 | Newark, NJ | city | 2018→2019 | spend: highways | $1.6M | $18.5M | $16.9M (+1063%) | `rule:current-operations` | E44 +$16.9M |
| 3843 | Omaha, NE | city | 2012→2013 | spend: highways | $64.0M | $80.8M | $16.9M (+26%) | `rule:current-operations` | E44 +$15.0M; F44 +$4.6M; G44 -$2.7M |
| 3845 | Jackson, MS | city | 2022→2023 | spend: sewerage_solid_waste | $48.3M | $65.1M | $16.9M (+35%) | `rule:current-operations` | E80 +$17.5M; F80 -$1.6M; E81 +$970K |
| 3848 | Tucson, AZ | city | 2022→2023 | spend: sewerage_solid_waste | $49.7M | $66.5M | $16.8M (+34%) | `rule:current-operations` | F81 +$8.1M; E81 +$7.2M; E80 +$1.4M |
| 3854 | Huntsville, AL | city | 2021→2022 | spend: highways | $31.8M | $15.2M | -$16.6M (-52%) | `rule:current-operations` | E44 -$16.6M; F44 -$22K |
| 3855 | Nashville, TN | city | 2015→2016 | spend: corrections | $64.7M | $81.3M | $16.6M (+26%) | `rule:current-operations` | E04 +$15.9M; G04 +$435K; E05 +$229K |
| 3869 | Atlanta, GA | city | 2012→2013 | spend: parks_recreation | $63.6M | $47.2M | -$16.4M (-26%) | `rule:current-operations` | E61 -$15.3M; G61 -$1.0M |
| 3873 | New Orleans, LA | city | 2016→2017 | spend: hospitals | $45.7M | $62.0M | $16.3M (+36%) | `rule:current-operations` | E36 +$14.3M; F36 +$1.7M; G36 +$300K |
| 3876 | Dallas, TX | city | 2015→2016 | spend: health | $14.4M | $30.7M | $16.2M (+113%) | `rule:current-operations` | E32 +$16.4M; F32 -$210K; G32 +$42K |
| 3877 | Atlanta, GA | city | 2020→2021 | spend: corrections | $20.4M | $4.2M | -$16.2M (-79%) | `rule:current-operations` | E04 -$16.2M |
| 3882 | Fresno, CA | city | 2020→2021 | spend: housing_community_development | $16.8M | $32.9M | $16.1M (+96%) | `rule:current-operations` | E50 +$13.4M; G50 +$3.7M; F50 -$937K |
| 3886 | Charleston, WV | city | 2023→2024 | spend: fire | $47.3M | $31.1M | -$16.1M (-34%) | `rule:current-operations` | E24 -$17.4M; F24 +$1.3M |
| 3888 | Sioux Falls, SD | city | 2021→2022 | spend: other | $21.0M | $37.0M | $16.0M (+77%) | `rule:current-operations` | E89 +$10.5M; F89 +$3.4M; E52 +$1.6M |
| 3893 | Raleigh, NC | city | 2019→2020 | spend: highways | $45.2M | $61.1M | $15.9M (+35%) | `rule:current-operations` | E44 +$11.0M; F44 +$5.2M; G44 -$296K |
| 3895 | Sioux Falls, SD | city | 2017→2018 | spend: housing_community_development | $1.6M | $17.5M | $15.9M (+981%) | `rule:current-operations` | E50 +$14.9M; F50 +$672K; G50 +$323K |
| 3914 | Memphis, TN | city | 2017→2018 | spend: highways | $21.7M | $37.2M | $15.5M (+72%) | `rule:current-operations` | E44 +$15.6M; G44 -$57K; F44 -$3K |
| 3917 | Phoenix, AZ | city | 2020→2021 | spend: corrections | $21.8M | $6.3M | -$15.5M (-71%) | `rule:current-operations` | M04 -$15.5M |
| 3918 | Albuquerque, NM | city | 2012→2013 | spend: government_administration | $61.6M | $77.0M | $15.4M (+25%) | `rule:current-operations` | E29 +$20.4M; F31 -$4.5M; E31 -$1.5M |
| 3922 | Providence, RI | city | 2015→2016 | spend: housing_community_development | $13.4M | $28.8M | $15.4M (+115%) | `rule:current-operations` | E50 +$15.4M |
| 3923 | Mesa, AZ | city | 2017→2018 | spend: parks_recreation | $58.9M | $43.5M | -$15.4M (-26%) | `rule:current-operations` | E61 -$13.2M; F61 -$2.1M; G61 -$120K |
| 3926 | Bridgeport, CT | city | 2017→2018 | spend: highways | $33.6M | $18.3M | -$15.3M (-46%) | `rule:current-operations` | E44 -$18.0M; F44 +$2.8M |
| 3937 | Tucson, AZ | city | 2016→2017 | spend: parks_recreation | $53.9M | $38.8M | -$15.1M (-28%) | `rule:current-operations` | E61 -$16.2M; F61 +$1.1M; G61 -$89K |
| 3938 | Fresno, CA | city | 2013→2014 | spend: housing_community_development | $11.6M | $26.8M | $15.1M (+130%) | `rule:current-operations` | E50 +$12.2M; F50 +$3.0M |
| 3945 | Kansas City, MO | city | 2016→2017 | spend: housing_community_development | $58.9M | $44.0M | -$14.9M (-25%) | `rule:current-operations` | E50 -$16.1M; F50 +$1.0M; M50 +$159K (imputed) |
| 3948 | Anchorage, AK | city | 2022→2023 | spend: government_administration | $36.2M | $21.4M | -$14.9M (-41%) | `rule:current-operations` | E29 -$18.3M; E23 +$1.8M; E25 +$1.6M |
| 3950 | Raleigh, NC | city | 2017→2018 | spend: other | $54.8M | $69.6M | $14.8M (+27%) | `rule:current-operations` | E89 +$12.9M; F60 +$5.4M; E66 -$2.2M |
| 3951 | Salt Lake City, UT | city | 2016→2017 | spend: highways | $3.2M | $18.0M | $14.8M (+456%) | `rule:current-operations` | E44 +$14.8M; F44 -$22K |
| 3953 | Fresno, CA | city | 2014→2015 | spend: government_administration | $31.5M | $46.2M | $14.7M (+47%) | `rule:current-operations` | E23 +$7.4M; E29 +$6.1M; E25 +$3.8M |
| 3956 | Louisville, KY | city | 2017→2018 | spend: parks_recreation | $43.1M | $28.4M | -$14.7M (-34%) | `rule:current-operations` | E61 -$17.0M; G61 +$2.3M |
| 3964 | Newark, NJ | city | 2020→2021 | spend: government_administration | $45.0M | $59.6M | $14.6M (+32%) | `rule:current-operations` | E23 +$19.2M; E29 -$4.5M; E25 -$4.2M |
| 3966 | Charleston, WV | city | 2023→2024 | spend: police | $48.2M | $33.7M | -$14.5M (-30%) | `rule:current-operations` | E62 -$15.3M; F62 +$803K |
| 3969 | Bridgeport, CT | city | 2013→2014 | spend: highways | $17.1M | $31.5M | $14.4M (+85%) | `rule:current-operations` | E44 +$14.4M |
| 3971 | Wichita, KS | city | 2020→2021 | spend: fire | $37.5M | $51.9M | $14.4M (+38%) | `rule:current-operations` | E24 +$14.4M |
| 3976 | Albuquerque, NM | city | 2019→2020 | spend: health | $27.6M | $42.0M | $14.3M (+52%) | `rule:current-operations` | E32 +$11.0M; F32 +$3.3M |
| 3977 | San Diego, CA | city | 2021→2022 | spend: health | $31.2M | $16.8M | -$14.3M (-46%) | `rule:current-operations` | E32 -$14.3M |
| 3978 | Manchester, NH | city | 2013→2014 | spend: sewerage_solid_waste | $35.2M | $20.9M | -$14.3M (-41%) | `rule:current-operations` | F80 -$7.8M; E81 -$3.9M; E80 -$3.5M |
| 3980 | Anchorage, AK | city | 2012→2013 | spend: health | $36.5M | $22.2M | -$14.3M (-39%) | `rule:current-operations` | E32 -$14.3M |
| 3981 | Detroit, MI | city | 2014→2015 | spend: health | $46.9M | $32.6M | -$14.3M (-30%) | `rule:current-operations` | E32 -$14.3M; F32 -$24K |
| 3982 | Raleigh, NC | city | 2014→2015 | spend: housing_community_development | $31.7M | $17.4M | -$14.3M (-45%) | `rule:current-operations` | E50 -$7.8M; F50 -$6.5M |
| 3989 | Little Rock, AR | city | 2011→2012 | spend: police | $55.4M | $69.5M | $14.1M (+25%) | `rule:current-operations` | E62 +$7.8M; F62 +$6.6M; G62 -$323K |
| 3990 | Wichita, KS | city | 2019→2020 | spend: other | $54.4M | $68.5M | $14.1M (+26%) | `rule:current-operations` | E89 +$9.4M; F01 +$5.6M; E60 -$450K |
| 3998 | Oklahoma City, OK | city | 2012→2013 | spend: government_administration | $39.0M | $53.0M | $14.0M (+36%) | `rule:current-operations` | E23 +$12.7M; F29 +$2.3M; G29 -$1.5M |
| 4004 | San Diego, CA | city | 2020→2021 | spend: health | $45.1M | $31.2M | -$13.9M (-31%) | `rule:current-operations` | E32 -$13.9M |
| 4006 | Milwaukee, WI | city | 2020→2021 | spend: health | $34.9M | $48.8M | $13.9M (+40%) | `rule:current-operations` | E32 +$13.9M |
| 4016 | Anchorage, AK | city | 2011→2012 | spend: parks_recreation | $21.0M | $7.4M | -$13.7M (-65%) | `rule:current-operations` | E61 -$16.3M; G61 +$7.4M; F61 -$4.8M |
| 4017 | Billings, MT | city | 2022→2023 | spend: highways | $16.8M | $30.5M | $13.7M (+81%) | `rule:current-operations` | E44 +$7.0M; F44 +$6.7M |
| 4027 | Manchester, NH | city | 2023→2024 | spend: parks_recreation | $16.6M | $29.9M | $13.3M (+81%) | `rule:current-operations` | E61 +$12.0M; F61 +$1.4M |
| 4029 | New Orleans, LA | city | 2015→2016 | spend: hospitals | $32.3M | $45.7M | $13.3M (+41%) | `rule:current-operations` | E36 +$16.2M; G36 -$2.3M; F36 -$553K |
| 4033 | Providence, RI | city | 2016→2017 | spend: housing_community_development | $28.8M | $15.6M | -$13.2M (-46%) | `rule:current-operations` | E50 -$13.2M |
| 4047 | Portland, ME | city | 2023→2024 | spend: hospitals | $0K | $13.0M | $13.0M (new) | `rule:current-operations` | E36 +$12.9M; F36 +$51K |
| 4049 | Boston, MA | city | 2012→2013 | spend: public_welfare | $46.9M | $59.8M | $12.9M (+27%) | `rule:current-operations` | L67 +$13.0M; E79 -$120K; G79 -$10K |
| 4055 | Seattle, WA | city | 2013→2014 | spend: health | $15.1M | $2.4M | -$12.7M (-84%) | `rule:current-operations` | M32 -$12.7M; E32 +$51K; G32 -$9K |
| 4061 | Little Rock, AR | city | 2022→2023 | spend: highways | $29.7M | $42.2M | $12.5M (+42%) | `rule:current-operations` | E44 +$7.3M; F44 +$5.1M |
| 4062 | Bridgeport, CT | city | 2016→2017 | spend: government_administration | $20.1M | $32.5M | $12.5M (+62%) | `rule:current-operations` | E31 +$16.0M; E23 -$3.6M; E25 +$595K |
| 4063 | Oklahoma City, OK | city | 2018→2019 | spend: housing_community_development | $31.7M | $19.3M | -$12.5M (-39%) | `rule:current-operations` | E50 -$7.1M; F50 -$5.5M; G50 +$124K |
| 4066 | Seattle, WA | city | 2014→2015 | spend: housing_community_development | $41.5M | $53.9M | $12.4M (+30%) | `rule:current-operations` | E50 +$10.8M; G50 +$1.9M; M50 -$317K |
| 4067 | Dallas, TX | city | 2014→2015 | spend: health | $26.8M | $14.4M | -$12.4M (-46%) | `rule:current-operations` | E32 -$13.3M; F32 +$942K; G32 -$61K |
| 4070 | Anchorage, AK | city | 2013→2014 | spend: government_administration | $40.4M | $52.7M | $12.3M (+31%) | `rule:current-operations` | E23 +$10.7M; E29 +$1.3M; E25 +$310K |
| 4072 | Atlanta, GA | city | 2013→2014 | spend: highways | $40.4M | $52.7M | $12.3M (+30%) | `rule:current-operations` | E44 +$12.3M; G44 -$10.6M; F44 +$10.6M |
| 4080 | Raleigh, NC | city | 2016→2017 | spend: other | $42.7M | $54.8M | $12.1M (+28%) | `rule:current-operations` | E89 +$14.0M; F60 -$1.8M; F89 -$737K |
| 4083 | Detroit, MI | city | 2021→2022 | spend: parks_recreation | $45.7M | $57.8M | $12.0M (+26%) | `rule:current-operations` | E61 +$7.9M; F61 +$4.1M |
| 4091 | San Jose, CA | city | 2019→2020 | spend: housing_community_development | $31.3M | $43.2M | $11.9M (+38%) | `rule:current-operations` | E50 +$12.0M; F50 -$60K |
| 4093 | San Jose, CA | city | 2017→2018 | spend: housing_community_development | $38.6M | $26.7M | -$11.9M (-31%) | `rule:current-operations` | E50 -$9.1M; F50 -$2.8M |
| 4099 | Bridgeport, CT | city | 2023→2024 | spend: highways | $10.8M | $22.5M | $11.8M (+109%) | `rule:current-operations` | E44 +$9.9M; F44 +$1.9M |
| 4100 | Fresno, CA | city | 2018→2019 | spend: highways | $44.2M | $56.0M | $11.8M (+27%) | `rule:current-operations` | E44 +$11.8M |
| 4105 | Fresno, CA | city | 2013→2014 | spend: government_administration | $43.1M | $31.5M | -$11.6M (-27%) | `rule:current-operations` | E23 -$8.8M; E25 -$4.1M; F29 +$1.6M |
| 4123 | Anchorage, AK | city | 2015→2016 | spend: housing_community_development | $11.4M | $0K | -$11.4M (-100%) | `rule:current-operations` | E50 -$11.4M |
| 4127 | New Orleans, LA | city | 2021→2022 | spend: highways | $34.2M | $45.5M | $11.3M (+33%) | `rule:current-operations` | E44 +$11.3M |
| 4128 | Charleston, WV | city | 2023→2024 | spend: parks_recreation | $23.8M | $35.0M | $11.2M (+47%) | `rule:current-operations` | E61 +$11.2M |
| 4129 | Huntsville, AL | city | 2018→2019 | spend: sewerage_solid_waste | $41.3M | $30.0M | -$11.2M (-27%) | `rule:current-operations` | E80 -$6.6M; F80 -$5.0M; E81 +$350K |
| 4134 | Anchorage, AK | city | 2012→2013 | spend: government_administration | $29.2M | $40.4M | $11.1M (+38%) | `rule:current-operations` | E23 +$8.7M; E29 +$2.2M; E25 +$216K |
| 4135 | Mesa, AZ | city | 2016→2017 | spend: housing_community_development | $16.3M | $27.4M | $11.1M (+68%) | `rule:current-operations` | E50 +$11.5M; F50 -$357K |
| 4136 | Billings, MT | city | 2018→2019 | spend: highways | $25.9M | $14.9M | -$11.1M (-43%) | `rule:current-operations` | E44 -$12.3M; F44 +$1.2M |
| 4137 | Bridgeport, CT | city | 2022→2023 | spend: sewerage_solid_waste | $40.4M | $51.4M | $11.0M (+27%) | `rule:current-operations` | E80 +$10.0M; E81 +$1.1M |
| 4145 | Des Moines, IA | city | 2021→2022 | spend: government_administration | $17.8M | $28.7M | $10.9M (+61%) | `rule:current-operations` | E29 +$7.6M; E23 +$1.7M; E31 +$1.5M |
| 4150 | Milwaukee, WI | city | 2019→2020 | spend: health | $24.0M | $34.9M | $10.8M (+45%) | `rule:current-operations` | E32 +$10.8M |
| 4153 | Atlanta, GA | city | 2023→2024 | spend: sewerage_solid_waste | $24.8M | $35.7M | $10.8M (+44%) | `rule:current-operations` | E80 +$6.2M; E81 +$4.9M; F81 -$343K |
| 4155 | Anchorage, AK | city | 2012→2013 | spend: housing_community_development | $0K | $10.8M | $10.8M (new) | `rule:current-operations` | E50 +$10.8M |
| 4156 | Seattle, WA | city | 2020→2021 | spend: natural_resources | $29.7M | $18.9M | -$10.8M (-36%) | `rule:current-operations` | E59 -$10.8M; G59 -$16K |
| 4158 | Atlanta, GA | city | 2012→2013 | spend: housing_community_development | $15.0M | $25.8M | $10.7M (+71%) | `rule:current-operations` | E50 +$10.7M |
| 4162 | Seattle, WA | city | 2012→2013 | spend: k12_education | $8.0M | $18.7M | $10.7M (+133%) | `rule:current-operations` | E12 +$10.7M |
| 4164 | Oklahoma City, OK | city | 2022→2023 | spend: government_administration | $42.2M | $52.9M | $10.7M (+25%) | `rule:current-operations` | E29 +$4.4M; F23 +$3.7M; E25 +$2.3M |
| 4166 | Fresno, CA | city | 2021→2022 | spend: parks_recreation | $30.3M | $41.0M | $10.6M (+35%) | `rule:current-operations` | E61 +$5.7M; F61 +$5.0M; G61 -$96K |
| 4173 | Charleston, WV | city | 2021→2022 | spend: parks_recreation | $9.1M | $19.7M | $10.6M (+117%) | `rule:current-operations` | E61 +$10.5M; F61 +$112K |
| 4175 | Newark, NJ | city | 2011→2012 | spend: health | $36.8M | $26.2M | -$10.6M (-29%) | `rule:current-operations` | E32 -$10.5M; F32 -$57K |
| 4176 | Boise, ID | city | 2020→2021 | spend: housing_community_development | $21.4M | $31.9M | $10.5M (+49%) | `rule:current-operations` | E50 +$8.7M; F50 +$1.8M |
| 4177 | Columbus, OH | city | 2015→2016 | spend: housing_community_development | $28.7M | $18.2M | -$10.5M (-37%) | `rule:current-operations` | E50 -$10.1M; F50 -$458K; G50 -$3K |
| 4179 | Seattle, WA | city | 2014→2015 | spend: health | $2.4M | $12.9M | $10.5M (+441%) | `rule:current-operations` | E32 +$10.5M |
| 4184 | Sacramento, CA | city | 2017→2018 | spend: housing_community_development | $26.5M | $36.8M | $10.4M (+39%) | `rule:current-operations` | E50 +$10.4M |
| 4189 | Bridgeport, CT | city | 2013→2014 | spend: government_administration | $29.4M | $19.0M | -$10.3M (-35%) | `rule:current-operations` | E31 -$10.5M; E29 +$94K; E25 +$74K |
| 4191 | Boise, ID | city | 2020→2021 | spend: government_administration | $36.3M | $46.6M | $10.3M (+28%) | `rule:current-operations` | E29 +$4.0M; E25 +$1.6M; E31 +$1.6M |
| 4192 | Albuquerque, NM | city | 2023→2024 | spend: housing_community_development | $22.7M | $12.4M | -$10.3M (-45%) | `rule:current-operations` | E50 -$6.0M; F50 -$4.3M |
| 4194 | Manchester, NH | city | 2023→2024 | spend: highways | $38.4M | $48.7M | $10.3M (+27%) | `rule:current-operations` | E44 +$10.7M; F44 -$393K |
| 4196 | Boise, ID | city | 2021→2022 | spend: housing_community_development | $31.9M | $42.2M | $10.3M (+32%) | `rule:current-operations` | E50 +$10.4M; F50 -$126K |
| 4197 | Anchorage, AK | city | 2022→2023 | spend: parks_recreation | $40.6M | $50.9M | $10.2M (+25%) | `rule:current-operations` | E61 +$10.2M; F61 +$92K |
| 4202 | Manchester, NH | city | 2014→2015 | spend: fire | $29.8M | $19.6M | -$10.1M (-34%) | `rule:current-operations` | E24 -$8.5M; G24 -$1.0M; F24 -$565K |
| 4205 | Columbus, OH | city | 2016→2017 | spend: housing_community_development | $18.2M | $28.3M | $10.1M (+56%) | `rule:current-operations` | E50 +$8.8M; F50 +$1.3M |
| 4210 | Columbus, OH | city | 2014→2015 | spend: housing_community_development | $18.7M | $28.7M | $10.0M (+54%) | `rule:current-operations` | E50 +$10.3M; F50 -$191K; G50 -$78K |
| 4216 | Seattle, WA | city | 2019→2020 | spend: corrections | $17.9M | $7.9M | -$10.0M (-56%) | `rule:current-operations` | M04 -$10.0M |

## Open revenue/spending ratios outside 0.75-1.35, largest gap first (66)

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
| 27 | Atlanta, GA | city | 2023 | ratio 1.64 | rev $2.54B | spend $1.55B | $996.3M | `rule:ratio-surplus` | gap +$996.3M; utility and transit spending above their revenue $205.4M; general capital outlay $91.5M |
| 28 | Honolulu, HI | city | 2017 | ratio 1.51 | rev $2.92B | spend $1.93B | $984.4M | `rule:ratio-surplus` | gap +$984.4M; utility and transit spending above their revenue $827.2M; general capital outlay $487.3M |
| 29 | Honolulu, HI | city | 2016 | ratio 1.52 | rev $2.74B | spend $1.81B | $937.5M | `rule:ratio-surplus` | gap +$937.5M; utility and transit spending above their revenue $769.0M; general capital outlay $453.9M |
| 30 | Honolulu, HI | city | 2015 | ratio 1.53 | rev $2.68B | spend $1.75B | $933.7M | `rule:ratio-surplus` | gap +$933.7M; utility and transit spending above their revenue $697.7M; general capital outlay $391.5M |
| 31 | San Jose, CA | city | 2020 | ratio 1.50 | rev $2.80B | spend $1.87B | $930.6M | `rule:ratio-surplus` | gap +$930.6M; utility and transit spending above their revenue $0K; general capital outlay $291.6M |
| 32 | Honolulu, HI | city | 2018 | ratio 1.46 | rev $2.92B | spend $2.00B | $927.0M | `rule:ratio-surplus` | gap +$927.0M; utility and transit spending above their revenue $697.8M; general capital outlay $465.1M |
| 34 | Honolulu, HI | city | 2013 | ratio 1.53 | rev $2.30B | spend $1.50B | $792.0M | `rule:ratio-surplus` | gap +$792.0M; utility and transit spending above their revenue $499.1M; general capital outlay $333.5M |
| 35 | San Jose, CA | city | 2019 | ratio 1.40 | rev $2.57B | spend $1.84B | $734.3M | `rule:ratio-surplus` | gap +$734.3M; utility and transit spending above their revenue $0K; general capital outlay $349.7M |
| 36 | Jacksonville, FL | city | 2015 | ratio 1.43 | rev $2.41B | spend $1.68B | $729.6M | `rule:ratio-surplus` | gap +$729.6M; utility and transit spending above their revenue $233.7M; general capital outlay $141.8M; 2% of items imputed |
| 39 | San Jose, CA | city | 2017 | ratio 1.44 | rev $2.35B | spend $1.64B | $714.6M | `rule:ratio-surplus` | gap +$714.6M; utility and transit spending above their revenue $0K; general capital outlay $179.8M |
| 40 | Atlanta, GA | city | 2022 | ratio 1.52 | rev $2.04B | spend $1.34B | $693.9M | `rule:ratio-surplus` | gap +$693.9M; utility and transit spending above their revenue $144.2M; general capital outlay $54.4M |
| 41 | Atlanta, GA | city | 2018 | ratio 1.38 | rev $2.47B | spend $1.79B | $675.8M | `rule:ratio-surplus` | gap +$675.8M; utility and transit spending above their revenue $180.5M; general capital outlay $517.6M; 5% of items imputed |
| 42 | San Jose, CA | city | 2018 | ratio 1.39 | rev $2.36B | spend $1.70B | $656.3M | `rule:ratio-surplus` | gap +$656.3M; utility and transit spending above their revenue $0K; general capital outlay $228.2M |
| 43 | Honolulu, HI | city | 2014 | ratio 1.37 | rev $2.40B | spend $1.76B | $645.2M | `rule:ratio-surplus` | gap +$645.2M; utility and transit spending above their revenue $491.0M; general capital outlay $401.1M |
| 44 | Honolulu, HI | city | 2012 | ratio 1.41 | rev $2.20B | spend $1.55B | $641.2M | `rule:ratio-surplus` | gap +$641.2M; utility and transit spending above their revenue $553.1M; general capital outlay $367.5M |
| 45 | Sacramento, CA | city | 2024 | ratio 0.71 | rev $1.48B | spend $2.08B | -$598.2M | `rule:ratio-deficit` | gap -$598.2M; utility and transit spending above their revenue $0K; general capital outlay $342.5M |
| 46 | Charlotte, NC | city | 2016 | ratio 1.42 | rev $2.00B | spend $1.40B | $596.5M | `rule:ratio-surplus` | gap +$596.5M; utility and transit spending above their revenue $371.8M; general capital outlay $345.9M; 2% of items imputed |
| 48 | Louisville, KY | city | 2020 | ratio 0.70 | rev $1.36B | spend $1.94B | -$579.6M | `rule:ratio-deficit` | gap -$579.6M; utility and transit spending above their revenue $289.6M; general capital outlay $568.4M; 5% of items imputed |
| 49 | Charlotte, NC | city | 2017 | ratio 1.37 | rev $2.08B | spend $1.53B | $559.2M | `rule:ratio-surplus` | gap +$559.2M; utility and transit spending above their revenue $329.6M; general capital outlay $417.2M |
| 50 | Sacramento, CA | city | 2023 | ratio 0.72 | rev $1.38B | spend $1.91B | -$533.2M | `rule:ratio-deficit` | gap -$533.2M; utility and transit spending above their revenue $0K; general capital outlay $256.1M |
| 51 | Tucson, AZ | city | 2024 | ratio 1.62 | rev $1.39B | spend $856.1M | $529.5M | `rule:ratio-surplus` | gap +$529.5M; utility and transit spending above their revenue $142.3M; general capital outlay $27.4M |
| 53 | Charlotte, NC | city | 2015 | ratio 1.38 | rev $1.76B | spend $1.27B | $487.1M | `rule:ratio-surplus` | gap +$487.1M; utility and transit spending above their revenue $262.2M; general capital outlay $245.9M; 1% of items imputed |
| 55 | Tucson, AZ | city | 2023 | ratio 1.58 | rev $1.29B | spend $818.0M | $475.7M | `rule:ratio-surplus` | gap +$475.7M; utility and transit spending above their revenue $111.0M; general capital outlay $136.4M |
| 57 | Oklahoma City, OK | city | 2022 | ratio 1.43 | rev $1.54B | spend $1.08B | $460.5M | `rule:ratio-surplus` | gap +$460.5M; utility and transit spending above their revenue $109.6M; general capital outlay $201.2M |
| 58 | Oklahoma City, OK | city | 2019 | ratio 1.42 | rev $1.45B | spend $1.03B | $426.8M | `rule:ratio-surplus` | gap +$426.8M; utility and transit spending above their revenue $163.8M; general capital outlay $239.2M; 2% of items imputed |
| 59 | Albuquerque, NM | city | 2020 | ratio 1.46 | rev $1.35B | spend $921.0M | $424.7M | `rule:ratio-surplus` | gap +$424.7M; utility and transit spending above their revenue $51.8M; general capital outlay $170.0M |
| 60 | Oklahoma City, OK | city | 2020 | ratio 1.37 | rev $1.42B | spend $1.03B | $387.7M | `rule:ratio-surplus` | gap +$387.7M; utility and transit spending above their revenue $182.1M; general capital outlay $253.1M; 2% of items imputed |
| 61 | Fresno, CA | city | 2017 | ratio 1.72 | rev $767.4M | spend $445.5M | $321.9M | `rule:ratio-surplus` | gap +$321.9M; utility and transit spending above their revenue $167.0M; general capital outlay $2.4M; 6% of items imputed |
| 62 | Oklahoma City, OK | city | 2012 | ratio 1.36 | rev $1.14B | spend $835.1M | $300.0M | `rule:ratio-surplus` | gap +$300.0M; utility and transit spending above their revenue $68.3M; general capital outlay $163.4M; 11% of items imputed |
| 65 | Newark, NJ | city | 2018 | ratio 1.41 | rev $915.6M | spend $649.2M | $266.4M | `rule:ratio-surplus` | gap +$266.4M; utility and transit spending above their revenue $1.5M; general capital outlay $4.2M; 6% of items imputed |
| 68 | Fresno, CA | city | 2020 | ratio 1.41 | rev $866.6M | spend $615.2M | $251.4M | `rule:ratio-surplus` | gap +$251.4M; utility and transit spending above their revenue $195.1M; general capital outlay $30.1M; 6% of items imputed |
| 69 | Salt Lake City, UT | city | 2014 | ratio 1.62 | rev $648.2M | spend $401.2M | $247.0M | `rule:ratio-surplus` | gap +$247.0M; utility and transit spending above their revenue $0K; general capital outlay $92.1M |
| 70 | Salt Lake City, UT | city | 2015 | ratio 1.47 | rev $652.5M | spend $444.4M | $208.2M | `rule:ratio-surplus` | gap +$208.2M; utility and transit spending above their revenue $0K; general capital outlay $139.4M |
| 71 | Fresno, CA | city | 2019 | ratio 1.37 | rev $761.4M | spend $556.3M | $205.1M | `rule:ratio-surplus` | gap +$205.1M; utility and transit spending above their revenue $179.0M; general capital outlay $2.9M; 6% of items imputed |
| 72 | Wichita, KS | city | 2022 | ratio 1.38 | rev $614.2M | spend $446.2M | $167.9M | `rule:ratio-surplus` | gap +$167.9M; utility and transit spending above their revenue $0K; general capital outlay $73.8M |
| 74 | Manchester, NH | city | 2023 | ratio 0.72 | rev $395.9M | spend $548.0M | -$152.1M | `rule:ratio-deficit` | gap -$152.1M; utility and transit spending above their revenue $19.7M; general capital outlay $90.6M; 2% of items imputed |
| 75 | Manchester, NH | city | 2024 | ratio 0.74 | rev $421.5M | spend $566.8M | -$145.3M | `rule:ratio-deficit` | gap -$145.3M; utility and transit spending above their revenue $67.0M; general capital outlay $95.8M; 3% of items imputed |
| 76 | Wichita, KS | city | 2018 | ratio 1.42 | rev $473.1M | spend $332.4M | $140.7M | `rule:ratio-surplus` | gap +$140.7M; utility and transit spending above their revenue $0K; general capital outlay $0K |
| 77 | Wichita, KS | city | 2020 | ratio 1.38 | rev $491.5M | spend $356.3M | $135.2M | `rule:ratio-surplus` | gap +$135.2M; utility and transit spending above their revenue $0K; general capital outlay $17.2M |
| 78 | Wichita, KS | city | 2019 | ratio 1.38 | rev $488.2M | spend $353.1M | $135.1M | `rule:ratio-surplus` | gap +$135.1M; utility and transit spending above their revenue $0K; general capital outlay $13.1M; 1% of items imputed |
| 79 | Charleston, SC | city | 2022 | ratio 1.38 | rev $403.6M | spend $291.7M | $111.9M | `rule:ratio-surplus` | gap +$111.9M; utility and transit spending above their revenue $0K; general capital outlay $71.7M; 4% of items imputed |
