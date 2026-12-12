// "What auditors found": every place file validates, the roll-up adds up, every finding has a
// short neutral AI summary and a short excerpt, and coverage matches the identified audits.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  type PlaceFindings,
  validateFindingsSummary,
  validatePlaceFindings,
} from "../../schema/findings.ts";
import { validateSources } from "../../schema/validate.ts";
import { readableName } from "../../pipeline/findings/labels.ts";
import { excerpt } from "../../pipeline/findings/extract.ts";

const ROOT = join(import.meta.dirname, "..", "..");
const DIR = join(ROOT, "data/findings");
const read = (p: string): unknown => JSON.parse(readFileSync(p, "utf8"));

const places: PlaceFindings[] = readdirSync(DIR)
  .filter((f) => /^\d+\.json$/.test(f))
  .map((f) => validatePlaceFindings(read(join(DIR, f)), f));
const summary = validateFindingsSummary(read(join(DIR, "summary.json")));
const sources = validateSources(read(join(ROOT, "data/sources/findings.json")), "findings sources");
const summaries = read(join(ROOT, "pipeline/findings/summaries.json")) as Record<string, string>;
const findings = places.flatMap((p) =>
  p.audits.flatMap((a) => a.findings.map((f) => ({ place: p, audit: a, f }))),
);

describe("findings dataset", () => {
  it("covers the 50 states, DC and all 64 cities", () => {
    expect(places.filter((p) => p.placeKind === "state")).toHaveLength(51);
    const cities = (read(join(ROOT, "data/cities.json")) as { cities: { id: string }[] }).cities;
    expect(cities).toHaveLength(64);
    for (const c of cities)
      expect(
        places.some((p) => p.placeId === c.id),
        c.id,
      ).toBe(true);
  });

  it("has an audit for every place except New Mexico, which carries a note", () => {
    for (const p of places) {
      if (p.placeId === "35") {
        expect(p.audits).toHaveLength(0);
        expect(p.note).toMatch(/no statewide single audit/);
      } else {
        expect(p.audits.length, p.name).toBeGreaterThan(0);
        expect(p.note).toBeNull();
      }
    }
  });

  it("lists audits newest first and links each to its own FAC pages", () => {
    for (const p of places) {
      const years = p.audits.map((a) => a.auditYear);
      expect(years).toEqual([...years].sort((a, b) => b - a));
      for (const a of p.audits) {
        expect(a.reportUrl).toBe(`https://app.fac.gov/dissemination/summary/${a.reportId}`);
        expect(a.pdfUrl).toBe(`https://app.fac.gov/dissemination/report/pdf/${a.reportId}`);
        expect(a.fiscalYearEnd > a.fiscalYearStart).toBe(true);
        expect(a.accepted >= a.fiscalYearEnd).toBe(true);
      }
    }
  });

  it("points only to sources that exist", () => {
    const ids = new Set(sources.map((s) => s.id));
    for (const p of [...places, summary])
      for (const id of p.sourceIds) expect(ids.has(id), id).toBe(true);
    for (const s of sources) expect(s.sha256).toMatch(/^[0-9a-f]{64}$/);
  });

  it("rolls up to the summary exactly", () => {
    expect(summary.places).toHaveLength(places.length);
    for (const row of summary.places) {
      const p = places.find((x) => x.placeId === row.placeId)!;
      expect(row.latest?.counts ?? null).toEqual(p.audits[0]?.counts ?? null);
      expect(row.previous?.counts ?? null).toEqual(p.audits[1]?.counts ?? null);
      expect(row.latest?.totalFederalExpended ?? null).toEqual(
        p.audits[0]?.totalFederalExpended ?? null,
      );
    }
    const latest = places.flatMap((p) => p.audits.slice(0, 1));
    const t = summary.totals.latestAudits;
    expect(t.findings).toBe(latest.reduce((n, a) => n + a.counts.findings, 0));
    expect(t.materialWeaknesses).toBe(latest.reduce((n, a) => n + a.counts.materialWeaknesses, 0));
    expect(t.totalFederalExpended).toBe(latest.reduce((n, a) => n + a.totalFederalExpended, 0));
    expect(summary.totals.audits).toBe(places.reduce((n, p) => n + p.audits.length, 0));
  });
});

describe("finding summaries", () => {
  it("has exactly one stored summary per finding", () => {
    const keys = findings.map(({ audit, f }) => `${audit.reportId}#${f.referenceNumber}`);
    expect(new Set(keys).size).toBe(keys.length);
    expect(Object.keys(summaries).sort()).toEqual([...keys].sort());
    for (const { audit, f } of findings)
      expect(f.summary).toBe(summaries[`${audit.reportId}#${f.referenceNumber}`]);
  });

  it("keeps each summary to one or two sentences of at most 40 words", () => {
    for (const { f } of findings) {
      expect(f.summaryBy).toBe("ai");
      expect(f.summary.split(/\s+/).length, f.summary).toBeLessThanOrEqual(40);
      expect(f.summary.match(/[.!?](\s|$)/g)?.length ?? 0, f.summary).toBeLessThanOrEqual(2);
      expect(f.summary).toMatch(/^[A-Z].*\.$/);
    }
  });

  it("uses neutral words: no loaded adjectives, and 'failed' only for a failed inspection", () => {
    const loaded =
      /\b(egregious|blatant|careless|reckless|shocking|scandal|negligent|incompetent|mismanag\w*|squander\w*|poor(ly)?|disastrous|alarming)\b/i;
    for (const { f } of findings) {
      expect(f.summary, f.summary).not.toMatch(loaded);
      expect(f.summary.replace(/failed (an )?inspection/g, ""), f.summary).not.toMatch(/\bfail/i);
    }
  });

  it("keeps only a short excerpt of the auditor's text", () => {
    for (const { f } of findings) expect(f.excerpt.length).toBeLessThanOrEqual(301);
  });
});

describe("finding helpers", () => {
  it("cuts the excerpt at 300 characters and before contact details", () => {
    expect(excerpt("a ".repeat(400)).length).toBeLessThanOrEqual(301);
    expect(excerpt("Finding 1. Something happened. Contact: A Person, 555-0100")).toBe(
      "Finding 1. Something happened.",
    );
  });

  it("puts all-capitals program names in readable case and keeps acronyms", () => {
    expect(readableName("TEMPORARY ASSISTANCE FOR NEEDY FAMILIES")).toBe(
      "Temporary Assistance for Needy Families",
    );
    expect(readableName("SNAP CLUSTER")).toBe("SNAP Cluster");
    expect(readableName("Medical Assistance Program")).toBe("Medical Assistance Program");
  });
});
