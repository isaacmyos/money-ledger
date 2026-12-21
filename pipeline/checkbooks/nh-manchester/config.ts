// City of Manchester, New Hampshire: "Departmental Expenditures", yearly HTML lists on the City's
// website (www.manchesternh.gov/Government/Departmental-Expenditures/<year>-Expenditures), each a
// DNN data list with the columns Department Name, Description, Vendor, Vendor Number and Amount.
//
// Robots (checked December 14, 2026, with our User-Agent): www.manchesternh.gov/robots.txt has
// groups for gsa-crawler (Allow lines only), sogou spider, Baiduspider, Yandex and MJ12bot
// (Disallow: /), and "User-agent: *", which disallows /Portals/ (every PDF the City posts,
// including its budget books and ACFRs), /*/ctl/, /DesktopModules/, /admin/ and other system paths,
// with Crawl-delay: 2. No group names our agent or any of Claude's. /Government/ and
// /Departments/ pages are not disallowed. Requests are spaced five seconds apart.
import { nameKey } from "../../../shared/names.ts";
import type { PrivacyConfig } from "../lib/privacy.ts";
import { capture } from "../../../shared/must.ts";

export const MAN = {
  /** The raw manifest's label ("checkbooks-manchester"), kept from the first run. */
  code: "manchester",
  placeId: "3345140",
  state: "NH",
  name: "Manchester",
  /** Fiscal year July 1 to June 30, named for the year it ends. */
  fiscalYearStartMonth: 7,
  /** The first yearly list the City links, and the latest complete year. */
  firstYear: 2010,
  lastYear: 2025,
  host: "https://www.manchesternh.gov",
  /** Raw files: data/raw/checkbooks/<placeId>/ (not committed). */
  rawDir: "data/raw/checkbooks/3345140",
  topPayees: 100,
  /** Milliseconds between requests to the host (robots.txt asks for 2 seconds). */
  pauseMs: 5000,
} as const;

export interface ManPage {
  /** The fiscal year ("2025") for a yearly list; "misc" or "dept-<department>" for a FY2025 check page. */
  key: string;
  fiscalYear: number;
  path: string;
  title: string;
}

/** The pages linked from the City's site navigation on December 14, 2026. */
export const MAN_PAGES: readonly ManPage[] = [
  ...Array.from({ length: 16 }, (_, i) => 2010 + i).map((fy) => ({
    key: String(fy),
    fiscalYear: fy,
    path: `/Government/Departmental-Expenditures/${fy}-Expenditures`,
    title: `${fy} Combined Departmental Expenditures`,
  })),
];

/**
 * The departments' own FY2025 lists ("Departmental Expenditures" under each department's pages)
 * and the "2025 Misc Expenditures" list (debt service, non-departmental and other accounts that
 * belong to no department), linked from the City's site navigation on December 14, 2026: the same
 * rows published a second time, one department at a time, read for the FY2025 cross-check.
 */
export const MAN_CHECK_PAGES: readonly ManPage[] = [
  "Airport",
  "Assessors",
  "Cashin-Senior-Center",
  "Central-Fleet-Management",
  "City-Clerk",
  "Economic-Development",
  "Finance",
  "Fire",
  "Health",
  "Human-Resources",
  "Information-Systems",
  "Municipal-Buildings",
  "Parking",
  "Parks-and-Recreation",
  "Planning-and-Comm-Dev",
  "Police",
  "Sewer-and-Stormwater",
  "Solicitor",
  "Streets-and-Sidewalks",
  "Tax-Collector",
  "Welfare",
  "Youth-Services",
]
  .map((d) => ({
    key: `dept-${d.toLowerCase()}`,
    fiscalYear: 2025,
    path: `/Departments/${d}/Departmental-Expenditures`,
    title: `Departmental Expenditures page of the ${d.replace(/-/g, " ")} department`,
  }))
  .concat([
    {
      key: "misc",
      fiscalYear: 2025,
      path: "/Government/Departmental-Expenditures/2025-Misc-Expenditures",
      title: "2025 Misc Expenditures",
    },
    {
      key: "dept-mayors-office",
      fiscalYear: 2025,
      path: "/Government/Mayor-and-Aldermen/Mayors-Office/Departmental-Expenditures",
      title: "Departmental Expenditures page of the Mayor's Office",
    },
  ]);

export const pageUrl = (p: ManPage) => `${MAN.host}${p.path}`;
/** Folder of the FY2025 cross-check pages (the departments' own lists and the "Misc" list). */
export const CHECK_DIR = `${MAN.rawDir}/fy2025-check`;
export const pageRelPath = (p: ManPage) =>
  /^\d{4}$/.test(p.key)
    ? `${MAN.rawDir}/${p.key}-expenditures.html`
    : `${CHECK_DIR}/${p.key.replace(/^dept-/, "")}.html`;

/**
 * The City's own departments, funds, school district and transit authority, as the lists name them
 * when they are the vendor (inspections, repairs, permits and police details charged between
 * departments; the transit subsidy). Reviewed by hand against every vendor name with "Department",
 * "Manchester", "City" or a department's name in it (December 14, 2026).
 */
