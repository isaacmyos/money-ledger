// Delaware's Workforce layer: the Office of Management and Budget's "Annual Appropriated Expense and
// Positions Budgets" on the State's open-data portal (data.delaware.gov, Socrata dataset 2fby-ie7g).
// Read on December 16, 2026, from the dataset's metadata (/api/views/metadata/v1/2fby-ie7g and
// /api/views/2fby-ie7g.json) and its rows:
//
// - Name "Annual Appropriated Expense and Positions Budgets"; attribution "Office of Management and
//   Budget, Budget Development and Planning" (link https://budget.delaware.gov/budget); category
//   Government and Finance; no license marked; data last updated July 31, 2025; "Temporal Coverage:
//   Fiscal Year 2016 – current", "Annually updated in July". Description: "The multi-year dataset
//   contains appropriated budgets for expense and positions effective July 1 through June 30
//   annually. This data reflects funding as enacted in the final operating budget acts by the
//   Delaware General Assembly and signed by the Governor. Data provided in this portal differ from
//   Section 1 of the Operating Budget Act, if the operating budget for that fiscal year was amended
//   by a subsequent appropriation act (e.g. Grant-in-Aid Act)." and "The position budget data
//   contains full-time equivalent (FTE) counts by fund type: General Funds, Appropriated Special
//   Funds, Non-appropriated Special Funds, and Transportation Trust Funds."
// - Columns: fiscalyear, budgettype ("EXP" dollars, "POS" positions: "Full-time Equivalent (FTE)"),
//   deptid (six digits: two for the department, four for the appropriation unit (APU), six for the
//   internal program unit (IPU)), department, apu, ipu, appropriation ("Positions" on every POS
//   row), fund (GF, ASF, NSF, TFO, TFC) and amount ("POS - FTEs authorized", up to two decimals).
//   No names, people, job titles, pay, pay rates, hire dates, schedule or appointment type.
//
// No state-employee pay file: the portal's catalog (searched December 16, 2026, for payroll, salary,
// salaries, compensation, employee, employees, wages, position, positions, headcount, workforce and
// staff) has no employee pay dataset. The Department of Education's "Educator Average Salary"
// (rv4m-vy79) and "Educator Salary Distribution" (5tvj-rx46) are by school year and cover the staff
// of school districts and charter schools, already aggregated; they aren't the State government's
// employees, so they aren't used.
//
// Robots (checked December 16, 2026, with the project's User-Agent): data.delaware.gov's robots.txt
// has one group, "User-agent: *", with "Crawl-delay: 1" and Disallows for catalog searches
// (/browse, /catalog, /facet, /page with query strings), /OData.svc/, /api/odata/, /api/collocate*,
// /login, /tiles/ and a few others; /resource/ and /api/views/ aren't among them. No group names
// our agent or any of Claude's (ClaudeBot, Claude-User, Claude-SearchBot, Claude-Web,
// anthropic-ai). The SODA endpoint answers directly: no login, form, banner or click-through.
// legis.delaware.gov (the operating budget acts, for the cross-check) answers /robots.txt with a
// redirect to its 404 page: no robots.txt. 1.5 seconds between requests.
//
// Terms: docs/data-terms.md lists data.delaware.gov and legis.delaware.gov as class A. The portal's
// Terms of Service (https://opendatacouncil.delaware.gov/open-data-portal-terms-of-service/, read
// December 16, 2026) are a plain disclaimer: data "made available on an 'as is' basis", and "The
// State shall assume no liability for" errors or use; they ask nothing of the user. The Socrata
// platform's own terms (Tyler Technologies) are listed once in docs/data-terms.md as "B (platform)";
// the owner accepted every class-B host's terms on December 15, 2026.

export const DE = {
  code: "de",
  placeId: "10",
  name: "Delaware",
  publisher: "Delaware Office of Management and Budget",
  host: "https://data.delaware.gov",
  dataset: "2fby-ie7g",
  page: "https://data.delaware.gov/d/2fby-ie7g",
  termsPage: "https://opendatacouncil.delaware.gov/open-data-portal-terms-of-service/",
  /** robots.txt Crawl-delay 1; we wait a little longer. */
  pauseMs: 1500,
  positionsSourceId: "payroll-de-positions",
  totalsSourceId: "payroll-de-totals",
  metaSourceId: "payroll-de-metadata",
  /** One source per operating budget act: `payroll-de-act-<fiscal year>`. */
  actSourceId: (fy: number) => `payroll-de-act-${fy}`,
} as const;

