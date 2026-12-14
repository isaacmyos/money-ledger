// The person-name detector: people are found in every format states use, organizations need
// positive evidence, and nothing person-like is ever classed as an organization.
import { describe, expect, it } from "vitest";
import {
  classifyName,
  isPersonLike,
  looksGovernmental,
} from "../../pipeline/checkbooks/lib/person.ts";

const PEOPLE = [
  "WELTER GARY L", // Minnesota: last, first, middle initial
  "SCHUTZ DAVID JOHN",
  "WENKER JOHN",
  "JUSTIN C MUSTAFA", // Connecticut: first, initial, last
  "ROBERT F MILLER",
  "ANN E WITHEY",
  "NOVOTNY DONALD G & SARA B", // couples
  "HOLM SCOTT ALLEN & TINA",
  "ANTHONY SCHALLER DBA TONYS CONOCO", // sole proprietors doing business as
  "WILLIAMS DAVID P & CATHERINE M DBA BEAR",
  "MARTIN MARK L DO", // credentials and suffixes
  "MARK SMITH MD PA",
  "JOHN Q SMITH JR",
  "ESTATE OF MARY JONES", // estates and personal trusts
  "SMITH FAMILY TRUST",
  "DR JANE DOE", // honorifics
  "MRS LINDA KAY",
];

const ORGANIZATIONS = [
  "MEDICA HEALTH PLANS",
  "HEALTHPARTNERS INC",
  "DEPT OF SOCIAL SERVICES",
  "CITY OF HARTFORD",
  "J D'AMELIA AND ASSOCIATES LLC",
  "MINN UNIV OF MPLS",
  "ANDERSEN CORP",
  "SAINT MARYS UNIVERSITY",
  "CIANBRO/MIDDLESEX XV A JOINT VENTURE",
  "AMES KRAEMER JOINT VENTURE II",
];

describe("classifyName", () => {
  it.each(PEOPLE)("reads %s as a person", (name) => {
    expect(classifyName(name).kind).toBe("person");
    expect(isPersonLike(name)).toBe(true);
  });

  it.each(ORGANIZATIONS)("reads %s as an organization", (name) => {
    expect(classifyName(name).kind).toBe("organization");
  });

  it("names the rule that decided", () => {
    expect(classifyName("ESTATE OF MARY JONES").rule).toBe("estate_of_person");
    expect(classifyName("SMITH LIVING TRUST").rule).toBe("personal_trust");
    expect(classifyName("WELTER GARY L").rule).toBe("given_name");
    expect(classifyName("ACME INC").rule).toBe("legal_form");
  });

  it("leaves names without evidence unknown, never organization", () => {
    for (const name of ["BLUE PLUS", "EDUCAUSE", "PRAIRIE MEADOWS", "U CARE MINN", "Undisclosed"])
      expect(classifyName(name).kind).toBe("unknown");
  });

  it("does not let a business name that carries a person's full name pass as an organization", () => {
    expect(classifyName("LAW OFFICES OF LAURA B PLATT").kind).not.toBe("organization");
    expect(classifyName("THE LAW OFFICES OF LAURA B PLATT ESQ").kind).not.toBe("organization");
  });

  it("errs toward privacy: an organization named like a person is withheld, not named", () => {
    // Deere & Company appears as "JOHN DEERE": hidden among individuals, never shown as a person.
    expect(classifyName("JOHN DEERE").kind).toBe("person");
  });

  it("ignores case, punctuation and spacing", () => {
    expect(classifyName("welter, gary l.").kind).toBe("person");
    expect(classifyName("  Acme   Holdings,  L.L.C. ").kind).toBe("organization");
  });
});

describe("bank card programs, trustees, estates", () => {
  it.each([
    "JP MORGAN - P CARD",
    "JP MORGAN - NET CARD",
    "JP MORGAN - T CARD",
    "JPMORGAN CHASE PURCHASING CARD",
    "US BANK PCARD",
    "WELLS FARGO",
    "MORGAN STANLEY",
  ])("reads %s as an organization, not a person named Morgan", (name) =>
    expect(classifyName(name).kind).toBe("organization"),
  );
  it("still withholds a person who merely shares a word with a card program", () => {
    for (const name of [
      "MARY CHASE P CARD",
      "JOHN MORGAN",
      "MORGAN JAMES T",
      "JOHN SMITH DBA JP MORGAN P CARD",
    ])
      expect(classifyName(name).kind).toBe("person");
  });
  it("reads a trustee as a person unless an institution is named", () => {
    expect(classifyName("SMITH JOHN TRUSTEE").kind).toBe("person");
    expect(classifyName("TRUSTEE").kind).toBe("unknown");
    expect(classifyName("US BANK NA TRUSTEE").kind).toBe("organization");
    expect(classifyName("SHELBY COUNTY TRUSTEE").kind).toBe("organization");
  });
  it.each([
    "ESTATE OF JOHN SMITH",
    "THE ESTATE OF MARY JONES",
    "EST OF JOHN SMITH",
    "SMITH JOHN DECEASED",
    "ESTATE OF SMITH FAMILY",
  ])("reads %s as a person", (name) => expect(classifyName(name).kind).toBe("person"));
});

