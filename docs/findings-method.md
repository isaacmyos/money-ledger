# What auditors found: method

This is layer 1 of "Closer look": the official findings from each place's federal single audit. It covers the 50 states, DC and the 64 cities, for each place's two latest audit years. The data comes from the [Federal Audit Clearinghouse](https://app.fac.gov/dissemination/search/) (FAC), which is public domain.

- **Files:** `data/findings/<placeId>.json` for each place, and `data/findings/summary.json` for the national roll-up.
- **Schema:** `schema/findings.ts`.
- **Pipeline:** `pipeline/findings/`.

## What a single audit is

A government that spends federal grant money above a set amount in a year must have a **single audit**, under the Uniform Guidance (2 CFR 200, Subpart F). The amount is $1,000,000 for fiscal years that begin on or after October 1, 2024, and was $750,000 before that. An independent auditor does the audit. For states, that is usually the state auditor; for cities, usually a CPA firm.

The audit has two parts that matter here:

- an opinion on whether the government followed the rules for its largest federal programs (the "major programs");
- a report on the government's internal control over that compliance, meaning the procedures that should catch mistakes.

When the auditor finds a problem in a federal program, it is written up as a **finding** with a reference number such as `2025-014`. The finding states what the auditor found (the "condition"), the rule involved, the cause, the effect and a recommendation. FAC publishes each audit's findings as data, along with the full report as a PDF.

## What each finding type means

FAC records yes/no flags for each finding. A finding can carry several.

| Flag | In plain words |
| --- | --- |
| Material weakness | The most serious kind of control problem. The government's procedures could let a significant rule-breaking go uncaught. |
| Significant deficiency | A control problem that is less serious than a material weakness but important enough to report. |
| Questioned costs | The auditor identified spending it could not confirm was allowed. This can be because the spending broke a rule or because it was not documented. Questioned costs are not a finding of fraud. The federal agency decides later whether any money must be repaid. |
| Repeat finding | The same problem was reported in a previous audit and was still present. |
| Modified opinion | The auditor's opinion on that program's compliance was qualified or adverse, not "clean". |
| Other matters | Instances of not following the rules that the auditor must report even though they did not change the opinion. |
| Other findings | Anything else the auditor chose to report under federal awards. |

Each finding also names the **compliance requirements** involved. These come from the OMB Compliance Supplement: activities allowed, allowable costs, cash management, eligibility, equipment, matching and earmarking, period of performance, procurement and suspension/debarment, program income, reporting, subrecipient monitoring, and special tests.

## What it does not cover

- **Federal programs only.** A single audit tests compliance and controls over federal awards, not all of a government's spending. State-funded and locally funded programs are outside it.
- **Major programs, by sample.** Auditors test the largest programs and those they judge riskier, and within them they test samples. A program with no finding was not necessarily tested, and a finding in a sample is not a full count of errors.
- **Federal-award findings only.** FAC's findings data holds the findings on federal programs. Findings on the financial statements, which appear in the report's Part II, are in the PDF but not in this dataset.
- **Counts are not comparable as scores.** Larger governments run hundreds of programs and get audited more deeply. Auditors also differ in how they split or combine issues: some write one finding per program, others one finding across many programs. Use the counts to see what an audit reported, not to rank places.
- **Mixed years.** "Audit year" is FAC's label. Fiscal years end on different dates: June 30 for most states, September 30 for some, and various dates for cities. Montana audits two fiscal years at once, so each of its audits covers 24 months and more findings. Its 2025 audit (July 1, 2023 to June 30, 2025) reports 110 findings, 78 of them material weaknesses. Montana's file carries a `note` saying so; `run.ts` writes it for any place with an audit that covers more than one fiscal year, and Montana is the only one. The site shows a place's `note` only when the place has no audits, so showing Montana's note needs a site change.
- **Coverage gaps:**
  - New Mexico files separate single audits for each state agency rather than a statewide one, so it has no audits in this dataset. Its file says so.
  - Anchorage, Jackson (Mississippi) and North Dakota have only one audit in the window, which covers audit years 2023 to 2025.
- **Which report.** Each place's primary-government audit comes from `data/transparency/fac-single-audit.json`, with three corrections made in `pipeline/findings/places.ts`:
  - Des Moines: the city's own audits replace its Municipal Housing Agency's, which file under the same UEI.
  - Tennessee 2024: the later of two filings made a week apart is used. FAC marks it as the most recent version.

  Every audit used is FAC's most recent version of that report.

## How the data is built

1. **Fetch.** `pipeline/findings/fetch.ts` makes four wide reads of the FAC API for all 225 reports at once: `/general`, `/findings`, `/federal_awards` (only awards with findings) and `/findings_text`. Large reads are paged. Every response is cached under `data/raw/findings/` (not committed), and its URL and sha256 are recorded in `data/raw-manifests/findings.json`. A cached response is never requested again.
2. **Join.** FAC keeps one findings row per finding per award line, so one finding about a cluster can have thousands of rows. `join.ts` groups the rows into one finding per report and reference number. It reads the program names and Assistance Listing numbers from the awards, and agency names from the Assistance Listing prefix (`agencies.ts`). A flag counts when any of the finding's rows carries it. In 74 findings, the flags differed between award lines.
3. **Write.**
   - `run.ts` writes each place's file. Each audit includes the auditee, audit year, fiscal year, the auditor's certification date, FAC's acceptance date, links to the FAC summary page and PDF, the total federal spending the audit covered, and the counts.
   - Each finding includes its reference number, program and agency, type flags, prior reference numbers, the plain-English summary and a 300-character excerpt.
   - `run.ts` also writes `summary.json` and `data/sources/findings.json`.
   - All files are validated against `schema/findings.ts`, which also checks that each audit's counts equal its findings.

The excerpt is 300 characters of the official finding text, with whitespace collapsed, starting at the condition heading ("Condition: ...") where the text has one (2,916 of 3,234 findings). Until review round 2 it was the first 300 characters, which were mostly header fields: only 229 excerpts reached the word "condition" (R2-M8). Where there is no heading it starts at the beginning. It stops before any "Contact:" line, so no contact person is copied. The rest of the auditor's text is not kept in the repository. The full report is one link away.

**No private people or firms.** The summary and the excerpt never name a private person or a private firm (`pipeline/findings/redact.ts`, from the round-2 site review, I2). Firms with a legal-form suffix (LLC, Inc., LLP, PLLC, P.C., Ltd., Corp., "& Co."), consulting firms ("... Consulting", "... Consultants", "... Associates", including firms named after a person), a firm's short name given in parentheses and its later mentions, names after a title (Mr., Ms., Dr.) and the report's FAC contact names become "[a vendor]" or "[a person]" ("[vendor]" after "the"). Government bodies, federal programs, public corporations (such as the Mississippi Home Corporation) and nonprofit subrecipients are kept, and so is the audit firm when the auditor names itself ("BDO selected ..."). The excerpt is redacted before it is cut, so no name is half kept. Every redaction is listed in `pipeline/findings/redactions.json` by finding, rule, placeholder and the length and sha256 of the words removed (the words are on the FAC report). A scan of all 3,234 summaries and excerpts in December 2026 found 3: one summary ("the Jill Geiger Consulting team", Oklahoma 2023-101) and two excerpts (a consulting firm in Alaska 2025-071 and a contractor with its short name in Louisiana 2025-023). A first-name check over every summary and excerpt found no other person: its matches were places and public bodies ("West Virginia University", "Saint Paul College", "Austin Public Health", "Karen Society of Nebraska"). Tests check the patterns, that no shown text matches them, and that every placeholder shown is in the log.

## How the summaries are made

Each finding has a summary of at most 35 words taken from the auditor's own **condition statement**: what happened, in which program, and the amount if the auditor gave one. The first summaries were written by an AI model and grouped similar findings; an independent check found 16% of them wrong (see "How summaries are made and checked" below), so all 3,234 were replaced in December 2026 by the extractive method below. They are now chosen and trimmed by a script, not written by a model, and the schema marks them `summaryBy: "excerpt"`. Where the condition could not be summarized (93 findings), `summaryBy` is `"none"` and `summary` is null, and the site shows only "Read the auditor's text". The official report is always the receipt.

`pipeline/findings/condition.ts` does the work and `resummarize.ts` runs it over every finding:

1. **Find the condition.** The script finds the condition heading in its many forms ("Condition:", "Condition Found:", "Condition and Context", "Description of Condition", Colorado's "What problem did the audit work identify?", Virginia's header block). Where there is none, it uses the first statement after the header fields.
2. **Pick the statement.** It takes the condition's first sentence when that sentence says what went wrong. Otherwise it takes the first later sentence that does, preferring a list's introduction with its first item, then a "However, ..." sentence, then a negative or problem sentence, then a sample result ("3 of 40 ..."). It skips sentences that state the rule, the method, background, a cause, an effect, a clean result or a prior year's finding. A sentence from later in the condition must state the problem outright, and a present-tense one must state a gap in controls. A "However, some of these ..." sentence right after a list item qualifies that item and is never taken as the problem. A line that opens a parenthesis it doesn't close, or ends on a dash or a joining word, runs on into the next line and is not a heading.
3. **Rewrite lightly.** "We" becomes "auditors", aliases and citations in parentheses are dropped, and acronyms the auditor defined are spelled out when they fit, but not after a count ("4 DTSR’s" stays). Nothing is added except a program label ("TANF: ...") when the sentence does not name the program.
4. **Fit to 35 words.** Optional clauses go first ("During our testing, ..."), then parentheses, except one in the subject that names the programs; if it is still too long, the sentence is cut and ends with "…". A cut never drops a count or amount that limits the scope ("For 1 of 30 ...") and never stops before the problem is stated. 872 summaries carry the "…" mark.
5. **Fall back rather than guess.** When no sentence states the problem in a form that fits, the summary names the program and compliance requirement and says the condition could not be summarized reliably, pointing to the report (85 findings). Conditions given only as a table get a similar notice (8). Confidential findings (20) and findings reported in a separate report (7) say so.

Rules the summaries follow:

- **Only the auditor's words.** No causes or effects unless the auditor stated them as fact in the condition, and no judgmental words the auditor did not use.
- **Keep figures from the text.** Every number in a summary appears in the finding text; a test checks this.
- **No named individuals or private firms.** Sentences that name a person from the report's contact fields, or use a title such as "Mr." or "Dr.", are not used, and any private person or firm left in a summary is replaced by "[a person]" or "[a vendor]" (see "No private people or firms" above).

Tests in `tests/findings/` check that every summary is non-empty and at most 40 words, has at most two sentences, names no individual (against the auditee and auditor contact names when the FAC cache is present, and title patterns), uses no loaded words, uses "fail" only where the auditor did, and takes every number from the auditor's text. They also check that every finding has exactly one summary and that Montana carries its two-year note.

## How summaries are made and checked

**The method is extractive.** Each summary is cut from the auditor's own condition statement by `pipeline/findings/condition.ts` (run over every finding by `resummarize.ts`), at most 35 words, ending in "…" when it was shortened. The site labels it "From the auditor's description", adds "(shortened)" when it ends in "…", and links the auditor's text and the FAC report. No model writes or rewrites the words.

**Verification rounds.** Each round is a stratified random sample of findings, with a fixed seed, graded against the auditor's full text as accurate, minor (true but imprecise or awkward) or wrong.

- **Before (AI-written summaries, seed 20261212, 210 findings):** 34 wrong, 53 minor, 123 accurate. **16.2% wrong** (34 of 210), largely from grouping that copied a prior year's or a neighbouring finding's facts.
- **After (extractive method, 101 findings per round):** eight rounds, each followed by fixes to the method. Wrong counts were 6, 4, 4, 2, 3, 4, 2 and finally **0** (seed 20261220, with 9 minor and 92 accurate).
- **What 0 of 101 shows.** With no wrong summaries in 101, the true error rate could still be up to about 3% at 95% confidence (the rule of three: 3 / 101). It is a sample, not proof that no summary is wrong. The official report is always the record.
- **Review round 2 (independent, seed 4242, 30 findings drawn uniformly):** 2 wrong, 2 minor, 26 accurate. Wrong: Oklahoma 2024-051 showed the auditor's caveat for 10 of 17 households ("Some of these payments were supplemental payments ...") instead of the overpayments; Oklahoma 2023-047 lost its subject ("Charges to Federal awards (Title IA, Special Education IDEA ...)") because the line it started on was read as a heading and the parenthesis was then dropped. Minor: Boston 2024-010 ("4 the Department Time Summary Report’s", an acronym spelled out after a count) and Oregon 2024-030 (gives the initial 1 of 7, not the expanded test). 2 of 30 is not consistent with 0 of 101 (its 95% upper bound is about 21%).
- **Fixes and the same failure across all 3,234.** Three patterns were fixed in `condition.ts` (step 2 to 4 above), and every summary was rebuilt: 19 changed. 10 were acronyms spelled out after a count (as in Boston); 7 were sentences broken by a line read as a heading, or the parenthesis holding the subject (as in Oklahoma 2023-047; one, Oklahoma City 2024-003, now gets the "could not be summarized" notice instead of a fragment that began "City for the period ..."); 1 was a list item's caveat (Oklahoma 2024-051, which now gives the auditor's opening statement and first test); and 1 was the redaction above. Oregon 2024-030 is unchanged (true, but incomplete).
- **After the fixes (seed 20261212, 60 findings drawn uniformly, `verify.ts sample-uniform 20261212 after9 60`):** **0 wrong**, 4 minor, 56 accurate (`after9.json`). Minor: a footnote number left on a word ("deadline24"), a program label naming one of eight programs, a sentence starting "Instead," and a PDF list glyph. With 0 of 60 the 95% upper bound is about 5%. Across the three samples graded since the extractive method settled (101, 30 and 60 findings), 2 of 191 were wrong, both now fixed (95% upper bound about 3.3% for 2 of 191).

