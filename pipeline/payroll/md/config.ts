// Maryland's Workforce layer: the Department of Budget and Management's "State of Maryland Full Time
// Equivalents" on the State's open-data portal (opendata.maryland.gov, Socrata dataset x8qy-486w).
// Read on December 16, 2026, from the dataset's metadata (/api/views/metadata/v1/x8qy-486w and
// /api/views/x8qy-486w.json) and its rows:
//
// - Name "State of Maryland Full Time Equivalents"; attribution "Maryland Department of Budget and
//   Management"; category Budget; license "Public Domain"; created July 11, 2022; data last updated
//   August 10, 2026; update frequency "Annually". Description: "This dataset, specific to funding
//   for FTE salaries etc., shows operating budget in these categories by fiscal year", and
//   "Maryland's FY2017-FY2024 (Actual Expenditures), FY2025 (Working), and FY2026 (Governor's
//   Allowance)". That sentence is out of date: the rows run from fiscal 2017 to 2027 (run.ts).
// - Nine columns: fiscal_year, agency_code and agency_name, unit_code and unit_name, program_code
//   and program_name, organization_code (agency_unit_program) and count, a full-time-equivalent
//   figure with up to two decimals. One row per budget program and year (6,026 rows). No names,
//   job titles, pay, pay rates, hire dates, schedule, appointment type or count of people.
//
// What the count is, from the State's budget books (the Department's "Maryland State Budget
// Highlights", Appendix II "Position Summary: Full-Time Equivalent Positions", which gives each
// agency's authorized ("Auth.") and contractual ("Contr.") positions for the actual year, the
// current year and the allowance): agency by agency, the file's fiscal 2020 to 2025 equal the
// authorized positions of the actual year in the books published two years later, plus the
// non-budgeted positions that the books list in Personnel Detail Table 1 ("NON-BUDGETED"): the
// Maryland Transportation Authority (organization J00_J00_41), the Maryland Stadium Authority
// (D28), local health departments (M00_F02_49, "Local Health") and part of the State Retirement
// Agency (G20). So the count is budgeted full-time-equivalent positions, filled or vacant: not
// people, and not contractual employees, whom the books count apart. The glossary of the
// Highlights: "Full-Time Equivalent (FTE): A method of calculating employment ... part-time or
// part-year employees are factored according to the share of a full 2,080-hour year".
//
// Robots (checked December 16, 2026, with the project's User-Agent): opendata.maryland.gov's
// robots.txt has one group, "User-agent: *", with "Crawl-delay: 1" and Disallows for catalog
// searches (/browse, /catalog, /facet, /page with query strings), /OData.svc/, /api/odata/,
// /api/collocate*, /login, /tiles/ and a few others; /resource/ and /api/views/ aren't among them.
// No group names our agent or any of Claude's (ClaudeBot, Claude-User, Claude-SearchBot,
// Claude-Web, anthropic-ai). The SODA endpoint answers directly: no login, form, banner or
// click-through. Not on the reviewed API allowlist, and needs no exemption. 1.5 seconds between
// requests. dbm.maryland.gov's robots.txt has one "*" group disallowing /_vti_bin/, /_layouts/ and
// /_catalogs/ only; the Highlights are linked from its operating budget pages.
//
// Terms: the dataset is marked Public Domain; its description says "By accessing this dataset ...
// you acknowledge that DBM and DoIT do not guarantee the accuracy nor the completeness of the
// dataset", which asks nothing of the user. The portal's footer links a Terms of Use page
// (http://www.governor.maryland.gov/terms.asp) that answers "page not found" (HTTP 404, read again
// December 16, 2026), so docs/data-terms.md lists the host as class C (terms unreadable). The
// owner's December 15, 2026 acceptance covers class-B hosts only. The build goes ahead on the
// footing of Maryland's published checkbook from the same portal and of docs/payroll-requests.md
// requests 3 and 13 (New York City, Houston). dbm.maryland.gov is class A (disclaimers and privacy
// notices only).

export const MD = {
  code: "md",
  placeId: "24",
  name: "Maryland",
  publisher: "Maryland Department of Budget and Management",
  host: "https://opendata.maryland.gov",
  dataset: "x8qy-486w",
  page: "https://opendata.maryland.gov/d/x8qy-486w",
  termsPage: "http://www.governor.maryland.gov/terms.asp",
  /** robots.txt Crawl-delay 1; we wait a little longer. */
  pauseMs: 1500,
  positionsSourceId: "payroll-md-positions",
  totalsSourceId: "payroll-md-totals",
  metaSourceId: "payroll-md-metadata",
  /** One source per budget book: `payroll-md-highlights-<book year>`. */
  highlightsSourceId: (book: number) => `payroll-md-highlights-${book}`,
} as const;

