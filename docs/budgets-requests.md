# Budgets: requests to the lead

Changes to `schema/budgets.ts`, `pipeline/budgets/lib/` and shared tests that place workers need but may not make themselves. Add yours under a heading with the place and date.

## Minnesota (27), 2026-12-12

Minnesota is blocked by the stage-label check alone. Its place file (`pipeline/budgets/mn/27.ts`, parser `pipeline/budgets/mn/cfs.ts`) reads three bienniums (FY 2022-23, 2024-25, 2026-27), proposed and enacted, both years each: 12 snapshots, 9 tables each (all funds by agency, bill area and fund; revenue by type, category and fund; General Fund by agency, bill area and revenue type). Every other check passes: sums, totals, general within all, units, timeline, quotes, and the pdfplumber second reading (87 of 91 checks per cycle; the 4 that fail are the `stage-*` checks, one per snapshot). It is not registered in `places/index.ts`, because `tests/budgets/data.test.ts` requires data for every registered place. To see the failures, run `pipeline/budgets/run.ts --place 27` after registering it.

The failures are vocabulary. Minnesota Management and Budget (MMB) publishes the State's all-funds budget as the Consolidated Fund Statement, in a Governor's recommendation edition and an end-of-session edition. Its column headers abbreviate the stage:

| Edition | Document title (PDF) | Column header as printed |
| --- | --- | --- |
| Governor, Jan 2025 | 2025 Governor's Recommendations - Consolidated Fund Statement | `Governor's Rec 2026` |
| Governor, Jan 2023 | 2023 Governor's Recommendations - Consolidated Fund Statement | `Governor's Rec 2024` |
| Governor, Jan 2021 | Consolidated Fund Statement - 2021 Governor's Recommendations | `Gov Rec 2022` |
| Enacted, 2025 session | End of 2025 Legislative Session - Consolidated Fund Statement | `EOS 25 Fcst 2026` |
| Enacted, 2023 session | End of 2023 Legislative Session - Consolidated Fund Statement | `EOS 23 Fcst 2024` |
| Enacted, 2021 special session | End of 2021 1st Special Legislative Session - Consolidated Fund Statement | `EOS 21 Fcst 2022` |

`checks.ts` requires the snapshot's `columnLabel` to name its stage, and for adopted figures in an unlabeled column it requires the document title to name it. Neither the proposed regex nor the adopted regex knows these forms. MMB's other statewide documents (the General Fund balance analysis: `Gov FY 2026`, `EOS FY 2026`; the financial summaries: `Fiscal Year 2026`) are no better. The per-agency budget books print `Governor's Recommendation FY26` and `Enacted Budget FY26` in full, but they have no statewide total.

Asked:

1. **Proposed:** add `\bgov(ernor'?s)? rec\b` (case-insensitive) to `STAGE_WORDS.proposed`. "Rec" is MMB's abbreviation for recommendation, and the document title says "Governor's Recommendations".
2. **Adopted:** add `\bEOS\b` and `end of (the )?\d{4} (1st special )?(legislative )?session` to `STAGE_WORDS.adopted`. MMB's enacted-budget page (https://mn.gov/mmb/budget/current-budget/current-enacted-budget/) lists these end-of-session statements as the documents of the "2026-2027 Enacted Biennial Budget". Alternatively, the snapshot-level check could accept a stage-naming document title, as the figure-level check already does.
3. **A ruling on "Fcst":** the enacted columns read `EOS 25 Fcst`. `NOT_A_BUDGET` matches "forecast" but not "Fcst", so the check would pass once (2) lands, but the word is printed and should be decided openly, not slipped past. MMB labels every post-session figure a forecast because much of Minnesota's budget is open or forecast-driven appropriations (school aids, Medical Assistance): the end-of-session statement is MMB's estimate of spending under the laws as enacted, and it is the only statewide all-funds statement of the enacted budget. The place file says so in each adopted snapshot's notes. If you rule it out, the enacted snapshots go, and with them the Census cross-check (FY 2024: $61,845,684,000 enacted, all funds, against Census general expenditure of $60,738,803,000, a ratio of 1.018).