**Graded samples.** Every graded sample, with its seed, the findings drawn, the summary shown and the grade and note for each, is in `pipeline/findings/verification/` (`before.json` and `after1.json` to `after8.json`). `pipeline/findings/verify.ts` draws a new sample from the same method.

## Subrecipients

States and cities pass much of their federal money on to others: school districts, counties, nonprofits, colleges and tribes. Those **subrecipients** file single audits of their own when they spend enough federal money, and in each one FAC records, award by award, the **pass-through entity** the money came through. The Audits page shows, for every state, DC and city, by audit year: how many subrecipients filed single audits, how many reported findings, how many of those findings were material weaknesses, significant deficiencies or carried questioned costs, and the largest subrecipients with findings, each linked to its FAC report.

- **Files:** `data/subrecipients/<placeId>.json`, schema `schema/subrecipients.ts`, pipeline `pipeline/findings/subrecipients/`, sources `data/sources/findings-subrecipients.json`, review report `docs/findings-subrecipients-report.md`.
- **Years:** audit years 2025 and 2024 (`YEARS` in `fetch.ts`). Every 2025 report FAC returned covers a fiscal year that ended in 2025, so an audit year holds the subrecipients' fiscal years that ended in it. The latest year can still grow as late audits arrive.

### What it covers, and what it doesn't