export const MAN_CITY_UNITS: readonly string[] = [
  "HIGHWAY DEPARTMENT",
  "WATER WORKS",
  "INFORMATION SYSTEMS DEPARTMENT",
  "MANCHESTER POLICE DEPARTMENT",
  "POLICE DEPARTMENT",
  "CITY SOLICITOR DEPARTMENT",
  "CENTRAL FLEET MANAGEMENT DEPT",
  "MPD SPECIAL INVESTIGATIONS",
  "PARKS & RECREATION DEPARTMENT",
  "MANCHESTER DPW FACILITIES",
  "CITY OF MANCHESTER - TRAFFIC DEPT",
  "MANCHESTER FIRE DEPARTMENT",
  "FINANCE DEPARTMENT",
  "TAX COLLECTOR",
  "CITY OF MANCHESTER",
  "SCHOOL DEPARTMENT",
  "HUMAN RESOURCES DEPT",
  "HEALTH DEPARTMENT",
  "RISK MANAGEMENT",
  "MANCHESTER SCHOOL DISTRICT",
  "MANCHESTER SCHOOL DISTRICT-SAU #37",
  "MANCHESTER TRANSIT AUTHORITY",
];
const CITY_UNIT_KEYS: ReadonlySet<string> = new Set(MAN_CITY_UNITS.map(nameKey));

/** True when the vendor is one of the City's own units. */
export const isCityUnit = (name: string): boolean =>
  CITY_UNIT_KEYS.has(nameKey(manCleanName(name)));

/**
 * Purchasing-card purchases are listed under the merchant's name with the card program's prefix
 * ("P-CARD WB MASON"; "BMO ..." for the BMO card in some years), all under the card issuer's vendor
 * number. The prefix is removed so the merchant groups with its other spellings; payments to the
 * issuer itself ("BANK OF AMERICA", card statements) keep their name.
 */
export function manCleanName(raw: string): string {
  const name = raw.replace(/\s+/g, " ").trim();
  const m = /^(?:P-CARD|BMO)\s+(.+)$/i.exec(name);
  return m && capture(m, 1).trim() !== "" ? capture(m, 1).trim() : name;
}

/** Readable department names where the list abbreviates. */
export const MAN_AGENCY_NAMES: Readonly<Record<string, string>> = {
  "Manchester Economic Develop Office": "Manchester Economic Development Office",
  "Spec Assessment Central Bus. Dist.": "Special Assessment, Central Business District",
  "Mayor/Budget Office": "Mayor's Office and Budget Office",
  Mayor: "Mayor's Office and Budget Office",
  Aviation: "Aviation (Manchester-Boston Regional Airport)",
  Waterworks: "Manchester Water Works",
};

export const manAgencyName = (raw: string): string => {
  const name = raw.replace(/\s+/g, " ").trim();
  return MAN_AGENCY_NAMES[name] ?? name;
};

export const MAN_PRIVACY: PrivacyConfig = {
  // The lists withhold no name and carry no entity type.
  redactedLabels: [],
  bulkLabels: [],
  isIndividualType: () => false,
  isOrganizationType: () => false,
  isGovernmentType: () => false,
  // Reviewed with run.ts --review (December 14, 2026): top payees whose names carry no legal form
  // or institutional word: the electric utility under its two names, engineering, construction and
  // law firms named for their founders, dealers and suppliers, the arena's operator, and nonprofits
  // (housing, shelters, recovery, mental health, the downtown business association, the YWCA).
  // Left out as doubtful: three names that could not be confirmed as organizations from the name.
  knownOrganizations: new Set(
    [
      "EVERSOURCE",
      "PSNH",
      "NEIGHBORWORKS GREATER MANCHESTER",
      "FAMILIES IN TRANSITION",
      "SNHU ARENA",
      "SMG DBA SNHU ARENA",
      "NH TRIPLE PLAY",
      "CARSON & ROBERTS SITE CONSTRUCTION",
      "PARSONS ENVIRONMENT & INFRASTRUCTUR",
      "WRIGHT PIERCE",
      "BROWN & CALDWELL",
      "SHEEHAN, PHINNEY, BASS &",
      "WAYPOINT",
      "THE WAY HOME",
      "SERENITY PLACE",
      "NAMI NEW HAMPSHIRE",
      "YOUNG WOMENS CHRISTIAN",
      "INTOWN MANCHESTER",
      "FIVE M'S - FORD OF LONDONDERRY",
      "AUTO FAIR",
      "SERENITY PAINTING & RENOVATIONS, LL",
      "SIGNATURE FLIGHT SUPPORT CORPORATON",
      "ADVANCED ELECTRONIC DESIGN",
      "PC CONNECTION",
      "COMPUTER HUT OF NEW ENGLAND",
      "INNOPRISE",
      "MONSON COMPANIES",
      "MONSON/SHURTLEFF INDUSTRIAL",
      "ALPHA ABATEMENT",
      "STREAMLINE WATERPROOFING &",
      "ALLIED UNIVERSAL",
      "DUBOIS CHEMICALS",
      "SIGNET ELECTRONICS",
      "SONEPAR DISTRIBUTION NEW ENGLAND, I",
      "INDUSTRIAL PROTECTION",
      "USPS-HASLER",
    ].map(nameKey),
  ),
  // The City's own units, the Town of Auburn's board (property taxes on Water Works land) and the
  // regional planning commission (a public body of the region's towns).
  knownGovernments: new Set([
    ...CITY_UNIT_KEYS,
    nameKey("AUBURN SELECTMAN"),
    nameKey("SOUTHERN NH PLANNING COMM"),
  ]),
  cleanName: manCleanName,
};