**RESOLVED 2026-12-12.** The lead accepted MMB's labels: "Governor's Rec" (and "Gov Rec") is the proposed stage, and "EOS <yy> Fcst" (End of Session forecast) is the adopted stage, with the visible note "Minnesota Management and Budget's end-of-session estimate of the enacted budget" on every enacted snapshot. The Minnesota worker added the approved aliases as a data table, `pipeline/budgets/lib/stage-aliases.ts`: each alias matches a whole column header and names one stage, and the general "not a budget" words are not applied to it. `checks.ts` consults the table, and `tests/budgets/stage-aliases.test.ts` covers it. The 4 failing checks per cycle were the `stage-*` checks, one per snapshot; all 91 per cycle now pass. Minnesota is registered and its data is regenerated.

Before the ruling, the plan was: once (1) and (2) land, and (3) if accepted, register `MINNESOTA` from `../mn/27.ts` in `places/index.ts` and run `npx tsx pipeline/budgets/run.ts --place 27`. The raw-file manifest is already at `data/raw-manifests/budgets-27.json`.

Two smaller points:

4. **Paths.** The budget worker prompt lists `pipeline/budgets/<code>/`, `data/raw-manifests/budgets-<code>.json` and `data/sources/budgets-<code>.json`. The runner and `tests/budgets/data.test.ts` name the last two by place id (`budgets-27.json`). Minnesota follows the runner. Its place file is in `pipeline/budgets/mn/`, as the prompt says, not `places/27.ts` as the recipe says.
5. **For information:** MMB's site (mn.gov/mmb) serves a Radware bot check to curl from the workspace for most HTML pages, but not for its PDFs under mn.gov/mmb-stat. Everything the place file reads is a PDF there or a session-law page on revisor.mn.gov, so the runner can fetch it all with curl. The index pages were read once in the user's Chrome to find the PDF links.

## New York (36), 2026-12-12

New York is blocked by the stage-label check alone, on its proposed snapshots. Its place file is `pipeline/budgets/ny/36.ts` (reader `pipeline/budgets/ny/socrata.ts`, tests `tests/budgets/ny-socrata.test.ts`); it is not registered in `places/index.ts`, and the raw-file manifest is at `data/raw-manifests/budgets-36.json`.

What it reads: the Division of the Budget's appropriation datasets on data.ny.gov, non-capital, Executive Budget (proposed) and Enacted Budget (adopted), for FY 2022, 2023, 2025, 2026 and 2027 adopted and FY 2022, 2023, 2024, 2026 and 2027 proposed (data.ny.gov has no enacted 2023-24 and no executive 2024-25 non-capital dataset). Per snapshot: all funds by agency, by fund type and by appropriation category; General Fund by agency; all-funds, General Fund and other-funds totals. Each table is a grouped sum and each total an ungrouped sum, both computed by data.ny.gov, so every figure has a query URL and sha256. Dates come from the Assembly's bill-status pages (introduction and final passage of the State Operations bill), its joint budget hearing pages (FY 2026, 2027) and the Governor's press releases (FY 2024, 2026, 2027). Every check passes for the adopted snapshots (sums, totals, general within all, general plus other equals all, units, timeline, quotes). For the proposed snapshots every check passes except `stage-*`.

The failure is vocabulary. The Executive Budget datasets head the budget year's column `Appropriations Recommended 2026-27` (and `... 2025-26`, `2023-24`, `2022-23`, `2021-22`). `STAGE_WORDS.adopted` contains `appropriat`, which matches the noun "Appropriations", so the header names both stages. The enacted datasets' header, `Enacted Appropriations 2026-27`, passes.

Asked:

