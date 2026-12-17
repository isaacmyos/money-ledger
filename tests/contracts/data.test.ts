// Every committed contracts file (data/contracts/<id>.json, schema/contracts.ts): valid, its
// receipts in data/sources/contracts.json, no vendor whose name reads as a person's, and the
// definitions a reader needs on every dataset.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  CONTRACT_VENDOR_ROWS,
  validateContractsFile,
  type ContractsFile,
} from "../../schema/contracts.ts";
import { validateSources } from "../../schema/validate.ts";
import { classifyName } from "../../pipeline/checkbooks/lib/person.ts";

const ROOT = join(import.meta.dirname, "..", "..");
const DIR = join(ROOT, "data", "contracts");
const files: ContractsFile[] = existsSync(DIR)
  ? readdirSync(DIR)
      .filter((n) => /^\d+\.json$/.test(n))
      .map((n) => validateContractsFile(JSON.parse(readFileSync(join(DIR, n), "utf8")), n))
  : [];
const sources = validateSources(
  JSON.parse(readFileSync(join(ROOT, "data", "sources", "contracts.json"), "utf8")),
);

describe("contracts files", () => {
  it("exist for the places the pipeline builds", () => {
    expect(files.map((f) => f.placeId).sort()).toEqual(
      ["0666000", "0667000", "1714000", "22", "2507000", "2622000", "34", "41", "4805000"].sort(),
    );
  });

  it("name no vendor whose name doesn't read as an organization", () => {
    for (const f of files)
      for (const d of f.datasets)
        for (const p of d.periods)
          for (const v of p.vendors.rows)
            expect(classifyName(v.name).kind, `${f.placeId} ${v.name}`).toBe("organization");
  });

  it("list at most the allowed vendors, and every dataset says what its years and values are", () => {
    for (const f of files)
      for (const d of f.datasets) {
        expect(d.yearDefinition.length).toBeGreaterThan(40);
        expect(d.valueDefinition).toMatch(/not money paid|not the same as payments/i);
        for (const p of d.periods)
          expect(p.vendors.rows.length).toBeLessThanOrEqual(CONTRACT_VENDOR_ROWS);
      }
  });

  it("have a receipt for every source id", () => {
    const ids = new Set(sources.map((s) => s.id));
    for (const f of files)
      for (const d of f.datasets) for (const id of d.sourceIds) expect(ids.has(id), id).toBe(true);
    for (const s of sources) expect(s.id.startsWith("contracts-"), s.id).toBe(true);
  });

  it("say contract values are not payments", () => {
    for (const f of files) expect(f.notes.join(" ")).toMatch(/never added to the checkbook/);
  });
});
