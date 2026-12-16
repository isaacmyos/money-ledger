# Design review, December 2026

> **History.** A record of the December 2026 design review. Its fixes are in the code, and the file is not updated. For the design system as it is now, read `site/ui/styleguide.ts` (built to `/styleguide/`); later reviews are `docs/ux-review-2.md` and `docs/code-review.md`.

A critique-and-fix pass over the main pages, phone first. Three rounds of screenshots, critique and fixes, each fix inside the design system (`site/ui`), with tests. Before/after pairs are in [`images/review/`](images/review/). "Before" is the site at `79cdb5c` (the commit this review started from), built from a separate worktree; "after" is the commit named in each row.

## How it was done

- **Pages:**
  - home;
  - Minnesota (both scopes), California, Wyoming and DC;
  - federal;
  - Minneapolis, New York City, Austin and Huntsville;
  - compare (Minnesota and Wisconsin, and four states through the picker);
  - transparency, and Minnesota's transparency page;
  - methods and the glossary.
- **Sizes and themes:** 390×844, 820×1180 and 1280×900, each in light and dark. That's 102 full-page and 102 first-screen shots per round, taken with Playwright and the local Chrome against `dist/` served with the production CSP.
- **Automatic checks in every round:**
  - horizontal overflow;
  - anything past the right edge;
  - tap targets under 44px, counting each `::before`/`::after` hit area;
  - console errors.
- **Readers.** Every screenshot was judged as:
  1. a busy parent on a phone who wants one answer in 10 seconds;
  2. a curious citizen exploring for 10 minutes;
  3. a skeptical journalist checking sources.
- **Bar:** `docs/PROJECT.md`, principles 1–4 and 7. The brief points to a "Rich, never overwhelming" section in PROJECT.md, but no such section exists in this checkout. The review used those principles plus the brief's own list: crowding, truncation, contrast, jargon, context, misleading charts, 44px targets, jank and neutral wording.

## Round 1

| # | Found | Who it hurt | Fix | Commit | Pair |
| --- | --- | --- | --- | --- | --- |
| 1 | Trend lines ran through the y-axis labels ("$40B", "$5T", "$10,000") wherever a series started near a grid line; the 3px halo didn't hide a line crossing the glyphs | All three; misreads an axis | Value labels sit right-aligned in their own gutter SVG, sized to the longest label; the plot takes the rest. Readout follows the plot's box | `486497e` | `r1-01-chart-labels-phone`, `r1-01-chart-labels-desktop` |
| 2 | `fig--tap` and `compare-tap` hit areas used `max(0px, (44px − 100%) / −2)`, always 0 for a short figure, so large and medium figures and every "x% more than…" were 24–36px targets. Glossary terms 40px, switch options 40px, stamp link 16px, table and map links 17px | Parent on a phone | `min()` instead of `max()`; insets so terms, switches, stamp, table and map-list links reach 44px without changing how they look | `87dd680`, `7d2ce86`, `b7852fd` | (no visual change) |
| 3 | "Of every $100" legend beside the answer: two columns wrapped "Other taxes: fuel, tobacco, licenses and more" onto 4 lines on a phone and 3 on desktop | Parent | One column on phones and in the narrow desktop aside; two only where the aside spans a tablet | `2ed31b6` | `r1-03-hundred-legend-phone` |
| 4 | Compare: three chips all read "Census 2024" | Journalist | "Census 2024 · totals / · by function / · population" | `a8196a7` | `r1-04-compare-chips` |
| 5 | Compare: each function's bars are scaled to their own largest value, so "Interest on debt" ($268 vs $266) drew bars as long as "Public welfare" ($4,331); nothing said so | Citizen; misleading scale | Section intro now says each function has its own scale: compare within a function, not across | `a8196a7` | `r1-05-compare-top` |
| 6 | Compare: about 80px of white space between the scope note and the totals | Parent | Switch padding removed inside the result; the months note sits with the totals | `a8196a7` | `r1-05-compare-top` |
| 7 | Compare pair pages ended with all 130 pairs (about 6,000px on a phone) before the footer | Parent, citizen | Under a comparison, only pairs that share a state with it, then "Every common comparison" | `a8196a7` | `r1-06-compare-more` |
| 8 | Transparency ranked table cut off mid-column on a phone with no sign it scrolls; cities table (4 short columns) also scrolled | Parent | Scroll shadows on the wrapper; cities table fits 390px | `7d2ce86` | `r1-07-cities-table` |
| 9 | Home: 52-row "Every state" list was the longest thing on the phone home page | Parent | `linkList({ short: true })`: two columns from the smallest phones, no chevrons under 640px so "District of Columbia" stays on one line | `b2ce17a` | `r1-08-home-every-state` |
| 10 | Federal "Spending so far" said "Social security" and "Net interest" beside the annual list's "Social Security" and "Interest on the debt, net" | Journalist; inconsistent | `federalFunctionLabel()` maps Treasury's names to the site's one set | `08f993d` | `r1-09-federal-so-far` |
| 11 | The 4-line BLS paragraph about the missing October 2025 price index sat under every adjusted chart, four times on the federal page | Parent; crowding | One short clause per chart; the full explanation sits once in the prices receipt | `08f993d` | `r1-10-federal-bls-note` |
| 12 | Federal debt note began with a lowercase term ("debt held by the public at September 30…") | All | "The debt held by the public…" | `08f993d` | |
| 13 | "How it has changed": two cards in a three-column grid, lined up with nothing; charts below in two columns | Citizen | Each total card sits over its own chart, in two aligned columns | `2ed31b6` | `r1-01-chart-labels-desktop` |

