// The person-name detector: people are found in every format states use, organizations need
// positive evidence, and nothing person-like is ever classed as an organization.
import { describe, expect, it } from "vitest";
import { classifyName, isPersonLike } from "../../pipeline/checkbooks/lib/person.ts";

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
