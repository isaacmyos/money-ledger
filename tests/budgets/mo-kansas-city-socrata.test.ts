// Kansas City's data.kcmo.org reader (pipeline/budgets/mo-kansas-city/socrata.ts) and the
// edition-based stage: query URLs, sums, grouped tables with their totals, the edition read from a
// dataset's description, the single-edition check, and refusal of what it cannot read.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { BudgetCycleFile } from "../../schema/budgets.ts";
import type { PlaceContext } from "../../pipeline/budgets/lib/place.ts";
import { DOCUMENTS, KANSAS_CITY } from "../../pipeline/budgets/mo-kansas-city/2938000.ts";
import {
  assertSingleEdition,
  countUrl,
  datasetMetadata,
  editionStage,
  metadataUrl,
  socrataSum,
  socrataTable,
  socrataUrl,
  sumValue,
} from "../../pipeline/budgets/mo-kansas-city/socrata.ts";

const COLUMN = "FY 2023-2024 Line Item Budget: Proposed (Submitted Budget Line Item Data)";

const DOCS: Record<string, unknown> = {
  department: [
    { department: "Aviation", amount: "267735960" },
    { department: "Contingent Appropriation", amount: "0" },
    { department: "Police", amount: "280662781.00" },
  ],
  total: [{ amount: "548398741" }],
  unlabeled: [{ amount: "5" }],
  cents: [{ department: "X", amount: "12.50" }],
  metadata: {
    id: "rgpj-fr97",
    name: "FY 2023-2024 Line Item Budget",
    description: "Line item Submitted Budget for Fiscal Year 2023-2024",
  },
  oneEdition: [{ year: "2024", rows: "32115" }],
  zeroAdopted: [{ year: "2022", adopted: "0", rows: "27095" }],
  adopted: [{ year: "2024", adopted: "123", rows: "10" }],
  twoYears: [
    { year: "2023", rows: "5" },
    { year: "2024", rows: "5" },
  ],
};

const ctx = { json: (doc: string) => DOCS[doc] } as unknown as PlaceContext;

const cite = (doc: string) => ({
  doc,
  pageLabel: "data.kcmo.org query: sum of fiscal year 2024",
  table: "FY 2023-2024 Line Item Budget, sum of fiscal year 2024",
  column: COLUMN,
});

const meta = (doc: string) => ({
  id: "spending-all-funds-by-department",
  measure: "spending" as const,
  scope: "all_funds" as const,
  dimension: "department" as const,
  basisKey: "line-items-incl-transfers-out",
  precision: 1,
  doc,
  page: null,
  pageLabel: "data.kcmo.org query: sum by Department",
  title: "FY 2023-2024 Line Item Budget, sum by Department",
  group: "department",
  column: COLUMN,
  total: cite("total"),
});

describe("Kansas City data.kcmo.org reader", () => {
  it("builds grouped and plain sum queries, a row count and a metadata URL", () => {
    expect(
      socrataUrl({
        dataset: "rgpj-fr97",
        field: "proposed",
        group: "department",
        where: "year='2024'",
      }),
    ).toBe(
      "https://data.kcmo.org/resource/rgpj-fr97.json?$select=department%2C%20sum(proposed)%20AS%20amount&$where=year%3D'2024'&$group=department&$order=department&$limit=5000",
    );
    expect(socrataUrl({ dataset: "yv26-kkua", field: "proposed" })).toBe(
      "https://data.kcmo.org/resource/yv26-kkua.json?$select=sum(proposed)%20AS%20amount",
    );
    expect(countUrl("yv26-kkua", ["year", "adopted"])).toBe(
      "https://data.kcmo.org/resource/yv26-kkua.json?$select=year%2C%20adopted%2C%20count(*)%20AS%20rows&$group=year%2C%20adopted&$order=year%2C%20adopted&$limit=5000",
    );
    expect(metadataUrl("rgpj-fr97")).toBe("https://data.kcmo.org/api/views/metadata/v1/rgpj-fr97");
  });

  it("reads whole-dollar sums and refuses cents and non-numbers", () => {
    expect(sumValue("2181028038", "x")).toBe(2181028038);
    expect(sumValue("-21018600.00", "x")).toBe(-21018600);
    expect(() => sumValue("12.50", "x")).toThrow(/not whole dollars/);
    expect(() => sumValue(12, "x")).toThrow(/numeric sum/);
  });

  it("builds a table from a grouped sum, leaving out zero lines, with the plain sum as its total", () => {
    const t = socrataTable(ctx, meta("department"));
    expect(t.lines.map((l) => [l.name, l.amount])).toEqual([
      ["Aviation", 267735960],
      ["Police", 280662781],
    ]);
    expect(t.total.amount).toBe(548398741);
    expect(t.total.receipt).toMatchObject({ doc: "total", page: null, column: COLUMN });
    expect(t.lines[0]?.receipt).toMatchObject({ row: "Aviation", column: COLUMN, page: null });
    expect(socrataSum(ctx, cite("total")).amount).toBe(548398741);
  });

  it("refuses an unlabeled group, cents and a page on a query document", () => {
    expect(() => socrataTable(ctx, meta("unlabeled"))).toThrow(/has no department/);
    expect(() => socrataTable(ctx, meta("cents"))).toThrow(/not whole dollars/);
    expect(() => socrataTable(ctx, { ...meta("department"), page: 3 })).toThrow(/no page/);
    expect(() =>
      socrataTable(ctx, { ...meta("department"), measure: "positions", precision: 0.01 }),
    ).toThrow(/only money/);
  });
});