/** The years shown: fiscal 2020 to 2025 (config notes and run.ts say why). */
export const MD_FIRST_YEAR = 2020;
export const MD_LAST_YEAR = 2025;
/** Every year in the file, as read on December 16, 2026. run.ts stops if that changes. */
export const MD_FILE_YEARS = [2017, 2018, 2019, 2020, 2021, 2022, 2023, 2024, 2025, 2026, 2027];

/** The file's columns, in the order the query asks for them; read.ts refuses any other. */
export const ROW_COLUMNS = [
  "fiscal_year",
  "agency_code",
  "agency_name",
  "unit_code",
  "unit_name",
  "program_code",
  "program_name",
  "organization_code",
  "count",
] as const;

const resource = (format: "csv" | "json", query: string) =>
  `${MD.host}/resource/${MD.dataset}.${format}?${new URLSearchParams({ $query: query }).toString().replace(/\+/g, "%20")}`;

/** Every row (the file is already a count by budget program), ordered so a rerun gets the same bytes. */
export const rowsQuery = `SELECT ${ROW_COLUMNS.join(", ")} ORDER BY fiscal_year, organization_code LIMIT 50000`;
export const rowsUrl = resource("csv", rowsQuery);

/** The server's own sums by year, which the rows must add up to. */
export const totalsQuery =
  "SELECT fiscal_year, count(*) AS programs, count(distinct organization_code) AS codes, sum(count) AS fte GROUP BY fiscal_year ORDER BY fiscal_year";
export const totalsUrl = resource("json", totalsQuery);

export const metaUrl = `${MD.host}/api/views/metadata/v1/${MD.dataset}`;

/**
 * The Department's "Maryland State Budget Highlights", one a year, each with Appendix II's
 * position summary: the actual year (book year less two), the current year and the allowance.
 */
export const MD_BOOKS = [2022, 2023, 2024, 2025, 2026, 2027].map((book) => ({
  book,
  /** The actual year the book reports. */
  actual: book - 2,
  url: `https://dbm.maryland.gov/budget/Documents/operbudget/${book}/proposed/FY${book}MarylandStateBudgetHighlights.pdf`,
  path: `data/raw/payroll/md/FY${book}MarylandStateBudgetHighlights.pdf`,
}));

/**
 * The positions in the file that the budget books list as non-budgeted (Personnel Detail Table 1,
 * "NON-BUDGETED"), by organization code prefix. They are in the file from fiscal 2020 on.
 */
export const NON_BUDGETED = [
  { prefix: "J00_J00_", name: "Maryland Transportation Authority" },
  { prefix: "D28_", name: "Maryland Stadium Authority" },
  { prefix: "M00_F02_49", name: "local health departments' non-budgeted positions" },
] as const;

/**
 * The State Retirement Agency: the file counts its budgeted and non-budgeted positions together,
 * so the cross-check leaves it out on both sides.
 */
export const RETIREMENT = { prefix: "G20_", book: "Maryland State Retirement and Pension Systems" };

/**
 * Agencies a book lists for its actual year that the file doesn't have in that year: taken off
 * the book's side of the cross-check, and named in the notes. run.ts checks both facts.
 */
export const BOOK_ONLY: Record<number, { book: string; code: string; positions: number }[]> = {
  2022: [{ book: "Accountability and Implementation Board", code: "R12", positions: 5 }],
};

/** The four agencies in the State budget that are public universities and colleges. */
export const HIGHER_ED = {
  codes: ["R30", "R13", "R14", "R95"],
  words:
    "the University System of Maryland, Morgan State University, St. Mary's College of Maryland and Baltimore City Community College",
};

/** Census's function lines for higher education (data/workforce/24.json). */
export const CENSUS_HIGHER_ED = ["higher_education_instruction", "higher_education_other"];

export const MD_LABELS = {
  headcount: {
    one: "budgeted full-time-equivalent position",
    many: "budgeted full-time-equivalent positions",
  },
  division: { one: "budget unit", many: "budget units" },
};

