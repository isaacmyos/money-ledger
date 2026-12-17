# Census state finances: sources, basis and mapping

How `pipeline/census/` turns the US Census Bureau's Annual Survey of State and Local Government Finances into `data/places/<fips>.json` for the 50 states and DC. The mapping itself is data in `pipeline/census/mapping.ts`; this file explains it and the judgment calls.

## Years and files

Fiscal years 2012 to 2024. 2024 is the latest Census year: its Individual Unit File was posted in August 2026, the GS00LOCALFIN bulk table (updated September 2026) ends at 2024, and Census's 2025 folder does not exist yet. Earlier years would work the same way, but the project asked for about 2012 onward.

| What | Years | File |
| --- | --- | --- |
| Item detail (state by level of estimate, by item code) | 2012-2024 | `<yy>statetypepu.txt` inside each year's Individual Unit File zip |
| Published totals (Table 1, State and Local Government Finances by Level of Government and by State) | 2012-2016 | `<yy>slsstab1a.xlsx` (US-MS) and `<yy>slsstab1b.xlsx` (MO-WY) |
| | 2017-2021 | `<yy>slsstab1.xlsx` |
| | 2022-2024 | `GS00LOCALFIN.zip`, the bulk download of data.census.gov table GOVSLOCALFINTIMESERIES.GS00LOCALFIN (Census stopped posting per-year workbooks) |
| Population | 2012-2019 | 2010-2020 intercensal state estimates, `sc-est2020int-alldata6.csv` (summed over age, sex, race and origin) |
| | 2020-2024 | Vintage 2025 state totals, `NST-EST2025-ALLDATA.csv` |

Exact URLs are in `pipeline/census/years.ts`. Every downloaded file's URL, retrieval date and sha256 are in `data/raw-manifests/census.json`, and every cited source is in `data/sources/census.json`. The field-to-item table, with each field's explanatory note, is written to `data/mappings/census-general.json` (shape checked by `schema/mappings.ts`). Each item-based receipt points to it (`mapping: "census-general"`, `items: []`) and has its own note only when it adds something specific to the record: a real zero, or a rounding remainder. Every record has `receipts.population`. The pipeline no longer writes `data/index.json`; the site build derives it.

Two file details matter:

- **State codes.** The 2012-2016 item files number states 01-51 alphabetically (DC = 09), not by FIPS. The 2017+ files use FIPS. `states.ts` converts the codes, and a test checks the order.
- **Vintage.** For each year, the totals come from the table of the same vintage as the item file. GS00LOCALFIN also carries 2017-2021, but those years were revised after the item files came out. For example, Indiana's 2020 state federal aid is $26.73 billion in GS00 and $19.38 billion in both the item file and the October 2024 `20slsstab1.xlsx`. Mixing vintages would push billions into "other", so 2017-2021 use the workbooks.

## Basis: Census general revenue and general expenditure

Every record has `basis: "census_general"`.

- **Revenue total** = Census *general revenue*, Table 1 line 2 (GS00 `LF0002`). It is taxes, intergovernmental revenue, current charges and miscellaneous general revenue. It excludes utility revenue, liquor store revenue and insurance trust revenue.
- **Spending total** = Census *general expenditure* = intergovernmental expenditure (line 55, `LF0092`) + direct general expenditure (line 66, `LF0103`). This is Census's own definition, and its State Government Finances table prints it as "General expenditure". It excludes utility, liquor store and insurance trust spending. Intergovernmental spending is included, so a state's aid to its school districts is part of its K-12 spending.
- **Debt** = total debt outstanding at the end of the fiscal year (line 125, `LF0231`): long-term debt, including public debt for private purposes, plus short-term debt. `debtKind` is `gross_outstanding`.

Why general rather than total:

- Insurance trust revenue includes pension investment gains and losses. These swing by hundreds of billions from year to year (2021 gains, 2022 losses), which would make "total revenue" useless for comparing places or years.
- Census's published total revenue and total expenditure for 2022-2024 miss the sum of the public item files by tens of billions per state, all of it in the insurance trust lines. General revenue and general expenditure match to the thousand.

Consequences for the schema fields:

| Field | In these records | Why |
| --- | --- | --- |
| `utility_revenue`, `insurance_trust_revenue` | `outside_basis` | Outside the general basis. The mapping lists the Census items (A91-A94; X and Y codes) so they can be found. |
| `utilities`, `transit` | `outside_basis` | Census classes water, electric, gas and transit systems as utilities, outside general expenditure. |
| `state_aid` | `outside_basis` | This is revenue only for local governments. In state-and-local totals Census removes it as an internal transfer. |
| `local_aid` | value for `state_government`; `outside_basis` for `state_and_local` | Census removes it as an internal transfer in the combined scope. |
| `fire` | `not_applicable` for `state_government` | Census records fire protection only for local governments. State wildfire spending is in natural resources. |

`outside_basis` means "not counted in this measure". `not_applicable` means the government doesn't do it, and it is used only for state-level fire and for DC's state-government records.

