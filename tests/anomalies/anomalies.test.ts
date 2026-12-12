// The anomaly guard: every large year-over-year swing, and every revenue/spending ratio outside
// 0.75-1.35, in data/places must be explained in tests/anomalies/allowlist.json, with its reason.
// A data refresh that brings a new jump fails here until someone looks at it and lists it
// (pipeline/census/anomalies-run.ts, docs/data-anomalies.md).
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  ALLOWLIST_PATH,
  CAUSES,
  THRESHOLDS,
  anomalyKey,
  compareWithAllowlist,
  isLargeChange,
  parseAllowlist,
  readPlaceFiles,
  scanPlace,
  scanPlaces,
} from "../../pipeline/census/anomalies.ts";
import { FINDINGS } from "../../pipeline/census/anomaly-findings.ts";
import {
  CASE_NOTES,
  RELIEF_NOTE,
  annotateSeries,
  conduitDebtNote,
} from "../../pipeline/census/data-notes.ts";
import type { Amount, FinanceRecord, PlaceFile } from "../../schema/types.ts";
import { REVENUE_SOURCES, SPENDING_FUNCTIONS } from "../../schema/types.ts";

const REPO = join(import.meta.dirname, "../..");
const places = readPlaceFiles(join(REPO, "data/places"));
const allowlist = parseAllowlist(JSON.parse(readFileSync(join(REPO, ALLOWLIST_PATH), "utf8")));
const anomalies = scanPlaces(places);
const file = (id: string) => places.find((p) => p.place.id === id)!;
const record = (id: string, fiscalYear: number, scope = "city_government") =>
  file(id).records.find((r) => r.fiscalYear === fiscalYear && r.scope === scope)!;

describe("the committed data", () => {
  it("has no swing or ratio that the allowlist doesn't explain", () => {
    const { unexplained } = compareWithAllowlist(anomalies, allowlist);
    // On failure: look at each case's raw items, then add it to a finding in
    // pipeline/census/anomaly-findings.ts (or let a rule take it) and rerun
    // `npx tsx pipeline/census/anomalies-run.ts --classify`.
    expect(unexplained.map(anomalyKey)).toEqual([]);
  });

  it("has no allowlist entry the scan no longer finds", () => {
    expect(compareWithAllowlist(anomalies, allowlist).stale).toEqual([]);
  });

  it("is scanned with the thresholds the allowlist was made with", () => {
    expect(allowlist.thresholds).toEqual({
      share: THRESHOLDS.share,
      dollars: { ...THRESHOLDS.dollars },
      ratio: { ...THRESHOLDS.ratio },
    });
  });

  it("covers states in both scopes and cities", () => {
    const scopes = new Set(anomalies.map((a) => a.scope));
    expect([...scopes].sort()).toEqual(["city_government", "state_and_local", "state_government"]);
    expect(anomalies.length).toBeGreaterThan(4000);
  });

  it("gives every group a known cause and a reason", () => {
    for (const g of allowlist.groups) {
      expect(Object.keys(CAUSES)).toContain(g.cause);
      expect(g.reason.length).toBeGreaterThan(40);
      expect(Object.keys(g.cases).length).toBeGreaterThan(0);
    }
  });

  it("files the checked cases under their findings", () => {
    const groupOf = (key: string) => allowlist.groups.find((g) => key in g.cases)?.id;
    expect(groupOf("4967000|city_government|2024|spending.total")).toBe(
      "finding:salt-lake-city-2024-imputed",
    );
    expect(groupOf("4967000|city_government|2024|revenue/spending")).toBe(
      "finding:salt-lake-city-2024-imputed",
    );
    expect(groupOf("0137000|city_government|2023|revenue/spending")).toBe(
      "finding:huntsville-2022-2023-spending",
    );
    expect(groupOf("2743000|city_government|2021|revenue.bySource.sales_tax")).toBe(
      "finding:minneapolis-sales-tax-is-tax-increment",
    );
    expect(groupOf("2743000|city_government|2021|debtOutstanding")).toBe(
      "finding:minneapolis-conduit-debt",
    );
    for (const f of FINDINGS) {
      const g = allowlist.groups.find((x) => x.id === f.id);
      expect(g, f.id).toBeDefined();
      expect(g!.checked).toBe(true);
      expect(g!.reason).toBe(f.reason);
    }
  });

  it("checks every one of the 30 largest swings case by case", () => {
    const top = anomalies.filter((a) => a.kind === "change").slice(0, 30);
    for (const a of top) {
      const g = allowlist.groups.find((x) => anomalyKey(a) in x.cases)!;
      expect(g.checked, anomalyKey(a)).toBe(true);
    }
  });
});

