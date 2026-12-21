// Charlotte's payroll file (data/payroll/3712000.json): it validates, every check holds, the
// headline figures equal a hand count of the cached answers, it reconciles with Census's city
// government in the documented band, it declares what the table doesn't publish, 2025 is held back,
// it never asks for a name, and it holds aggregates only.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  byUnitUrl,
  CLT_ASPEP_BAND,
  CLT_HELD_BACK,
  CLT_TERMS,
  GROUP_FIELDS,
  groupsUrl,
  namesCountUrl,
} from "../../pipeline/payroll/nc-charlotte/config.ts";
import { appointmentOf, rateOf, scheduleOf } from "../../pipeline/payroll/nc-charlotte/read.ts";
import {
  MIN_GROUP,
  SALARY_BINS,
  TENURE_BINS,
  validatePayrollFile,
  type PayrollFile,
} from "../../schema/payroll.ts";
import { validateSources } from "../../schema/validate.ts";
import { hasRaw } from "../support/raw.ts";
import { itemAt, lastOf, must } from "../../shared/must.ts";
import { manifestSchema } from "../../pipeline/lib/manifest.ts";
import { readJson } from "../../shared/read-json.ts";
import { arcgisStatsAnswer, readArcgis } from "../../pipeline/lib/arcgis.ts";
import { z } from "zod";

const ROOT = join(import.meta.dirname, "..", "..");
const raw = readFileSync(join(ROOT, "data", "payroll", "3712000.json"), "utf8");
const file: PayrollFile = validatePayrollFile(JSON.parse(raw), "data/payroll/3712000.json");
const RAW = join(ROOT, "data", "raw", "payroll", "charlotte");

/** A cached group answer: its columns (no name column may be among them) and its rows. */
const groupAnswer = arcgisStatsAnswer.extend({ fields: z.array(z.object({ name: z.string() })) });

