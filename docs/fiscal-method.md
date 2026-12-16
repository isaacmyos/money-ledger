# Fiscal condition: General Fund and rainy-day fund balances

Gap 5 of `docs/parity-mn.md`. The Minnesota site shows the General Fund balance, the budget reserve against its target and the balance sheet, copied by hand from Minnesota Management and Budget's PDFs. This page records the search for a national source that would give every state the same two figures, by fiscal year:

- the General Fund balance;
- the rainy-day (budget stabilization) fund balance;
- each as a share of General Fund spending.

**Result (December 16, 2026): no usable national source. Nothing was built.** Each state's Sources tab says why (`data/gaps.json`, dataset `fiscal`), with a link to the state's own audited annual financial report, and Ask's `why_missing` tool gives the same reason (`dataset: "fiscal_condition"`). No balance is shown anywhere, and no state shows zero.

## The sources triaged

Each was checked with the honest User-Agent (`pipeline/lib/useragent.ts`): robots.txt first, then the terms, before any data file was requested. No data file was downloaded from any of them.

| Source | What it has | robots.txt | Terms | Verdict |
| --- | --- | --- | --- | --- |
| **NASBO, Fiscal Survey of States** (spring and fall; tables and spreadsheets) | General Fund beginning and ending balances, the budget stabilization fund, and both as a share of General Fund spending, for 50 states, by fiscal year. The standard source | `www.nasbo.org/robots.txt` allows `/HigherLogic/System/DownloadDocument.ashx` (document downloads) and disallows `/HigherLogic/` otherwise; it names no AI user agents | `www.nasbo.org/terms-conditions`: "By accessing this website, we assume you accept these terms and conditions in full." The site's material may be viewed or printed "for your own personal use". "Use of NASBO's historical data sets requires agreement to a separate Terms of Use" (the State Expenditure Report download page) | **Held.** The terms bind by use (acceptance assumed on access), allow personal use only, which rules out republishing the figures, and put the historical data behind a separate agreement. Fetching stopped at the terms page |
| **Pew Charitable Trusts**, rainy-day fund data (Fiscal 50) | Rainy-day fund balances and days of spending they would cover, by state | `www.pew.org/robots.txt` (pewtrusts.org redirects there): `Crawl-delay: 2`, disallows `/search`, `/api/*` and a few paths; names no AI user agents | Not reachable: every page, the home page included, answers with a Cloudflare "Just a moment..." managed challenge (HTTP 403) | **Held.** A bot block means blocked (`docs/operations.md`). It is also a compilation, not a primary source |
| **Census Bureau, Annual Survey of State Government Finances** (already read by `pipeline/census`, `data/raw/census/`) | Cash and security holdings at the end of the fiscal year, grouped by purpose (insurance trusts, offsets to debt, bond funds and all other); the pipeline sets these stock items aside (`NON_FLOW_ITEMS` in `pipeline/census/mapping.ts`) and shows none of them | Already in use | Public domain | **Not the measure.** Census's methodology (`data/raw/census/docs/18_methodology.pdf`, "Cash and Securities") defines holdings as "cash on hand, demand or time deposits, savings accounts, government and private securities" of "all accounting funds of a government other than intragovernmental service, agency, and private trust funds". They are assets only, with no liabilities, so they are not a fund balance, and no item separates the General Fund or the budget stabilization fund from the state's other funds. Showing the "other" holdings as a General Fund balance would mislabel them |

No other official source publishes every state's General Fund and stabilization fund balances in one file. The primary record is each state's audited annual comprehensive financial report (ACFR): the governmental funds balance sheet gives the General Fund's fund balance, and most states report the stabilization fund there (as a committed or restricted part of the General Fund) or as a fund of its own. The ACFR links are already collected for transparency criterion 8 (`data/transparency/<fips>.json`), and each state's `fiscal` gap entry links its own.

## What would unblock it

In order of effort:

1. **NASBO permission.** A written permission from NASBO to republish the Fiscal Survey's balance tables (with attribution, noncommercial) would make this an S–M job: one national pipeline, 50 states, the survey's own definitions. It is the owner's call to ask; agents don't contact publishers.
2. **ACFR extraction** (the planned "fresher data from annual reports" framework in `docs/PROJECT.md`): read the General Fund fund balance, its committed and restricted parts and the stabilization fund from each state's ACFR, with arithmetic checks against the statement totals. L, state by state; Minnesota first, where the original site's FY2025 figures are the answer key.

## If it is built

The layer this gap planned, for whoever builds it from a usable source:

- `schema/fiscal.ts` and `data/fiscal/<state fips>.json`: by fiscal year, the General Fund balance, the stabilization fund balance and General Fund spending, each an `Amount` (a year or a state the source leaves out is `not_reported`, never 0), with the source's own definitions quoted in the file and a receipt per figure.
- Shares are computed at display, from figures of the same fiscal year only.
- A "Fiscal condition" card on the state's Debt tab, or its own tab, and a ranking on `/compare/` only if it fits without clutter.
- Ask: extend `get_finances`, or a `get_fiscal_condition` tool reading the same file; `why_missing` then reports only the states the source leaves out.
- Remove the `fiscal` entries from `data/gaps.json` for every state the layer covers.

## Rechecking each year

The terms and the block can change. Once a year (`docs/REFRESH.md`), reread NASBO's terms page and Pew's robots.txt and home page with the honest User-Agent, and update this page and the `checked` dates of the `fiscal` entries in `data/gaps.json`.
