// The state auditor report indexes (pipeline/auditor-reports/, data/auditor-reports/): each reader
// on trimmed copies of the lists it reads (tests/auditor-reports/fixtures/), the schema's checks,
// the triage table and what it writes to data/gaps.json and data/inventory/, and every committed
// file.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { validateAuditorReportsFile } from "../../schema/auditor-reports.ts";
import { validateGapsFile } from "../../schema/gaps.ts";
import { OFFICES } from "../../pipeline/auditor-reports/offices.ts";
import {
  mnFadItem,
  monthWords,
  monthYear,
  READERS,
  type Get,
} from "../../pipeline/auditor-reports/readers.ts";
import { STATES } from "../../pipeline/census/states.ts";
import { itemAt } from "../../shared/must.ts";
import { z } from "zod";
import { inventoryFileSchema } from "../../schema/inventory.ts";
import { parseJson, readJson, readValidated } from "../../shared/read-json.ts";

const ROOT = join(import.meta.dirname, "..", "..");
const FIX = join(import.meta.dirname, "fixtures");
const fixture = (name: string) => readFileSync(join(FIX, name), "utf8");

/** A `get` that serves fixtures by the file name the reader asks for, and records the URLs. */
function served(files: Record<string, string>): { get: Get; urls: string[] } {
  const urls: string[] = [];
  return {
    urls,
    get: (url, file) => {
      urls.push(url);
      const hit = files[file];
      if (hit === undefined) throw new Error(`no fixture for ${file}`);
      return Promise.resolve(hit);
    },
  };
}

/** The fixture's three WordPress lists, each served as its own answer. */
const caLists = z.object({
  posts: z.array(z.unknown()),
  types: z.array(z.unknown()),
  agencies: z.array(z.unknown()),
});

