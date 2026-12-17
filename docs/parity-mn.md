# Minnesota parity audit: Minnesota Money Ledger and Every Tax Dollar

Written December 15, 2026, for the lead. It compares the owner's original site, Minnesota Money Ledger, with Every Tax Dollar's Minnesota pages, and plans how the national site reaches the owner's bar everywhere.

The owner asked for three things:

- "I want us to have the level of detail on the MN site we made on the other states and cities."
- "Same data plus more if we can."
- "Same UI/UX."

## What was read

- **Minnesota Money Ledger** (`/home/claude/minnesota-money-ledger`, commit `fa3bd5a`): everything in `public/index.html`.
  - The page script: views, search, Ask tools and router.
  - The inline data blob, `const D=…` on line 352 (about 570 KB, data pulled December 2, 2026), including its `SRC` source keys.
  - The lazy files `payees-all.json`, `agency-payees-2026.json` and `review.json`.
  - `api/` (ask, feedback), `lib/tools.js`, `scripts/review/*.py`, `scripts/privacy/` and `ops/`.
  - The site has no data-build scripts in the repo: its numbers were pulled and parsed by hand or in sessions. The repo keeps only the Closer look pipeline (`scripts/review/`) and the privacy aggregation.
- **Every Tax Dollar** (`/home/claude/money-ledger`, commit `70a2168`):
  - `dist/` as built at 03:41 UTC today, after that commit, from a tree with other agents' uncommitted `site/` changes. It wasn't rebuilt, to save disk.
  - Pages read: `dist/mn/**`, `dist/mn/minneapolis/**`, and `al`, `ca` and `ct` for contrast.
  - The tab list of every state, plus `/compare/`, `/places/`, `/federal/`, `/transparency/`, `/audit-findings/` and `/data/`.
  - `docs/` (PROJECT, ARCHITECTURE, the checkbook, budget, payroll and workforce methods, and the queue and triage files), `schema/`, `data/inventory/*.json` (115 files), `data/checkbooks/27.json`, `data/gaps.json` and `site/ask/`.
- **Network:** one check of the live Minnesota site (robots.txt, then three ranged GETs with the honest User-Agent). It found that `legacy-projects.json` returns 404 (see Appendix A).

### Legend

- **Effort:**
  - **S** is under a day of agent work: one change, one review.
  - **M** is two to five days, including tests and review.
  - **L** is one to three weeks, or rolling work place by place.
- **Coverage on Every Tax Dollar** counts 116 places: the federal government, 50 states plus DC, and 64 cities.
  - "All" means all 116 (or all 51 states, or all 64 cities).
  - "Checkbook places" means the 41 places with `data/checkbooks/<id>.json`: 21 states and 20 cities.
  - "Budget places" means the 100 places with `data/budgets/<id>/`: 49 states and 51 cities.
  - "Payroll file" means `data/payroll/`, which has Minnesota only. The payroll triage found 29 places buildable and 12 partial.

## Summary

Every Tax Dollar at Minnesota already matches or beats the original on these:

- the overview's shape (hero with three views, household calculator, "of every $100");
- "what they bought" categories;
- the workforce drill-down (the payroll pilot is Minnesota);
- the budget (proposed versus adopted, timeline);
- federal grants by program;
- single-audit findings, in more detail;
- receipts, inflation and per-person defaults, cross-state comparison, and transparency.

Its depth stops where the original's best material starts:

