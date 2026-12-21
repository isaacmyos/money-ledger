# Contributing

Thank you for helping. Read [docs/PROJECT.md](docs/PROJECT.md) for what the site is and why, and [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for how the code is organized ("Start here" there says which files to read for each kind of change). Found a wrong number? [Open an issue](https://github.com/isaacmyos/money-ledger/issues/new/choose) with the page and the source you compared it with; that is the most useful contribution of all.

## Setup

- Node 22 (`.nvmrc`), then `npm ci`.
- For the budget tests and pipelines: `pdftotext` (poppler-utils) and `python3`; the budget pipelines also need pdfplumber (`pip install pdfplumber`).
- For the browser tests, once: `npx playwright install chromium`. To use another Chromium-based browser instead, set `ML_CHROME` to its executable.
- `npm run build` writes the site to `dist/`; `npm run serve` serves it at http://localhost:4173 with the production headers.

## Tests

- `npm run check`: types (`npm run typecheck`), lint (`npm run lint`), format (`npm run format:check`; `npm run format` fixes it) and dead code (`npm run knip`: files nothing imports, exports nothing uses, dependencies not listed). About two minutes on 2 cores, most of it the type-aware lint.
- Lint runs typescript-eslint's strict, type-checked rules. The few the code doesn't meet everywhere yet warn (non-null assertions `x!`, casts `as T`, and conditions the types call needless), and `scripts/lint-baseline.json` holds their count per folder: a change may lower a count, never raise it. After fixing some, `npm run lint -- --update-baseline` writes the new counts; `npm run lint -- <path>` shows a file's warnings.
- `npm test`: the unit tests (schemas, pipeline logic on fixtures and committed data, components, Ask AI tools). About 2 minutes on 2 cores.
- `npm run test:site`: the tests that load all of `data/` and render every page. Several minutes, and about 1.8 GB of memory per worker.
- `npm run test:raw`: the unit tests plus the reconciliations that re-read raw downloads in `data/raw/`. Useful only after a pipeline run, and slow.
- `npm run test:all`: `npm test` and `npm run test:site` together.
- `npm run e2e`: Playwright against a fresh build: pages, keyboard, accessibility (axe) and the Content-Security-Policy.
- `npm run verify`: everything CI runs, on one build.

Run one folder or file by adding its path: `npm test -- tests/checkbooks`. Raw downloads are never committed, so a default run behaves as on a fresh clone: a test that re-reads a raw file is declared with `it.runIf(hasRaw(path))` (`tests/support/raw.ts`) and runs only with `ML_RAW_TESTS=1` (`npm run test:raw`; `npm run refresh` sets it for the dataset it refreshed). Behind that, `tests/setup/hide-raw.ts` hides `data/raw/` from a default run, so a test that reads a raw file without saying so fails locally as it would in CI.

CI (`.github/workflows/ci.yml`) runs `check`, `unit`, `site`, `build` and `e2e` as separate jobs on every pull request and push to `main`; `e2e` tests the site `build` made.

## Refreshing data

Every dataset is declared once in [`pipeline/layers.ts`](pipeline/layers.ts): its script, outputs, receipts, schema, checks, tests and the settings that move each year. Refresh any of them with one command:

```sh
npm run refresh -- status                 # what is due, and which setting to change
npm run refresh -- checkbooks --place austin
npm run refresh -- capital --offline      # rebuild from the cache only
```

It runs the dataset's pipeline, validates what it wrote, runs its checks and tests (raw-file tests included), and prints what changed. Put that summary in the pull request (`--summary summary.md` writes it as Markdown). [docs/REFRESH.md](docs/REFRESH.md) is the runbook. A new year must reconcile to the source's own published totals exactly as the old years do: if a check fails, find out why; never loosen a tolerance to make it pass.

## Adding a place or a dataset

- **A place for an existing dataset** follows that dataset's guide ([budgets](docs/budgets-adding-a-place.md), [checkbooks](docs/checkbooks-adding-a-state.md), [payroll](docs/agents/payroll-place.md)) and its method doc ([docs/README.md](docs/README.md) lists them). The place's folder is its slug with "/" as "-" (`pipeline/checkbooks/mn/`, `pipeline/budgets/ca-san-francisco/`), and its receipts are named by its id (`data/sources/checkbooks/27.json`). Put shared code in the dataset's `lib/` (for example `pipeline/checkbooks/lib/`) or in `pipeline/lib/`, never in a copy in another place's folder.
- **A new dataset** is registered in three places, each one entry:
  1. [`pipeline/layers.ts`](pipeline/layers.ts), so `npm run refresh` can run, check and test it (`tests/refresh/` fails while a data file, receipt or entry point belongs to no entry);
  2. [`site/layers.ts`](site/layers.ts), with a page module in `site/pages/`, so a place's pages read and show it;
  3. [`site/ask/tools/`](site/ask/tools/), one file and a line in its `index.ts`, if Ask AI should answer from it.

  Its schema goes in `schema/`, its pipeline in `pipeline/<dataset>/` (downloads go through `pipeline/lib/fetch/`), its tests in `tests/<dataset>/`, and its method doc, with a "Refreshing" section, in `docs/<dataset>-method.md`.

## Code standards

- TypeScript (strict), Node 22, no framework. HTML comes from plain functions that return strings.
- Small single-purpose files with clear names. No `any`, no dead code, no commented-out code. Comments explain why; review ids and history belong in commit messages.
- Data read from a file or the network is parsed with its zod schema (`shared/read-json.ts`), not cast. Where the code knows a value is there but the compiler can't, use the helpers in `shared/must.ts` (`capture(match, 1)`, `entryOf(map, key)`, `lastOf(list)`, `must(value, "what")`), which say what was missing, instead of `x!`.
- Missing is never zero. Use the `Amount` kinds (`value`, `not_reported`, `not_applicable`, `outside_basis`).
- Money is whole dollars as integers. Per-person figures use the same fiscal year's population.
- Every number has a receipt: source, table, year and link, in `data/sources/`.
- Pipeline totals must equal the source's published totals, or the pipeline run and its tests fail.
- Every download goes through the robots.txt check with the honest User-Agent (`pipeline/lib/fetch/`).
- Fewer than 10 runtime dependencies. Ask in `docs/requests.md` before adding one. Dependabot proposes updates weekly (`.github/dependabot.yml`).
- Under 50 KB of JavaScript per page, and a build under 2.5 ms a page (`site/build-time.ts`). Past the time budget the build warns and CI annotates the run; it fails on time only with `ML_STRICT_BUILD_TIME=1`.
- WCAG 2.1 AA. Every chart has an equivalent table.
- No third-party trackers, outside fonts or external scripts.
- Build for review or deploy only from a clean checkout. `dist/build-info.json` records the commit and any uncommitted inputs; CI refuses to build with uncommitted inputs, and a local build warns. While others are editing the working tree, build a clean copy: `git worktree add ../ml-clean HEAD`, then `npm ci && npm run build` there.

## Commits and pull requests

- A commit message starts with the area, then says what changed and why, in plain words: "Checkbooks: Austin's fiscal 2026 payments", "Budgets: Ohio's 2027 enacted book", "CI: e2e in two halves on one build". One subject a commit; the body says why, and names the review finding or request it answers.
- Work on a branch and open a pull request; the template (`.github/PULL_REQUEST_TEMPLATE.md`) lists the checks. A data refresh carries its change summary in the description.
- CI must pass, and every change gets a review. `CODEOWNERS` names who reviews by default.
- Working in parallel with others (agents included): stay in the folders you own, and for anything outside them add a line to `docs/requests.md`.

## Neutrality rules

- Records, not claims: show what governments reported and what official auditors found.
- Never total up our own "waste" or "savings", and never grade spending.
- Use only framings that people across the political spectrum accept. No giver/taker language for federal flows.
- The transparency ranking measures what governments publish, never how much they spend.
- No adjectives about spending. Compare places only on services both run.
- Never name or expose private individuals.
- Corrections are logged publicly.
