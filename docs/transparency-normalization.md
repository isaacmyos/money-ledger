# Transparency evidence: normalization log

Written by `pipeline/transparency/normalize.ts --write`. Many people checked states in parallel and read some criteria differently; the normalizer applies one rule per criterion to all 51 places. It changes a value only where the evidence the ruling was made on is still the recorded evidence, so a later re-check is never overwritten.

66 entries changed, 56 of them in value; the others gained a flag or a clearer note.

| Rule | Entries |
| --- | --- |
| Criterion 2: bulk download | 1 |
| Criterion 3: how current the payment data is | 8 |
| Criterion 4: years of payment history | 5 |
| Criterion 6: enacted budget in a searchable form | 1 |
| Criterion 10: employee pay by job title | 12 |
| Criterion 11: federal single audit on time | 1 |
| Criterion 12: open data portal or law | 18 |
| Criteria 13 to 16: Volcker Alliance values merged for states 45 to 56 | 20 |

## Criterion 2: bulk download

**Rule.** Yes means full bulk files or an API; partial means exporting one search at a time; no means PDF or on-screen only. An official page's own description of a full download counts.

1 entry changed.

| Place | Criterion | Change | Reason |
| --- | --- | --- | --- |
| Arkansas (05) | 2 | partial → yes; note rewritten | The Expenditures page offers a 'Download full expenditures data' button for the whole fiscal year, which the earlier note missed. |

## Criterion 3: how current the payment data is

**Rule.** Days from the end of the latest period the payment data covers to the check date, counted the same way everywhere. Where only a 'last updated' stamp or a stated update schedule was seen, its date is used and the value is flagged updated-stamp.

8 entries changed.

| Place | Criterion | Change | Reason |
| --- | --- | --- | --- |
| Alabama (01) | 3 | 1 (unchanged); flagged updated-stamp | The date is a "last updated" stamp or stated schedule, not the end of the data's period. |
| Arkansas (05) | 3 | 1 (unchanged); flagged updated-stamp | The date is a "last updated" stamp or stated schedule, not the end of the data's period. |
| Florida (12) | 3 | 1 (unchanged); flagged updated-stamp | The date is a "last updated" stamp or stated schedule, not the end of the data's period. |
| Indiana (18) | 3 | 4 (unchanged); flagged updated-stamp | The date is a "last updated" stamp or stated schedule, not the end of the data's period. |
| Minnesota (27) | 3 | 1 (unchanged); flagged updated-stamp | The date is a "last updated" stamp or stated schedule, not the end of the data's period. |
| Mississippi (28) | 3 | 1 (unchanged); flagged updated-stamp | The date is a "last updated" stamp or stated schedule, not the end of the data's period. |
| Texas (48) | 3 | 1 → 2; note rewritten | Counted from the latest payment date shown (2026-12-09), not the data load date. |
| West Virginia (54) | 3 | 0 (unchanged); flagged updated-stamp | The date is a "last updated" stamp or stated schedule, not the end of the data's period. |

## Criterion 4: years of payment history

**Rule.** Count every fiscal year with payment data offered, including a partial current or first year.

5 entries changed.

| Place | Criterion | Change | Reason |
| --- | --- | --- | --- |
| Arizona (04) | 4 | 10 → 11 | FY2017 to FY2026 bulk files plus FY2027 to date: 11 fiscal years. |
| California (06) | 4 | 10 → 11 | FY2016-17 through FY2025-26 plus FY2026-27 in the report: 11 fiscal years. |
| Idaho (16) | 4 | 7 → 8 | FY2020 to FY2026 plus FY2027 to date: 8 fiscal years. |
| New York (36) | 4 | 14 → 15 | Payments since April 1, 2012, the start of New York's fiscal 2013, through fiscal 2027: 15 fiscal years. The note had counted calendar years. |
| Wyoming (56) | 4 | 5 → 6 | Transactions from December 2021 (fiscal 2022) to December 2026 (fiscal 2027): 6 fiscal years, counting the partial first and current years. |

## Criterion 6: enacted budget in a searchable form

**Rule.** Yes means the enacted budget is online as text: web pages, data, or a born-digital PDF, not only scanned images. Partial means only part of it, or only the proposal.

1 entry changed.

