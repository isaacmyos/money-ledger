# Every Tax Dollar (the national site): what, why and how

Working name; the final name and domain are still to be decided. Full plan: https://claude.ai/artifact/Enjko2vFe592qW8vcNGWaV

## What it is

One nonpartisan site where anyone can see how the federal government, every US state and the big cities raise and spend public money. It shows how money flows between those levels, lets people compare places fairly, and lets them check every number against the official record.

Minnesota Money Ledger and Minneapolis Money Ledger become its first two in-depth places. Is the World Getting Better? stays a separate sister site.

## Why we're building it

Public money is the clearest expression of what a government actually does, but the records are scattered across 50 state portals, thousands of PDFs and federal databases built for specialists.

- **Citizens** can't easily answer basic questions: where does my state's money go, how does it compare, how much comes from Washington, and what is being decided right now?
- **Existing sites** each cover one slice:
  - USAspending: federal only
  - state checkbooks: one state each, all different
  - Census and Pew: totals and expert analysis
  - OpenTheBooks: raw records with little context
  - government-paid portals: each place presenting itself

We want the place a resident, a reporter or a skeptic trusts, because every number shows its source, the comparisons are fair, the corrections are public, and the site takes no side.

## Who it's for

Everyday citizens first, with no budget background assumed. It is built carefully enough that journalists and researchers can cite it.

## Principles

1. **Records, not claims.** We show what governments reported and what official auditors found. We never total up our own "waste" or "savings", and we never grade spending.
2. **Every number has a receipt.** Source, table, year and link; derived numbers show their formula.
3. **Fair comparisons.** Per person and after inflation by default. We know who runs what: a city that runs its own schools isn't compared on schools with one that doesn't.
4. **Nonpartisan.** Only framings people across the political spectrum accept. The transparency ranking measures what governments publish, never how much they spend.
5. **Correct before fast.** Automated checks and an independent review come before anything publishes, and corrections are logged publicly.
6. **No individuals.** Private people are never named or exposed.
7. **Simple greatness.** Apple-level craft inside and out. Fewer features, each finished completely. The code is held to the same bar as the screen.

## How it works

```
official sources ──> pipeline/<source> ──> data/ ──────────> site/build.ts ──> static pages
 (Census, Treasury,   (download, convert,   (validated JSON,   (one template    (state, city, federal,
  USAspending, FAC,    validate, reconcile)  one file per      per page kind)   compare, transparency,
  BLS)                                       place, versioned)                  audit findings, map)
```

Built (December 2026):

- **Validated JSON per place.** `data/places/` holds one file for the federal government, each state and DC, and each of 64 cities, with flows, audit findings and transparency evidence beside it. The build derives an index of every place, published with the compare data at `/data/`, so the dataset is a product in its own right.
- **Receipts are data.** Every field names its source, table, lines and year; repeated item lists are stored once in a mapping file and cited.
- **Missing, zero and not-applicable are different types.** The code can't confuse "didn't report" with "spent nothing", "doesn't run schools" or "not counted in this measure".
- **Who runs what is data.** Each city records which services it provides; a function with no spending for a service a separate government runs shows as not applicable, not zero.
- **Federal awards by place.** USAspending obligations for every state and city, with their caveats on every view.
- **Checks against other sources.** USAspending grants are cross-checked against the federal aid states report to Census, and Census's city figures were spot-checked against audited annual reports (ACFRs); where Census is known to be off, the record says so.
- **Anyone can verify the build.** Source files are fingerprinted, and the pipelines rebuild the data from the official files.

Planned, not built:

- **Money flows between levels** beyond federal awards: state → local → services, each transfer with its program and receipt.
- **Fresher data from annual reports.** Census lags about two years. AI extracts the standard statements from each place's audited annual report (from each government's own site; EMMA's terms forbid automated downloads), and every extraction must pass arithmetic checks before it's accepted. When federal machine-readable reporting rules arrive (Financial Data Transparency Act), that feed replaces extraction.
- **Ask AI can't invent numbers.** The model turns a question into a structured query, code computes the answer, and the model explains using only computed numbers. Code verifies that before showing it.

## Scope and depth

Every place uses the same layout at one of three tiers:

