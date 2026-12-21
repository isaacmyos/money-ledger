// Does a payee name read as a person's? Checkbooks name whoever was paid, and some of those are
// people: clients, foster parents, landlords, sole proprietors, retirees. We never publish a
// person's name, so every payee name goes through this detector before it can be shown.
//
// The detector errs toward privacy. It answers "person" on any person-like signal, "organization"
// only on positive evidence (a legal form or an institutional word), and "unknown" otherwise; an
// unknown name is never shown either (pipeline/checkbooks/lib/privacy.ts), so a miss here costs a
// row in the payee list, never a person's privacy.
import { join } from "node:path";
import { z } from "zod";
import { readJson } from "../../../shared/read-json.ts";
import { capture, firstOf, itemAt, lastOf } from "../../../shared/must.ts";

export type NameKind = "person" | "organization" | "unknown";
export interface NameVerdict {
  kind: NameKind;
  /** Which rule decided, for the redaction log and for review. */
  rule: string;
}

/** Census given names that are also common words in organization names; they prove nothing. */
const NOT_GIVEN = new Set(
  `ACE ALPHA AMBER ANGEL APRIL ASIA AUGUST AUSTIN AUTUMN BEST BLUE BONITA BRANDY BROOK BROOKS BUENA
  CANDY CAROLINA CASH CHANCE CHARITY CHASE CHINA CHRISTIAN CLEVELAND CLINTON CRYSTAL DAKOTA DAISY
  DALLAS DAWN DENVER DESTINY DIAMOND DOLLAR DUKE EASTER EBONY ESSEX FAITH FLORIDA FOREST FORTUNE
  FRANKLIN FREE GARDEN GEORGIA GINGER GOLDEN GRACE GREEN HARMONY HAVEN HAZEL HEAVEN HOLLY HONEY HOPE
  HUNTER INDIA IRIS IVORY IVY JADE JASMINE JEWEL JOY JUNE JUSTICE KING LAKE LANE LIBERTY LILY LINCOLN
  LOVE LUCKY LUNA MADISON MAPLE MARION MARKET MAY MELODY MERCY MESA MIAMI MILES MONTANA NATION
  NEVADA NOBLE OCEAN OPAL OSCAR PARIS PATIENCE PEACE PEARL PENNY PILOT PRECIOUS PRINCE PRINCESS
  QUEEN RAIN RAVEN REGAL REMEDY RIVER ROBIN ROSE ROYAL RUBY SAGE SAINT SAVANNAH SEPTEMBER SHADOW
  SIERRA SKY SOL SPRING STAR STERLING STORM SUMMER SUNNY SUNSHINE TRINITY TRUE UNITY VALLEY VICTORY
  VIRGINIA VISTA WALKER WARREN WASHINGTON WESLEY WINTER WISDOM YOUNG`
    .split(/\s+/)
    .filter((w) => w !== ""),
);

/**
 * State names and large Census place names: as the first word of a payee name they name a place
 * ("HOUSTON WATERWORKS TEAM", "TEXAS ..."), not a person. A later word that is a given name still
 * counts, so ambiguous names stay withheld.
 */
const PLACE_FIRST_WORDS = new Set(
  `ALABAMA ALASKA ARIZONA ARKANSAS CALIFORNIA COLORADO CONNECTICUT DELAWARE FLORIDA GEORGIA HAWAII
  IDAHO ILLINOIS INDIANA IOWA KANSAS KENTUCKY LOUISIANA MAINE MARYLAND MASSACHUSETTS MICHIGAN
  MINNESOTA MISSISSIPPI MISSOURI MONTANA NEBRASKA NEVADA OHIO OKLAHOMA OREGON PENNSYLVANIA
  TENNESSEE TEXAS UTAH VERMONT VIRGINIA WASHINGTON WISCONSIN WYOMING HOUSTON DALLAS AUSTIN ATLANTA
  BOSTON CHICAGO PHOENIX DENVER SEATTLE PORTLAND DETROIT MEMPHIS NASHVILLE TULSA ORLANDO TAMPA
  CLEVELAND BALTIMORE MILWAUKEE ALBANY BUFFALO LINCOLN SPRINGFIELD COLUMBUS CHARLESTON JACKSON
  RICHMOND AURORA`.split(/\s+/),
);

