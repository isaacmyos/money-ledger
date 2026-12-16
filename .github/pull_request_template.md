## What and why

<!-- One or two sentences. Link the request in docs/*-requests.md if there is one. -->

## Checks

- [ ] `npm run check`, `npm test` and `npm run build` pass (CI also runs `npm run e2e`)
- [ ] New or changed data reconciles to the source's own published totals, with a test
- [ ] Every new figure has a receipt (source, table, year, link) in `data/sources/`
- [ ] Missing values are `not_reported` / `not_applicable`, never zero
- [ ] No private individual is named; wording follows the neutrality rules in CONTRIBUTING.md
- [ ] Docs updated where behavior changed (README, `docs/ARCHITECTURE.md`, a method doc)
