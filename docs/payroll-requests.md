# Payroll layer: requests to the shared code

Workers adding a place's payroll (docs/agents/payroll-place.md) don't edit the shared lib, the schema, the pages or their tests; they ask here.

1. **`tests/site/extra-tabs.test.ts`, "says March payroll is one month, and never multiplies it out", assumes every place with a payroll file has Census notes.** For a place with a payroll file it expects the page to contain `Notes on ${r.payPeriod}`, but `site/pages/extra-tabs.ts` prints that heading only when Census's latest record has notes (`r.notes.length > 0`). Minnesota's March 2025 record has one; New Jersey's (data/workforce/34.json) has none, so the test fails on `nj` although the page is right. Asked: expect the heading only when `r.notes.length > 0`, for example `if (r.notes.length > 0) expect(html).toContain(\`Notes on ${r.payPeriod}\`)`. (New Jersey payroll worker, December 15, 2026.)
