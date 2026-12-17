# Capital and bonding projects: method

Gap 13 of `docs/parity-mn.md`. A capital budget or plan says what a government means to build, buy or repair (buildings, roads, parks, pipes, equipment) and the money set aside for it, project by project. The site shows a place's own capital data where it publishes it as a dataset, on a page under the Budget tab (`/<place>/budget/capital/`), on its agency pages where the crosswalk's names match exactly, in its search, and in the Budget tab's line.

Built December 17, 2026 for **New York City, San Diego, San Francisco, Boston, Austin and Mesa**, from their own datasets. The other candidates are held, each with a reason (`data/gaps.json`, dataset `capital`) or listed below as not built yet.

## Rules

- **The publisher's definitions.** Every dataset quotes what its amount is (`amountDefinition`: an appropriation for a year, a project's total budget over its life, a plan's authorizations), what its second figure is where it has one (spent to date, planned spending in the plan's first year), how a line is placed in a period, and what the dataset leaves out.
- **Not payments, not the operating budget.** Capital amounts are plans and authority to spend. They are never added to a checkbook's payments or to the operating budget, and two datasets of one place are never added to each other. The page, the Budget tab's line and the agency cards say so.
- **Lines as the source lists them.** A line is a project (Boston, San Francisco, Austin, Mesa) or a budget line (New York City). Lines of one project with several funding sources, subprojects or phases are added together within one period; each project is rounded to whole dollars once, and every total is the sum of those rounded projects, so the file adds up exactly.
- **Checked against the publisher's own sums.** For the Socrata datasets, the lines are summed on the portal's server by period, agency and project, and a second query asks the server for each period's total; the lines must equal it to the cent or the run stops (`pipeline/capital/lib/socrata.ts`). The file records each period's check. Boston's file is checked against its own data dictionary: each project's total budget equals the sum of the authorizations and grants the dictionary says it is made of, for every project, to the dollar.
- **Agencies join exactly.** A capital agency joins an agency page only when its name equals one of the agency's names under the crosswalk's own normalization and no other agency shares it (`site/pages/capital-data.ts`, the rule contracts and findings use). Mesa's dataset has no department column; its lines are grouped by the City's program category instead, and never joined to agency pages.

## What each place shows

