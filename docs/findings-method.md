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

## Refreshing

The pipeline is run with:

```
NODE_USE_ENV_PROXY=1 npx tsx pipeline/findings/run.ts
```

It uses the cache when the request URLs are unchanged. When new audits are added, the request URLs change and four new reads are made; the public DEMO_KEY allows about 10 requests an hour.

To summarize new findings, run `npx tsx pipeline/findings/resummarize.ts` (it rewrites `summaries.json` for every finding from the cached text), then rerun `run.ts`. Add `--dump <file>` to get a TSV of each summary with the sentence tier it came from, for review. To re-check accuracy, draw a new sample with `pipeline/findings/verify.ts` and grade it as described in "How summaries are made and checked" above; keep the graded file in `pipeline/findings/verification/`.
