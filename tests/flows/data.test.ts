import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  FLOW_TYPES,
  RECIPIENT_GROUPS,
  validateFlowsNationalFile,
  validateFlowsPlaceFile,
} from "../../schema/flows.ts";
import { validateSources } from "../../schema/validate.ts";
import { sumOf } from "../../pipeline/flows/rounding.ts";
import { itemAt } from "../../shared/must.ts";

const DATA = join(import.meta.dirname, "..", "..", "data");
const read = (path: string): unknown => JSON.parse(readFileSync(path, "utf8"));

const national = validateFlowsNationalFile(read(join(DATA, "flows", "national.json")));
const placeFiles = readdirSync(join(DATA, "flows"))
  .filter((name) => /^\d+\.json$/.test(name))
  .map((name) => validateFlowsPlaceFile(read(join(DATA, "flows", name)), name));
const states = placeFiles.filter((file) => file.placeKind === "state");
const sources = validateSources(read(join(DATA, "sources", "flows.json")));
const manifest = read(join(DATA, "raw-manifests", "flows.json")) as {
  worker: string;
  entries: { url: string; sha256: string }[];
};

describe("flows national file", () => {
  it("covers FY2025 and says why", () => {
    expect(national.fiscalYear).toBe(2025);
    expect(national.period).toEqual({ start: "2024-10-01", end: "2025-09-30" });
    expect(national.yearChoice).toContain("FY2026");
  });

  it("has rows that add up to the national total USAspending reports, for every type", () => {
    for (const type of FLOW_TYPES) {
      expect(sumOf(national.byType[type].map((row) => row.amount))).toBe(
        national.nationalTotals[type],
      );
    }
  });

  it("lists each of 50 states and DC once, plus territories and the remainders", () => {
    for (const type of FLOW_TYPES) {
      const rows = national.byType[type];
      expect(rows.filter((row) => row.kind === "state")).toHaveLength(51);
      expect(rows.filter((row) => row.kind === "territory")).toHaveLength(5);
      expect(rows.filter((row) => row.kind === "foreign")).toHaveLength(1);
      expect(rows.filter((row) => row.kind === "unattributed")).toHaveLength(1);
      expect(new Set(rows.map((row) => row.id)).size).toBe(rows.length);
    }
  });

  it("keeps the unattributed remainder small next to the located money", () => {
    const share = (type: (typeof FLOW_TYPES)[number]): number =>
      Math.abs(national.byType[type].find((row) => row.kind === "unattributed")!.amount) /
      Math.abs(national.nationalTotals[type]);
    expect(share("grants")).toBeLessThan(0.01);
    expect(share("contracts")).toBeLessThan(0.001);
  });
});