## Missing, zero and not applicable

- Census item and GS00 files list only non-zero items. When a state has figures for a year but no line for an item, the amount is a **real zero**. For example, Wyoming and Texas have no individual income tax, so `individual_income_tax` is `{ kind: "value", amount: 0 }`.
- `not_reported` is used only when Census has no figures for a place, year and scope (no item rows or no published total). No such case occurs in 2012-2024, and a unit test covers the rule.
- The District of Columbia has no state government: Census reports all District finances as local government. DC's `state_government` records are entirely `not_applicable`, with a note, and its `state_and_local` records hold the figures.

## Mapping

Item codes start with a letter for their character: A charges, B federal aid, C state aid, D local aid, T taxes, U miscellaneous revenue, E current operations, F construction, G other capital outlay (2012-2021), I interest, J assistance and subsidies, M/Q aid to local governments and school districts, S payments to the federal government. Two digits give the function (12 elementary and secondary education, 62 police, and so on). The field lists follow Census's own aggregation (`Finance_Aggregate_Lines_<year>.xlsx` in the 2017-2021 zips).

| Field | Census items |
| --- | --- |
| property_tax | T01 |
| sales_tax | T09 (general sales and gross receipts only) |
| individual_income_tax | T40 |
| corporate_income_tax | T41 |
| other_taxes | T10-T16, T18 (sports betting, from 2023), T19-T29, T50, T51, T53, T99: selective sales (fuel, tobacco, alcohol, insurance premiums, utilities, amusements), licenses, severance, death and gift, documentary and other taxes |
| federal_aid | all B codes |
| local_aid | all D codes |
| charges_fees | A01-A89 (current charges) |
| other_revenue | U codes (interest earnings, special assessments, sale of property, fines, rents, royalties, donations, net lottery revenue, other) + rounding remainder |
| k12_education | E/F/G12, M12, Q12 |
| higher_education | E/F/G16 and 18, M18, Q18, J19 |
| public_welfare | E74, E75, E77, E79, F/G77 and 79, J67, J68, M67, M68, M79, S67 |
| health | E/F/G32, F27, G27, M32 |
| hospitals | E/F/G36, M36 |
| highways | E/F/G44 and 45 (including toll highways), M44 |
| police | E/F/G62, M62 |
| fire | E/F/G24 |
| corrections | E/F/G04 and 05, M04, M05 |
| natural_resources | E/F/G54, 55, 56, 59, M59 |
| parks_recreation | E/F/G61, M61 |
| housing_community_development | E/F/G50, M50 |
| sewerage_solid_waste | E/F/G80 and 81, M80, M81 |
| interest_on_debt | I89 (interest on general debt) |
| government_administration | E/F/G23, 25, 26, 29, 31, E27, M23, M25, M29: financial administration, judicial and legal, general public buildings, other governmental administration |
| other | E/F/G01, 03, 21, 22, 52, 60, 66, 85, 87, 89, J85, M01, M21, M30, M52, M60, M66, M87, M89, M91, M94, S89, + rounding remainder |

Outside the basis, and in no total: A90-A94 and E/F/G90-94 and I91-94 (liquor stores and utilities), X and Y insurance trust codes. Debt, cash and exhibit codes (19T-64V, W, X21-X47, Y07-Y61, Z) are stocks, not flows. If any year's file has a code that is not listed somewhere in `mapping.ts`, the run stops.

### Judgment calls

