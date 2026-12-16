# Payroll triage: 50 states, DC and 64 cities

Checked on December 15, 2026, from the workspace with curl and the honest User-Agent "EveryTaxDollarBot/1.0 (+https://github.com/isaacmyos/money-ledger)". Nothing was built. The question for each place: does it publish row-level or aggregated payroll that a Workforce section like the Minnesota site's can use (agency and job title headcounts; regular, overtime and other pay; salaries; hire dates or tenure; full or part time)?

How it was checked. robots.txt first on every host, reading the `*` group, EveryTaxDollarBot and every Claude-named group (ClaudeBot, Claude-User, Claude-SearchBot, Claude-Web, anthropic-ai); a disallow in any of them, or a CloudFront, Akamai or Cloudflare block, counts as blocked. Socrata catalogs were searched for payroll, salary, salaries, compensation, earnings and employees (the domain's own `/api/catalog/v1` or `api.us.socrata.com` with `domains=`); ArcGIS Online was searched by organization or city name for titles with salary, payroll, compensation, earnings, wages, employees, staffing and positions; CKAN catalogs through the Action API only where `docs/operations.md` lists the host as exempt (data.ok.gov, data.boston.gov, data.houstontx.gov, azprod.ogopendata.com), otherwise through sitemaps and download links robots.txt allows. Only metadata, column lists, counts and the first bytes of files were read; no whole file was downloaded. Requests to one host were spaced at least 1.5 seconds apart, and crawl delays (10 seconds on the OpenGov CKAN hosts) were kept. No terms, disclaimer or form was accepted or submitted, and Chrome, WebFetch and WebSearch were not used. Each place's details are in `data/inventory/<id>.json`, item `payroll` (fields present, dataset IDs, license, and `blocked`/`blockedReason` where it can't be used).

Verdicts. **buildable**: headcount by agency (or department) and job title with a pay figure, from a bulk route we may use. **partial**: something usable for a reduced section (headcount only, pay without titles, one agency, or old years only). **blocked**: nothing usable, with the reason.

**Result: 29 buildable, 12 partial, 74 blocked.** Every buildable source names individuals except San Francisco, Houston, Oregon and Sacramento (New Mexico names only unclassified staff); the Workforce section must aggregate and never show a name.

| placeId | Place | Source | Years | Key fields | Verdict | Why |
| --- | --- | --- | --- | --- | --- | --- |
| 01 | Alabama | https://open.alabama.gov/ |  | none | no | Open Alabama no longer has a payroll page (the old one returns an error) and links no salary data. |
| 0137000 | Huntsville | https://www.huntsvilleal.gov/ |  | none | no | Not published: no employee payroll or salary data was found on the city's sites or open data portal. |
| 02 | Alaska | https://stateofalaska.data.socrata.com/ | Employees by department, ten years; General Fund payroll by agency FY2016-FY2024 | agency, FT/PT | no | stateofalaska.data.socrata.com disallows every path for all agents in robots.txt. |
| 0203000 | Anchorage | https://data-muniofanchorage.opendata.arcgis.com |  | none | no | No payroll data was found, and www.muni.org disallows Claude's agents in robots.txt, so the city's own pages can't be checked. |
| 04 | Arizona | https://hr.az.gov/classification-and-compensation | workforce reports to FY2022 | none | no | Arizona publishes only pay ranges and workforce reports on hr.az.gov, which answers with a Cloudflare challenge, and its open data catalog has no payroll dataset. |
| 0446000 | Mesa | https://data.mesaaz.gov/d/vdg8-dx96 | FY2015-16 to FY2026-27 | agency | partial | Payroll postings by department inside the checkbook; no roster |
| 0455000 | Phoenix | https://www.phoenixopendata.com/dataset/employee-compensation | calendar 2016-2025 | agency, title; names | yes | Yearly total compensation by department and title, 2016 on |
| 0477000 | Tucson | https://gisdata.tucsonaz.gov |  | none | no | Not published: no employee payroll or salary data was found on the city's sites or open data portal. |
| 05 | Arkansas | https://transparency.arkansas.gov/employee_compensation.php?tab=byagency | fiscal years to FY2027 | agency, salary/rate; names | no | Transparency Arkansas answers the payroll export with an AWS WAF bot challenge, so no file can be fetched. |
| 0541000 | Little Rock | https://www.littlerock.gov/ |  | none | no | Not published: no employee payroll or salary data was found on the city's sites or open data portal. |
| 06 | California | https://publicpay.ca.gov/ | many calendar years | agency, division, title, regular, OT, other, salary/rate | no | The State Controller's pay site disallows Claude's agents (ClaudeBot, anthropic-ai, Claude-Web) in robots.txt. |
| 0627000 | Fresno | https://data-fresno.opendata.arcgis.com |  | none | no | Not published: no employee payroll or salary data was found on the city's sites or open data portal. |
| 0644000 | Los Angeles | https://controllerdata.lacity.org/d/g9h8-fvhu | pay years 2017-2026; 2013-2018 in pazn-qyym | agency, title, regular, OT, other, FT/PT; names | yes | Regular, overtime and other pay by department, title and employment type, 2017 on (2013 on with the legacy set) |
| 0664000 | Sacramento | https://services5.arcgis.com/54falWtcpty3V47Z/arcgis/rest/services/payroll/FeatureServer/0 | 2021-2023 only (1,409,348 earnings lines) | agency, division, title, regular, OT, other | yes | Earnings lines with codes by department, division and title, 2021-2023 only; terms accepted by the owner |
| 0666000 | San Diego | https://data.sandiego.gov/datasets/ |  | none | no | Not published: no employee payroll or salary data was found on the city's sites or open data portal. |
| 0667000 | San Francisco | https://data.sf.gov/d/88g8-5mnd | calendar and fiscal years 2013-2026 | agency, division, title, regular, OT, other, FT/PT | yes | Salaries, overtime, other pay and benefits by department and job, 2013 on; no names |
| 0668000 | San Jose | https://data.sanjoseca.gov/dataset/employee-compensation-plan |  | title | no | San Jose's portal has only pay ranges, and the City's website answers the workspace with an Akamai bot block. |
| 08 | Colorado | https://data.colorado.gov/d/rkmy-yymq | fiscal years (CDOT only); updated December 8, 2026 | agency, title | partial | CDOT only: payroll by job title and year |
| 0820000 | Denver | https://opendata-geospatialdenver.hub.arcgis.com/ |  | none | no | Not published: no employee payroll or salary data was found on the city's sites or open data portal. |
| 09 | Connecticut | https://data.ct.gov/d/9m78-yc88 | calendar 2015-2026 (about 1.7 to 1.9 million rows a year); FY2010-FY2014 in ajs4-6pgz with fewer fields | agency, division, title, regular, OT, other, salary/rate, hire date, FT/PT; names | yes | Paycheck rows with regular, overtime and other pay, annual rate, hire date and full or part time, 2015 on |
| 0908000 | Bridgeport | https://www.bridgeportct.gov/ |  | none | no | Not published: no employee payroll or salary data was found on the city's sites or open data portal. |
| 10 | Delaware | https://data.delaware.gov/ | budget years; school years | agency | partial | Budgeted positions by agency only |
| 1077580 | Wilmington | https://www.wilmingtonde.gov/ |  | none | no | The City's website answers the workspace with an Akamai bot block, and no payroll data was found elsewhere. |
| 11 | District of Columbia | https://maps2.dcgis.dc.gov/dcgis/rest/services/DCGIS_DATA/Government_Operations/MapServer/35 | one snapshot (62,201 rows; item last modified September 26, 2024) | agency, title, salary/rate, hire date; names | yes | One snapshot (2024) with title, agency, grade, rate and hire date; no earnings |
| 12 | Florida | https://www.floridahasarighttoknow.myflorida.com/search_state_payroll | current (file as of September 30, 2026) | agency, title, salary/rate; names | no | The state payroll file sits on a host whose robots.txt disallows all agents, and transparencyflorida.gov refuses the workspace. |
| 1235000 | Jacksonville | https://www.jacksonville.gov/ |  | none | no | Not published: no employee payroll or salary data was found on the city's sites or open data portal. |
| 13 | Georgia | https://open.ga.gov/openga/stHome/acceptDisclaimer | fiscal years | agency, title, salary/rate; names | no | Open Georgia requires accepting a disclaimer before the salary search, which only the owner can decide. |
| 1304000 | Atlanta | https://www.atlantaga.gov/ |  | none | no | The City's website answers the workspace with an Akamai bot block, and no payroll data was found elsewhere. |
| 15 | Hawaii | https://dhrd.hawaii.gov/state-hr-professionals/class-and-comp/salary-schedules/ |  | none | no | Hawaii publishes no payroll or salary data, only PDF pay schedules. |
| 1517000 | Honolulu (City and County) | https://data.honolulu.gov |  | none | no | Not published: no employee payroll or salary data was found on the city's sites or open data portal. |
| 16 | Idaho | https://transparent.idaho.gov/state | current | agency, title, salary/rate; names | no | Idaho's pay rates are only in an OpenGov browser app with no file or documented API. |
| 1608830 | Boise | https://cityofboise.openbook.questica.com/ |  | none | no | Not published: no employee payroll or salary data was found on the city's sites or open data portal. |
| 17 | Illinois | https://data.illinois.gov/d/iu6r-a89d | current year (105,390 rows); hires since 2011 by year 2011-2026 in 2ke2-x724 | agency, division, title, salary/rate, FT/PT; names | yes | Current roster with title, pay rate and year-to-date gross; history only for post-2011 hires |
| 1714000 | Chicago | https://data.cityofchicago.org/d/xzkq-xp2w | current roster (updated December 14, 2026); payroll costing by payroll year in dawh-m56b; budget positions 2011-2026 | agency, division, title, regular, OT, other, salary/rate, FT/PT; names | yes | Current roster with full or part time plus payroll costing by pay element and year |
| 18 | Indiana | https://www.in.gov/itp/state-employees/employee-salaries | current | agency, salary/rate; names | no | Indiana's salaries are only a one-search-at-a-time lookup with no file. |
| 1836000 | Indianapolis (consolidated city-county) | https://gateway.ifionline.org/report_builder/Default3a.aspx?rptType=employComp&rpt=EmployComp&rptName=Employee%20Compensation |  | agency, title; names | no | Indianapolis has no payroll dataset, and Indiana Gateway's local employee compensation report works only through form posts. |
| 19 | Iowa | https://data.iowa.gov/catalog/lookerartifact/27 | FY2007 onward | agency, division, title, salary/rate; names | no | data.iowa.gov disallows Claude's agents (ClaudeBot, anthropic-ai, Claude-Web) in robots.txt. |
| 1921000 | Des Moines | https://www.dsm.city/ |  | none | no | Not published: no employee payroll or salary data was found on the city's sites or open data portal. |
| 20 | Kansas | https://kanview.ks.gov/PayRates/PayRates_Job.aspx | FY2015 onward for gross and overtime | agency, title, regular, OT, salary/rate; names | no | KanView disallows every path for all agents in robots.txt. |
| 2079000 | Wichita | https://www.wichita.gov/ |  | none | no | The City's website answers the workspace with a Cloudflare bot block, and no payroll data was found elsewhere. |
| 21 | Kentucky | https://transparency.ky.gov/search/Pages/SalarySearch.aspx#/salary | current | agency, title, salary/rate; names | no | Kentucky's salaries are only in a search app with capped per-search exports and no bulk file. |
| 2148003 | Louisville (Louisville/Jefferson County Metro) | https://services1.arcgis.com/79kfd2K6fskCAkyg/arcgis/rest/services/SalaryData/FeatureServer/0 | calendar 2021-2026 (41,887 rows) | agency, title, regular, OT, other, salary/rate; names | yes | Regular, overtime, incentive and other pay by department and title, 2021 on |
| 22 | Louisiana | https://checkbook.la.gov/stateEmployees/index.cfm | current | agency, title, salary/rate; names | no | Louisiana Checkbook's robots.txt disallows the state employees section (/stateEmployees/) for all agents. |
| 2255000 | New Orleans LA | https://data.nola.gov |  | none | no | Not published: no employee payroll or salary data was found on the city's sites or open data portal. |
| 23 | Maine | https://www.maine.gov/osc/administration/data-share | 2006-2025 | agency, title, regular, OT, other; names | no | www.maine.gov answers the workspace with a CloudFront bot block (HTTP 403), even for robots.txt. |
| 2360545 | Portland ME | https://www.portlandmaine.gov/ |  | none | no | Not published: no employee payroll or salary data was found on the city's sites or open data portal. |
| 24 | Maryland | https://opendata.maryland.gov/d/x8qy-486w | FY2020-FY2025 published (FY2017-FY2019, FY2026 and FY2027 held back) | agency, division | yes (budgeted positions only) | Built (data/payroll/24.json): budgeted full-time-equivalent positions by agency and budget unit, as the budget books give each year; no pay, people or job titles |
| 2404000 | Baltimore MD | https://services1.arcgis.com/UWYHeuuJISiGmgXx/arcgis/rest/services/EmployeeSalaries_1/FeatureServer/0 | FY2011-FY2025 (231,945 rows) | agency, title, salary/rate, hire date; names | yes | Annual salary, gross pay and hire date by agency and title, FY2011 on |
| 25 | Massachusetts | https://cthru.data.socrata.com/d/9ttk-7vz6 | calendar 2010-2026 (2009 partial; about 150,000 to 170,000 rows a year) | agency, division, title, regular, OT, other, salary/rate, FT/PT; names | yes | Yearly rows with base, overtime, buyout and other pay by department and title, 2010 on |
| 2507000 | Boston MA | https://data.boston.gov/dataset/employee-earnings-report | calendar 2011-2025 | agency, title, regular, OT, other; names | yes | Regular, overtime, detail, injured and other pay by department and title, 2011 on |
| 26 | Michigan | https://mcsc.state.mi.us/MCSCJobSpecifications/JobSpecMain.aspx | current | none | no | Michigan publishes no payroll or salary data, only pay ranges by classification. |
| 2622000 | Detroit MI | https://data.detroitmi.gov | 2019 | agency, title, salary/rate; names | no | Not published: Detroit's only pay data is a 2019 list of 86 mayoral appointees. |
| 27 | Minnesota | https://mn.gov/mmb/transparency-mn/payrolldata.jsp | FY2011-FY2026 | agency, division, title, regular, OT, other, salary/rate, hire date, FT/PT; names | yes | Yearly workbooks with regular, overtime and other pay; the existing Minnesota site uses them |
| 2743000 | Minneapolis MN | https://opendata.minneapolismn.gov |  | none | no | Not published: no employee payroll or salary data was found on the city's sites or open data portal. |
| 28 | Mississippi | https://www.transparency.ms.gov/workforce/salaryStatistics.aspx | current | agency, title, salary/rate | no | Transparency Mississippi answers the workspace with a Cloudflare bot block (HTTP 403). |
| 2836000 | Jackson MS | https://jacksonms.gov/ |  | none | no | Not published: no employee payroll or salary data was found on the city's sites or open data portal. |
| 29 | Missouri | https://data.mo.gov/d/przm-8aj2 | calendar 2007-2025 (19 datasets) | agency, title; names | yes | Yearly gross pay by agency and title, 2007 on; no overtime split |
| 2938000 | Kansas City MO | https://data.kcmo.org/d/sa4n-bttq | headcount snapshots June 2021 to autumn 2024 | agency | partial | Filled positions by department at five dates; no pay |
| 30 | Montana | https://tableau-ext.mt.gov/t/DOA/views/SABHRSStateEmployeeData/EmployeeDataDashboard | current | agency, title | no | Montana's employee data is only a Tableau dashboard with no file or documented API. |
| 3006550 | Billings | https://www.billingsmt.gov/410/Compensation-and-Payroll |  | none | no | Not published: no employee payroll or salary data was found on the city's sites or open data portal. |
| 31 | Nebraska | https://das.nebraska.gov/personnel/classcomp/payplan.html | current | none | no | Nebraska publishes no payroll or salary data, only pay ranges. |
| 3137000 | Omaha | https://www.cityofomaha.org/ |  | none | no | The City's website answers the workspace with an Akamai bot block, and no payroll data was found elsewhere. |
| 32 | Nevada | https://hr.nv.gov/Sections/Compensation/Compensation_Schedules/ | current | none | no | Nevada publishes no official payroll or salary data, only pay schedules; the salary site that exists is private. |
| 3240000 | Las Vegas | https://services1.arcgis.com/F1v0ufATbBQScMtY/arcgis/rest/services/Employee_Compensation/FeatureServer/0 | year-ending 2016-2025 (41,491 rows) | agency, division, title, regular, OT, other; names | yes | Base, overtime, longevity and other pay by organization and job, 2016 on |
| 33 | New Hampshire | https://business.nh.gov/paytransparency/ | calendar 2009 onward | agency, title; names | no | business.nh.gov answers the workspace with an Akamai bot block (HTTP 403). |
| 3345140 | Manchester | https://www.manchesternh.gov/Departments/Human-Resources/Payroll |  | none | no | Not published: no employee payroll or salary data was found on the city's sites or open data portal. |
| 34 | New Jersey | https://data.nj.gov/d/iqwc-r2w7 | calendar 2010-2026 (about 160,000 to 185,000 rows a year) | agency, division, title, regular, OT, other, salary/rate, hire date; names | yes | Quarterly year-to-date regular, overtime and other pay by agency, section and title, 2010 on |
| 3451000 | Newark | https://data.newarknj.gov |  | none | no | Newark's data hub needs a login and the City's website answers with a Cloudflare bot block. |
| 35 | New Mexico | https://ssp.nm.gov/data-download | FY2011-FY2027 | agency, title, salary/rate, hire date; names | yes | Positions (filled and vacant) with title, organization, hire date and salary, FY2011 on |
| 3502000 | Albuquerque | https://data.cabq.gov/government/top250/ | 2010-2025 | agency, title; names | no | data.cabq.gov disallows every path for all agents in robots.txt, and it publishes only the top 250 earners anyway. |
| 36 | New York | https://data.ny.gov/d/t3vp-5tka | Title and Salary Listing current (updated October 2, 2026); authorities by fiscal year; MTA from 2025 | agency, title | yes (filled positions only) | Built (data/payroll/36.json): the current Title and Salary Listing, filled positions by agency and title, replaced twice a year; no pay (grade only). Authorities and MTA pay rows not used |
| 3651000 | New York City | https://data.cityofnewyork.us/d/k397-673e | FY2014-FY2026 (about 7.3 million rows) | agency, title, regular, OT, other, salary/rate, hire date, FT/PT; names | yes | Base salary, regular and overtime pay and hours, other pay, start date, FY2014 on |
| 37 | North Carolina | https://oshr.nc.gov/state-employee-resources/classification-compensation/compensation |  | none | no | North Carolina publishes no payroll or salary data file, only pay plans and reports. |
| 3712000 | Charlotte | https://gis.charlottenc.gov/arcgis/rest/services/ODP/CityofCharlotteEmployeeSalaries/MapServer/1 | quarterly snapshots over several years (222,950 rows) | agency, division, title, salary/rate, FT/PT; names | yes | Quarterly annual rates by department and title with full or part time |
| 3755000 | Raleigh | https://data.raleighnc.gov |  | none | no | Not published: no employee payroll or salary data was found on the city's sites or open data portal. |
| 38 | North Dakota | https://www.omb.nd.gov/financial-transparency/dashboards/employee-compensation-dashboard | current | agency, title | no | North Dakota's employee pay is only in a Cognos dashboard with no file or documented API. |
| 3825700 | Fargo | https://data.fargond.gov |  | none | no | Not published: no employee payroll or salary data was found on the city's sites or open data portal. |
| 39 | Ohio | https://checkbook.ohio.gov/Salaries/State.aspx |  | agency, title; names | no | Ohio Checkbook does not answer the workspace, and no other official payroll file was found. |
| 3918000 | Columbus | https://www.columbusauditor.org |  | none | no | The City Auditor's transparency site disallows every path for all agents, and no other payroll source was found. |
| 40 | Oklahoma | https://data.ok.gov/dataset/state-of-oklahoma-payroll-fiscal-year-2027 | calendar 2010-2020 and FY2021-FY2027 | agency, regular, OT, other; names | partial | Monthly pay by agency and pay type (regular, overtime and so on); no job titles |
| 4055000 | Oklahoma City | https://www.okc.gov/Government/Budget-and-Finance/Claims-And-Payroll |  | none | no | Not published: no employee payroll or salary data was found on the city's sites or open data portal. |
| 41 | Oregon | https://data.oregon.gov/d/4cmg-5yp4 | FY2015-FY2026 (about 37,000 to 49,000 rows a year) | agency, title, salary/rate, FT/PT | yes | Annual salary rate by agency and classification with full or part time, FY2015 on; no earnings |
| 4159000 | Portland | https://www.portland.gov/ |  | none | no | No payroll data was found, and the City's website blocks scripted requests. |
| 42 | Pennsylvania | https://pennwatch.pa.gov/Employees/Salaries | monthly as-of dates | agency, title, salary/rate; names | no | PennWATCH serves salaries only through form-style POST requests and per-search PDFs, with no file. |
| 4260000 | Philadelphia | https://phl.carto.com/api/v2/sql?q=SELECT%20*%20FROM%20employee_earnings | calendar 2019 to 2026 third quarter (about 100,000 to 130,000 rows a year, quarterly) | agency, title, regular, OT, other, salary/rate, FT/PT; names | yes | Quarterly base, overtime and other pay by department and title, 2019 on |
| 44 | Rhode Island | https://transparency.ri.gov/payroll/ | by fiscal year | agency, title; names | no | transparency.ri.gov disallows every path for all agents in robots.txt. |
| 4459000 | Providence | https://data.providenceri.gov/ | salary schedules FY2013-FY2015 | agency, title | no | Not published: Providence has no current employee payroll, only pay ranges from 2013 to 2015. |
| 45 | South Carolina | https://www.admin.sc.gov/transparency/state-salaries | current | agency, title, salary/rate; names | no | South Carolina's salaries are only a one-search-at-a-time query with no file. |
| 4513330 | Charleston | https://www.charleston-sc.gov/ |  | none | no | Not published: no employee payroll or salary data was found on the city's sites or open data portal. |
| 46 | South Dakota | https://open.sd.gov/executive_salaries.aspx |  | agency, title | no | open.sd.gov disallows every path for all agents in robots.txt. |
| 4659020 | Sioux Falls SD | https://www.siouxfalls.gov/ |  | none | no | Not published: no employee payroll or salary data was found on the city's sites or open data portal. |
| 47 | Tennessee | https://salary.app.tn.gov/salary/ | current | agency, title, salary/rate; names | no | Tennessee's salaries are only a search form with no file. |
| 4748000 | Memphis TN | https://services2.arcgis.com/saWmpKJIUAjyyNVc/arcgis/rest/services/COM_Employee_Salaries/FeatureServer/0 | one snapshot (8,202 rows; item modified December 4, 2025) | agency, title, salary/rate; names | yes | One snapshot of salary or hourly rate by division and title |
| 4752004 | Nashville TN (Metropolitan Government of Nashville and Davidson County) | https://services2.arcgis.com/HdTo6HJqh92wn4D8/arcgis/rest/services/Metro_Government_Employee_Earnings_Table_view/FeatureServer/0 | FY2015-FY2025 (304,832 rows) | agency, title, regular, OT, other; names | yes | Regular, overtime, supplemental, longevity and other pay by unit and job class, FY2015 on |
| 48 | Texas | https://hr.sao.texas.gov/WorkforceAnalysis/ | fiscal years | agency | partial | State Auditor FTE and turnover reports by agency (HTML/PDF) |
| 4805000 | Austin TX | https://data.austintexas.gov/d/fxtq-ff2c | fiscal years from about 2020 (updated September 9, 2025) | agency, title, FT/PT | partial | Headcount by department and title by year; no pay |
| 4819000 | Dallas TX | https://www.dallasopendata.com/d/qrgv-mijx | 134 pay periods, last loaded October 25, 2019 | none | partial | Citywide per-pay-period totals to 2019 only |
| 4824000 | El Paso TX | https://www.elpasotexas.gov/ |  | none | no | Not published: no employee payroll or salary data was found on the city's sites or open data portal. |
| 4827000 | Fort Worth TX | https://data.fortworthtexas.gov |  | none | no | Fort Worth's employee figures are only in a Power BI dashboard with no file. |
| 4835000 | Houston TX | https://data.houstontx.gov/dataset/payroll | calendar 2018-2026 (2026 in progress) | agency, regular, OT, other, salary/rate, hire date, FT/PT | yes | Base, overtime and other pay, salary, dates and full or part time by department and pay grade, 2018 on |
| 4865000 | San Antonio | https://data.sanantonio.gov |  | none | no | Both City hosts refuse the workspace (a robots.txt Disallow and a Cloudflare check), and no payroll data was found elsewhere. |
| 49 | Utah | https://transparent.utah.gov/entities/compensation-downloader | fiscal years (FY2025 State of Utah file is 122 MB) | agency, division, title, regular, other; names | yes | Pay lines by department, title and pay category on the State Auditor's site (app endpoints) |
| 4967000 | Salt Lake City | https://transparent.utah.gov/entities/compensation-downloader | fiscal years (FY2025 checked) | agency, division, title, regular, other; names | yes | Pay lines by department and title on Transparent Utah (State Auditor) |
| 50 | Vermont | https://data.vermont.gov/d/g7qe-dtz3 | FY2009-FY2026 (four sets); base salaries current | agency, division, title, regular, OT, other, salary/rate, FT/PT; names | yes | Pay, overtime and other pay by agency, department and title, FY2009 on |
| 5010675 | Burlington | https://data.burlingtonvt.gov | 2023 | none | no | Not published: Burlington has no payroll or salary data, only a 2023 demographics page. |
| 51 | Virginia | https://www.datapoint.apa.virginia.gov/salaries.php | FY2016-FY2025 | agency, salary/rate | no | Data Point's salaries load only through POST queries, with no file. |
| 5182000 | Virginia Beach | https://services2.arcgis.com/CyVvlIiUfRBmMQuu/arcgis/rest/services/Employee_Salaries/FeatureServer/0 | one roster, replaced monthly (7,709 rows; last updated December 14, 2026) | agency, division, title, salary/rate, hire date | yes (owner accepted terms) | Built (data/payroll/5182000.json). The data's terms bind by use, with a required disclaimer and use at your own risk; the owner accepted them on December 14, 2026, and the disclaimer is recorded in data/sources/payroll-virginiabeach.json and data/checkbooks/LICENSES.md. |
| 53 | Washington | https://data.wa.gov/d/y3ds-rkew | 2010-2013 on data.wa.gov; 2021-2025 by request | agency, title, salary/rate; names | partial | 2010-2013 salaries by agency and title only; the current file is by email request |
| 5363000 | Seattle | https://data.seattle.gov/d/2khk-5ukd | one snapshot (14,534 rows; updated November 23, 2026) | agency, title, salary/rate; names | yes | One snapshot of hourly rates by department and title |
| 54 | West Virginia | https://stories.opengov.com/westvirginia/a3f1a82b-80a0-4ecf-8962-5bc43a9f7d6e/published/AiYMFCo5g | 2024 | agency; names | no | West Virginia's compensation report is only in an OpenGov browser app with no file or documented API. |
| 5414600 | Charleston | https://charlestonwv.opengov.com/transparency |  | none | no | Not published: no employee payroll or salary data was found on the city's sites or open data portal. |
| 55 | Wisconsin | https://openbook.wi.gov/PayrollData.aspx | by year | agency, title; names | no | openbook.wi.gov disallows every path for all agents in robots.txt. |
| 5553000 | Milwaukee | https://data.milwaukee.gov/dataset/city-employee-salary-data | 2019-2025 (2025: 9,057 rows) | agency, title, OT, other, salary/rate, hire date, FT/PT; names | yes | Gross, overtime and payouts with title, full or part time and start date, 2019 on |
| 56 | Wyoming | https://ai.wyo.gov/divisions/human-resources/consultative-services/compensation/pay-tables-salary-averages | 2024-2026 | title, salary/rate | partial | Average salary by classification (Google Drive files), no agency detail |
| 5613900 | Cheyenne | https://www.cheyennecity.org |  | none | no | Not published: no employee payroll or salary data was found on the city's sites or open data portal. |

## Build order

Ranked by the data first (tier A: several years with pay split into regular, overtime and other; tier B: several years with one pay figure or a rate; tier C: a single snapshot), then by residents (Census 2024 estimates from `data/places/`). Minnesota is already the model and is listed where its data ranks.

1. New Jersey (34), tier A, 9,506,354 residents: Quarterly year-to-date regular, overtime and other pay by agency, section and title, 2010 on.
2. New York City (3651000), tier A, 8,596,825 residents: Base salary, regular and overtime pay and hours, other pay, start date, FY2014 on.
3. Massachusetts (25), tier A, 7,138,560 residents: Yearly rows with base, overtime, buyout and other pay by department and title, 2010 on.
4. Minnesota (27), tier A, 5,797,405 residents: Yearly workbooks with regular, overtime and other pay; the existing Minnesota site uses them.
5. Los Angeles (0644000), tier A, 3,872,710 residents: Regular, overtime and other pay by department, title and employment type, 2017 on (2013 on with the legacy set).
6. Connecticut (09), tier A, 3,674,449 residents: Paycheck rows with regular, overtime and other pay, annual rate, hire date and full or part time, 2015 on.
7. Utah (49), tier A, 3,502,983 residents: Pay lines by department, title and pay category on the State Auditor's site (app endpoints).
8. Chicago (1714000), tier A, 2,726,332 residents: Current roster with full or part time plus payroll costing by pay element and year.
9. Houston TX (4835000), tier A, 2,385,800 residents: Base, overtime and other pay, salary, dates and full or part time by department and pay grade, 2018 on.
10. Philadelphia (4260000), tier A, 1,572,735 residents: Quarterly base, overtime and other pay by department and title, 2019 on.
11. San Francisco (0667000), tier A, 820,945 residents: Salaries, overtime, other pay and benefits by department and job, 2013 on; no names.
12. Louisville (Louisville/Jefferson County Metro) (2148003), tier A, 794,166 residents: Regular, overtime, incentive and other pay by department and title, 2021 on.
13. Nashville TN (Metropolitan Government of Nashville and Davidson County) (4752004), tier A, 736,623 residents: Regular, overtime, supplemental, longevity and other pay by unit and job class, FY2015 on.
14. Las Vegas (3240000), tier A, 675,152 residents: Base, overtime, longevity and other pay by organization and job, 2016 on.
15. Boston MA (2507000), tier A, 674,311 residents: Regular, overtime, detail, injured and other pay by department and title, 2011 on.
16. Vermont (50), tier A, 646,521 residents: Pay, overtime and other pay by agency, department and title, FY2009 on.
17. Milwaukee (5553000), tier A, 563,322 residents: Gross, overtime and payouts with title, full or part time and start date, 2019 on.
18. Sacramento (0664000), tier A, 534,834 residents: Earnings lines with codes by department, division and title, 2021-2023 only; terms accepted by the owner.
19. Salt Lake City (4967000), tier A, 217,834 residents: Pay lines by department and title on Transparent Utah (State Auditor).
20. Illinois (17), tier B, 12,703,033 residents: Current roster with title, pay rate and year-to-date gross; history only for post-2011 hires.
21. Missouri (29), tier B, 6,243,544 residents: Yearly gross pay by agency and title, 2007 on; no overtime split.
22. Oregon (41), tier B, 4,265,324 residents: Annual salary rate by agency and classification with full or part time, FY2015 on; no earnings.
23. New Mexico (35), tier B, 2,126,774 residents: Positions (filled and vacant) with title, organization, hire date and salary, FY2011 on.
24. Phoenix (0455000), tier B, 1,662,324 residents: Yearly total compensation by department and title, 2016 on.
25. Charlotte (3712000), tier B, 944,053 residents: Quarterly annual rates by department and title with full or part time.
26. Baltimore MD (2404000), tier B, 570,053 residents: Annual salary, gross pay and hire date by agency and title, FY2011 on.
27. Seattle (5363000), tier C, 773,205 residents: One snapshot of hourly rates by department and title.
28. District of Columbia (11), tier C, 691,310 residents: One snapshot (2024) with title, agency, grade, rate and hire date; no earnings.
29. Memphis TN (4748000), tier C, 614,222 residents: One snapshot of salary or hourly rate by division and title.

Partial places, for a reduced section (headcount or pay totals without the full split), by residents:

- Texas (48), 31,318,578 residents: State Auditor FTE and turnover reports by agency (HTML/PDF).
- New York (36), 20,001,419 residents: Filled positions by agency and title (grade only); authorities and MTA pay rows.
- Washington (53), 7,927,958 residents: 2010-2013 salaries by agency and title only; the current file is by email request.
- Maryland (24), 6,245,314 residents: FTE counts by agency, unit and program, FY2017 on; no pay.
- Colorado (08), 5,988,502 residents: CDOT only: payroll by job title and year.
- Oklahoma (40), 4,097,758 residents: Monthly pay by agency and pay type (regular, overtime and so on); no job titles.
- Dallas TX (4819000), 1,331,299 residents: Citywide per-pay-period totals to 2019 only.
- Delaware (10), 1,050,123 residents: Budgeted positions by agency only.
- Austin TX (4805000), 998,607 residents: Headcount by department and title by year; no pay.
- Wyoming (56), 586,722 residents: Average salary by classification (Google Drive files), no agency detail.
- Kansas City MO (2938000), 516,539 residents: Filled positions by department at five dates; no pay.
- Mesa (0446000), 514,789 residents: Payroll postings by department inside the checkbook; no roster.

## Notable blocks and decisions for the owner

- **robots.txt names Claude's agents**: California's State Controller (publicpay.ca.gov and gcc.sco.ca.gov, which would also cover Los Angeles, San Diego, San Jose, San Francisco, Fresno and Sacramento) and data.iowa.gov disallow ClaudeBot, anthropic-ai and Claude-Web. Anchorage's muni.org and Salt Lake City's slc.gov do the same (Salt Lake City is still buildable through the State Auditor's Transparent Utah).
- **robots.txt disallows everyone**: Alaska's Socrata host, Kansas (KanView), Rhode Island, South Dakota, Wisconsin, Louisiana's `/stateEmployees/`, Albuquerque's data.cabq.gov, Columbus's City Auditor, and Florida's payroll file host (dms-media.ccplatform.net).
- **Bot blocks**: Maine (CloudFront, although its yearly files with regular and overtime pay are among the best), New Hampshire (Akamai), Mississippi (Cloudflare), Arkansas's export (AWS WAF), Arizona's hr.az.gov (Cloudflare) and the city sites of Wilmington, Atlanta, Wichita, Omaha, Newark and San Antonio.
- **Terms or a disclaimer to accept**: Virginia Beach's salary table says using the data means agreeing to its conditions, use at your own risk and a required disclaimer (Sacramento ruling: owner's call). Open Georgia makes the user accept a disclaimer first. Sacramento's payroll falls under the City terms the owner already accepted on December 14, 2026.
- **Form-only or app-only routes**: Pennsylvania (POST service), Virginia (POST queries), Indiana, Kentucky, South Carolina, Tennessee and Indianapolis (Indiana Gateway) are one search at a time; Idaho, Montana, North Dakota and West Virginia are browser apps (OpenGov, Tableau, Cognos). Washington sends its current file only on request by email.
- **Licenses to note**: Charlotte is CC BY-NC-SA 4.0 and Mesa CC BY-NC-SA 3.0 (non-commercial); Vermont is ODbL; DC, Los Angeles and Utah are CC BY 4.0; Houston is ODC-By; Boston, San Francisco and Louisville are PDDL. Phoenix's and Milwaukee's licenses can't be read (Cloudflare Turnstile on the pages; the download links work). New York City's Open Data Terms of Use were not read and should be before building.
- **App endpoints**: Utah and Salt Lake City come from Transparent Utah's own JSON endpoints (static files on storage.googleapis.com for the State, a query service for other entities). Neither host has a robots.txt, and the site is CC BY 4.0, but the endpoints are not a documented API; the owner may want to confirm them the way `docs/operations.md` reviews APIs.
- **Third-party sites not used**: SeeThroughNY (New York), transparentnevada.com (Nevada) and news outlets' Texas salary databases are not official sources.
- **Coverage caveats**: city payrolls include utilities, airports and (Boston, New York City) schools in some places; Los Angeles includes Water and Power, Harbor and Airports. Several sets are snapshots of rates, not earnings (DC, Seattle, Memphis, Oregon, Charlotte). Sacramento stops at 2023 and DC's snapshot dates from 2024.

## Owner decisions (December 14, 2026)

- **Utah and Salt Lake City:** allowed. The site owner approved reading the JSON feeds that the official transparency pages themselves load, by plain GET, where robots.txt allows them and there's no login, form or terms gate. This is an exception for these two places only.
- **Virginia Beach:** the owner accepted the City's open-data terms, which treat use of the data as acceptance. Build it and record the acceptance in the sources and in data/checkbooks/LICENSES.md style notes, as done for Sacramento.
- **Open Georgia:** the owner accepted its disclaimer. Agents still may not click, script or POST anything to get past it. Build Georgia only if the data can be fetched by plain GET without the disclaimer step (record the owner's acceptance in sources). If the files sit behind the click or a session cookie, leave it blocked with that reason.