## Lead's additions

| Request | Done | Commit | Pair |
| --- | --- | --- | --- |
| "Go deeper" card on Minnesota and Minneapolis, data-driven | `site/pages/deep-links.ts` maps place id to `{ name, href, line }`; `goDeeper()` is a design-system card where the whole card is the link. It sits right after the first screen, on both Minnesota scopes and on Minneapolis, and is in the style guide. Adding a place is one entry | `78c6a42`, `981005a` | `r2-02-go-deeper-minneapolis`, `r2-06-go-deeper-desktop-dark` |
| Cities named with their state in previews, titles and descriptions | `placeLabel()` gives "Anchorage, Alaska" to the city page title, meta description, answer context and preview card. The two Charlestons and two Portlands now differ | `7f2e3a6` | |
| City trend charts with 2012–2024 history and gap years | A year absent from a series now shows as a gap with a note ("No figure reported for 2014 and 2015") instead of a straight line drawn across it. Checked against the cities worker's 2011–2024 files: Minneapolis, NYC, Austin and Huntsville | `486497e` | `r2-01-end-label-huntsville` |

## Round 2

| # | Found | Fix | Commit | Pair |
| --- | --- | --- | --- | --- |
| 14 | With city history, Minneapolis's line falls into its last point and ran through the "$2,529" end label. Huntsville's drops in 2022 and is flat into 2023, so it still did | End label moves below the point when the line passes above it anywhere in the stretch the label covers, counting where a long segment enters it | `6f7df94`, `a6e41df` | `r2-01-end-label-huntsville` (no "before": the city had one year) |
| 15 | Each chart had its own "In fiscal 2024 dollars / Actual dollars" toggle, so one page could mix dollars | One choice for the whole page; the page scrolls by however much charts above changed height, so the toggle stays under the finger. e2e test | `832acb3` | (interaction) |
| 16 | Methods: category table right-aligned long notes, so they read ragged on the left | `.chart-table--text` modifier, left-aligned | `01b67eb` (see note below) | `r2-03-methods-table` |
| 17 | "Ranked 5th of 48" while the table shows "=5": three states share it | "tied for 5th", on the state page and the place card | `b7852fd` | `r2-04-tied-rank` |
| 18 | "Federal single audit" on every city page had no definition | Glossary entry: what it is, $1M / $750K threshold, nine-month deadline, the Clearinghouse | `b7852fd` | `r2-05-city-single-audit` |

## Round 3

| # | Found | Fix | Commit | Pair |
| --- | --- | --- | --- | --- |
| 19 | Huntsville: "$12.8B federal awards, $54,922 per resident", and 99% of it is contracts. A parent reads it as money residents get | Where contracts are at least half of a place's awards (42 places, from `byType`), the card adds: "Contracts, for work federal agencies pay for here, are 99% of this, so the amount per resident is not money residents receive." No figure changes | `b8fd68f` | `r3-03-federal-awards-context` |
| 20 | The picker's four-state view still ended with all 130 pairs | Once a pick renders, the list and its search give way to one link | `f9949f1` | `r3-01-compare-four-end` |
| 21 | 176px of nothing before the footer on every page (section, main and footer spacing stacked) | 64px | `367ebd3` | `r3-02-page-end` |
| 22 | Prices chip cited only the "2021 to 2026" CPI download while charts adjust 2011–2024 | Receipt names the 2011–2020 download too | `48fff62` | |

