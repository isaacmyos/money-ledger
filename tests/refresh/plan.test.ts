// What the command runs: one way to name a place on the command line, turned into each script's
// own spelling; the order of layers; what the schedule runs; and what `status` calls due.
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { GROUPS, LAYERS, layerById, type Layer } from "../../pipeline/layers.ts";
import { flagValues, placeArgs, yearArgs } from "../../pipeline/lib/cli.ts";
import { loadPlaces, resolvePlace } from "../../pipeline/lib/places.ts";
import {
  invocations,
  layersOf,
  orderLayers,
  scheduledTargets,
} from "../../pipeline/refresh/plan.ts";
import type { Series } from "../../pipeline/refresh/series.ts";
import { placeStatus } from "../../pipeline/refresh/status.ts";

const ROOT = join(import.meta.dirname, "..", "..");
const places = loadPlaces(ROOT);
const layer = (id: string): Layer => {
  const l = layerById(id);
  if (l === undefined) throw new Error(id);
  return l;
};

describe("--place", () => {
  it.each([
    ["4805000", "4805000"],
    ["tx/austin", "4805000"],
    ["tx-austin", "4805000"],
    ["Austin", "4805000"],
    ["MN", "27"],
    ["mn", "27"],
    ["Minnesota", "27"],
    ["san-francisco", "0667000"],
    ["San Francisco", "0667000"],
    ["ca-san-francisco", "0667000"],
    ["ut-salt-lake-city", "4967000"],
    // One folder name, one place: "la" is Louisiana, and Los Angeles is "ca-los-angeles".
    ["la", "22"],
    ["ca-los-angeles", "0644000"],
  ])("reads %s as %s", (text, expected) => {
    expect(resolvePlace(places, text)).toBe(expected);
  });

  it("refuses a spelling that means two places", () => {
    expect(() => resolvePlace(places, "Portland")).toThrow(
      /could be [a-z]{2}\/portland \(\d+\) or [a-z]{2}\/portland/,
    );
    expect(() => resolvePlace(places, "Atlantis")).toThrow(/No place "Atlantis"/);
  });
});

describe("each script's own arguments", () => {
  const run = (id: string, ids: string[], offline = false) =>
    invocations(ROOT, layer(id), ids, offline).map((i) => [i.script, ...i.args].join(" "));

  it("passes the place the way each script takes it", () => {
    expect(run("capital", ["0667000"])).toEqual(["pipeline/capital/run.ts --place 0667000"]);
    expect(run("capital", ["0667000", "3651000"])).toEqual([
      "pipeline/capital/run.ts --place 0667000 --place 3651000",
    ]);
    expect(run("budgets", ["27", "4805000"], true)).toEqual([
      "pipeline/budgets/run.ts --place 27 --place 4805000 --offline",
    ]);
    expect(run("auditor-reports", ["27"])).toEqual(["pipeline/auditor-reports/run.ts --place 27"]);
    expect(run("local", ["27", "55"], true)).toEqual([
      "pipeline/local/run.ts --place 27 --place 55 --offline",
    ]);
    expect(run("checkbooks", ["4805000"])).toEqual(["pipeline/checkbooks/tx-austin/run.ts"]);
    expect(run("payroll", ["27"], true)).toEqual(["pipeline/payroll/mn/run.ts --offline"]);
  });

  it("runs every place of a per-place dataset, one script each, in folder order", () => {
    const scripts = run("checkbooks", []);
    expect(scripts).toHaveLength(layer("checkbooks").places!().length);
    expect(scripts[0]).toBe("pipeline/checkbooks/ak-anchorage/run.ts");
    expect(run("local", [])).toEqual(["pipeline/local/run.ts"]);
  });

  it("refuses a place a national dataset can't take, or one it has no pipeline for", () => {
    expect(() => run("census", ["27"])).toThrow(/census covers every place in one run/);
    expect(() => run("checkbooks", ["01"])).toThrow(/checkbooks has no pipeline for 01/);
  });

  it("doesn't pass --offline to a script that fetches nothing", () => {
    expect(run("agencies", [], true)).toEqual(["pipeline/agencies/run.ts"]);
  });
});

describe("the scripts' shared flags", () => {
  it("reads every --place, in any spelling, as ids", () => {
    const argv = ["node", "run.ts", "--place", "MN", "--place=ca-san-francisco", "--offline"];
    expect(placeArgs(argv, ROOT)).toEqual(["27", "0667000"]);
    expect(placeArgs(["node", "run.ts"], ROOT)).toEqual([]);
  });

  it("reads every --year, and refuses anything else", () => {
    expect(yearArgs(["node", "run.ts", "--year", "2025", "--year=2024"])).toEqual([2025, 2024]);
    expect(() => yearArgs(["node", "run.ts", "--year", "FY25"])).toThrow(/--year takes a year/);
    expect(() => flagValues(["node", "run.ts", "--place"], "--place")).toThrow(/needs a value/);
  });
});