1. **Proposed alias:** add to `STAGE_ALIASES` the pattern `/^Appropriations Recommended (19|20)\d{2}-\d{2}$/`, stage `proposed`, publisher "New York State Division of the Budget", meaning "Appropriations recommended in the Governor's Executive Budget for the fiscal year". (Alternatively, narrow the adopted word to `appropriated`; "Enacted Appropriations" still names the adopted stage through "enact".) Then register `NEW_YORK` from `../ny/36.ts` in `places/index.ts` and run `npx tsx pipeline/budgets/run.ts --place 36`. If you decline, the adopted snapshots stand on their own: drop the `executive(...)` entries from `DATASETS` and register.
2. **A ruling on positions (optional):** both datasets carry `Estimated FTEs 03/31/2027`, the Division of the Budget's workforce level for the end of the budget year under that version of the budget. `NOT_A_BUDGET` refuses "estimat", and the same header is in the executive and enacted datasets, so a header alias cannot name the stage; only the document title does. Positions are left out until you rule.
3. **Capital (optional):** capital projects appropriations are separate datasets (enacted FY 2027: `a9yt-44f6`). Recorded as their own all-funds table on their own basis key, they fail `general-within-all`, which compares every General Fund total with every all-funds total whatever the basis (the non-capital General Fund is larger than all capital appropriations). Comparing within a basis key would let a place record both. Left out for now.
**RESOLVED 2026-12-12.** The lead approved (1): `Appropriations Recommended <yyyy>-<yy>` is the proposed stage for the Division of the Budget, added to `pipeline/budgets/lib/stage-aliases.ts` with a test in `tests/budgets/stage-aliases.test.ts`. New York is registered and its data generated (FY 2022 to 2027, 10 snapshots, every check passing). The FY 2023 Census ratio (1.626) is shown as a note on that snapshot: appropriations are spending authority across all funds, not spending. Revenue stays out: the Financial Plan's revenue tables are not machine-readable on data.ny.gov (its only revenue dataset, `eda3-in2f`, is actuals through FY 2022). (2) and (3) are still open.

4. **For information:** www.budget.ny.gov closes the connection on curl from the workspace (TLS completes, then "Empty reply from server"), so the Executive Budget books, the Financial Plan (budgeted receipts) and the Enacted Budget reports are not read; nothing in the place file needs it or Chrome. data.ny.gov, nyassembly.gov and governor.ny.gov answer curl; nysenate.gov returns 403. Paths follow the runner (`budgets-36.json`), as Minnesota's do.

## California (06), 2026-12-12

California is blocked by the stage-label check alone. Its place file (`pipeline/budgets/ca/06.ts`, reader `pipeline/budgets/ca/schedules.ts`, test `tests/budgets/ca-schedules.test.ts`) reads six annual cycles, FY 2021-22 to 2026-27, each with three snapshots: the Governor's Budget (January, proposed), the May Revision (May, proposed, a second version as El Paso's preliminary budget is) and the enacted Budget Act (adopted). Per Governor's Budget and enacted snapshot: all funds (DOF's "Budget Total") and General Fund by department (about 200), by agency and by category; all funds by fund; revenue by source and by category, all funds and General Fund; positions by agency; totals from Schedule 1. Per May Revision snapshot: all funds and General Fund by agency, and by fund. It is not registered in `places/index.ts`; the raw-file manifest is at `data/raw-manifests/budgets-06.json` (named by place id, as Minnesota's and New York's are).

With the three aliases below added in a local run (not committed), all 70 checks of every cycle pass, including the pdfplumber second reading, the quotes, the timeline and general plus other equals all. Without them only the `stage-*` checks fail (three per cycle).

The failures are vocabulary. Everything comes from the Department of Finance's eBudget site. DOF prints its summary schedules twice, "at 2026-27 Governor's Budget" in January and "at 2026 Budget Act" in June, and both editions head the budget year's column the same way:

