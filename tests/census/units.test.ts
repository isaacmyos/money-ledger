import { deflateRawSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { buildRecord, failedChecks, type YearData } from "../../pipeline/census/build.ts";
import { checkRecordInvariants } from "../../pipeline/census/invariants.ts";
import { mappingTable, REVENUE_MAPPING, SPENDING_MAPPING } from "../../pipeline/census/mapping.ts";
import { validateMapping } from "../../schema/mappings.ts";
import { fipsFromCensusAlphaCode, STATES } from "../../pipeline/census/states.ts";
import { parseStateType, type ItemTable } from "../../pipeline/census/statetype.ts";
import { parseGs00, type PublishedTable } from "../../pipeline/census/summary.ts";
import { CENSUS_YEARS } from "../../pipeline/census/years.ts";
import { csvRecords, parseCsv } from "../../pipeline/lib/csv.ts";
import { parseThousands, thousandsToDollars } from "../../pipeline/lib/money.ts";
import { parseVintageStateTotals } from "../../pipeline/lib/population.ts";
import { findEntry, readZip } from "../../pipeline/lib/zip.ts";

describe("thousands to dollars", () => {
  it("multiplies by exactly 1,000", () => {
    expect(thousandsToDollars(1)).toBe(1000);
    expect(thousandsToDollars(62986324)).toBe(62_986_324_000);
    expect(thousandsToDollars(0)).toBe(0);
    expect(thousandsToDollars(-3)).toBe(-3000);
  });

  it("refuses fractions and unsafe magnitudes", () => {
    expect(() => thousandsToDollars(1.5)).toThrow();
    expect(() => thousandsToDollars(Number.MAX_SAFE_INTEGER)).toThrow();
  });

  it("parses Census amount cells as whole thousands", () => {
    expect(parseThousands("4279403447")).toBe(4279403447);
    expect(parseThousands(" 12,345 ")).toBe(12345);
    expect(parseThousands("15.0")).toBe(15);
    expect(parseThousands("X")).toBeNull();
    expect(parseThousands("")).toBeNull();
    expect(parseThousands("0.39")).toBeNull();
  });
});

describe("states", () => {
  it("lists 50 states and DC with unique postal slugs", () => {
    expect(STATES).toHaveLength(51);
    expect(new Set(STATES.map((s) => s.postal)).size).toBe(51);
  });

  it("is in alphabetical order, which is what Census's pre-2017 state codes number", () => {
    const names = STATES.map((s) => s.name);
    expect([...names].sort((a, b) => a.localeCompare(b))).toEqual(names);
    expect(fipsFromCensusAlphaCode("01")).toBe("01"); // Alabama
    expect(fipsFromCensusAlphaCode("09")).toBe("11"); // District of Columbia
    expect(fipsFromCensusAlphaCode("24")).toBe("27"); // Minnesota
    expect(fipsFromCensusAlphaCode("51")).toBe("56"); // Wyoming
    expect(fipsFromCensusAlphaCode("52")).toBeUndefined();
  });

  it("has the four fiscal-year exceptions and DC's October year", () => {
    const fy = (postal: string) => STATES.find((s) => s.postal === postal)!.fiscalYear;
    expect(fy("NY")).toEqual({ startMonth: 4, endMonth: 3 });
    expect(fy("TX")).toEqual({ startMonth: 9, endMonth: 8 });
    expect(fy("AL")).toEqual({ startMonth: 10, endMonth: 9 });
    expect(fy("MI")).toEqual({ startMonth: 10, endMonth: 9 });
    expect(fy("DC")).toEqual({ startMonth: 10, endMonth: 9 });
    const julyJune = STATES.filter(
      (s) => s.fiscalYear.startMonth === 7 && s.fiscalYear.endMonth === 6,
    );
    expect(julyJune).toHaveLength(46);
  });
});

describe("year configuration", () => {
  it("covers 2012 through 2024 with alphabetical state codes before 2017", () => {
    expect(CENSUS_YEARS.map((y) => y.year)).toEqual([
      2012, 2013, 2014, 2015, 2016, 2017, 2018, 2019, 2020, 2021, 2022, 2023, 2024,
    ]);
    for (const y of CENSUS_YEARS)
      expect(y.stateCodes).toBe(y.year <= 2016 ? "census_alpha" : "fips");
  });
});

describe("statetypepu parser", () => {
  const line = (code: string, item: string, amount: number, cv: string, yy: string) =>
    `${code} ${item} ${String(amount).padStart(12)}  ${cv.padStart(10)} ${yy}`;

  it("reads fixed-width rows, including a blank CV", () => {
    const text = [
      line("271", "T01", 11834614, "0.39", "24"),
      line("272", "T40", 13274070, "", "24"),
    ].join("\r\n");
    const table = parseStateType(text, 2024, "fips");
    expect(table.get("27|1")?.get("T01")).toBe(11834614);
    expect(table.get("27|2")?.get("T40")).toBe(13274070);
  });

  it("translates alphabetical codes and rejects the wrong survey year", () => {
    const table = parseStateType(line("242", "T40", 5, "0.00", "15"), 2015, "census_alpha");
    expect(table.get("27|2")?.get("T40")).toBe(5);
    expect(() =>
      parseStateType(line("242", "T40", 5, "0.00", "14"), 2015, "census_alpha"),
    ).toThrow();
  });
});

describe("GS00 parser", () => {
  it("keeps state and state-and-local rows for the asked year", () => {
    const header =
      "#YEAR|GEOTYPE|ST|GEO_ID|GEO_LABEL|GEO_ID_F|AGG_DESC|AGG_DESC_LABEL|GOVTYPE|GOVTYPE_LABEL|AMOUNT|AMOUNT_F|AMOUNT_CV|AMOUNT_CV_F";
    const row = (y: number, type: string, amount: string) =>
      `${y}|02|27|0400000US27|Minnesota||LF0002|General revenue|${type}|x|${amount}||0|`;
    const t = parseGs00(
      [
        header,
        row(2024, "001", "100"),
        row(2024, "002", "60"),
        row(2024, "003", "50"),
        row(2023, "001", "9"),
      ].join("\n"),
      2024,
    );
    expect(t.lines.get("27|state_and_local")?.get("LF0002")).toBe(100);
    expect(t.lines.get("27|state_government")?.get("LF0002")).toBe(60);
    expect(t.lines.size).toBe(2);
  });
});

describe("csv and population", () => {
  it("handles quotes, doubled quotes and CRLF", () => {
    expect(parseCsv('a,"b,c","d""e"\r\n1,2,3\r\n')).toEqual([
      ["a", "b,c", 'd"e'],
      ["1", "2", "3"],
    ]);
  });

  it("keeps only state rows from a vintage totals file", () => {
    const csv =
      "SUMLEV,STATE,NAME,POPESTIMATE2024\n010,00,United States,340\n040,27,Minnesota,5797405\n";
    expect(csvRecords(csv)).toHaveLength(2);
    expect(parseVintageStateTotals(csv).get("27")?.get(2024)).toBe(5797405);
    expect(parseVintageStateTotals(csv).has("00")).toBe(false);
  });
});

/** A minimal zip writer for tests: one stored and one deflated entry. */
function makeZip(files: Record<string, string>): Buffer {
  const locals: Buffer[] = [];
  const centrals: Buffer[] = [];
  let offset = 0;
  Object.entries(files).forEach(([name, text], i) => {
    const raw = Buffer.from(text);
    const method = i % 2 === 0 ? 0 : 8;
    const data = method === 0 ? raw : deflateRawSync(raw);
    const nameBuf = Buffer.from(name);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(method, 8);
    local.writeUInt32LE(data.length, 18);
    local.writeUInt32LE(raw.length, 22);
    local.writeUInt16LE(nameBuf.length, 26);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(method, 10);
    central.writeUInt32LE(data.length, 20);
    central.writeUInt32LE(raw.length, 24);
    central.writeUInt16LE(nameBuf.length, 28);
    central.writeUInt32LE(offset, 42);
    locals.push(local, nameBuf, data);
    centrals.push(central, nameBuf);
    offset += 30 + nameBuf.length + data.length;
  });
  const cd = Buffer.concat(centrals);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(Object.keys(files).length, 8);
  end.writeUInt16LE(Object.keys(files).length, 10);
  end.writeUInt32LE(cd.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, cd, end]);
}

