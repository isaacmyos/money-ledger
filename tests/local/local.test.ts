// The local-government layer (schema/local.ts, pipeline/local/): the schema's own rules, the
// pieces of the pipeline on small inputs (item mapping, the ID crosswalk, the reconciliation
// checks), and Minnesota's file: its coverage, every check passing against Census's published
// totals, and figures re-summed by hand from the raw Census files where they are cached.
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  F,
  FINANCE_ROW_LENGTH,
  functionsAt,
  LOCAL_REVENUE_KEYS,
  LOCAL_SPENDING_KEYS,
  LOCAL_TYPES,
  RECONCILE_TOLERANCE,
  S,
  T,
  validateLocalFile,
  type LocalFile,
} from "../../schema/local.ts";
import { directoryFileFor, parseDirectory, parseUnitItems } from "../../pipeline/cities/units.ts";
import { isGeneralExpenditureItem } from "../../pipeline/cities/mapping.ts";
import { findEntry, readZip } from "../../pipeline/lib/zip.ts";
import { Crosswalk, displayName } from "../../pipeline/local/identity.ts";
import { employeeCheck, netMeasures, yearChecks } from "../../pipeline/local/reconcile.ts";
import { financeRow } from "../../pipeline/local/rows.ts";
import { parseF33 } from "../../pipeline/local/f33.ts";
import { localGaps } from "../../pipeline/local/gaps.ts";
import { hasRaw } from "../support/raw.ts";
import { entryOf, firstOf } from "../../shared/must.ts";
import { validateGapsFile } from "../../schema/gaps.ts";
import { validateSources } from "../../schema/validate.ts";
import { readValidated } from "../../shared/read-json.ts";

const ROOT = join(import.meta.dirname, "..", "..");
const raw = readFileSync(join(ROOT, "data", "local", "27.json"), "utf8");
const mn: LocalFile = validateLocalFile(JSON.parse(raw), "data/local/27.json");
const item = (amount: number, flag = "R") => ({ amount, flag });

describe("finance rows", () => {
  it("put every general item in exactly one source or function, and debt apart", () => {
    const { row, unmapped } = financeRow(
      2022,
      1000,
      new Map([
        ["T01", item(500)], // property tax
        ["C21", item(200)], // state aid
        ["D11", item(30, "I")], // from another school district: local aid, by its letter
        ["E62", item(400)], // police
        ["L12", item(10)], // a school district's payment to the state: K-12, by its function code
        ["M89", item(5)], // general support to other local governments: other
        ["44T", item(900)], // long-term debt
        ["A91", item(50)], // water utility revenue: outside general revenue
      ]),
    );
    expect(unmapped).toEqual([]);
    expect(row).toHaveLength(FINANCE_ROW_LENGTH);
    expect(row[F.revenue]).toBe(730);
    expect(row[F.spending]).toBe(415);
    expect(row[F.debt]).toBe(900);
    expect(row[F.fromLocal]).toBe(30);
    expect(row[F.toLocal]).toBe(5);
    const src = (k: string) => row[F.sources + LOCAL_REVENUE_KEYS.indexOf(k as never)];
    const fn = (k: string) => row[functionsAt + LOCAL_SPENDING_KEYS.indexOf(k as never)];
    expect(src("property_tax")).toBe(500);
    expect(src("local_aid")).toBe(30);
    expect(fn("k12_education")).toBe(10);
    expect(fn("other")).toBe(5);
    // 30 of 1,145 general dollars estimated.
    expect(row[F.estimated]).toBe(3);
  });

  it("name an item no field holds instead of dropping it", () => {
    expect(financeRow(2022, 0, new Map([["J99", item(1)]])).unmapped).toEqual(["J99"]);
  });
});

describe("following a government across Census's two ID schemes", () => {
  const xw = new Crosswalk([
    { id: "272053193551", name: "Minneapolis City", countyName: "Hennepin" },
    { id: "273001100001", name: "Alpha Township", countyName: "Aitkin" },
    { id: "273002100002", name: "Alpha Township", countyName: "Anoka" },
  ]);
  it("uses ASPEP's pairs of IDs, for whole governments only", () => {
    xw.learn("24205306100000", "27", "193551");
    xw.learn("24205306100100", "27", "999999");
    expect(xw.resolve("24205306100000", "27", "x", "y")).toBe("272053193551");
  });
  it("falls back to a unique name in the same county and type", () => {
    expect(xw.resolve("24300100100000", "27", "Alpha Township", "Aitkin")).toBe("273001100001");
    expect(xw.resolve("24300100100000", "27", "Alpha Township", "Benton")).toBeUndefined();
  });
  it("spells out Census's abbreviations", () => {
    expect(displayName("AITKIN IND SCH DIST 1")).toBe("Aitkin Independent School District 1");
    expect(displayName("MCGREGOR  ISD 4")).toBe("McGregor ISD 4");
  });
});

