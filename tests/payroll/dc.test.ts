// The District of Columbia's payroll file (data/payroll/11.json): it validates, every check holds,
// the headline figures equal a hand count of the cached answers, it reconciles with Census's
// District government (filed under state and local government) in the documented band, it
// declares what the table doesn't publish, it never asks for a name, and it holds aggregates only.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  countsByUrl,
  DC_ASPEP_BAND,
  DC_TERMS,
  GROUP_FIELDS,
  groupsUrl,
} from "../../pipeline/payroll/dc/config.ts";
import { midpoint } from "../../pipeline/payroll/dc/fetch.ts";
import { appointmentKind, isoDate, rateCents, rateForm } from "../../pipeline/payroll/dc/read.ts";
import {
  MIN_GROUP,
  SALARY_BINS,
  TENURE_BINS,
  validatePayrollFile,
  type PayrollFile,
} from "../../schema/payroll.ts";
import { validateSources } from "../../schema/validate.ts";
import { hasRaw } from "../support/raw.ts";
import { firstOf, must } from "../../shared/must.ts";
import { manifestSchema } from "../../pipeline/lib/manifest.ts";
import { readJson } from "../../shared/read-json.ts";
import { arcgisStatsAnswer, readArcgis } from "../../pipeline/lib/arcgis.ts";
import { z } from "zod";

const ROOT = join(import.meta.dirname, "..", "..");
const raw = readFileSync(join(ROOT, "data", "payroll", "11.json"), "utf8");
const file: PayrollFile = validatePayrollFile(JSON.parse(raw), "data/payroll/11.json");
const RAW = join(ROOT, "data", "raw", "payroll", "dc");

/** A cached group answer: its columns (no name column may be among them) and its rows. */
const groupAnswer = arcgisStatsAnswer.extend({ fields: z.array(z.object({ name: z.string() })) });

