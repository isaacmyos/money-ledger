// The agency crosswalk (data/agencies/, pipeline/agencies/): the normalization's rules, and for
// every committed crosswalk that it validates, has no duplicate or reserved slug, points only at
// rows its layers have, comes from a reviewed alias file whose every name resolves, and is what the
// pipeline builds from today's data (so a refreshed checkbook, budget or payroll file that renames
// an agency fails here until the crosswalk is rebuilt and reviewed).
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  AGENCY_LAYERS,
  aliasFileSchema,
  validateAgencyCrosswalk,
  type AgencyCrosswalk,
} from "../../schema/agencies.ts";
import { readLayers } from "../../pipeline/agencies/layers.ts";
import { buildCrosswalk, RESERVED_SLUGS } from "../../pipeline/agencies/match.ts";
import { agencyKey } from "../../pipeline/agencies/normalize.ts";
import { readJson } from "../../pipeline/lib/read-json.ts";

const ROOT = join(import.meta.dirname, "..", "..");
const DATA = join(ROOT, "data");
const OUT = join(DATA, "agencies");
const ALIASES = join(ROOT, "pipeline", "agencies", "aliases");

const ids = readdirSync(OUT)
  .filter((n) => /^(\d{2}|\d{7})\.json$/.test(n))
  .map((n) => n.replace(/\.json$/, ""));
const crosswalk = (id: string): AgencyCrosswalk =>
  validateAgencyCrosswalk(
    JSON.parse(readFileSync(join(OUT, `${id}.json`), "utf8")),
    `data/agencies/${id}.json`,
  );
/** As the pipeline compares alias names: any run of spaces, a PDF's private-use one too, as one. */
const spaced = (s: string) => s.replace(/[\s\uE000-\uF8FF]+/g, " ").trim();
const aliases = (id: string) => readJson(join(ALIASES, `${id}.json`), aliasFileSchema);

describe("normalization", () => {
  const mn = { names: ["Minnesota", "mn"] };
  it("sets aside case, punctuation, Department, the place's name and inverted order", () => {
    const k = agencyKey("Department of Human Services", mn);
    for (const n of [
      "HUMAN SERVICES, DEPARTMENT OF",
      "Human Services Dept",
      "Minnesota Department of Human Services",
      "Dept. of Human Services",
    ])
      expect(agencyKey(n, mn), n).toBe(k);
    expect(agencyKey("Dentistry, Board of", mn)).toBe(agencyKey("Board of Dentistry", mn));
    expect(agencyKey("Water & Soil Resources Board", mn)).toBe(
      agencyKey("Board of Water and Soil Resources", mn),
    );
    expect(agencyKey("Office of the Governor", mn)).toBe(agencyKey("Governor", mn));
    expect(agencyKey("First Judicial District Court", mn)).toBe(
      agencyKey("1st Judicial District Court", mn),
    );
  });

  it("keeps apart what differs", () => {
    expect(agencyKey("Human Rights Dept", mn)).not.toBe(agencyKey("Human Services Dept", mn));
    expect(agencyKey("Board of Nursing", mn)).not.toBe(agencyKey("Nursing Commission", mn));
    // A multi-word place name is set aside as a run only.
    const nj = { names: ["New Jersey", "nj"] };
    expect(agencyKey("New Jersey Transit Corporation", nj)).toBe("transit corporation");
    expect(agencyKey("New Schools Authority", nj)).toBe("new schools authority");
    // "Department of State" keys to its own word, not to nothing.
    expect(agencyKey("Department of State", nj)).toBe("state");
  });
});

describe("committed crosswalks", () => {
  it("has a crosswalk for every reviewed place, and only for those", () => {
    const reviewed = readdirSync(ALIASES)
      .filter((n) => n.endsWith(".json"))
      .map((n) => n.replace(/\.json$/, ""))
      .sort();
    expect(ids.sort()).toEqual(reviewed);
    expect(ids.length).toBeGreaterThan(0);
  });

  for (const id of ids)
    describe(id, () => {
      const x = crosswalk(id);

      it("has no duplicate or reserved slug, and every agency in two layers", () => {
        const slugs = x.agencies.map((a) => a.slug);
        expect(new Set(slugs).size).toBe(slugs.length);
        for (const s of slugs) expect(RESERVED_SLUGS.has(s), s).toBe(false);
        for (const a of x.agencies)
          expect(AGENCY_LAYERS.filter((l) => a[l] !== null).length, a.slug).toBeGreaterThanOrEqual(
            2,
          );
      });

      it("points only at rows its layers have", () => {
        const layers = readLayers(DATA, id);
        const has = {
          checkbook: new Set(layers.checkbook?.names.map((n) => n.id)),
          budget: new Set(layers.budget?.names.map((n) => n.id)),
          payroll: new Set(layers.payroll?.names.map((n) => n.id)),
        };
        for (const a of x.agencies)
          for (const layer of AGENCY_LAYERS) {
            const ref = a[layer];
            if (ref !== null)
              for (const r of "ids" in ref ? ref.ids : ref.keys)
                expect(has[layer].has(r), `${a.slug}: ${layer} ${r}`).toBe(true);
          }
        const reports = new Set(layers.findings?.audits.map((au) => au.reportId));
        for (const a of x.agencies)
          for (const f of a.findings) expect(reports.has(f.reportId), a.slug).toBe(true);
      });

      it("resolves every alias, and is what the pipeline builds from today's data", () => {
        const al = aliases(id);
        expect(al.placeId).toBe(id);
        const built = buildCrosswalk(readLayers(DATA, id), al, x);
        expect(built.unresolved).toEqual([]);
        expect(built.crosswalk).toEqual(x);
        // Every alias group with two layers or more is one listed agency.
        for (const g of al.groups) {
          const named = AGENCY_LAYERS.filter((l) => (g[l]?.length ?? 0) > 0);
          if (named.length < 2) continue;
          const owners = new Set(
            named.flatMap((l) =>
              (g[l] ?? []).map(
                (n) =>
                  x.agencies.find((a) => a[l]?.names.some((m) => spaced(m) === spaced(n)))?.slug,
              ),
            ),
          );
          expect([...owners], JSON.stringify(g)).toHaveLength(1);
          expect([...owners][0], JSON.stringify(g)).toBeDefined();
        }
      });
    });

  it("doesn't join a checkbook of cost centers to departments (Kansas City)", () => {
    if (!existsSync(join(OUT, "2938000.json"))) return;
    const kc = crosswalk("2938000");
    expect(kc.layers.checkbook).toBeNull();
    expect(kc.agencies.every((a) => a.checkbook === null)).toBe(true);
    expect(kc.notes.join(" ")).toMatch(/cost centers, not departments/);
  });
});
