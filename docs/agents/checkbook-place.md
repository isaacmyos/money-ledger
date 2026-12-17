# Add one place's checkbook to Every Tax Dollar

You are a worker on "Every Tax Dollar" (repo /home/claude/money-ledger), a nonpartisan public-money site. Your job is to add ONE place's checkbook (payment-level spending) using the shared framework. Minnesota and Connecticut are the worked examples.

## Read first
- docs/checkbooks-adding-a-state.md (the recipe; follow it exactly) and docs/checkbooks-method.md
- schema/checkbook.ts, pipeline/checkbooks/lib/, pipeline/checkbooks/ct/ and pipeline/checkbooks/mn/
- data/inventory/<placeId>.json (item "checkbook": URLs, formats, dataset IDs) and data/transparency/<fips>.json for states (criteria 1–4 evidence URLs)

## Fetch routes, in order
1. The workspace (Bash: curl, or Node with NODE_USE_ENV_PROXY=1).
2. (Removed: fetching through the user's Mac is not allowed; the safety system blocks it, and you must not retry it or work around it.)

Always use an honest User-Agent: "EveryTaxDollarBot/1.0 (+https://github.com/isaacmyos/money-ledger)". Never spoof headers (no fake Referer or cookies), never solve CAPTCHAs, never log in. If a source refuses all three routes, stop and report it.

## Dates in words
Any text a reader sees (notes, license and source descriptions, labels) writes dates in words, e.g. "December 14, 2026", never as "2026-12-14". Data fields keep ISO dates. tests/site/sentences.test.ts enforces this.

## No terms, no forms
Never accept a site's terms, disclaimer, license click-through or cookie/consent banner, and never submit a form or log in, even by a scripted POST. If a source sits behind one, stop and report it; accepting terms is the owner's decision.

## No Chrome
Agents don't use Chrome at all; the safety system denies it. Use only workspace downloads (curl or Node) with the honest User-Agent. Never disable or weaken TLS verification. One exception is allowed: if a server leaves out its intermediate certificate, you may add that exact intermediate, downloaded from the issuing CA's official repository (the AIA URL in the server certificate), with verification still on and the chain ending at a root already in the system store, via CURL_CA_BUNDLE as Connecticut does. Never trust a self-signed or unknown root. If a source can't be fetched that way, record it as blocked.

## Terms that bind by use
If a portal's terms say that using, downloading or machine-reading the data counts as accepting them, and they put obligations on the user (indemnity, venue, warranty waivers aimed at the user), stop and report: that is the owner's decision (Sacramento ruling).

## One scope per year
Publish a year only if the source lists the same kinds of payments, with the same thresholds, all year. A year whose scope changes partway (a threshold added or lifted, a payment type starting mid-year) ranks payees wrongly: leave it out and say why (Charleston SC ruling). Likewise hold back years whose totals jump on rows the publisher doesn't explain until an outside figure can check them (Nevada ruling).

## Check robots.txt first
Read every group that applies to us: `*`, EveryTaxDollarBot, AND any group naming Claude's agents (ClaudeBot, Claude-User, Claude-SearchBot, Claude-Web, anthropic-ai). Our fetches are Claude-driven, so a Disallow in a Claude-named group binds us too.
Before any download, fetch the host's robots.txt. If it disallows the paths you need for all agents or for ours, stop, record the place as blocked in your report, and don't use Chrome to get around it. Same if the only route is a one-search-at-a-time export, a login, or a backend the safety system denies.

If a host answers the workspace with a bot block (a CloudFront, Akamai or Cloudflare 403), treat the source as blocked: don't switch to Chrome to get the same pages. Record it and move on.

## Build
Write pipeline/checkbooks/<folder>/ and data/checkbooks/<placeId>.json, where <folder> is the place's slug with "/" as "-": the state's postal code lowercased ("mn"), or the state's and the city's ("ca-san-francisco"). tests/refresh/registry.test.ts fails on any other name.
- Cover as many fiscal years as published (2015+ preferred).
- Map categories to the shared set.
- Apply the privacy rules: individuals are aggregated and never named, with a redaction log.
- Add receipts, reconciliation tests and the arithmetic checks the recipe requires.
- Stream large files; never load multi-GB files into memory. The workspace has 2 CPU cores, so be frugal.

## Outputs
A run writes, for its place:
- `data/checkbooks/<placeId>.json` (schema/checkbook.ts): totals, agencies, categories, months and the 100 largest payees a year, with the redaction log and reconciliation.
- `data/checkbooks/payees/<placeId>.json` (schema/checkbook-payees.ts), the **payee ledger**: every organization paid, with an amount for each year, and who each agency paid (agency × payee) for the latest three years that have it. `writeOutputs` builds it from the years `assembleYear` collected, so you write no code for it beyond the agency labels below. Prettier skips this folder; the file is one payee to a line.

### The payee ledger
- **Every payee.** `buildPayees` lists every verified organization in the ledger, not only the top rows. The privacy rules are the checkbook's, unchanged: people are only ever in the one "Payments to individuals (names not shown)" line (per year, and per agency list), and names without positive evidence of an organization are held back as one "Names not confirmed as organizations" line. A name withheld as a person in any year is held in every year.
- **Agency × payee.** Give each payee input the agency label it was paid by (`agency`, the same raw label you pass to `assembleYear`'s agencies), or pass the agency rows as `buildPayees`' sixth argument when the source publishes them apart from the payee totals (Minnesota). Without either, the ledger has every payee but no agency filter or "who each agency paid" section. Sum payee inputs by (payee, agency) while you stream; don't keep raw rows.
- **Size.** The ledger may weigh `PAYEE_LEDGER_MAX_BYTES` (3 MB). Past it, the run first keeps agency × payee for the latest year only, then raises the listing threshold through `THRESHOLD_STEPS` ($0, then $1,000, $5,000 and so on, in a payee's largest year) and says so in `threshold.reason`; smaller payees become one line a year. A source with its own threshold passes `sourceThreshold` to `writeOutputs` (Minnesota: $5,000).
- **Recompute from cache.** The ledger reads only what the run already summed, so `npx tsx pipeline/checkbooks/<folder>/run.ts --offline` rebuilds it. If the cache lacks agency × payee, add a query for the latest three years only (`AGENCY_PAYEE_YEARS`), as Connecticut's `agencyPayees` does, and follow the fetch rules above.
- **Checks.** tests/checkbooks/ledger.test.ts holds every ledger to its checkbook file (same totals and lines, top payees to the dollar), to the size budget, and to "no name reads as a person's".

### Pages and budget
The Payees tab (`/<place>/agencies/`) links to pages built from the ledger (site/pages/payees.ts):
- `/<place>/agencies/payees/`: the table of every payee. The page draws the 200 largest, so it works without JavaScript; /payees.js loads the rest on demand from `payees/data/index.json`, `p<k>.json` (5,000 payees a chunk, by column: names one to a line, a kind letter each, and each year's amounts in whole dollars) and `a/<agency id>.json`, with search, sort and filters by year and agency. Who each agency paid is a section of this page: the agency filter, and a list of the 25 agencies that paid the most, each linking to the filtered table (`?agency=<id>`). There are no agency pages.
- `/<place>/agencies/payee/<slug>/`: the 25 largest payees by their total over every year: years, and which agencies paid them.

Budget (`PAYEE_BUDGET`; every deploy stores the whole site, under the host's storage cap):
- **Per place:** 60 HTML files or fewer under the Payees tab (besides the tab itself), and 5 MB or less for the payee layer in dist/: those pages, the table's JSON and Ask AI's payee file.
- **Whole site:** the payee layer adds 150 MB or less in total.

tests/site/payees.test.ts checks every place with a ledger and prints the total and the largest place. Ask AI's `search_payees` and `agency_payees` read a compact copy (dist/_ask/payees/<id>.json: each payee's latest-year amount and total, and each agency's 10 largest payees).

## Licenses
Record the data's license or terms in data/sources/checkbooks/<placeId>.json `terms`. If the publisher attaches a license (ODbL, CC-BY and so on), add a row with the attribution to data/checkbooks/LICENSES.md, committed by path. Give tests that read large raw files a 60-second timeout.

## Rules
- Other workers commit in this repo at the same time. Touch only pipeline/checkbooks/<folder>/, data/checkbooks/<placeId>.json, data/checkbooks/payees/<placeId>.json, data/raw/checkbooks/<placeId>/ (gitignored), data/raw-manifests/checkbooks/<placeId>.json, data/sources/checkbooks/<placeId>.json and tests/checkbooks/<folder>*.
- If the shared lib needs a change, don't edit it. Write the request to docs/checkbooks-requests.md.
- Commit ONLY your files, by naming them in the commit command: `git commit -m "..." -- <your paths>`. That commits just those paths even if other agents staged files. Never run `git add -A`, `git commit -a` or a bare `git commit`. Messages end with:
  Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
  Claude-Session: https://claude.ai/code/session_018yzVKNgR46c9rLAaHVn5GN
- Don't push.
- Use the Write and Edit tools for files; if a tool refuses, report it rather than working around it.
- Never use WebFetch or WebSearch.
- `npx vitest run tests/checkbooks` must pass.

## Final message (under 100 words)
Years covered, the route used, the reconciliation result against Census and the ACFR, the redaction count, the payee ledger (payees, threshold, agency × payee years), and any problems.
