// Utah's payroll file (data/payroll/49.json): it validates, every reconciliation check holds, the
// latest year's headline figures equal sums done by hand from the cached lines, it reconciles with
// Census's survey in the documented band, names never reach the cache, and it holds aggregates
// only.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { UT_COLUMNS, UT_PAY_TYPES } from "../../pipeline/payroll/ut/config.ts";
import { withoutNames, WITHHELD_NAMES } from "../../pipeline/payroll/ut/fetch.ts";
import { jsonArrayObjects, KEY_COLUMNS } from "../../pipeline/payroll/lib/transparent-utah.ts";
import { utCents } from "../../pipeline/payroll/ut/read.ts";
import {
  MIN_GROUP,
  SALARY_BINS,
  TENURE_BINS,
  validatePayrollFile,
  type PayrollFile,
} from "../../schema/payroll.ts";
import { validateSources } from "../../schema/validate.ts";
import { hasRaw } from "../support/raw.ts";
import { firstOf, itemAt, lastOf, must } from "../../shared/must.ts";

const ROOT = join(import.meta.dirname, "..", "..");
const raw = readFileSync(join(ROOT, "data", "payroll", "49.json"), "utf8");
const file: PayrollFile = validatePayrollFile(JSON.parse(raw), "data/payroll/49.json");
const YEARS = Array.from({ length: 11 }, (_, i) => 2015 + i);
const CSV_2025 = join(ROOT, "data", "raw", "payroll", "ut", "state-of-utah-2025.csv");

async function* from(...chunks: string[]): AsyncGenerator<string> {
  for (const c of chunks) yield c;
}
async function drain(gen: AsyncGenerator): Promise<number> {
  let n = 0;
  for await (const _ of gen) n++;
  return n;
}
async function collect(gen: AsyncGenerator<string>): Promise<string> {
  let s = "";
  for await (const x of gen) s += x;
  return s;
}

/** A pay line as the State's JSON writes it, with the given name, title and amount. */
const line = (name: string, title: string, amount: number, cat3 = "Leave Paid") =>
  JSON.stringify({
    entity_name: "State of Utah",
    fiscal_year: 2025,
    fund1: "General Fund",
    fund2: "(GF) General Fund Unrestricted",
    fund3: "",
    fund4: "",
    org1: "Dept of Commerce",
    org2: "CRC General Regulation Administration",
    org3: "CRC Occupational & Professional Licensing",
    org4: "",
    cat1: "Personnel Services",
    cat2: "Employees Wages",
    cat3,
    cat4: "",
    description: cat3,
    employee_name: name,
    title,
    net_amount: amount,
  });

