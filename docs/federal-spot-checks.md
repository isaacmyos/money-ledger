# Federal spot-checks

Checked 2026-12-12 against Treasury's published Monthly Treasury Statement (MTS) PDFs, which are a separate artifact from the Fiscal Data API the pipeline reads. Treasury publishes the PDF in $ millions; our files are whole dollars, so each line was compared after rounding ours to $ millions.

How: the "Table 9. Summary of Receipts by Source, and Outlays by Function of the U.S. Government" page of the September report (the full fiscal year) was extracted as text. All 30 lines (9 receipt lines, receipts total, 19 outlay functions, outlays total) were compared with `data/federal/functions-<year>.json`. No line differed.

| Fiscal year | Published report | Receipts ($M, PDF) | Net outlays ($M, PDF) | Deficit in PDF summary | Ours: receipts | Ours: net outlays | Ours: balance | Lines matched |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 2025 | [MTS September 2025](https://fiscaldata.treasury.gov/static-data/published-reports/mts/MonthlyTreasuryStatement_202509.pdf) | 5,234,616 | 7,009,974 | $1.775 trillion | 5,234,616,386,315 | 7,009,973,667,049 | -1,775,357,280,734 | 30 of 30 |
| 2024 | [MTS September 2024](https://fiscaldata.treasury.gov/static-data/published-reports/mts/MonthlyTreasuryStatement_202409.pdf) | 4,918,736 | 6,751,552 | $1.833 trillion | 4,918,735,644,738 | 6,751,551,633,812 | -1,832,815,989,074 | 30 of 30 |
| 2022 | [MTS September 2022](https://fiscaldata.treasury.gov/static-data/published-reports/mts/MonthlyTreasuryStatement_202209.pdf) | 4,896,119 | 6,271,508 | $1.375 trillion | 4,896,119,043,921 | 6,271,507,596,876 | -1,375,388,552,955 | 30 of 30 |
| 2019 | [MTS September 2019](https://fiscaldata.treasury.gov/static-data/published-reports/mts/MonthlyTreasuryStatement_201909.pdf) | 3,462,196 | 4,446,584 | $984 billion | 3,462,195,610,149 | 4,446,583,636,481 | -984,388,026,332 | 30 of 30 |

Notes:

- Four years were checked rather than three. The September 2023 PDF could not be used: its text layer uses a broken font encoding and extracts as garbage, so FY2023 was not checked against the PDF.
- The same figures can be read on Treasury's [Monthly Treasury Statement page](https://fiscaldata.treasury.gov/datasets/monthly-treasury-statement/) (Fiscal Data).
- The balance is receipts minus outlays; the PDF summary states the deficit rounded to $ billions or trillions.
- The API requests and response fingerprints behind each number are in `data/raw-manifests/federal.json`.

## Year to date

The [November 2026 report](https://fiscaldata.treasury.gov/static-data/published-reports/mts/MonthlyTreasuryStatement_202611.pdf), Table 9: fiscal year to date receipts 726,040 and net outlays 1,312,681 ($ millions); the comparable period of the prior year 740,373 and 1,197,983. `data/federal/ytd.json` has 726,039,585,849 and 1,312,680,832,203 for FY2027, and 740,373,069,131 and 1,197,982,988,252 for FY2026. They match.

The FY2026 full-year totals (September 2026 report) differ from the FY2026 figures re-published in the November 2026 report by about $1 million in receipts, because Treasury restates earlier months. The annual files use the September report; the year-to-date file uses the latest report. Neither is edited.

## Debt held by the public

Compared with Fiscal Data's separate [Debt to the Penny](https://fiscaldata.treasury.gov/datasets/debt-to-the-penny/) dataset (`debt_held_public_amt`). The Monthly Statement of the Public Debt PDF could not be fetched (the server returned 503), so this is a cross-check between two Treasury datasets, not against a PDF.

| Fiscal year end | MSPD Table 1 (ours) | Debt to the Penny | Difference |
| --- | --- | --- | --- |
| 2025-09-30 | 30,277,766,420,263 | 30,277,766,440,771 | 20,508 |
| 2024-09-30 | 28,307,312,267,010 | 28,307,312,290,783 | 23,773 |
| 2023-09-29 (Debt to the Penny has no 9/30 row; 9/30 was a Saturday) | 26,330,141,852,956 | 26,330,142,473,192 | 620,236 |

The differences are under 0.0001 percent. The two datasets are computed from different daily and monthly cuts, so they are not expected to match to the dollar.
