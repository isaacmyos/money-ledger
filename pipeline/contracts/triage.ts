// The triage of every place the inventory lists with machine-readable contract data
// (data/inventory/*.json, item `contracts`), checked December 17, 2026: robots.txt (with any group
// naming Claude's agents), the terms, the format and fields, the years and when the data last
// changed, and the verdict. record.ts writes it into each place's inventory item and, for the
// places a reader should hear about, into data/gaps.json (dataset "contracts").
import type { GapReason } from "../../schema/gaps.ts";

export type Verdict = "built" | "held" | "refused" | "not_usable" | "not_built";

export interface ContractsTriage {
  placeId: string;
  robots: string;
  terms: string;
  format: string;
  fields: string;
  years: string;
  updated: string;
  verdict: Verdict;
  why: string;
  /** What readers see, for a place whose data isn't shown and should say why. */
  gap?: { reason: GapReason; text: string; links: { label: string; url: string }[] };
}

export const TRIAGE_DATE = "2026-12-17";

const SODA_ROBOTS =
  "allowed: the portal's robots.txt has no group naming Claude's agents and doesn't disallow /resource/ or /api/views/metadata/";
const ARCGIS_ROBOTS =
  "allowed: the ArcGIS host answers robots.txt with HTTP 403, read as no robots.txt (RFC 9309)";

