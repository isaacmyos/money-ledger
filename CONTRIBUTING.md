# Contributing

Read [docs/PROJECT.md](docs/PROJECT.md) and [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) first ("Start here" there says which files to read for each kind of change). Work on a branch and open a pull request; every change goes through `npm run check`, `npm test`, `npm run build` and `npm run e2e` (CI runs all four on every pull request and push to `main`), then an independent review.

## Setup

- Node 22 (`.nvmrc`), then `npm ci`.
- For the budget tests and pipelines: `pdftotext` (poppler-utils), `python3`, and for the pipelines pdfplumber (`pip install pdfplumber`).
- `npm run e2e` uses `/usr/bin/google-chrome` locally; CI installs Playwright's Chromium.
- The full test suite is large. On a machine with little memory, run `npx vitest run --pool=forks --maxWorkers=1`, or run one folder (`npx vitest run tests/checkbooks`).

## Code standards

- TypeScript (strict), Node 22, no framework. HTML comes from plain functions that return strings.
- Small single-purpose files with clear names. No `any`, no dead code, no commented-out code. Comments explain why.
- Missing is never zero. Use the `Amount` kinds (`value`, `not_reported`, `not_applicable`, `outside_basis`).
- Money is whole dollars as integers. Per-person figures use the same fiscal year's population.
- Every number has a receipt: source, table, year and link.
- Pipeline totals must equal the source's published totals, or the pipeline run and the tests fail (raw-file tests run where `data/raw/` exists; see `docs/ARCHITECTURE.md`, "Checks").
- Fewer than 10 runtime dependencies. Ask in `docs/requests.md` before adding one. Dependabot proposes updates weekly (`.github/dependabot.yml`).
- Put shared code in the dataset's `lib/` (for example `pipeline/checkbooks/lib/`) rather than copying it into another place's folder.
- Under 50 KB of JavaScript per page, and a build under 2.5 ms a page (about 24 s for today's 9,700 pages; `site/build-time.ts`). Past it the build warns, and CI marks the run with a warning annotation; it never fails on time unless you set `ML_STRICT_BUILD_TIME=1`.
- WCAG 2.1 AA. Every chart has an equivalent table.
- No third-party trackers, outside fonts or external scripts.
- Commit messages start with the area ("Checkbooks: ...", "Budgets: Ohio ...", "CI: ...") and say what changed and why.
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
