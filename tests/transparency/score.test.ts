// The score: simple bands, half weight for Volcker values, unknowns left out of both sides, and
// each state's score depending only on its own evidence.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { validateFacFile } from "../../schema/transparency-fac.ts";
import { type Evidence } from "../../schema/transparency-evidence.ts";
import { readEvidenceDir } from "../../shared/transparency.ts";
import { bandOf, MIN_COVERAGE, points, scoreAll, scorePlace } from "../../shared/transparency.ts";
import { validateScores } from "../../schema/transparency-scores.ts";

const DIR = join(import.meta.dirname, "..", "..", "data", "transparency");
const evidence = readEvidenceDir(DIR);
const fac = validateFacFile(
  JSON.parse(readFileSync(join(DIR, "fac-single-audit.json"), "utf8")),
  "fac",
);
const scores = scoreAll(evidence, fac);

const e = (
  criterion: number,
  value: Evidence["value"],
  url = "https://example.gov/",
): Evidence => ({
  criterion,
  value,
  url,
  checked: "2026-12-12",
  note: "test",
});

const VOLCKER = "https://www.volckeralliance.org/data.xlsx";

/** A state with every criterion "yes" (numbers at full marks), then the given overrides. */
function state(overrides: Record<number, Evidence>): Evidence[] {
  return Array.from({ length: 16 }, (_, i) => {
    const n = i + 1;
    const base = n === 3 ? e(n, 5) : n === 4 ? e(n, 12) : n === 8 ? e(n, 150) : e(n, "yes");
    return overrides[n] ?? base;
  });
}

function shuffled<T>(items: readonly T[], seed: number): T[] {
  const out = [...items];
  let s = seed;
  for (let i = out.length - 1; i > 0; i--) {
    s = (s * 1103515245 + 12345) % 2 ** 31;
    const j = s % (i + 1);
    [out[i], out[j]] = [out[j] as T, out[i] as T];
  }
  return out;
}

describe("points()", () => {
  it("gives yes 1, partial ½, no 0 and unknown nothing", () => {
    expect([points(e(1, "yes")), points(e(1, "partial")), points(e(1, "no"))]).toEqual([1, 0.5, 0]);
    expect(points(e(1, "unknown"))).toBeNull();
  });

  it("bands days behind at 31 and 92", () => {
    expect([31, 32, 92, 93].map((d) => points(e(3, d)))).toEqual([1, 0.5, 0.5, 0]);
  });

  it("bands the audited report at GFOA's 180 days and 270", () => {
    expect([180, 181, 270, 271].map((d) => points(e(8, d)))).toEqual([1, 0.5, 0.5, 0]);
  });

  it("bands years of history at 10 and 5", () => {
    expect([10, 9, 5, 4].map((y) => points(e(4, y)))).toEqual([1, 0.5, 0.5, 0]);
  });

  it("gives a late single audit ½ within a year, unless the next one is overdue", () => {
    const audit = {
      placeKind: "state" as const,
      auditeeName: "x",
      uei: "X",
      auditYear: 2025,
      latest: true,
      fyEnd: "2025-06-30",
      accepted: "2026-05-01",
      days: 305,
      deadline: "2026-03-31",
      onTime: false,
      url: "https://app.fac.gov/x",
      nextAuditOverdueNotFiled: false,
    };
    expect(points(e(11, "no"), audit)).toBe(0.5);
    expect(points(e(11, "no"), { ...audit, days: 400 })).toBe(0);
    expect(points(e(11, "no"), { ...audit, nextAuditOverdueNotFiled: true })).toBe(0);
  });
});

describe("scorePlace()", () => {
  it("scores 100 when everything is published", () => {
    expect(scorePlace("99", state({}), fac).score).toBe(100);
  });

  it("counts a Volcker value at half weight", () => {
    // One "no" from Volcker: 15 of 15.5 points; from a direct check: 15 of 16.
    expect(scorePlace("99", state({ 15: e(15, "no", VOLCKER) }), fac).score).toBe(96.8);
    expect(scorePlace("99", state({ 15: e(15, "no") }), fac).score).toBe(93.8);
  });

  it("leaves unknowns out of both the points earned and the points possible", () => {
    const p = scorePlace("99", state({ 1: e(1, "unknown"), 2: e(2, "no") }), fac);
    expect(p.score).toBe(93.3); // 14 of 15
    expect(p.known).toBe(15);
  });

  it("ranks at 14 of 16 criteria checked (85%), not at 13", () => {
    const unknown = (ns: number[]): Record<number, Evidence> =>
      Object.fromEntries(ns.map((n) => [n, e(n, "unknown")]));
    const fourteen = scorePlace("99", state(unknown([1, 2])), fac);
    const thirteen = scorePlace("99", state(unknown([1, 2, 3])), fac);
    expect(fourteen.band).not.toBeNull();
    expect(thirteen.band).toBeNull();
    expect(thirteen.score).toBe(100);
  });

  it("gives no rank or band below the coverage bar", () => {
    const sparse = state(
      Object.fromEntries([1, 2, 3, 4, 5].map((n) => [n, e(n, "unknown")])) as Record<
        number,
        Evidence
      >,
    );
    const p = scorePlace("99", sparse, fac);
    expect(p.coverage).toBeLessThan(MIN_COVERAGE);
    expect(p.band).toBeNull();
  });

  it("puts scores in fixed bands", () => {
    expect([59.9, 60, 79.9, 80, 90, 100].map(bandOf)).toEqual([0, 1, 2, 3, 4, 4]);
  });
});

describe("scoreAll()", () => {
  it("matches the committed scores.json, which validates", () => {
    const file = validateScores(
      JSON.parse(readFileSync(join(DIR, "scores.json"), "utf8")),
      "scores.json",
    );
    expect(file).toEqual(scores);
  });

  it("does not depend on the order the files are read in", () => {
    for (const seed of [1, 7, 42]) {
      const reordered = new Map(shuffled([...evidence], seed));
      expect(scoreAll(reordered, fac)).toEqual(scores);
    }
  });

  it("doesn't change other states' scores when one state's values become unknown", () => {
    const copy = new Map(evidence);
    copy.set(
      "27",
      (evidence.get("27") ?? []).map((x) => ({ ...x, value: "unknown" as const })),
    );
    const after = scoreAll(copy, fac);
    for (const p of after.places) {
      if (p.fips === "27") continue;
      const was = scores.places.find((q) => q.fips === p.fips);
      expect(p.score, p.fips).toBe(was?.score);
      expect(p.band, p.fips).toBe(was?.band);
    }
    expect(after.places.find((p) => p.fips === "27")?.rank).toBeNull();
  });

  it("gives equal scores the same rank", () => {
    const ranked = scores.places.filter((p) => p.rank !== null);
    for (const a of ranked)
      for (const b of ranked) if (a.score === b.score) expect(a.rank).toBe(b.rank);
    expect(Math.min(...ranked.map((p) => p.rank ?? 99))).toBe(1);
  });
});
