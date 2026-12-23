# Data license

This file covers the data in `data/` and the figures on the site. The code is under the MIT License ([LICENSE](LICENSE)).

## The site's own compiled data

What the project itself adds is licensed under the **[Creative Commons Attribution 4.0 International License (CC BY 4.0)](https://creativecommons.org/licenses/by/4.0/)**: the compilation of the files in `data/` (their selection, arrangement and structure), the mappings, crosswalks and receipts, the derived figures (totals, per-resident amounts), and the bulk export's tables and the wording of its facts (`npm run export`, [docs/export.md](docs/export.md)). Credit it as "Every Tax Dollar (everytaxdollar.vercel.app)"; [CITATION.cff](CITATION.cff) has a citation.

This applies only to the project's own work. Each source keeps its own terms (below), and a file built from a licensed source carries that source's license as well. In the bulk export every row carries its source's license (`license`, `license_class`), a commercial-safe bundle leaves out the rows under NonCommercial terms, and neither bundle holds the figures of sources under a NoDerivatives license (Oklahoma's budget books).

## Each source's own terms

Every figure has a receipt in [`data/sources/`](data/sources/): the publisher, the address, the year, the retrieval date, the SHA-256 of the file read, and the source's reuse terms (`terms`). [docs/data-terms.md](docs/data-terms.md) is the full audit of every host's terms of use, and [data/checkbooks/LICENSES.md](data/checkbooks/LICENSES.md) lists the checkbook files whose publishers attach a license.

In short:

- **Works of the US government** (Census Bureau, Treasury, USAspending, the Federal Audit Clearinghouse, the Bureau of Labor Statistics) are in the public domain.
- **Most state and city data** are public records published without a license, or with a public-domain dedication (Open Data Commons PDDL 1.0: Boston, Louisville, San Francisco and others).
- **Attribution licenses.** Some publishers ask for credit, which every page's source notes give:
  - Creative Commons Attribution 4.0: Los Angeles, the District of Columbia, Salt Lake City and Utah;
  - Open Data Commons Attribution (ODC-By) 1.0: Houston and Dallas;
  - Creative Commons Attribution: Oklahoma's vendor payments.
- **Share-alike licenses.** Files derived from these sources are offered under the same license:
  - Vermont (Open Database License 1.0): `data/checkbooks/50.json`, `data/payroll/50.json`.
- **NonCommercial licenses.** These sources can be shown because the site is free, carries no ads and sells nothing. If that ever changes, these files must be removed or re-licensed first:
  - City of Mesa (CC BY-NC-SA 3.0 US): `data/checkbooks/0446000.json`, `data/payroll/0446000.json`, `data/capital/0446000.json` and `data/budgets/0446000/execution.json` carry the same license (ShareAlike);
  - City of Charlotte (CC BY-NC-SA 4.0): `data/payroll/3712000.json` carries the same license (ShareAlike);
  - State of Oklahoma's budget books (CC BY-NC-ND 3.0, as the books state): the figures in `data/budgets/40/` are cited as a public record, with attribution.
- **Terms without a license.** Some hosts' terms bind by use (Sacramento, Virginia Beach and others; the owner accepted them for this noncommercial site, as `docs/data-terms.md` records). They grant no license, so those publishers' rights are reserved; the site shows facts from public records.
- **Other exceptions.** The Volcker Alliance's report is copyrighted by its publisher: the site cites it and restates its results in its own words. The D.C. Code is recorded as public domain as a government edict; check the Council's terms before reusing it.

The Inter typeface in `site/seo/fonts/`, used only to draw link-preview images, is under the SIL Open Font License 1.1 (`OFL.txt` there).
