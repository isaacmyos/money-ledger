// The privacy rules, end to end: people are only ever counted in the individuals total, the
// state's own flags and redactions win, organizations need evidence, and no withheld name can
// reach a checkbook file.
import { describe, expect, it } from "vitest";
import { INDIVIDUALS_LABEL, validateCheckbookFile } from "../../schema/checkbook.ts";
import { assembleYear } from "../../pipeline/checkbooks/lib/assemble.ts";
import {
  buildPayees,
  classifyPayee,
  type PrivacyConfig,
} from "../../pipeline/checkbooks/lib/privacy.ts";
import { nameKey } from "../../shared/names.ts";
import { PRIVACY_RULES } from "../../pipeline/checkbooks/lib/rules-text.ts";
import { firstOf } from "../../shared/must.ts";

const CONFIG: PrivacyConfig = {
  redactedLabels: ["Undisclosed"],
  bulkLabels: ["Payments from Agency Sub-systems"],
  isIndividualType: (t) => t === "Individual - Sole Proprietor",
  isOrganizationType: (t) => t === "Corporation",
  isGovernmentType: (t) => t === "Governmental",
  knownOrganizations: new Set(["BLUE PLUS"].map(nameKey)),
};

describe("classifyPayee kinds", () => {
  const cfg: PrivacyConfig = {
    ...CONFIG,
    knownOrganizations: new Set(
      ["XEROX STATE & LOCAL SOLUTIONS INC", "CITY BANK NA", "SALT CITY CONSTRUCTORS"].map(nameKey),
    ),
  };
  it("keeps a reviewed organization an organization, whatever its words", () => {
    for (const n of ["XEROX STATE & LOCAL SOLUTIONS INC", "CITY BANK NA", "SALT CITY CONSTRUCTORS"])
      expect(classifyPayee(n, [], cfg)).toMatchObject({ kind: "organization", verified: true });
  });
  it("still takes the state's own government type, and public-body words", () => {
    expect(classifyPayee("SALT CITY CONSTRUCTORS", ["Governmental"], cfg)).toMatchObject({
      kind: "government",
    });
    expect(classifyPayee("COUNTY OF ERIE", [], cfg)).toMatchObject({ kind: "government" });
    expect(classifyPayee("CAPITAL DISTRICT PHYSICIANS HEALTH PLAN", [], cfg)).toMatchObject({
      kind: "organization",
    });
  });
  it("counts bank card lines as organizations and estates and trustees as individuals", () => {
    expect(classifyPayee("JP MORGAN - P CARD", [], cfg)).toMatchObject({
      bucket: "candidate",
      kind: "organization",
      verified: true,
    });
    expect(classifyPayee("ESTATE OF JOHN SMITH", ["Corporation"], cfg)).toMatchObject({
      bucket: "individual",
    });
    expect(classifyPayee("SMITH JOHN TRUSTEE", [], cfg)).toMatchObject({ bucket: "individual" });
  });
});

describe("classifyPayee", () => {
  it("counts the state's own person flag, whatever the name says", () => {
    expect(
      classifyPayee("CREATIVE OFFICE INTERIORS", ["Individual - Sole Proprietor"], CONFIG),
    ).toMatchObject({
      bucket: "individual",
      reason: "state_flag_individual",
    });
  });

  it("counts withheld names and empty names as individuals", () => {
    expect(classifyPayee("Undisclosed", [], CONFIG)).toMatchObject({ reason: "state_redacted" });
    expect(classifyPayee("  ", [], CONFIG)).toMatchObject({ reason: "state_redacted" });
  });

  it("lets the detector overrule an organization entity type", () => {
    expect(classifyPayee("ROBERT F MILLER", ["Corporation"], CONFIG)).toMatchObject({
      bucket: "individual",
      reason: "person_like_name",
    });
  });

  it("keeps bulk lines apart, under the state's label", () => {
    expect(classifyPayee("PAYMENTS FROM AGENCY SUB-SYSTEMS", [], CONFIG)).toEqual({
      bucket: "not_itemized",
      label: "Payments from Agency Sub-systems",
    });
  });

  it("verifies organizations only on evidence", () => {
    expect(classifyPayee("GT INDEPENDENCE", [], CONFIG)).toMatchObject({ verified: false });
    expect(classifyPayee("GT INDEPENDENCE", ["Corporation"], CONFIG)).toMatchObject({
      verified: true,
    });
    expect(classifyPayee("BLUE PLUS", [], CONFIG)).toMatchObject({
      verified: true,
      rule: "reviewed_list",
    });
    expect(classifyPayee("CITY OF HARTFORD", ["Governmental"], CONFIG)).toMatchObject({
      kind: "government",
    });
  });
});

const PEOPLE = ["WELTER GARY L", "JUSTIN C MUSTAFA", "Undisclosed", "SOLE PROP SHOP"];
const INPUTS = [
  { name: "ACME CORP", cents: 900_000_00 },
  { name: "Acme Corp.", cents: 100_000_00 }, // another spelling of the same payee
  { name: "CITY OF HARTFORD", cents: 500_000_00, stateType: "Governmental" },
  { name: "BLUE PLUS", cents: 400_000_00 },
  { name: "WELTER GARY L", cents: 300_000_00 },
  { name: "JUSTIN C MUSTAFA", cents: 250_000_00, stateType: "Corporation" },
  { name: "Undisclosed", cents: 200_000_00 },
  { name: "SOLE PROP SHOP", cents: 150_000_00, stateType: "Individual - Sole Proprietor" },
  { name: "MYSTERY THINGS", cents: 120_000_00 }, // no evidence: held, not named
  { name: "Payments from Agency Sub-systems", cents: 80_000_00 },
  { name: "SMALL VENDOR INC", cents: 1_234_56 },
];
const TOTAL = INPUTS.reduce((s, p) => s + p.cents, 0) + 10_000_00; // payees below a threshold

