// The contracts triage (pipeline/contracts/triage.ts) is written into the inventory and into
// data/gaps.json, and both are in step with it: what record.ts --check verifies.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { validateGapsFile } from "../../schema/gaps.ts";
import { gapsText, inventoryText } from "../../pipeline/contracts/record.ts";
import { TRIAGE } from "../../pipeline/contracts/triage.ts";
import { inventoryFileSchema } from "../../schema/inventory.ts";
import { readJson } from "../../shared/read-json.ts";

const ROOT = join(import.meta.dirname, "..", "..");
const GAPS = join(ROOT, "data", "gaps.json");

describe("contracts triage", () => {
  it("is in every candidate's inventory item", async () => {
    for (const t of TRIAGE) {
      const path = join(ROOT, "data", "inventory", `${t.placeId}.json`);
      const text = readFileSync(path, "utf8");
      expect(await inventoryText(text, path), t.placeId).toBe(text);
      expect(text).toContain("Triage 2026-12-17 (pipeline/contracts/triage.ts)");
    }
  });

  it("gives every place whose data is held or refused a reason, and none to a built place", async () => {
    const text = readFileSync(GAPS, "utf8");
    expect(await gapsText(text)).toBe(text);
    const gaps = validateGapsFile(JSON.parse(text)).gaps.filter((g) => g.dataset === "contracts");
    const built = readdirSync(join(ROOT, "data", "contracts")).map((f) => f.replace(".json", ""));
    for (const g of gaps) expect(built).not.toContain(g.placeId);
    for (const t of TRIAGE.filter((x) => x.verdict === "held" || x.verdict === "refused"))
      expect(gaps.map((g) => g.placeId)).toContain(t.placeId);
    for (const t of TRIAGE.filter((x) => x.verdict === "built")) expect(built).toContain(t.placeId);
    // The inventory marks every route with a reason blocked, as tests/site/gap-tabs.test.ts asks.
    for (const g of gaps) {
      const inv = readJson(
        join(ROOT, "data", "inventory", `${g.placeId}.json`),
        inventoryFileSchema,
      );
      expect(inv.items.contracts.blocked, g.placeId).toBe(true);
    }
  });
});