| Place | Criterion | Change | Reason |
| --- | --- | --- | --- |
| Rhode Island (44) | 6 | partial → yes | The enacted budget act and the Budget as Enacted analysis are online as PDF documents. A text PDF counts as yes, as it does for the many states whose enacted budget is a PDF. |

## Criterion 10: employee pay by job title

**Rule.** Yes means anyone can search, filter or group actual pay by job title, on the site or in a full download that includes job titles. Partial means pay data without that, or only pay ranges and schedules. No means no pay data is published.

12 entries changed.

| Place | Criterion | Change | Reason |
| --- | --- | --- | --- |
| Alabama (01) | 10 | no → partial | A payroll-transactions report is published (searchable by payee and agency), so pay data exists without a job title search. |
| Florida (12) | 10 | yes → partial; note rewritten | The State Positions view shows position counts and salary ranges by class title, not actual pay. |
| Georgia (13) | 10 | yes (unchanged); note rewritten | Confirmed: Open Georgia's salary section has a Search by Title page. |
| Hawaii (15) | 10 | no → partial | Salary schedules by pay grade are published: partial. |
| Idaho (16) | 10 | yes → partial | An employee pay report is published, but whether it can be searched or grouped by job title was not confirmed. |
| Maine (23) | 10 | no → partial | Employee compensation is published by name and agency, without a job title search: partial. |
| Minnesota (27) | 10 | partial → yes | Full payroll files for FY2011 to FY2026 include job classification, so anyone can filter pay by title. |
| Nevada (32) | 10 | no → partial | Pay ranges by class and a workforce report with salary ranges are published: partial, the same as Nebraska's pay ranges. |
| New Jersey (34) | 10 | yes (unchanged); note rewritten | Confirmed: the Payroll Explorer searches by title. |
| New Mexico (35) | 10 | yes → partial | Salaries are listed per employee within each agency with their classification, but there is no search, filter or total by classification. |
| North Dakota (38) | 10 | yes (unchanged); note rewritten | Confirmed: the dashboard has a Position Description filter. |
| Ohio (39) | 10 | yes → partial | Salaries are shown by agency or by employee; no job title search or grouping was found. |

## Criterion 11: federal single audit on time

**Rule.** Yes only when the latest filed single audit met its deadline and the next one isn't already overdue and unfiled, per the Federal Audit Clearinghouse.

1 entry changed.

| Place | Criterion | Change | Reason |
| --- | --- | --- | --- |
| North Dakota (38) | 11 | yes → no | The fiscal 2024 audit was on time, but the next one is past its deadline and not filed. |

## Criterion 12: open data portal or law

**Rule.** A portal with datasets beyond spending counts. Yes if it is general-purpose (Socrata, CKAN, an ArcGIS Hub with tabular data) or the state has an open data law; partial if it is map/GIS only. A spending- or finance-only site doesn't count. A recorded search that found nothing is no.

18 entries changed.

| Place | Criterion | Change | Reason |
| --- | --- | --- | --- |
| Alaska (02) | 12 | yes → partial; note rewritten | The cited checkbook is spending-only, which doesn't count. The state's Socrata site holds only finance datasets; the Alaska Geoportal is a GIS hub. |
| Arizona (04) | 12 | yes → partial | Its only non-spending portal is a map/GIS data hub, which is partial under the rule. |
| Arkansas (05) | 12 | yes → partial | Its only non-spending portal is a map/GIS data hub, which is partial under the rule. |
| Florida (12) | 12 | yes → partial | Its only non-spending portal is a map/GIS data hub, which is partial under the rule. |
| Idaho (16) | 12 | yes → partial | Its only non-spending portal is a map/GIS data hub, which is partial under the rule. |
| Kansas (20) | 12 | yes → partial | Its only non-spending portal is a map/GIS data hub, which is partial under the rule. |
| Kentucky (21) | 12 | yes → partial | Its only non-spending portal is a map/GIS data hub, which is partial under the rule. |
| Maine (23) | 12 | yes → partial | Its only non-spending portal is a map/GIS data hub, which is partial under the rule. |
| Minnesota (27) | 12 | yes → partial | Its only non-spending portal is a map/GIS data hub, which is partial under the rule. |
| Nebraska (31) | 12 | yes → partial | Its only non-spending portal is a map/GIS data hub, which is partial under the rule. |
| New Mexico (35) | 12 | yes → unknown; note rewritten | The cited Sunshine Portal is a finance transparency site, which doesn't count, and its act is a finance transparency law, not an open data law. Nothing else was checked. |
| North Carolina (37) | 12 | yes → partial | Its only non-spending portal is a map/GIS data hub, which is partial under the rule. |
| Rhode Island (44) | 12 | yes → partial | Its only non-spending portal is a map/GIS data hub, which is partial under the rule. |
| South Carolina (45) | 12 | unknown → no; note rewritten | The note records a search that found no portal and no open data law or policy, the same evidence recorded as no for Louisiana, Mississippi, Nevada and Wisconsin. |
| South Dakota (46) | 12 | unknown → no | The note records a search that found no portal and no open data law or policy, the same evidence recorded as no for Louisiana, Mississippi, Nevada and Wisconsin. |
| Utah (49) | 12 | unknown → partial; note rewritten | The state's open data hub is the Utah Geospatial Resource Center's GIS hub: partial. |
| West Virginia (54) | 12 | yes → partial | Its only non-spending portal is a map/GIS data hub, which is partial under the rule. |
| Wyoming (56) | 12 | unknown → no | The note records a search that found no portal and no open data law or policy, the same evidence recorded as no for Louisiana, Mississippi, Nevada and Wisconsin. |