- **Medicaid** is in `public_welfare`, as Census classes it. Vendor payments (E74 medical, E75 other, through 2021; from 2022 the item files no longer have separate vendor-payment codes, and welfare spending is reported under E77/E79) are counted with cash assistance, welfare institutions and state aid to counties for welfare (M79). State payments to the federal government for Medicare drug costs (the Part D "clawback", S67, through 2021) are also counted there. `health` is public health only, and `hospitals` is government-run hospitals.
- **Utilities and transit** are outside general expenditure, so they are `outside_basis`. Through 2021, Census had separate codes for state aid to local water and transit utilities (M91, M94). That aid is general expenditure, and it goes to `other`, not `utilities` or `transit`, so the two fields mean the same thing in every year.
- **Sales tax** is general sales tax only. Fuel, tobacco, alcohol and other selective sales taxes are in `other_taxes`, because readers don't think of a gas tax as "sales tax".
- **Higher education** includes J19 "scholarships and other subsidies", which is mostly state student aid. Census itself files J19 under "other education".
- **"Other education"** (function 21: state education departments, vocational rehabilitation, special schools) is in `other`, not K-12. Census keeps it separate from elementary and secondary education, and it is a grab bag.
- **General support aid** to local governments (M30, for example Minnesota's Local Government Aid) is in `other`. It pays for whatever the local government does, so it has no single function.
- **Health capital codes**: Census's aggregation puts F27 and G27 under health but E27 under other governmental administration. We follow Census.
- **Fire for state governments** is `not_applicable`, not 0, because Census has no state-government fire function.
- **Pass-through entity taxes** are in `corporate_income_tax` as Census reports them. Most states let partnerships and S corporations pay an elective entity-level income tax for their owners (a response to the 2017 federal cap on deducting state and local taxes). Census's survey has two income-tax items, individual (T40) and corporate (T41, "Corporation Net Income Tax"), and its documentation doesn't mention these taxes. In 21 states T41 jumps in one year by 45% or more, by more than T40 moves, and stays up, and Minnesota's own books put about $2.7 billion less in corporate and about $3.4 billion more in individual income tax than Census does (fiscal 2025 against fiscal 2024). So Census appears to count them as corporate income tax. We don't move them, since Census's numbers are never changed; each state's records from the jump year say so (`PASS_THROUGH_ENTITY_TAX` in `pipeline/census/data-notes.ts`; `docs/data-anomalies.md`, "QA round").
- **Libraries, airports, ports, parking, protective inspection, employment security administration and veterans' services** are in `other`. The schema has no field for them.

## Reconciliation

- **Totals.** Revenue total, spending total and debt are Census's published lines × 1,000, so they equal the published table to the dollar.
- **Parts.** Categories are sums of rounded items. Census rounds every item and every published line to the thousand separately, so the items can miss the published total by a few thousand dollars. That remainder goes to `other_revenue` or `other`, and the receipt note states the amount. Over 2012-2024 it is zero in every state-government record. In state-and-local records it is non-zero in 469 of 2,652 remainder fields, at most $10,000.
- **Checks.** The run compares 21,008 published lines with our item sums. Each must agree within the rounding bound (0.5 thousand per item summed, plus 0.5 for the line's own rounding). The lines are general revenue, general expenditure, debt, and 13 sub-lines: federal aid, taxes, property, general sales, individual and corporate income tax, current charges, miscellaneous revenue, K-12, hospitals, highways, police and interest. 19,611 agree exactly, and the rest are within rounding. Any larger gap fails the run.
- **Tests.** `tests/census/reconciliation.test.ts` checks every committed record against `data/census/published-lines.json`: exact totals, parts summing to totals, sources present, and plausible per-person amounts that catch a 1,000x slip. When the raw files are cached it re-reads them (sha256-checked) and rebuilds every record from scratch.

## Revisions

We use Census's latest release that matches its item-level detail. Where a second release of the same year's totals exists, each record whose general revenue, general expenditure or debt differs by more than $1,000 carries a note beginning "Census revised this figure":

- **2017-2021:** compared with the GS00LOCALFIN time series, which revised these years after the item files and workbooks came out. This affects 49-50 states per year in both scopes. For example, Indiana's 2020 state general revenue is $57.6 billion in GS00 versus the workbook figure we use.
- **2023:** compared with Census's 2023 State Government Finances table (September 2025). Our figures come from the later GS00 release. This affects 46 state-government records; California's state general expenditure is $472.0 billion in the older table and $520.7 billion in ours.

## Fiscal years and population

- `fiscalYear` on a record is Census's survey year, which is the year the state's fiscal year ends. Census's state methodology says state fiscal years end June 30, "except for four states with other ending dates: Alabama and Michigan (September 30), New York (March 31), and Texas (August 31)". Census's own directory file (`Fin_PID_2024.txt`) agrees for every state. DC's fiscal year runs October to September (D.C. Code § 1-204.41).
- Local governments in a state-and-local record are included if their fiscal year ended July 1 of the prior year through June 30 of the survey year (Census 2024 methodology). DC is the exception: Census reports it as local government but on the state schedule, so DC's "2024" is its fiscal year ending September 30, 2024. The December 2026 review confirmed this against DC's own ACFR (Exhibit S-1E, tax revenues by source): Census's individual plus corporate income taxes (T40 + T41) equal the ACFR's income and franchise taxes for the same labeled fiscal year in every year 2017-2024 (2024: $4,271,954 thousand in both), and miss the prior year by $66 million to $602 million (`docs/review/scripts/dc_year_check.py`). Each DC record carries a note saying so, and `tests/census/units.test.ts` checks the 2024 figure.
- Population is the July 1 estimate for the record's year. Per-person figures use only the same year's population, following the convention in `docs/ARCHITECTURE.md`. Each record's `receipts.population` names the source.
- 2012, 2017 and 2022 are Census of Governments years that cover every local government. Other years' local figures are sample estimates, and each state-and-local record says which, except DC's: Census's file has both of the District's governments (the District and the Washington Metropolitan Area Transit Authority) in every year 2012-2024, so its figures are never sample estimates and its records carry neither note.

## Running it

```
npm run refresh -- census              # download what is missing or changed, then build and check
npm run refresh -- census --offline    # build only from cached raw files (sha256-checked)
```

A rerun with unchanged sources rewrites nothing. A source whose sha256 changes is downloaded again, and its manifest entry gets a new date.
