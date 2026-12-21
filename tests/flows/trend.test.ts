// The federal awards trend (data/flows/trend.json, pipeline/flows/trend.ts): it validates, its
// year column for FISCAL_YEAR is the year's own files, its national rows are USAspending's
// national totals, the year still being reported is marked and kept off the chart, and the
// Federal money tab and Ask read it.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import {
  ALL_AWARD_TYPES,
  FLOW_TYPES,
  validateFlowsNationalFile,
  validateFlowsPlaceFile,
  validateFlowsTrendFile,
} from "../../schema/flows.ts";
import { validateSources } from "../../schema/validate.ts";
import { FISCAL_YEAR, TREND_FIRST_YEAR } from "../../pipeline/flows/config.ts";
import { loadSiteData } from "../../site/load.ts";
import type { SiteData } from "../../site/pages/data.ts";
import { flowsTrendCards } from "../../site/pages/flows-trend.ts";
import { itemAt, lastOf } from "../../shared/must.ts";

const DATA = join(import.meta.dirname, "..", "..", "data");
const read = (path: string): unknown => JSON.parse(readFileSync(join(DATA, path), "utf8"));

const trend = validateFlowsTrendFile(read("flows/trend.json"));
const national = validateFlowsNationalFile(read("flows/national.json"));
const yearFiles = readdirSync(join(DATA, "flows"))
  .filter((n) => /^\d+\.json$/.test(n))
  .map((n) => validateFlowsPlaceFile(read(`flows/${n}`), n));
const at = trend.years.findIndex((y) => y.fiscalYear === FISCAL_YEAR);

describe("flows trend file", () => {
  it("runs from the first trend year to the year after FISCAL_YEAR, which is still reporting", () => {
    expect(trend.years[0]?.fiscalYear).toBe(TREND_FIRST_YEAR);
    expect(trend.years.at(-1)).toMatchObject({ fiscalYear: FISCAL_YEAR + 1, status: "reporting" });
    expect(trend.years.filter((y) => y.status === "reporting")).toHaveLength(1);
    for (const y of trend.years)
      expect(y.period).toEqual({
        start: `${y.fiscalYear - 1}-10-01`,
        end: `${y.fiscalYear}-09-30`,
      });
  });

  it("covers every place with a year file, and nothing else", () => {
    expect(trend.places.map((p) => p.placeId).sort()).toEqual(
      yearFiles.map((f) => f.placeId).sort(),
    );
  });

  it("equals the year's files in FISCAL_YEAR: states to the dollar, cities within a dollar", () => {
    for (const f of yearFiles) {
      const p = trend.places.find((x) => x.placeId === f.placeId)!;
      for (const type of FLOW_TYPES) {
        const gap = Math.abs(itemAt(p.amounts[type], at) - f.byType[type]);
        expect(gap, `${f.name} ${type}`).toBeLessThanOrEqual(f.placeKind === "state" ? 0 : 1);
      }
    }
  });

  it("has the national totals of the year's national file in FISCAL_YEAR", () => {
    for (const type of ALL_AWARD_TYPES)
      expect(trend.national[type][at]).toBe(national.nationalTotals[type]);
  });

  it("never has states adding up to more than the national total in a year", () => {
    const states = trend.places.filter((p) => p.placeKind === "state");
    trend.years.forEach((y, i) => {
      for (const type of ["grants", "contracts"] as const) {
        const sum = states.reduce((t, p) => t + itemAt(p.amounts[type], i), 0);
        expect(sum, `${y.fiscalYear} ${type}`).toBeLessThanOrEqual(itemAt(trend.national[type], i));
      }
    });
  });

  it("cites sources that exist", () => {
    const sources = validateSources(read("sources/flows.json"));
    for (const id of trend.sourceIds) expect(sources.map((s) => s.id)).toContain(id);
  });
});

describe("the Federal money tab's years", () => {
  let data: SiteData;
  beforeAll(async () => {
    data = await loadSiteData(DATA);
  }, 120_000);

  it("draws the settled years and marks the year still being reported in the table", () => {
    const html = flowsTrendCards({ data, placeId: "27", inName: "Minnesota" });
    expect(html).toContain('id="federal-money-trend"');
    expect(html).toContain("Federal awards each year, after inflation");
    const open = lastOf(trend.years);
    expect(html).toContain(`${open.fiscalYear} <span class="note-flag">so far</span>`);
    expect(html).toContain(`Federal fiscal ${open.fiscalYear} ended on`);
    // The open year is a table row, never a point on the chart.
    const chart = html.slice(0, html.indexOf('id="federal-money-by-year"'));
    expect(chart).toContain(`<th scope="row">${open.fiscalYear - 1}</th>`);
    expect(chart).not.toContain(`<th scope="row">${open.fiscalYear}`);
  });

  it("says a city's years count every recipient there, not the city government", () => {
    const html = flowsTrendCards({
      data,
      placeId: "2743000",
      inName: "Minneapolis",
      city: "Minneapolis",
    });
    expect(html).toContain("to every recipient there");
    expect(html).toMatch(/not the city government(&#39;|')s own/);
  });

  it("is absent without a trend row", () => {
    expect(flowsTrendCards({ data, placeId: "99", inName: "Nowhere" })).toBe("");
  });
});
