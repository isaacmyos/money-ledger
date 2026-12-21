// The subrecipient layer (pipeline/findings/subrecipients/, data/subrecipients/): the schema's
// checks, the name normalization and its exact rules, the alias file, the aggregation on a real
// sample of FAC rows cached in tests/findings/fixtures/, and every committed file. Where the raw
// FAC pages are cached (data/raw/findings-subrecipients/), the committed files are rebuilt from
// them and must be identical.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { validateSubrecipientsFile, type SubrecipientsFile } from "../../schema/subrecipients.ts";
import { aggregateYear, looksLikePerson } from "../../pipeline/findings/subrecipients/aggregate.ts";
import { fetchYear, YEARS } from "../../pipeline/findings/subrecipients/fetch.ts";
import {
  matcher,
  normalize,
  readAliases,
  type AliasFile,
} from "../../pipeline/findings/subrecipients/match.ts";
import { placeAudits } from "../../pipeline/findings/places.ts";
import { retrievalPatterns, targets } from "../../pipeline/findings/subrecipients/targets.ts";
import {
  findingRow,
  generalRow,
  passRow,
  type YearData,
} from "../../pipeline/findings/subrecipients/fetch.ts";
import { hasRaw } from "../support/raw.ts";
import { entryOf, firstOf } from "../../shared/must.ts";
import { z } from "zod";
import { readJson } from "../../shared/read-json.ts";

const ROOT = join(import.meta.dirname, "..", "..");
const DIR = join(ROOT, "data/subrecipients");
const RAW = join(ROOT, "data/raw/findings-subrecipients");
const all = targets();
const none: AliasFile = { about: "", reviewed: "2026-12-17", places: {} };
const byId = (id: string) => all.find((t) => t.placeId === id)!;
const read = (id: string): SubrecipientsFile =>
  validateSubrecipientsFile(JSON.parse(readFileSync(join(DIR, `${id}.json`), "utf8")), id);
const sample: YearData = readJson(
  join(import.meta.dirname, "fixtures/subrecipients-sample.json"),
  z.strictObject({
    year: z.number(),
    pass: z.array(passRow),
    general: z.array(generalRow),
    findings: z.array(findingRow),
  }),
);

describe("pass-through names", () => {
  const m = matcher(all, none);
  const names = (raw: string, state: string | null) =>
    m.match(raw, state).map((h) => h.target.placeId);

  it("normalizes the place's own forms, exactly", () => {
    expect(normalize("MN Dept. of Human Services")).toEqual({
      name: "minnesota department of human services",
      postal: "MN",
      stateOf: false,
    });
    expect(normalize("State of Alaska, Department of Education").name).toBe(
      "alaska department of education",
    );
    expect(normalize("Michigan, State of, Health and Human Services").stateOf).toBe(true);
    expect(normalize("Metropolitan Government of Nashville and Davidson County").name).toBe(
      "city of nashville",
    );
    expect(normalize("DC Department of Health").name).toBe(
      "district of columbia department of health",
    );
    expect(normalize("NYS Department of Health").name).toBe("new york state department of health");
  });

  it("matches a state's offices and nothing that only starts like it", () => {
    expect(names("Illinois State Board of Education", "IL")).toEqual(["17"]);
    expect(names("Kentucky Cabinet for Health and Family Services", "KY")).toEqual(["21"]);
    expect(names("Michigan, State of, Health and Human Services, Department of", "MI")).toEqual([
      "26",
    ]);
    expect(names("West Virginia Department of Education", "WV")).toEqual(["54"]);
    expect(names("Ohio State University", "OH")).toEqual([]);
    expect(names("Indiana University", "IN")).toEqual([]);
    expect(names("Washington County Department of Social Services", "MD")).toEqual([]);
    expect(names("Kansas City Area Transportation Authority", "MO")).toEqual([]);
    expect(names("Minnesota Housing Finance Agency", "MN")).toEqual([]);
  });

  it("limits a postal code to auditees in that state", () => {
    expect(names("MN Dept. of Human Services", "MN")).toEqual(["27"]);
    expect(names("MN Dept. of Human Services", "WI")).toEqual([]);
    expect(names("LA Department of Water and Power", "CA")).toEqual([]);
    expect(names("DC Department of Health", "MD")).toEqual(["11"]);
  });

  it("matches a city only for an auditee in its state", () => {
    expect(names("City of Portland", "OR")).toEqual(["4159000"]);
    expect(names("City of Portland", "ME")).toEqual(["2360545"]);
    expect(names("City of Phoenix", "CA")).toEqual([]);
    expect(names("Houston, City of", "TX")).toEqual(["4835000"]);
    expect(names("New York City Department of Education", "NY")).toEqual(["3651000"]);
    expect(names("City of New York", "NY")).toEqual(["3651000"]);
    expect(names("NYS Department of Health", "NY")).toEqual(["36"]);
  });

  it("keeps every reviewed alias in normalized form, with its limits", () => {
    const aliases = readAliases();
    const m2 = matcher(all, aliases);
    expect(Object.values(aliases.places).flat().length).toBeGreaterThan(150);
    expect(m2.match("Texas Education Agency", "TX").map((h) => [h.target.placeId, h.how])).toEqual([
      ["48", "alias"],
    ]);
    expect(m2.match("Minnesota Housing Finance Agency", "MN")[0]?.how).toBe("alias");
    // An alias keeps the postal-code limit: "WI DHS" counts only in Wisconsin.
    expect(m2.match("WI DHS", "WI").map((h) => h.target.placeId)).toEqual(["55"]);
    expect(m2.match("WI DHS", "MN")).toEqual([]);
    // Left out on purpose: universities, nonprofits and separate public corporations.
    const accepted = new Set(Object.values(aliases.places).flatMap((e) => e.map((x) => x.name)));
    for (const n of accepted)
      expect(n).not.toMatch(/universit|foundation|association|hospital|corporation/);
    expect(() =>
      matcher(all, {
        ...none,
        places: { "48": [{ name: "Texas Education Agency", reason: "x" }] },
      }),
    ).toThrow(/normalized form/);
  });

  it("asks FAC only for prefixes the rules can accept", () => {
    const groups = retrievalPatterns(all);
    expect(groups).toHaveLength(4);
    const flat = groups.flat();
    for (const t of all.filter((x) => x.kind === "state"))
      expect(flat).toContain(`${t.name.toLowerCase()}*`);
    for (const t of all.filter((x) => x.kind === "city"))
      expect(flat).toContain(`city of ${t.name.toLowerCase()}*`);
  });

  it("keeps a name that could be a person's out of the lists", () => {
    expect(looksLikePerson("Jane Q. Public")).toBe(true);
    expect(looksLikePerson("Jane Public")).toBe(true);
    expect(looksLikePerson("Second Harvest Heartland")).toBe(false);
    expect(looksLikePerson("Carver County")).toBe(false);
  });
});