## Criteria 13 to 16: Volcker Alliance values merged for states 45 to 56

**Rule.** Where a direct check left criteria 13 to 16 unknown, the Volcker Alliance's FY2019 indicator fills the gap and counts at half weight.

20 entries changed.

| Place | Criterion | Change | Reason |
| --- | --- | --- | --- |
| South Carolina (45) | 15 | unknown → no; note rewritten | Unknown after a direct check; the FY2019 indicator was "no". |
| South Dakota (46) | 15 | unknown → no; note rewritten | Unknown after a direct check; the FY2019 indicator was "no". |
| Tennessee (47) | 15 | unknown → yes; note rewritten | Unknown after a direct check; the FY2019 indicator was "yes". |
| Tennessee (47) | 16 | unknown → yes; note rewritten | Unknown after a direct check; the FY2019 indicator was "yes". |
| Texas (48) | 15 | unknown → no; note rewritten | Unknown after a direct check; the FY2019 indicator was "no". |
| Utah (49) | 15 | unknown → no; note rewritten | Unknown after a direct check; the FY2019 indicator was "no". |
| Utah (49) | 16 | unknown → no; note rewritten | Unknown after a direct check; the FY2019 indicator was "no". |
| Vermont (50) | 14 | unknown → yes; note rewritten | Unknown after a direct check; the FY2019 indicator was "yes". |
| Vermont (50) | 15 | unknown → no; note rewritten | Unknown after a direct check; the FY2019 indicator was "no". |
| Virginia (51) | 14 | unknown → yes; note rewritten | Unknown after a direct check; the FY2019 indicator was "yes". |
| Virginia (51) | 15 | unknown → no; note rewritten | Unknown after a direct check; the FY2019 indicator was "no". |
| Virginia (51) | 16 | unknown → no; note rewritten | Unknown after a direct check; the FY2019 indicator was "no". |
| Washington (53) | 14 | unknown → yes; note rewritten | Unknown after a direct check; the FY2019 indicator was "yes". |
| Washington (53) | 15 | unknown → no; note rewritten | Unknown after a direct check; the FY2019 indicator was "no". |
| West Virginia (54) | 15 | unknown → no; note rewritten | Unknown after a direct check; the FY2019 indicator was "no". |
| Wisconsin (55) | 14 | unknown → yes; note rewritten | Unknown after a direct check; the FY2019 indicator was "yes". |
| Wisconsin (55) | 15 | unknown → no; note rewritten | Unknown after a direct check; the FY2019 indicator was "no". |
| Wyoming (56) | 14 | unknown → yes; note rewritten | Unknown after a direct check; the FY2019 indicator was "yes". |
| Wyoming (56) | 15 | unknown → no; note rewritten | Unknown after a direct check; the FY2019 indicator was "no". |
| Wyoming (56) | 16 | unknown → no; note rewritten | Unknown after a direct check; the FY2019 indicator was "no". |