describe("zip reader", () => {
  it("reads stored and deflated entries by base name", () => {
    const zip = makeZip({
      "dir/24statetypepu.txt": "stored",
      "dir/other.txt": "deflated".repeat(50),
    });
    const entries = readZip(zip);
    expect(
      findEntry(entries, /^24statetypepu\.txt$/)
        .read()
        .toString(),
    ).toBe("stored");
    expect(
      findEntry(entries, /^other/)
        .read()
        .toString(),
    ).toBe("deflated".repeat(50));
    expect(() => findEntry(entries, /nothing/)).toThrow();
  });

  it("rejects something that is not a zip", () => {
    expect(() => readZip(Buffer.from("not a zip file at all, just text"))).toThrow();
  });
});

describe("record builder", () => {
  const year = CENSUS_YEARS.find((y) => y.year === 2024)!;
  function data(
    items: Record<string, number>,
    lines: Record<string, number>,
    fips = "27",
  ): YearData {
    const table: ItemTable = new Map([[`${fips}|2`, new Map(Object.entries(items))]]);
    const published: PublishedTable = {
      sourcePart: new Map([[fips, "US-WY"]]),
      lines: new Map([[`${fips}|state_government`, new Map(Object.entries(lines))]]),
    };
    return {
      year,
      items: table,
      published,
      unitsSourceId: "units",
      summarySourceId: () => "summary",
      populationSourceId: "pop",
      otherRelease: null,
    };
  }

  it("converts to dollars, keeps real zeros, and puts rounding in the remainder", () => {
    // Taxes 100 + 50, federal aid 30; published general revenue 181 (1 of rounding).
    const d = data(
      { T01: 100, T40: 50, B21: 30, E12: 70, M12: 20, I89: 10, A91: 999, Y01: 999 },
      { LF0002: 181, LF0092: 20, LF0103: 80, LF0231: 0 },
    );
    const { record, checks } = buildRecord(d, "27", "state_government");
    expect(record.revenue.total).toEqual({ kind: "value", amount: 181_000 });
    expect(record.revenue.bySource.property_tax).toEqual({ kind: "value", amount: 100_000 });
    expect(record.revenue.bySource.corporate_income_tax).toEqual({ kind: "value", amount: 0 });
    expect(record.revenue.bySource.other_revenue).toEqual({ kind: "value", amount: 1000 });
    expect(record.revenue.bySource.utility_revenue).toEqual({ kind: "outside_basis" });
    expect(record.revenue.bySource.insurance_trust_revenue).toEqual({ kind: "outside_basis" });
    expect(record.revenue.bySource.state_aid).toEqual({ kind: "outside_basis" });
    expect(record.spending.byFunction.utilities).toEqual({ kind: "outside_basis" });
    expect(record.receipts["revenue.bySource.property_tax"]).toMatchObject({
      items: [],
      mapping: "census-general",
    });
    expect(record.receipts["revenue.bySource.corporate_income_tax"]!.note).toMatch(/none/);
    expect(record.receipts.population).toBeDefined();
    expect(record.spending.total).toEqual({ kind: "value", amount: 100_000 });
    expect(record.spending.byFunction.k12_education).toEqual({ kind: "value", amount: 90_000 });
    expect(record.spending.byFunction.fire).toEqual({ kind: "not_applicable" });
    expect(record.debtOutstanding).toEqual({ kind: "value", amount: 0 });
    expect(checkRecordInvariants(record)).toEqual([]);
    const totals = checks.filter((c) =>
      ["General revenue", "General expenditure"].includes(c.label),
    );
    expect(totals).toHaveLength(2);
    expect(failedChecks(totals)).toEqual([]);
  });

  it("flags a gap larger than rounding", () => {
    const d = data({ T01: 100 }, { LF0002: 200, LF0092: 0, LF0103: 0, LF0231: 0 });
    const { checks } = buildRecord(d, "27", "state_government");
    expect(failedChecks(checks).map((c) => c.label)).toContain("General revenue");
  });

  it("marks a state with no Census figures not_reported, never 0", () => {
    const d = data({ T01: 1 }, { LF0002: 1 }, "27");
    const { record } = buildRecord(d, "39", "state_government");
    expect(record.revenue.total).toEqual({ kind: "not_reported" });
    expect(record.spending.byFunction.police).toEqual({ kind: "not_reported" });
    expect(record.debtOutstanding).toEqual({ kind: "not_reported" });
  });

  it("marks DC's state government not applicable", () => {
    const { record } = buildRecord(data({}, {}, "11"), "11", "state_government");
    expect(record.revenue.total).toEqual({ kind: "not_applicable" });
    expect(record.notes.join(" ")).toMatch(/no separate state government/);
    expect(record.receipts.population).toBeDefined();
  });

  it("stops on an item code the mapping does not know", () => {
    const d = data({ T01: 1, Q99: 5 }, { LF0002: 1 });
    expect(() => buildRecord(d, "27", "state_government")).toThrow(/Q99/);
  });
});

describe("mapping", () => {
  it("writes a table that validates, with an entry and note per field", () => {
    const table = validateMapping(mappingTable());
    expect(table["revenue.bySource.property_tax"]).toEqual({ items: ["T01"] });
    expect(table["revenue.bySource.sales_tax"]!.note).toMatch(/General sales/);
    expect(() => validateMapping({ "revenue.bySource.x": { items: [] } })).toThrow();
  });

  it("lists every item code in exactly one field", () => {
    const all = [...Object.values(REVENUE_MAPPING), ...Object.values(SPENDING_MAPPING)].flatMap(
      (m) => m.items,
    );
    const duplicates = all.filter((code, i) => all.indexOf(code) !== i);
    expect(duplicates).toEqual([]);
  });
});
