# UX review 2: workforce, payees, Ask AI and gap pages (December 16, 2026)

A review of the pages added in the last two days: the Workforce tab's payroll layer and its agency, division and job-title pages across every kind of file, the Payees tab and its payee pages, the Ask AI drawer, and the pages that say why data is missing. The owner's standing asks were the yardstick: dense, scannable layouts; the first screen used at 1280 × 800 and 1440 × 900; consistent navigation; no wasted space; clear wording with dates in words; never a figure the source doesn't publish.

**How it was checked.** Each page was screenshotted at 1280 and 375 px, light and dark, from a production-header build (`e2e/serve.ts`), and the shots were read. Each page's HTML weight, height, horizontal overflow and console errors were measured. The scripts are in `docs/review/scripts-ux2/`:

- `shots.ts`: the pages by file type, found from each tab's own links. It writes `metrics-before.json` and `metrics-after.json`.
- `ask-shots.ts`: the drawer open, with an answer, at its limit and offline. `/api/ask` is mocked, so no model is called.
- `check.ts` and `nojs.ts`: the list folding, the lazily drawn sort orders, and sorting without JavaScript.
- `pos.ts`: where each heading sits on a page.

The file types and the pages that stand for them:

| Kind of file | Place | Tab |
| --- | --- | --- |
| Full payroll | Minnesota, New York City | `/mn/workforce/`, `/ny/new-york-city/workforce/` |
| Salaries only | Oregon | `/or/workforce/` |
| Gross pay only | Baltimore | `/md/baltimore/workforce/` |
| Roster | Virginia Beach, Seattle | `/va/virginia-beach/workforce/`, `/wa/seattle/workforce/` |
| Pay so far in the year | Illinois | `/il/workforce/` |
| Headcount only | Austin, Kansas City | `/tx/austin/workforce/`, `/mo/kansas-city/workforce/` |
| Positions | New York State, Maryland | `/ny/workforce/`, `/md/workforce/` |
| Yearly full-time-equivalent average | Texas | `/tx/workforce/` |
| No payroll file | Milwaukee, Colorado, Wyoming | `/wi/milwaukee/workforce/`, `/co/workforce/`, `/wy/workforce/` |

Screenshots of the three most improved pages, plus Ask AI, before and after, are in `docs/screenshots/ux-review-2/` on the review machine. That folder is gitignored (code review 2.1), so they aren't committed: run `shots.ts` against two builds to make them again. The full sets (about 260 images each) were written to `/tmp/ux2-before` and `/tmp/ux2-after`.

## Findings and fixes

Severity: **H** is wrong, broken or very heavy; **M** is confusing, inconsistent or wasted space; **L** is polish.

### Payees tab and payee pages

| # | Sev | Finding | Fix | Commit |
| --- | --- | --- | --- | --- |
| P1 | H | **Very heavy pages.** 84 pages were over 300 KB, and most were Payees tabs. Kansas City's was 6.1 MB, Virginia's 1.8 MB and Minnesota's 908 KB. Two causes: every agency and payee row's exact-figure popover repeated the full checkbook receipt (2 to 4 KB each, the same text hundreds of times), and each sort order drew every row again (Kansas City lists 869 "departments", times 3 orders). | The row popovers keep the exact figure, and the card's chip gives the source once (as the payroll tables do). The two Payees tables draw only their first order; the others are lists of row numbers that `ui.js` turns into rows when the order is picked (`sortTable({ lazyOrders: true })`, opt-in). Kansas City went from 6.1 MB to 914 KB, Virginia 1.8 MB to 524 KB, Minnesota 908 KB to 319 KB, California 1.3 MB to 437 KB. 70 pages are now over 300 KB, down from 84. | `f70018a`, `3a3285c` |
| P2 | M | **The search had an empty 44 px indent.** "Every payee" (and the Workforce title search) drew the search field by hand without its magnifier icon, so the placeholder sat 44 px in from nothing. | Both use the shared `searchField`, which now takes trusted extra HTML (the filters). | `45ab234`, `771fd5c` |
| P3 | M | **The table started below the first screen.** On "Every payee" the Year and Paid by filters were stacked under the search, and the table started below 800 px at 1280 px wide. | From 900 px wide, the filters sit beside the search, and the first rows show on the first screen. | `45ab234` |
| P4 | L | The tab is labeled "Payees", but its page is titled "Agencies and payees" (or "Departments and payees"). The breadcrumbs say "Payees". | Left as is: the title says what the page has. Flagged for the owner. | – |