/**
 * Two-word place names: as the first two words of a payee name they name a place ("SAN FRANCISCO
 * SYMPHONY", "LOS ANGELES COUNTY"), so neither word counts as a given name. A later word that is a
 * given name still counts, so ambiguous names stay withheld.
 */
const PLACE_FIRST_PAIRS = new Set([
  "SAN FRANCISCO",
  "SAN DIEGO",
  "SAN JOSE",
  "SAN ANTONIO",
  "SAN BERNARDINO",
  "SAN MATEO",
  "SAN JUAN",
  "SAN LUIS",
  "SAN MARCOS",
  "SAN RAFAEL",
  "SANTA FE",
  "SANTA CLARA",
  "SANTA MONICA",
  "SANTA BARBARA",
  "SANTA CRUZ",
  "SANTA ANA",
  "SANTA ROSA",
  "LOS ANGELES",
  "LAS VEGAS",
  "LAS CRUCES",
  "EL PASO",
  "NEW YORK",
  "NEW ORLEANS",
  "NEW JERSEY",
  "NEW MEXICO",
  "NEW HAMPSHIRE",
  "SALT LAKE",
  "FORT WORTH",
  "FORT COLLINS",
  "KANSAS CITY",
  "SIOUX FALLS",
  "LITTLE ROCK",
  "DES MOINES",
  "VIRGINIA BEACH",
  "ST LOUIS",
  "ST PAUL",
  "NORTH CAROLINA",
  "SOUTH CAROLINA",
  "NORTH DAKOTA",
  "SOUTH DAKOTA",
  "WEST VIRGINIA",
  "RHODE ISLAND",
  "BATON ROUGE",
  "CORPUS CHRISTI",
  "COLORADO SPRINGS",
  "OKLAHOMA CITY",
  "JERSEY CITY",
  "LONG BEACH",
  "GRAND RAPIDS",
]);

/** How many leading words name a place, and so are not read as given names. */
function placePrefixLength(plain: string[]): number {
  if (plain.length >= 2 && PLACE_FIRST_PAIRS.has(`${plain[0]} ${plain[1]}`)) return 2;
  if (plain.length >= 1 && PLACE_FIRST_WORDS.has(plain[0] ?? "")) return 1;
  return 0;
}

/**
 * State names on the Census given-name list that are not ordinary first names ("CASH CAMPAIGN OF
 * MARYLAND", "MES/MARYLAND"): never a given name, in any position. State names that are also
 * common first names (VIRGINIA, GEORGIA, CAROLINA...) are handled by `NOT_GIVEN` above and by
 * `PLACE_FIRST_WORDS`, and are not listed here.
 */
const STATES_NEVER_GIVEN = new Set(["MARYLAND"]);

/** Census 1990 given names, as given-names-build.ts wrote them (some places' rules read these). */
export const CENSUS_GIVEN_NAMES: ReadonlySet<string> = new Set(
  readJson(join(import.meta.dirname, "given-names.json"), z.object({ names: z.array(z.string()) }))
    .names,
);

/** Census 1990 given names, less the common words above. */
const GIVEN: ReadonlySet<string> = new Set(
  [...CENSUS_GIVEN_NAMES].filter((n) => !NOT_GIVEN.has(n) && !STATES_NEVER_GIVEN.has(n)),
);

/** Legal forms of a business entity: an organization, whatever else the name says. */
const LEGAL_FORMS = new Set(
  `INC INCORPORATED LLC CORP CORPORATION CO COMPANY LTD LIMITED LLP LP PLC LLLP GMBH NA FSB
  CHARTERED`.split(/\s+/),
);

/** Professional-practice forms: a practice named after its practitioner is treated as a person. */
const PRACTICE_FORMS = new Set(["PC", "PA", "PLLC", "PSC", "SC", "PS"]);