- **Only subrecipients that met the single audit threshold:** $750,000 of federal spending in a year, $1,000,000 for fiscal years that began on or after October 1, 2024. Smaller subrecipients file no single audit and are not here.
- **Only federal pass-through money.** A single audit covers federal awards; state or city money given to the same organizations is outside it.
- **Only names that say whose money it was.** A subrecipient counts when one of its awards names the place, or one of its offices, as the pass-through entity, in a spelling the rules below accept. Names given only as initials ("MDE", "DHHS"), and names that put the state's name last ("Department of Education, State of Hawaii"), are not matched. Universities are never the state itself here: their pass-through money is the university's.
- **Left out on purpose:** each place's own single audits, and, for a state, its own agencies that file separate single audits (FAC entity type "state" in the same state), since they are the state government, not its subrecipients.
- **Findings** count once each (per report and reference number), and only in programs whose money came through the place: a finding counts when any of its award lines is an award passed through by the place. A flag counts when any of the finding's rows carries it.
- **The list of the largest** ranks subrecipients with findings by the total federal spending their audit covered (not the part that came through the place: FAC has no amount per pass-through). Other states' governments are counted but not listed, since one audit covers all of their federal spending, and so are auditees whose data FAC doesn't publish (some tribal governments) and any name that reads like a person's (two capitalized words and no word an organization uses; none so far). FAC's auditees are organizations: governments, nonprofits, colleges and tribes.
- **Counts are records, not scores.** Larger programs get audited more deeply, and auditors split findings differently.

