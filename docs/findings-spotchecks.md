# What auditors found: spot-checks

Checked on 2026-12-12 with `pipeline/findings/spotcheck.ts`. It checks five places' latest single audits against two fresh reads of the FAC API (api.fac.gov), each narrower than the pipeline's own reads:

- **`/findings` for just these five reports.** It is cached as `data/raw/findings/spotcheck-findings.json`. The script groups the award-level rows into findings and counts the flags.
- **`/general` for just these five reports.** It is cached as `data/raw/findings/spotcheck-general.json` and gives the total federal expenditure each audit covered.

Both reads have their sha256 in `data/raw-manifests/findings.json`. FAC's web pages (app.fac.gov) are not read: its robots.txt disallows all crawling, so they appear here only as links for readers.

The places are two states, Minnesota and Illinois, and three cities, Baltimore, New York City and Minneapolis. Illinois has one of the largest finding counts.

| Place | Audit | Findings (ours / API) | Material weaknesses (ours / API) | Significant deficiencies (ours / API) | Repeat (ours / API) | Questioned costs (ours / API) | Federal spending (ours / API) | Match |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Minnesota | [2025](https://app.fac.gov/dissemination/summary/2025-06-GSAFAC-0000408110) | 25 / 25 | 13 / 13 | 12 / 12 | 13 / 13 | yes / yes | $20,815,212,884 / $20,815,212,884 | yes |
| Illinois | [2025](https://app.fac.gov/dissemination/summary/2025-06-GSAFAC-0000432778) | 51 / 51 | 48 / 48 | 3 / 3 | 32 / 32 | yes / yes | $39,962,596,657 / $39,962,596,657 | yes |
| Baltimore | [2025](https://app.fac.gov/dissemination/summary/2025-06-GSAFAC-0000400439) | 13 / 13 | 5 / 5 | 8 / 8 | 7 / 7 | no / no | $458,796,973 / $458,796,973 | yes |
| New York City | [2025](https://app.fac.gov/dissemination/summary/2025-06-GSAFAC-0000412698) | 6 / 6 | 3 / 3 | 2 / 2 | 2 / 2 | yes / yes | $27,608,846,000 / $27,608,846,000 | yes |
| Minneapolis | [2025](https://app.fac.gov/dissemination/summary/2025-12-GSAFAC-0000419854) | 2 / 2 | 0 / 0 | 2 / 2 | 0 / 0 | no / no | $59,932,052 / $59,932,052 | yes |

All five match on every measure:

- the number of findings;
- material weaknesses;
- significant deficiencies;
- repeat findings;
- whether there are questioned costs;
- total federal spending covered.

## Summary checks

Six summaries for these places were read against the full official finding text.

| Finding | Result |
| --- | --- |
| Minneapolis 2025-002 | Accurate. One of six subaward amounts reported in SAM.gov did not match the agreements. |
| Minneapolis 2025-003 | Accurate. Errors in both quarterly cash-on-hand reports tested. |
| Baltimore 2025-008 | Accurate. The agency did not keep support for its federal financial reports. |
| Minnesota 2025-003 | Accurate but general. Exceptions among 60 expenditure lines tested. |
| Minnesota 2025-002 | Corrected. The first summary mentioned only the missing documentation of the review. It now also says that $129,884,177 in federal expenditures was left out of the annual report. |
| New York City 2025-001 | Corrected. The first summary was generic, and it shared a summary group with the 2024 finding. Both now have their own summary: 3 of 40 recipients' care was paid beyond authorized hours (2025), and 7 of 40 had eligibility errors (2024). |

Two of six summaries needed a correction. Most summaries are specific, but some are more general than the finding they describe, because they were written from an extract of the text. The official report, linked from every audit, is the receipt.