## Checked and left as they are

- **Map tap targets.** Small Northeast states and DC are under 44px on the maps. Every map has "All 51 as a list" (first on phones), which is the accessible route.
- **Dark mode.** Contrast holds on every page shot. The ramp, chips, terms and charts all switch cleanly, and nothing needed changing.
- **Neutral wording.** No judging adjectives found. "So it borrowed to cover a deficit" (federal) is factual. The DC and compare notes say "we don't grade them".
- **JS budget and CSP.** `ui.js` is 4.9 KB and `compare.js` 25.4 KB. There are no inline styles or scripts. The readout and DOM changes use the CSSOM and `innerHTML` from the script file, which the CSP allows.

## Open, for the lead

- **Inflation toggle placement.** It sits above each chart's title and repeats per chart; it is synced now. A page-level control, or putting it in the chart head beside Chart/Table, would read cleaner. That needs a chart-head API change, so I left it for a decision.
- **Federal headline per person.** The federal page leads with "$7.4T spent"; every state leads with per resident. A per-person federal figure would give the parent a scale, but it is a new derived number, so I didn't add one.
- **Population chip label.** City pages show "Census 2025 · population" beside fiscal 2023 spending. The figure is the 2023 estimate from the 2025 vintage (the receipt says `POPESTIMATE2023`), but the chip reads like a 2025 figure. Suggest "Census 2023 population (2025 release)".
- **Awards per resident for cities.** Even with the new sentence, "$54,922 per resident" may be better left off cities where contracts dominate, keeping per-resident figures for grants and "to the city government".

## Data concerns, for the lead

These are numbers that looked wrong or need a second look. None were changed.

1. **Minneapolis 2020–2023.** Spending fell from $1.39B to $1.08B nominal (−22%; −34% per resident after inflation, $3,803 → $2,529), while revenue fell 28% in 2021 ($1.37B → $988M) and then recovered. That may be a classification change in the new survey-year history, so it's worth a spot-check against the ACFR. (`0ab4900` in `docs/requests.md` raises a related Minneapolis sales-tax coding question.)
2. **Salt Lake City.** Spending −50% from 2023 to 2024, and revenue is 1.84× spending in fiscal 2024. Also +53% and +44% in 2017 and 2018.
3. **Huntsville.** Fiscal 2023 revenue $758M against spending $484M (1.57×); spending +33% from 2013 to 2014.
4. **Other large one-year swings in city totals (over 30%):**
   - Charleston +65% (2017→18);
   - Memphis −48% spending and −46% revenue (2013→14; possibly the 2013 school merger);
   - Wichita −41% then +40%;
   - Anchorage revenue +58% then −32% (2020, 2021);
   - Sacramento +47% (2020→21);
   - Atlanta +42% (2023→24);
   - Fargo four swings of 34–42%.
5. **Revenue far from spending** in the latest year: Phoenix 1.54×, Tucson 1.62×, Charleston (SC) 1.48×, Sacramento 0.71×, Manchester 0.74×.
6. **Huntsville federal awards**, $12.8B (99% contracts), are place-of-performance obligations. They are correct as records, but they dominate any per-resident view; see the open item above.
7. **CPI receipts.** The data is right, but before `48fff62` the receipt named only the 2021–2026 table.

## Process note

`01b67eb` ("Methods: the category table reads left to right") accidentally included the cities worker's staged city-history files. The index is shared, and I committed without first checking `git diff --cached`. Their content is intact, and the cities worker recorded what it is in `f336fa8`. History was left as is. Every commit after that went through a guard that aborts if anything outside the named paths is staged.

## Verification

- `npm run check`: clean.
- `npm test`: 388 passed. During the review, one test failed on the findings worker's uncommitted `data/sources/findings.json` (an `api.fac.gov` URL); it passed once that worker fixed it.
- `npx playwright test`: 42 passed, axe WCAG 2.2 AA included, plus the new tests for the inflation toggle and the compare fold.
- `pipeline/cities/run.ts` failed `tsc` for a while mid-review, while the cities worker was editing it; it passed at the end.
