// Five places checked by hand (docs/workforce-method.md, "Spot checks") against Census files the
// pipeline doesn't read: the per-year .xls state tables, the Individual Unit Files' Excel
// workbooks, and the GOVSEMPTIMESERIES API dataset. The figures below were copied from those files.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  validateWorkforceFile,
  type FunctionLine,
  type WorkforceFunction,
  type WorkforceRecord,
} from "../../schema/workforce.ts";

const REPO = join(import.meta.dirname, "../..");
const record = (id: string, scope: WorkforceRecord["scope"], year: number) =>
  validateWorkforceFile(
    JSON.parse(readFileSync(join(REPO, `data/workforce/${id}.json`), "utf8")),
    id,
  ).records.find((r) => r.scope === scope && r.year === year)!;

interface SpotCheck {
  what: string;
  id: string;
  scope: WorkforceRecord["scope"];
  year: number;
  /** Full-time, full-time March payroll, part-time, part-time March payroll, FTE (null: none). */
  total: [number, number, number, number, number | null];
  lines: Partial<Record<WorkforceFunction, FunctionLine>>;
  population: number;
  employeesPer10k: number;
  averageFullTimeMarchPay: number;
}

const CHECKS: SpotCheck[] = [
  {
    what: "Minnesota state government, March 2019 (2019_state.xls)",
    id: "27",
    scope: "state_government",
    year: 2019,
    total: [71366, 456432558, 33083, 55630585, 84464],
    lines: {
      police_officers: { ft: 589, pt: 0, fte: 589, ftPay: 3833619, ptPay: 0 },
      higher_education_instruction: {
        ft: 12012,
        pt: 11047,
        fte: 15693,
        ftPay: 90001763,
        ptPay: 21188632,
      },
    },
    population: 5686910,
    employeesPer10k: 183.7, // 104,449 / 5,686,910 x 10,000 = 183.67
    averageFullTimeMarchPay: 6396, // 456,432,558 / 71,366 = 6,395.6
  },
  {
    what: "Texas state and local, March 2018 (2018_state_local.xls)",
    id: "48",
    scope: "state_and_local",
    year: 2018,
    total: [1410256, 6277938439, 271450, 318252410, 1513915],
    lines: {
      k12_instruction: { ft: 479779, pt: 67922, fte: 508096, ftPay: 2075976291, ptPay: 65416246 },
    },
    population: 28508309,
    employeesPer10k: 589.9, // 1,681,706 / 28,508,309 x 10,000 = 589.90
    averageFullTimeMarchPay: 4452, // 6,277,938,439 / 1,410,256 = 4,451.6
  },
  {
    what: "Florida state government, March 2025 (GOVSEMPTIMESERIES API dataset)",
    id: "12",
    scope: "state_government",
    year: 2025,
    total: [166219, 1028314629, 52018, 89385272, 186109],
    lines: { corrections: { ft: 23440, pt: 223, fte: 23526, ftPay: 116313272, ptPay: 286194 } },
    population: 23462518,
    employeesPer10k: 93, // 218,237 / 23,462,518 x 10,000 = 93.01
    averageFullTimeMarchPay: 6187, // 1,028,314,629 / 166,219 = 6,186.5
  },
  {
    what: "Huntsville city government, March 2024 (24emp.xlsx)",
    id: "0137000",
    scope: "city_government",
    year: 2024,
    total: [3089, 19278905, 328, 523714, null],
    lines: {
      police_officers: { ft: 433, pt: 34, fte: null, ftPay: 3233713, ptPay: 82192 },
      gas_supply: { ft: 434, pt: 9, fte: null, ftPay: 3230119, ptPay: 10759 },
    },
    population: 230347,
    employeesPer10k: 148.3, // 3,417 / 230,347 x 10,000 = 148.34
    averageFullTimeMarchPay: 6241, // 19,278,905 / 3,089 = 6,241.1
  },
  {
    what: "New York City government, March 2017 (17emp.xlsx)",
    id: "3651000",
    scope: "city_government",
    year: 2017,
    total: [430531, 2733489743, 35307, 61837044, 445385],
    lines: {
      k12_instruction: { ft: 118476, pt: 12184, fte: 123762, ftPay: 725087972, ptPay: 22212520 },
      transit: { ft: 49859, pt: 425, fte: 50162, ftPay: 371319748, ptPay: 784384 },
    },
    population: 8815395,
    employeesPer10k: 528.4, // 465,838 / 8,815,395 x 10,000 = 528.43
    averageFullTimeMarchPay: 6349, // 2,733,489,743 / 430,531 = 6,349.1
  },
];

const amount = (q: { kind: string; amount?: number }) => (q.kind === "value" ? q.amount : null);

describe("hand spot checks", () => {
  for (const c of CHECKS) {
    it(c.what, () => {
      const r = record(c.id, c.scope, c.year);
      const t = r.totals;
      expect([
        amount(t.fullTimeEmployees),
        amount(t.fullTimeMarchPayroll),
        amount(t.partTimeEmployees),
        amount(t.partTimeMarchPayroll),
        amount(t.fullTimeEquivalent),
      ]).toEqual(c.total);
      if (r.byFunction.kind !== "value") throw new Error("no lines");
      for (const [f, line] of Object.entries(c.lines)) {
        expect(r.byFunction.lines[f as WorkforceFunction], f).toEqual(line);
      }
      expect(r.population?.count).toBe(c.population);
      expect(amount(r.derived.employeesPer10kResidents)).toBe(c.employeesPer10k);
      expect(amount(r.derived.averageFullTimeMarchPay)).toBe(c.averageFullTimeMarchPay);
    });
  }
});
