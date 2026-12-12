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
- **Mixed years.** "Audit year" is FAC's label. Fiscal years end on different dates: June 30 for most states, September 30 for some, and various dates for cities. Montana audits two fiscal years at once, so each of its audits covers 24 months and more findings.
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

The excerpt is the first 300 characters of the official finding text, with whitespace collapsed. It stops before any "Contact:" line, so no contact person is copied. The rest of the auditor's text is not kept in the repository. The full report is one link away.

## How the summaries are made

Each finding has a summary of one or two sentences and at most 40 words. The summaries were written by an AI model (Claude) from the official finding text and are marked `summaryBy: "ai"`. The site labels them as AI-written plain-English summaries, and the official report is always the receipt.

The work was done in bulk, with a script handling the extraction (`batches.ts` and `extract.ts`):

1. **Extract.** The script takes each finding's title, when the auditor gave one, and the first sentence of its "Condition" section that states an observation. If there is no Condition section, it takes the first prose paragraph.
2. **Group.** Findings in the same place with the same programs and compliance requirements, and with nearly identical wording, are grouped. This mostly pairs a repeat finding with the prior-year finding it cites. The 3,234 findings formed 2,824 groups.
3. **Summarize.** The model wrote one summary per group from these compact lines, in batches of 150. Where the extracted line did not say what happened, it read a longer part of the text.
4. **Import.** The summaries are stored in `pipeline/findings/summaries.json`, keyed by report and reference number. The build fails if any finding lacks one.

Rules the summaries follow:

- **Say what the auditor said happened, and in which program.** Most begin "Auditors found…".
- **Use neutral words.** No adjectives such as "failed" unless the auditor used them, no speculation about causes or intent, and no named individuals.
- **Keep figures from the text.** Numbers such as "3 of 60 cases" or dollar amounts are copied from the finding text.
- **Generic summaries.** For 43 findings the extracted text did not state the condition clearly. Their summary names the program and requirement and says "the full report gives the details".
- **Confidential findings.** Where the auditor withheld details as confidential (some Maine findings), the summary says so.

Tests in `tests/findings/` check the word and sentence limits and a list of loaded words. They also check that every finding has exactly one summary.

## Refreshing

The pipeline is run with:

```
NODE_USE_ENV_PROXY=1 npx tsx pipeline/findings/run.ts
```

It uses the cache when the request URLs are unchanged. When new audits are added, the request URLs change and four new reads are made; the public DEMO_KEY allows about 10 requests an hour.

To summarize only the new findings:

1. Run `npx tsx pipeline/findings/batches.ts write`. It queues only findings that have no summary.
2. Write their summaries into `/tmp/findings-work/out/`.
3. Run `npx tsx pipeline/findings/batches.ts import`.
4. Rerun `run.ts`.