describe("Utah payroll", () => {
  it("covers fiscal 2015 to 2025 (July to June) on the shared bins, counting the whole year", () => {
    expect(file.years.map((y) => y.year)).toEqual(YEARS);
    expect(file.yearBasis).toEqual({ kind: "fiscal", startMonth: 7 });
    expect(file.kind).toBe("state");
    expect(file.bins).toEqual({ salary: [...SALARY_BINS], tenure: [...TENURE_BINS] });
    expect(file.latest.year).toBe(2025);
    for (const y of file.years) {
      expect(y.headcountDate).toBe(`${y.year}-06-30`);
      expect(y.periodStart).toBe(`${y.year - 1}-07-01`);
    }
  });

  it("declares what the file doesn't publish: rates, hire dates, a schedule, appointments", () => {
    expect(file.fields).toEqual({
      payRates: false,
      hireDates: false,
      schedule: { kind: "none" },
      temporary: false,
      wages: true,
      payTypes: true,
      headcount: { kind: "year" },
    });
    for (const y of file.years) {
      expect(y.fullTimeSalary).toBeNull();
      expect(y.temporary).toBe(0);
      expect(y.wages.overtime).toBeGreaterThan(0);
      expect(y.wages.other).toBeGreaterThan(0);
    }
    expect(file.latest.place.averageTenure).toBeNull();
    expect(file.definitions.headcount).toContain("at any time in the fiscal year");
  });

  it("passes every check: wage split, the file's own lines, departments add up", () => {
    expect(file.reconciliation.filter((r) => r.status === "fail")).toEqual([]);
    for (const check of ["wage_split", "source_total", "tree_sum"] as const) {
      const years = file.reconciliation.filter((r) => r.check === check).map((r) => r.year);
      expect(years, check).toEqual(YEARS);
    }
  });

  it("has the fiscal 2025 headline figures", () => {
    const y = lastOf(file.years);
    expect(y.headcount).toBe(29_383);
    expect(y.peoplePaid).toBe(30_024);
    expect(y.wages).toEqual({
      total: 1_827_789_533,
      regular: 1_739_810_384,
      overtime: 36_384_732,
      other: 51_594_417,
    });
    expect(y.medianWagesPaid).toBe(56_576);
    const L = file.latest;
    expect(L.agencies.length).toBe(39);
    expect(firstOf(L.agencies).name).toBe("Dept of Health and Human Services");
    expect(firstOf(L.agencies).n).toBe(6_955);
    // The State's benefit and leave pools pay no one regular pay.
    expect(L.agencies.map((a) => a.name)).not.toContain("Termination Pools");
  });

  it.runIf(hasRaw(CSV_2025))(
    "recounts fiscal 2025 from the cached lines",
    () => {
      const lines = readFileSync(CSV_2025, "utf8").trim().split("\n");
      expect(lines[0]).toBe([...KEY_COLUMNS, ...UT_COLUMNS].join(","));
      // Every cell of these files is quote-free except text with commas; split on commas outside
      // quotes.
      const cellsOf = (l: string) =>
        (l.match(/("([^"]|"")*"|[^,]*)(,|$)/g) ?? [])
          .map((c) => c.replace(/,$/, ""))
          .map((c) => (c.startsWith('"') ? c.slice(1, -1).replace(/""/g, '"') : c));
      const header = firstOf(lines).split(",");
      const at = (k: string) => header.indexOf(k);
      const regular = new Map<string, number>();
      const paid = new Map<string, number>();
      const by = { regular: 0, overtime: 0, other: 0 };
      for (const l of lines.slice(1)) {
        const c = cellsOf(l);
        const kind = UT_PAY_TYPES[itemAt(c, at("cat3"))];
        expect(kind, c[at("cat3")]).not.toBeUndefined();
        if (kind === null || kind === undefined) continue;
        const cents = utCents(itemAt(c, at("net_amount")), l);
        by[kind] += cents;
        const p = itemAt(c, at("person"));
        paid.set(p, (paid.get(p) ?? 0) + cents);
        if (kind === "regular") regular.set(p, (regular.get(p) ?? 0) + cents);
      }
      const y = lastOf(file.years);
      expect(lines.length - 1).toBe(232_321);
      expect(Math.round(by.regular / 100)).toBe(y.wages.regular);
      expect(Math.round(by.overtime / 100)).toBe(y.wages.overtime);
      expect(Math.round(by.other / 100)).toBe(y.wages.other);
      expect([...regular.values()].filter((v) => v > 0).length).toBe(y.headcount);
      expect([...paid.values()].filter((v) => v > 0).length).toBe(y.peoplePaid);
    },
    60_000,
  );

  it("drops names as the file streams in, keeping a person key", async () => {
    const json = `[${[
      line("DOE, JANE", "Office Specialist I", 100.5),
      line("doe,  jane", "Office Specialist II", 200),
      line("SMITH, JOHN", "Investigator, POST", -3.25),
      line("REDACTED", "Special Agent I", 50),
      line("NOT PROVIDED", "Special Agent I", 60),
      line("REDACTED", "Special Agent II", 70),
    ].join(", ")}]`;
    // Split mid-string, mid-escape and between objects to exercise the stream.
    const cut = [0, 17, 400, 401, 900, json.length];
    const chunks = cut.slice(1).map((end, i) => json.slice(cut[i], end));
    const out = await collect(withoutNames(from(...chunks)));
    const rows = out.trim().split("\n");
    expect(rows[0]).toBe([...KEY_COLUMNS, ...UT_COLUMNS].join(","));
    const keys = rows.slice(1).map((r) => r.split(",").slice(0, 3).join(","));
    // Jane's two lines share a key; the withheld names are tied by unit and title, across both
    // placeholders.
    expect(keys).toEqual(["1,1,0", "2,1,0", "3,3,0", "4,4,1", "5,4,1", "6,6,1"]);
    expect(rows.slice(1).join("\n")).not.toMatch(/DOE|JANE|SMITH|JOHN|REDACTED|NOT PROVIDED/i);
    expect(out).toContain('"Investigator, POST",-3.25');
    expect(WITHHELD_NAMES).toEqual(["NOT PROVIDED", "REDACTED"]);
    // An unknown key (another name, an ID) or a name not written "LAST, FIRST" stops the read.
    await expect(
      collect(
        withoutNames(from(`[${line("DOE, JANE", "X", 1).replace("{", '{"employee_id": 7, ')}]`)),
      ),
    ).rejects.toThrow(/keys/);
    await expect(collect(withoutNames(from(`[${line("JANE DOE", "X", 1)}]`)))).rejects.toThrow(
      /LAST, FIRST/,
    );
    // A cut file never parses as whole.
    await expect(drain(jsonArrayObjects(from(json.slice(0, 500))))).rejects.toThrow(/ends early/);
  });

  it("reconciles with Census's state government count in the documented band, every year", () => {
    const head = file.reconciliation.filter((r) => r.check === "aspep_headcount");
    expect(head.map((r) => r.year)).toEqual(YEARS);
    for (const r of head) {
      expect(r.status).toBe("explained");
      expect(r.ratio).toBeGreaterThanOrEqual(file.aspepBand.min);
      expect(r.ratio).toBeLessThanOrEqual(file.aspepBand.max);
      expect(r.note).toContain("state government employees");
      expect(r.note).toContain("universities");
    }
    expect(file.aspepBand).toMatchObject({ min: 0.27, max: 0.39 });
    const wages = file.reconciliation.filter((r) => r.check === "aspep_payroll");
    expect(wages.map((r) => r.year)).toEqual(YEARS);
    expect(wages.every((r) => r.status === "explained")).toBe(true);
    expect(file.notes.join(" ")).toContain("entity of its own");
  });

  it("lists no group under the suppression size, and says so", () => {
    const L = file.latest;
    const groups = [
      ...L.agencies,
      ...L.jobs,
      ...L.agencies.flatMap((a) => a.jobs),
      ...L.agencies.flatMap((a) => a.divisions ?? []),
      ...file.years.flatMap((y) => y.agencies),
    ];
    expect(groups.length).toBeGreaterThan(1000);
    for (const g of groups) expect(g.n, g.name).toBeGreaterThanOrEqual(MIN_GROUP);
    expect(must(L.otherJobs, "L.otherJobs").groups).toBeGreaterThan(0);
    expect(file.suppression.note).toContain("fewer than 3 people");
    expect(file.gaps.map((g) => g.topic)).toEqual(
      expect.arrayContaining(["age", "benefits", "hours", "demographics"]),
    );
  });

  it("holds no employee names or IDs", () => {
    expect(raw).not.toMatch(/"\d{7,}"/);
    expect(raw).not.toMatch(/"[A-Z'-]+, [A-Z'-]+"/);
    const keys = new Set<string>();
    JSON.parse(raw, (k, v: unknown) => {
      keys.add(k);
      return v;
    });
    for (const k of ["person", "employee", "employee_name", "employeeName", "row", "redacted"])
      expect(keys.has(k)).toBe(false);
  });

  it("has a source for every receipt and check, and records the route and terms", () => {
    const sources = validateSources(
      JSON.parse(readFileSync(join(ROOT, "data", "sources", "payroll", "49.json"), "utf8")),
    );
    const ids = new Set(sources.map((s) => s.id));
    for (const y of file.years) {
      expect(ids.has(y.receipts.headcount.sourceId)).toBe(true);
      expect(ids.has(y.receipts.wages.sourceId)).toBe(true);
    }
    for (const r of file.reconciliation)
      expect(ids.has(r.sourceId) || r.sourceId.startsWith("workforce-")).toBe(true);
    for (const s of sources) {
      expect(s.terms).toContain("CC BY 4.0");
      expect(s.terms).toContain("December 14, 2026");
      expect(s.terms).toContain("an exception for Utah and Salt Lake City only");
    }
    const files = sources.filter((s) => s.id.startsWith("payroll-ut-comp-"));
    expect(files.map((s) => s.coversYear)).toEqual(YEARS);
    for (const s of files) {
      expect(s.url).toMatch(
        /^https:\/\/storage\.googleapis\.com\/tu-large-entity-data-response-bucket\/entity_compensation\/1\/\d{4}\.json$/,
      );
      expect(s.dataset).toContain("without the employee_name field");
    }
  });
});
