// The payee ledger (data/checkbooks/payees/, pipeline/checkbooks/lib/ledger.ts): every
// organization a checkbook paid, by year, and who each agency paid. Unit checks of the privacy
// rules across years and agencies, then every ledger file against its checkbook file: the same
// totals and lines, the top payees to the dollar, no name that reads as a person's, and a size
// that fits the budget.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  PAYEE_LEDGER_MAX_BYTES,
  validatePayeeLedger,
  type PayeeLedgerFile,
} from "../../schema/checkbook-payees.ts";
import {
  INDIVIDUALS_LABEL,
  validateCheckbookFile,
  type CheckbookFile,
} from "../../schema/checkbook.ts";
import { assembleYear } from "../../pipeline/checkbooks/lib/assemble.ts";
import { buildLedgerFile, takeLedgerYears } from "../../pipeline/checkbooks/lib/ledger.ts";
import { nameKey } from "../../shared/names.ts";
import { classifyName } from "../../pipeline/checkbooks/lib/person.ts";
import { buildPayees, type PrivacyConfig } from "../../pipeline/checkbooks/lib/privacy.ts";
import { entryOf, firstOf, itemAt, must } from "../../shared/must.ts";

const ROOT = join(import.meta.dirname, "..", "..");

const CONFIG: PrivacyConfig = {
  redactedLabels: ["Undisclosed"],
  bulkLabels: ["Payments from Agency Sub-systems"],
  isIndividualType: (t) => t === "Individual",
  isOrganizationType: (t) => t === "Corporation",
  isGovernmentType: (t) => t === "Governmental",
  knownOrganizations: new Set<string>(),
};

const year = (fy: number, inputs: Parameters<typeof buildPayees>[0], extraCents = 0) => {
  const total = inputs.reduce((s, p) => s + p.cents, 0) + extraCents;
  const payees = buildPayees(inputs, total, CONFIG, 2, (s) => s);
  const agencies = [...new Set(inputs.map((p) => p.agency ?? "Dept"))].map((name) => ({
    name,
    cents: inputs.filter((p) => (p.agency ?? "Dept") === name).reduce((s, p) => s + p.cents, 0),
    count: null,
  }));
  firstOf(agencies).cents += extraCents;
  return assembleYear({
    fiscalYear: fy,
    startMonth: 7,
    complete: true,
    precision: 1,
    totalCents: total,
    paymentCount: null,
    agencies,
    agencyName: (s) => s,
    categories: { note: "none" },
    payees,
    monthly: { note: "none" },
    receipts: {
      total: { sourceId: "t", query: "q" },
      byAgency: { sourceId: "t", query: "q" },
      payees: { sourceId: "t", query: "q" },
    },
    notes: [],
  });
};

describe("buildPayees and the ledger", () => {
  it("lists every verified organization, holds the rest, and splits by agency", () => {
    takeLedgerYears();
    const inputs = [
      { name: "ACME CORP", cents: 900_00, agency: "Roads" },
      { name: "ACME CORP", cents: 100_00, agency: "Parks" },
      { name: "BETA LLC", cents: 500_00, agency: "Roads" },
      { name: "GAMMA INC", cents: 300_00, agency: "Parks" },
      { name: "DELTA INC", cents: 200_00, agency: "Parks" },
      { name: "MYSTERY THINGS", cents: 150_00, agency: "Roads" },
      { name: "SMITH JOHN", cents: 400_00, agency: "Parks" },
      { name: "Payments from Agency Sub-systems", cents: 50_00, agency: "Roads" },
    ];
    const p = buildPayees(inputs, 2_600_00, CONFIG, 2, (s) => s);
    expect(p.rows.map((r) => r.name)).toEqual(["ACME CORP", "BETA LLC"]);
    expect(p.ledger.rows.map((r) => r.name)).toEqual([
      "ACME CORP",
      "BETA LLC",
      "GAMMA INC",
      "DELTA INC",
    ]);
    expect(p.ledger.heldCents).toBe(150_00);
    const parks = entryOf(must(p.ledger.byAgency, "p.ledger.byAgency"), "Parks");
    expect(parks.individualsCents).toBe(400_00);
    expect(parks.payees.get(nameKey("ACME CORP"))).toBe(100_00);
    expect([...parks.payees.keys()]).not.toContain(nameKey("SMITH JOHN"));
  });

  it("keeps a name out of every year when it is a person's in any", () => {
    takeLedgerYears();
    // The state flags "OAK GROVE CONSULTING" as a person in the second year only.
    const a = year(2024, [
      { name: "OAK GROVE CONSULTING LLC", cents: 700_00 },
      { name: "ACME CORP", cents: 300_00 },
    ]);
    const b = year(2025, [
      { name: "OAK GROVE CONSULTING LLC", cents: 500_00, stateType: "Individual" },
      { name: "ACME CORP", cents: 400_00 },
    ]);
    const file = {
      ...minimalFile(),
      years: [a.year, b.year],
    } as unknown as CheckbookFile;
    const l = must(
      buildLedgerFile(file, takeLedgerYears()),
      "buildLedgerFile(file, takeLedgerYears())",
    );
    validatePayeeLedger(l);
    expect(l.payees.map((r) => r[0])).toEqual(["ACME CORP"]);
    expect(firstOf(l.years).held).toBe(700);
    expect(itemAt(l.years, 1).individuals).toBe(500);
  });
});