| Place | Dataset | A line | Amount (the publisher's words) | Periods | Check |
| --- | --- | --- | --- | --- | --- |
| New York City | Capital Budget (`46m8-77gv`), Mayor's Office of Management and Budget | Budget line, by project type (the agency it serves) | The budget year's capital appropriation, "to match appropriation numbers in the Capital Budget publication"; all funding sources added | Fiscal 2019 to 2027, each from its Adopted Budget publication (July); the Preliminary and Executive publications are left out, and so are the later-year columns, which the dataset doesn't define ("Year1 + 1") | Every period equal to the server's sum, to the cent |
| San Francisco | Capital Budget for General Fund Departments (`qf4b-pv4d`), Office of Resilience and Capital Planning | Project | "Final amount appropriated for this capital project with the stated funding source", the Board-approved amount at the start of the fiscal year | Fiscal 2016-17 to 2026-27 (the final budget of each) and 2027-28, the second year of the current two-year budget, which the dataset calls a plan | Every period equal to the server's sum |
| San Diego | Capital Improvements Program (CIP) Budget by fiscal year (CSV and data dictionary), Department of Finance | Project (expense accounts and funds added) | “Amount budgeted” in the adopted CIP budget; the dataset: “The CIP budget estimates costs to build and upgrade City infrastructure” | Fiscal 2014 to 2025, adopted rows only (the proposed rows are left out); the dataset, updated July 31, 2026, has no adopted year after fiscal 2025, and a note says so | Read whole from the City's own file; nothing printed to check against, so the run checks the dictionary's definition of the amount column |
| Boston | Capital Plan, FY27-31 Adopted Capital Plan (Analyze Boston, CSV and data dictionary), Office of Budget Management | Project | Total project budget: "The sum of all authorizations and grants associated with a project, including External Funds"; second figure: planned spending in fiscal 2027 from bonds, other City funds and grants | One period: the five-year plan | Each project's total budget equals its authorizations and grants ($4,470,029,155); the description's "$4.4 Billion plan" is said in a note |
| Austin | Capital Open Budget (`ad5y-pg42`), Budget Office | Project (subprojects added) | Appropriation to date and expenses to date of active capital projects, "which can be funded through multiple fiscal year capital budgets" | One list of active projects, named by the fiscal year under way | Both figures equal to the server's sums |
| Mesa | CIP Budget (`9bk7-3e9s`), Office of Management and Budget | Project (programs and phases added) | "The current project budget for the total project cost over the life of the project"; second figure "The current accumulated expenditures" | One list of financially active projects, named by the fiscal year | Both figures equal to the server's sums |

Sizes: `data/capital/` holds 1.46 MB (New York City 705 KB, San Francisco 391 KB, San Diego 221 KB, Mesa 57 KB, Austin 45 KB, Boston 44 KB); raw answers in `data/raw/capital/` are 2.9 MB (not committed). The six built pages weigh 138 KB in `dist/` (22 to 26 KB each); the agency-page cards and search rows add a few KB.

## Triage of the `capital_debt` candidates (December 17, 2026)

The inventory marks the `capital_debt` item machine-readable for 24 places (the parity audit counted 17 before the last inventory pass). Each was read against the gap: a capital budget, plan or project list, by year and agency, with an amount the source defines.

| Place | What it publishes as data | Verdict |
| --- | --- | --- |
| New York City, San Francisco, Boston, Austin, Mesa | Capital budgets, plans or active projects with amounts | **Built** (above). New York City's portal terms couldn't be read (class C in `docs/data-terms.md`, as for its payroll and budget layers); the others' terms are class A or B, accepted by the owner on December 15, 2026. |
| San Diego | Capital budget and actuals CSVs (`cip_fy_budget` and others) | **Built** from the adopted budget by fiscal year: first held on the portal's terms (they bind by download), then built under the owner's standing acceptance of December 17, 2026, recorded in `docs/data-terms.md`. The terms don't restrict automated use. |
| Seattle | City of Seattle Capital Budget (`m6va-m4qe`), fiscal 2018 to 2028 | **Held**: the dataset doesn't say whether its amounts are adopted, proposed or planned (its description is one line), and its row counts change sharply after 2022. Gap entry. |
| Alaska, Connecticut, New York State, Texas | Debt (outstanding debt, debt of authorities, municipal bond ratings) | **Not capital projects**: their capital budgets are only in budget documents. Gap entries. |
| Oklahoma | Capital plan submittals for fiscal 2015 only | **Held, outdated**. Gap entry. |
| Raleigh | Adopted Capital Projects layer: fiscal 2017 to 2021 columns, last changed 2018 | **Held, outdated**. Gap entry. |
| Dallas | Capital improvement program dataset uploaded 2021; current bond layers are locations without budgets | **Held, outdated**. Gap entry. |
| Houston | Capital improvement plan spreadsheet uploaded 2023 | **Held, outdated**. Gap entry. |
| Nashville | Capital Projects map layer with Project Budget and Cost to Date by Department/Agency | **Not built yet**: the layer names its fields but doesn't define them; the next candidate, once a definition is found on the City's capital budget pages. |
| Charlotte, Portland (Oregon), Charleston | Map layers of capital projects with a budget field (Total_Project_Budget; current-year budget and estimated total cost; EST_BUDGET) | **Not built yet**: undefined amounts, and Charlotte's and Portland's projects are split across point, line and polygon layers that would have to be joined without double counting. |
| Kansas City | Capital improvements 1996 to 2020; GO KC project data (2025) | **Not built yet**: the GO KC table needs reading. |
| San Jose, San Antonio, Oklahoma City | Project location layers | **Not built yet**: amounts not confirmed. |
| Louisville | Capital Projects layer (American Rescue Plan allocations), last changed 2024 | **Not built yet**: a federal relief program's list, not the City's capital budget. |

## Files and commands

- Schema: `schema/capital.ts`. Pipeline: `pipeline/capital/` (`lib/` shared; one folder per place). Run: `npx tsx pipeline/capital/run.ts [--offline] [--place <id>]`. Gaps: `npx tsx pipeline/capital/gaps.ts [--check]`.
- Site: `site/pages/capital.ts` (page, the Budget tab's line, the agency card), `site/pages/capital-data.ts`; search rows in `site/pages/place-search.ts`.
- Tests: `tests/capital/` (schema, aggregation, the readers rebuilt offline, every committed file), `tests/site/capital.test.ts`, `e2e/tax-breaks.spec.ts` (both layers' pages, with axe at 390 and 1280 px).