describe("looksGovernmental", () => {
  it.each([
    "COUNTY OF ERIE",
    "CITY OF HARTFORD",
    "TOWN OF X",
    "STATE OF NEW YORK",
    "DEPT OF HEALTH",
    "DEPARTMENT OF REVENUE",
    "THE COUNTY OF X",
    "ERIE COUNTY BOARD OF EDUCATION",
    "NASSAU COUNTY",
    "WATER DISTRICT",
    "SAN DIEGO UNIFIED SCHOOL DIST",
  ])("%s is a public body", (name) => expect(looksGovernmental(name)).toBe(true));
  it.each([
    "CITY BANK NA",
    "XEROX STATE & LOCAL SOLUTIONS INC",
    "SALT CITY CONSTRUCTORS",
    "CSRA STATE AND LOCAL SOLUTIONS LLC",
    "CAPITAL DISTRICT PHYSICIANS HEALTH PLAN",
    "THE RESEARCH FOUNDATION FOR THE STATE",
    "STATE STREET BANK & TRUST CO",
    "CGI FEDERAL INC",
    "ARC OF WASHINGTON COUNTY INC",
    "JP MORGAN - P CARD",
  ])("%s is a company, not a public body", (name) => expect(looksGovernmental(name)).toBe(false));
});

describe("district and entity words are never a person", () => {
  it.each([
    "BRANDON VALLEY SCHOOL DISTRICT",
    "BRANDON VALLEY SCH DIST",
    "BRANDON VALLEY SCHOOL DISTRICT 49-2",
    "JAMES COUNTY",
    "MARY BOARD OF EDUCATION",
    "DR JOHN SMITH SCHOOL DISTRICT",
    "ESTATE OF JOHN SMITH COUNTY",
    "SMITH JOHN DBA BROWN COUNTY",
    "CITY OF JOHN SMITH",
    "TOWN OF GRACE",
    "ROBERT SMITH COMMISSION",
    "MARY AUTHORITY",
    "JOHN A SMITH COUNTY BOARD",
  ])("%s is an organization", (name) => {
    expect(classifyName(name).kind).toBe("organization");
    expect(isPersonLike(name)).toBe(false);
  });
  it("still reads real people as people", () => {
    for (const n of ["BRANDON VALLEY", "JOHN SMITH", "ESTATE OF JOHN SMITH", "MR BRANDON LEE"])
      expect(isPersonLike(n), n).toBe(true);
  });
  it.each(["BRANDON VALLEY SCHOOL DISTRICT", "CITY OF JOHN SMITH", "JAMES COUNTY"])(
    "%s is a public body",
    (name) => expect(looksGovernmental(name)).toBe(true),
  );
});

describe("place names are not first names; Houston regressions", () => {
  it.each([
    "HOUSTON WATERWORKS TEAM",
    "HOUSTON WATERWORKS",
    "TEXAS JV",
    "HOUSTON AIRPORT SYSTEM PARTNERS",
    "WASHINGTON STATE LOTTERY TEAM",
    "DALLAS COUNTY",
    "HARRIS COUNTY ESD 5",
    "CITY OF HOUSTON",
    "PORT HOUSTON AUTHORITY",
    "HOUSTON FIRST CORPORATION BOARD",
    "TEXAS AGENCY FOR PUBLIC EDUCATION",
    "AUSTIN COMMUNITY TRUST",
    "HOUSTON ENDOWMENT TRUST",
  ])("%s is an organization", (name) => expect(classifyName(name).kind, name).toBe("organization"));
  it.each(["HOUSTON JOHN", "WASHINGTON GEORGE", "JOHN SMITH TRUST", "SMITH FAMILY TRUST"])(
    "%s stays withheld as a person",
    (name) => expect(isPersonLike(name), name).toBe(true),
  );
  it("an ambiguous single word is never shown as an organization", () => {
    expect(classifyName("HOUSTON").kind).toBe("unknown");
  });
});

