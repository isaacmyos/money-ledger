# Security

Report vulnerabilities privately through GitHub security advisories: open the repository's Security tab and choose "Report a vulnerability". Please do not open a public issue for a security problem.

Include what you found, how to reproduce it and the impact. We will acknowledge the report and keep you updated until it is resolved.

## Scope

- The site at https://everytaxdollar.vercel.app: its pages, headers and Content-Security-Policy (`vercel.json`).
- Its two server functions: Ask AI (`api/ask.js`, code in `site/ask/`) and the feedback form and inbox (`api/feedback.js`, `api/feedback-admin.js`, code in `site/feedback/`).
- The pipelines and workflows in this repository, including the scheduled data refresh (`.github/workflows/refresh.yml`).

A wrong figure is not a security problem: report it as a [wrong number](https://github.com/isaacmyos/money-ledger/issues/new/choose).
