// The prices refresh is paused while no allowed source serves BLS CPI-U (pipeline/prices/config.ts,
// docs/operations.md): an online run makes no request, keeps the committed data, prints one status
// line and exits 0. The site says when the prices were last updated.
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { REFRESH_PAUSED } from "../../pipeline/prices/config.ts";
import { pausedStatus } from "../../pipeline/prices/run.ts";
import { validateCpi } from "../../pipeline/prices/schema.ts";
import type { Source } from "../../schema/types.ts";
import type { SiteData } from "../../site/pages/data.ts";
import { pricesUpdated } from "../../site/pages/inflation.ts";

const REPO = join(import.meta.dirname, "../..");
const read = (path: string): string => readFileSync(join(REPO, path), "utf8");

function source(id: string, retrieved: string): Source {
  return {
    id,
    name: "US Bureau of Labor Statistics, Consumer Price Index",
    dataset: "CPI-U",
    url: "https://data.bls.gov/timeseries/CUUR0000SA0",
    coversYear: 2026,
    retrieved,
    sha256: "0".repeat(64),
    terms: "Public domain (US government work)",
  };
}

const cpi = validateCpi({
  series: "CUUR0000SA0",
  title: "T",
  sourceIds: ["a", "b"],
  months: Array.from({ length: 12 }, (_, i) => ({
    month: `2026-${String(i + 1).padStart(2, "0")}`,
    value: 300 + i,
  })),
  notes: [],
});

describe("paused prices refresh", () => {
  it("is paused, with the reason in words", () => {
    expect(REFRESH_PAUSED).toMatch(/no allowed source/);
  });

  it("says what was kept and when it was last updated", () => {
    const line = pausedStatus("why", cpi, [
      source("a", "2026-01-05"),
      source("b", "2026-12-12"),
      source("other", "2027-01-01"),
    ]);
    expect(line).toBe(
      "prices: SKIPPED, refresh paused: why. Kept data/prices/cpi-u.json unchanged " +
        "(CUUR0000SA0, 2026-01 to 2026-12, last updated 2026-12-12). No request was made.",
    );
  });

  it("makes no request, keeps the committed files and exits 0", () => {
    const files = [
      "data/prices/cpi-u.json",
      "data/sources/prices.json",
      "data/raw-manifests/prices.json",
    ];
    const before = files.map(read);
    // Any network call fails the run: fetch throws, and the guard's curl path is never reached.
    const noFetch = `data:text/javascript,globalThis.fetch=()=>{throw new Error("network request")}`;
    const run = spawnSync(
      process.execPath,
      ["--import", "tsx", "--import", noFetch, "pipeline/prices/run.ts"],
      { cwd: REPO, encoding: "utf8", env: { ...process.env, GITHUB_STEP_SUMMARY: "" } },
    );
    expect(run.stderr).toBe("");
    expect(run.status).toBe(0);
    expect(run.stdout).toMatch(/^prices: SKIPPED, refresh paused: no allowed source/);
    expect(files.map(read)).toEqual(before);
  });
});

describe("prices source note", () => {
  it("says when the data was last updated", () => {
    const data = {
      cpi,
      sources: new Map([
        ["a", source("a", "2026-01-05")],
        ["b", source("b", "2026-12-12")],
      ]),
    } as unknown as SiteData;
    // date() joins the day and year with a non-breaking space.
    expect(pricesUpdated(data)?.replace(/\s/g, " ")).toBe(
      "Data through December 2026, last updated December 12, 2026.",
    );
  });

  it("is absent without prices", () => {
    expect(pricesUpdated({ cpi: null } as unknown as SiteData)).toBeNull();
  });
});
