import { crc32, deflateRawSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { REVENUE_SOURCES, SPENDING_FUNCTIONS } from "../../schema/types.ts";
import { REVENUE_MAPPING, SPENDING_MAPPING } from "../../pipeline/census/mapping.ts";
import { COUNTY_LEVEL_GOVERNMENTS } from "../../pipeline/cities/governments.ts";
import {
  CITY_EXTRA_ITEMS,
  isGeneralExpenditureItem,
  isGeneralRevenueItem,
  KNOWN_ITEMS,
  REVENUE_FIELDS,
  SPENDING_FIELDS,
} from "../../pipeline/cities/mapping.ts";
import { listOf, titleCase } from "../../pipeline/cities/names.ts";
import { parseSubEst } from "../../pipeline/cities/popest.ts";
import { checkSchoolTable, type DependentSystem } from "../../pipeline/cities/schools.ts";
import { selectCities } from "../../pipeline/cities/select.ts";
import { readSheetRecords } from "../../pipeline/cities/sheet.ts";
import { parseDirectory, parseUnitItems } from "../../pipeline/cities/units.ts";
import { fiscalYearEnding } from "../../shared/census-years.ts";
import { entryOf } from "../../shared/must.ts";

describe("Census directory and item files", () => {
  const pid = (id: string, name: string, place: string, fy: string, yy: string) =>
    `${id}${name.padEnd(64)}${"County".padEnd(35)}${place}   42509624${" ".repeat(13)}${fy}${yy}`;

  it("reads a directory line by position", () => {
    const dir = parseDirectory(
      pid("272053193551", "MINNEAPOLIS CITY", "43000", "1231", "24"),
      2024,
    );
    expect(dir.get("272053193551")).toEqual({
      id: "272053193551",
      name: "MINNEAPOLIS CITY",
      fipsState: "27",
      countyArea: "27053",
      countyName: "County",
      fipsPlace: "43000",
      population: { count: 425096, year: 2024 },
      fiscalYearEnd: { month: 12, day: 31 },
    });
  });

  // 2012-2016: Fin_GID, a 14-character ID with Census's alphabetical state code (Minnesota is
  // 24, not FIPS 27), and the FIPS codes in their own fields.
  const gid = (id: string, name: string, county: string, fips: string, pop: string, tail: string) =>
    `${id}${name.padEnd(64)}${county.padEnd(35)}${fips}${pop.padStart(9)}${tail}`;
  const minneapolis2015 = gid(
    "24202702000000",
    "MINNEAPOLIS CITY",
    "Hennepin",
    "2705343000",
    "410939",
    `15${" ".repeat(13)}123115`,
  );

  it("reads a 2012-2016 directory line, whose ID numbers the states alphabetically", () => {
    expect(parseDirectory(minneapolis2015, 2015).get("24202702000000")).toEqual({
      id: "24202702000000",
      name: "MINNEAPOLIS CITY",
      fipsState: "27",
      countyArea: "24027",
      countyName: "Hennepin",
      fipsPlace: "43000",
      population: { count: 410939, year: 2015 },
      fiscalYearEnd: { month: 12, day: 31 },
    });
    // The 2017-on layout is refused for 2015, and the reverse.
    expect(() =>
      parseDirectory(pid("272053193551", "MINNEAPOLIS CITY", "43000", "1231", "15"), 2015),
    ).toThrow(/malformed/);
    expect(() => parseDirectory(minneapolis2015, 2017)).toThrow(/malformed/);
  });

  it("skips the one directory line Census published with a broken ID", () => {
    const broken = `20173224962W${"WSU CAMPUS".padEnd(64)}${"Sedgwick".padEnd(35)}${" ".repeat(29)}18`;
    expect(parseDirectory(broken, 2018).size).toBe(0);
    expect(() => parseDirectory(broken, 2024)).toThrow(/malformed/);
  });

  it("reads 2012-2016 item lines, with their 14-character IDs", () => {
    const items = parseUnitItems(
      [
        `24202702000000T01${"292458".padStart(12)}2015R`,
        `24202702000000E62${"165993".padStart(12)}2015R`,
      ].join("\r\n"),
      2015,
      new Set(["24202702000000"]),
    );
    expect(entryOf(items, "24202702000000").get("T01")).toEqual({ amount: 292458, flag: "R" });
    expect(entryOf(items, "24202702000000").get("E62")).toEqual({ amount: 165993, flag: "R" });
    expect(() => parseUnitItems("272053193551T01      4006852015R", 2015, new Set())).toThrow();
  });

  it("refuses a line from another survey year, and skips an ID with nothing else", () => {
    expect(() =>
      parseDirectory(pid("272053193551", "MINNEAPOLIS CITY", "43000", "1231", "23"), 2024),
    ).toThrow(/malformed/);
    expect(parseDirectory("124097248405" + " ".repeat(140), 2022).size).toBe(0);
  });

  it("reads item lines, keeps only the governments asked for, and refuses bad lines", () => {
    const text = [
      "272053193551T01      4006852024R",
      "272053193551I89       195962024I",
      "010000226085T01      1234562024R",
    ].join("\r\n");
    const items = parseUnitItems(text, 2024, new Set(["272053193551"]));
    expect([...items.keys()]).toEqual(["272053193551"]);
    expect(entryOf(items, "272053193551").get("T01")).toEqual({ amount: 400685, flag: "R" });
    expect(entryOf(items, "272053193551").get("I89")).toEqual({ amount: 19596, flag: "I" });
    expect(() => parseUnitItems("272053193551T01      40068x2024R", 2024, new Set())).toThrow();
    expect(() => parseUnitItems("272053193551T01      4006852023R", 2024, new Set())).toThrow();
    expect(() =>
      parseUnitItems(
        "272053193551T01      4006852024R\n272053193551T01      4006852024R",
        2024,
        new Set(["272053193551"]),
      ),
    ).toThrow(/twice/);
  });

  it("labels a fiscal year by the year it ends, within Census's July-June survey window", () => {
    expect(fiscalYearEnding(2024, 6)).toBe(2024);
    expect(fiscalYearEnding(2024, 4)).toBe(2024);
    expect(fiscalYearEnding(2024, 9)).toBe(2023);
    expect(fiscalYearEnding(2024, 12)).toBe(2023);
  });
});

describe("the city mapping", () => {
  it("uses the state mapping's items, which include the local-only L89", () => {
    for (const k of REVENUE_SOURCES) {
      expect(REVENUE_FIELDS[k].items).toEqual(REVENUE_MAPPING[k].items);
      expect(REVENUE_FIELDS[k].extraItems).toEqual([]);
    }
    for (const k of SPENDING_FUNCTIONS) {
      const extra = CITY_EXTRA_ITEMS[k] ?? [];
      expect(SPENDING_FIELDS[k].items).toEqual([...SPENDING_MAPPING[k].items, ...extra]);
      expect(SPENDING_FIELDS[k].extraItems).toEqual(extra);
      // Only payments to other governments (L, M), which the shared list doesn't have.
      for (const code of extra) {
        expect(code, k).toMatch(/^[LM]\d\d$/);
        expect(isGeneralExpenditureItem(code), code).toBe(true);
        expect(
          Object.values(SPENDING_MAPPING).some((m) => m.items.includes(code)),
          code,
        ).toBe(false);
      }
    }
    expect(SPENDING_FIELDS.other.items).toContain("L89");
  });

  it("puts every general item in exactly one field, matching Census's own definitions", () => {
    const fields = [...Object.values(REVENUE_FIELDS), ...Object.values(SPENDING_FIELDS)];
    for (const code of KNOWN_ITEMS) {
      const inBasis = fields.filter((f) => !f.outsideBasis && f.items.includes(code)).length;
      const general = isGeneralRevenueItem(code) || isGeneralExpenditureItem(code);
      // Every general item counts once; nothing else counts in a total.
      if (general) expect(inBasis, code).toBe(1);
      else expect(inBasis, code).toBe(0);
    }
  });

  it("classes items by Census's letter rules", () => {
    expect(isGeneralRevenueItem("T01")).toBe(true);
    expect(isGeneralRevenueItem("A80")).toBe(true);
    expect(isGeneralRevenueItem("A91")).toBe(false);
    expect(isGeneralRevenueItem("Y01")).toBe(false);
    expect(isGeneralExpenditureItem("E62")).toBe(true);
    expect(isGeneralExpenditureItem("E94")).toBe(false);
    expect(isGeneralExpenditureItem("I89")).toBe(true);
    expect(isGeneralExpenditureItem("I91")).toBe(false);
    expect(isGeneralExpenditureItem("L89")).toBe(true);
    expect(isGeneralExpenditureItem("49U")).toBe(false);
  });
});

describe("picking the cities", () => {
  const header =
    "SUMLEV,STATE,COUNTY,PLACE,COUSUB,CONCIT,PRIMGEO_FLAG,FUNCSTAT,NAME,STNAME,POPESTIMATE2024,POPESTIMATE2025";
  const row = (
    lev: string,
    st: string,
    cty: string,
    pl: string,
    con: string,
    fs: string,
    name: string,
    pop: number,
  ) => `${lev},${st},${cty},${pl},00000,${con},0,${fs},${name},X,${pop},${pop}`;

  it("ranks balances, records the consolidated city, skips DC and handles Hawaii", () => {
    const lines = [
      header,
      row(
        "162",
        "47",
        "000",
        "52006",
        "00000",
        "F",
        "Nashville-Davidson metropolitan government (balance)",
        721074,
      ),
      row(
        "170",
        "47",
        "000",
        "00000",
        "52004",
        "A",
        "Nashville-Davidson metropolitan government",
        745904,
      ),
      row(
        "172",
        "47",
        "000",
        "52006",
        "52004",
        "F",
        "Nashville-Davidson metropolitan government (balance)",
        721074,
      ),
      row("162", "47", "000", "48000", "00000", "A", "Memphis city", 609647),
      row("162", "11", "000", "50000", "00000", "N", "Washington city", 693645),
      row("162", "15", "000", "71550", "00000", "S", "Urban Honolulu CDP", 341868),
      row("050", "15", "003", "00000", "00000", "A", "Honolulu County", 988703),
      row("162", "27", "000", "43000", "00000", "A", "Minneapolis city", 430324),
    ];
    // Every other state gets one small city so the rule has a largest place everywhere.
    const others = [
      "01",
      "02",
      "04",
      "05",
      "06",
      "08",
      "09",
      "10",
      "12",
      "13",
      "16",
      "17",
      "18",
      "19",
      "20",
      "21",
      "22",
      "23",
      "24",
      "25",
      "26",
      "28",
      "29",
      "30",
      "31",
      "32",
      "33",
      "34",
      "35",
      "36",
      "37",
      "38",
      "39",
      "40",
      "41",
      "42",
      "44",
      "45",
      "46",
      "48",
      "49",
      "50",
      "51",
      "53",
      "54",
      "55",
      "56",
    ];
    for (const st of others)
      lines.push(row("162", st, "000", "10000", "00000", "A", "Small city", 1000));
    const { cities, excluded } = selectCities(parseSubEst(Buffer.from(lines.join("\n"), "latin1")));
    const nashville = cities.find((c) => c.stateId === "47" && c.name === "Nashville")!;
    expect(nashville.id).toBe("4752004");
    expect(nashville.reasons).toEqual({ population500k: true, largestInState: true });
    const memphis = cities.find((c) => c.name === "Memphis")!;
    expect(memphis.reasons).toEqual({ population500k: true, largestInState: false });
    expect(cities.find((c) => c.stateId === "15")).toMatchObject({
      id: "1517000",
      slug: "hi/honolulu",
    });
    expect(cities.find((c) => c.stateId === "27")!.slug).toBe("mn/minneapolis");
    expect(cities.some((c) => c.stateId === "11")).toBe(false);
    expect(excluded.map((e) => e.id)).toEqual(["1150000", "1571550"]);
    expect(cities).toHaveLength(51);
  });
});

describe("county-level governments", () => {
  it("lists each city once, with county FIPS codes", () => {
    const ids = COUNTY_LEVEL_GOVERNMENTS.map((g) => g.placeId);
    expect(new Set(ids).size).toBe(ids.length);
    for (const g of COUNTY_LEVEL_GOVERNMENTS) {
      for (const fips of g.counties) expect(fips.slice(0, 2)).toBe(g.placeId.slice(0, 2));
    }
  });
});

describe("dependent school systems", () => {
  const sys = (
    censusId: string,
    unitType: string,
    state: string,
    mailingCity: string,
  ): DependentSystem => ({
    censusId,
    name: `${mailingCity} SCHOOLS`,
    unitType,
    state,
    mailingCity,
    level: "03 - ELEMENTARY AND SECONDARY",
  });
  const cities = [
    { id: "2507000", name: "Boston", stateId: "25" },
    { id: "5363000", name: "Seattle", stateId: "53" },
  ];

  it("accepts the table when every listed system is in Census's list", () => {
    const list = [
      sys("120734", "2 - MUNICIPAL", "25", "BOSTON"),
      sys("106076", "2 - MUNICIPAL", "25", "CHELSEA"),
    ];
    const problems = checkSchoolTable(list, cities);
    // The table also names other cities' systems, which this small list lacks.
    expect(problems.filter((p) => p.startsWith("Boston") || p.startsWith("Seattle"))).toEqual([]);
  });

  it("flags a municipal system in one of our cities that the table leaves out", () => {
    const list = [
      sys("120734", "2 - MUNICIPAL", "25", "BOSTON"),
      sys("999999", "2 - MUNICIPAL", "53", "SEATTLE"),
    ];
    expect(checkSchoolTable(list, cities).some((p) => p.startsWith("Seattle: Census lists"))).toBe(
      true,
    );
  });
});

describe("reading a named sheet", () => {
  // A minimal workbook: stored (method 0) or deflated entries, enough for the reader.
  function zip(files: Record<string, string>): Buffer {
    const locals: Buffer[] = [];
    const centrals: Buffer[] = [];
    let offset = 0;
    for (const [name, content] of Object.entries(files)) {
      const data = Buffer.from(content);
      const packed = deflateRawSync(data);
      const nameBytes = Buffer.from(name);
      const local = Buffer.alloc(30);
      local.writeUInt32LE(0x04034b50, 0);
      local.writeUInt16LE(8, 8);
      local.writeUInt32LE(crc32(data), 14);
      local.writeUInt32LE(packed.length, 18);
      local.writeUInt32LE(data.length, 22);
      local.writeUInt16LE(nameBytes.length, 26);
      const central = Buffer.alloc(46);
      central.writeUInt32LE(0x02014b50, 0);
      central.writeUInt16LE(8, 10);
      central.writeUInt32LE(crc32(data), 16);
      central.writeUInt32LE(packed.length, 20);
      central.writeUInt32LE(data.length, 24);
      central.writeUInt16LE(nameBytes.length, 28);
      central.writeUInt32LE(offset, 42);
      locals.push(local, nameBytes, packed);
      centrals.push(central, nameBytes);
      offset += 30 + nameBytes.length + packed.length;
    }
    const dir = Buffer.concat(centrals);
    const end = Buffer.alloc(22);
    end.writeUInt32LE(0x06054b50, 0);
    end.writeUInt16LE(Object.keys(files).length, 8);
    end.writeUInt16LE(Object.keys(files).length, 10);
    end.writeUInt32LE(dir.length, 12);
    end.writeUInt32LE(offset, 16);
    return Buffer.concat([...locals, dir, end]);
  }

  it("finds the sheet by name and keys rows by the header", () => {
    const bytes = zip({
      "xl/workbook.xml":
        '<workbook><sheets><sheet name="General" sheetId="1" r:id="rId1"/><sheet name="DEP School Dist" sheetId="2" r:id="rId2"/></sheets></workbook>',
      "xl/_rels/workbook.xml.rels":
        '<Relationships><Relationship Id="rId1" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Target="worksheets/sheet2.xml"/></Relationships>',
      "xl/sharedStrings.xml":
        "<sst><si><t>CENSUS_ID_PID6</t></si><si><t>UNIT_NAME</t></si><si><t>BOSTON CITY SCH &amp; CO</t></si></sst>",
      "xl/worksheets/sheet1.xml":
        '<worksheet><sheetData><row r="1"><c r="A1"><v>1</v></c></row></sheetData></worksheet>',
      "xl/worksheets/sheet2.xml":
        '<worksheet><sheetData><row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c></row><row r="2"><c r="A2"><v>120734</v></c><c r="B2" t="s"><v>2</v></c></row></sheetData></worksheet>',
    });
    expect(readSheetRecords(bytes, "DEP School Dist")).toEqual([
      { CENSUS_ID_PID6: "120734", UNIT_NAME: "BOSTON CITY SCH & CO" },
    ]);
    expect(() => readSheetRecords(bytes, "Missing")).toThrow(/no sheet/);
  });
});

describe("names", () => {
  it("reads Census capitals and joins lists", () => {
    expect(titleCase("BOSTON CITY SCH")).toBe("Boston City Schools");
    expect(titleCase("FASHION INST OF TECHNOLOGY")).toBe("Fashion Institute of Technology");
    expect(listOf(["A"])).toBe("A");
    expect(listOf(["A", "B", "C"])).toBe("A, B and C");
  });
});