describe("flows state files", () => {
  it("has one file for each of 50 states and DC", () => {
    expect(states).toHaveLength(51);
    expect(new Set(states.map((file) => file.placeId)).size).toBe(51);
  });

  it("matches the national file row for row", () => {
    for (const file of states) {
      for (const type of FLOW_TYPES) {
        const row = national.byType[type].find((r) => r.id === file.placeId);
        expect(row?.amount, `${file.name} ${type}`).toBe(file.byType[type]);
      }
    }
  });

  it("sums state rows with the other rows to the national total of each type", () => {
    for (const type of FLOW_TYPES) {
      const stateSum = sumOf(states.map((file) => file.byType[type]));
      const others = sumOf(
        national.byType[type].filter((row) => row.kind !== "state").map((row) => row.amount),
      );
      expect(stateSum + others).toBe(national.nationalTotals[type]);
    }
  });

  it("makes each state's breakdowns add up to its totals", () => {
    for (const file of states) {
      const label = file.name;
      expect(sumOf(FLOW_TYPES.map((type) => file.byType[type])), label).toBe(file.byType.total);
      const { byAgency, byProgram, byRecipientType } = file.grants;
      expect(file.grants.total, label).toBe(file.byType.grants);
      expect(sumOf(byAgency.rows.map((r) => r.amount)) + byAgency.other, label).toBe(
        file.grants.total,
      );
      expect(sumOf(byProgram.rows.map((r) => r.amount)) + byProgram.other, label).toBe(
        file.grants.total,
      );
      expect(sumOf(RECIPIENT_GROUPS.map((g) => byRecipientType.rows[g])), label).toBe(
        file.grants.total,
      );
      expect(byAgency.total).toBe(file.grants.total);
      expect(byProgram.total).toBe(file.grants.total);
    }
  });

  it("ranks rows from largest to smallest and keeps codes unique", () => {
    for (const file of states) {
      for (const part of [file.grants.byAgency, file.grants.byProgram]) {
        const amounts = part.rows.map((r) => r.amount);
        expect(amounts).toEqual([...amounts].sort((a, b) => b - a));
        expect(new Set(part.rows.map((r) => r.code)).size).toBe(part.rows.length);
      }
    }
  });

  it("divides by the same-year population, or is null without one", () => {
    for (const file of states) {
      if (file.population === null) {
        expect(Object.values(file.perPerson).every((v) => v === null)).toBe(true);
        continue;
      }
      expect(file.population.year).toBe(file.fiscalYear);
      for (const type of FLOW_TYPES) {
        expect(file.perPerson[type]).toBeCloseTo(file.byType[type] / file.population.value, 2);
      }
      expect(file.perPerson.total).toBeCloseTo(file.byType.total / file.population.value, 2);
    }
  });

  it("states the share of grants that goes to state and to local governments", () => {
    for (const file of states) {
      const { rows, stateGovernmentShare, localGovernmentShare } = file.grants.byRecipientType;
      if (file.grants.total > 0 && stateGovernmentShare !== null) {
        expect(stateGovernmentShare).toBeCloseTo(rows.state_government / file.grants.total, 3);
      }
      if (file.grants.total > 0 && localGovernmentShare !== null) {
        expect(localGovernmentShare).toBeCloseTo(rows.local_government / file.grants.total, 3);
      }
    }
  });
});

describe("flows plausibility (review B1)", () => {
  it("leaves direct payments out of every place and keeps only their national total", () => {
    expect(national.nationalTotals.direct_payments).toBeGreaterThan(0);
    expect(Object.keys(national.byType)).not.toContain("direct_payments");
    for (const file of placeFiles)
      expect(Object.keys(file.byType)).not.toContain("direct_payments");
  });

  it("keeps every state's federal awards per resident within 4x the median", () => {
    // Medicare paid where claims are processed once put North Dakota at 16x the median. Defense
    // contracts in Virginia and grants in Alaska reach 3.3x; DC is exempt, with its own note,
    // because national organizations there (Amtrak) receive awards for the whole country.
    const perResident = states.map((f) => ({
      name: f.name,
      id: f.placeId,
      value: f.perPerson.total!,
    }));
    const sorted = perResident.map((p) => p.value).sort((a, b) => a - b);
    const median = (itemAt(sorted, 25) + itemAt(sorted, 25)) / 2;
    for (const p of perResident) {
      if (p.id === "11") {
        expect(states.find((f) => f.placeId === "11")!.notes.join(" ")).toContain("Amtrak");
        continue;
      }
      expect(p.value, p.name).toBeLessThan(4 * median);
    }
  });
});

describe("flows sources and receipts", () => {
  it("has a source for every id the files cite, each with a sha256", () => {
    // City files cite the cities pipeline's population source (QA cities-a I7).
    const cities = validateSources(read(join(DATA, "sources", "cities.json")));
    const ids = new Set([...sources, ...cities].map((source) => source.id));
    for (const file of [national, ...placeFiles]) {
      for (const id of file.sourceIds) expect(ids.has(id), id).toBe(true);
    }
    for (const source of sources) {
      expect(source.sha256).toMatch(/^[0-9a-f]{64}$/);
      expect(source.url.startsWith("https://")).toBe(true);
    }
  });

  it("records a fingerprint for every raw response", () => {
    expect(manifest.worker).toBe("flows");
    expect(manifest.entries.length).toBeGreaterThan(100);
    for (const entry of manifest.entries) expect(entry.sha256).toMatch(/^[0-9a-f]{64}$/);
  });
});