- the payee ledger: every payee, every year, by agency;
- per-agency pages that join payments, budget, staff and audits;
- Grants;
- Finances: the General Fund outlook, reserve, balance sheet, bonding bill, contracts, purchase orders, tax breaks and subsidies;
- the Legislative Auditor's reports;
- Closer look;
- Local: 858 cities, 86 counties, 328 school districts and the townships;
- search across all of them (now built on a place's pages: gap 7, section 13).

Two kinds of gap need different fixes:

- **The ledger depth is a schema limit.** The checkbook framework stores only the top 100 payees a year and no agency × payee, even though the raw downloads behind them are cached in `data/raw/checkbooks/` (13 GB, 44 folders).
- **Local, Grants, fiscal condition and audit reports need new shared frameworks.** National sources exist for each: Census unit files and school finances (F-33), USAspending subawards, ACFRs, and FAC pass-through records.

---

## 1–2. Every Minnesota site feature, with its Every Tax Dollar equivalent

The Minnesota site is one page with hash routes. Its navigation is: Overview, Agencies, Payees, Finances, Grants, Audits, Closer look, Workforce, Local, Federal and Sources. The header also has search, share, the theme switch and the Ask button.

Its source keys (`SRC` in `public/index.html`, used by `src(...)` under every card):

| Key | Source | Years used |
| --- | --- | --- |
| `pay` | Open Checkbook State Payments (MMB) | FY2012–FY2027 to date |
| `bud` | Open Checkbook State Budgets (MMB) | FY2026–27 |
| `po` | Open Checkbook Purchase Orders | FY2012–2027 |
| `payroll` | MMB payroll files | FY2011–2026 |
| `fcst` | MMB General Fund balance analysis, end of 2026 session | FY2026–29 |
| `reserve` | MMB Budget Reserve Report 2026 | 2026 |
| `debt` | MMB Debt Capacity Forecast | November 2025 |
| `acfr` | MMB ACFR | FY2025, history FY2016–2025 |
| `cap` | 2026 enacted capital budget listing | 2026 session |
| `pens` | GASB 67 reports via LCPR | June 30, 2025 |
| `cons` | Administration's professional/technical contracts report | FY2026 |
| `te` | Revenue's tax expenditure list | FY2026–29 |
| `tax` | Revenue's Tax Handbook collections | FY2025 |
| `deed` | DEED business assistance report | 1999–2024 |
| `legacy` | LCC Legacy Amendment projects CSV | FY2010–2026 |
| `ola` / `olar` | Office of the Legislative Auditor | 2021–2026 |
| `cities` | State Auditor city finances | 2023, with 2019 and 2022 |
| `counties` | State Auditor county finances | 2021 |
| `towns` | State Auditor town finances | 2023 |
| `schools` | Census School System Finances | FY2024 |
| `fed` | USAspending Minnesota profile | FFY2019–2026 |
| `pop` | Census population estimates | |
| `cpi` | BLS CPI-U, fiscal-year average | |

Closer look adds the Federal Audit Clearinghouse bulk data, Secretary of State business records, ProPublica (IRS Form 990) and Open Checkbook payments for FY2019–2026.

### 1. Overview (`#/`)

**Minnesota site**

- **Data:**
  - **Hero:** state payments in FY2026 ($69.6B), with a trend for FY2012–2026 in three views: dollars, after inflation and per person.
  - **KPIs:**
    - spending per Minnesotan;
    - state employees, with the change from last year;
    - the share paid with federal money;
    - the FY2027 budget and the share spent so far.
  - **Where it goes:** 12 payment categories per person for FY2026, each with its change from FY2025, and a household-size calculator.
  - **Where it comes from:** FY2025 tax collections by tax (10 taxes).
  - **Budget versus spent:** FY2026 and FY2027 to date, and the 7 largest FY2027 budgets with the share spent.
  - **By area of government:** the site's own grouping of the 122 agencies.
  - **Finances KPIs:** General Fund balance, reserve, debt and contracts.
  - **Three teaser cards:** Legacy grants, Legislative Auditor reports and the balance sheet.
  - **Workforce card:** tenure and salary histograms and the work schedule.
  - **Top 10 payees,** with "the 10 largest got X%".
  - **Ask teaser** with 6 sample questions, and "what the data can't show".
- **Interactions:** the three-way view toggle with animated draw-in and hover tooltips, the household calculator, and links into every section.
- **Sources:** `pay`, `pop`, `cpi`, `tax`, `bud`, `payroll`, `fcst`, `reserve`, `debt`, `cons`, `legacy`, `olar`, `acfr`.

**Every Tax Dollar** (`/mn/` and `/mn/state-and-local/`)

- **What matches:**
  - the hero with the same three views (FY2012–2024);
  - the household calculator over "of every $100" spending categories;
  - revenue by source;
  - KPI cards for spending per resident, revenue, debt and federal awards;
  - cards into each tab, including "Agencies & payees: $69.6B paid in FY2026";
  - "what these numbers can't show".
- **What's ahead:** a state-and-local view, comparisons with neighboring states, receipts on every number, and no-JavaScript pages.
- **Shallower:**
  - The headline is Census general spending for FY2024, two years older than the original's FY2026 payments.
  - There's no budget-versus-spent, no area-of-government grouping, no workforce histogram card and no finances card.
  - There's no top-payee card (the top-10 share is only a KPI on the Agencies tab).
- **Coverage:** all places.

### 2. Agencies (`#/agencies`, `#/agencies/<area>`)

**Minnesota site**

- **Data:**
  - 122 agencies, boards and accounts, with payments for FY2012–2026 and FY2027 to date;
  - the FY2026–27 budget and spent amounts by agency;
  - area-of-government labels.
- **Interactions:**
  - A base-year toggle (2012, 2019 or 2025) against FY2026, with the change in dollars and after inflation.
  - A sparkline and the FY2027 budget column.
  - A filter, a sortable table and "show more".
  - Area sub-pages; each row opens the agency's page.
- **Sources:** `pay`, `bud`, `cpi`, `payroll`.

**Every Tax Dollar** (`/mn/agencies/`, "Every agency")

- **What matches:** 118 agencies for FY2026 with FY2025 beside them, the change, the change after inflation, a sparkline, sorting, and readable names with "recorded as …".
- **What's missing:**
  - FY2012–2014 (the file starts at FY2015) and FY2027 to date;
  - the base-year choice;
  - the budget column;
  - areas;
  - rows that open anything.
- **Coverage:** checkbook places (41). The rest get a "why there's no checkbook here" page (`data/gaps.json`).

### 3. Agency page (`#/agency/<name>`)

**Minnesota site**

- **Data:**
  - **Payments trend** FY2012–2026 in dollars or after inflation, with the agency's rank and share of all payments.
  - **Budget:** the share of the FY2026 budget spent, the FY2027 budget and its change, and FY2027 spent so far.
  - **The FY2026 budget by program** (63 agencies have programs), budget against spent.
  - **Legislative Auditor reports** that cover the agency.
  - **Workforce:** employees, wages and job-title count; tenure and salary histograms and schedule; the 8 most common jobs; and a by-year table of employees, wages, overtime and median salary for FY2020–2026.
  - **"Who <agency> paid in FY2026":** every payee (75,478 agency-payee pairs in all), the top 10 as bars, a filterable table and each payee's share.
  - "Check it yourself" links.
- **Interactions:** the view toggle, a lazy-loaded payee table with search, and links into the job pages.
- **Sources:** `pay`, `bud`, `cpi`, `olar`, `payroll`; `agency-payees-2026.json` (2 MB).

**Every Tax Dollar**

- **Built December 16, 2026:** `/mn/agencies/<slug>/` for 117 Minnesota agencies (`docs/agencies-method.md`), joining:
  - the checkbook's payments by fiscal year, FY2015–2026, and the agency's largest payees in FY2026, linked to the payee pages;
  - its budget lines, proposed against adopted;
  - its staff and pay, linked to `/mn/workforce/agency/<slug>/` (divisions, jobs, histograms and by-year figures, deeper than the original's card);
  - the single-audit findings whose text names it.
- **What's missing:**
  - budget execution and programs for Minnesota (gap 9: Minnesota's Open Checkbook Budgets can't be read from the workspace; built December 17, 2026 for nine other places, and shown on the agency pages of Massachusetts, Mesa, Los Angeles, Nashville, Dallas and Delaware);
  - the Legislative Auditor's reports beyond the agencies their titles name (gap 6, built December 17, 2026: an agency page lists the reports whose title names it, and the subrecipients whose single audits name it as the source of an award);
  - the view toggle after inflation, the agency's rank and share of all payments, and the full filterable payee list on the page (it links to the table of every payee, filtered to the agency).
- **Coverage:** every place with two of the three layers, 49 places, reviewed (about 2,770 pages; Fort Worth's checkbook names funds, not departments, so it has none); the matches and the names left unmatched are listed in `docs/agencies-report.md`.

### 4. Payees (`#/recipients`, `#/recipients/<name>`, `#/recipients/q:<query>`)

**Minnesota site**

- **Data:**
  - **FY2026 concentration:** the top 10 and top 100 shares, how many payees got $100M or more, and how many got under $10K.
  - **By type of recipient:** the site's labels for payees over $20M.
  - **The 256 payees** that got $20M or more in any year since FY2019: type, FY2026 amount, change, sparkline for 2019–26 and 8-year total.
  - **"Search every payee":** 54,716 payees paid $5,000 or more in a year from FY2019–2026, with yearly amounts (`payees-all.json`, 2.9 MB). Individuals are aggregated into one row.
  - A note explaining bulk, masked and pension lines.
- **Interactions:**
  - type filter and search;
  - a row expands to the state's spelling, a trend chart and a checkbook link;
  - deep links from search (`q:`) and from Closer look ("State payments to …").
- **Sources:** `pay`.

**Every Tax Dollar** (`/mn/agencies/`, "Who was paid" and "Names not shown")

- **What matches:** the top 100 organizations for FY2026 with kind, change since FY2025 and a trend; the top-10 share; the individuals and not-itemized totals; the redaction log; and privacy enforced in the schema.
- **What's missing:**
  - every payee beyond the top 100;
  - search;
  - 8-year totals;
  - payee pages or drill-down;
  - agency × payee;
  - payee × category;
  - concentration beyond the top 10;
  - a year choice (the pages show the latest year only, though the file holds the top 100 for each year from FY2019).
- **Coverage:** checkbook places (41).
- **Why it's limited:** `schema/checkbook.ts` caps payees at the top 100 for each year. That's the main structural cause of the gap.

### 5. Finances (`#/finances/<f-gf|f-res|f-bs|f-cap|f-pen|f-con|f-po|f-te|f-sub>`)

**Minnesota site:** nine sections with a jump bar, all copied by hand from PDFs.

- **`f-gf`, the outlook:**
  - The General Fund for 2026–27: resources, spending, reserves and the projected balance.
  - How the projection moved.
  - Planning estimates for 2028–29: revenue, spending with inflation, reserves (including a new hospital reserve) and the balance with and without inflation.
  - General Fund spending by area, with 2028–29.
  - General Fund taxes for 2026–27.
- **`f-res`, the reserve and debt:**
  - The rainy-day reserve against MMB's recommended target, plus the cash-flow account.
  - General obligation and other tax-supported debt, against three capacity limits.
- **`f-bs`, the balance sheet (ACFR FY2025):** assets, liabilities, net position and its change; net position FY2016–2025; liabilities by kind; and debt per Minnesotan FY2016–2025.
- **`f-cap`, the 2026 bonding bill:** 244 projects, $1.32B gross, by agency, the largest projects, and a filterable table of every project.
- **`f-pen`, pensions:** 9 plans from their GASB 67 reports: owed, assets, shortfall and funded percentage, with a total.
- **`f-con`, professional and technical contracts in FY2026:** 4,574 documents, $805M, by agency and by type of work; the largest approvals (40) and the top vendors (60), both in tables.
- **`f-po`, purchase orders:** committed amounts FY2012–2026 and FY2026 by agency, committed against paid.
- **`f-te`, tax breaks:** 333 provisions by tax, the largest, and a table of every provision (FY2026, FY2027, year enacted).
- **`f-sub`, business subsidies:** DEED totals of agreements that met their goals, are still active or were terminated, with 2023–24 counts.

**Every Tax Dollar**

- **Partial equivalents:**
  - `/mn/debt/`: Census debt FY2012–2024 with per-resident and after-inflation figures, and the Census pension survey (7 of 10 state-run systems: assets, funded percentage, members, money in and out, a per-system table).
  - `/mn/budget/`: the proposed and adopted totals and General Fund totals, the timeline, agencies and revenue categories, every budget FY2022–2027, and the Census cross-check.
- **What's ahead:** the budget's proposed-against-adopted comparison and timeline, and pensions for all places on one basis.
- **What's missing:**
  - the General Fund balance and forecast;
  - the reserve against its target;
  - debt-capacity limits;
  - the ACFR balance sheet and net position;
  - the bonding bill;
  - pensions on the GASB 67 accounting basis (Census figures differ);
  - contracts and purchase orders for Minnesota (gap 11: its professional and technical contracts are a PDF report, so its Payees tab says why; built December 17, 2026 for nine other places);
  - tax breaks;
  - business subsidies.
- **Coverage:** Census debt and pensions for all places; budgets for 100 places; everything else nowhere.
- **Status, December 17, 2026 (contracts and purchase orders, gap 11):** built for New Jersey (purchasing by agency, commodity sector and vendor), Oregon (purchases recorded in OregonBuys), Louisiana (contracts and amendments the Office of State Procurement approved, FY2021–FY2024, each year equal to its annual report), Chicago, Austin (active contracts at their authorized limits), San Diego, San Francisco, Boston and Detroit, each with its publisher's definitions of the year and the amount, under the Payees tab at `/<place>/agencies/contracts/`; values are never added to payments. Minnesota's report is a PDF, so its Payees tab says why (`docs/contracts-method.md`).
- **Status, December 16, 2026:** the national sources for General Fund and rainy-day fund balances were triaged (gap 5). None is usable: NASBO's terms bind by use and allow personal use only, Pew's site answers with a bot challenge, and Census's cash and security holdings are assets of all funds, not fund balances. Each state's Sources tab says so, with its own audited annual report linked (`docs/fiscal-method.md`, `data/gaps.json`).

### 6. Grants (`#/grants`, `#/grants/q:<query>`)

**Minnesota site** (Legacy Amendment grants only)

- **Data:**
  - $6.31B across 44,509 projects for FY2010–2026, with the FY2025 total;
  - a by-year trend;
  - by fund, by administering agency and by recipient type (individual artists are counted but not named);
  - the largest recipients (60, with obvious spelling variants merged);
  - by county, with per-resident figures for single-county projects (87 rows), and the statewide total;
  - "search every project".
- **Interactions:** sortable and filterable tables, deep links from search and Ask, and project links to legacy.mn.gov.
- **Sources:** `legacy`, `counties`.
- **Bug:** "search every project" loads `legacy-projects.json`, which isn't in the repo and returns 404 on the live site, so the table and Ask's `search_legacy_projects` fall back to an error (Appendix A).
- **Stated gap:** no statewide list of non-Legacy grants exists. Grant payments appear only inside payments by payee.

**Every Tax Dollar:** none.

- **Built December 16, 2026** (`docs/grants-method.md`): a Grants page under every state's and city's Payees tab (`/mn/agencies/grants/`), with three records side by side and never added together: the checkbook's own grant codes by year (Minnesota: its "Grants to nonprofits" category, $1.9B in FY2026, without recipients, since its file comes from the original site's category totals), federal grant subawards Minnesota's agencies passed on (USAspending, FY2019–FY2026, the largest subrecipients, labeled incomplete), and a place's own grant dataset where one is built (Maryland, Vermont, Nashville, Seattle, and California's Grants Portal awards from December 17, 2026). Ask has `get_grants`.
- **Still missing for Minnesota:** Legacy Amendment grants (Minnesota-only; not ported), by county, and recipients of the checkbook's grants.
- **Coverage:** subawards for all 115 places; checkbook grant codes for 36 of the 41 checkbook places (recipients and agencies for 33 since December 17, 2026; Arizona's and California's raw files are too large to download again here); own grant datasets for 5.

### 7. Audits (`#/audits`, `#/audits/<query>`)

**Minnesota site**

- **Data:**
  - 95 Legislative Auditor reports from 2021–2026: financial audits, program evaluations, special reviews, special examinations, IT audits and required audits;
  - finding counts from each report's summary;
  - by year with the kinds of reports;
  - the agencies reviewed most often, linked to their agency pages.
- **Interactions:** a filterable table with a type filter, links to the reports, and the audit list on each agency page.
- **Sources:** `olar`.

**Every Tax Dollar** (`/mn/audit-findings/`, `/audit-findings/`)

- **What's ahead:** every finding in the state government's single audits for FY2025 and FY2024 from the FAC, grouped by federal program, with type, repeat, questioned costs, the auditor's text and links, and filters (material weaknesses, repeats, questioned costs). There's also a national page across all states and cities.
- **Built December 17, 2026** (gap 6, `docs/findings-method.md`, "Subrecipients" and "State auditor reports"), on the same page:
  - the single audits of the organizations the state passed federal money to (its subrecipients), by audit year: how many filed, how many reported findings in those programs, their material weaknesses, significant deficiencies and questioned costs, and the ten largest with findings, each linked to its FAC report (Minnesota, audit year 2025: 594 subrecipients, 121 with findings, 192 findings);
  - the Legislative Auditor's financial audits, program evaluations and special reviews since 2022 (96), the latest eight on the page, with the agency where the title names it;
  - both on the agency pages they name, in Ask (`get_audits`) and in the place's search.
- **What's missing:**
  - the Legislative Auditor's finding counts per report and its reports before 2022;
  - audit years before FY2024 for the state's own audit, and before 2024 for subrecipients.
- **Coverage:** FAC findings and subrecipients for all 115 places; state-auditor report indexes for 4 states (California, the District of Columbia, Minnesota, Texas), the rest triaged in `pipeline/auditor-reports/offices.ts`.

### 8. Closer look (`#/review/<rv-off|rv-pat|rv-how|rv-log>`)

**Minnesota site** (`review.json`, built by `scripts/review/*.py`)

- **Official findings:** 1,950 in all.
  - 292 are Legislative Auditor findings from 2021–2026.
  - 1,658 are federal single-audit findings from 2019–2026 for state agencies and for counties, cities, school districts, nonprofits, tribes and colleges that receive state or state-passed money.
  - Each has its type, a repeat flag, questioned costs, the program, the pass-through agency, the auditor's text, a source link and a link to the state's payments to that entity.
- **Patterns:**
  - 2 named flags, each with two or more independent signals, payments for 2019–2026, innocent explanations, and court or Attorney General records.
  - 10 unnamed aggregate patterns: repeat findings, a tenfold growth screen, child nutrition sponsors, new Human Services payees, autism/ABA names, home care agencies, one-year spikes, a 990 revenue cross-check, agency growth and overtime concentration.
- **Also:** a method page with 8 parts, a review log, and a feedback form for errors and named organizations' responses.
- **Interactions:**
  - a source selector (all, OLA, FAC, questioned costs, repeats);
  - an entity-kind filter;
  - expandable rows;
  - flag charts.
- **Sources:** OLA, FAC bulk, the Secretary of State (40 lookups), ProPublica 990 and payments FY2019–2026.

**Every Tax Dollar:** none.

- The official half now exists as counts: subrecipients' single audits for every place (gap 6, built December 17, 2026), by year, with the largest subrecipients with findings. Not built: the finding-by-finding list with the auditor's text, links to the state's payments to each entity, and the patterns.
- **Coverage:** subrecipient counts for all 115 places; no patterns.

### 9. Workforce (`#/workforce`, `#/workforce/n/<node>`, `#/workforce/job/<title>`)

**Minnesota site** (MMB payroll FY2020–2026, history FY2011–2019)

- **Data:**
  - **A drill-down tree:** state → area of government → agency → job title. Every node has employees on June 30, wages, the job-title count, tenure and salary histograms, and the full-time, part-time and intermittent mix with the temporary share.
  - **KPIs:** wages, overtime, people paid $150K or more, and real wage change since 2020.
  - **Since 2012:** employees, wages and wages after inflation.
  - **Rankings:** most overtime by title; every title with 25 or more people (count, median rate, median wages, overtime); the highest-paid titles.
  - **By work-location county,** and **the largest bargaining units.**
- **Interactions:** the tree drill-down with a breadcrumb trail, a segmented trend, filterable tables, and histogram tooltips.
- **Sources:** `payroll`, `cpi`.

**Every Tax Dollar** (`/mn/workforce/`, `/mn/workforce/agency/<slug>/` for 100 agencies, `/mn/workforce/job/<slug>/`, `/mn/workforce/jobs/`)

- **What matches:** headcount, median salary, wages and overtime share; histograms and schedule; agencies with divisions (deeper); job titles and job pages; the highest paid; overtime by agency and by title; by year FY2016–2026.
- **What's ahead:**
  - the comparison with Census;
  - the ranking against other states on Census's measure;
  - "what the files can't show";
  - "how these figures were checked";
  - static pages.
- **Built December 17, 2026** (gap 14): by work-location county, by bargaining unit and by branch of government, side by side on `/mn/workforce/` (people, median full-time salary and wages for each; counties and units under 3 people counted together), and in Ask's `get_workforce` (`breakdown`, `breakdown_value`). Counts agree with the Minnesota site's within the two sites' rules for people with two positions (`docs/workforce-method.md`).
- **What's missing:**
  - the area-of-government tier as the Minnesota site groups agencies (its own grouping, not a payroll field; the branch is shown instead);
  - FY2011–2015;
  - the people-paid-$150K-or-more and real-wage-change KPIs. The state node shows "paid $150,000 or more", but not the KPI row.
- **Coverage:** the payroll-file layer is Minnesota only (29 buildable, 12 partial per `docs/agents/payroll-triage.md`). The Census survey (ASPEP) layer covers all places.

### 10. Local (`#/local/<cities|counties|schools|towns>/<name>`)

**Minnesota site**

- **Cities (858, State Auditor 2023):**
  - population, spending, per resident, change since 2019, property tax per resident, employees;
  - a size-band filter;
  - a detail row with spending by 6 functions per resident against the median of similar-size cities, plus state aid (LGA) and bonds per resident.
- **Counties (86, 2021):** spending, per resident, human-services share and property tax per resident, with a breakdown by function.
- **School districts (328, Census F-33 FY2024):** enrollment, spending, per student, state share and debt, with revenue by source, salaries and benefits.
- **Townships:** totals for 1,659 townships.
- **Interactions:** a segmented tab bar, search, a size filter, expandable peer comparisons, and deep links from search.
- **Sources:** `cities`, `counties`, `towns`, `schools`.

**Every Tax Dollar**

- `/mn/cities/` lists one city, Minneapolis. Its page (`/mn/minneapolis/`) is a full city profile: Census, budget, Census workforce, debt, federal money and audits.
- `/mn/state-and-local/` gives the statewide state-plus-local totals.
- **What's missing:** 857 cities, every county, every school district, townships and the peer medians.
- **Coverage:** nationally, 64 cities (500,000 people or more, plus each state's largest). No counties, school districts or towns.

### 11. Federal (`#/federal`)

**Minnesota site**

- **Data:**
  - FY2026 payments from federal funds against the General Fund, with the change from last year;
  - payments by fund (the 14 largest), FY2026 against FY2025;
  - federal grants to Minnesota for FFY2019–2026 (USAspending), as a trend;
  - a note on direct payments.
- **Sources:** `pay`, `fed`.

**Every Tax Dollar** (`/mn/federal-money/`, `/federal/states/`)

- **What's ahead:**
  - awards and grants per resident;
  - the share of grants to the state government;
  - grants by program (the top 15 plus the rest);
  - award types;
  - the caveats;
  - the Census federal-aid comparison;
  - a cross-state ranking.
- **Trend: built December 16, 2026** (gap 10). The tab now shows FFY2019–2025 for every state and city, as a chart (after inflation, with actual dollars a tap away) beside a table by type of award, with FFY2026 as a marked "so far" row that is kept off the chart (`data/flows/trend.json`, `site/pages/flows-trend.ts`). A city's years count every recipient in the city, not the city government alone.
- **What's missing:** payments by fund and the federal-fund share of what the state actually paid, which comes from the checkbook's fund dimension.
- **Coverage:** USAspending for all places. A fund dimension would come only from checkbooks that carry fund codes.

### 12. Sources (`#/about`)

**Minnesota site**

- 23 "included" and "gap" entries;
- "what would make the state's own site better" (5 fixes);
- the sources table with years;
- methods;
- a download of the whole dataset;
- a corrections log.

**Every Tax Dollar** (`/mn/sources/`, `/methods/`, `/corrections/`, `/data/`, `/glossary/`, `/mn/transparency/`)

- **What's ahead:** receipts on every figure, per-year notes, the methods page, a glossary, the corrections page, data downloads, and transparency evidence for 16 criteria.
- **What's shallower:** there's no per-place "what's covered and what's missing" across every dataset. `data/gaps.json` explains only missing checkbooks and budgets.
- **Coverage:** all places.

### 13. Search (header)

**Minnesota site:** type-ahead over:

- agencies;
- the 256 payees;
- 858 cities, 86 counties and 328 districts;
- contract vendors;
- the 95 reports;
- the Legacy recipients;
- the 244 bonding projects;
- 381 job titles;
- and "search every payee for X", which opens the full payee file.

**Every Tax Dollar** (gap 7, built December 16, 2026): on national pages, the places and the national pages (`dist/data/search.json`, 9 KB). On a place's pages, also that place's own index, `dist/data/search/<id>.json` (`site/pages/place-search.ts`), fetched the first time search has focus. Results come in groups, best match first (`site/ui/search-rank.ts`):

- **Agencies:** the checkbook's payers in the latest complete year, in the place's own word (Kansas City's "cost centers"), linked to who each paid; the payroll file's agencies or departments and the divisions with a page.
- **Payees:** the 300 largest organizations in the payee ledger, with their page (the top 25) or their row in the table of every payee; a "Search every payee in <place>" row searches the whole table for any other name. Organizations only, as on the tab.
- **Jobs:** every job title in the payroll file, with its page or its row in the list of every title. Titles only, never a person.
- **Local governments:** every government in a state's Local tab, with its page or its row in the table (Texas: 5,659).
- **Pages:** the place's tabs, and the tables of every payee and every job title.

Every row leads to a page the build writes: the build fails on any that doesn't (`placeSearchProblems`). Sizes: the largest index is New York's, 61 KB gzipped (413 KB raw); Minnesota's 54 KB, Kansas City's 26 KB, New York City's 14 KB; 115 files, 8.5 MB in `dist/` before compression. `ui.js` grew from 13.6 KB to 16.3 KB.

- **What's still missing:** programs, reports and grants (none are on the site yet), and budget departments (the Budget tab has no page per department).
- **Coverage:** every state and city; what each index holds follows the place's files.

### 14. Ask the ledger (button and drawer)

**Minnesota site**

- **How it runs:** on the server (`api/ask.js`, Claude Haiku 5.5).
- **Safeguards:** Turnstile, per-IP and site-wide limits, $2 a day and $20 a month caps, a 24-hour cache, and a kill switch.
- **Tools:**
  - `get_overview`;
  - `search_data` (agencies, payees, cities, counties, districts, jobs, reports, Legacy, bonding);
  - `rank_data` (15 datasets);
  - `search_all_payees`, `search_legacy_projects` and `agency_payees`;
  - `show_chart`.
- **Extras:** page-aware suggestions and links back to pages.

**Every Tax Dollar** (`site/ask/`, `api/ask.js`)

- **Status:** built with the same safeguards, minus Turnstile. It's hidden unless the build has `ANTHROPIC_API_KEY`, so `dist/` shows no Ask button.
- **What's ahead:** `compare_places`, `rank_places` and `why_missing` across 116 places, with numbers checked by code.
- **Since built:** `search_payees` (every payee), `agency_payees` (who an agency paid) and `get_local` (a state's local governments). `get_checkbook` and `agency_payees` say what the place's payers are called (`payers_are`, `payer_is_a`): a state's agencies, a city's departments, or the file's own unit, so Ask calls Kansas City's cost centers cost centers, as the pages do (December 16, 2026).
- **What's missing:** audit reports and grants, and charts in answers.
- **Coverage:** all places, once switched on.

### 15. Feedback, share, theme, download

- **Minnesota site:**
  - a feedback form (on Closer look) posting to `api/feedback.js`, with a private `inbox.html`;
  - a share button;
  - light, auto and dark themes;
  - "download data" (the whole JSON);
  - a footer link to the Minneapolis site.
- **Every Tax Dollar:**
  - share and the theme match;
  - downloads are on `/data/`;
  - **feedback: built December 17, 2026** (gap 16). A "Send feedback" form in the footer of every page (a labelled message box with a live character count, an optional email for a reply, and a status line read aloud), posting to `api/feedback.js`, and a private inbox at `/inbox/` (`api/feedback-admin.js`, a bearer token compared in constant time) to list, mark read and delete messages. It's off until the owner sets `FEEDBACK_ADMIN_TOKEN` in Vercel (`docs/operations.md`). Messages are kept 180 days in Ask's Upstash database (newest 500), without IP addresses; the form says so and links the public GitHub issue forms. Ahead of the Minnesota site: limits per hour as well as per day, a links-only check, messages that expire, read and unread, and a token never saved in the browser (Minnesota's inbox keeps its key in sessionStorage). Behind it: no "kind" picker (error, response from a named organization, missing explanation); the label names those cases instead.

### Parity matrix (Minnesota on Every Tax Dollar)

| Minnesota site feature | Every Tax Dollar | Parity | Coverage beyond Minnesota |
| --- | --- | --- | --- |
| Overview hero, three views, household calculator | `/mn/` | Match; data two years older (Census) | All |
| What they bought (categories) | `/mn/agencies/` | Match | 41 checkbook places |
| Agencies table | `/mn/agencies/` | Shallower: no base-year choice, no budget, no areas, rows not clickable | 41 |
| Agency page | none (pieces on workforce and budget) | Missing | none |
| Payees: top lists | `/mn/agencies/` top 100 | Shallower | 41 |
| Payees: every payee, multi-year, search | none | Missing | none |
| Agency × payee | none | Missing | none |
| Budget against spent, by program | none for Minnesota; proposed against adopted instead | Different; execution missing for Minnesota | 9 places with budget against spent or programs (gap 9) |
| General Fund outlook and reserve | none; the Sources tab says why (no usable national source) | Missing | none |
| Balance sheet (ACFR) | none | Missing | none |
| Debt | `/mn/debt/` (Census) | Different basis; capacity limits missing | All |
| Pensions | `/mn/debt/` (Census survey) | Different basis (Census, not GASB 67) | All |
| Bonding bill projects | none | Missing | none |
| Contracts, purchase orders | none for Minnesota (a PDF report; the Payees tab says why) | Missing for Minnesota | 9 places with contract or purchasing data at `/<place>/agencies/contracts/` (gap 11) |
| Tax breaks | none (transparency criterion 16 only) | Missing | none |
| Business subsidies | none | Missing | none |
| Grants | `/mn/agencies/grants/` (checkbook grant codes, federal subawards) | Legacy missing; subawards and other places ahead | All 115 (subawards); 36 checkbook places; 4 grant datasets |
| Legislative Auditor reports | none | Missing | none |
| Single-audit findings | `/mn/audit-findings/` | Ahead | All (own government only) |
| Closer look | none | Missing | none |
| Workforce drill-down | `/mn/workforce/**` | Match or ahead; county, union and branch built December 17, 2026 | Payroll file MN only; Census all; San Francisco's organization groups |
| Local: cities, counties, schools, towns | `/mn/cities/` (Minneapolis only) | Missing | 64 cities nationally |
| Federal grants trend and fund share | `/mn/federal-money/` (FFY2025 by program; every year FFY2019–2025, FFY2026 marked as still reported) | Ahead on programs and the trend; fund share missing | All |
| Search | places, and on a place's pages its agencies, payees, job titles, local governments and tabs | Match, except reports, programs and grants | All |
| Ask | built, off without a key | Shallower toolset | All |
| Feedback form | Footer form on every page and `/inbox/`, off until the owner sets the token | Match (built December 17, 2026); no "kind" picker | All |
| Sources and gaps | `/mn/sources/` and more | Ahead (receipts); gaps list narrower | All |
| Transparency, compare, rankings | national pages | National only | All |

---

## 3. The gaps, ranked by reader value

Ranked by what a resident, reporter or skeptic loses today, weighted by how many places a fix reaches. In the national-source column:

- **(all)** is a source that exists for every state or city;
- **(some)** exists only in some places;
- **(MN)** is Minnesota-only.

| # | Gap | National sources | In `data/inventory`? | Effort | Shared framework? |
| --- | --- | --- | --- | --- | --- |
| 1 | **Payee depth:** every payee with multi-year history, search, agency × payee, payee × category, payee pages | **(some)** Checkbooks: 41 built, with raw downloads cached in `data/raw/checkbooks/`. Minnesota's are already exported by the original site (`payees-all.json`, `agency-payees-2026.json`) | Yes: `checkbook`, and the queue is triaged | **M** for the framework, then **S** per place from cached raw | **Yes: extend the checkbook framework** (schema v2), not a new one |
| 2 | **Local governments in the state:** cities, counties, school districts and townships with peer medians | **(all)** Census Individual Unit Files: every county, municipality and township in the 2017 and 2022 Census of Governments, a sample in other years. Census school finances (F-33): every district, every year to FY2024. Census employment (ASPEP) unit files. **(some)** State-auditor local data like Minnesota's | No. The inventory is per government and doesn't list state-published local datasets: **needs triage** | **L** | **Yes:** a `local` pipeline reusing `pipeline/cities` parsing |
| 3 | **Grants to organizations** | **(some)** The checkbook's "Grants to organizations" payees, once gap 1 adds payee × category (41). **(all)** USAspending subawards from state and city primes (federal pass-through only, and incomplete). **(some)** State grant databases: 10 machine-readable (CA, MD, VT, NYC, Chicago, Philadelphia, Seattle, Louisville, Nashville, Burlington). **(MN)** Legacy CSV | Yes, `grants`; the ten portals triaged December 16, 2026 (4 built, then California on December 17 after the owner accepted terms that bind by use; 3 recorded as not publishing a usable file, 2 not built yet) | **Built December 16, 2026** (`docs/grants-method.md`) | `schema/grants.ts`, `pipeline/grants/`: three feeders |
| 4 | **Per-agency pages** joining payments, payees, budget, staff and audits. **Built December 16, 2026** for 24 reviewed places, and December 17 for the other 25 (about 2,770 pages; `docs/agencies-method.md`) | **(some)** Wherever two or more of checkbook (41), budget (100) and payroll (1 now, 29 buildable) exist | Covered by those items; needs an agency name crosswalk per place | **M** | **Yes:** a shared `data/agencies/<id>.json` crosswalk and one page template |
| 5 | **Fiscal condition:** General Fund balance and forecast, reserve against target, balance sheet, net position, budget against actual | **(all)** ACFRs (states 49 "yes" and cities 36 in inventory; URLs in transparency criterion 8). **(all states)** NASBO Fiscal Survey (General Fund balances, rainy-day funds): **held**, its terms bind by use and allow personal use only. Pew's rainy-day data: **held**, bot challenge. Census cash and security holdings: not fund balances. **(some)** Revenue forecasts and reserve reports (PDF) | `acfr` yes. **Triaged December 16, 2026** (`docs/fiscal-method.md`): no usable national source; reasons in `data/gaps.json` (`fiscal`, 51 entries) | **L** (ACFR extraction), **S–M** (NASBO, only with its written permission) | **Yes:** the planned annual-report extraction (PROJECT.md), with arithmetic checks |
| 6 | **Audit depth:** state-auditor reports, and findings among the state's subrecipients | **(all)** The FAC's pass-through fields let every place's subrecipient findings come from the existing findings pipeline. **(all states, varied formats)** Legislative or state auditor report lists | FAC needs no triage. Auditor sites **triaged December 17, 2026** (`auditor_reports` in each state's inventory; 6 refusals in `data/gaps.json`) | **Built December 17, 2026:** subrecipients for all 115 places; report indexes for 4 states | `schema/subrecipients.ts` (`pipeline/findings/subrecipients/`); `schema/auditor-reports.ts` (`pipeline/auditor-reports/`) |
| 7 | **Search across everything** (agencies, payees, jobs, programs, local governments, reports). **Built December 16, 2026** for agencies, payees, jobs, local governments and tabs (section 13); programs and reports follow their data | **(all)** It's built from the place's own data | n/a | **M** | **Yes:** a build-time per-place search index, lazy-loaded |
| 8 | **Closer look:** official findings for subrecipients plus statistical patterns | **(all)** FAC. **(some)** Multi-year payees from gap 1. **(all)** IRS 990 (ProPublica or IRS bulk). **(some)** Secretary of State records | Not an inventory item | **L**, plus review time per place | **Partly:** shared screens and unnamed aggregates. Named flags stay case by case and are held for the owner (ops/RULES.md) |
| 9 | **Budget execution and programs:** spent so far, budget by program | **(MN)** Open Checkbook Budgets. **(some)** Budget portals with actuals (machine-readable `budget_enacted`: 14 states and 20 cities). **(all)** ACFR budget-to-actual schedules (General Fund) | `budget_enacted` and `acfr`; **triaged December 17, 2026** (`budget_execution` in each of the 34 inventories) | **Built December 17, 2026** for Massachusetts, Los Angeles, Mesa, Austin, Dallas, Nashville and San Diego (spending so far) and San Francisco, Austin, Delaware and Boston (programs) (`docs/budgets-method.md`, "Budget and spending so far") | `schema/budgets.ts` ("execution"), `pipeline/budgets/run-execution.ts` |
| 10 | **Federal trend and fund share:** FFY2019–2026 trend; the share of state payments from federal funds | **(all)** USAspending for prior years. **(some)** Fund codes in checkbooks | n/a | **Trend built** December 16, 2026 (all 115 places, `data/flows/trend.json`); **M** (fund share) | Trend: `pipeline/flows/trend.ts`. Fund share: checkbook v2 |
| 11 | **Contracts and purchase orders** | **(some)** Contracts machine-readable in 24 places by the inventory (Sacramento, San Diego, San Francisco, Delaware, DC, Chicago, Louisiana, New Jersey, NYC, Oregon, Washington, Wisconsin and others) | Yes, `contracts`; **triaged December 17, 2026** (`pipeline/contracts/triage.ts`, a dated note in each candidate's inventory item; 37 reasons for readers in `data/gaps.json`, dataset `contracts`) | **Built December 17, 2026** for New Jersey (purchasing), Oregon (purchases), Louisiana, Chicago, Austin, San Diego (after the owner accepted terms that bind by use), San Francisco, Boston and Detroit (`docs/contracts-method.md`). Vermont and Wisconsin refused by robots.txt; DC, NYC, Delaware, Las Vegas, Kansas City, Mesa, Washington, Sacramento, Philadelphia, Baltimore and Providence not usable as published, each with its reason; Houston and Burlington not built | `schema/contracts.ts`, `pipeline/contracts/` |
| 12 | **Tax breaks** (tax expenditure reports) | **(most states)** Transparency criterion 16 records who publishes one; mostly PDF | Partly (`data/transparency`); **triaged December 17, 2026** (`docs/tax-breaks-method.md`; 5 reasons in `data/gaps.json`, dataset `tax_breaks`) | **Built December 17, 2026** for Minnesota (spreadsheet), New York (web tables), North Carolina (PDF), then Texas, Ohio and California (PDF) and Massachusetts (the budget site's data), each checked against the report's printed totals (`docs/tax-breaks-method.md`); 11 states held with reasons | `schema/tax-breaks.ts`, `pipeline/tax-breaks/`; never added across states |
| 13 | **Capital and bonding projects** | **(some)** Capital budgets and CIPs: `capital_debt` machine-readable in 24 places by the latest inventory | Yes, `capital_debt`; **triaged December 17, 2026** (`docs/capital-method.md`; 9 reasons in `data/gaps.json`, dataset `capital`) | **Built December 17, 2026** for New York City, San Diego, San Francisco, Boston, Austin, Mesa and Oklahoma City (`docs/capital-method.md`); every other candidate held with a reason | `schema/capital.ts`, `pipeline/capital/` |
| 14 | **Workforce extras:** by county, by union, area tier, FY2011–2015. **Built December 17, 2026** for county, bargaining unit and branch (Minnesota) and organization group (San Francisco); FY2011–2015 not built | **(some)** Fields vary by payroll file; Minnesota's files have them, San Francisco's has an organization group, no other file read has a county or union column | `payroll` | **Built** (breakdowns) | `schema/payroll.ts` `latest.breakdowns`, `PositionRow.facets` |
| 15 | **Business subsidies** | **(some)** State-specific reports (DEED); the national trackers aren't official | No: **needs triage** | **M** per state | No; per place if at all |
| 16 | **Feedback form and inbox.** **Built December 17, 2026:** a footer form on every page and the owner's `/inbox/`, off until `FEEDBACK_ADMIN_TOKEN` is set (`docs/operations.md`) | n/a | n/a | **Built** | `site/feedback/`, `api/feedback.js`, `api/feedback-admin.js`; messages in Ask's Upstash under `feedback:` |
| 17 | **Ask toolset parity** (payee search, agency payees, local, reports, grants, charts) | Follows gaps 1–7 | n/a | **M** | Yes: Ask tools read the same files |
| 18 | **Freshness:** FY2012–2014 and FY2027 to date for Minnesota's checkbook; a fresher headline where a checkbook exists | **(some)** Checkbook places | n/a | **S** | Checkbook v2 option |

### Notes on the top gaps

**1. Payee depth: the core of a "ledger".**

- **Schema v2 should add, per place:**
  - (a) a lazy `payees-all` file: every organization at or above a threshold, with yearly amounts (Minnesota: $5,000 in a year);
  - (b) agency × payee for the latest one to three years;
  - (c) payee × category, which feeds Grants;
  - (d) the fund, where the source has it, which feeds the federal-fund share.
- **Pages:** static payee pages only for the largest payees (for example the top 500 or those at $1M or more), plus a client search over the lazy file. 54,716 static pages for Minnesota alone would break the build-time budget (warn at 5 s, fail at 8 s) and bloat `dist/`.
- **Privacy:** keep `pipeline/checkbooks/lib/privacy.ts` and `person.ts` and the redaction log unchanged.
- **Data:** for Minnesota no fetch is needed, because the original's files are the export. Other places re-aggregate from `data/raw/checkbooks/<id>/`.

**2. Local: the most-asked reader question ("what about my city or my school district?").**

- **Base layer:** the Census unit files and F-33 give every state the same base, comparable across states.
- **Volume:** about 19,000 municipalities, 16,000 townships, 3,000 counties and 13,000 school districts. Plan per-state lazy tables, with static pages only above a population threshold.
- **Peer medians by size band** (the original's best idea) port directly.
- **Fresher state-auditor data,** where it exists (Minnesota's is 2023 for cities), is a second layer after triage.
- **Pilot check:** Minnesota's 858 cities and 328 districts in the original are a ready cross-check.

**3. Grants.**

- **Cheapest first:** checkbook payees in the grants category (free after gap 1), then USAspending subawards. Minnesota's own FY2025 single audit (finding 2025-009) says 38 of 63 sampled subawards weren't reported to FSRS, so label subawards as incomplete.
- **Minnesota specifics:** Legacy is a Minnesota-only add-on. Port it with the 404 fixed.
- **Status, December 16, 2026: built** (`docs/grants-method.md`). The checkbook feeder counts only codes the source names as grants (36 places; 5 have no such field), with recipients where the run passes payees (33 places since December 17, 2026; Arizona and California need their raw files again, which don't fit on the machine). Subawards for every place; states are selected by USAspending's state-government tag and the subrecipient's location (no prime filter exists), checked against subawards listed one by one (Vermont 99.1%, Minnesota 97.8% with the state's own agencies as prime). California's grant portal, held at first on its conditions of use, was built December 17, 2026 under the owner's standing acceptance of terms that bind by use.

**4. Agency pages. Built December 16, 2026.**

- **Crosswalk:** `data/agencies/<id>.json`, from `pipeline/agencies/`: exact matches after one normalization, plus a hand-reviewed alias file per place; every name left in one layer is listed in `docs/agencies-report.md`. Method and review steps: `docs/agencies-method.md`.
- **Places (24):** Minnesota, New Jersey, Massachusetts, Connecticut, Oregon, Missouri, New Mexico, Utah, Vermont, Washington, New York, Maryland, Delaware, Texas and Illinois; New York City, Los Angeles, Chicago, Houston, Philadelphia, San Francisco, Boston, Seattle and Kansas City. The other 25 places with two layers have automatic matches in the report, waiting for review.
- **Pages:** `/<place>/agencies/<slug>/`, one per agency with figures in two of checkbook, budget and payroll: paid by year and whom it paid, its budget lines (proposed beside adopted), its staff and pay, and the single-audit findings whose text names it. Linked from the Payees tab's agency table, the Budget tab's agency rows, the Workforce agency pages and the place's search; Ask AI's `get_agency` reads the same join.
- **Left out on purpose:** Kansas City's checkbook (cost centers, not departments), Oregon's budget (by program area), and findings whose excerpt doesn't name the agency.
- **Still missing against Minnesota's agency page:** budget execution and programs (gap 9: built December 17, 2026 for the agencies of Massachusetts, Mesa, Los Angeles, Nashville, Dallas and Delaware whose names match exactly), the Legislative Auditor's reports (gap 6), and payee lists for checkbooks without agency × payee.

**5. Fiscal condition.**

- **ACFR extraction** is already the planned "fresher data" framework. It yields the balance sheet, net position history, debt per resident and General Fund budget-to-actual for every state and city with an ACFR.
- **NASBO's Fiscal Survey** would give General Fund balances and rainy-day funds for all 50 states in one table, but its terms don't allow it: "By accessing this website, we assume you accept these terms", use is "for your own personal use", and its historical data sets need a separate agreement. Triaged December 16, 2026 with Pew (bot challenge) and Census holdings (not fund balances): `docs/fiscal-method.md`. Asking NASBO for permission is the owner's call.
- **The forecast and outlook** (Minnesota's best Finances card) stay per state and are PDF-only.

**6. Audits.**

- **Subrecipient findings:** the FAC already used by `pipeline/findings` records the pass-through entity for each federal award. Selecting audits whose pass-through is the state yields Minnesota's 1,658-row view for every state at once. That's also the official-findings half of Closer look.
- **Auditor report indexes:** state auditors' report lists need triage per state.
- **Status, December 17, 2026: built** (`docs/findings-method.md`, "Subrecipients" and "State auditor reports").
  - Subrecipients for all 51 states and DC and 64 cities, audit years 2025 and 2024: FAC's `/passthrough`, `/general` and `/findings` tables, pass-through names matched exactly after one normalization or through a reviewed alias file (219 agencies whose office word comes last, such as "Texas Education Agency"); every unmatched name that starts like a place's is in `docs/findings-subrecipients-report.md`. Checked against an independent API read for Vermont (244 of 244) and Wyoming (167 of 167). Covers only subrecipients that met the single audit threshold, and only federal pass-through money; the page says so.
  - Report indexes for California (WordPress API), the District of Columbia (WordPress API), Minnesota (three HTML lists) and Texas (the home page's recent reports). Six offices refuse automated tools (Alaska and Vermont name Claude's agents in robots.txt; Iowa disallows its reports folder; Kansas, Maine and Mississippi answer with bot blocks); four were unreachable on December 17, 2026; Hawaii's JSON list is held until its terms can be read; the rest are recorded with what was found.
  - Joined to the agency pages by the crosswalk's exact keys, to Ask (`get_audits`) and to the place's search.

**9. Budget execution and programs. Built December 17, 2026** (`docs/budgets-method.md`, "Budget and spending so far").

- **Triage:** the 34 places whose inventory marks the enacted budget machine-readable. Five publish budget and actual spending side by side in a form the site can read and define well enough; their record is `data/budgets/<id>/execution.json`. Each place's verdict, with robots.txt and terms, is `items.budget_execution` in its inventory.
- **Built:** Massachusetts (CTHRU Budgets: spending authority against expenses, all funds and the General Fund, fiscal 2022 to 2027), Los Angeles (General Fund only, budget fiscal years 2022 to 2027, with encumbrances), Mesa (amended budget against actual, all funds and the General Fund, 2022 to 2027), Austin (fiscal 2026 through its fourth quarter, by department and by program), San Francisco (the adopted budget by program, 2026 and 2027); in a second pass the same day, Dallas (current budget against expenses and encumbrances, General Fund, 2026 and 2027, defined by the data dictionary attached to the dataset), Nashville (budgeted against actual expenses, the six funds and the GSD General Fund, 2021 to 2025), and programs for Delaware (appropriation units, 2025 and 2026) and Boston (the adopted 2027 General Fund).
- **Checked against a second figure:** Los Angeles's FY 2025 General Fund is within 0.23% of its ACFR's budgetary-basis actual; Mesa's FY 2025 budget equals its ACFR's to the dollar and its spending is 3.0% above, explained; San Francisco's programs add to the adopted ordinance's totals exactly; Massachusetts's General Fund expenses are 25.5% above its own checkbook's General Fund payments, recorded with the departments that make the difference; Austin's comparison with its checkbook is of scale only; Delaware's programs equal the Budget Act's Section 1 totals and Dallas's 2027 budget the adopted book, to the dollar; Boston's programs are $12,017 from the book's rounded total; Nashville's budgeted expenses run 2.8% to 10.3% above the adopted ordinance, recorded unexplained.
- **Held:** Connecticut (its budget column is an undefined "Recommended Amount", not the appropriation), Houston (undated year-to-date actuals), Charlotte (an amount of unstated basis); Hawaii, New Hampshire and Vermont by robots.txt; from the second pass, Burlington, New Mexico, Seattle and Las Vegas (columns undefined), Nebraska (an HTML table of appropriations only), Raleigh (stale since 2019) and New York's program table (no second figure). San Diego built in a third pass: adopted budget against actual spending by department, fiscal 2019 to 2023, from its Operating Budget and Operating Actuals datasets; its adopted totals equal the books' to the dollar.
- **Still missing against Minnesota's Open Checkbook Budgets:** most states, and any state whose only budget-against-actual is the ACFR's General Fund schedule (that belongs to the ACFR extraction of gap 5).

**12. Tax breaks. Built December 17, 2026** (`docs/tax-breaks-method.md`).

- **Built:** Minnesota (the Department of Revenue's 2026 summary list, fiscal 2026 to 2029, 333 provisions), New York (fiscal year 2027 report, 671 lines in 8 tables, 207 printed totals checked, one difference in the report's own arithmetic said on the page), North Carolina (2025 biennial report, 333 provisions; every tax's count and sum equal its Table 1 exactly); then Texas (January 2025 report, 322 lines, 182 printed subtotals and totals), Ohio (FY 2026-2027 report, 177 provisions, every tax's total exact), California (2026-27 report, 110 provisions of $5 million or more, every table's total) and Massachusetts (FY2027 Tax Expenditure Budget, 247 items, 56 checks, one difference in the budget's own arithmetic said). A Tax breaks page under each state's Revenue tab (`/mn/revenue/tax-breaks/`), every tax break in the state's search, Ask AI's `get_tax_breaks`.
- **Never added:** a total only where the report prints one, with its caveat (North Carolina's); never across states, whose definitions differ.
- **Held:** Arizona and South Dakota (robots.txt), Colorado, Michigan and Washington (bot blocks); Georgia, New Jersey and Pennsylvania (no printed totals to check a reading against), Florida (the items its total leaves out are marked only by italics), Illinois (reports behind a form), Virginia (no report found); Minnesota's 2026 report PDF itself is behind a block page, so its definitions are quoted from the 2024 edition.
- **Next:** Florida with a font-aware reader; Oregon, New Mexico, South Carolina, Vermont, West Virginia, Wisconsin and Oklahoma, not read yet.

**13. Capital and bonding projects. Built December 17, 2026** (`docs/capital-method.md`).

- **Built:** New York City (adopted capital budgets, fiscal 2019 to 2027, by budget line and agency), San Francisco (capital budgets, fiscal 2016-17 to 2027-28), San Diego (adopted CIP budgets, fiscal 2014 to 2025), Boston (FY27-31 plan, total project budgets), Austin and Mesa (active projects: budget and spent to date), Oklahoma City (projects planned or under way: estimated cost, from an ArcGIS layer whose data dictionary defines it). A page under each place's Budget tab (`/<place>/budget/capital/`), agency-page cards where the crosswalk's names match exactly, search rows. Every Socrata period equals the portal's own sum to the cent.
- **Held:** Seattle (amounts undefined), Oklahoma, Raleigh, Dallas, Houston (outdated), and Alaska, Connecticut, New York State and Texas (debt data, not projects); from the second pass, Nashville, Charlotte, Portland and Charleston (no definition of their budget fields in the layers or their metadata), Kansas City (GO KC columns undefined, rows last updated 2022), San Jose (no amounts), San Antonio (bot challenge) and Louisville (American Rescue Plan projects only).
- **Still missing against Minnesota's Finances card:** state bonding bills and Minnesota's own capital budget, which are PDFs.

---

## 4. "Plus more": what the national site can do that Minnesota's can't

Ideas that only work across places, listed with the data they need. Most become possible as frameworks 1–3 land.

1. **The same payee across states.**
   - Who is paid by many governments (Medicaid managed-care plans, IT and consulting firms, health systems)?
   - Needs checkbook v2 plus name normalization; organization IDs (UEI from USAspending, EIN from 990s) where they can be matched.
   - Organizations only, per the privacy rules.
2. **Rankings on any shared measure**, per resident and after inflation:
   - spending by function;
   - debt;
   - pension funded status (Census, one basis);
   - federal grants per resident (already at `/federal/states/`);
   - employees per 1,000 residents (already on Workforce);
   - single-audit findings and repeats.
   - Ranks follow the same "shown, not graded" wording as transparency.
3. **Peer comparisons beyond the state.** Minnesota's "median of similar-size cities" generalizes to cities and school districts nationally (F-33 per-student spending against similar-size districts in other states) and to states with similar population or income.
4. **Same job, different states.** Median pay for common titles (corrections officer, state trooper, registered nurse, IT specialist) and the overtime share, across the payroll states (29 buildable), with title crosswalks.
5. **Program-level federal money across states:** Medicaid, highway, TANF and school lunch grants per resident by state and year, from USAspending, which is already piped.
6. **Audit patterns across states:** which federal programs draw the most material weaknesses and repeats nationally, and how a state's repeat rate compares (FAC, already piped). Avoid any "worst" framing.
7. **Federal → state → local flows,** the planned flow chart: combine USAspending subawards, state checkbook aid categories (aid to schools and to local governments) and the Census local layer.
8. **"What's being decided now" across places:** the budget timelines of 100 places on one calendar.
9. **Budget against outcome on one basis:** each place's adopted budget against Census spending and its ACFR, already partly in "Budgets and the Census figures".
10. **Transparency index and "what would make your state's site better",** generated from the 16 criteria. It's the national version of the original's five-point list, and needs the owner's criteria approval.
11. **Ask across places:** "compare Minnesota's payments to health plans with Wisconsin's". The compare and rank tools exist; they'd gain the payee, local and grant tools.
12. **An open dataset and API:** per-place JSON for payees, local governments and grants, under `/data/`, as a citable product.

---

## 5. Recommended build sequence

The principle: build the shared framework once, pilot it on Minnesota (where the original gives a ready answer key) plus one place with a clean machine-readable source, then roll out place by place with the existing queue mechanics.

### Next three frameworks

1. **Checkbook v2: payee depth.** It closes gaps 1, 18 and half of 10, and it's the data under gaps 3, 4, 7, 8 and 17.
   - Extend `schema/checkbook.ts`: the lazy all-payee file, agency × payee, payee × category, optional fund, and optional years before 2015 and year to date.
   - Extend `pipeline/checkbooks/lib/` and build the payee search, payee pages (capped) and agency payee lists in `site/pages/`.
   - **Pilots:**
     - **Minnesota:** from the original's files, no fetch. The answer key is its 54,716 payees and 75,478 pairs.
     - **Connecticut:** exact to the dollar, Socrata, monthly.
     - **Boston or Austin:** a city, with long history.
   - **Rollout:** the other checkbook places from cached raw files, about S each.
2. **Local governments.** This closes gap 2.
   - **Status, December 16, 2026: built for Minnesota** (`pipeline/local/`, `schema/local.ts`, `data/local/27.json`, the `/mn/local/` tab). 3,753 governments, finances 2012 to 2024 (every government in 2012, 2017 and 2022), F-33 schools 2012 to 2024, ASPEP employees 2012 to 2025, reconciled to Census's published local totals. Its 2024 school districts match the original's 328 exactly. Rollout recipe: `docs/agents/local-place.md`.
   - A `pipeline/local/` from Census unit files (2022 Census of Governments, plus sample years) and the F-33 school finances (FY2024 and earlier). Add ASPEP employees later.
   - Write per-state lazy tables, peer medians by size band, static pages above a threshold, and `/<st>/local/` tabs (cities, counties, schools, townships).
   - **Pilots:**
     - **Minnesota:** cross-check against the original's 858 cities, 86 counties and 328 districts.
     - **Ohio or Texas:** many townships or districts, a stress test.
   - **Then:** triage state-auditor local datasets as a fresher second layer.
3. **Grants (with agency pages close behind).** This closes gap 3.
   - One `schema/grants.ts` with three feeders:
     - (a) checkbook v2 payees in the grants category (all 41 checkbook places);
     - (b) USAspending subawards from state and city primes (all places, labeled incomplete);
     - (c) state grant portals where machine-readable.
   - **Pilots:**
     - **Minnesota:** the checkbook, plus Legacy ported with the 404 fixed.
     - **California and Maryland:** machine-readable grant data per the inventory.
   - **Triage** the `grants` item, unknown for 74 of 115 places.
   - **Built December 16, 2026** (`docs/grants-method.md`). Left: Legacy for Minnesota, payees for Arizona and California (their raw files are 21.5 GB and 177.5 GB), Philadelphia's and Louisville's program datasets, and the `grants` item for the places whose portals weren't in the parity list.

### After those

1. ~~**Agency pages** (gap 4): the crosswalk and template.~~ Built December 16, 2026 for 24 places and December 17 for the other 25 (see the notes on gap 4). Next: add the Legislative Auditor's reports when gap 6 lands.
2. **Audits v2** (gap 6): built December 17, 2026 (see the notes on gap 6).
   - ~~FAC subrecipient findings for all places (M; it extends `pipeline/findings`). This feeds Closer look's official half.~~
   - ~~Auditor report indexes after triage. Pilot Minnesota's Legislative Auditor, the Texas State Auditor and the California State Auditor.~~ Built for those three and the District of Columbia. Nevada's plain HTML list was read December 17, 2026 and not built: it gives no dates. Next: Hawaii once its terms can be read, and the states triaged only as far as their home pages.
3. **Fiscal condition** (gap 5): ACFR extraction.
   - Pilot Minnesota first: the original's hand-copied FY2025 ACFR figures are the check.
   - Then Connecticut and one city.
   - NASBO was triaged and held (December 16, 2026, `docs/fiscal-method.md`): the owner can ask NASBO for written permission, which would make the state balances an S–M job.
4. **Search** (gap 7, built December 16, 2026 over the files that exist; programs and reports join as their files land) and **Ask toolset** (gap 17).
5. **Closer look nationally** (gap 8): unnamed aggregate patterns and subrecipient findings first. Named flags only with the owner's approval, place by place.
6. **Budget execution** (gap 9; built December 17, 2026 for nine places, the rest held with reasons), **contracts** (11), **tax breaks** (12), **capital** (13): per-place depth, queued like budgets.

### Quick wins (S), any time

- ~~**Federal awards trend** for FFY2019–2026 in `pipeline/flows`, for all places.~~ Built December 16, 2026: FFY2019–2025 settled, FFY2026 marked as still reported (`data/flows/trend.json`; checks in `docs/flows-spotchecks.md`, section 6).
- **Feedback form and inbox:** port `api/feedback.js` and `inbox.html`.
- **Minnesota workforce extras:** county and bargaining unit, and FY2011–2015, from the files already downloaded.
- **Minnesota checkbook extras:** FY2012–2014 and FY2027 to date, from the original's data.
- **Report the Minnesota site's missing `legacy-projects.json` to the owner.** That repo isn't ours to edit here.

---

## Appendix A: findings about the Minnesota site itself

- **`legacy-projects.json` is missing.** The Grants page's "search every project" and Ask's `search_legacy_projects` load `legacy-projects.json` (`LEG_FILE` in `public/index.html`). The file isn't in the repo (`git ls-files public/` has only `agency-payees-2026.json`, `payees-all.json`, `review.json`, `index.html`, `inbox.html` and `og.jpg`), and the live site answers 404 for it (checked December 15, 2026). Readers see "The project list couldn't load here" instead of 44,509 projects.
- **The Finances page is copied by hand** from PDFs: the forecast, reserve, debt capacity, pensions, contracts, the bonding bill, the ACFR and DEED (Sources, "Forecasts, debt and pensions as data"). It has no build script, so it can go stale silently. MMB's November 2026 forecast was due in early December. A national ACFR extraction would also refresh Minnesota.
- **Data freshness:** the data blob is as of December 2, 2026. Every Tax Dollar's Minnesota checkbook reuses that export because `mn.gov` and the checkbook dashboard block the workspace (`data/inventory/27.json`). Refreshing either site's payments needs the original's export path, a browser session the owner runs.

## Appendix B: coverage counts used above

| Dataset on Every Tax Dollar | States (of 51) | Cities (of 64) |
| --- | --- | --- |
| Census finances, debt, pensions, ASPEP workforce, FAC findings, USAspending | 51 | 64 |
| Budget (`data/budgets/`) | 49 | 51 |
| Checkbook (`data/checkbooks/`) | 21 | 20 |
| Payroll file (`data/payroll/`) | 1 (MN) | 0 |
| Payroll buildable or partial per triage | 29 buildable and 12 partial (states and cities together) | |

From `data/inventory/*.json`, items marked exists "yes" and machine-readable:

| Item | States | Cities |
| --- | --- | --- |
| Grants | 3 | 7 |
| Contracts | 7 | 13 |
| Capital and debt | 3 | 14 |
| Revenue detail | 9 | 11 |
| Property tax | 2 | 5 |
| Payroll | 17 | 19 |

"Unknown" is common for grants (29 states and 45 cities) and contracts (39 cities).