### How the data is built

1. **Fetch** (`fetch.ts`). For each audit year, FAC's `/passthrough` table is read in four groups of name prefixes (each state's name and postal code; "State of ...", "Commonwealth of ..."; each city's name and "City of <name>"; the consolidated governments' names). The prefixes only keep the read inside the API's rate limit; which rows count is decided locally by the rules below. Then FAC's `/general` and `/findings` tables are read whole for the year. Pages run by report id (`report_id=gte.<id>`) because FAC answered offset pages with timeouts. Every page is cached under `data/raw/findings-subrecipients/` with its URL and sha256 in `data/raw-manifests/findings-subrecipients.json`. With the public DEMO_KEY (about ten requests an hour) a year takes about 25 requests; the run waits out the limit and FAC's busy answers (HTTP 429, 502-504) and resumes from the cache.
2. **Match** (`match.ts`). Each pass-through name is normalized, then matched exactly:
   - Normalization: accents, case, apostrophes and punctuation go; "&" is "and"; a few abbreviations are spelled out (dept, div, ofc, bd); a leading "the" goes; "State of X", "Commonwealth of X" and "X, State of, ..." become "X"; "City and County of X", "X, City of" and the consolidated governments' own names (Municipality of Anchorage; Metropolitan Government of Nashville and Davidson County; Louisville/Jefferson County Metro Government; City of New York) become "city of X"; "Government of the District of Columbia", "Washington DC" and a leading "DC" become "district of columbia"; "NYS" is "new york state"; any other leading two-letter postal code becomes the state's name.
   - A **state** matches when the name is the state's name, or the state's name followed by an office word (department, office, division, board, commission, bureau, cabinet, agency, administration, governor, secretary, attorney, executive, treasurer, comptroller, auditor, legislature, supreme, judicial; "state" between them is skipped: "Illinois State Board of Education"), or was filed as "State of X ..." whatever follows.
   - A **city** matches when the name is "city of X" or starts with it, or is X, or X followed by an office word, **and** the subrecipient is in the city's state (Portland, Charleston and Kansas City are two cities each, and many smaller cities share the big cities' names). So a city's out-of-state subrecipients are not counted; they are listed in the review report.
   - A name that began with a **postal code** counts only for a subrecipient in that state ("LA Department of ..." is Louisiana's only for a Louisiana auditee; it could be Los Angeles's).
   - **The alias file** `pipeline/findings/subrecipients/aliases.json` lists, by place, normalized names accepted although the rules don't accept them: mostly agencies whose office word comes last ("Texas Education Agency", "Kentucky Transportation Cabinet", "Minnesota Housing Finance Agency"). Each was checked by hand on December 17, 2026, from every unmatched name filed for four or more subrecipient reports in audit year 2025 (219 accepted); names that appear only in other years, or for fewer reports, are listed in the review report and not yet reviewed. Left out on purpose: universities and university systems, hospitals, nonprofits and associations (a "family health council" is a nonprofit), and public corporations and authorities that are legal entities of their own (housing finance corporations, Virginia Housing). Aliases keep the postal-code and city-state limits.
   - Nothing is matched by similarity. Every name that starts like a place's (its name, or "city of" and its name) and is neither matched nor aliased is listed in `docs/findings-subrecipients-report.md` with its count of reports (names filed for fewer than three reports are counted, not listed). In audit year 2025, 226,898 pass-through rows matched by the rules and 23,441 through the alias file; in 2024, 276,886 and 27,428. Audit year 2024 has more subrecipients than 2025 for most places (Minnesota: 688 against 594) because 2025's late audits are still arriving.