describe("the scan", () => {
  const amount = (n: number): Amount => ({ kind: "value", amount: n });
  const rec = (year: number, revenue: number, spending: number, police: number): FinanceRecord => ({
    placeId: "9999999",
    scope: "city_government",
    fiscalYear: year,
    basis: "census_general",
    revenue: {
      total: amount(revenue),
      bySource: Object.fromEntries(REVENUE_SOURCES.map((k) => [k, amount(0)])) as never,
    },
    spending: {
      total: amount(spending),
      byFunction: Object.fromEntries(
        SPENDING_FUNCTIONS.map((k) => [
          k,
          k === "police" ? amount(police) : { kind: "not_reported" },
        ]),
      ) as never,
    },
    debtOutstanding: amount(0),
    receipts: {},
    notes: [],
  });
  const city = (records: FinanceRecord[]): PlaceFile => ({
    schemaVersion: 1,
    place: {
      id: "9999999",
      kind: "city",
      name: "Testville",
      stateId: "99",
      slug: "zz/testville",
      population: {},
      fiscalYear: { startMonth: 7, endMonth: 6 },
    },
    records,
    responsibilities: null,
  });

  it("needs both the share and the dollar threshold", () => {
    expect(isLargeChange(100e6, 126e6, "city")).toBe(true);
    expect(isLargeChange(100e6, 124e6, "city")).toBe(false);
    expect(isLargeChange(30e6, 39e6, "city")).toBe(false); // 30%, but only $9M
    expect(isLargeChange(100e6, 140e6, "state")).toBe(false); // 40%, but under $50M
    expect(isLargeChange(0, 11e6, "city")).toBe(true);
  });

  it("flags swings in totals and fields, and ratios, but skips values that aren't values", () => {
    const found = scanPlace(
      city([
        rec(2020, 100e6, 100e6, 40e6),
        rec(2021, 140e6, 100e6, 60e6),
        rec(2022, 140e6, 100e6, 60e6),
      ]),
    );
    expect(found.map(anomalyKey).sort()).toEqual([
      "9999999|city_government|2021|revenue.total",
      "9999999|city_government|2021|revenue/spending",
      "9999999|city_government|2021|spending.byFunction.police",
      "9999999|city_government|2022|revenue/spending",
    ]);
  });
});

describe("the notes on the records", () => {
  it("say what Census coded or estimated oddly, where the review found it", () => {
    expect(record("4967000", 2024).notes.join(" ")).toMatch(
      /Census estimated all of Salt Lake City/,
    );
    expect(record("0137000", 2023).notes.join(" ")).toMatch(/Huntsville City Schools/);
    for (const year of [2017, 2018, 2019, 2020]) {
      expect(record("2743000", year).notes.join(" ")).toMatch(
        /equals the City's property tax increment/,
      );
    }
    expect(record("2743000", 2016).notes.join(" ")).not.toMatch(/property tax increment/);
    expect(record("48", 2024, "state_government").notes.join(" ")).toMatch(
      /Texas state government/,
    );
    expect(record("48", 2024, "state_and_local").notes.join(" ")).not.toMatch(
      /Texas state government/,
    );
  });

  it("explain Census's 2022 drop of conduit debt where it was 10% or more of debt", () => {
    const ohio = record("39", 2022, "state_and_local");
    expect(
      ohio.notes.some((n) => n.startsWith("Census stopped counting debt issued for private")),
    ).toBe(true);
    expect(record("39", 2023, "state_and_local").notes.join(" ")).not.toMatch(/private borrowers/);
    expect(record("2743000", 2021).notes.join(" ")).toMatch(
      /\$1\.74 billion of this government's \$2\.57 billion/,
    );
  });

  it("mark federal COVID-19 relief only where federal aid rose", () => {
    const entry = (year: number, aid: number, survey = year) => {
      const r = {
        placeId: "9999999",
        scope: "city_government",
        fiscalYear: year,
        revenue: { bySource: { federal_aid: { kind: "value", amount: aid } } },
        debtOutstanding: { kind: "value", amount: 0 },
        notes: [] as string[],
      } as unknown as FinanceRecord;
      return { record: r, surveyYear: survey, privatePurposeDebt: 0 };
    };
    const series = [entry(2019, 50e6), entry(2020, 70e6), entry(2021, 55e6), entry(2025, 90e6)];
    annotateSeries("city", series);
    expect(series.map((e) => e.record.notes.includes(RELIEF_NOTE))).toEqual([
      false,
      true,
      false,
      false,
    ]);
  });

  it("say conduit debt in plain words", () => {
    expect(conduitDebtNote(1_744_000_000, 2_574_000_000)).toContain(
      "$1.74 billion of this government's $2.57 billion of debt",
    );
  });

  it("are all attached to a record that exists", () => {
    for (const n of CASE_NOTES) {
      for (const year of n.fiscalYears) {
        const matching = file(n.placeId).records.filter((r) => r.fiscalYear === year);
        expect(matching.length, `${n.placeId} ${year}`).toBeGreaterThan(0);
        for (const r of matching) {
          if (n.scopes && !n.scopes.includes(r.scope)) continue;
          expect(r.notes, `${n.placeId} ${year}`).toContain(n.note);
        }
      }
    }
  });
});
