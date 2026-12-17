# Transparency criteria (draft, pending Isaac's approval)

The ranking scores what each government publishes, never how much it spends. Evidence is collected now; scores are not published until Isaac approves this list.

For each criterion, record:
- the value (yes / no / partial, or a measured number)
- the evidence URL (https, the exact page)
- the date checked
- a one-line note

Unknown is recorded as `unknown`, never guessed.

| # | Criterion | Value type | Notes |
| --- | --- | --- | --- |
| 1 | Payment-level spending (checkbook) is online and searchable | yes/no/partial | Partial = only some agencies or funds |
| 2 | Payment data downloadable in bulk, machine-readable (CSV, XLSX, JSON, API) | yes/partial/no | Yes = full bulk files or an API. Partial = only per-search export. No = PDF or screen only |
| 3 | Payment data current | days behind (number) | Days from the end of the latest period published to the check date. An annual listing for the fiscal year ended June 30, 2026, counted on 2026-12-12, is 165 |
| 4 | Years of payment history available | number | |
| 5 | Contracts posted online | yes/no/partial | |
| 6 | Enacted budget online, searchable or machine-readable (not only scanned PDF) | yes/no/partial | |
| 7 | Proposed budget and amendments online while being debated | yes/no/partial | |
| 8 | Days from fiscal year end to the audited annual financial report, latest year | number | Measured to the date of the independent auditor's report in the ACFR (printed, objective). GFOA's standard is 180 days |
| 9 | Latest ACFR audit opinion is unmodified (clean) | yes/no | |
| 10 | Public employee pay published in aggregate by job title | yes/no/partial | Names not required. Yes = actual pay can be searched, filtered or grouped by job title (on the site or in a full download with titles); partial = pay data without that, or only pay ranges or schedules; no = nothing published |
| 11 | Federal single audit filed on time (within 9 months of fiscal year end, as federal rules require) | yes/no + days | From the Federal Audit Clearinghouse: fac_accepted_date minus fy_end_date for the primary government's own audit. The same measure works for every state and city |
| 12 | General open data portal (datasets beyond spending) or an open data law or policy | yes/partial/no | A spending-only checkbook does not count. Yes = general-purpose portal (Socrata, CKAN, ArcGIS Hub with tabular data) or an open data law; partial = map/GIS-only hub |
| 13 | One consolidated budget website (Volcker Alliance) | yes/no | |
| 14 | Debt and debt-service tables disclosed (Volcker) | yes/no | |
| 15 | Deferred infrastructure maintenance cost disclosed (Volcker) | yes/no | |
| 16 | Tax expenditure report with cost estimates (Volcker) | yes/no | |

Evidence files: `data/transparency/<state id>.json` with fields `{ criterion, value, url, checked, note }`.

## Evidence precedence (lead, 2026-12-12)

1. A direct check of the government's own site in the current year.
2. National datasets with a recent measurement date (for example the Federal Audit Clearinghouse).
3. Older third-party assessments, such as the Volcker Alliance's 2021 edition (FY2019). These fill gaps only. They are shown as "last assessed FY2019 (Volcker Alliance)" and count for half weight in the ranking until a direct check replaces them.

## Consistency rules and scoring (2026-12-12)

`pipeline/transparency/normalize.ts` applies one rule per criterion to all 51 places (rules and rulings in `pipeline/transparency/rulings.ts`); every change and its reason is in [transparency-normalization.md](transparency-normalization.md). Criterion 3 counts days from the data's own latest date; a value taken from a "last updated" stamp is kept and flagged `updated-stamp`.

`pipeline/transparency/score.ts` writes `data/transparency/scores.json` by the rule in `shared/transparency.ts`, which the site reads too:

- Each criterion is worth 1 point: yes 1, partial 0.5, no 0.
- Bands: criterion 3, ≤31 days 1, ≤92 days 0.5; criterion 4, ≥10 years 1, ≥5 years 0.5; criterion 8, ≤180 days 1 (GFOA), ≤270 days 0.5; criterion 11, on time 1, late but within 365 days and the next audit not overdue 0.5.
- Volcker Alliance values count at half weight.
- Unknowns are left out of both points earned and points possible. Coverage = criteria with evidence / 16; under 85% (fewer than 14 of 16) a state gets no rank; it still shows its score and evidence, labeled "Not ranked yet: we checked X of 16".
- Score = 100 × earned / possible, one decimal; equal scores share a rank. Fixed bands: very high 90+, high 80–89.9, middle 70–79.9, low 60–69.9, very low under 60.
- Categories shown as bars: where the money goes (1–5, 10), budgets (6, 7, 13, 16), audits (8, 9, 11), debt and long-term costs (14, 15). Criterion 12 (open data) counts in the score but fits none of them.

The build fails if `scores.json` is out of date with the evidence.
