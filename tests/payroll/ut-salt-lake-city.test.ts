// Salt Lake City's payroll file (data/payroll/4967000.json): it validates, every reconciliation
// check holds, the latest year's headline figures equal sums done by hand from the cached lines, it
// reconciles with Census's survey in the documented band, names never reach the cache, and it holds
// aggregates only.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  compensationUrl,
  SLC_COLUMNS,
  SLC_PAY_TYPES,
} from "../../pipeline/payroll/ut-salt-lake-city/config.ts";
import { withoutNames, WITHHELD_NAMES } from "../../pipeline/payroll/ut-salt-lake-city/fetch.ts";
import { KEY_COLUMNS } from "../../pipeline/payroll/lib/transparent-utah.ts";
import { slcCents } from "../../pipeline/payroll/ut-salt-lake-city/read.ts";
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
const raw = readFileSync(join(ROOT, "data", "payroll", "4967000.json"), "utf8");
const file: PayrollFile = validatePayrollFile(JSON.parse(raw), "data/payroll/4967000.json");
const YEARS = [2024, 2025, 2026];
const CENSUS_YEARS = [2024, 2025];
const CSV_2026 = join(ROOT, "data", "raw", "payroll", "saltlakecity", "salt-lake-city-2026.csv");

async function* from(...chunks: string[]): AsyncGenerator<string> {
  for (const c of chunks) yield c;
}
async function collect(gen: AsyncGenerator<string>): Promise<string> {
  let s = "";
  for await (const x of gen) s += x;
  return s;
}

/** A pay line as the City's JSON writes it, with the given name, title and amount. */
const line = (name: string, title: string, amount: number, description = "Salaries") =>
  JSON.stringify({
    entity_name: "Salt Lake City",
    fiscal_year: 2026,
    fund1: "General Fund",
    fund2: "",
    fund3: "",
    fund4: "",
    org1: "Police",
    org2: "",
    org3: "",
    org4: "",
    cat1: "Personnel Services",
    cat2: "WAGES",
    cat3: "",
    cat4: "",
    description,
    employee_name: name,
    title,
    net_amount: amount,
  });