/**
 * Credentials written after a person's name. "DC" (Doctor of Chiropractic) is also the District of
 * Columbia: see `isCredential`.
 */
const CREDENTIALS = new Set(
  `MD DDS DMD DO DC OD DPM ESQ PHD PSYD EDD LCSW LICSW LMFT LPC LPCC LADC RN LPN NP CNP APRN CPA JD
  MSW DVM PT OT SLP CCC RPH PHARMD LMHC`.split(/\s+/),
);

/**
 * Is this word, after the first, a credential? "DC" is one only beside a given name ("JOHN SMITH
 * DC", "SMITH JOHN D.C.": a chiropractor, or someone with those initials, stays withheld); in a name
 * with no given name it is the District of Columbia ("KIPP DC", "WASHINGTON DC ECONOMIC PARTNER",
 * "ROCKETSHIP ED DC PUB CHARTER"), as MN and CT are places. A name with an organization word or a
 * legal form never reaches the credential rule.
 */
function isCredential(w: string, hasGiven: boolean): boolean {
  return CREDENTIALS.has(w) && (w !== "DC" || hasGiven);
}

/**
 * "SMITH JOHN D.C.", "METHODIST HOME OF WASHINGTON D.C.": "D.C." written with dots at the end of a
 * name of two words or more before it is read as one word, DC, and so as the credential or the
 * District (`isCredential`). Elsewhere its letters stay initials: "SMITH D.C." (a surname and two
 * initials) and "D.C. SMITH" are still read as a person's name.
 */
function joinDottedDC(name: string, ws: string[]): string[] {
  if (
    ws.length >= 4 &&
    ws.at(-2) === "D" &&
    ws.at(-1) === "C" &&
    /D\.\s*C\.?\s*$/i.test(name.trim())
  )
    return [...ws.slice(0, -2), "DC"];
  return ws;
}

const GENERATION = new Set(["JR", "SR", "II", "III", "IV"]);
const HONORIFICS = new Set(["MR", "MRS", "MS", "MISS", "DR", "REV", "HON"]);

/**
 * Words that institutions use and people's names almost never are. Surnames that are also such
 * words (Church, Hall, Park, Banks, House, King) are deliberately left out.
 */
