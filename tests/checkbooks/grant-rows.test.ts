// Grant payments by code, agency and payee (data/checkbooks/grants/, pipeline/checkbooks/lib/
// grant-rows.ts): a unit check of the privacy rule (a payee is named only when the payee ledger
// lists it), then every file against its checkbook file and its ledger: each year adds up to the
// checkbook's Grants to organizations amount to the dollar, every named payee is a ledger
// organization, and no name reads as a person's.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { validateCheckbookGrants } from "../../schema/checkbook-grants.ts";
import { validatePayeeLedger, type PayeeLedgerFile } from "../../schema/checkbook-payees.ts";
import { validateCheckbookFile, type CheckbookFile } from "../../schema/checkbook.ts";
import { buildGrantRowsFile } from "../../pipeline/checkbooks/lib/grant-rows.ts";
import { nameKey } from "../../pipeline/checkbooks/lib/normalize.ts";
import { classifyName } from "../../pipeline/checkbooks/lib/person.ts";

const ROOT = join(import.meta.dirname, "..", "..");

describe("buildGrantRowsFile", () => {
  const file = {
    placeId: "99",
    state: "ZZ",
    name: "Test",
    years: [
      {
        fiscalYear: 2025,
        label: "State fiscal year 2025",
        complete: true,
        precision: 1,
        byCategory: [{ category: "grants_to_organizations", amount: 1_001, stateCategories: [] }],
      },
    ],
  } as unknown as CheckbookFile;
  const ledger = {
    payees: [["Acme Community Services Inc", "o", [700], "ACME COMMUNITY SVCS INC"]],
  } as unknown as PayeeLedgerFile;
  const rows = [
    {
      code: "550",
      name: "Grants",
      rule: "r",
      agency: "Health",
      payee: "ACME COMMUNITY SVCS INC",
      cents: 700_00,
    },
    {
      code: "550",
      name: "Grants",
      rule: "r",
      agency: "Health",
      payee: "SMITH JOHN",
      cents: 200_40,
    },
    { code: "551", name: "Other Grants", rule: "r", agency: "Parks", payee: "", cents: 100_40 },
  ];

  it("names only the ledger's organizations and adds up to the category to the dollar", () => {
    const f = validateCheckbookGrants(buildGrantRowsFile(file, ledger, new Map([[2025, rows]])));
    expect(f.payees).toEqual([["Acme Community Services Inc", "o"]]);
    const y = f.years[0]!;
    expect(y.total).toBe(1_001);
    expect(y.rows.reduce((s, r) => s + r[3], 0)).toBe(1_001);
    const named = y.rows.filter((r) => r[2] >= 0);
    expect(named).toHaveLength(1);
    expect(named[0]![3]).toBe(700);
  });

  it("names no one without a ledger", () => {
    const f = buildGrantRowsFile(file, null, new Map([[2025, rows]]))!;
    expect(f.payees).toEqual([]);
    expect(f.years[0]!.rows.every((r) => r[2] === -1)).toBe(true);
  });
});

const dir = join(ROOT, "data", "checkbooks", "grants");
const ids = existsSync(dir)
  ? readdirSync(dir)
      .filter((n) => /^\d+\.json$/.test(n))
      .map((n) => n.replace(/\.json$/, ""))
  : [];

describe.each(ids)("checkbook grant rows %s", (id) => {
  const g = validateCheckbookGrants(
    JSON.parse(readFileSync(join(dir, `${id}.json`), "utf8")),
    `${id}.json`,
  );
  const cb = validateCheckbookFile(
    JSON.parse(readFileSync(join(ROOT, "data", "checkbooks", `${id}.json`), "utf8")),
  );
  const ledger = validatePayeeLedger(
    JSON.parse(readFileSync(join(ROOT, "data", "checkbooks", "payees", `${id}.json`), "utf8")),
  );

  it("adds up to the checkbook's Grants to organizations amount each year", () => {
    for (const y of g.years) {
      const book = cb.years.find((x) => x.fiscalYear === y.fiscalYear)!;
      expect(Array.isArray(book.byCategory)).toBe(true);
      const cat = (book.byCategory as { category: string; amount: number }[]).find(
        (c) => c.category === "grants_to_organizations",
      )!;
      expect(y.total).toBe(cat.amount);
    }
  });

  it("names only organizations the payee ledger lists", () => {
    const listed = new Set(ledger.payees.map((p) => p[0]));
    for (const [name] of g.payees) {
      expect(listed.has(name)).toBe(true);
      expect(classifyName(name).kind).not.toBe("person");
      expect(nameKey(name)).not.toBe("");
    }
  });
});