describe("buildPayees", () => {
  const p = buildPayees(INPUTS, TOTAL, CONFIG, 4, (s) => s);

  it("lists only verified organizations, combining spellings", () => {
    expect(p.rows.map((r) => r.name)).toEqual([
      "ACME CORP",
      "CITY OF HARTFORD",
      "BLUE PLUS",
      "SMALL VENDOR INC",
    ]);
    expect(p.rows[0]).toMatchObject({
      cents: 1_000_000_00,
      originalNames: ["ACME CORP", "Acme Corp."],
    });
  });

  it("aggregates every person and withheld payee into one total", () => {
    expect(p.individualsCents).toBe(300_000_00 + 250_000_00 + 200_000_00 + 150_000_00);
    expect(p.individualsCount).toBe(4);
  });

  it("holds an unverified top payee back, in 'other', and logs it", () => {
    const held = p.redaction.find((r) => r.reason === "unverified_name_held");
    expect(held).toMatchObject({ payees: 1, cents: 120_000_00 });
    expect(p.heldForReview).toEqual([{ name: "MYSTERY THINGS", cents: 120_000_00 }]);
  });

  it("adds up to the total", () => {
    const rows = p.rows.reduce((s, r) => s + r.cents, 0);
    expect(rows + p.individualsCents + p.notItemizedCents + p.otherCents).toBe(TOTAL);
    expect(p.notItemizedCents).toBe(80_000_00);
  });

  it("logs every withheld payee by reason, with the detector's rules", () => {
    const reasons = Object.fromEntries(p.redaction.map((r) => [r.reason, r.payees]));
    expect(reasons).toEqual({
      person_like_name: 2,
      state_flag_individual: 1,
      state_redacted: 1,
      unverified_name_held: 1,
    });
    expect(p.redaction.find((r) => r.reason === "person_like_name")?.rules).toEqual({
      given_name: 2,
    });
    expect(p.namesDigest).toMatch(/^[0-9a-f]{64}$/);
  });

  it("withholds a whole payee when any of its spellings reads as a person", () => {
    const q = buildPayees(
      [
        { name: "SMITH JOHN A", cents: 500_00 },
        { name: "Smith, John A.", cents: 500_00, stateType: "Corporation" },
      ],
      1_000_00,
      CONFIG,
      10,
      (s) => s,
    );
    expect(q.rows).toEqual([]);
    expect(q.individualsCents).toBe(1_000_00);
  });

  it("gives the same digest for the same withheld set in any order", () => {
    const again = buildPayees([...INPUTS].reverse(), TOTAL, CONFIG, 4, (s) => s);
    expect(again.namesDigest).toBe(p.namesDigest);
  });
});

describe("a checkbook file built from people's payments", () => {
  it("never contains their names, anywhere", () => {
    const payees = buildPayees(INPUTS, TOTAL, CONFIG, 4, (s) => s);
    const { year, redaction } = assembleYear({
      fiscalYear: 2025,
      startMonth: 7,
      complete: true,
      precision: 1,
      totalCents: TOTAL,
      paymentCount: 11,
      agencies: [{ name: "Dept. of Things", cents: TOTAL, count: 11 }],
      agencyName: (s) => s,
      categories: [{ code: "1", name: "Things", category: "other", rule: "test", cents: TOTAL }],
      payees,
      monthly: [{ month: "2024-07", cents: TOTAL }],
      receipts: {
        total: { sourceId: "test", query: "https://example.org/q" },
        byAgency: { sourceId: "test", query: "https://example.org/q" },
        byCategory: { sourceId: "test", query: "https://example.org/q" },
        payees: { sourceId: "test", query: "https://example.org/q" },
        monthly: { sourceId: "test", query: "https://example.org/q" },
      },
      notes: [],
    });
    const file = validateCheckbookFile({
      schemaVersion: 1,
      placeId: "09",
      state: "CT",
      name: "Test",
      fiscalYearStartMonth: 7,
      basis: "Test data.",
      coverage: {
        firstYear: 2025,
        lastYear: 2025,
        latestCompleteYear: 2025,
        missingYears: [],
        scope: { includes: ["Test payments."], excludes: ["Everything else."] },
        censusRatioBand: { min: 0.9, max: 1.4, justification: "Test data, no comparison." },
      },
      years: [year],
      redactionLog: { rules: PRIVACY_RULES, years: [redaction] },
      reconciliation: [],
      notes: [],
    });
    const text = JSON.stringify(file).toUpperCase();
    for (const name of PEOPLE.filter((n) => n !== "Undisclosed"))
      expect(text).not.toContain(name.toUpperCase());
    expect(text).not.toContain("MYSTERY THINGS");
    const totals = firstOf(file.years).payees;
    if (!("rows" in totals)) throw new Error("payees expected");
    expect(totals.individuals).toEqual({
      label: INDIVIDUALS_LABEL,
      amount: 900_000,
      payees: 4,
    });
  });
});