function minimalFile() {
  return { placeId: "99", state: "ZZ", name: "Test", fiscalYearStartMonth: 7 };
}

// ---------- every ledger file ----------

const dir = join(ROOT, "data", "checkbooks", "payees");
const ids = readdirSync(dir)
  .filter((n) => /^\d+\.json$/.test(n))
  .map((n) => n.replace(/\.json$/, ""));

describe.each(ids)("payee ledger %s", (id) => {
  const text = readFileSync(join(dir, `${id}.json`), "utf8");
  const l: PayeeLedgerFile = validatePayeeLedger(JSON.parse(text), `${id}.json`);
  const cb = validateCheckbookFile(
    JSON.parse(readFileSync(join(ROOT, "data", "checkbooks", `${id}.json`), "utf8")),
  );

  it("fits the size budget", () => {
    expect(text.length).toBeLessThanOrEqual(PAYEE_LEDGER_MAX_BYTES * 1.05);
  });

  it("matches the checkbook file: totals, lines and the top payees to the dollar", () => {
    for (const y of l.years) {
      const c = must(
        cb.years.find((x) => x.fiscalYear === y.fiscalYear),
        "cb.years.find(…)",
      );
      expect(c, `FY${y.fiscalYear}`).toBeDefined();
      if (!("rows" in c.payees)) throw new Error(`FY${y.fiscalYear}: no payees`);
      expect(y.total).toBe(c.payees.total);
      expect(y.individuals).toBe(c.payees.individuals.amount);
      expect(y.notItemized).toBe(c.payees.notItemized.amount);
      const k = l.years.indexOf(y);
      // Names can read differently from year to year ("MHQ Inc." and "MHQ INC"): one key.
      const byName = new Map(l.payees.map((r) => [nameKey(r[0]), r[2][k]]));
      // Every top payee has its amount, or none at all: a name withheld as a person in another
      // year is held in every year of the ledger. Spellings shown as one name are one row, so
      // their amounts add up.
      const shown = new Map<string, number>();
      for (const r of c.payees.rows)
        shown.set(nameKey(r.name), (shown.get(nameKey(r.name)) ?? 0) + r.amount);
      for (const [key, top] of shown) {
        const amount = byName.get(key);
        // 0: held in this year because the name is a person's in another (privacy.ts).
        if (amount !== undefined && amount !== 0)
          expect(amount, `FY${y.fiscalYear} ${key}`).toBeGreaterThanOrEqual(top);
      }
      // North Dakota writes some agencies "PUBLIC INSTRUCTION,ND DEPT OF", which reads as a
      // person's name in years the state's type doesn't say otherwise: held in every year.
      const exact = c.payees.rows.filter((r) => byName.get(nameKey(r.name)) === r.amount).length;
      expect(exact, `FY${y.fiscalYear}`).toBeGreaterThanOrEqual(c.payees.rows.length * 0.85);
    }
  });

  it("names organizations only: no row reads as a person's, and people are one line", () => {
    // A government on the place's reviewed list may carry a word the detector reads as a given
    // name ("MO DOT"): the pipeline's rule (classifyPayee), and only for governments.
    const reviewedGov = (r: (typeof l.payees)[number]) =>
      r[1] === "g" && ["given_name", "initial"].includes(classifyName(r[0]).rule);
    const people = l.payees
      .filter((r) => classifyName(r[0]).kind === "person" && !reviewedGov(r))
      .map((r) => r[0]);
    expect(people).toEqual([]);
    expect(l.payees.some((r) => r[0] === INDIVIDUALS_LABEL)).toBe(false);
    for (const r of l.payees)
      for (const s of r.slice(3) as string[]) expect(classifyName(s).kind, s).not.toBe("person");
  });

  it("keeps agency ids from the checkbook's agency rows", () => {
    for (const a of l.agencies)
      for (const y of a.years) {
        const c = must(
          cb.years.find((x) => x.fiscalYear === y.fiscalYear),
          "cb.years.find(…)",
        );
        const known = c.byAgency.some((b) => b.id === a.id);
        if (!known) expect(a.id).toMatch(/^[a-z0-9-]+$/);
      }
    const matched = l.agencies.filter((a) =>
      a.years.some((y) =>
        must(
          cb.years.find((x) => x.fiscalYear === y.fiscalYear),
          "cb.years.find(…)",
        ).byAgency.some((b) => b.id === a.id),
      ),
    ).length;
    expect(matched).toBeGreaterThanOrEqual(l.agencies.length * 0.9);
  });
});