/** The years shown: fiscal 2016 to 2026, every year in the file (run.ts stops if that changes). */
export const DE_FIRST_YEAR = 2016;
export const DE_LAST_YEAR = 2026;
export const DE_FILE_YEARS = [2016, 2017, 2018, 2019, 2020, 2021, 2022, 2023, 2024, 2025, 2026];

/** The file's columns, in the order the query asks for them; read.ts refuses any other. */
export const ROW_COLUMNS = [
  "fiscalyear",
  "deptid",
  "department",
  "apu",
  "ipu",
  "appropriation",
  "fund",
  "amount",
] as const;

/** The funds the file's position rows use (the act's Section 7 defines them). */
export const FUNDS = ["GF", "ASF", "NSF", "TFO", "TFC"] as const;

const resource = (format: "csv" | "json", query: string) =>
  `${DE.host}/resource/${DE.dataset}.${format}?${new URLSearchParams({ $query: query }).toString().replace(/\+/g, "%20")}`;

/** Every position row (no dollars), ordered so a rerun gets the same bytes. */
export const rowsQuery = `SELECT ${ROW_COLUMNS.join(", ")} WHERE budgettype = 'POS' ORDER BY fiscalyear, deptid, fund LIMIT 50000`;
export const rowsUrl = resource("csv", rowsQuery);

/** The server's own sums by year, which the rows must add up to. */
export const totalsQuery =
  "SELECT fiscalyear, count(*) AS lines, sum(amount) AS fte WHERE budgettype = 'POS' GROUP BY fiscalyear ORDER BY fiscalyear";
export const totalsUrl = resource("json", totalsQuery);

/**
 * The appropriations to the three public colleges and universities in fiscal 2025, in thousands of
 * dollars, summed on the server: the University of Delaware and Delaware State University have
 * appropriations but no positions in the budget.
 */
export const higherEdQuery =
  "SELECT apu, budgettype, sum(amount) AS amount WHERE starts_with(deptid, '90') AND fiscalyear = 2025 GROUP BY apu, budgettype ORDER BY apu, budgettype";
export const higherEdUrl = resource("json", higherEdQuery);

export const metaUrl = `${DE.host}/api/views/metadata/v1/${DE.dataset}`;

/**
 * The operating budget acts as enacted (Laws of Delaware), whose Section 1 prints each department's
 * authorized positions by fund and the GRAND TOTAL, for the cross-check. Attachment numbers as in
 * pipeline/budgets/de/documents.ts.
 */
export const DE_ACTS: { fy: number; volume: number; chapter: number; attachment: number }[] = [
  { fy: 2022, volume: 83, chapter: 54, attachment: 402297 },
  { fy: 2023, volume: 83, chapter: 325, attachment: 572947 },
  { fy: 2024, volume: 84, chapter: 81, attachment: 628734 },
  { fy: 2025, volume: 84, chapter: 295, attachment: 644834 },
  { fy: 2026, volume: 85, chapter: 62, attachment: 650662 },
];
export const actUrl = (attachment: number) =>
  `https://legis.delaware.gov/SessionLaws/Chapter/GetPdfDocument?fileAttachmentId=${attachment}`;
export const actPath = (fy: number) => `data/raw/payroll/de/act-fy${fy}.pdf`;

/**
 * The positions left out: the Department of Education's "District and Charter Operations"
 * (appropriation unit 95-02, "Division Funding"), the State-funded positions of the school districts
 * and charter schools. Census counts no elementary or secondary school staff in Delaware's state
 * government (its K-12 lines are 0 every year), so the layer keeps to the State government.
 */
export const SCHOOLS = { prefix: "9502", apu: "District and Charter Operations" } as const;

/** The department the budget lists Delaware Technical Community College under. */
export const HIGHER_ED = { code: "90", college: "Delaware Technical Community College" } as const;

/** Census's function lines for higher education (data/workforce/10.json). */
export const CENSUS_HIGHER_ED = ["higher_education_instruction", "higher_education_other"];

export const DE_LABELS = {
  headcount: {
    one: "budgeted full-time-equivalent position",
    many: "budgeted full-time-equivalent positions",
  },
  division: { one: "appropriation unit", many: "appropriation units" },
};

