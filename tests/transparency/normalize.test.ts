// The normalizer: the committed evidence already follows every rule, it never overwrites a later
// re-check, and criteria 3, 11 and 13-16 follow their rules everywhere.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { auditOnTime, latestStateAudit, validateFacFile } from "../../schema/transparency-fac.ts";
import {
  daysBetween,
  validateEvidenceFile,
  type Evidence,
} from "../../schema/transparency-evidence.ts";
import { readEvidenceDir } from "../../shared/transparency.ts";
import { normalize, readPending } from "../../pipeline/transparency/normalize.ts";
import { CURRENCY, RULINGS } from "../../pipeline/transparency/rulings.ts";

const DIR = join(import.meta.dirname, "..", "..", "data", "transparency");
const evidence = readEvidenceDir(DIR);
const pending = readPending(join(DIR, "volcker-and-acfr-pending.json"));
const fac = validateFacFile(
  JSON.parse(readFileSync(join(DIR, "fac-single-audit.json"), "utf8")),
  "fac",
);

const entry = (fips: string, criterion: number): Evidence => {
  const e = evidence.get(fips)?.[criterion - 1];
  if (e === undefined) throw new Error(`no ${fips} #${criterion}`);
  return e;
};

describe("transparency evidence", () => {
  it("has a valid file for each of the 50 states and DC", () => {
    expect(evidence.size).toBe(51);
  });

  it("is already normalized: a run changes nothing and finds no conflicts", () => {
    const result = normalize(evidence, pending, fac);
    expect(result.changes).toEqual([]);
    expect(result.conflicts).toEqual([]);
  });

  it("counts criterion 3 from each state's data date, and flags stamp dates", () => {
    for (const [fips, { asOf, basis }] of Object.entries(CURRENCY)) {
      const e = entry(fips, 3);
      expect(e.value, fips).toBe(daysBetween(asOf, e.checked));
      expect(e.flags?.includes("updated-stamp") === true, fips).toBe(basis === "stamp");
    }
  });

  it("marks criterion 11 yes only when the FAC shows the latest audit on time", () => {
    for (const fips of evidence.keys()) {
      const audit = latestStateAudit(fac, fips);
      const e = entry(fips, 11);
      if (audit === undefined || e.value === "unknown") continue;
      expect(e.value, fips).toBe(auditOnTime(audit) ? "yes" : "no");
    }
  });

  it("leaves no criterion 13-16 unknown where the Volcker Alliance has a value", () => {
    for (const [fips, list] of Object.entries(pending))
      for (const p of list)
        expect(entry(fips, p.criterion).value, `${fips} #${p.criterion}`).not.toBe("unknown");
  });

  it("treats pay ranges alone the same in Nevada and Nebraska", () => {
    expect(entry("32", 10).value).toBe(entry("31", 10).value);
  });
});

describe("normalize()", () => {
  const ruling = RULINGS.find((r) => r.fips === "32" && r.criterion === 10);
  if (ruling === undefined) throw new Error("expected Nevada's criterion 10 ruling");
  const before = (patch: Partial<Evidence>): Map<string, Evidence[]> => {
    const copy = new Map([...evidence].map(([k, v]) => [k, v.map((e) => ({ ...e }))]));
    const list = copy.get("32");
    if (list === undefined) throw new Error("no Nevada");
    list[9] = { ...entry("32", 10), ...patch };
    return copy;
  };

  it("applies a ruling to the evidence it was made on, and logs it", () => {
    const result = normalize(before({ value: ruling.from }), pending, fac);
    expect(result.evidence.get("32")?.[9]?.value).toBe(ruling.to);
    expect(result.changes).toHaveLength(1);
    expect(result.changes[0]).toMatchObject({
      fips: "32",
      criterion: 10,
      from: "no",
      to: "partial",
    });
  });

  it("never overwrites a later re-check; it reports the conflict", () => {
    const later = { value: "yes" as const, checked: "2027-01-15" };
    const result = normalize(before(later), pending, fac);
    expect(result.evidence.get("32")?.[9]?.value).toBe("yes");
    expect(result.conflicts.some((c) => c.startsWith("32 criterion 10"))).toBe(true);
  });

  it("does not modify its input", () => {
    const input = before({ value: ruling.from });
    normalize(input, pending, fac);
    expect(input.get("32")?.[9]?.value).toBe(ruling.from);
  });
});

describe("validateEvidenceFile()", () => {
  const good = evidence.get("27") ?? [];

  it("rejects a number for a yes/no criterion and partial for a yes/no-only one", () => {
    const bad = good.map((e) => (e.criterion === 1 ? { ...e, value: 3 } : e));
    expect(() => validateEvidenceFile(bad, "x")).toThrow(/criterion 1 needs yes\/no/);
    const partial = good.map((e) => (e.criterion === 9 ? { ...e, value: "partial" } : e));
    expect(() => validateEvidenceFile(partial, "x")).toThrow(/never partial/);
  });

  it("rejects a known value without an evidence URL", () => {
    const bad = good.map((e) => (e.criterion === 5 ? { ...e, url: "" } : e));
    expect(() => validateEvidenceFile(bad, "x")).toThrow(/no evidence URL/);
  });
});