### Workforce tab, by file type

| # | Sev | Finding | Fix | Commit |
| --- | --- | --- | --- | --- |
| W1 | M | **The same figure appeared twice in a row.** For headcount and positions files (Seattle, Virginia Beach, New York State, Austin, Kansas City, Maryland, Texas), the key figures showed agencies and job titles, and the card right under them showed them again. Maryland's "78" appeared twice in one screen. Oregon repeated "Full-time positions", and Illinois and Baltimore repeated "Paid $150,000 or more". | The org card leaves out what the key figures show. Where nothing is left (Maryland, Texas, Kansas City), the card keeps its description and the line on what the file lacks. A test checks every payroll place. | `96d3ac9` |
| W2 | H | **Unfinished sentence:** "Open an agency for its ." on Kansas City, Texas and Maryland, whose agency pages have no titles, divisions or pay. | The card says what an agency's page has: "Open one for its employees in each year." A test checks every place for "for its .". | `96d3ac9` |
| W3 | M | **Three counts for one thing.** Minnesota's key figure said 106 agencies and the card said "100 agencies". New York's said 108, then 94, then "Show all 96". | The card title uses the key figure's count, including the small agencies counted together. The caption says how many are listed ("The 94 agencies with 3 or more filled positions are listed, then the State's groupings"). The fold names its rows "rows" where groupings are mixed in. | `96d3ac9` |
| W4 | M | **Cities said "Agencies, boards and offices".** Seattle's departments were "41 Agencies, boards and offices", while its Payees tab says "departments". | Cities say departments throughout: key figure, card, table head, the title pages' "Where they work", and the folded line. | `96d3ac9` |
| W5 | M | **The publisher's place name leaked:** "The Kansas City MO workforce". | The pages use the site's own name for the place: Kansas City, "How Kansas City compares with other cities". | `96d3ac9` |
| W6 | M | **Long, repeated date phrases.** Illinois's key figures each said "so far in 2026, through December 13, 2026", three times in a row, beside a stamp with the same date. | The labels say "so far in 2026", and the through-date stays in each figure's exact popover and in the line on what the file lacks. The test that every page says "so far … through" still passes. | `96d3ac9` |
| W7 | L | **The same caveat on every row.** On Illinois, every title in the top list said "Full-time salaries can't be told apart"; on gross-pay files, "No pay rate published". | That line is left out where nothing can be said; the org card explains it once. Files with wages but no rates show the average paid instead. | `96d3ac9` |
| W8 | H | **The list of every title was very long:** 95,754 px tall at 1280 px for New York State (2,202 titles), 52,135 px for Illinois and 51,077 px for Minnesota. | The list shows its 100 largest titles, then "Show all 2,202 job titles", which works without JavaScript. A search shows every match, and a new sort order folds the same way. The folding is by the row's place (CSS `:nth-child`), with no class on each row, so the page is no heavier. New York's is now about 5,400 px. | `96d3ac9`, `d502a57` |

### Agency, division and job-title pages

| # | Sev | Finding | Fix | Commit |
| --- | --- | --- | --- | --- |
| D1 | M | **The name three times in a row.** The breadcrumb, the h1 and the card title all said "MN St Colleges & Universities". | The card is "At a glance". | `96d3ac9` |
| D2 | M | **A caveat longer than the page.** On Texas's agency pages (one figure), the "publishes no wages paid, … so there are no wage, overtime or … here" paragraph was the biggest thing on the page, and it was repeated on all 190. | Drill pages say only what the file doesn't publish, in one sentence. The consequences and the roster's cadence stay on the tab. An average's or a budget's "not a count on any day" stays everywhere. | `96d3ac9` |
| D3 | H | **"Census's survey below" with nothing below.** The gap note on Texas, Maryland, Delaware, Austin and Kansas City drill pages pointed at a section that is only on the tab. | On drill pages it reads "Census's survey, on the [Workforce tab], …", with a link to `#pr-census`. | `96d3ac9` |
| D4 | M | **Positions called people.** New York's title pages said "held by 10,722 people" for filled positions, and the "Where they work" column was "People". | "A job title with 10,722 filled positions", with the file's own unit in the column. | `96d3ac9` |
| D5 | M | **No link from an agency's workforce to its spending.** | An agency page links "Who it paid", to the Payees tab's table filtered to that agency, when exactly one checkbook agency has the same name. Only case, punctuation, "&", "and", "department", "dept", "of" and "the" are set aside (`agencyKey`), so a near miss links nowhere. Minnesota has 68 links, Washington 82, New Mexico 80, Oklahoma 81 and Oregon 20. New York's groupings never get one. Payee pages already link to the agencies that paid them. | `45ab234`, `96d3ac9` |