describe("two-word place names are not first names (San Francisco)", () => {
  it.each([
    "SAN FRANCISCO SYMPHONY",
    "SAN FRANCISCO OPERA",
    "LOS ANGELES PHILHARMONIC",
    "SAN JOSE WATER",
    "LAS VEGAS VALLEY",
  ])("%s is not read as a person", (name) => expect(isPersonLike(name), name).toBe(false));
  it.each(["SAN FRANCISCO MARIA", "LOS ANGELES JOHN SMITH"])(
    "%s stays withheld: a later given name still counts",
    (name) => expect(isPersonLike(name), name).toBe(true),
  );
  it("a single word that is a place stays as before", () => {
    expect(isPersonLike("HOUSTON JOHN")).toBe(true);
  });
});

describe("a company suffix or organization word beats an honorific or a first name (Mesa)", () => {
  it.each([
    "MR Tanner Development and Construction Inc",
    "Kinder Morgan Operating LP 'A'",
    "KINDER MORGAN OPERATING LP A",
    "DR JOHN SMITH INC",
    "MRS BROWN CONSTRUCTION",
    "KINDER MORGAN OPERATING",
  ])("%s is an organization", (name) => expect(classifyName(name).kind, name).toBe("organization"));
  it("an honorific alone still marks a person", () => {
    expect(isPersonLike("MR JOHN SMITH")).toBe(true);
  });
});

describe("geographic words mark an entity (Denver)", () => {
  it.each([
    "ROCKY MOUNTAIN PUBLIC MEDIA",
    "Rocky Mountain Health Plans",
    "ROCKY MOUNTAIN RIVER",
    "PACIFIC COAST BUILDERS",
    "WESTERN SLOPE ALLIANCE",
    "AMERICAN MOUNTAIN WEST",
  ])("%s is an organization", (name) => expect(classifyName(name).kind, name).toBe("organization"));
  it.each(["JOHN LAKE", "BRANDON VALLEY", "JOHN A LAKE", "MARY RIVER"])(
    "%s stays withheld as a person",
    (name) => expect(isPersonLike(name), name).toBe(true),
  );
});

describe("legal forms spelled with dots or spaces are suffixes, not initials (Dallas, Baltimore, North Carolina)", () => {
  it.each([
    "DELL MARKETING, L.P.",
    "AUSTIN BRIDGE & ROAD, L.P.",
    "LANDMARK STRUCTURES I, L.P.",
    "Wheelabrator Baltimore, L.P.",
    "ACME BUILDERS L L C",
    "ACME BUILDERS L.L.C.",
    "Acme Co., L.L.C.",
    "ACME PARTNERS L.L.L.P.",
    "TRUIST BANK, N.A.",
    "CITIBANK, N.A.",
  ])("%s is an organization", (name) => {
    expect(classifyName(name).kind, name).toBe("organization");
    expect(isPersonLike(name), name).toBe(false);
  });
  it("reads a spelled form as the joined one", () => {
    expect(classifyName("DELL MARKETING, L.P.").rule).toBe("legal_form");
    // "P.C." is the professional-practice form, so a practice named for its people stays held.
    expect(classifyName("Hazen and Sawyer, P.C.").rule).toBe("practice_of_person");
    expect(classifyName("JOHN SMITH, P.A.").kind).toBe("person");
  });
  it.each([
    "JOHN L P SMITH", // initials in the middle of a name
    "SMITH JOHN L P", // last, first, two middle initials
    "SMITH JOHN L.P.",
    "SMITH, JOHN P.C.",
    "NGUYEN THANH L P", // a two-letter form written with spaces alone may be initials
    "DELL MARKETING L.P.", // a given name before, and no comma
    "LANDMARK STRUCTURES I L.P.", // a lone letter before
    "JOHN L WORTHAM & SON L P",
    "R.E. Harrington",
  ])("%s stays withheld", (name) => {
    expect(classifyName(name).kind, name).not.toBe("organization");
    expect(looksGovernmental(name), name).toBe(false);
  });
});

