// The single audit each place is timed by (data/transparency/fac-single-audit.json) is the
// government's own, by name and entity type, and the same one its findings come from
// (QA cities-a I1: Des Moines was timed by its housing agency's audit).
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  cityRows,
  EXPECTED_ENTITY_TYPE,
  MISLABELED_ENTITY_TYPE,
  RESUBMITTED,
  stateAuditeePattern,
  stateRows,
  type FacRow,
} from "../../pipeline/transparency/auditee.ts";
import { latestCityAudit, validateFacFile } from "../../schema/transparency-fac.ts";
import { RESUBMISSIONS } from "../../pipeline/findings/places.ts";
import { STATES } from "../../pipeline/census/states.ts";
import { validatePlaceFindings } from "../../schema/findings.ts";
import { hasRaw } from "../support/raw.ts";
import { entryOf } from "../../shared/must.ts";

const ROOT = join(import.meta.dirname, "..", "..");
const read = (p: string): unknown => JSON.parse(readFileSync(join(ROOT, p), "utf8"));
const fac = validateFacFile(
  read("data/transparency/fac-single-audit.json"),
  "data/transparency/fac-single-audit.json",
);
const cities = (
  read("data/cities.json") as { cities: { id: string; name: string; state: string }[] }
).cities;
const reportOf = (url: string): string => url.split("/").pop()!;

const row = (name: string, uei: string, year: string, type = "local"): FacRow => ({
  report_id: `${year}-06-GSAFAC-${name.length}`,
  auditee_name: name,
  auditee_state: "IA",
  auditee_uei: uei,
  fy_end_date: `${year}-06-30`,
  fac_accepted_date: `${year}-12-01`,
  audit_year: year,
  entity_type: type,
});

describe("which FAC rows are a government's own audit", () => {
  it("leaves out an agency that files under the city's UEI", () => {
    const rows = [
      row("City of Des Moines, Iowa Municipal Housing Agency", "P37WYX16LC16", "2025"),
      row("CITY OF DES MOINES", "P37WYX16LC16", "2025"),
      row("City of Des Moines, Iowa", "P37WYX16LC16", "2024"),
    ];
    const own = cityRows(rows, { name: "Iowa", postal: "IA" }, /^city of des moines(, iowa)?$/i);
    expect(own.map((r) => r.auditee_name)).toEqual([
      "CITY OF DES MOINES",
      "City of Des Moines, Iowa",
    ]);
  });

  it("accepts a state's own names and nothing else under its UEI", () => {
    const tx = stateAuditeePattern("Texas");
    expect(tx.test("State of Texas C/O Comptroller of Public Accounts")).toBe(true);
    expect(stateAuditeePattern("Idaho").test("EXECUTIVE OFFICE OF THE STATE OF IDAHO")).toBe(true);
    expect(
      stateAuditeePattern("District of Columbia").test("GOVERNMENT OF THE DISTRICT OF COLUMBIA"),
    ).toBe(true);
    expect(stateAuditeePattern("Virginia").test("Commonwealth of Virginia")).toBe(true);
    const rows = [
      row("State of Iowa", "U1", "2025", "state"),
      row("Iowa Finance Authority", "U1", "2025"),
    ];
    expect(stateRows(rows, "U1", "Iowa").map((r) => r.auditee_name)).toEqual(["State of Iowa"]);
  });
});

describe("the timeliness file", () => {
  it("times Des Moines by the City's own audit: 364 days, late", () => {
    const dm = latestCityAudit(fac, "Des Moines", "IA")!;
    expect(dm.auditeeName).toBe("CITY OF DES MOINES");
    expect(dm.days).toBe(364);
    expect(dm.onTime).toBe(false);
    expect(reportOf(dm.url)).toBe("2025-06-GSAFAC-0000422829");
  });

  it("marks Alaska's fiscal 2024 audit as a resubmission whose first filing isn't public", () => {
    const ak = fac.entries.find((e) => e.fips === "02" && e.auditYear === 2024)!;
    expect(ak.resubmissionVersion).toBe(2);
    for (const e of fac.entries)
      expect(e.resubmissionVersion === undefined, e.url).toBe(
        RESUBMITTED[reportOf(e.url)] === undefined,
      );
  });

  const facRows = "data/raw/transparency/fac-general-primary-governments-2023-2025.json";
  it.runIf(hasRaw(join(ROOT, facRows)))(
    "checks every chosen audit's name and entity type against the cached FAC rows",
    () => {
      const rows = new Map((read(facRows) as FacRow[]).map((r) => [r.report_id, r]));
      const stateName = new Map(STATES.map((s) => [s.fips, s.name]));
      for (const e of fac.entries) {
        const r = entryOf(rows, reportOf(e.url));
        expect(r, e.url).toBeDefined();
        expect(r.auditee_name.trim()).toBe(e.auditeeName);
        if (e.placeKind === "state")
          expect(
            stateAuditeePattern(entryOf(stateName, e.fips!)).test(r.auditee_name),
            r.auditee_name,
          ).toBe(true);
        else
          expect(r.auditee_name, e.cityName).not.toMatch(
            /housing|authority|agency|district|commission/i,
          );
        const expected = EXPECTED_ENTITY_TYPE[e.placeKind];
        if (r.entity_type !== expected)
          expect(
            MISLABELED_ENTITY_TYPE[r.report_id],
            `${r.auditee_name} is ${r.entity_type}`,
          ).toBeDefined();
      }
    },
  );

  it("covers all 115 places: 50 states and DC (New Mexico has none) and 64 cities", () => {
    const states = new Set(fac.entries.filter((e) => e.placeKind === "state").map((e) => e.fips));
    expect(states.size).toBe(50);
    expect(states.has("35")).toBe(false);
    for (const c of cities) expect(latestCityAudit(fac, c.name, c.state), c.name).toBeDefined();
  });

  it("is the audit each place's findings come from, but for a documented resubmission", () => {
    const placeOf = (e: (typeof fac.entries)[number]): string =>
      e.placeKind === "state"
        ? e.fips!
        : cities.find(
            (c) =>
              (c.name === "New York City" ? "New York" : c.name) === e.cityName &&
              c.state === e.state,
          )!.id;
    for (const e of fac.entries) {
      const file = validatePlaceFindings(read(`data/findings/${placeOf(e)}.json`), placeOf(e));
      const audit = file.audits.find((a) => a.auditYear === e.auditYear);
      expect(audit, `${placeOf(e)} ${e.auditYear}`).toBeDefined();
      const id = reportOf(e.url);
      expect(audit!.reportId, `${placeOf(e)} ${e.auditYear}`).toBe(RESUBMISSIONS[id] ?? id);
      if (RESUBMISSIONS[id] !== undefined) expect(audit!.auditee).toBe(e.auditeeName);
    }
  });
});
