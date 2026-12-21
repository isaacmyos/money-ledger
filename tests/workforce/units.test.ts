// The fixed-width and delimited readers, on lines copied from Census's files.
import { describe, expect, it } from "vitest";
import { parseBulkTable } from "../../pipeline/workforce/bulk.ts";
import { identityProblems, NAME_HISTORY } from "../../pipeline/workforce/identity.ts";
import { parseEstimatesFile } from "../../pipeline/workforce/published.ts";
import { buildRecord } from "../../pipeline/workforce/record.ts";
import { parseUnitDirectory, parseUnitLines } from "../../pipeline/workforce/units.ts";
import type { CityEntry } from "../../pipeline/cities/list.ts";
import { entryOf } from "../../shared/must.ts";

// Huntsville's directory lines (24empid.txt and 16empid.txt).
const ID_2024 =
  "01204500100000Huntsville                                                      3Madison                       01089              22193320         1.0000                                                     04 207520";
const ID_2016 =
  "01204500100000HUNTSVILLE                                                      3MADISON                       01089              18010510         1.0000                                     133      16     04";
// Data lines: 2016 (with part-time hours and FTE), 2020 (without), 2024 (with the new ID).
const ST_2016 =
  "01204500100000   000      2595 Z    12548065 Z       289 Z      308280 Z     24375 Z      2733";
const ST_2020 = "01204500100000   000      2784 R    13682297 R       328 C      396952 C";
const ST_2024 = "01204500100000   000      3089 X    19278905 R       328 C      523714 C  207520";

describe("unit directory", () => {
  it("reads names, FIPS codes, population and the new ID", () => {
    const u = entryOf(parseUnitDirectory(ID_2024, 2024), "01204500100000");
    expect(u).toEqual({
      id: "01204500100000",
      name: "Huntsville",
      countyName: "Madison",
      fipsState: "01",
      fipsCounty: "089",
      population: { count: 221933, year: 2020 },
      newId: "207520",
    });
    expect(entryOf(parseUnitDirectory(ID_2016, 2016), "01204500100000").newId).toBeNull();
  });

  it("unwraps the 2015 lines Census put in double quotes", () => {
    const quoted = `"${ID_2016.replace("HUNTSVILLE", "HUNTSVILLE, ALABAMA")}"`;
    expect(entryOf(parseUnitDirectory(quoted, 2015), "01204500100000").name).toBe(
      "HUNTSVILLE, ALABAMA",
    );
  });
});

describe("unit data lines", () => {
  const all = () => true;

  it("reads each layout", () => {
    expect(entryOf(parseUnitLines(ST_2016, 2016, all), "01204500100000").get("000")).toEqual({
      fullTimeEmployees: 2595,
      fullTimeMarchPayroll: 12548065,
      partTimeEmployees: 289,
      partTimeMarchPayroll: 308280,
      fullTimeEquivalent: 2733,
      flags: ["Z", "Z", "Z", "Z"],
    });
    expect(entryOf(parseUnitLines(ST_2020, 2020, all), "01204500100000").get("000")).toMatchObject({
      fullTimeEmployees: 2784,
      partTimeMarchPayroll: 396952,
      fullTimeEquivalent: null,
    });
    expect(
      entryOf(entryOf(parseUnitLines(ST_2024, 2024, all), "01204500100000"), "000").flags,
    ).toEqual(["X", "R", "C", "C"]);
  });

  it("fails on a line of the wrong layout or a repeated item", () => {
    expect(() => parseUnitLines(ST_2020, 2024, all)).toThrow(/72 characters, not 80/);
    expect(() => parseUnitLines(`${ST_2024}\n${ST_2024}`, 2024, all)).toThrow(/listed twice/);
  });

  it("checks every line, even for units it doesn't keep", () => {
    expect(() => parseUnitLines(ST_2024.replace("3089", "30x9"), 2024, () => false)).toThrow();
  });
});