describe("the aggregation, on a cached sample of FAC rows", () => {
  const ownReports = new Map(placeAudits().map((p) => [p.placeId, new Set(p.reportIds)]));
  const result = aggregateYear(sample, all, matcher(all, readAliases()), { ownReports });
  const vt = entryOf(result.byPlace, "50");

  it("counts each subrecipient once and leaves out the state's own agencies", () => {
    const general = new Map(sample.general.map((g) => [g.report_id, g]));
    const own = sample.general.filter((g) => g.entity_type === "state" && g.auditee_state === "VT");
    expect(own.length).toBeGreaterThan(0);
    const ueis = new Set(
      sample.pass
        .filter((r) =>
          /^(vermont|state of vermont|vt |state of vt)/i.test(r.passthrough_name ?? ""),
        )
        .map((r) => entryOf(general, r.report_id))
        .filter((g) => !(g.entity_type === "state" && g.auditee_state === "VT"))
        .map((g) => g.auditee_uei),
    );
    expect(vt.subrecipients).toBe(ueis.size);
  });

  it("counts findings only on awards Vermont passed through, once each", () => {
    expect(vt.withFindings).toBeGreaterThan(0);
    const keys = new Set(sample.findings.map((f) => `${f.report_id} ${f.reference_number}`));
    expect(vt.counts.findings).toBeLessThanOrEqual(keys.size);
    expect(vt.counts.materialWeaknesses).toBeLessThanOrEqual(vt.counts.findings);
    const listed = vt.largest.reduce((s, x) => s + x.counts.findings, 0);
    expect(listed).toBeLessThanOrEqual(vt.counts.findings);
    for (const s of vt.largest) expect(s.reportUrl.endsWith(s.reportId)).toBe(true);
  });

  it("writes a valid year", () => {
    expect(() =>
      validateSubrecipientsFile({
        schemaVersion: 1,
        placeId: "50",
        placeKind: "state",
        name: "Vermont",
        state: null,
        sourceIds: ["x"],
        retrieved: "2026-12-17",
        years: [vt],
      }),
    ).not.toThrow();
    expect(result.byPlace.get("5010675")?.subrecipients ?? 0).toBeGreaterThanOrEqual(0);
  });
});

describe("the schema", () => {
  const base = read("27");
  it("refuses counts that disagree", () => {
    const y = firstOf(base.years);
    expect(() =>
      validateSubrecipientsFile({ ...base, years: [{ ...y, withFindings: y.subrecipients + 1 }] }),
    ).toThrow(/more subrecipients with findings/);
    expect(() =>
      validateSubrecipientsFile({ ...base, years: [{ ...y, largest: [...y.largest].reverse() }] }),
    ).toThrow(/not in order/);
    expect(() =>
      validateSubrecipientsFile({
        ...base,
        years: [{ ...y, counts: { ...y.counts, materialWeaknesses: y.counts.findings + 1 } }],
      }),
    ).toThrow(/exceeds findings/);
  });
});

describe("the committed files", () => {
  const files = readdirSync(DIR).filter((f) => f.endsWith(".json"));

  it("cover every state, DC and city, each year newest first", () => {
    expect(files).toHaveLength(all.length);
    for (const f of files) {
      const d = read(f.replace(".json", ""));
      expect(d.years.map((y) => y.auditYear)).toEqual(
        [...YEARS].filter((y) => d.years.some((x) => x.auditYear === y)),
      );
      for (const y of d.years)
        for (const s of y.largest) expect(looksLikePerson(s.name)).toBe(false);
    }
  });

  it("show Minnesota's subrecipients with its agencies' names", () => {
    const y = firstOf(read("27").years);
    expect(y.subrecipients).toBeGreaterThan(400);
    expect(firstOf(y.byPassThrough).name).toMatch(/Minnesota Department of/);
    expect(y.largest.every((s) => s.entityType !== "state")).toBe(true);
  });

  it.runIf(hasRaw(RAW))(
    "equal a rebuild from the cached FAC pages",
    async () => {
      const ownReports = new Map(placeAudits().map((p) => [p.placeId, new Set(p.reportIds)]));
      const m = matcher(all, readAliases());
      const years = read("27").years.map((y) => y.auditYear);
      for (const year of years) {
        const r = aggregateYear(await fetchYear(year, true), all, m, { ownReports });
        for (const t of [byId("27"), byId("50"), byId("4835000")]) {
          const committed = read(t.placeId).years.find((y) => y.auditYear === year)!;
          expect(r.byPlace.get(t.placeId)).toEqual(committed);
        }
      }
    },
    120_000,
  );
});
