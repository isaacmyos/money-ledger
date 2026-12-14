# Checkbook triage: 32 cities

Checked December 14, 2026, from the workspace with curl and the honest User-Agent
(`EveryTaxDollarBot/1.0 (+https://github.com/isaacmyos/money-ledger)`). This was a triage, so nothing was built.
Each city got about 6 requests at most: robots.txt, then a catalog search or a page or two. Every robots.txt group
that applies was read (`*`, EveryTaxDollarBot and any group naming Claude's agents), and crawl delays were kept.
Minneapolis was skipped.

BUILDABLE means all of these hold: actual payments (not purchase orders, contracts or totals) with payee names; a
bulk route (a file download or a documented API); robots.txt allows it; and there is no bot block, login, form or
terms click-through. BLOCKED means one of them fails, including when no payment data is published at all.

ArcGIS feature-service hosts (`services*.arcgis.com`) answer `/robots.txt` with ArcGIS's own HTTP 403 "Invalid URL".
That is not a bot-protection page, so they have no robots.txt (RFC 9309: a 4xx means no rules). Baltimore, Denver,
Detroit and Louisville treat them the same way.

| placeId | City | Source URL | Payee names | Bulk route | Robots | Verdict | Reason |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 0477000 | Tucson | none found (gisdata.tucsonaz.gov, www.tucsonaz.gov) | no | none | ok (Hub crawl-delay 60; www has page-level Disallows only) | BLOCKED | Not published: the Hub search for "payments" and an ArcGIS Online search found nothing, and the city's "Vendor Payment Information" page is only about how vendors get paid. |
| 0541000 | Little Rock | none found (littlerock.gov) | no | none | ok | BLOCKED | Not published: site searches for checkbook, check register and transparency returned nothing relevant. |
| 0627000 | Fresno | none found (www.fresno.gov/transparency/) | no | none | ok (crawl-delay 10) | BLOCKED | Not published: the "Transparency Portal" is a GovQA records search, and there is no checkbook or check register on the site. |
| 0664000 | Sacramento | https://services5.arcgis.com/54falWtcpty3V47Z/arcgis/rest/services/issuedchecks/FeatureServer/0 | yes (Payee_Name) | ArcGIS query API (paged; about 212,000 checks, December 2021 onward) | ok (services5 has no robots.txt; data.cityofsacramento.org crawl-delay 60, /sites/ etc. only) | BUILDABLE | Accounts-payable checks: date, check number, payee and amount. No department or fund columns. |
| 0908000 | Bridgeport | none found (www.bridgeportct.gov) | no | none | ok | BLOCKED | Not published: the sitemap (1,732 pages) has no checkbook, check register or vendor payment page. |
| 1235000 | Jacksonville | none found (www.jacksonville.gov/departments/finance) | no | none | ok | BLOCKED | Not published: the finance pages in the sitemap cover only the budget, the ACFR, ARPA and single audits. |
| 1517000 | Honolulu | none found (data.honolulu.gov) | no | none | ok (Socrata defaults, crawl-delay 1) | BLOCKED | Not published: the Socrata catalog returns nothing for vendor, payments or checkbook. |
| 1608830 | Boise | https://cityofboise.openbook.questica.com/ (summaries only) | no | none | ok | BLOCKED | Only monthly and quarterly summaries (Questica OpenBook, PDF reports). The Hub search for "payments" returned nothing. |
| 1836000 | Indianapolis | data.indy.gov item c1c78ca5722c487ab8ad7c90ba633ac4 (contracts) | no | none for payments | ok (Hub crawl-delay 60) | BLOCKED | The Hub has only a contracts link. Searches for "payments" and "vendor" found no payment register. |
| 1921000 | Des Moines | none found (www.dsm.city) | no | none | ok (Allow /) | BLOCKED | Not published: the sitemap's finance pages (accounting, procurement, treasury, budget) have no payment register. |
| 2255000 | New Orleans | none found (data.nola.gov) | no | none | ok (Socrata defaults) | BLOCKED | Not published: the Socrata catalog searches for vendor, payments and checkbook found only unrelated datasets. |
| 2360545 | Portland ME | none found (www.portlandmaine.gov) | no | none | ok (crawl-delay 20; the missing Network Solutions intermediate was added from its AIA URL and checked by fingerprint, and verification stayed on) | BLOCKED | Not published: the sitemap's finance pages are the budget, the ACFR and campaign finance. The "Transparency" page belongs to the police. |
| 2836000 | Jackson MS | none found (jacksonms.gov) | no | none | ok | BLOCKED | Not published: site searches for checkbook and claims docket returned nothing. Vendor Self Service needs a login. |
| 3006550 | Billings | none found (www.billingsmt.gov) | no | none | ok (crawl-delay 10; the Claude group blocks only search, calendar and similar pages) | BLOCKED | Not published: the sitemap's only "Warrants" page lists court arrest warrants, not payment warrants. |
| 3240000 | Las Vegas | https://services1.arcgis.com/F1v0ufATbBQScMtY/arcgis/rest/services/Processed_Checkbook_Table_View/FeatureServer/0 | yes (VENDOR) | ArcGIS query API (paged; about 27.8 million rows, FY2019 to FY2026) | ok (services1 has no robots.txt) | BUILDABLE | Checkbook transactions with department, vendor, activity type, fund, date and amount. |
| 3502000 | Albuquerque | https://data.cabq.gov/government/vendorcheckbook/VendorCheckBookCABQ-en-us.csv | yes | CSV file | blocked: data.cabq.gov has `User-agent: *` and `Disallow: /` | BLOCKED | robots.txt disallows the whole host, so the vendor checkbook file can't be fetched. |
| 3712000 | Charlotte | none found (data.charlottenc.gov, www.charlottenc.gov) | no | none | ok (Hub crawl-delay 60) | BLOCKED | Not published: the Hub search for "payments" found only grant and housing layers. The finance pages and sitemap have no checkbook. |
| 3825700 | Fargo | none found (fargo-nd.civilspace.io redirects to engage.zencity.io) | no | none | ok (fargond.gov has no robots.txt) | BLOCKED | Not published: the "civic transparency" site is a Zencity engagement page about street projects, not spending. |
| 3918000 | Columbus | https://www.columbusauditor.org (Transparency Portal) | unknown | unknown | blocked: www.columbusauditor.org has `User-agent: *` and `Disallow: /` | BLOCKED | The City Auditor's Transparency Portal, linked from columbus.gov, disallows every path. The open data Hub is GIS only. |
| 4055000 | Oklahoma City | https://www.okc.gov/Government/Budget-and-Finance/Claims-And-Payroll | yes (claims dockets list payees) | none usable | ok (only the archive subpage is disallowed) | BLOCKED | The page has no file links. Its docket list loads from the CMS admin API (oklahomaok.admin.opencities.com) using credentials embedded in the page, which is a login route we don't use. |
| 4159000 | Portland OR | none found (www.portland.gov) | no | none | robots.txt ok, but the site blocks scripted requests | BLOCKED | Not published (the Hub has only ARPA tables). Also, www.portland.gov answered /sitemap.xml with an "Access denied ... attempt has been logged" page, so the search stopped there. |
| 4459000 | Providence | https://data.providenceri.gov/resource/u4ks-kiwa.json | yes (vendor_name) | Socrata `/resource/` SoQL (CSV/JSON; FY2017 to FY2027, about 377,000 rows) | ok (crawl-delay 1; /resource/ allowed) | BUILDABLE | Vendor payments with department, program, expense category, fund and payment ID. The description field can name individuals, so it must not be shown. |
| 4513330 | Charleston SC | https://www.charleston-sc.gov/677/Spending-Transparency-Reports | yes (vendor) | monthly XLS files at /DocumentCenter/View/<id> (also PDF) | ok (crawl-delay 10; the Claude-named group doesn't disallow /677 or /DocumentCenter) | BUILDABLE | Monthly accounts-payable transactions over $150 (vendor, check date, description, division, amount). The file links must be collected from the page. |
| 4659020 | Sioux Falls | none found (www.siouxfalls.gov) | no | none | ok (page-level Disallows only) | BLOCKED | Not published: the Finance and Accounts Payable pages and the sitemap have no checkbook or payment register. |
| 4748000 | Memphis | none found (data.memphistn.gov) | no | none | ok (Hub crawl-delay 60) | BLOCKED | Not published: Hub searches for "payments" and "vendor" returned 0 results. |
| 4824000 | El Paso | none found (www.elpasotexas.gov/office-of-the-comptroller) | no | none | ok (no robots.txt; 404) | BLOCKED | Not published: the Comptroller page has only ARPA project and expenditure PDFs. An ArcGIS Online search found nothing. |
| 4827000 | Fort Worth | https://www.fortworthtexas.gov/departments/finance/check-register | yes (Supplier Name) | XLSX files under /files/assets/public/v/1/finance/documents/accounts-payable/ (yearly FY2021 to FY2026, monthly for FY2027) | ok (no Disallow for /departments/finance/check-register or /files/) | BUILDABLE | Accounts-payable payment register: payment ID, date, status, amount, method, voucher, supplier, invoice, fund and account. The November 2026 file has 16,561 rows. |
| 4967000 | Salt Lake City | https://transparent.utah.gov (state auditor app) | yes | none (JavaScript app export) | blocked: www.slc.gov has `Disallow: /` for ClaudeBot, anthropic-ai and Claude-Web | BLOCKED | The city site disallows Claude's agents, and Transparent Utah has no documented bulk route (see inventory 49). |
| 5010675 | Burlington VT | https://services1.arcgis.com/1bO0c7PxQdsGidPK/arcgis/rest/services/Threshold_Purchases/FeatureServer/0 | yes, but for purchases | ArcGIS query API | ok (Hub crawl-delay 60) | BLOCKED | Only Threshold Purchases (23 contract-level rows with yearly amounts), not payments. The Hub search for "payments" found nothing else. |
| 5182000 | Virginia Beach | none found (data.virginiabeach.gov, finance.virginiabeach.gov) | no | none | ok (Hub crawl-delay 60) | BLOCKED | Not published: the Hub search for "payments" returned 0 results, and the Finance pages have no ledger (inventory). |
| 5414600 | Charleston WV | https://charlestonwv.opengov.com/transparency | aggregated only | none (OpenGov JavaScript reporting app) | ok (robots.txt has no rules) | BLOCKED | The only vendor report is an "Expenses by Vendor" grid (totals, not payments) inside the OpenGov app, with no file or documented API. |
| 5613900 | Cheyenne | none found (www.cheyennecity.org) | no | none | ok (page-level Disallows only) | BLOCKED | Not published: the City Treasurer page and the sitemap have no checkbook, check register or claims list. |

## BUILDABLE

- 0664000 Sacramento: ArcGIS query on the `issuedchecks` FeatureServer (Payee_Name)
- 3240000 Las Vegas: ArcGIS query on `Processed_Checkbook_Table_View` (VENDOR)
- 4459000 Providence: Socrata `/resource/u4ks-kiwa` (vendor_name)
- 4513330 Charleston SC: monthly XLS files from the Spending Transparency Reports page (vendor)
- 4827000 Fort Worth: yearly and monthly XLSX check registers (Supplier Name)