describe("published tables", () => {
  it("reads the 2012-2013 estimate files by state and level", () => {
    // Alabama (alphabetical code 01), state and local (level 1), total line, 2013.
    const line =
      "011              000    259464   954937180     59289    62012320   4100996    283196    318753  1016949500";
    const lines = entryOf(parseEstimatesFile(line, 2013), "state_and_local 01").get("000");
    expect(lines).toEqual({
      fullTimeEmployees: 259464,
      fullTimeMarchPayroll: 954937180,
      partTimeEmployees: 59289,
      partTimeMarchPayroll: 62012320,
      fullTimeEquivalent: 283196,
      totalEmployees: 318753,
      totalMarchPayroll: 1016949500,
    });
  });

  it("reads the time-series bulk table by header, keeping states only", () => {
    const header =
      "#YEAR|GEOTYPE|ST|GEO_ID|GEO_LABEL|GEO_ID_F|AGG_DESC|AGG_DESC_LABEL|GOVTYPE|GOVTYPE_LABEL|FT_EMP|FT_EMP_F|FT_PAY|FT_PAY_F|PT_EMP|PT_EMP_F|PT_PAY|PT_PAY_F|PT_HRS|PT_HRS_F|FTE|FTE_F|TOT_EMP|TOT_EMP_F|TOT_PAY|TOT_PAY_F";
    const row = (year: string, st: string, geo: string) =>
      `${year}|02|${st}|${geo}|X||EP0005|Total|002|State|83678||526111766||35436||62559769||0|N|96871||119114||588671535|`;
    const table = parseBulkTable(
      [
        header,
        row("2024", "01", "0400000US01"),
        row("2024", "00", "0100000US"),
        row("2011", "01", "0400000US01"),
      ].join("\n"),
      "002",
      2012,
    );
    expect([...table.keys()]).toEqual(["2024 01"]);
    expect(entryOf(entryOf(table, "2024 01"), "EP0005").fullTimeEquivalent).toBe(96871);
    expect(() =>
      parseBulkTable([header, row("2024", "01", "0400000US01")].join("\n"), "001", 2012),
    ).toThrow(/GOVTYPE/);
  });
});

describe("city identity", () => {
  const city = {
    id: "2255000",
    name: "New Orleans",
    qualifying: { placeId: "2255000" },
  } as CityEntry;
  const unit = {
    id: "19203600100000",
    name: "New Orleans",
    countyName: "Orleans",
    fipsState: "22",
    fipsCounty: "071",
    population: { count: 383997, year: 2020 },
    newId: "166094",
  };

  it("accepts the names Census used in 2014", () => {
    expect(NAME_HISTORY["2255000"]).toEqual(["THE CITY OF NEW ORLEANS"]);
    const in2014 = { ...unit, name: "THE CITY OF NEW ORLEANS", newId: null };
    expect(
      identityProblems({ city, year: 2014, unit: in2014, expected: unit, estimates: [384000] }),
    ).toEqual([]);
  });

  it("rejects another state, another name or a population far from every estimate", () => {
    const wrong = {
      ...unit,
      fipsState: "28",
      name: "Jackson",
      population: { count: 10, year: 2020 },
    };
    expect(
      identityProblems({ city, year: 2024, unit: wrong, expected: unit, estimates: [384000] }),
    ).toHaveLength(3);
  });
});

describe("records", () => {
  const receipts = {
    totals: { sourceId: "workforce-aspep-units-2024", items: ["x"] },
    byFunction: { sourceId: "workforce-aspep-units-2024", items: ["x"] },
    population: null,
  };

  it("never turns a missing year into zeros", () => {
    const r = buildRecord({
      placeId: "0137000",
      scope: "city_government",
      year: 2024,
      lines: "not_reported",
      population: { count: 230347, year: 2024, area: "Huntsville" },
      receipts,
      notes: [],
    });
    expect(r.byFunction).toEqual({ kind: "not_reported" });
    expect(Object.values(r.totals).every((q) => q.kind === "not_reported")).toBe(true);
    expect(r.derived.employeesPer10kResidents).toEqual({ kind: "not_reported" });
  });
});