export const DE_COVERAGE = {
  includes: [
    'The State of Delaware\'s authorized full-time-equivalent positions by department and appropriation unit, from the Office of Management and Budget\'s "Annual Appropriated Expense and Positions Budgets" (in its words, "appropriated budgets for expense and positions effective July 1 through June 30 annually", as "enacted in the final operating budget acts"): the Legislative and Judicial branches, the elected offices, the executive departments and Delaware Technical Community College.',
    "Budgeted full-time-equivalent positions in each fiscal year from 2016 to 2026, filled or vacant, as each year's operating budget act authorizes them: positions, not people.",
    "Positions paid from every fund the budget lists: the General Fund, Appropriated Special Funds, Non-appropriated Special Funds (federal and other funds) and the Transportation Trust Fund.",
  ],
  excludes: [
    'The positions of the school districts and charter schools, which the budget funds through the Department of Education ("District and Charter Operations": 16,492 positions in fiscal 2025). Their staff work for the districts and charter schools, not the State government, and Census counts no school staff in Delaware\'s state government.',
    "The University of Delaware and Delaware State University: the budget appropriates money to them but lists no positions.",
    "People: the file counts authorized positions, not employees, and doesn't say how many are filled or by whom. It has no names, job titles, pay, pay rates, hire dates, full- or part-time field or appointment type.",
    "Governments apart from the State: the counties, cities and towns, and the school districts.",
  ],
};

export const DE_GAPS = [
  {
    topic: "benefits" as const,
    text: "The file has no pay at all, so neither wages nor benefits can be shown; Census's survey below gives the State government's March payroll.",
  },
  {
    topic: "hours" as const,
    text: "The file gives each unit's positions in full-time equivalents, not hours worked, and has no full- or part-time field.",
  },
  {
    topic: "contractors" as const,
    text: "Casual and seasonal workers and contractors who hold no authorized position aren't counted.",
  },
  {
    topic: "other" as const,
    text: "The file counts authorized positions by department, appropriation unit, program unit and fund and nothing else: no people, job titles, pay rate, salary, wages, overtime, hire date, appointment type or vacancies, so employees, job titles, salaries, pay, years of service, temporary appointments and how many positions are filled can't be shown.",
  },
];

export const DE_DEFINITIONS = {
  headcount:
    "Budgeted full-time-equivalent positions are the positions each year's operating budget act authorizes, in full-time equivalents, filled or vacant: positions, not people. The count is the Office of Management and Budget's, as enacted, for every fund, without the school districts' and charter schools' positions. The site rounds each department's and appropriation unit's figure to whole positions so that a year's total equals the State's own total, rounded. The budget gives no day on which positions are counted.",
  salary:
    "The file gives no pay rate or salary, so salaries aren't shown. Census's survey, below, gives the State government's March payroll.",
  wages:
    "The file gives no wages: it counts budgeted positions only. Census's survey, below, gives the State government's one-month March payroll.",
  tenure: "The file gives no hire date, so years of service aren't shown.",
};

/**
 * Budgeted positions in the layer / Census ASPEP state government employees (full- and part-time),
 * fiscal year Y against Census's March of year Y. run.ts prints the ratios; observed 0.54 to 0.60
 * (fiscal 2016 to 2025). The figures quoted are checked in run.ts.
 */
export const DE_ASPEP_BAND = {
  min: 0.5,
  max: 0.66,
  justification:
    "Census counts people in one March pay period, each part-time employee as one, while the file counts authorized full-time-equivalent positions, filled or vacant. Most of the difference is higher education: in March 2025 Census counted 14,106 people in the State's higher education, 8,136 of them part-time, while the budget lists positions only for Delaware Technical Community College (1,153); the University of Delaware and Delaware State University get appropriations but no positions. Outside higher education the positions are 0.89 to 1.01 times Census's employees in every year from 2016 to 2025: the budget's positions there grew by about 1,000 over those years while Census's employees there changed little. The ratio fell from 0.58 to 0.54 in 2017, when Census's higher-education count rose by 2,465, most of them part-time.",
};

export const DE_ATTRIBUTION = "Office of Management and Budget, Budget Development and Planning";

export const DE_TERMS = `No license is marked on the dataset (attribution: ${DE_ATTRIBUTION}). The State of Delaware Open Data Portal's Terms of Service (${DE.termsPage}, read December 16, 2026) are a plain disclaimer: the data is "made available on an 'as is' basis" and the State assumes no liability for errors or for use; they ask nothing of the user (class A in docs/data-terms.md). The Socrata platform's terms (Tyler Technologies), listed once in docs/data-terms.md as class B, are covered by the owner's acceptance of every class-B host's terms on December 15, 2026. The file holds no names. Nothing was clicked or submitted on the portal.`;

export const ACT_TERMS =
  "Public record published by the State of Delaware (Laws of Delaware, Delaware General Assembly); no license stated, reused as a public record with attribution. legis.delaware.gov is class A in docs/data-terms.md. Read for the cross-check of the positions only.";