### Pages whose data is missing

| # | Sev | Finding | Fix | Commit |
| --- | --- | --- | --- | --- |
| G1 | M | **The reason was at the very bottom.** On a Workforce tab without a payroll file, "Why there's no payroll file here" sat at 1,994 px on desktop and 3,093 px on a phone, after all of Census's survey. A reader who came for agencies and job titles saw no sign of them on the first screen. | The intro adds "Colorado's own payroll file, by agency and job title, isn't on this site: why", linked to the note. | `96d3ac9` |
| G2 | – | The Budget and Payees gap tabs (`gap-tabs.ts`) put the reason first and list what the site shows instead. | No change. | – |

### Ask AI drawer

| # | Sev | Finding | Fix | Commit |
| --- | --- | --- | --- | --- |
| A1 | M | **Suggestions didn't fit the page.** Every place page, the Workforce tab included, suggested "Who were the largest payees here?", even where a place has no checkbook. | The Workforce tab and its pages suggest workforce questions, which `get_workforce` answers from a payroll file or from Census. The Payees tab, where there's a checkbook, suggests payee questions. Other place pages ask "What does this government spend the most on?" instead of the payee question. | `8984613` |
| A2 | H (a11y) | **Focus was lost.** Choosing a suggestion hid it while it had focus, so focus fell to `<body>`, measured on every page type. Keyboard and screen-reader users lost their place in the modal. | Focus moves to the question box, or on a touch screen to the conversation (a `tabindex="-1"` log). | `8984613` |
| A3 | M | **No way to recover from an error.** Being offline or a server error left only a message. | "Try again" (44 px) re-asks the question for errors that asking again may fix. Limits ("You've asked a lot of questions…") and refusals get no button. | `8984613` |
| A4 | L | **The keyboard covered the suggestions on a phone.** `autofocus` put the cursor in the question box on opening. | The box takes focus only with a fine pointer; on touch the dialog's first control does. The e2e "focus inside" test is unchanged. | `8984613` |
| A5 | L | **The lookup steps were indented 20 px.** `.ask-a ul` outranked `.ask-steps`. | Fixed. | `8984613` |
| A6 | – | Checked and fine: a labelled modal with a focus trap; Escape closes it; the log is `role="log"` and `aria-live="polite"`; the answer is built as DOM, not HTML; the limit message is clear in light and dark; nothing overflows at 375 px. | – | – |

### A regression this review caused, and fixed

The first version of P1 drew the other orders lazily on every sort table over 60 rows. That hid the other orders without JavaScript on the national findings page (64 cities), and `e2e/findings.spec.ts` "the national view sorts" timed out on the hidden label. Lazy orders are now opt-in, and only the Payees tab's two tables use them (`3a3285c`). Every other table draws each order in full, as before. A unit test checks that a table that doesn't opt in still sorts without JavaScript.

## Second round (after the first fixes were pushed)

The leftovers worth doing, done:

| # | What | Commit |
| --- | --- | --- |
| R1 | **Text-only cards beside the next card.** A file with no hire dates, pay rates or schedule (Maryland, Texas, Kansas City) has an org card that is only a few lines of text, and it took the full width with its text in the left 60%. On the tab it now sits beside the trend chart; on an agency's page it sits with its notes beside the years; on a division's page it sits beside the notes. The first screen at 1280 px now reaches the chart. | `eaabd77` |
| R2 | **A payee's years beside the agencies that paid it.** Both are now on the first screen at 1280 px, instead of the years filling the width with three narrow columns. | `eaabd77` |
| R3 | **The popover close button is drawn in CSS** (was L2's suggestion). Every exact-figure popover had carried the same 230-byte SVG. Minnesota's Payees tab went from 319 KB to 295 KB and Kansas City's from 914 KB to 868 KB. Pages over 300 KB went from 70 to 56. | `1c81d26` |
| R4 | **Ask AI's hint follows the page** (was L5): "Ask about employees, agencies, pay…" on the Workforce tab, payees on the Payees tab, and so on. | `b2d8ea4` |

## Third round (December 16, evening)

| # | What | Commit |
| --- | --- | --- |
| L1 | **Kansas City's cost centers.** The source's field is the City's cost center (`deptid_descr`: a division, program, grant or account group), not a department; it lists 901 in fiscal 2026. The six-digit codes' first two digits appear to follow departments, but nothing the City publishes (its checkbook, budget or payroll datasets) names each code's department, so the rows are not grouped. The file now says what its rows are (`agencyUnit` in `schema/checkbook.ts`, set by Kansas City's pipeline), and the pages use those words: "Cost centers and payees", "Every cost center" with the reason once in its caption, "Cost centers that paid", "Who each cost center paid", and the Overview card. Other cities' tabs now say "Departments that paid" and "Show all 58 departments" where they still said "Agencies". | `7932e37` |
| L3 | **Publisher names in sentences.** The files keep each publisher's own form; the pages name it as a sentence would (`site/pages/publisher.ts`): "from files published by the Seattle Department of Human Resources", "the Human Resources Department of the City of Mesa", "the Massachusetts Office of the Comptroller" (the aside in parentheses left out). No publisher takes a possessive any more. | `45a079c` |
| L4 | **Narrower two-figure rows.** Two key figures are each a quarter of the row, as wide as a four-figure row's tiles (275 px at 1280 px, was 563 px), and line up with the two-column cards below. Under 760 px they still share the row. | `23770f7` |

Checked on a build of the tree at `7932e37`: Maryland's and Texas's Workforce tabs and Kansas City's Payees tab at 1280 and 375 px; `ui.css` 55.7 KB; e2e payees, payroll, pages, visual, shell and frame specs pass; the site, UI, payroll and checkbook tests pass.

## What's left

| # | What | Why not here | Suggested owner |
| --- | --- | --- | --- |
| L1 | Kansas City: the rows are now called cost centers (third round). Grouping them into departments needs the City's own list of which cost center belongs to which department; it isn't published in any dataset the site reads. The Payees tab is still the heaviest (its 901 rows). Ask AI's checkbook tool still calls every city's rows agencies or departments. | A department table from the City (by request), then a grouping with its source. | Checkbook pipeline, Ask AI |
| L2 | 56 pages are still over 300 KB. Most are budget tabs (California 1.1 MB, Hawaii 933 KB), which weren't in scope. In scope: 16 Payees tabs (up to 868 KB) and the title lists of Massachusetts (397 KB) and Washington (311 KB). | The Payees tabs' remaining weight is their rows and sparklines; the title lists could load rows past the first 100 from JSON, as "Every payee" does. | Payroll and payee pages |
| L3 | Publisher names: done (third round). Virginia Beach's stamp says "roster last updated December 14" (the date the City gives) while its definition says "read on December 15" (the day the pipeline read it): both are right, but the definition could give both dates. | `definitions` is pipeline data. | Payroll pipeline |
| L4 | Done (third round). Positions files still have only one or two key figures, because nothing else is published; the row's other half is empty on desktop. | – | – |
| L5 | There is no "new conversation" control, and the conversation is lost when the drawer is reloaded. | Matches the Minnesota site. | Ask AI |
| L6 | The Payees tab's label differs from its page title (P4). | Owner's call. | Owner |

## Checks run

Run at the end, with other agents' uncommitted work in the tree:

- `CI=true npm run -s check`
- `npx vitest run --pool=forks --maxWorkers=1`
- `npm run -s build`
- `npx playwright test --workers=1`

The results are in the final report to the lead. Memory was tight: several builds and one vitest worker were killed by the out-of-memory killer while other agents ran heavy jobs.