export const MD_COVERAGE = {
  includes: [
    'The State of Maryland\'s budgeted full-time-equivalent positions by agency, budget unit and program, from the Department of Budget and Management\'s "State of Maryland Full Time Equivalents" (in its words, "specific to funding for FTE salaries"): the executive agencies, the Judiciary, the Legislative Branch and the public universities and colleges in the State budget (the University System of Maryland, Morgan State University, St. Mary\'s College of Maryland and Baltimore City Community College).',
    "Budgeted full-time-equivalent positions in each fiscal year from 2020 to 2025, filled or vacant, as the State's budget books count each year's actual positions: positions, not people.",
    "The positions the budget books list as non-budgeted, paid from agencies' own funds outside the appropriated budget: the Maryland Transportation Authority, the Maryland Stadium Authority, local health departments and part of the State Retirement Agency.",
  ],
  excludes: [
    "Contractual employees: the State counts them apart from its positions (the budget books list 10,557 contractual full-time equivalents in fiscal 2025).",
    "People: the file counts budgeted positions, not employees, and doesn't say how many positions are filled or by whom. It has no names, job titles, pay, pay rates, hire dates, full- or part-time field or appointment type.",
    "Three agencies the budget books list among non-budgeted positions: the Maryland Automobile Insurance Fund, the Maryland Food Center Authority and the Maryland Environmental Service.",
    "Governments apart from the State: the counties, Baltimore City, the school systems and the community colleges other than Baltimore City Community College.",
  ],
};

export const MD_GAPS = [
  {
    topic: "benefits" as const,
    text: "The file has no pay at all, so neither wages nor benefits can be shown; Census's survey below gives the State government's March payroll.",
  },
  {
    topic: "hours" as const,
    text: "The file gives each program's positions in full-time equivalents, not hours worked, and has no full- or part-time field.",
  },
  {
    topic: "contractors" as const,
    text: "Contractual employees and contractors aren't positions, so they aren't counted.",
  },
  {
    topic: "other" as const,
    text: "The file counts budgeted positions by agency, budget unit and program and nothing else: no people, job titles, pay rate, salary, wages, overtime, hire date, appointment type or vacancies, so employees, job titles, salaries, pay, years of service, temporary appointments and how many positions are filled can't be shown.",
  },
];

export const MD_DEFINITIONS = {
  headcount:
    "Budgeted full-time-equivalent positions are the State's authorized positions in each budget program, in full-time equivalents (a half-time position counts as one half), filled or vacant: positions, not people. Fiscal 2020 to 2025 are the counts the State's budget books give as each year's actual positions, with the non-budgeted positions of the Maryland Transportation Authority, the Maryland Stadium Authority, local health departments and the State Retirement Agency. The site rounds each agency's and budget unit's figure to whole positions so that a year's total equals the State's own total, rounded. The State doesn't say on which day each year's count is taken.",
  salary:
    "The file gives no pay rate or salary, so salaries aren't shown. Census's survey, below, gives the State government's March payroll.",
  wages:
    "The file gives no wages: it counts budgeted positions only. Census's survey, below, gives the State government's one-month March payroll.",
  tenure: "The file gives no hire date, so years of service aren't shown.",
};

/**
 * Budgeted positions in the file / Census ASPEP state government employees (full- and part-time),
 * fiscal year Y against Census's March of year Y. run.ts prints the ratios; observed 0.75 to 0.82
 * (fiscal 2020 to 2025). The figures quoted are checked in run.ts.
 */
export const MD_ASPEP_BAND = {
  min: 0.7,
  max: 0.88,
  justification:
    "Census counts people in one March pay period, each part-time employee as one, while the file counts budgeted full-time-equivalent positions, filled or vacant, and leaves contractual employees out. Most of the difference is higher education: in March 2025 Census counted 57,111 people in the State's higher education, 28,250 of them part-time, against 29,439 budgeted positions at the University System of Maryland, Morgan State University, St. Mary's College of Maryland and Baltimore City Community College, whose contractual staff, adjunct faculty and student workers hold no positions. Outside higher education the file's positions are 0.98 to 1.04 times Census's employees in every year from 2020 to 2025. The ratio fell from 0.82 to 0.78 in 2022, when Census's part-time count rose by 8,011, 7,447 of them in higher education.",
};

export const MD_ATTRIBUTION = "Maryland Department of Budget and Management";

export const MD_TERMS = `Marked "Public Domain" on opendata.maryland.gov (attribution: ${MD_ATTRIBUTION}). The dataset's description says that by accessing it you "acknowledge that DBM and DoIT do not guarantee the accuracy nor the completeness of the dataset", which asks nothing more of the user. The portal's Terms of Use link (${MD.termsPage}) answered "page not found" on December 16, 2026, so the portal's terms couldn't be read: class C in docs/data-terms.md, which the owner's December 15, 2026 acceptance of class-B terms doesn't cover. Built on the footing of Maryland's published checkbook, from the same portal. The file holds no names. Nothing was clicked or submitted on the portal.`;

export const DBM_TERMS =
  "Public budget documents of the Maryland Department of Budget and Management. dbm.maryland.gov carries disclaimers and privacy notices only, with no obligations on the user (class A in docs/data-terms.md). Read for the cross-check of the positions only.";
