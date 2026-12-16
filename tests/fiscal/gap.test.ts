// Fiscal condition (gap 5 of docs/parity-mn.md): no national source of General Fund and rainy-day
// fund balances can be used (docs/fiscal-method.md), so every state carries a reason in
// data/gaps.json, its Sources tab says it in words, and Ask's why_missing gives it. No state shows
// a balance, and none shows zero.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { validateGapsFile } from "../../schema/gaps.ts";
import { loadSiteData } from "../../site/load.ts";
import type { SiteData } from "../../site/pages/data.ts";
import { renderPlace } from "../../site/pages/place-tabs.ts";

const DATA = join(import.meta.dirname, "..", "..", "data");
const gaps = validateGapsFile(JSON.parse(readFileSync(join(DATA, "gaps.json"), "utf8")));
const fiscal = gaps.gaps.filter((g) => g.dataset === "fiscal");

let data: SiteData;
beforeAll(async () => {
  data = await loadSiteData(DATA);
}, 120_000);

describe("fiscal-condition gap", () => {
  it("has one reason for every state and DC, and none for a city", () => {
    const states = data.places.filter((f) => f.place.kind === "state").map((f) => f.place.id);
    expect(fiscal.map((g) => g.placeId).sort()).toEqual([...states].sort());
    for (const g of fiscal) {
      expect(g.reason).toBe("terms_required");
      expect(g.text).toContain("General Fund and rainy-day fund balances");
      expect(g.links.some((l) => l.url.startsWith("https://www.nasbo.org/"))).toBe(true);
    }
  });

  it("is said on the state's Sources tab, with the state's own report to look at", () => {
    const wy = data.places.find((f) => f.place.slug === "wy")!;
    const page = renderPlace(data, wy).find((p) => p.path === "wy/sources");
    expect(page).toBeDefined();
    const html = page?.html ?? "";
    expect(html).toContain("General Fund and rainy-day fund balances");
    const g = fiscal.find((x) => x.placeId === wy.place.id)!;
    for (const l of g.links) expect(html).toContain(`href="${l.url}"`);
  });
});