export const TRIAGE: readonly ContractsTriage[] = [
  {
    placeId: "34",
    robots: SODA_ROBOTS,
    terms:
      "no license on the dataset; nj.gov's Use Policy asks nothing of the user (docs/data-terms.md, class A)",
    format: "Socrata ubnu-tqu7 (YourMoney Agency Purchasing), 660,425 rows",
    fields:
      "fiscal_year, fy_through_date, department_agency_desc, commodity_sector_desc, vendor_name, ytd_amt",
    years: "FY2004-FY2026, year-end snapshots; FY2026 also in quarterly snapshots",
    updated: "2026-09-03",
    verdict: "built",
    why: "Purchasing (spent, obligated and set aside) by fiscal year, agency, commodity sector and vendor; year-end figures FY2016-FY2026, FY2026 marked not final",
  },
  {
    placeId: "1714000",
    robots: SODA_ROBOTS,
    terms:
      "City of Chicago Data Terms of Use: indemnity, duty to defend and a required disclaimer; class B, accepted by the site owner on December 15, 2026",
    format: "Socrata rsxa-ify5 (Contracts), 189,547 rows",
    fields:
      "approval_date, start_date, end_date, department, vendor_name, award_amount, procurement_type, contract_type, revision_number",
    years: "1993 to date, updated daily",
    updated: "2026-12-16",
    verdict: "built",
    why: "Contracts and modifications by approval year, 2015-2026 shown",
  },
  {
    placeId: "0667000",
    robots: SODA_ROBOTS,
    terms:
      "PDDL 1.0 on the dataset; DataSF Terms of Use bind by download with an indemnity; class B, accepted by the site owner on December 15, 2026",
    format: "Socrata cqi5-hm2d (Supplier Contracts), 50,552 rows (one per project-team supplier)",
    fields:
      "contract_no, term_start_date, term_end_date, department, prime_contractor, project_team_constituent, contract_type, purchasing_authority, agreed_amt, consumed_amt, pmt_amt",
    years: "contracts in the City's system since July 1, 2017",
    updated: "2026-12-14",
    verdict: "built",
    why: "Prime contractors' rows by fiscal year of the term start, FY2018-FY2027",
  },
  {
    placeId: "2507000",
    robots:
      "allowed: the CKAN Action API is on the reviewed API list (pipeline/lib/robots.ts); no group names Claude's agents",
    terms:
      "license not specified on Analyze Boston; the City of Boston Terms of Use bind by use with an indemnity; class B, accepted by the site owner on December 15, 2026",
    format:
      "CKAN DataStore resource fe05fdc4-ea9d-43b1-a3cc-a87b55c1d6d5 (City of Boston Contract Awards), 23,765 rows, one per contract",
    fields:
      "fy_cntrct_begin_dt, cntrct_hdr_cntrct_id, dept_tbl_descr_3_digit, vendor_name1, amt_cntrct_max, procurement_or_other_category, contract_method_subcategory, MBE/WBE flags",
    years: "FY2019 to FY2027 Q1, updated quarterly",
    updated: "2026-11-13",
    verdict: "built",
    why: "Award values (the most a supplier can be paid) by fiscal year of the begin date",
  },
  {
    placeId: "2622000",
    robots: ARCGIS_ROBOTS,
    terms:
      "no license on the item; the City of Detroit data portal disclaimer has users waive claims and hold the City harmless; class B, accepted by the site owner on December 15, 2026",
    format:
      "ArcGIS feature layer OCP_Procurement_Contracts, 6,123 rows (2,084 contracts, the rest purchase orders)",
    fields:
      "number, description, supplier, amount, status, start_date, end_date, po_type, contract_link; no department",
    years: "open contracts only (the list the City keeps now), updated weekly",
    updated: "2026-12-17",
    verdict: "built",
    why: "Open contracts as one list; purchase orders under them left out",
  },
  {
    placeId: "0666000",
    robots:
      "allowed: seshat.datasd.org answers robots.txt with HTTP 403, read as none; data.sandiego.gov's robots.txt allows the dataset page",
    terms:
      "ODC-PDDL on the dataset, but the data portal's Terms of Use (https://data.sandiego.gov/help/guides/terms/) say downloading or using the data is acceptance of a legal agreement with the City (warranty exclusion, limitation of liability and indemnity). data.sandiego.gov is not among the hosts the owner accepted (docs/data-terms.md lists www.sandiego.gov only)",
    format: "CSV goods_and_services_contract_spend_datasd.csv, 1,556 rows",
    fields:
      "contract_department_name, ariba_parent_contract, contract_vendor_name, contract_title, contract_start_date, contract_expiration_date, total_contract_value, contract_spent_value",
    years: "contracts starting 2016 to 2026, expired ones included",
    updated: "2026-12-15",
    verdict: "held",
    why: "Held on the portal's terms, which bind by download; the owner's call. The file was read once during triage before the terms were (the scratch copy was deleted and nothing was built from it)",
    gap: {
      reason: "terms_required",
      text: "San Diego publishes its contracts as a downloadable file, but the City's open data terms say that downloading the data means agreeing to them, and this site hasn't accepted those terms.",
      links: [
        {
          label: "San Diego's goods and services contracts",
          url: "https://data.sandiego.gov/datasets/goods-and-services-contract-spend/",
        },
      ],
    },
  },
  {
    placeId: "11",
    robots: "allowed: maps2.dcgis.dc.gov has no robots.txt (HTTP 404)",
    terms:
      "CC BY 4.0 on the item; dc.gov's data terms ask only lawful use (docs/data-terms.md, class A)",
    format: "ArcGIS MapServer table 37 (PASS Contracts), 52,666 rows for 11,096 contract numbers",
    fields:
      "AWARDDATE, FISCALYEAR, CONTRACTAMOUNT, AGENCY_NAME, SUPPLIER, PROCUREMENTMETHODDESCRIPTION, CONTRACTNUMBER, DOCUMENTVERSION, CONTRACTSTATUS",
    years: "awards of $100,000 or more, FY2005-FY2027",
    updated: "2026-12-17",
    verdict: "not_usable",
    why: "Each version and option year of a contract is a row repeating the contract's full amount (up to 504 rows for one contract), and DC Supply Schedule and IDIQ awards carry ceilings of $10 billion each, so sums by year (FY2019: $76.8 billion) can't be read as the District's contracting",
    gap: {
      reason: "incomplete",
      text: "The District publishes its contract awards, but each renewal and change repeats a contract's full value, and its supply schedules carry ceilings of $10 billion each, so the amounts can't be added up honestly.",
      links: [
        {
          label: "Open Data DC: Contracts from PASS",
          url: "https://opendata.dc.gov/datasets/dc4071b2f5fc47519ead7bc3e90ff180",
        },
      ],
    },
  },
  {
    placeId: "3651000",
    robots: SODA_ROBOTS,
    terms:
      "Public Domain on the dataset; NYC Open Data's Terms of Use answer with an Akamai 403 (docs/data-terms.md, class C)",
    format: "Socrata qyyg-4tf5 (Recent Contract Awards, City Record notices), 54,222 award notices",
    fields:
      "start_date, agency_name, vendor_name, contract_amount, selection_method_description, category_description, short_title (plus agency contact names and emails, not used)",
    years: "2003 to date, updated daily",
    updated: "2026-12-16",
    verdict: "not_usable",
    why: "Amounts are typed into each notice and include impossible values ($96.1 trillion in one 2021 notice, $857 billion in 2024, $101 billion in 2012), so yearly totals can't be trusted; the contract register is Checkbook NYC, a search",
    gap: {
      reason: "incomplete",
      text: "The City's list of contract award notices carries amounts typed into each notice, including one of $96 trillion, so it can't be added up honestly. Checkbook NYC holds the City's contract register as a search.",
      links: [
        {
          label: "NYC Open Data: Recent Contract Awards",
          url: "https://data.cityofnewyork.us/d/qyyg-4tf5",
        },
        { label: "Checkbook NYC", url: "https://www.checkbooknyc.com/" },
      ],
    },
  },
  {
    placeId: "10",
    robots: SODA_ROBOTS,
    terms: "Public Domain; the Open Data Portal Terms of Service are a plain disclaimer (class A)",
    format:
      "Socrata xxed-9nm8 (Current Contracts), ey64-me86 (Archived Contracts), sifm-293u and 75y3-eci7 (central contract spend)",
    fields:
      "contract number, title, agency, UNSPSC, effective and expiration dates, URL; no award value. The spend datasets: vendor, total_spend by month",
    years: "current and archived contracts; spend FY2023 on",
    updated: "2026-12-15",
    verdict: "not_usable",
    why: "The contract lists carry no dollar values, and the spend datasets are payments under statewide contracts (payments are the checkbook's)",
    gap: {
      reason: "incomplete",
      text: "Delaware publishes its current and archived contracts without their dollar values; what it spends under statewide contracts is payments, which this site's Payees tab already counts.",
      links: [
        {
          label: "Delaware Open Data: Current Contracts",
          url: "https://data.delaware.gov/d/xxed-9nm8",
        },
      ],
    },
  },
  {
    placeId: "3240000",
    robots: ARCGIS_ROBOTS,
    terms:
      "no license on the item; the open data site doesn't answer, so its terms can't be read (class C)",
    format: "ArcGIS feature layer Purchasing_Contracts__view, 3,495 rows",
    fields:
      "Project_Number, Project_Name, Supplier_Name, Award_Date, Termination_Date, Estimated_Project_Completion; no contract value",
    years: "awards since about 2019",
    updated: "unknown",
    verdict: "not_usable",
    why: "No contract value field",
    gap: {
      reason: "incomplete",
      text: "Las Vegas publishes its contract awards with their suppliers and dates but without their dollar values, so they can't be totaled.",
      links: [],
    },
  },
  {
    placeId: "0446000",
    robots: SODA_ROBOTS,
    terms:
      "CC BY-NC-SA 3.0 US; the portal's license agreement binds by use with an indemnity; class B, accepted by the site owner on December 15, 2026",
    format:
      "Socrata u5x3-dvhs (Business Services - Purchases, 360,459 rows), hg2m-z9cr (Purchases Against Contracts, 500,503 rows), dfcn-ivuc (solicitations)",
    fields:
      "award document, department, fiscal year, procurement type, reporting code, cited authority, amount, vendor city and state; no vendor name",
    years: "FY2018 on",
    updated: "2026-07-28",
    verdict: "not_usable",
    why: "No vendor names in the purchase datasets, so the largest vendors can't be shown; by department and procurement type alone could be built later",
    gap: {
      reason: "no_payee_names",
      text: "Mesa publishes its purchases and purchases against contracts with departments and amounts, but without the vendors' names.",
      links: [
        {
          label: "Mesa open data: Business Services purchases",
          url: "https://data.mesaaz.gov/d/u5x3-dvhs",
        },
      ],
    },
  },
  {
    placeId: "50",
    robots:
      "refused: spotlight.vermont.gov's robots.txt disallows ClaudeBot, Claude-Web and anthropic-ai from the whole site. data.vermont.gov (allowed) holds only stale copies",
    terms: "data.vermont.gov: ODbL 1.0 (class A)",
    format:
      "Spotlight contracts for service lists by fiscal year (HTML); Socrata gxma-s4gw (2014 to 2017) and dz5q-8uqb (contracts executed in FY2022-FY2023)",
    fields:
      "business unit, contract, vendor number, start and expiry dates, maximum amount, amount expended, process, type; vendor_name holds vendor numbers",
    years: "Spotlight FY2014-FY2026; the open data copies stop in 2017 and 2023",
    updated: "2024-01-09 (dz5q-8uqb)",
    verdict: "refused",
    why: "The current lists are on a site whose robots.txt disallows Claude's agents; the open data copies are stale and name vendors only by number",
    gap: {
      reason: "rules_disallow",
      text: "Vermont's current contract lists are on its transparency website, whose rules for automated tools don't allow collecting them; the copies on the State's open data portal stopped updating.",
      links: [
        {
          label: "Vermont Spotlight: contracts for service",
          url: "https://spotlight.vermont.gov/node/211",
        },
      ],
    },
  },
  {
    placeId: "55",
    robots: "refused: openbook.wi.gov's robots.txt disallows every path for all agents",
    terms: "not read: the site may not be visited by a program",
    format: "OpenBook Wisconsin contracts and purchase orders search with an export",
    fields: "by agency or vendor (from the inventory)",
    years: "by fiscal year",
    updated: "unknown",
    verdict: "refused",
    why: "robots.txt disallows all",
    gap: {
      reason: "rules_disallow",
      text: "Wisconsin's OpenBook lists the State's contracts and purchase orders, but the site's rules for automated tools don't allow collecting them.",
      links: [
        { label: "OpenBook Wisconsin: contracts", url: "https://openbook.wi.gov/Contracts.aspx" },
      ],
    },
  },
  {
    placeId: "2938000",
    robots: SODA_ROBOTS,
    terms:
      "Creative Commons 1.0 Universal (public domain dedication) on the dataset; the portal's terms carry an indemnity; class B, accepted by the site owner on December 15, 2026",
    format: "Socrata c46m-hv6s (List of KCMO City Contracts), 5,848 rows, one per contract",
    fields:
      "contract_number, department, project_id, contract_amount, contract_date, vendor, description (a contract type)",
    years:
      "contract dates 2006 to April 2024; fewer in early years, as a list of current contracts would have",
    updated: "2023-11-10",
    verdict: "not_usable",
    why: "Not updated since November 2023, and the dataset has no description of its fields, so neither the year a contract counts in nor what its amount is can be stated",
    gap: {
      reason: "incomplete",
      text: "The City's list of contracts was last updated in November 2023 and doesn't say what its dates and amounts stand for, so it isn't shown here.",
      links: [
        {
          label: "KCMO open data: List of City Contracts",
          url: "https://data.kcmo.org/d/c46m-hv6s",
        },
      ],
    },
  },
  {
    placeId: "0664000",
    robots: ARCGIS_ROBOTS,
    terms: "the City's Open Data Terms of Use, accepted by the site owner on December 14, 2026",
    format: "ArcGIS feature layer CCMContracts (City Clerk contract index), 95,811 rows",
    fields:
      "CONTRACT_DATE, CONTRACT_NUMBER, OTHER_PARTY, PROJECT_NAME, PROJECT_AMOUNT, DEPARTMENT; no field descriptions",
    years: "1990s to 2026; one date in the year 2993",
    updated: "2026-08-12",
    verdict: "not_usable",
    why: 'The item describes it as the contracts the City Clerk has on file, expired ones included, for use when making public records requests; it defines neither PROJECT_AMOUNT nor CONTRACT_DATE. 91,084 of 95,811 rows (about $45.4 billion) carry the department "City Clerk", the office that files them, and supplemental agreements are rows of their own whose amounts may or may not repeat the contract\'s, so no total can be stated honestly',
    gap: {
      reason: "incomplete",
      text: "Sacramento publishes the City Clerk's index of contracts on file, for public records requests, but it doesn't say what its amounts and dates stand for, and nearly every contract is filed under the City Clerk rather than the department that made it.",
      links: [
        {
          label: "City of Sacramento Contracts",
          url: "https://data.cityofsacramento.org/datasets/4c3b01938d2b4f559a6d8cfaee893f8b",
        },
      ],
    },
  },
  {
    placeId: "22",
    robots:
      "allowed: checkbook.la.gov disallows only /stateEmployees/; no group names Claude's agents",
    terms:
      "no terms or license linked from checkbook.la.gov; www.doa.la.gov has a disclaimer only (docs/data-terms.md, class A)",
    format:
      "Excel: Act 589 annual report source data, one workbook a fiscal year (FY2020-FY2024 posted; FY2018, FY2019 and FY2025 not), with a Sum row; the annual report (PDF) for each year",
    fields:
      "PO Number, Contract Num, Service Type, Service Type Name, Department Name, Vendor, Full Vendor Name, Published Text, Total Amount, Total Count",
    years:
      "FY2021-FY2024 add up to their annual reports to the contract and the dollar; FY2020's file doesn't (3,089 and $12,751,312,412 against 3,107 and $12,754,823,581)",
    updated: "2025-03-19 (FY24 file)",
    verdict: "built",
    why: "Built: contracts and amendments the Office of State Procurement approved, by fiscal year, FY2021-FY2024. The annual report defines the measure (contracts and amendments approved in the year, La. R.S. 39:1567(B)); the source data carries an amendment's change (no-cost amendments $0, reductions below zero), and each year's rows equal the report's Overview totals",
  },
  {
    placeId: "41",
    robots: SODA_ROBOTS,
    terms:
      "OregonBuys report: no license; State of Oregon terms bind by use with an indemnity; class B, accepted by the site owner on December 15, 2026",
    format:
      "Socrata qyug-f2km (OregonBuys purchases and contracts, FY2022-FY2026, 122,278 rows); 6e9e-sfc4 and 8izy-bwhd (ORPIN, FY2015-FY2021); agency datasets (Treasury, Lottery, Judicial)",
    fields:
      "po_nbr, release_nbr, po_type, org_name, discipline_type, vendor_name, purchase_order_total_amount, blanket_dollar_limit, sent_date; the column notes say which amount each record type uses",
    years: "OregonBuys from July 2022 (FY2023); ORPIN FY2015-FY2021, with every amendment as a row",
    updated: "2026-12-04",
    verdict: "built",
    why: "Purchases (every record type but master blanket contracts, whose limits would count the same spending again) by fiscal year of the published date, FY2023-FY2027",
  },
  {
    placeId: "53",
    robots: SODA_ROBOTS,
    terms:
      "Public Domain on the older years' datasets, none on FY2025's; the portal sets no State terms (class A)",
    format:
      "Socrata, one dataset per fiscal year (FY2014, FY2017, FY2018, FY2021-FY2025); FY2025 (6fx9-ncas) has 91,421 rows for 53,596 contract numbers, every column text",
    fields:
      "agency, contract number and amendment, contractor, purpose, effective and performance dates, federal, state and other amounts, cost of contract, procurement type; no column descriptions and no dataset description beyond its title",
    years:
      "FY2014-FY2025, with years missing; each year lists the contracts in effect, from 2010 on, so one contract appears in many years",
    updated: "2025-11-12 (FY2025)",
    verdict: "not_usable",
    why: 'No definition of any column. 39,824 of FY2025\'s 91,421 rows are amendments, and an amendment row carries the contract\'s amended total, not its change (one notes "Contract is increased by $100,000.00" with a cost of $250,000), so rows can\'t be added; amounts are typed text ("$68.00 hourly rate", "TBD", "WO Based"), and each year\'s list repeats every contract still in effect',
    gap: {
      reason: "incomplete",
      text: "Washington publishes each year's list of agency contracts, but each list repeats every contract still in effect, each amendment repeats a contract's amended total, and some amounts are typed as words or hourly rates, so the lists can't be added up honestly.",
      links: [
        {
          label: "Agency Contracts Fiscal Year 2025",
          url: "https://data.wa.gov/d/6fx9-ncas",
        },
      ],
    },
  },
  {
    placeId: "4260000",
    robots: "allowed: raw.githubusercontent.com has no robots.txt (HTTP 404); github.com git reads",
    terms:
      "City of Philadelphia data terms bind by browsing with a hold-harmless; class B, accepted by the site owner on December 15, 2026. The repository has no license file",
    format:
      "Quarterly CSV snapshots in the CityOfPhiladelphia/contracts repository (gh-pages): 29 professional services files (FY-2013-Q4 to FY-2020-Q4) and 9 commodities files (FY2014Q1 to FY2016Q1)",
    fields:
      "original_contract_id, current_item_id, department_name, vendor, contract_structure_type, short_desc, start_dt, end_dt, days_remaining, amt, tot_payments",
    years:
      "professional services to June 2020, commodities to September 2015; the repository's last commit is April 1, 2021",
    updated: "2021-04-01",
    verdict: "not_usable",
    why: "The file list, read from the repository's tree on December 17, 2026 (the GitHub API is not open to this session; an anonymous git read of the public repository was used instead), ends with fiscal 2020's fourth quarter for professional services and fiscal 2016's first for commodities, and nothing has changed since April 2021. Each quarter is a snapshot of contracts then active (days_remaining), so quarters overlap and can't be added",
    gap: {
      reason: "incomplete",
      text: "Philadelphia's contract files stopped in June 2020 for professional services and in 2015 for supplies, and each quarterly file repeats the contracts still active, so they aren't shown.",
      links: [
        {
          label: "OpenDataPhilly: Professional Services Contracts",
          url: "https://www.opendataphilly.org/datasets/professional-services-contracts/",
        },
      ],
    },
  },
  {
    placeId: "4805000",
    robots: SODA_ROBOTS,
    terms:
      "Public Domain; City of Austin Open Data Terms of Use ask only credit and no re-identification (class A)",
    format: "Socrata 84ih-p28j (Contracts), 625 vendor lines for 341 contracts",
    fields:
      "doc_id, doc_dscr, ma_prch_lmt_am (authorized limit), ma_itd_ord_am, efbgn_dt, brd_awd_dt, rpt_dscr, cat_dscr, lgl_nm; department as a code only; columns undefined, the dataset's description defines the limit",
    years: "active contracts only (start dates 2008-2024), updated weekly",
    updated: "2026-12-07",
    verdict: "built",
    why: "Built: the active contracts as one list, each counted once at its authorized limit (every contract's vendor lines carry one limit, checked on the publisher's server); 56 contracts shared by several vendors are not put under a vendor's name",
  },
  {
    placeId: "2404000",
    robots: "allowed: no group names Claude's agents",
    terms: "no license on the item; no terms found (class A)",
    format:
      "ArcGIS feature layer Baltimore_CityContracts_Bureau_of_Purchases_Department_of_Finance, 1,193 rows",
    fields:
      "PO_Number, Short_Description, Vendor_Name, Blanket_Begin_Date, Blanket_End_Date, Department_Allowed_to_Purchase, Blanket_Dollar_Limit, Dollar_Amt_Spent_to_Date, Dollars_Left",
    years: "one list; end dates from April 2021 to 2036",
    updated:
      "2023-05-25 (the layer's last data edit; the item's page was changed January 27, 2025)",
    verdict: "not_usable",
    why: "A list of Bureau of Purchases blanket contracts last changed May 25, 2023, which mixes contracts that had already ended with open ones and leaves out professional services and construction (the item's description); it is neither a list of open contracts on a date nor awards by year",
    gap: {
      reason: "incomplete",
      text: "Baltimore's list of the Bureau of Purchases' blanket contracts was last changed in May 2023, mixes ended contracts with open ones, and leaves out professional services and construction, so it isn't shown.",
      links: [
        {
          label: "Baltimore City Contracts, Bureau of Purchases",
          url: "https://data.baltimorecity.gov/datasets/13afa0cddb4a4e0aab9457a6f47a35fa",
        },
      ],
    },
  },
  {
    placeId: "4459000",
    robots: SODA_ROBOTS,
    terms: "no license; no terms beyond a privacy policy (class A)",
    format: "Socrata 425y-pm5m (City and School Department Purchase Orders), 243,290 rows",
    fields:
      "district (City or School District), po_number, po_line_nbr, po_date, line_description, quantity, unit_price, vendor_name; no amount, no department, and no description of po_line_nbr, po_date, quantity or unit_price",
    years: "FY2020 on, updated daily",
    updated: "2026-12-14",
    verdict: "not_usable",
    why: "No amount column: a line's amount would be our own product of quantity and unit price, and the dataset doesn't say how changed or cancelled orders appear; the City and the school district are mixed with no department, and the publisher gives no totals to check against",
    gap: {
      reason: "incomplete",
      text: "Providence publishes its purchase order lines with quantities and unit prices but no amounts or departments, and doesn't say how changed or cancelled orders appear, so they can't be added up honestly.",
      links: [
        {
          label: "City and School Department Purchase Orders",
          url: "https://data.providenceri.gov/d/425y-pm5m",
        },
      ],
    },
  },
  {
    placeId: "4835000",
    robots: "allowed: no group names Claude's agents",
    terms:
      "ODC-By on datasets; the portal's Terms of Use answer with a Cloudflare challenge (class C)",
    format: "XLSX on CKAN (All City of Houston Procurement Contracts)",
    fields: "not read",
    years: "uploaded June 9, 2023",
    updated: "2023-06-09",
    verdict: "not_built",
    why: "Not built: a single file last uploaded in 2023, on a portal whose terms can't be read",
  },
  {
    placeId: "5010675",
    robots: ARCGIS_ROBOTS,
    terms: "not read",
    format: "ArcGIS feature layer (Threshold Purchases), 23 rows",
    fields: "threshold purchases only",
    years: "",
    updated: "unknown",
    verdict: "not_built",
    why: "Not built: 23 threshold purchases are not a contract register",
  },
];

/** A reader's sentence for a place that publishes contracts only as pages, documents or a search. */
export function searchOnlyText(name: string, format: string): string {
  const how =
    /search|app\b|database|dashboard|eva|commbuys|epro|peoplesoft|salesforce|business ?objects|hiepro|marketplace|ionwave|bonfire|contract board|management system/i.test(
      format,
    )
      ? "through a search on its website"
      : /pdf/i.test(format)
        ? "in PDF documents"
        : "on web pages";
  return `${name} publishes its contracts only ${how}, not as a data file that can be downloaded and added up.`;
}
