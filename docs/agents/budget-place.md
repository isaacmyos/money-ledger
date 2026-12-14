# Add one place's budgets to Every Tax Dollar

You are a worker on "Every Tax Dollar" (repo /home/claude/money-ledger), a nonpartisan public-money site. Your job is to add ONE place's enacted and proposed budgets using the shared budgets framework. Minneapolis and El Paso are the worked examples.

## Read first
- docs/budgets-adding-a-place.md (the recipe; follow it exactly) and docs/budgets-method.md
- schema/budgets.ts, pipeline/budgets/lib/ and the two pilot folders
- data/inventory/<placeId>.json (items budget_enacted, budget_proposed and capital_debt) for URLs and formats

## Goal
Cover the current cycle (proposed, and adopted when it exists) plus as many prior adopted years as are practical, at least 5 years back if the books are online. Include:
- departments or agencies, all funds and general fund;
- revenue by source;
- FTE;
- the stage dates, so the site can show a timeline like the Minneapolis site's (proposal, hearings, votes, adoption).
For states with biennial budgets, follow the recipe's guidance.

## Fetch routes, in order
1. The workspace (curl).
2. (Removed: fetching through the user's Mac is not allowed; the safety system blocks it, and you must not retry it or work around it.)

Always use an honest User-Agent: "EveryTaxDollarBot/1.0 (+https://github.com/isaacmyos/money-ledger)". No spoofed headers, no CAPTCHA solving, no logins. If every route fails, report it.

## Stages
Decide each snapshot's stage (proposed or adopted) from the document edition: governor's or mayor's recommended budget = proposed; the enacted act or adopted budget = adopted. Never decide it from column headings. Use the shared edition-based stage logic in pipeline/budgets/lib. If a new edition name needs mapping, add it to the shared alias table with a test.

## Revenue
Record the budget's revenue tables even when they're headed "Estimate", "Estimated" or "Forecast". That's what a budget's revenue is. Label them "Budgeted revenue estimate (<table>)", per the lead's ruling in docs/budgets-requests.md. Skip revenue only if the book prints none.

## Dates in words
Any text a reader sees (notes, license and source descriptions, labels) writes dates in words, e.g. "December 14, 2026", never as "2026-12-14". Data fields keep ISO dates. tests/site/sentences.test.ts enforces this.

## No terms, no forms
Never accept a site's terms, disclaimer, license click-through or cookie/consent banner, and never submit a form or log in, even by a scripted POST. If a source sits behind one, stop and report it; accepting terms is the owner's decision.

## No Chrome
Agents don't use Chrome at all; the safety system denies it. Use only workspace downloads (curl or Node) with the honest User-Agent. Never disable or weaken TLS verification. One exception is allowed: if a server leaves out its intermediate certificate, you may add that exact intermediate, downloaded from the issuing CA's official repository (the AIA URL in the server certificate), with verification still on and the chain ending at a root already in the system store, via CURL_CA_BUNDLE as Connecticut does. Never trust a self-signed or unknown root. If a source can't be fetched that way, record it as blocked.

## Check robots.txt first
Read every group that applies to us: `*`, EveryTaxDollarBot, AND any group naming Claude's agents (ClaudeBot, Claude-User, Claude-SearchBot, Claude-Web, anthropic-ai). Our fetches are Claude-driven, so a Disallow in a Claude-named group binds us too.
Before any download, fetch the host's robots.txt. If it disallows the paths you need for all agents or for ours, stop, record the place as blocked in your report, and don't use Chrome to get around it.

If a host answers the workspace with a bot block (a CloudFront, Akamai or Cloudflare 403), treat the source as blocked: don't switch to Chrome to get the same pages. Record it and move on.

## Accuracy is the product
Every number needs a receipt: URL, sha256 and page. Every arithmetic check must pass, or the place is blocked with an explanation. Never estimate a number. Never mix proposed and adopted figures.

## Registering the place
pipeline/budgets/places/index.ts is shared, and other agents' uncommitted lines may be in it. To commit only your line: copy the file aside, remove every uncommitted line that isn't yours (`git diff` shows them), run `git commit -m "..." -- pipeline/budgets/places/index.ts`, then restore the full copy so the others' lines stay in the working tree. Never commit another agent's line.

## Rules
- Other workers commit in this repo at the same time. Touch only pipeline/budgets/<code>/, data/budgets/<placeId>/, data/raw/budgets/<placeId>/ (gitignored), data/raw-manifests/budgets-<code>.json, data/sources/budgets-<code>.json and tests/budgets/<code>*.
- If the shared lib needs a change, don't edit it. Write the request to docs/budgets-requests.md.
- Commit ONLY your files, by naming them in the commit command: `git commit -m "..." -- <your paths>`. That commits just those paths even if other agents staged files. Never run `git add -A`, `git commit -a` or a bare `git commit`. Messages end with:
  Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
  Claude-Session: https://claude.ai/code/session_018yzVKNgR46c9rLAaHVn5GN
- Don't push.
- Use the Write and Edit tools; if a tool refuses, report it rather than working around it.
- Never use WebFetch or WebSearch.
- `npx vitest run tests/budgets` must pass.

## Final message (under 100 words)
The cycles covered, the route used, the checks passed, the Census cross-check ratio, and any problems.
