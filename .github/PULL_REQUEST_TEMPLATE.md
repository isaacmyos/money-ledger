## What and why

<!-- One or two sentences. Link the issue, review finding or docs/*-requests.md entry it answers. -->

## Checks

- [ ] `npm run check` and `npm test` pass (`npm run verify` runs everything CI runs, on one build)
- [ ] Page changes: `npm run test:site` and `npm run e2e` pass
- [ ] New or changed data reconciles to the source's own published totals, with a test
- [ ] Every new figure has a receipt (source, table, year, link) in `data/sources/`
- [ ] Missing values are `not_reported` / `not_applicable`, never zero
- [ ] No private individual is named; wording follows the neutrality rules in CONTRIBUTING.md
- [ ] Docs updated where behavior changed (README, `docs/ARCHITECTURE.md`, a method doc, CHANGELOG.md)

## Data refresh

<!-- For a refresh, paste the change summary (`npm run refresh -- <dataset> --summary summary.md`) and answer every "Needs a look" line. Delete this section otherwise. -->
