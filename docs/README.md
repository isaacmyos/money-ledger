# Docs

Every document in this folder, by what it is for. Files marked **history** are records: they describe the project on their date and are not updated. Files marked **generated** are written by a script; change the script, not the file.

## Start here

- [PROJECT.md](PROJECT.md): what the site is, who it is for and the principles behind it.
- [ARCHITECTURE.md](ARCHITECTURE.md): how the code is organized, where to start for each kind of change, and the rules every change follows.
- [../CONTRIBUTING.md](../CONTRIBUTING.md): setup, the test suites, code standards, commits and pull requests.
- [REFRESH.md](REFRESH.md): refreshing data with `npm run refresh`, and the table of every dataset (generated from `pipeline/layers.ts`).
- [operations.md](operations.md): the scheduled refresh, merging a refresh branch, launching, Ask AI and the feedback form.
- [export.md](export.md): the bulk data export (`npm run export`) for research and AI projects: how it is built, checked, refreshed and released.
- [source-dates.md](source-dates.md): each receipt's publisher page and the date the publisher last updated it, how they are found (`npm run refresh -- dates`), and "source updated since we retrieved".
- [data-terms.md](data-terms.md): the terms of use of every data source's host, and the owner's decisions on them.

## Methods, by dataset

Each says what the data is, where it comes from, how it is checked, and how it is refreshed.

- [census-mapping.md](census-mapping.md): state finances (Census), and how its lines map to the site's categories.
- [cities-method.md](cities-method.md): the 64 cities' finances.
- [workforce-method.md](workforce-method.md): public employment and payroll (Census), and each place's own payroll files.
- [pensions-method.md](pensions-method.md): public pensions.
- [findings-method.md](findings-method.md): audit findings, subrecipients' single audits and state auditors' reports.
- [transparency-criteria.md](transparency-criteria.md): the transparency criteria (a draft until the owner approves it).
- [budgets-method.md](budgets-method.md) and [budgets-adding-a-place.md](budgets-adding-a-place.md): budgets, and budget against spending so far.
- [checkbooks-method.md](checkbooks-method.md) and [checkbooks-adding-a-state.md](checkbooks-adding-a-state.md): payments to vendors.
- [grants-method.md](grants-method.md): grants to organizations.
- [contracts-method.md](contracts-method.md): contracts and purchasing.
- [capital-method.md](capital-method.md): capital budgets and plans.
- [tax-breaks-method.md](tax-breaks-method.md): tax expenditure reports.
- [fiscal-method.md](fiscal-method.md): fiscal condition (fund balances): the search for a national source, and why the site doesn't show it yet.
- [agencies-method.md](agencies-method.md): the agency crosswalk and how its matches are reviewed.

## Checks and reports

- [census-spot-checks.md](census-spot-checks.md), [cities-spotchecks.md](cities-spotchecks.md), [federal-spot-checks.md](federal-spot-checks.md) and [findings-spotchecks.md](findings-spotchecks.md): figures checked by hand against the publishers' own tables.
- [flows-spotchecks.md](flows-spotchecks.md) (generated): federal awards against independent queries.
- [flows-census-crosscheck.md](flows-census-crosscheck.md) (generated): Census federal aid against USAspending grants.
- [flows-cities-verification.md](flows-cities-verification.md) (generated): which recipients count as each city government.
- [data-anomalies.md](data-anomalies.md) (generated): every large year-over-year jump, explained or flagged.
- [agencies-report.md](agencies-report.md) (generated): the agency crosswalk's matches and the names still unmatched.
- [findings-subrecipients-report.md](findings-subrecipients-report.md) (generated): the pass-through names behind the subrecipients layer.
- [transparency-normalization.md](transparency-normalization.md) (generated): how the transparency evidence was made consistent.

## Open requests

Workers ask here for changes outside their folders; answered entries move to `archive/`.

- [requests.md](requests.md): across folders.
- [budgets-requests.md](budgets-requests.md), [checkbooks-requests.md](checkbooks-requests.md) and [payroll-requests.md](payroll-requests.md): to each dataset's shared code.

## Agent instructions

The briefs given to agents that add one place at a time, and their triage notes.

- [agents/budget-place.md](agents/budget-place.md), [agents/checkbook-place.md](agents/checkbook-place.md), [agents/payroll-place.md](agents/payroll-place.md), [agents/local-place.md](agents/local-place.md) and [agents/inventory-place.md](agents/inventory-place.md): one brief per kind of place work.
- [agents/checkbook-triage-states.md](agents/checkbook-triage-states.md), [agents/checkbook-triage-cities.md](agents/checkbook-triage-cities.md) and [agents/payroll-triage.md](agents/payroll-triage.md) (history): what each place published, checked in December 2026.
- [agents/queue.md](agents/queue.md) (generated): the build queue, from `data/inventory/`.

## Reviews and history

- [code-review-3.md](code-review-3.md): the current code review and its five-workstream plan (December 17, 2026).
- [code-review.md](code-review.md) (history): the first code review (December 16, 2026); its open items are folded into review 3.
- [review/2026-12-review.md](review/2026-12-review.md) (history): the first independent review of the data and the site, with its check scripts in `review/scripts/`.
- [review/2026-12-review-r2-data.md](review/2026-12-review-r2-data.md) and [review/2026-12-review-r2-site.md](review/2026-12-review-r2-site.md) (history): the second independent review, of the numbers and of the rendered site.
- [review/2026-12-redesign-polish.md](review/2026-12-redesign-polish.md) (history): the redesign's polish pass.
- [redesign-2026-12.md](redesign-2026-12.md) (history): the spec the redesign was built from, and its decisions.
- [design-review-2026-12.md](design-review-2026-12.md) (history): the first design review, with before-and-after screenshots.
- [ux-review-2.md](ux-review-2.md) (history): the review of the workforce, payee, Ask AI and gap pages.
- [parity-mn.md](parity-mn.md) (history): the comparison with the Minnesota Money Ledger, and the plan that came from it.
- [qa/states-a.md](qa/states-a.md), [qa/states-b.md](qa/states-b.md), [qa/states-c.md](qa/states-c.md), [qa/cities-a.md](qa/cities-a.md), [qa/cities-b.md](qa/cities-b.md) and [qa/handoff.md](qa/handoff.md) (history): the page-by-page QA round.
- [archive/](archive/) (history): answered requests, and the anomalies already explained:
  [budgets](archive/budgets-requests-2026.md), [checkbooks](archive/checkbooks-requests-2026.md), [payroll](archive/payroll-requests-2026.md), [data anomalies](archive/data-anomalies-2026.md).

`images/` holds the few pictures the docs show (small JPEGs, kept so by `tests/repo-images.test.ts`), and `review/scripts*/` the reviewers' check scripts, kept as written.