| Tier | Who | Adds |
| --- | --- | --- |
| Standard | Federal overview, 50 states + DC, about 65 cities (500k+ plus each state's largest) | Revenue, spending, debt, trends, comparisons, receipts, transparency score |
| Budget | Places where we track the current budget | Proposals, amendments, votes |
| Deep dive | Places with complete public records (Minnesota first) | Payment records, audit findings, Closer look, Ask AI |

## Technology, and why

| Choice | Why |
| --- | --- |
| TypeScript (strict) for the pipeline and the site | One language, shared types, wrong states unrepresentable |
| A small build script → plain static HTML (no framework) | Fast, durable, readable; matches the current sites |
| Hand-built SVG charts; US map projected at build time | Best quality, no chart or map libraries in the browser |
| Static hosting on Vercel; Upstash only for Ask AI limits and feedback | Free at this scale, nothing to hack |
| GitHub Actions for scheduled data jobs and checks | Free for public repos, deterministic, uses no AI usage |
| DuckDB + Parquet only when payment records arrive | Don't build for scale we don't have yet |

Targets: build under 2.5 ms a page (the target was 5 s for the whole build when the site had a few hundred pages), tests under 1 min, under 50 KB of JavaScript per page, fewer than 10 runtime dependencies, clone-to-running under 2 minutes.

## How work gets done

1. Branch.
2. Automatic checks: lint, types, tests, data reconciliation, accessibility, and screenshots at phone and desktop sizes.
3. Preview link.
4. Independent review for correctness and taste.
5. Merge, which publishes.

The design system (tokens, components and a living style guide) is built and approved before any page. Every phase ends with a polish pass, and Isaac is the final call on taste.

Effort is split by kind of work:

- **Scripts:** repeatable work.
- **Sonnet sub-agents:** mechanical coding.
- **The main model:** judgment (neutrality, comparability, findings) and every final review.

## Current state (December 2026)

**Built and reviewed.** Phases 0 and 1 and most of phase 2:

- **Data:** the federal overview (Treasury, fiscal 2015 to this year), all 50 states and DC (state government and state-and-local, Census fiscal 2012-2024), 64 cities (Census, fiscal 2011-2024), federal awards by state and city (USAspending, federal fiscal 2025), audit findings for every state, DC and city (FAC), transparency evidence for 16 criteria, and CPI-U for inflation adjustment.
- **Site:** 570 static pages (states, cities, federal, compare, places, transparency, audit findings, methods, glossary, corrections, about, data), the design system and style guide.
- **Checks:** reconciliation, unit, page and browser tests, CI on every pull request, and a scheduled refresh that pushes data to a review branch.
- **Review:** two rounds of independent review (`docs/review/`), with every finding fixed or deferred to a named owner.

**Pending Isaac's decisions:**

1. **Name and domain.** Named "Every Tax Dollar" on 2026-12-12 (working name was "Money Ledger"). Live at https://everytaxdollar.vercel.app; everytaxdollar.org and .com were unregistered on that date. Buying a custom domain is Isaac's call.
2. **Transparency criteria.** Approve the 16 criteria (`docs/transparency-criteria.md`), then publish scores: the site shows the evidence without scores, ranks or bands until then (`docs/operations.md`, "Publishing transparency scores").
3. **Vercel import.** Import the repository into Vercel. `vercel.json` already sets the build, output folder and security headers.
4. **Launch flip.** Open the site to search engines (`LAUNCHED`, the `X-Robots-Tag` header and the other steps in `docs/operations.md`, "Launching").

Also still open in the decisions log: the city threshold (the build uses every city of 500,000+ plus each state's largest) and whether to start a new public repository.

Not built yet: budgets in progress, annual-report extraction, Ask AI, money flows below the federal level, and the Minnesota and Minneapolis sites moving in.

## Roadmap

0. **Set up:** repo, schema, pipeline skeleton, design system. Gate: Isaac approves name, criteria and design.
1. **Every state**, plus the federal overview, comparisons, receipts and the transparency map. Gate: every state reconciles with Census tables and passes an independent spot-check.
2. **Cities**, and the Minnesota and Minneapolis sites move in. Gate: the rebuilt pages match today's quality.
3. **Fresher data and connections:** live budgets, annual-report data, federal-to-state flows, and Ask AI everywhere. Gate: Ask AI passes its accuracy test set.
4. **Payment records**, a few states at a time, each with its own review.

## Decisions log

| Date | Decision |
| --- | --- |
| 2026-12-11 | Primary audience: everyday citizens |
| 2026-12-11 | Records, not claims; no grading of spending; no giver/taker framing for federal flows |
| 2026-12-11 | First-principles stack: TypeScript, one data file, no framework |
| 2026-12-11 | Federal level included; flows between levels are first-class data |
| 2026-12-11 | Claude GitHub App installed; scheduled work every ~5 hours, auto-publishing checked work |
| 2026-12-12 | Each pipeline writes its own `data/sources/<pipeline>.json`; the build merges them and fails on an unknown or duplicate source |
| 2026-12-12 | Per-person figures use the same year's population only; otherwise none is shown, and the page says the estimate isn't out yet |
| 2026-12-12 | The deficit is computed at display, never stored; federal debt is held by the public, state and city debt is Census gross debt, and only like kinds are set side by side (`debtKind`) |
| 2026-12-12 | Federal spending keeps Treasury's 19 functions (`byFederalFunction`); `byFunction` holds only the lines that match state and local ones |
| 2026-12-12 | Each dataset keeps its own year label; figures from different years are shown side by side, never added or divided |
| 2026-12-12 | Flows are "federal awards obligated for work in a place", always with their caveats; direct payments are left out of every state and city |
| 2026-12-12 | `outside_basis` ("not counted in this measure") is distinct from `not_applicable` ("doesn't do it") |
| 2026-12-12 | Repeated receipt item lists live once in `data/mappings/`; every record carries a population receipt |
| 2026-12-12 | Census's latest release matching its detail file is used, and revised records say so |
| 2026-12-12 | Census's numbers are never changed: odd codings get a record note, and records mostly estimated by Census or known to be understated say so next to the headline |
| 2026-12-12 | Data is fetched by scripts only, official APIs first, with an honest User-Agent; scheduled refreshes run in GitHub Actions and push to a review branch, never to main |
| 2026-12-12 | Until the transparency criteria are approved, the site publishes the evidence without scores, ranks or bands |
| 2026-12-12 | The site stays closed to search engines until launch (`docs/operations.md`) |
| Pending | Name and domain; approval of the 16 transparency criteria and publishing the scores; the Vercel import; the launch flip; city threshold; new public repo (see "Current state") |
