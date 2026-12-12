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
