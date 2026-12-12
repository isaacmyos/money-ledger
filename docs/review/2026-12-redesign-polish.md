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

Both items this section listed (the tab bar scrolling at 1280, and ISO dates inside sources' own
descriptions) are fixed in polish pass two, below.

## Polish pass two (December 12, 2026)

"Rich, never overwhelming": each item below was found in a 390/1280, light/dark read of every tab
of Minnesota, Minneapolis, New York, California, Texas, Chicago, DC and the federal government.
Before and after pictures are in [`screenshots/polish/`](../screenshots/polish/); the scripts are
in [`scripts-polish/`](scripts-polish/).

- **"What this measures"** on Payees, and "Budgets and the Census figures" on Budget, lead with
  one or two sentences. The included and not-included lists and the source line fold under "What's
  included" (a `<details>`, so it opens without JavaScript). Money to states does the same.
- **The tab bar fits at 1280** (a state's twelve tabs, with tighter pills and "Payees" for
  "Agencies & payees"); narrower windows and phones scroll, with the current tab centred and the
  edges fading. One order everywhere: Overview · Where it comes from · Where it goes · Budget (the
  federal "This year so far") · Payees · Workforce · Debt · Federal money (the federal "Money to
  states") · Audits · Transparency · Cities · Sources.
- **Dates** in sources' own words ("exported on 2026-12-02") are written out where they are shown;
  the data keeps ISO. A test reads every page for a visible ISO date.
- **Names a source cut off** at its field's width (Minnesota's 30-character agency names,
  Missouri's and New Jersey's payees) end in "…" with "Name shortened by the source"
  (`site/pages/shortened.ts` says how one is recognized).
- **The home map** says one sentence and links to the method, which now explains the color groups.
- **Long lists fold**: a budget's agencies and revenue show twelve rows, then "Show all"; more than
  seven budget books fold after five; years missing for one reason are said once; a checkbook's own
  codes show two short ones and a count.
- **The federal Overview** opens with the KPI row every place has, and its two "Of every $100"
  bars sit side by side (the left half of the page was empty).
- **Fixed on the way**: a figure's popover inside a sort order or hero view that wasn't showing
  couldn't open, and a figure shown twice had two elements with one id. Every popover is now kept
  once at the end of the page. Tables' scroll covers were white on the grey cards. A
  three-way sort control broke onto two lines on a phone, and long chips spilled out of their pill.

| Budget | Before | Now |
| --- | --- | --- |
| `ui.css`, minified | 79.4 KB | 59.1 KB (the build fails past 60 KB) |
| HTML written | 189 MB | 145 MB (largest page 2.8 MB → 1.3 MB) |
| Build | 6.7 s reported, about 9 s of CPU | 4.9 to 5.4 s reported on the quietest runs; 5.8 to 7 s of CPU (still over the 5 s target) |

`ui.css` lost the old answer header, the loading skeletons, the style guide's own rules and 61
declarations a later rule always overrode. Rules only some pages need are second stylesheets the
frame links where a page has them: `extra.css` (the US map, the place finder, area cards, the budget
timeline) and `compare.css`. Icons draw their strokes from one CSS rule instead of five attributes
on each of the site's hundred thousand icons. The build checks a data file's schema only when the
file or a schema changed since it last passed (`site/validated-cache.ts`; `ML_CHECK_ALL_DATA=1`
checks all), reads page weights from memory instead of from disk, and clears `dist/` while the data
loads. Timings on this shared machine vary by a factor of two with the other agents' pipelines.