3. **Aggregate** (`aggregate.ts`) and **write** (`run.ts`): per place and year, subrecipients by UEI, their findings on the place's awards, the ten largest with findings, and the pass-through names the place's offices filed under (up to 40, with their own counts). Every file is validated against `schema/subrecipients.ts`, which checks that the counts agree with each other and with the list.

### Agency pages

A pass-through name joins an agency page when its key under the agency crosswalk's normalization (`pipeline/agencies/normalize.ts`) equals one of the agency's keys, the same exact rule the agency pages use for the phrases in finding texts; a key two agencies share joins neither (`site/pages/findings-depth-data.ts`). The agency page then shows the subrecipients whose audits name it as the source, by year.

### Spot checks

FAC's search page (app.fac.gov) is closed to programs by its robots.txt and has no pass-through filter, so the counts were checked against an independent read of the same data through the API (`pipeline/findings/subrecipients/spotcheck.ts`): every pass-through row of the year whose name contains the state's name *anywhere*, or starts with its postal code alone or after "State of". Each report that read finds is sorted into counted or the reason it isn't, and the counted subrecipients must equal the file's count.

| State, audit year 2025 | Reports naming the state anywhere | Counted | Name doesn't begin with the state's name | Begins with it but isn't one of its offices | Postal code, auditee in another state | The state's own agencies | Subrecipients counted / in the file |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Vermont | 357 | 246 | 97 | 11 | 2 | 1 | 244 / 244 |
| Wyoming | 237 | 167 | 47 | 19 | 1 | 3 | 167 / 167 |