const ORG_WORDS = new Set(
  `COUNTY COUNTIES CITY CITIES TOWN TOWNS TOWNSHIP TWP VILLAGE BOROUGH STATE STATES DEPARTMENT DEPT
  FEDERAL GOVERNMENT GOVT MUNICIPAL MUNICIPALITY PUBLIC TREASURER TREASURY COMPTROLLER
  UNIVERSITY UNIV COLLEGE COLLEGES SCHOOL SCHOOLS DISTRICT DIST ISD USD ACADEMY INSTITUTE EDUCATION
  EDUCATIONAL LEARNING LIBRARY LIBRARIES MUSEUM ZOO THEATER THEATRE ARTS BOARD COMMISSION AUTHORITY
  AGENCY AGENCIES COUNCIL BUREAU OFFICE OFFICES COURT COURTS POLICE SHERIFF RESCUE AMBULANCE
  ASSOCIATION ASSN ASSOC ASSOCIATES FOUNDATION SOCIETY LEAGUE ALLIANCE COALITION NETWORK FEDERATION
  UNION CLUB COOPERATIVE COOP MINISTRIES MINISTRY PARISH DIOCESE CONGREGATION SYNAGOGUE MOSQUE
  HOSPITAL HOSPITALS CLINIC CLINICS CENTER CENTERS CENTRE CTR HEALTH HEALTHCARE MEDICAL DENTAL
  PHARMACY PHARMACEUTICAL PHARMACEUTICALS LABORATORY LABORATORIES LABS HOSPICE NURSING REHABILITATION
  BEHAVIORAL TREATMENT RECOVERY THERAPY SERVICES SERVICE SVCS SYSTEMS SYSTEM GROUP PARTNERS
  PARTNERSHIP ENTERPRISES ENTERPRISE INDUSTRIES INTERNATIONAL NATIONAL GLOBAL AMERICA AMERICAN USA
  UNITED SOLUTIONS TECHNOLOGIES TECHNOLOGY TECH SOFTWARE DATA DIGITAL CONSULTING CONSULTANTS
  MANAGEMENT CONSTRUCTION CONTRACTING CONTRACTORS BUILDERS ENGINEERING ENGINEERS ARCHITECTS
  ARCHITECTURE ELECTRIC ELECTRICAL ENERGY POWER UTILITIES UTILITY TELEPHONE COMMUNICATIONS WIRELESS
  TELECOM SUPPLY SUPPLIES EQUIPMENT PRODUCTS MANUFACTURING MACHINERY CHEMICAL MATERIALS BANK BANCORP
  BANKING CREDIT INSURANCE ASSURANCE MUTUAL FINANCIAL FINANCE INVESTMENTS INVESTMENT HOLDINGS
  VENTURES CAPITAL FUND FUNDS PLAN PLANS PROGRAM PROGRAMS PROJECT PROJECTS RESOURCES ASSISTANCE
  RELIEF HOUSING APARTMENTS APTS PROPERTIES PROPERTY REALTY RESIDENCE RESIDENCES HOMES DEVELOPMENT
  COMMUNITY COMMUNITIES CHILDREN CHILDRENS YOUTH SENIOR SENIORS VETERANS TRIBE TRIBAL RESERVATION
  TRANSIT RAILROAD RAILWAY AIRLINES AIRPORT TRANSPORTATION TRANSPORT TRUCKING LOGISTICS FREIGHT
  MOTORS AUTOMOTIVE HOTEL HOTELS INN MOTEL RESTAURANT CATERING FOODS MARKET MARKETS STORE STORES
  SHOP SALES SECURITY STAFFING MEDIA PUBLISHING PUBLISHERS PRESS NEWS NEWSPAPER PRINTING RADIO
  TELEVISION BROADCASTING REGIONAL METRO METROPOLITAN EMPLOYEES PAYMENTS PAYMENT PAYROLL ACCOUNT
  RETIREMENT PENSION SOCIAL HUMAN LAW LEGAL ATTORNEYS FARMS RANCH DAIRY ORCHARD NURSERY LANDSCAPING
  PLUMBING HEATING ROOFING PAVING EXCAVATING TOWING CLEANING JANITORIAL MAINTENANCE REPAIR
  ENVIRONMENTAL WATER SANITARY SEWER WASTE RECYCLING DISPOSAL TESTING LAB OUTREACH SHELTER
  TEAM WATERWORKS JV OPERATING VENTURE JOINT SWCD PUD RFPD RFD YMCA YWCA FNDTN`
    .split(/\s+/)
    .filter((w) => w !== ""),
);

/**
 * Words and phrases that make a name a public body or an institution, whatever else it holds: no
 * given name, honorific, estate or "doing business as" reading can make "BRANDON VALLEY SCHOOL
 * DISTRICT" or "CITY OF JOHN SMITH" a person. (Only words that are not surnames in practice.)
 */
const ENTITY_WORDS = new Set(
  `DISTRICT DISTRICTS DIST COUNTY COUNTIES CNTY BOARD COMMISSION COMMISSIONS COMMISSIONERS AUTHORITY
  AUTHORITIES TOWNSHIP TWP BOROUGH MUNICIPAL MUNICIPALITY DEPARTMENT DEPT AGENCY COUNCIL BUREAU
  SCHOOL SCHOOLS SCH TEAM WATERWORKS JV PARTNERS`.split(/\s+/),
);
const ENTITY_LEADS = new Set(
  "CITY TOWN VILLAGE STATE COUNTY COMMONWEALTH DEPT DEPARTMENT OFFICE".split(" "),
);
/** Geographic and scope words ("ROCKY MOUNTAIN ...", "PACIFIC ..."): some are surnames or given
 *  names (Lake, Rivers, Valley), so they mark an entity only in a name of three or more words
 *  with no initial. */
