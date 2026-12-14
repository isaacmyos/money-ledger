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
Write pipeline/checkbooks/<code>/ and data/checkbooks/<placeId>/, where <code> is the state's postal code lowercased or the city's slug.
- Cover as many fiscal years as published (2015+ preferred).
- Map categories to the shared set.
- Apply the privacy rules: individuals are aggregated and never named, with a redaction log.
- Add receipts, reconciliation tests and the arithmetic checks the recipe requires.
- Stream large files; never load multi-GB files into memory. The workspace has 2 CPU cores, so be frugal.

## Licenses
Record the data's license or terms in data/sources/checkbooks-<code>.json `terms`. If the publisher attaches a license (ODbL, CC-BY and so on), add a row with the attribution to data/checkbooks/LICENSES.md, committed by path. Give tests that read large raw files a 60-second timeout.

## Rules
- Other workers commit in this repo at the same time. Touch only pipeline/checkbooks/<code>/, data/checkbooks/<placeId>/, data/raw/checkbooks/<placeId>/ (gitignored), data/raw-manifests/checkbooks-<code>.json, data/sources/checkbooks-<code>.json and tests/checkbooks/<code>*.
- If the shared lib needs a change, don't edit it. Write the request to docs/checkbooks-requests.md.
- Commit ONLY your files, by naming them in the commit command: `git commit -m "..." -- <your paths>`. That commits just those paths even if other agents staged files. Never run `git add -A`, `git commit -a` or a bare `git commit`. Messages end with:
  Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
  Claude-Session: https://claude.ai/code/session_018yzVKNgR46c9rLAaHVn5GN
- Don't push.
- Use the Write and Edit tools for files; if a tool refuses, report it rather than working around it.
- Never use WebFetch or WebSearch.
- `npx vitest run tests/checkbooks` must pass.

## Final message (under 100 words)
Years covered, the route used, the reconciliation result against Census and the ACFR, the redaction count, and any problems.