| Version | Where | Budget-year column header as printed |
| --- | --- | --- |
| Governor's Budget | `SCHEDULE 9 AT 2026-27 GOVERNOR'S BUDGET` (also Schedules 1, 4, 8) | `Estimated 2026-27` (Schedules 8, 9), `Proposed 2026-27*` (Schedule 4) |
| Enacted | `SCHEDULE 9 AT 2026 BUDGET ACT` (also Schedules 1, 4, 8) | `Estimated 2026-27` (Schedules 8, 9), `Proposed 2026-27*` (Schedule 4) |
| May Revision | eBudget May Revision Budget Detail (no schedules are published) | `May Revision Total State Fund*` |

Only the schedule title names the version. The Budget Act edition's columns do hold the enacted budget: its 2026-27 Budget Total is $351,709,797 thousand against $348,933,558 thousand at the Governor's Budget, and its positions 482,088.9 against 481,849.5. So the place file records each column as the schedule title and the column header together, both printed on the page: `SCHEDULE 9 AT 2026 BUDGET ACT: Estimated 2026-27 / Budget Total`. That makes a whole-header alias able to name the stage (the same problem as New York's open point 2, where one header is in both editions).

Asked:

1. **Proposed alias (DOF):** `/^SCHEDULE \d{1,2} AT (19|20)\d{2}-\d{2} GOVERNOR'S BUDGET: ((Estimated|Proposed) )?(19|20)\d{2}-\d{2}\*? \/ (General Fund|Special Funds|Selected Bond Funds|Budget Total|Total|Expenditure Totals|Positions)$/`, stage `proposed`, meaning "The budget year's column of a DOF summary schedule printed at the Governor's Budget".
2. **Adopted alias (DOF):** the same pattern with `AT (19|20)\d{2} BUDGET ACT` in place of the Governor's Budget, stage `adopted`, meaning "The budget year's column of a DOF summary schedule printed at the Budget Act (the enacted budget)". This includes Schedule 4's `Proposed 2026-27*` in the Budget Act edition, which is the enacted position count; if you rule that out, positions leave the enacted snapshots.
3. **Proposed alias (eBudget):** `/^May Revision Total (State|General|Special|Bond) Fund\*$/`, stage `proposed`, meaning "The Governor's May Revision of the proposed budget". "Revision" matches `NOT_A_BUDGET` ("revis"), but the May Revision is the Governor's revised proposal before the Legislature acts, not a revised enacted budget.
4. **A ruling on the May Revision's figures:** DOF publishes no summary schedules with the May Revision. eBudget's May Revision Budget Detail data gives each agency's January figure and its May Revision change, and its page adds them; the place file records that sum as a derived figure (method "May Revision proposed figure = January Proposed Total ... plus the May Revision's Change*"). Totals are the Governor's Budget Schedule 9 printed total plus the change (for all state funds the data states the total change; for the General Fund, special and bond funds it is the agencies' changes added up, as eBudget's page footer does). The place file refuses the data unless its January figures equal the Governor's Budget Schedule 9 totals for every fund, which they do in all six years. If you rule the derivation out, the May Revision snapshots go and its date stays as an event.

After approval: add the aliases to `lib/stage-aliases.ts`, register `CALIFORNIA` from `../ca/06.ts` in `places/index.ts`, and run `npx tsx pipeline/budgets/run.ts --place 06`. The Census cross-check (FY 2024) is the 2023 Budget Act's Budget Total, $310,803,865,000, against Census general expenditure of $518,966,193,000, a ratio of 0.599; the differences list the federal funds Schedule 9 prints outside the Budget Total ($143,881,708,000).

5. **For information:** eBudget's pages are a JavaScript app, but its PDFs and its JSON data (`/api/<budget|publication>/<p|m|e>/<year>/...`) answer curl from the workspace; nothing needed Chrome. The Budget Summary's "Summary Charts" are images, so they are not read.