const GEO_WORDS = new Set(
  `MOUNTAIN MOUNTAINS VALLEY RIVER LAKE COAST COASTAL BAY PACIFIC ATLANTIC NORTHERN SOUTHERN WESTERN
  EASTERN CENTRAL NORTHWEST NORTHEAST SOUTHWEST SOUTHEAST NATIONAL AMERICAN UNITED`.split(/\s+/),
);
/**
 * "REGION M COG", "CENTRALINA COG": a council of governments. COG is also the start of surnames
 * (a cut-off "SCHAEFFER-COG...", "SMITH JOHN COG..."), so it counts only as a word of its own,
 * not joined by a hyphen, in a name of two words or more with no given name.
 */
function isCouncilOfGovernments(name: string, ws: string[]): boolean {
  return (
    ws.length >= 2 &&
    ws.includes("COG") &&
    /(?:^|[^A-Z0-9-])COG(?:[^A-Z0-9-]|$)/.test(name.toUpperCase()) &&
    !ws.some((w) => GIVEN.has(w))
  );
}

/** "UNC CHARLOTTE", "UNC-CHAPEL HILL": a campus of the University of North Carolina. */
function isUncCampus(ws: string[]): boolean {
  return ws.length >= 2 && ws[0] === "UNC";
}

function isEntityName(ws: string[]): boolean {
  if (ws.some((w) => ENTITY_WORDS.has(w))) return true;
  if (isUncCampus(ws)) return true;
  if (ws.length >= 3 && ws.every((w) => w.length > 1) && ws.some((w) => GEO_WORDS.has(w)))
    return true;
  const lead = ws[0] === "THE" ? 1 : 0;
  return ENTITY_LEADS.has(ws[lead] ?? "") && ws[lead + 1] === "OF";
}

/** Two-letter and short state and place abbreviations that mark a public body ("MINN UNIV", "CT"). */
const PLACE_ABBREVIATIONS = new Set(["MINN", "MN", "CONN", "CT", "US", "USA"]);

const TRUSTEE_WORDS = new Set(["TRUSTEE", "TRUSTEES", "TTEE", "TR"]);

/** Banks and card networks, as word sequences. Only used with `BANK_RESIDUE`: a bank's name alone. */
const BANK_NAMES = [
  "JP MORGAN CHASE",
  "JPMORGAN CHASE",
  "JP MORGAN",
  "JPMORGAN",
  "MORGAN STANLEY",
  "CHASE MANHATTAN",
  "CITIBANK",
  "CITIGROUP",
  "CITI",
  "US BANK",
  "U S BANK",
  "WELLS FARGO",
  "BANK OF AMERICA",
  "BANKAMERICA",
  "AMERICAN EXPRESS",
  "AMEX",
  "PNC",
  "KEYBANK",
  "KEY BANK",
  "FIFTH THIRD",
  "M&T",
  "M & T",
  "HUNTINGTON",
  "CAPITAL ONE",
  "GOLDMAN SACHS",
  "BANK OF NEW YORK MELLON",
  "BNY MELLON",
  "VISA",
  "MASTERCARD",
  "MASTER CARD",
].map((b) => b.split(" "));

/** What may remain beside a bank's name for it still to be the bank or its card program. */
const BANK_RESIDUE = new Set(
  `CARD CARDS PCARD PCARDS NET TRAVEL PURCHASING PURCHASE PROCUREMENT CORPORATE FLEET COMMERCIAL
  PROGRAM SERVICES SERVICE SECURITIES FINANCIAL BANK NA N A TRUST CO & AND THE`.split(/\s+/),
);

