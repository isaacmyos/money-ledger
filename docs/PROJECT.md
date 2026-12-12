# The national Money Ledger: what, why and how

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
official sources ──> pipeline ──> national.json ──> build ──> static pages
 (Census, Treasury,   (convert,    (one checked     (one     (state, city, federal,
  USAspending, NASBO,  validate,    data file,       template compare, transparency
  annual reports)      reconcile)   versioned)       per page) map, receipts)
```

- **One small data file.** The standard data for every place fits in about 1 MB: roughly 116 places × 40 fields × 15 years. Every page, the compare tool and the map read it. It is also published as free downloads and static JSON URLs, so the dataset is a product in its own right.
- **Receipts are computed, not stored.** A receipt follows from source table, line and year.
- **Missing, zero and not-applicable are different types.** The code can't confuse "didn't report" with "spent nothing" or "doesn't run schools".
- **Who runs what is data.** Each place records which services it provides, and comparisons use only what both places run.
- **Money flows are data.** Federal → state → local → services, each transfer with its program and receipt. That powers the flow chart on every state page.
- **Two sources check each other.** Census totals vs audited annual reports (ACFRs), and USAspending federal grants vs states' reported federal revenue. Mismatches beyond known definitional gaps are flagged automatically.
- **Fresher data from annual reports.** Census lags about two years. AI extracts the standard statements from each place's audited annual report (free on MSRB EMMA), and every extraction must pass arithmetic checks before it's accepted. When federal machine-readable reporting rules arrive (Financial Data Transparency Act), that feed replaces extraction.
- **Ask AI can't invent numbers.** The model turns a question into a structured query, code computes the answer, and the model explains using only computed numbers. Code verifies that before showing it.
- **Anyone can verify the build.** Source files are fingerprinted, and one command rebuilds identical output from the official files.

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

Targets: build under 5 s, tests under 1 min, under 50 KB of JavaScript per page, fewer than 10 runtime dependencies, clone-to-running under 2 minutes.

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
| Pending | Name and domain; the 16 transparency criteria (until approved, the site shows the evidence without scores: `docs/operations.md`); city threshold; new public repo |
