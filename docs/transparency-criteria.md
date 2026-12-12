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
| 2 | Payment data downloadable in bulk, machine-readable (CSV, JSON, API) | yes/no | |
| 3 | Payment data current: latest month published | days behind (number) | Measured from check date |
| 4 | Years of payment history available | number | |
| 5 | Contracts posted online | yes/no/partial | |
| 6 | Enacted budget online, searchable or machine-readable (not only scanned PDF) | yes/no/partial | |
| 7 | Proposed budget and amendments online while being debated | yes/no/partial | |
| 8 | Days from fiscal year end to audited annual financial report (ACFR) release, latest year | number | GFOA's standard is 180 days |
| 9 | Latest ACFR audit opinion is unmodified (clean) | yes/no | |
| 10 | Public employee pay published in aggregate by job title | yes/no/partial | Names not required |
| 11 | Reports to the Census finance survey (present in latest data) | yes/no | |
| 12 | Open data portal or open data law/policy exists | yes/no | |
| 13 | One consolidated budget website (Volcker Alliance) | yes/no | |
| 14 | Debt and debt-service tables disclosed (Volcker) | yes/no | |
| 15 | Deferred infrastructure maintenance cost disclosed (Volcker) | yes/no | |
| 16 | Tax expenditure report with cost estimates (Volcker) | yes/no | |

Evidence files: `data/transparency/<state id>.json` with fields `{ criterion, value, url, checked, note }`.