describe("organization words and abbreviations (North Carolina, San Francisco)", () => {
  it.each([
    "REGION M COG",
    "CENTRALINA COUNCIL OF GOVERNMENTS",
    "UNC CHARLOTTE",
    "UNC GREENSBORO",
    "UNC-CHAPEL HILL",
    "MINN UNIV OF MPLS",
    "BAYVIEW HUNTERS PT FNDTN FOR COMM IMPROV",
  ])("%s is an organization", (name) => expect(classifyName(name).kind, name).toBe("organization"));
  it("a council of governments is a public body", () => {
    expect(looksGovernmental("REGION M COG")).toBe(true);
    expect(classifyName("REGION M COG").rule).toBe("entity_word");
  });
  it.each(["JOHN SMITH", "SMITH JOHN SR", "MARY L JONES", "SMITH JOHN COG", "MARY SMITH COG"])(
    "%s stays a person",
    (name) => expect(isPersonLike(name), name).toBe(true),
  );
  it.each([
    "JAMES A COGGINS AND TRACIE SCHAEFFER-COG", // a cut-off surname, not a council
    "COG",
    "SMITH COGG",
    "SMITH UNC",
    "CASPER BOEHM JR TRUST ACCT", // a person's account
    "JENNIFER KURTZ TRUST ACCT",
    "SMITH FRED LAWN SVC",
  ])("%s is never shown as an organization", (name) =>
    expect(classifyName(name).kind, name).not.toBe("organization"),
  );
});

describe("state names that are never first names (Baltimore)", () => {
  it.each(["CASH CAMPAIGN OF MARYLAND", "MES/MARYLAND", "MARYLAND", "HEALTHY KIDS MARYLAND"])(
    "%s is not read as a person",
    (name) => expect(isPersonLike(name), name).toBe(false),
  );
  it.each([
    "MARY LAND", // a person, not the state
    "LAND MARY",
    "MARYLAND JOHN SMITH", // a later given name still counts
    "VIRGINIA L SMITH",
    "SMITH CAROLINA M",
  ])("%s stays a person", (name) => expect(isPersonLike(name), name).toBe(true));
  it.each(["VIRGINIA SMITH", "SMITH VIRGINIA", "CAROLINA JONES", "GEORGIA BROWN"])(
    "%s is never shown as an organization",
    (name) => expect(classifyName(name).kind, name).not.toBe("organization"),
  );
  it.each(["VIRGINIA SMITH LLC", "CAROLINA HEALTH SERVICES", "MARYLAND ART PLACE INC"])(
    "%s is an organization: a suffix or organization word is present",
    (name) => expect(classifyName(name).kind, name).toBe("organization"),
  );
});

describe("a comma in a LAST,FIRST name is not a legal form's comma", () => {
  it.each(["SMITH,JOHN,L.P.", "SMITH,JOHN,P.C.", "DOE,JANE L.L.C"])("%s stays withheld", (name) =>
    expect(classifyName(name).kind, name).not.toBe("organization"),
  );
  it.each(["CASHTIME,L.L.C", "Allison, Bass & Magee, L.L.P."])("%s is an organization", (name) =>
    expect(classifyName(name).kind, name).toBe("organization"),
  );
});

describe("DC is the District of Columbia, not a credential, unless a given name is present (District of Columbia)", () => {
  it.each([
    "KIPP DC",
    "DC WATER",
    "FRIENDSHIP PUBLIC CHARTER SCHOOL DC",
    "ROCKETSHIP ED DC PUB CHARTER",
    "WASHINGTON DC ECONOMIC PARTNER",
    "METHODIST HOME OF DC",
    "BRINTON WOODS OF WASHINGTON DC",
    "EDUCARE DC",
    "METHODIST HOME OF WASHINGTON D.C.",
  ])("%s is not read as a person", (name) => {
    expect(classifyName(name).kind, name).not.toBe("person");
    expect(isPersonLike(name), name).toBe(false);
  });
  it("names the District by its abbreviation alone only as unknown, never as an organization", () => {
    expect(classifyName("KIPP DC")).toEqual({ kind: "unknown", rule: "place_abbreviation" });
    expect(classifyName("METHODIST HOME OF WASHINGTON D.C.").rule).toBe("place_abbreviation");
    expect(classifyName("DC WATER").kind).toBe("organization");
    expect(classifyName("FRIENDSHIP PUBLIC CHARTER SCHOOL DC").kind).toBe("organization");
  });
  it.each([
    "JOHN SMITH DC", // a chiropractor
    "SMITH JOHN DC",
    "SMITH JOHN D.C.",
    "SMITH, JOHN D.C.",
    "ROBERT FOR DC", // a committee named for a candidate
    "WILL MERRIFIELD FOR DC",
    "SMITH D.C.", // a surname and two initials
    "D.C. SMITH",
  ])("%s stays withheld as a possible person", (name) =>
    expect(isPersonLike(name), name).toBe(true),
  );
  it("still reads other credentials after a name with no given name", () => {
    expect(isPersonLike("SMITH MD")).toBe(true);
    expect(isPersonLike("KIPP DO")).toBe(true);
  });
});
