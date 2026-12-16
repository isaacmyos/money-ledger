import { readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { readJson } from "../pipeline/lib/read-json.ts";
import { inventoryFileSchema, inventoryPlaceId } from "../schema/inventory.ts";

const DIR = join(import.meta.dirname, "..", "data", "inventory");
const files = readdirSync(DIR).filter((f) => f.endsWith(".json"));

describe("data/inventory", () => {
  it("has a file for every state and DC", () => {
    expect(files.filter((f) => /^\d{2}\.json$/.test(f))).toHaveLength(51);
  });

  it.each(files)("%s has the inventory shape and its own place id", (file) => {
    const inv = readJson(join(DIR, file), inventoryFileSchema);
    expect(`${inventoryPlaceId(inv)}.json`).toBe(file);
    expect(inv.kind === "city").toBe(file.length === 12);
    // The payroll verdict and the blocked flag say the same thing.
    expect(inv.items.payroll.verdict === "blocked").toBe(inv.items.payroll.blocked === true);
  });
});