describe("Kansas City edition", () => {
  it("reads the Submitted Budget as proposed, with the fiscal year it ends", () => {
    expect(editionStage("Line item submitted budget for FY 2021-2022.")).toEqual({
      stage: "proposed",
      edition: "Submitted Budget",
      fiscalYear: 2022,
    });
    expect(editionStage("Line item Submitted Budget for Fiscal Year 2023-2024").fiscalYear).toBe(
      2024,
    );
    expect(datasetMetadata(ctx, "metadata").name).toBe("FY 2023-2024 Line Item Budget");
  });

  it("refuses descriptions that name two editions, another edition or none", () => {
    for (const d of [
      "Line Item Expenditures for the FY 2023-2024 Submitted Budget",
      "Line item expenditures budget from FY 2011-12 to FY 2021-22",
      "Line item adopted budget for FY 2021-2022.",
      "Line item submitted budget for FY 2021-2023.",
      "",
    ])
      expect(() => editionStage(d)).toThrow();
  });

  it("requires one fiscal year and no adopted figures in the dataset", () => {
    expect(assertSingleEdition(ctx, "oneEdition", 2024)).toBe(32115);
    expect(assertSingleEdition(ctx, "zeroAdopted", 2022)).toBe(27095);
    expect(() => assertSingleEdition(ctx, "adopted", 2024)).toThrow(/adopted figures/);
    expect(() => assertSingleEdition(ctx, "twoYears", 2024)).toThrow(/year "2023"/);
    expect(() => assertSingleEdition(ctx, "oneEdition", 2022)).toThrow(/not 2022/);
  });
});

describe("Kansas City place file", () => {
  it("fetches only data.kcmo.org, as JSON, with unique ids and files", () => {
    expect(DOCUMENTS.length).toBeGreaterThan(0);
    for (const d of DOCUMENTS) {
      expect(new URL(d.url).hostname).toBe("data.kcmo.org");
      expect(d.format).toBe("json");
    }
    expect(new Set(DOCUMENTS.map((d) => d.id)).size).toBe(DOCUMENTS.length);
    expect(new Set(DOCUMENTS.map((d) => d.file)).size).toBe(DOCUMENTS.length);
    expect(KANSAS_CITY.fiscalYearStartMonth).toBe(5);
    expect(KANSAS_CITY.census.comparisons).toEqual([]);
  });

  const dir = join(process.cwd(), "data", "budgets", "2938000");
  it.skipIf(!existsSync(join(dir, "fy2024.json")))(
    "writes proposed snapshots only, each with an all-funds spending total",
    () => {
      for (const cycle of ["fy2022", "fy2024"]) {
        const file = JSON.parse(
          readFileSync(join(dir, `${cycle}.json`), "utf8"),
        ) as BudgetCycleFile;
        expect(file.snapshots.map((s) => s.stage)).toEqual(["proposed"]);
        for (const s of file.snapshots) {
          expect(s.stageLabel).toBe("Submitted Budget");
          const spend = s.totals.find((t) => t.measure === "spending" && t.scope === "all_funds");
          expect(spend?.value.amount).toBeGreaterThan(0);
          for (const t of s.tables.filter((x) => x.measure === "revenue"))
            expect(t.title).toMatch(/^Budgeted revenue estimate \(/);
        }
      }
    },
  );
});