describe("the readers, on cached copies of each list", () => {
  it("California: reports with their agencies, responses left out", async () => {
    const ca = parseJson(fixture("ca.json"), caLists, "fixtures/ca.json");
    const { get, urls } = served({
      "ca/audit-types-p1.json": JSON.stringify(ca.types),
      "ca/agencies-p1.json": JSON.stringify(ca.agencies),
      "ca/posts-p1.json": JSON.stringify(ca.posts),
    });
    const r = await READERS.ca(get);
    expect(urls.every((u) => u.startsWith("https://www.auditor.ca.gov/wp-json/wp/v2/"))).toBe(true);
    expect(r.reports.map((x) => x.title)).toEqual([
      "2026-039 FI$Cal",
      "2025-114 The Palisades and Eaton Fires",
    ]);
    expect(r.reports[0]).toMatchObject({
      date: "2026-12-10",
      agencies: ["State Controller's Office"],
    });
    expect(r.reports.some((x) => x.url.includes("responses-"))).toBe(false);
  });

  it("D.C.: reports with titles in plain text and no agency", async () => {
    const { get } = served({ "dc/reports-p1.json": fixture("dc.json") });
    const r = await READERS.dc(get);
    expect(r.reports).toHaveLength(3);
    for (const x of r.reports) {
      expect(x.title).not.toMatch(/&#|<|&amp;/);
      expect(x.agencies).toEqual([]);
      expect(x.url).toMatch(/^https:\/\/dcauditor\.org\/report\//);
    }
  });

  it("Minnesota: three lists, agencies from 'Agency: topic' titles", async () => {
    const { get } = served({
      "mn/fadchrono.htm": fixture("mn-fadchrono.htm.txt"),
      "mn/fdrt2026.htm": fixture("mn-fdrt2026.htm.txt"),
      "mn/fdrt25.htm": fixture("mn-fdrt25.htm.txt"),
      "mn/stud-chr.htm": fixture("mn-stud-chr.htm.txt"),
      "mn/creviews.htm": fixture("mn-creviews.htm.txt"),
    });
    const r = await READERS.mn(get);
    const kinds = new Set(r.reports.map((x) => x.kind));
    expect(kinds).toContain("Performance Audit");
    expect(kinds).toContain("Program evaluation");
    expect(kinds).toContain("Special review");
    const elk = r.reports.find((x) => x.title.includes("Elk"))!;
    expect(elk).toMatchObject({
      date: "2026-11",
      agencies: ["Minnesota Department of Agriculture"],
    });
    expect(elk.url).toBe("https://www.auditor.leg.state.mn.us/fad/2026/fad26-06.htm");
    // Commented-out entries and the order form are never reports.
    expect(
      r.reports.some((x) =>
        /order form|Annual Comprehensive Financial Report, December 2026/.test(x.title),
      ),
    ).toBe(false);
    for (let i = 1; i < r.reports.length; i++)
      expect(
        itemAt(r.reports, i).date.slice(0, 7) <= itemAt(r.reports, i - 1).date.slice(0, 7),
      ).toBe(true);
  });

  it("Texas: the home page's recent reports, with month dates", async () => {
    const { get } = served({ "tx/home.html": fixture("tx-home.html.txt") });
    const r = await READERS.tx(get);
    expect(r.reports.length).toBeGreaterThanOrEqual(5);
    for (const x of r.reports) {
      expect(x.date).toMatch(/^\d{4}-\d{2}$/);
      expect(x.url).toMatch(/^https:\/\/sao\.texas\.gov\/Reports\/Main\/[\d-]+\.pdf$/);
    }
  });

  it("reads dates and titles the way the lists write them", () => {
    expect(monthYear("NOV 2026")).toBe("2026-11");
    expect(monthYear("September 2026")).toBe("2026-09");
    expect(monthYear("Sometime 2026")).toBeNull();
    expect(monthWords("2024-01-09")).toBe("January 2024");
    expect(
      mnFadItem("Department of Human Services: Behavioral Health Grants, January 2026"),
    ).toEqual({
      agency: "Department of Human Services",
      title: "Department of Human Services: Behavioral Health Grants",
      date: "2026-01",
    });
    expect(mnFadItem("Annual Report")).toBeNull();
  });
});

describe("the triage table", () => {
  it("names every state once, with a reader or a reason", () => {
    expect(OFFICES.map((o) => o.fips).sort()).toEqual(STATES.map((s) => s.fips).sort());
    for (const o of OFFICES) {
      expect(o.url).toMatch(/^https:\/\//);
      expect(o.reader !== undefined || (o.note ?? "").length > 20).toBe(true);
      if (o.reader !== undefined) expect(o.gap).toBeUndefined();
    }
    expect(OFFICES.filter((o) => o.reader !== undefined).map((o) => o.fips)).toEqual([
      "06",
      "11",
      "27",
      "48",
    ]);
  });

  it("is what data/gaps.json and the inventory say", () => {
    const gaps = validateGapsFile(JSON.parse(readFileSync(join(ROOT, "data/gaps.json"), "utf8")));
    const recorded = gaps.gaps.filter((g) => g.dataset === "auditor_reports");
    expect(recorded.map((g) => [g.placeId, g.reason]).sort()).toEqual(
      OFFICES.filter((o) => o.gap !== undefined)
        .map((o) => [o.fips, o.gap])
        .sort(),
    );
    for (const o of OFFICES) {
      const inv = readJson(join(ROOT, "data/inventory", `${o.fips}.json`), inventoryFileSchema);
      expect(inv.items.auditor_reports?.url).toBe(o.url);
      expect(inv.items.auditor_reports?.blocked === true).toBe(o.gap !== undefined);
    }
  });
});

describe("the committed indexes", () => {
  const dir = join(ROOT, "data/auditor-reports");
  const files = readdirSync(dir).filter((f) => f.endsWith(".json"));

  it("exist for each state with a reader, and validate", () => {
    expect(files.sort()).toEqual(["06.json", "11.json", "27.json", "48.json"]);
    for (const f of files) {
      const d = validateAuditorReportsFile(JSON.parse(readFileSync(join(dir, f), "utf8")), f);
      expect(d.reports.length).toBeGreaterThan(0);
      expect(d.office).toBe(OFFICES.find((o) => o.fips === d.placeId)!.office);
    }
  });

  it("refuse a list out of order or with a report twice", () => {
    const d = readValidated(join(dir, "27.json"), validateAuditorReportsFile);
    expect(() => validateAuditorReportsFile({ ...d, reports: [...d.reports].reverse() })).toThrow(
      /newest first/,
    );
    expect(() =>
      validateAuditorReportsFile({ ...d, reports: [d.reports[0], ...d.reports] }),
    ).toThrow(/twice/);
  });
});