describe("order and schedule", () => {
  it("runs layers after the ones they read, then the derived layers that read them", () => {
    const order = orderLayers([layer("cities"), layer("census")], false).map((o) => o.layer.id);
    expect(order).toEqual(["census", "cities", "anomalies"]);
    expect(orderLayers([layer("census")], true).map((o) => o.layer.id)).toEqual(["census"]);
  });

  it("makes a group the datasets the workflow may run unattended", () => {
    expect(layersOf("group:monthly").map((l) => l.id)).toEqual([
      "federal",
      "flows",
      "budget-execution",
      "grants",
      "contracts",
      "capital",
    ]);
    expect(layersOf("group:yearly").every((l) => l.runner === "ci")).toBe(true);
    expect(layersOf("all")).toHaveLength(LAYERS.length);
  });

  it("finds the targets of each cron string and of a group picked by hand", () => {
    for (const [group, g] of Object.entries(GROUPS))
      for (const s of g.schedule)
        expect(scheduledTargets(s.cron, undefined)).toEqual(s.only ?? [`group:${group}`]);
    expect(scheduledTargets(undefined, "quarterly")).toEqual(["group:quarterly"]);
    expect(() => scheduledTargets("1 2 3 4 5", undefined)).toThrow(/No group runs/);
  });
});

describe("status", () => {
  const checkbook = (years: number[]): Series[] => [
    {
      placeId: "4805000",
      key: "payments",
      label: "Payments",
      unit: "dollars",
      points: years.map((y) => ({
        period: `FY${y}`,
        year: y,
        ends: `${y}-09-30`,
        value: 1,
        settled: true,
      })),
    },
  ];

  it("calls a year due once it has ended and the layer's allowance has passed", () => {
    const due = placeStatus(
      ROOT,
      layer("checkbooks"),
      "4805000",
      checkbook([2024, 2025]),
      "2026-12-31",
    );
    expect(due.state).toBe("due");
    expect(due.says).toMatch(/^2026 ended 2026-09-30; due since 2026-12/);
    expect(due.change).toEqual(["lastYear in pipeline/checkbooks/tx-austin/config.ts"]);
    const early = placeStatus(
      ROOT,
      layer("checkbooks"),
      "4805000",
      checkbook([2024, 2025]),
      "2026-11-30",
    );
    expect(early.state).toBe("ok");
    expect(early.says).toBe("2026 ended 2026-09-30; due from 2026-12");
  });

  it("shows a discontinued source as stopped, not due, until its check is old or the data moves", () => {
    const base = layer("checkbooks");
    const stopped: Layer = {
      ...base,
      discontinued: {
        "4805000": { kind: "stopped", lastYear: 2025, checked: "2026-12-21", says: "frozen" },
      },
    };
    const held = placeStatus(ROOT, stopped, "4805000", checkbook([2024, 2025]), "2027-03-01");
    expect(held.state).toBe("stopped");
    expect(held.says).toBe(
      "stopped at the source: frozen (checked 2026-12-21; look again from 2027-12)",
    );
    expect(held.change).toEqual([]);
    // A year after the check it is due again, as a prompt to look at the source.
    expect(placeStatus(ROOT, stopped, "4805000", checkbook([2025]), "2027-12-22").state).toBe(
      "due",
    );
    // Data newer than the entry's year: the entry no longer applies.
    expect(placeStatus(ROOT, stopped, "4805000", checkbook([2025, 2026]), "2027-03-01").state).toBe(
      "ok",
    );
    // "unusable" holds for six months.
    const unusable: Layer = {
      ...base,
      discontinued: {
        "4805000": { kind: "unusable", lastYear: 2025, checked: "2026-12-21", says: "partial" },
      },
    };
    expect(placeStatus(ROOT, unusable, "4805000", checkbook([2025]), "2027-06-01").state).toBe(
      "unusable",
    );
    expect(placeStatus(ROOT, unusable, "4805000", checkbook([2025]), "2027-06-23").state).toBe(
      "due",
    );
    // Other places are untouched.
    expect(placeStatus(ROOT, stopped, "48", checkbook([2025]), "2027-03-01").state).toBe("due");
  });

  it("finds a place's setting in its own file", () => {
    const s = placeStatus(
      ROOT,
      layer("budget-execution"),
      "4805000",
      checkbook([2020]),
      "2026-12-31",
    );
    expect(s.change).toEqual(["YEARS in pipeline/budgets/tx-austin/execution.ts"]);
  });
});