describe("the F-33 reader", () => {
  it("reads both ID schemes and tab-separated years", () => {
    const old = parseF33(
      `IDCENSUS\tNAME\tNCESID\t${["ENROLL", "TOTALREV", "TFEDREV", "TSTREV", "TLOCREV", "TOTALEXP", "TCURSPND", "TSALWAGE", "TEMPBENE", "TCAPOUT", "DEBTOUT", "PPCSTOT"].join("\t")}\n24500100100000\tAITKIN\t2700001\t1000\t20\t2\t12\t6\t19\t15\t9\t3\t1\t5\t15000\n`,
      2019,
    );
    expect(old[0]).toMatchObject({ state: "27", unitType: "5", gid: "24500100100000" });
    expect(firstOf(old).row[S.enrollment]).toBe(1000);
    expect(firstOf(old).row[S.perPupil]).toBe(15000);
    const cols = [
      "ENROLL",
      "TOTALREV",
      "TFEDREV",
      "TSTREV",
      "TLOCREV",
      "TOTALEXP",
      "TCURSPND",
      "TSALWAGE",
      "TEMPBENE",
      "TCAPOUT",
      "DEBTOUT",
      "PPCSTOT",
    ];
    const modern = parseF33(
      `"STATE","PID6","UNIT_TYPE","FIPST","NAME","NCESID",${cols.map((c) => `"${c}"`).join(",")}\n"27","202038","5","27","AITKIN","2700001",${cols.map(() => "1").join(",")}\n`,
      2024,
    );
    expect(modern[0]).toMatchObject({ state: "27", pid6: "202038", ncesId: "2700001" });
  });
});

describe("the reconciliation checks", () => {
  const totals = {
    year: 2022,
    complete: true,
    byType: Object.fromEntries(
      LOCAL_TYPES.map((t) => [t, t === "county" ? [1, 110, 100, 50, 10, 0] : [0, 0, 0, 0, 0, 0]]),
    ) as LocalFile["totals"][number]["byType"],
    published: { revenue: 100, spending: 100, debt: 50 },
  };
  const level = (rev: number) =>
    new Map([
      ["T01", rev],
      ["E62", 100],
      ["44T", 50],
    ]);
  it("pass when the units, net of transfers between them, equal Census's totals", () => {
    const checks = yearChecks(
      totals,
      new Map([
        ["3", level(100)],
        ["5", level(100)],
      ]),
    );
    expect(checks.every((c) => c.ok)).toBe(true);
    expect(checks.filter((c) => c.kind === "local_total")).toHaveLength(3);
  });
  it(`fail past ${RECONCILE_TOLERANCE * 100}%`, () => {
    const checks = yearChecks(
      totals,
      new Map([
        ["3", level(110)],
        ["5", level(100)],
      ]),
    );
    expect(checks.find((c) => c.what === "all revenue")?.ok).toBe(false);
  });
  it("record a sample year's coverage, and refuse one past Census's estimate", () => {
    const sample = { ...totals, complete: false };
    const ok = yearChecks(sample, new Map([["3", new Map([["E62", 200]])]]));
    expect(ok).toEqual([expect.objectContaining({ kind: "coverage", ratio: 0.5, ok: true })]);
    const over = yearChecks(sample, new Map([["3", new Map([["E62", 50]])]]));
    expect(over[0]?.ok).toBe(false);
  });
  it("compare employees within 2%", () => {
    expect(employeeCheck(2022, 99, 100).ok).toBe(true);
    expect(employeeCheck(2022, 90, 100).ok).toBe(false);
  });
});

