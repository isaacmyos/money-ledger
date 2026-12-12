// Re-read the raw Census files (when cached under data/raw/cities after a pipeline run, with
// their sha256 checked against the manifest) and confirm every committed city record against them,
// item by item, using Census's own letter rules for the totals rather than the field lists.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  REVENUE_SOURCES,
  SPENDING_FUNCTIONS,
  type Amount,
  type PlaceFile,
} from "../../schema/types.ts";
import { validatePlaceFile } from "../../schema/validate.ts";
import { sha256Hex } from "../../pipeline/lib/hash.ts";
import { readManifest } from "../../pipeline/lib/manifest.ts";
import { findEntry, readZip } from "../../pipeline/lib/zip.ts";
import { PUBLISHED_CHECK, unitZipUrl } from "../../pipeline/cities/config.ts";
import { cityList } from "../../pipeline/cities/list.ts";
import {
  DEBT_ITEMS,
  isGeneralExpenditureItem,
  isGeneralRevenueItem,
  REVENUE_FIELDS,
  SPENDING_FIELDS,
  type CityField,
} from "../../pipeline/cities/mapping.ts";
import { parseMunicipalLines, publishedTotals } from "../../pipeline/cities/published.ts";
import { parseUnitItems } from "../../pipeline/cities/units.ts";

const REPO = join(import.meta.dirname, "../..");
const readJson = (path: string): unknown => JSON.parse(readFileSync(join(REPO, path), "utf8"));
const manifest = readManifest(join(REPO, "data/raw-manifests/cities.json"), "cities");
const verified = (url: string): Buffer | null => {
  const entry = manifest.entries.find((e) => e.url === url);
  if (!entry || !existsSync(join(REPO, entry.path))) return null;
  const bytes = readFileSync(join(REPO, entry.path));
  return sha256Hex(bytes) === entry.sha256 ? bytes : null;
};
const list = cityList.parse(readJson("data/cities.json"));
const surveyYears = [...new Set(list.cities.map((c) => c.financeUnit.surveyYear))];
const rawCached = [...surveyYears, PUBLISHED_CHECK.year].every(
  (y) => verified(unitZipUrl(y)) !== null,
);

const dollars = (thousands: number): Amount => ({ kind: "value", amount: thousands * 1000 });

function itemFile(year: number): string {
  const bytes = verified(unitZipUrl(year))!;
  return findEntry(readZip(bytes), new RegExp(`^${year}FinEstDAT.*\\.txt$`))
    .read()
    .toString("latin1");
}

describe.runIf(rawCached)("city records against the raw Census files", () => {
  it("equal the raw items, field by field and total by total", { timeout: 60_000 }, () => {
    for (const year of surveyYears) {
      const cities = list.cities.filter((c) => c.financeUnit.surveyYear === year);
      const items = parseUnitItems(
        itemFile(year),
        year,
        new Set(cities.map((c) => c.financeUnit.censusId)),
      );
      for (const c of cities) {
        const own = items.get(c.financeUnit.censusId)!;
        const sum = (keep: (code: string) => boolean) =>
          [...own].reduce((s, [code, i]) => s + (keep(code) ? i.amount : 0), 0);
        const file: PlaceFile = validatePlaceFile(readJson(`data/places/${c.id}.json`));
        const r = file.records[0]!;
        expect(r.revenue.total, c.name).toEqual(dollars(sum(isGeneralRevenueItem)));
        expect(r.spending.total, c.name).toEqual(dollars(sum(isGeneralExpenditureItem)));
        const debt = sum((x) => DEBT_ITEMS.includes(x));
        // Not reported (the missing-value rule) only where Census has no debt items at all.
        if (r.debtOutstanding.kind === "not_reported") expect(debt, c.name).toBe(0);
        else expect(r.debtOutstanding, c.name).toEqual(dollars(debt));
        const fields: (readonly [Amount, CityField])[] = [
          ...REVENUE_SOURCES.map((k) => [r.revenue.bySource[k], REVENUE_FIELDS[k]] as const),
          ...SPENDING_FUNCTIONS.map((k) => [r.spending.byFunction[k], SPENDING_FIELDS[k]] as const),
        ];
        for (const [amount, field] of fields) {
          const raw = sum((x) => field.items.includes(x));
          if (amount.kind === "value") expect(amount.amount).toBe(raw * 1000);
          // Anything not shown as a value must have nothing to show.
          else if (amount.kind === "not_applicable" || amount.kind === "not_reported")
            expect(raw).toBe(0);
          else expect(field.outsideBasis).toBe(true);
        }
      }
    }
  });

  it("reproduce Census's published Honolulu totals", { timeout: 60_000 }, () => {
    const year = PUBLISHED_CHECK.year;
    const own = parseUnitItems(itemFile(year), year, new Set([PUBLISHED_CHECK.unitId])).get(
      PUBLISHED_CHECK.unitId,
    )!;
    const gs00 = verified(PUBLISHED_CHECK.url)!;
    const lines = parseMunicipalLines(
      findEntry(readZip(gs00), /^GS00LOCALFIN\.dat$/)
        .read()
        .toString("latin1"),
      year,
    ).get(PUBLISHED_CHECK.state)!;
    const sum = (keep: (code: string) => boolean) =>
      [...own].reduce((s, [code, i]) => s + (keep(code) ? i.amount : 0), 0);
    expect({
      generalRevenue: sum(isGeneralRevenueItem),
      generalExpenditure: sum(isGeneralExpenditureItem),
      debtOutstanding: sum((x) => DEBT_ITEMS.includes(x)),
    }).toEqual(publishedTotals(lines));
    expect(list.publishedCheck.honolulu.published).toEqual(publishedTotals(lines));
  });
});
