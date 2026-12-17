// Every grants file (data/grants/<id>.json, schema/grants.ts) against the files it is built from:
// one file per state and city; the checkbook feeder's years equal the checkbook file's included
// codes to the dollar (or within the rows' rounding), its recipients are payee-ledger
// organizations, and no recipient in any feeder reads as a person's name.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { validatePayeeLedger } from "../../schema/checkbook-payees.ts";
import { validateCheckbookFile } from "../../schema/checkbook.ts";
import { GRANT_RECIPIENT_ROWS, validateGrantsFile, type GrantsFile } from "../../schema/grants.ts";
import { nameKey } from "../../pipeline/checkbooks/lib/normalize.ts";
import { classifyName } from "../../pipeline/checkbooks/lib/person.ts";
import { grantCodeVerdict } from "../../pipeline/grants/checkbook.ts";

const ROOT = join(import.meta.dirname, "..", "..");
const DIR = join(ROOT, "data", "grants");
const files: GrantsFile[] = existsSync(DIR)
  ? readdirSync(DIR)
      .filter((n) => /^\d+\.json$/.test(n))
      .map((n) => validateGrantsFile(JSON.parse(readFileSync(join(DIR, n), "utf8")), n))
  : [];
const places = readdirSync(join(ROOT, "data", "places")).filter((n) => /^\d+\.json$/.test(n));

describe("grants files", () => {
  it("cover every state and city", () => {
    const ids = new Set(files.map((f) => f.placeId));
    for (const n of places) {
      const id = n.replace(/\.json$/, "");
      if (id === "00") continue;
      expect(ids.has(id), id).toBe(true);
    }
  });

  it("have a checkbook feeder exactly where the site has a checkbook", () => {
    for (const f of files)
      expect(f.checkbook !== null, f.placeId).toBe(
        existsSync(join(ROOT, "data", "checkbooks", `${f.placeId}.json`)),
      );
  });

  it("name no one whose name reads as a person's", () => {
    for (const f of files) {
      // Checkbook recipients are payee-ledger organizations: confirmed by the name, the source's
      // own payee type or a reviewed list, so the name alone may read as "unknown", never a person.
      for (const y of f.checkbook?.status === "built" ? f.checkbook.years : [])
        for (const row of y.recipients?.rows ?? [])
          expect(classifyName(row.name).kind, `${f.placeId} ${row.name}`).not.toBe("person");
      // Subrecipients and grantees are named only on the name's own evidence.
      const lists = [
        ...(f.subawards?.years.map((y) => y.recipients) ?? []),
        ...f.portals.flatMap((p) => p.years.map((y) => y.recipients)),
      ];
      for (const r of lists)
        for (const row of r.rows)
          expect(classifyName(row.name).kind, `${f.placeId} ${row.name}`).toBe("organization");
    }
  });

  it("list at most the allowed recipients, largest first", () => {
    for (const f of files)
      for (const y of f.subawards?.years ?? []) {
        expect(y.recipients.rows.length).toBeLessThanOrEqual(GRANT_RECIPIENT_ROWS);
        const amounts = y.recipients.rows.map((r) => r.amount);
        expect([...amounts].sort((a, b) => b - a)).toEqual(amounts);
      }
  });
});

const built = files.filter((f) => f.checkbook?.status === "built");

describe.each(built.map((f) => [f.placeId, f] as const))("checkbook grants %s", (id, f) => {
  const cb = validateCheckbookFile(
    JSON.parse(readFileSync(join(ROOT, "data", "checkbooks", `${id}.json`), "utf8")),
  );
  const feeder = f.checkbook!;
  if (feeder.status !== "built") throw new Error("unreachable");

  it("counts the source's own grant codes, and its years match the checkbook file", () => {
    for (const code of feeder.codes)
      expect(grantCodeVerdict(code.name).included, code.name).toBe(code.included);
    const included = new Set(
      feeder.codes.filter((c) => c.included).map((c) => `${c.code}|${c.name}`),
    );
    for (const y of feeder.years) {
      const book = cb.years.find((b) => b.fiscalYear === y.fiscalYear)!;
      expect(y.checkbookTotal).toBe(book.total);
      const cats = book.byCategory as {
        category: string;
        amount: number;
        stateCategories: { code: string; name: string; amount: number }[];
      }[];
      const g = cats.find((c) => c.category === "grants_to_organizations")!;
      expect(y.categoryTotal).toBe(g.amount);
      const fromCodes = g.stateCategories
        .filter((s) => included.has(`${s.code}|${s.name}`))
        .reduce((s, x) => s + x.amount, 0);
      // The grant rows round over code, agency and payee; the file's codes over codes alone.
      expect(Math.abs(y.total - fromCodes)).toBeLessThanOrEqual(y.recipients === null ? 0 : 2_000);
    }
  });

  it("names only organizations the payee ledger lists", () => {
    const path = join(ROOT, "data", "checkbooks", "payees", `${id}.json`);
    if (!existsSync(path)) {
      for (const y of feeder.years) expect(y.recipients).toBeNull();
      return;
    }
    const ledger = validatePayeeLedger(JSON.parse(readFileSync(path, "utf8")));
    const keys = new Set(ledger.payees.map((p) => nameKey(p[0])));
    for (const y of feeder.years)
      for (const r of y.recipients?.rows ?? [])
        expect(keys.has(nameKey(r.name)), r.name).toBe(true);
  });
});