/** "JP MORGAN - P CARD": a bank's card program or the bank itself, never a person named Morgan. */
function bankOrCardProgram(ws: string[]): string | null {
  const rest = [...ws];
  let found = false;
  for (const seq of BANK_NAMES) {
    for (let i = 0; i + seq.length <= rest.length; i++) {
      if (seq.every((w, j) => rest[i + j] === w)) {
        rest.splice(i, seq.length);
        found = true;
        break;
      }
    }
  }
  const hasCard = rest.some(
    (w) => w === "CARD" || w === "CARDS" || w === "PCARD" || w === "PCARDS",
  );
  if (!found && !hasCard) return null;
  // single letters ("P CARD", "T CARD") are program codes; any other word could be a person's.
  if (!rest.every((w) => BANK_RESIDUE.has(w) || w.length === 1)) return null;
  return hasCard ? "card_program" : "bank_name";
}

/** Legal forms that states write letter by letter ("L.P.", "L L C", "P.C.", "N.A."). */
const SPELLED_FORMS = ["LLLP", "PLLC", "LLC", "LLP", "PLC", "LP", "PC", "PA", "NA"];
const SPELLED_FORM_AT_END = new RegExp(
  `^(.*?[^\\s,])(\\s*,\\s*|\\s+)(${SPELLED_FORMS.map((f) => Array.from(f).join("(?:\\.\\s*|\\s+)")).join("|")})\\.?\\s*$`,
);

/**
 * "DELL MARKETING, L.P.", "LANDMARK STRUCTURES I, L.P.", "ACME BUILDERS L L C": a legal form
 * spelled letter by letter at the end of a name is the form, not a person's initials, so it is
 * joined ("LP"). Only where nothing says it could be initials: after a comma (not one inside a
 * "LAST,FIRST" name), or (for a dotted form or one of three letters or more) after words that do
 * not read as a person's. A two-letter form written with spaces alone ("SMITH JOHN L P", "NGUYEN
 * THANH L P") may be two middle initials, so it stays as written.
 */
function joinSpelledLegalForm(name: string): string {
  const upper = name.toUpperCase().trim();
  const m = SPELLED_FORM_AT_END.exec(upper);
  if (!m) return name;
  const [before, sep, form] = [capture(m, 1), capture(m, 2), capture(m, 3)];
  const letters = form.replace(/[^A-Z]/g, "");
  // "SMITH,JOHN,L.P." (LAST,FIRST,MIDDLE with no spaces): that comma separates a person's names.
  const comma = sep.includes(",") && !/,\S/.test(before);
  if (!comma) {
    const dotted = form.includes(".");
    if (!dotted && letters.length < 3) return name;
    const ws = words(before);
    if (ws.length === 0 || lastOf(ws).length === 1) return name;
    if (personLike(ws) || embedsPersonName(ws)) return name;
  }
  return `${before} ${letters}`;
}