describe("District of Columbia payroll", () => {
  it("is one quarterly roster, filed under calendar 2026, and declares what the table doesn't publish", () => {
    expect(file.years.map((y) => y.year)).toEqual([2026]);
    expect(file.yearBasis).toEqual({ kind: "calendar" });
    expect(file.kind).toBe("state");
    expect(file.bins).toEqual({ salary: [...SALARY_BINS], tenure: [...TENURE_BINS] });
    const y = firstOf(file.years);
    // DCHR's own "Last Updated 10/01/2026": the roster's date.
    expect(y.headcountDate).toBe("2026-10-01");
    expect(y.wages).toEqual({ total: 0, regular: 0, overtime: 0, other: 0 });
    expect(y.peoplePaid).toBe(0);
    expect(file.fields).toEqual({
      payRates: true,
      hireDates: true,
      schedule: {
        kind: "proxy",
        from: "the pay rate's form (yearly, or by the hour or the course), not a full- or part-time field",
        labels: {
          fullTime: "Paid a yearly rate",
          partTime: null,
          other: "Paid by the hour or the course",
        },
      },
      temporary: true,
      wages: false,
      payTypes: false,
      headcount: { kind: "roster", cadence: "quarterly", updated: "stated" },
    });
    expect(file.latest.agencies.every((a) => a.divisions === null)).toBe(true);
    const reader = JSON.stringify([file.definitions, file.coverage, file.gaps, file.notes]);
    expect(reader).not.toMatch(/\$0(?![\dK.,])/);
    expect(reader).toContain("October 1, 2026");
  });

  it("passes every check", () => {
    expect(file.reconciliation.map((r) => r.check)).toEqual(["tree_sum", "aspep_headcount"]);
    expect(
      must(
        file.reconciliation.find((r) => r.check === "tree_sum"),
        "file.reconciliation.find(…)",
      ).status,
    ).toBe("pass");
    expect(file.reconciliation.every((r) => r.status !== "fail")).toBe(true);
  });

  it("has the headline figures", () => {
    const y = firstOf(file.years);
    expect(y.headcount).toBe(62_201);
    expect(file.latest.place.n).toBe(62_201);
    expect(y.fullTimeSalary).toEqual({ count: 53_056, average: 99_351, median: 97_187 });
    expect(y.schedule).toEqual({ fullTime: 53_056, partTime: 0, other: 9_145 });
    // Term (3,626) and temporary (6,022) appointments.
    expect(y.temporary).toBe(9_648);
    expect(file.latest.place.averageTenure).toBe(10.5);
    expect(file.latest.agencies.length).toBe(88);
    expect(file.latest.otherAgencies).toBeNull();
    expect(y.agencies[0]).toMatchObject({ name: "District of Columbia Public Schools", n: 19_820 });
    expect(
      must(
        file.latest.agencies.find((a) => a.code === "OSSE DOT"),
        "file.latest.agencies.find(…)",
      ).name,
    ).toBe("Office of the State Superintendent of Education - Division of Student Transportation");
    expect(file.latest.jobs[0]).toMatchObject({ name: "OFFICER", n: 2_806 });
  });

  it("reads rates, dates and appointments as written", () => {
    expect(rateCents("135017.00", "t")).toBe(13_501_700);
    expect(rateCents("20", "t")).toBe(2_000);
    expect(() => rateCents("$20", "t")).toThrow();
    expect(rateForm({ title: "Teacher, Special Ed.", rateCents: 7_800_000 })).toBe("yearly");
    expect(rateForm({ title: "SUBSTITUTE TEACHER", rateCents: 2_000 })).toBe("hourly");
    expect(rateForm({ title: "Adjunct Professor-SEIU", rateCents: 500_000 })).toBe("course");
    expect(rateForm({ title: "Clerk", rateCents: 0 })).toBe("none");
    expect(isoDate("2017-09-05", "t")).toBe("2017-09-05");
    expect(() => isoDate("2021-02-30", "t")).toThrow();
    expect(appointmentKind("CS - Reg", "t")).toBe("regular");
    expect(appointmentKind("Ed - Temp", "t")).toBe("temporary");
    expect(appointmentKind("MSS - Term", "t")).toBe("term");
    expect(appointmentKind("Acting", "t")).toBe("acting");
    expect(() => appointmentKind("XX - Reg", "t")).toThrow();
    expect(midpoint({ from: "1900-01-01", to: "2100-01-01" })).toBe("2000-01-01");
  });

  it.runIf(hasRaw(join(RAW, "groups")))(
    "equals a hand count of the cached answers",
    () => {
      const byAgency = new Map<string, number>();
      const tenure: number[] = [];
      let rows = 0;
      for (const name of readdirSync(join(RAW, "groups"))) {
        const d = readArcgis(join(RAW, "groups", name), groupAnswer);
        // A cut-short answer was asked again in halves; only whole answers count.
        if (d.exceededTransferLimit === true || d.features.length >= 1000) continue;
        expect(d.fields.map((x) => x.name).join(" ")).not.toMatch(/NAME/);
        for (const { attributes: a } of d.features) {
          const n = a.N as number;
          rows += n;
          const code = a.DESCRSHORT as string;
          byAgency.set(code, (byAgency.get(code) ?? 0) + n);
          const [yy, m, dd] = (a.HIREDATE_STRING as string).split("-").map(Number);
          const t =
            (Date.UTC(2026, 9, 1) - Date.UTC(must(yy, "yy"), must(m, "m") - 1, dd)) /
            86_400_000 /
            365.2425;
          for (let k = 0; k < n; k++) tenure.push(Math.max(0, t));
        }
      }
      expect(rows).toBe(62_201);
      expect(rows).toBe(firstOf(file.years).headcount);
      expect(Math.round((tenure.reduce((s, x) => s + x, 0) / tenure.length) * 10) / 10).toBe(
        file.latest.place.averageTenure,
      );
      for (const a of file.latest.agencies)
        expect(byAgency.get(must(a.code, "a.code")), a.name).toBe(a.n);
      // The server's own count by agency.
      const server = readArcgis(
        join(RAW, "by-agency.json"),
        z.object({ features: z.array(z.object({ attributes: z.object({ N: z.number() }) })) }),
      );
      expect(server.features.reduce((s, f) => s + f.attributes.N, 0)).toBe(62_201);
    },
    60_000,
  );

  it("reconciles with Census's District government in the documented band", () => {
    const head = file.reconciliation.filter((r) => r.check === "aspep_headcount");
    expect(head).toHaveLength(1);
    const r = firstOf(head);
    expect(file.aspepBand).toMatchObject({ min: DC_ASPEP_BAND.min, max: DC_ASPEP_BAND.max });
    expect(r.status).toBe("explained");
    expect(r.theirs).toBe(53_627);
    expect(r.ratio).toBe(1.1599);
    expect(r.ratio).toBeGreaterThanOrEqual(file.aspepBand.min);
    expect(r.ratio).toBeLessThanOrEqual(file.aspepBand.max);
    expect(r.note).toContain("employees of the District government in March 2025");
    expect(r.note).toContain("under state and local government");
    expect(r.note).not.toContain("state government employees");
    expect(file.aspepBand.justification).toContain(
      "Washington Metropolitan Area Transit Authority",
    );
    expect(file.aspepBand.justification).toContain("DC Public Schools");
    expect(file.reconciliation.some((x) => x.check === "aspep_payroll")).toBe(false);
  });

  it("lists no group under the suppression size, and says so", () => {
    const L = file.latest;
    const groups = [
      ...L.agencies,
      ...L.jobs,
      ...L.agencies.flatMap((a) => a.jobs),
      ...file.years.flatMap((y) => y.agencies),
    ];
    expect(groups.length).toBeGreaterThan(1000);
    for (const g of groups) expect(g.n, g.name).toBeGreaterThanOrEqual(MIN_GROUP);
    expect(must(L.otherJobs, "L.otherJobs").groups).toBeGreaterThan(0);
    expect(file.suppression.note).toContain("fewer than 3 people");
    expect(file.coverage.excludes.join(" ")).toContain("Washington Metropolitan Area Transit");
  });

  it("holds no employee names or IDs", () => {
    expect(raw).not.toMatch(/FIRST_NAME|LAST_NAME|"person"|"g\d+:\d+"/i);
    const keys = new Set<string>();
    const strings: string[] = [];
    JSON.parse(raw, (k, v: unknown) => {
      keys.add(k);
      if (typeof v === "string") strings.push(v);
      return v;
    });
    for (const k of ["person", "employee", "employeeName", "firstName", "lastName"])
      expect(keys.has(k)).toBe(false);
    expect(strings.filter((s) => /^\d{4,}$/.test(s) && s !== file.placeId)).toEqual([]);
  });

  it("has a source for every receipt and check, and never asks for a name", () => {
    const sources = validateSources(
      JSON.parse(readFileSync(join(ROOT, "data", "sources", "payroll", "11.json"), "utf8")),
    );
    const ids = new Set(sources.map((s) => s.id));
    for (const y of file.years) {
      expect(ids.has(y.receipts.headcount.sourceId)).toBe(true);
      expect(ids.has(y.receipts.wages.sourceId)).toBe(true);
    }
    for (const r of file.reconciliation)
      if (!r.check.startsWith("aspep")) expect(ids.has(r.sourceId), r.sourceId).toBe(true);
    for (const s of sources) {
      expect(s.terms).toBe(DC_TERMS);
      expect(s.terms).toContain("Creative Commons Attribution 4.0");
      expect(s.terms).toContain("DC Department of Human Resources");
      expect(s.url).not.toMatch(/FIRST_NAME|LAST_NAME/);
    }
    // Every query to the table is a count: grouped statistics or a count, never the rows.
    expect(GROUP_FIELDS.join(",")).not.toMatch(/NAME/);
    for (const u of [groupsUrl("DCPS", null), countsByUrl("DESCRSHORT")]) {
      const p = new URL(u).searchParams;
      expect(p.get("outStatistics")).toContain('"count"');
      expect(p.get("outFields")).toBeNull();
      expect(u).not.toMatch(/NAME/);
    }
    const manifest = readJson(
      join(ROOT, "data", "raw-manifests", "payroll", "11.json"),
      manifestSchema,
    );
    for (const e of manifest.entries) {
      expect(e.url).not.toMatch(/FIRST_NAME|LAST_NAME/);
      if (e.url.includes("/MapServer/35/query"))
        expect(e.url).toMatch(/outStatistics=|returnCountOnly=true/);
    }
  });
});
