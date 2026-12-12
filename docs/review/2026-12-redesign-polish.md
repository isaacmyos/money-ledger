# Redesign polish pass (step 11), December 2026

The three readers from the December review read the redesign's screenshot set
(docs/screenshots/redesign/steps/, steps 1 to 11, at 390 and 1280 px, light and dark):

- a parent on a phone;
- a curious citizen;
- a skeptical journalist.

The fixes stay inside the design system.

## What each reader found, and what changed

### Parent on a phone (390 px)

- **The Agencies & payees lede ran nine lines before the first figure.** It held the source's own
  description of the export ("as exported on 2026-12-02 and published by…").
  - The lede is now one sentence.
  - The source's description is the first paragraph of "What this measures", where the
    journalist looks for it.
- **The Workforce rows repeated themselves**, as in "Transit · Transit" and "Public hospitals ·
  Hospitals". Census's function names now show only when they add something.
- **Agency and payee tables ran to 118 and 100 rows**, which made the page 14,700 px long at
  1280 px. The fix:
  - Each sort order now shows its first 25 rows, followed by "Show all 118 agencies", as MN's
    site shows its first 24 job titles.
  - The control is a checkbox, so it works without JavaScript.
  - The folded rows are positional, so sorting still shows each order's own first 25.

### Curious citizen

- **A glossary term at the start of a bar row was indented and centered.** The term is a
  button, and as a grid item it stretched across the row. Rows starting with a term, such as
  "Federal aid paid directly" on every state, now align with the other rows.
- **"Pensions" was a small label under the Debt section.** On Pensions & debt it is now a
  section of its own, with the same heading level as Debt.

### Skeptical journalist

- **A budget not yet adopted showed "Not reported" on its Adopted tile.** "Not reported" means
  the source left a figure out. The vote simply hasn't happened, so the tile now reads "Not
  yet", followed by the scheduled date.
- **Data names kept the double spaces the sources pad them with** ("DISTRIBUTION  STATE
  AGENCIES"). These are now collapsed when rendered, as a browser would show them anyway.
  - The receipts' own text is collapsed too ("<sha256>  <path>").
  - The sentence check over all 115 places passes again.
- **Every number on the new tabs has its receipt**, and people are named only as one total.
  Vermont's checkbook carries its ODbL attribution and licence link, read from the source's
  terms.

## Budgets against the spec

| Budget | Spec | Now |
| --- | --- | --- |
| `ui.js` | about 11 KB | 9.8 KB |
| Largest page JS | ≤ 50 KB | 43.5 KB (compare: `ui.js` + `compare.js`) |
| `/data/search.json` | about 15 KB gzip | 2.5 KB gzip |
| Fonts | ≤ 100 KB, two preloaded | 95 KB; three preloaded (Inter 500 added: without it the tab labels shift on swap, CLS > 0) |
| `ui.css` | ≤ 60 KB | 79 KB (15 KB gzip) |
| Build | under 5 s for about 1,300 pages | 1,550 pages in about 8 s of CPU; 9 to 20 s wall on this shared machine |

Two budgets are still over.

### CSS

This pass deleted the rules with no remaining users:

- the old scope switch;
- the slot placeholder;
- the first-screen column rule;
- an unused table bar;
- the empty-results style.

Most of what remains over 60 KB is components.css (34 KB), and kit.css restyles many of its
rules. Folding the two together is the next CSS task. It needs a careful pass, one component
at a time, with the visual harness.

### Build

There are now 2.7 times as many pages as at the baseline (570). Per page, the build is cheaper
than before (5 ms against 6.7 ms of CPU), because receipts and notes are memoized.

The rest of the time is spent in three places:

- garbage collection, about 1.5 s;
- the trend charts;
- loading and validating data that other agents keep adding.

## Not changed, and why

- **The tab bar on a 1280 px state page has 12 tabs and scrolls**, with a fade at each end. The
  current tab is always scrolled into view. Wrapping it to two lines would break the sticky bar.
- **ISO dates inside sources' own descriptions** ("exported on 2026-12-02") are data text. They
  should be fixed in the source files, not rewritten by the site.