function words(name: string): string[] {
  return name
    .toUpperCase()
    .replace(/D\/B\/A/g, " DBA ")
    .replace(/'S\b/g, "S")
    .replace(/[^A-Z0-9&]+/g, " ")
    .split(" ")
    .filter((w) => w !== "");
}

function personLike(ws: string[]): string | null {
  const plain = ws.filter((w) => w !== "&" && w !== "AND");
  if (plain.some((w) => /\d/.test(w))) return null;
  const joined = plain.length < ws.length;
  if (plain.length < 2 || plain.length > (joined ? 6 : 4)) return null;
  if (plain[0] === "SAINT" || plain[0] === "ST") return null;
  if (plain.some((w) => PLACE_ABBREVIATIONS.has(w))) return null;
  const place = placePrefixLength(plain);
  if (plain.some((w, i) => GIVEN.has(w) && i >= place)) return "given_name";
  const initials = plain.filter((w) => w.length === 1).length;
  if (initials >= 1 && initials < plain.length && plain.length <= 4) return "initial";
  return null;
}

/** A given name next to a middle initial ("LAURA B PLATT", "PLATT LAURA B") anywhere in the name. */
function embedsPersonName(ws: string[]): boolean {
  for (let i = 0; i + 1 < ws.length; i++) {
    const a = itemAt(ws, i);
    const b = itemAt(ws, i + 1);
    if (GIVEN.has(a) && b.length === 1) return true;
    if (a.length === 1 && i > 0 && GIVEN.has(itemAt(ws, i - 1))) return true;
  }
  return false;
}

/** Classify one payee name. */
export function classifyName(name: string): NameVerdict {
  name = joinSpelledLegalForm(name);
  const ws = joinDottedDC(name, words(name));
  if (ws.length === 0) return { kind: "unknown", rule: "empty" };
  const text = ` ${ws.join(" ")} `;

  // A district, county, board, "CITY OF ..." and the like is never a person.
  if (isEntityName(ws) || isCouncilOfGovernments(name, ws))
    return { kind: "organization", rule: "entity_word" };

  // Signals that a person is named, whatever else the name holds.
  if (/ (ESTATE|EST) OF /.test(text) || ws[0] === "ESTATE" || / (DECEASED|DECD|HEIRS) /.test(text))
    return { kind: "person", rule: "estate_of_person" };
  if (/ (LIVING|REVOCABLE|IRREVOCABLE|FAMILY) TRUST /.test(text))
    return { kind: "person", rule: "personal_trust" };
  // An honorific counts only when no company suffix or organization word follows ("MR TANNER
  // DEVELOPMENT AND CONSTRUCTION INC" is a company).
  if (
    HONORIFICS.has(firstOf(ws)) &&
    ws.length >= 2 &&
    !ws.some((w) => LEGAL_FORMS.has(w) || ORG_WORDS.has(w))
  )
    return { kind: "person", rule: "honorific" };
  const bank = bankOrCardProgram(ws);
  if (bank) return { kind: "organization", rule: bank };
  const dba = ws.indexOf("DBA");
  if (dba > 0) {
    const before = ws.slice(0, dba);
    const beforeIsOrg = before.some((w) => LEGAL_FORMS.has(w) || ORG_WORDS.has(w));
    if (!beforeIsOrg && personLike(before)) return { kind: "person", rule: "dba_person" };
  }

  const hasLegalForm = ws.some((w) => LEGAL_FORMS.has(w));
  // "LAST,FIRST,MIDDLE" with no space after the comma (PeopleSoft VISION and others): a person
  // unless a legal form or an institution word is present.
  if (
    !hasLegalForm &&
    !ws.some((w) => ORG_WORDS.has(w)) &&
    /^[A-Za-z'.-]+(,[A-Za-z'.-]+){1,2}( [A-Za-z'.-]+)*$/.test(name.trim())
  )
    return { kind: "person", rule: "comma_joined_name" };
  // A credential or generation suffix follows a person's name ("MARTIN MARK L DO", "SMITH JOHN JR").
  const hasOrgWord = ws.some((w) => ORG_WORDS.has(w));
  const hasGiven = ws.some((w) => GIVEN.has(w));
  if (
    !hasLegalForm &&
    !hasOrgWord &&
    ws.length >= 2 &&
    ws.slice(1).some((w) => isCredential(w, hasGiven) || GENERATION.has(w))
  )
    return { kind: "person", rule: "credential_or_suffix" };
  const stripped = ws.filter((w) => !PRACTICE_FORMS.has(w));
  if (stripped.length < ws.length && !hasLegalForm && !hasOrgWord) {
    if (personLike(stripped) || (stripped.length >= 2 && stripped.length <= 4))
      return { kind: "person", rule: "practice_of_person" };
  }

  if (hasLegalForm) return { kind: "organization", rule: "legal_form" };
  // "SMITH JOHN TRUSTEE": a trustee is a person unless an institution is named; never shown on
  // the word TRUSTEE alone.
  const trustee = ws.some((w) => TRUSTEE_WORDS.has(w));
  if (trustee && !hasOrgWord) {
    const rest = ws.filter((w) => !TRUSTEE_WORDS.has(w) && w !== "AS" && w !== "OF" && w !== "THE");
    return personLike(rest)
      ? { kind: "person", rule: "trustee_of_person" }
      : { kind: "unknown", rule: "trustee" };
  }
  if (!hasOrgWord) {
    const person = personLike(ws);
    if (person) return { kind: "person", rule: person };
  }
  // "Law Offices of Laura B Platt": a business that carries a person's full name is not shown on
  // the strength of its words alone; the state's own entity type or a reviewed list must say so.
  if (embedsPersonName(ws)) return { kind: "unknown", rule: "embedded_person_name" };
  if (hasOrgWord) return { kind: "organization", rule: "institution_word" };
  // "TRUST" is an organization word only when nothing in the name reads as a person ("JOHN SMITH
  // TRUST" stays withheld, above); a trust with no person signal is a fund or an institution.
  if (ws.includes("TRUST") && ws.length >= 2) return { kind: "organization", rule: "trust_word" };
  if (ws.some((w) => PLACE_ABBREVIATIONS.has(w) || (w === "DC" && !hasGiven)) && ws.length >= 2)
    return { kind: "unknown", rule: "place_abbreviation" };
  return {
    kind: "unknown",
    rule: ws.length === 1 ? "single_word" : "no_signal",
  };
}

/** True if the name reads as a person's: the one question most callers need. */
export function isPersonLike(name: string): boolean {
  return classifyName(name).kind === "person";
}

/** Words that mark a government payee, for the payee row's kind. */
const GOVERNMENT_WORDS = new Set(
  `COUNTY COUNTIES CITY TOWN TOWNSHIP TWP VILLAGE BOROUGH STATE DEPARTMENT DEPT FEDERAL GOVERNMENT
  MUNICIPAL TREASURER TREASURY COMPTROLLER DISTRICT DIST ISD USD BOARD COMMISSION AUTHORITY COURT
  COURTS POLICE SHERIFF TRIBE TRIBAL NATION CNTY COMMISSIONERS DISTRICTS`.split(/\s+/),
);

/** "COUNTY OF X", "STATE OF X", "DEPT OF X": the body itself, whatever else the name holds. */
const GOVERNMENT_LEADS = new Set(
  `COUNTY CITY TOWN TOWNSHIP VILLAGE BOROUGH STATE DEPARTMENT DEPT COMMONWEALTH OFFICE BOARD
  COMMISSION TREASURER COMPTROLLER SHERIFF`.split(/\s+/),
);

/** Words that show a company or a private nonprofit using a place's name ("SALT CITY CONSTRUCTORS",
 *  "CAPITAL DISTRICT PHYSICIANS HEALTH PLAN", "THE RESEARCH FOUNDATION FOR THE STATE"). */
const PRIVATE_WORDS = new Set(
  `CONSTRUCTION CONSTRUCTORS CONTRACTORS BUILDERS SOLUTIONS CONSULTING CONSULTANTS TECHNOLOGIES
  SOFTWARE PHYSICIANS PHYSICIAN HEALTHCARE PLAN PLANS FOUNDATION ASSOCIATION ASSN SOCIETY CHAMBER
  CHARITIES MINISTRIES CHURCH ARC BANK BANCORP INSURANCE MUTUAL FINANCIAL HOLDINGS PARTNERS GROUP
  ENTERPRISES INDUSTRIES MOTORS SUPPLY EQUIPMENT PRODUCTS PHARMACY LABORATORIES RESEARCH MANAGEMENT
  ASSOCIATES MEDICAL TRUST`.split(/\s+/),
);

/**
 * Does the name read as a public body? Words like STATE and CITY appear in companies' names too, so
 * a legal form or a private-sector word vetoes them, unless the name leads with "COUNTY OF" and the like.
 */
export function looksGovernmental(name: string): boolean {
  const ws = words(joinSpelledLegalForm(name));
  if (isCouncilOfGovernments(name, ws)) return true;
  if (ws.some((w) => LEGAL_FORMS.has(w))) return false;
  const lead = ws[0] === "THE" ? 1 : 0;
  if (GOVERNMENT_LEADS.has(ws[lead] ?? "") && ws[lead + 1] === "OF") return true;
  if (ws.some((w) => PRIVATE_WORDS.has(w))) return false;
  return ws.some((w) => GOVERNMENT_WORDS.has(w));
}