describe("Salt Lake City payroll", () => {
  it("covers fiscal 2024 to 2026 (July to June) on the shared bins, counting the whole year", () => {
    expect(file.years.map((y) => y.year)).toEqual(YEARS);
    expect(file.yearBasis).toEqual({ kind: "fiscal", startMonth: 7 });
    expect(file.kind).toBe("city");
    expect(file.placeId).toBe("4967000");
    expect(file.bins).toEqual({ salary: [...SALARY_BINS], tenure: [...TENURE_BINS] });
    expect(file.latest.year).toBe(2026);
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
    // No level between the department and the title.
    for (const a of file.latest.agencies) expect(a.divisions ?? []).toEqual([]);
  });

  it("passes every check: wage split, the file's own lines, departments add up", () => {
    expect(file.reconciliation.filter((r) => r.status === "fail")).toEqual([]);
    for (const check of ["wage_split", "source_total", "tree_sum"] as const) {
      const years = file.reconciliation.filter((r) => r.check === check).map((r) => r.year);
      expect(years, check).toEqual(YEARS);
    }
  });

  it("has the fiscal 2026 headline figures", () => {
    const y = lastOf(file.years);
    expect(y.headcount).toBe(4_770);
    expect(y.peoplePaid).toBe(4_787);
    expect(y.wages).toEqual({
      total: 356_618_996,
      regular: 335_898_103,
      overtime: 16_410_518,
      other: 4_310_375,
    });
    expect(y.medianWagesPaid).toBe(76_004);
    const L = file.latest;
    expect(L.agencies.length).toBe(18);
    expect(firstOf(L.agencies).name).toBe("Police");
    expect(firstOf(L.agencies).n).toBe(847);
  });

  it.runIf(hasRaw(CSV_2026))(
    "recounts fiscal 2026 from the cached lines",
    () => {
      const lines = readFileSync(CSV_2026, "utf8").trim().split("\n");
      expect(lines[0]).toBe([...KEY_COLUMNS, ...SLC_COLUMNS].join(","));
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
        const type = `${c[at("cat2")]}|${c[at("description")]}`;
        const kind = SLC_PAY_TYPES[type];
        expect(kind, type).not.toBeUndefined();
        if (kind === null || kind === undefined) continue;
        const cents = slcCents(itemAt(c, at("net_amount")), l);
        by[kind] += cents;
        const p = itemAt(c, at("person"));
        paid.set(p, (paid.get(p) ?? 0) + cents);
        if (kind === "regular") regular.set(p, (regular.get(p) ?? 0) + cents);
      }
      const y = lastOf(file.years);
      expect(lines.length - 1).toBe(41_236);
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
      line("JANE DOE", "Police Officer", 100.5),
      line("jane  doe", "Police Officer", 200, "Overtime"),
      line("JOHN Q SMITH", "Police Sergeant", -3.25),
      line("EMPLOYEE EMPLOYEE", "Police Officer", 50),
      line("POLICE POLICE", "Police Officer", 60),
      line("EMPLOYEE EMPLOYEE", "Police Sergeant", 70),
    ].join(", ")}]`;
    const cut = [0, 17, 400, 401, 900, json.length];
    const chunks = cut.slice(1).map((end, i) => json.slice(cut[i], end));
    const out = await collect(withoutNames(from(...chunks)));
    const rows = out.trim().split("\n");
    expect(rows[0]).toBe([...KEY_COLUMNS, ...SLC_COLUMNS].join(","));
    const keys = rows.slice(1).map((r) => r.split(",").slice(0, 3).join(","));
    // Jane's two lines share a key; the withheld names are tied by department and title, across
    // the placeholders.
    expect(keys).toEqual(["1,1,0", "2,1,0", "3,3,0", "4,4,1", "5,4,1", "6,6,1"]);
    expect(rows.slice(1).join("\n")).not.toMatch(
      /DOE|JANE|SMITH|JOHN|EMPLOYEE EMPLOYEE|POLICE POLICE/i,
    );
    expect(WITHHELD_NAMES).toEqual(["REDACTED", "EMPLOYEE EMPLOYEE", "POLICE POLICE"]);
    // An unknown key (another name, an ID) or a one-word name that isn't a placeholder stops it.
    await expect(
      collect(
        withoutNames(from(`[${line("JANE DOE", "X", 1).replace("{", '{"employee_id": 7, ')}]`)),
      ),
    ).rejects.toThrow(/keys/);
    await expect(collect(withoutNames(from(`[${line("CONFIDENTIAL", "X", 1)}]`)))).rejects.toThrow(
      /one word/,
    );
  });

  it("asks the query service as the Compensation Downloader does, for entity 571", () => {
    expect(compensationUrl(2026)).toBe(
      "https://tu-query-handler-prod-778714388561.us-west3.run.app/?function=getEntityCompensation&parameter=%7B%22entity_name%22%3A%22571%22%2C%22fiscal_year%22%3A%222026%22%7D",
    );
  });

  it("reconciles with Census's city government count in the documented band", () => {
    const head = file.reconciliation.filter((r) => r.check === "aspep_headcount");
    expect(head.map((r) => r.year)).toEqual(CENSUS_YEARS);
    for (const r of head) {
      expect(r.status).toBe("explained");
      expect(r.ratio).toBeGreaterThanOrEqual(file.aspepBand.min);
      expect(r.ratio).toBeLessThanOrEqual(file.aspepBand.max);
      expect(r.note).toContain("city government employees");
      expect(r.note).toContain("Library");
    }
    expect(file.aspepBand).toMatchObject({ min: 1.05, max: 1.35 });
    const wages = file.reconciliation.filter((r) => r.check === "aspep_payroll");
    expect(wages.map((r) => r.year)).toEqual(CENSUS_YEARS);
    expect(wages.every((r) => r.status === "explained")).toBe(true);
    const notes = file.notes.join(" ");
    expect(notes).toContain("entity of its own");
    expect(notes).toContain("Fiscal 2014 to 2023 are held back");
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
    expect(groups.length).toBeGreaterThan(300);
    for (const g of groups) expect(g.n, g.name).toBeGreaterThanOrEqual(MIN_GROUP);
    expect(must(L.otherJobs, "L.otherJobs").groups).toBeGreaterThan(0);
    expect(file.suppression.note).toContain("fewer than 3 people");
    expect(file.gaps.map((g) => g.topic)).toEqual(
      expect.arrayContaining(["age", "benefits", "hours", "demographics"]),
    );
  });

  it("holds no employee names or IDs", () => {
    expect(raw.replace('"placeId": "4967000"', "")).not.toMatch(/"\d{7,}"/);
    // The placeholders are named in the notes, never as a group.
    const names = [...file.latest.agencies, ...file.latest.jobs].map((g) => g.name).join("\n");
    expect(names).not.toMatch(/EMPLOYEE EMPLOYEE|POLICE POLICE|REDACTED/i);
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
      JSON.parse(readFileSync(join(ROOT, "data", "sources", "payroll", "4967000.json"), "utf8")),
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
    const files = sources.filter((s) => s.id.startsWith("payroll-saltlakecity-comp-"));
    expect(files.map((s) => s.coversYear)).toEqual([
      2014,
      2015,
      2016,
      2017,
      2018,
      2019,
      2020,
      2021,
      2022,
      2023,
      ...YEARS,
    ]);
    for (const s of files) {
      expect(s.url).toContain("function=getEntityCompensation");
      expect(s.url).toContain("%22entity_name%22%3A%22571%22");
      expect(s.dataset).toContain("without the employee_name field");
    }
  });
});