describe("the schema", () => {
  /** A copy of the committed file to break, checked first so only the break can fail it. */
  const fresh = () => validateLocalFile(JSON.parse(raw));
  it("refuses a row whose parts don't add up, a failed check, and an ISO date in a note", () => {
    const bad = fresh();
    firstOf(firstOf(bad.units).f)[F.revenue]! += 1;
    expect(() => validateLocalFile(bad)).toThrow(/sources sum/);
    const failed = fresh();
    firstOf(failed.checks).ok = false;
    expect(() => validateLocalFile(failed)).toThrow(/failed/);
    const iso = fresh();
    iso.notes.push("Retrieved 2026-12-16.");
    expect(() => validateLocalFile(iso)).toThrow(/dates in words/);
  });
  it("refuses totals that aren't the units' own sums", () => {
    const bad = fresh();
    firstOf(bad.totals).byType.county[T.spending]! += 1;
    expect(() => validateLocalFile(bad)).toThrow(/units' sums/);
  });
});

describe("Minnesota", () => {
  const count = (type: string, year: number) =>
    mn.units.filter((u) => u.type === type && u.f.some((r) => r[0] === year)).length;

  it("lists every government in 2012, 2017 and 2022, and a sample between", () => {
    expect(mn.financeYears).toEqual([
      2012, 2013, 2014, 2015, 2016, 2017, 2018, 2019, 2020, 2021, 2022, 2023, 2024,
    ]);
    expect(mn.censusYears).toEqual([2012, 2017, 2022]);
    expect(mn.schoolYears.at(-1)).toBe(2024);
    expect(mn.employeeYears).toEqual(Array.from({ length: 14 }, (_, i) => 2012 + i));
    expect(count("county", 2022)).toBe(87);
    expect(count("municipality", 2022)).toBe(854);
    expect(count("township", 2022)).toBe(1778);
    expect(count("special_district", 2022)).toBe(559);
    expect(count("school_district", 2022)).toBe(389);
    // Sample years still hold every school district (F-33 is a census of school systems).
    expect(count("school_district", 2024)).toBeGreaterThan(380);
  });

  it("matches Census's published local totals, kind by kind, in every complete year", () => {
    for (const y of mn.censusYears) {
      const checks = mn.checks.filter((c) => c.year === y && c.kind !== "employees");
      expect(checks.filter((c) => c.kind === "local_total")).toHaveLength(3);
      expect(checks.filter((c) => c.kind === "type_total")).toHaveLength(15);
      for (const c of checks) expect(Math.abs(c.ratio - 1), `${y} ${c.what}`).toBeLessThan(0.0025);
    }
    for (const y of mn.financeYears.filter((x) => !mn.censusYears.includes(x))) {
      const c = mn.checks.find((x) => x.year === y && x.kind === "coverage")!;
      expect(c.ratio).toBeGreaterThan(0.85);
      expect(c.ratio).toBeLessThanOrEqual(1);
    }
    expect(mn.checks.filter((c) => c.kind === "employees").map((c) => c.year)).toEqual([
      2012, 2017, 2022,
    ]);
  });

  it("links Minneapolis to its own page and names special districts' functions", () => {
    expect(mn.units.find((u) => u.placeId === "2743000")?.name).toBe("Minneapolis City");
    const special = mn.units.filter((u) => u.type === "special_district");
    expect(special.filter((u) => u.function !== undefined).length / special.length).toBeGreaterThan(
      0.8,
    );
  });

  it("matches the Minnesota site's 328 school districts for fiscal 2024 (Census F-33)", () => {
    // Anoka-Hennepin (ISD 11), as the original site lists it: 38,631 students, $16,135 per student.
    const ah = mn.units.find((u) => u.ncesId === "2703180")!;
    const r = ah.s.find((x) => x[S.year] === 2024)!;
    expect(r[S.enrollment]).toBe(38631);
    expect(r[S.perPupil]).toBe(16135);
  });

  it("cites only sources the site has", () => {
    const ids = new Set(
      readdirSync(join(ROOT, "data", "sources"), { recursive: true, encoding: "utf8" })
        .filter((n) => n.endsWith(".json"))
        .flatMap((n) =>
          readValidated(join(ROOT, "data", "sources", n), validateSources).map((s) => s.id),
        ),
    );
    for (const id of mn.sourceIds) expect(ids.has(id), id).toBe(true);
  });

  const zip = join(ROOT, "data", "raw", "cities", "2022_Individual_Unit_File.zip");
  it.runIf(hasRaw(zip))(
    "holds Hennepin County's 2022 spending as summed by hand from Census's file",
    () => {
      const entries = readZip(readFileSync(zip));
      const dir = parseDirectory(
        findEntry(entries, directoryFileFor(2022)).read().toString("latin1"),
        2022,
      );
      const id = [...dir.values()].find((g) => g.name === "HENNEPIN COUNTY")!.id;
      const items = entryOf(
        parseUnitItems(
          findEntry(entries, /^2022FinEstDAT.*\.txt$/)
            .read()
            .toString("latin1"),
          2022,
          new Set([id]),
        ),
        id,
      );
      let spending = 0;
      for (const [code, x] of items) if (isGeneralExpenditureItem(code)) spending += x.amount;
      const ours = mn.units.find((u) => u.id === id)!.f.find((r) => r[0] === 2022)!;
      expect(ours[F.spending]).toBe(spending);
      expect(netMeasures(new Map([...items].map(([c, x]) => [c, x.amount]))).debt).toBe(
        ours[F.debt],
      );
    },
    60_000,
  );
});

describe("states held back", () => {
  it("each have a reader's reason in data/gaps.json and no local file", () => {
    const gaps = readValidated(join(ROOT, "data", "gaps.json"), validateGapsFile).gaps.filter(
      (g) => g.dataset === "local",
    );
    expect(gaps).toMatchObject(localGaps());
    for (const g of gaps)
      expect(existsSync(join(ROOT, "data", "local", `${g.placeId}.json`))).toBe(false);
  });
});
