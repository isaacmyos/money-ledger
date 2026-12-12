# Contributing

Read [docs/PROJECT.md](docs/PROJECT.md) and [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) first. Work on a branch; every change goes through `npm run check`, `npm test`, `npm run build` and `npm run e2e`, then an independent review.

## Code standards

- TypeScript (strict), Node 22, no framework. HTML comes from plain functions that return strings.
- Small single-purpose files with clear names. No `any`, no dead code, no commented-out code. Comments explain why.
- Missing is never zero. Use the `Amount` kinds (`value`, `not_reported`, `not_applicable`, `outside_basis`).
- Money is whole dollars as integers. Per-person figures use the same fiscal year's population.
- Every number has a receipt: source, table, year and link.
- Pipeline totals must equal the source's published totals, or the pipeline run and the tests fail (raw-file tests run where `data/raw/` exists; see `docs/ARCHITECTURE.md`, "Checks").
- Fewer than 10 runtime dependencies. Ask in `docs/requests.md` before adding one.
- Under 50 KB of JavaScript per page, and a full build under 5 seconds.
- WCAG 2.1 AA. Every chart has an equivalent table.
- No third-party trackers, outside fonts or external scripts.
- Stay in the folders you own. For anything outside them, add a line to `docs/requests.md`.
- Build for review or deploy only from a clean checkout. `dist/build-info.json` records the commit and any uncommitted inputs; CI refuses to build with uncommitted inputs, and a local build warns. While others are editing the working tree, build a clean copy: `git worktree add ../ml-clean HEAD`, then `npm ci && npm run build` there.

## Neutrality rules

- Records, not claims: show what governments reported and what official auditors found.
- Never total up our own "waste" or "savings", and never grade spending.
- Use only framings that people across the political spectrum accept. No giver/taker language for federal flows.
- The transparency ranking measures what governments publish, never how much they spend.
- No adjectives about spending. Compare places only on services both run.
- Never name or expose private individuals.
- Corrections are logged publicly.