describe("Charlotte payroll", () => {
  it("covers calendar 2020 to 2024 and 2026, and declares what the table doesn't publish", () => {
    expect(file.years.map((y) => y.year)).toEqual([2020, 2021, 2022, 2023, 2024, 2026]);
    expect(Object.keys(CLT_HELD_BACK)).toEqual(["2025"]);
    expect(file.notes.join(" ")).toContain("2025 is held back");
    expect(file.yearBasis).toEqual({ kind: "calendar" });
    expect(file.kind).toBe("city");
    expect(file.bins).toEqual({ salary: [...SALARY_BINS], tenure: [...TENURE_BINS] });
    for (const y of file.years) {
      expect(y.wages).toEqual({ total: 0, regular: 0, overtime: 0, other: 0 });
      expect(y.peoplePaid).toBe(0);
      expect(y.headcountDate).toBe(`${y.year}-12-31`);
    }
    expect(file.fields).toEqual({
      payRates: true,
      hireDates: false,
      schedule: { kind: "published" },
      temporary: true,
      wages: false,
      payTypes: false,
      headcount: {
        kind: "date",
        stated: false,
        snapshot: { name: "fourth-quarter snapshot", cadence: "quarterly" },
      },
    });
    const reader = JSON.stringify([file.definitions, file.coverage, file.gaps, file.notes]);
    expect(reader).not.toMatch(/\$0(?![\dK.,])/);
    // The count's day isn't published, so no reader text names the filing day.
    expect(reader).not.toContain("December 31");
  });

  it("passes every check", () => {
    const checks = file.reconciliation.map((r) => `${r.check} ${r.year}`);
    expect(checks).toEqual(
      file.years.flatMap((y) => [`tree_sum ${y.year}`, `aspep_headcount ${y.year}`]),
    );
    for (const r of file.reconciliation.filter((x) => x.check === "tree_sum"))
      expect(r.status).toBe("pass");
    expect(file.reconciliation.every((r) => r.status !== "fail")).toBe(true);
  });

  it("has the headline figures", () => {
    const y = lastOf(file.years);
    expect(y.headcount).toBe(8_648);
    expect(file.latest.place.n).toBe(8_648);
    expect(y.fullTimeSalary).toEqual({ count: 8_433, average: 90_013, median: 83_598 });
    expect(y.schedule).toEqual({ fullTime: 8_433, partTime: 215, other: 0 });
    expect(y.temporary).toBe(247);
    expect(file.latest.place.averageTenure).toBeNull();
    expect(file.latest.agencies.length).toBe(25);
    expect(file.latest.agencies[0]).toMatchObject({ code: "POL", name: "Police", n: 2_263 });
    expect(file.latest.jobs[0]).toMatchObject({ name: "Police Officer", n: 1_319 });
    expect(file.years.map((x) => x.headcount)).toEqual([7_725, 7_650, 7_665, 7_919, 8_302, 8_648]);
    expect(file.years.map((x) => must(x.fullTimeSalary, "x.fullTimeSalary").median)).toEqual([
      65_783, 67_664, 71_227, 75_000, 77_436, 83_598,
    ]);
  });

  it("reads schedules, appointments and rates as written", () => {
    expect(scheduleOf("F", "t")).toBe("F");
    expect(scheduleOf("P", "t")).toBe("P");
    expect(() => scheduleOf("X", "t")).toThrow();
    expect(appointmentOf("T", "t")).toBe("T");
    expect(appointmentOf("", "t")).toBe("");
    expect(appointmentOf(null, "t")).toBe("");
    expect(() => appointmentOf("Q", "t")).toThrow();
    expect(rateOf(62_732.8, "t")).toBe(62_732.8);
    expect(rateOf(0, "t")).toBeNull();
    expect(() => rateOf(-1, "t")).toThrow();
    expect(() => rateOf("50000", "t")).toThrow();
  });

  it.runIf(hasRaw(join(RAW, "groups", "2026")))(
    "equals a hand count of the cached 2026 answers",
    () => {
      const dir = join(RAW, "groups", "2026");
      const byUnit = new Map<string, number>();
      const ft: number[] = [];
      let rows = 0;
      let part = 0;
      let temp = 0;
      for (const name of readdirSync(dir)) {
        const d = readArcgis(join(dir, name), groupAnswer);
        expect(d.exceededTransferLimit).not.toBe(true);
        expect(d.features.length).toBeLessThan(2000);
        expect(d.fields.map((x) => x.name).join(" ")).not.toMatch(/name/i);
        for (const { attributes: a } of d.features) {
          const n = a.n as number;
          rows += n;
          byUnit.set(a.Unit as string, (byUnit.get(a.Unit as string) ?? 0) + n);
          if (a.Full_or_Part_Time === "P") part += n;
          if (a.Regular_or_Temp === "T") temp += n;
          if (a.Full_or_Part_Time === "F" && (a.Annual_Rt as number) > 0)
            for (let k = 0; k < n; k++) ft.push(a.Annual_Rt as number);
        }
      }
      const y = lastOf(file.years);
      expect(rows).toBe(y.headcount);
      expect(part).toBe(y.schedule.partTime);
      expect(temp).toBe(y.temporary);
      ft.sort((a, b) => a - b);
      expect(ft.length).toBe(must(y.fullTimeSalary, "y.fullTimeSalary").count);
      const mid = ft.length / 2;
      const median =
        ft.length % 2 ? itemAt(ft, Math.floor(mid)) : (itemAt(ft, mid - 1) + itemAt(ft, mid)) / 2;
      expect(Math.round(median)).toBe(must(y.fullTimeSalary, "y.fullTimeSalary").median);
      for (const a of file.latest.agencies)
        expect(byUnit.get(must(a.code, "a.code")), a.name).toBe(a.n);
      // The server's own count by department.
      const server = readArcgis(
        join(RAW, "by-unit.json"),
        z.object({
          features: z.array(
            z.object({
              attributes: z.object({ Year: z.number(), Quarter: z.number(), n: z.number() }),
            }),
          ),
        }),
      );
      const q4 = server.features.filter(
        (x) => x.attributes.Year === 2026 && x.attributes.Quarter === 4,
      );
      expect(q4.reduce((s, x) => s + x.attributes.n, 0)).toBe(8_648);
    },
    60_000,
  );

  it("reconciles with Census's city government in the documented band", () => {
    const head = file.reconciliation.filter((r) => r.check === "aspep_headcount");
    expect(head).toHaveLength(6);
    expect(file.aspepBand).toMatchObject({ min: CLT_ASPEP_BAND.min, max: CLT_ASPEP_BAND.max });
    for (const r of head) {
      expect(r.status).toBe("explained");
      expect(r.ratio).toBeGreaterThanOrEqual(file.aspepBand.min);
      expect(r.ratio).toBeLessThanOrEqual(file.aspepBand.max);
      expect(r.note).toContain("city government employees");
      expect(r.note).not.toContain("state government");
    }
    expect(head.map((r) => r.ratio)).toEqual([0.8406, 0.8642, 0.8585, 0.8506, 0.8466, 0.8739]);
    // 2026 is set against March 2025, Census's latest survey.
    const last = lastOf(head);
    expect(last.theirs).toBe(9_896);
    expect(last.note).toContain("March 2025, Census's latest survey");
    expect(file.aspepBand.justification).toContain("parks and recreation");
    expect(file.reconciliation.some((x) => x.check === "aspep_payroll")).toBe(false);
  });

  it("lists no group under the suppression size, and says so", () => {
    const L = file.latest;
    const groups = [
      ...L.agencies,
      ...L.jobs,
      ...L.agencies.flatMap((a) => [...a.jobs, ...(a.divisions ?? [])]),
      ...L.agencies.flatMap((a) => (a.divisions ?? []).flatMap((d) => d.jobs)),
      ...file.years.flatMap((y) => y.agencies),
    ];
    expect(groups.length).toBeGreaterThan(500);
    for (const g of groups) expect(g.n, g.name).toBeGreaterThanOrEqual(MIN_GROUP);
    expect(must(L.otherJobs, "L.otherJobs").groups).toBeGreaterThan(0);
    expect(file.suppression.note).toContain("fewer than 3 people");
  });

  it("holds no employee names or IDs", () => {
    expect(raw).not.toMatch(/"Name"|"person"|"g\d+:\d+"/);
    const keys = new Set<string>();
    const strings: string[] = [];
    JSON.parse(raw, (k, v: unknown) => {
      keys.add(k);
      if (typeof v === "string") strings.push(v);
      return v;
    });
    for (const k of ["person", "employee", "employeeName", "firstName", "lastName", "Name"])
      expect(keys.has(k)).toBe(false);
    expect(strings.filter((s) => /^\d{4,}$/.test(s) && s !== file.placeId)).toEqual([]);
  });

  it("has a source for every receipt and check, and never asks for a name", () => {
    const sources = validateSources(
      JSON.parse(readFileSync(join(ROOT, "data", "sources", "payroll", "3712000.json"), "utf8")),
    );
    const ids = new Set(sources.map((s) => s.id));
    for (const y of file.years) {
      expect(ids.has(y.receipts.headcount.sourceId)).toBe(true);
      expect(ids.has(y.receipts.wages.sourceId)).toBe(true);
    }
    for (const r of file.reconciliation)
      if (!r.check.startsWith("aspep")) expect(ids.has(r.sourceId), r.sourceId).toBe(true);
    for (const s of sources) {
      expect(s.terms).toBe(CLT_TERMS);
      expect(s.terms).toContain("NonCommercial-ShareAlike 4.0");
      expect(s.terms).toContain("CoC Human Resources");
    }
    // Every query to the table is a count: grouped statistics, or a count of distinct names.
    expect(GROUP_FIELDS.join(",")).not.toMatch(/Name/);
    for (const u of [groupsUrl(2026, "POL", null), byUnitUrl]) {
      const p = new URL(u).searchParams;
      expect(p.get("outStatistics")).toContain('"count"');
      expect(p.get("outFields")).toBeNull();
    }
    const names = new URL(namesCountUrl(2026)).searchParams;
    expect(names.get("returnCountOnly")).toBe("true");
    const manifest = readJson(
      join(ROOT, "data", "raw-manifests", "payroll", "3712000.json"),
      manifestSchema,
    );
    expect(manifest.entries.length).toBeGreaterThan(150);
    for (const e of manifest.entries)
      if (e.url.includes("/MapServer/1/query")) {
        const p = new URL(e.url).searchParams;
        if (p.get("outFields") !== null) {
          expect(p.get("returnCountOnly")).toBe("true");
          expect(p.get("outFields")).toBe("Name");
        } else expect(p.get("outStatistics")).toContain('"count"');
      }
  });
});