Checked December 17, 2026. The names that don't begin with the state's name are almost all its university ("University of Vermont", 56 reports, and spellings of it; "University of Wyoming", 27, and spellings), then towns and counties that add the state to their own name ("Town of Lyndon, Vermont", "Campbell County, Wyoming", "City of Wyoming, Michigan"). The two counts were equal for both states. Vermont's 246 counted reports are 244 subrecipients because some filed more than one report for the year.

## State auditor reports

Each state also has its own auditor: a legislative auditor, an elected state auditor or a comptroller, whose reports go well beyond federal money (program evaluations, special reviews, state-law compliance). Where the office's report list can be read by a program, the Audits page shows its latest reports: title, date, the agencies audited where the list names them, and a link.

- **Files:** `data/auditor-reports/<fips>.json`, schema `schema/auditor-reports.ts`, pipeline `pipeline/auditor-reports/` (readers in `readers.ts`, the triage table in `offices.ts`), sources `data/sources/auditor-reports.json`, raw files `data/raw/auditor-reports/`.
- **Rule:** a list is read only if it is a JSON feed, a sitemap or a plain HTML list that robots.txt allows, on a site whose terms allow it. No forms, no searches, no logins. Requests are at least two seconds apart.
- **Built (4):**
  - **California State Auditor:** its WordPress REST API (`/wp-json/wp/v2/posts`), posts of audit type "Report" (the agencies' responses, type "Recommendation", are left out), with its own agency tags. The site says its information is in the public domain.
  - **Office of the District of Columbia Auditor:** its WordPress REST API (`/wp-json/wp/v2/report`), reports since 2022. The list tags topics, not one audited agency, so no agency is given. The site marks its content "all rights reserved"; the index holds titles, dates and links only.
  - **Minnesota Office of the Legislative Auditor:** three plain HTML lists: financial audits by year (`/fad/fdrt<year>.htm`, found from `/fad/fadchrono.htm`), program evaluations (`/ped/stud-chr.htm`) and special reviews (`/sreview/creviews.htm`, which gives the year only), since 2022. An agency is given where the title names it ("Department of Human Services: ..."). The office's website policy encourages linking with the source identified.
  - **Texas State Auditor's Office:** the "Recent Reports" list on its home page (the full list is a search). The office's policy says its reports are not copyrighted.
- **Not built (47):** each state's reason is in `pipeline/auditor-reports/offices.ts` and in the `auditor_reports` item of `data/inventory/<fips>.json`. In short: six sites refuse us (robots.txt rules for Claude's agents in Alaska and Vermont; the reports' folder disallowed in Iowa; a bot challenge or block in Kansas, Maine and Mississippi; see `data/gaps.json`, dataset `auditor_reports`, which the Audits page shows); four could not be reached from our network on December 17, 2026 (New Hampshire, Ohio, Oklahoma, Wisconsin); Hawaii's list is a readable JSON API but its terms of use appear only in a browser, so it is held; Georgia, Louisiana, Pennsylvania and South Carolina have sitemaps that list report pages without titles or dates; Nevada's plain HTML list (allowed by robots.txt, read December 17, 2026) gives titles, report numbers and links but no dates, only each report's two-year heading, so it isn't built (dating each report would mean reading its PDF, about 14 MB each, and the index reads lists only); the rest were triaged only as far as their home pages. The six refusals each have a reader-facing entry in `data/gaps.json`; every other state's Audits page links to the office's own site.
- **Agency pages:** a report joins an agency page when one of the agencies its list names has the agency's key under the crosswalk's normalization, as for pass-through names above.

To rebuild: `NODE_USE_ENV_PROXY=1 npx tsx pipeline/auditor-reports/run.ts` (add `--offline` to rebuild from the cache), then `npx tsx pipeline/auditor-reports/record.ts` to rewrite the inventory items and gap entries from `offices.ts`.

## Refreshing

The pipeline is run with:

```
NODE_USE_ENV_PROXY=1 npx tsx pipeline/findings/run.ts
```

It uses the cache when the request URLs are unchanged. When new audits are added, the request URLs change and four new reads are made; the public DEMO_KEY allows about 10 requests an hour.

The subrecipients refresh with `NODE_USE_ENV_PROXY=1 npx tsx pipeline/findings/subrecipients/run.ts` (move `YEARS` in `fetch.ts` when a new audit year fills in), then `npx tsx pipeline/findings/subrecipients/spotcheck.ts` and the table above; review new names in `docs/findings-subrecipients-report.md` and add any agency of the place to `aliases.json`. With a `FAC_API_KEY` the reads take minutes; with the DEMO_KEY, hours.

To summarize new findings, run `npx tsx pipeline/findings/resummarize.ts` (it rewrites `summaries.json` for every finding from the cached text), then rerun `run.ts`. Add `--dump <file>` to get a TSV of each summary with the sentence tier it came from, for review. To re-check accuracy, draw a new sample with `pipeline/findings/verify.ts` and grade it as described in "How summaries are made and checked" above; keep the graded file in `pipeline/findings/verification/`.
