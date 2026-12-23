// The bulk export (scripts/export/, docs/export.md), built twice for a few places chosen for
// their licenses and datasets: Vermont (ODbL; local units, checkbook, payroll), Mesa (CC BY-NC-SA
// 3.0 US: checkbook, payroll, capital, budget execution), Oklahoma (budget books under CC BY-NC-ND),
// Charlotte (payroll under CC BY-NC-SA 4.0), Boston (contracts, capital), Ohio (tax breaks) and the
// District of Columbia (auditor reports), plus every national file. Checked: the files match the
// column definitions, the rows match the committed data, every source resolves, the licenses and
// the privacy rules hold, and a second build of the same commit gives the same bytes.
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { gunzipSync } from "node:zlib";
import { z } from "zod";
import { checkJson, parseJsonText } from "../../shared/read-json.ts";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { classifyName } from "../../pipeline/checkbooks/lib/person.ts";
import { validateBudgetCycle } from "../../schema/budgets.ts";
import { validatePayeeLedger } from "../../schema/checkbook-payees.ts";
import { INDIVIDUALS_LABEL, validateCheckbookFile } from "../../schema/checkbook.ts";
import {
  LOCAL_REVENUE_KEYS,
  LOCAL_SPENDING_KEYS,
  LOCAL_TYPES,
  validateLocalFile,
} from "../../schema/local.ts";
import { MIN_GROUP, validatePayrollFile } from "../../schema/payroll.ts";
import { validatePlaceFile } from "../../schema/validate.ts";
import { runExport, type ExportResult } from "../../scripts/export/cli.ts";
import {
  columnsOf,
  NON_COMMERCIAL,
  WITHHELD,
  type TableDef,
} from "../../scripts/export/columns.ts";
import { MISUSE } from "../../scripts/export/docs.ts";
import { query } from "../../scripts/export/duck.ts";
import { licenseOfTerms } from "../../scripts/export/license.ts";
import { EXTRACTORS } from "../../scripts/export/tables/index.ts";
import { PLACES, SOURCES } from "../../scripts/export/tables/reference.ts";

const ROOT = join(import.meta.dirname, "..", "..");
const SUBSET = ["50", "0446000", "40", "3712000", "2507000", "39", "11"];
const TABLES: readonly TableDef[] = [SOURCES, PLACES, ...EXTRACTORS.map((x) => x.def)];
const FACT_TABLES = EXTRACTORS.map((x) => x.def);

let out: string;
let again: string;
let result: ExportResult;
let full: string;
let safe: string;

const json = (p: string): unknown => parseJsonText(readFileSync(p, "utf8"), p);
const fact = z.looseObject({
  text: z.string(),
  license_class: z.string(),
  source: z.looseObject({ id: z.string(), url: z.string(), retrieved: z.string().nullable() }),
});
const factLines = (dir: string) =>
  readFileSync(`${dir}/facts.jsonl`, "utf8")
    .trim()
    .split("\n")
    .map((l) => checkJson(parseJsonText(l, "facts.jsonl"), fact, "facts.jsonl"));
const withheldSchema = z.looseObject({
  withheld: z.looseObject({
    rows: z.record(z.string(), z.number()),
    sources: z.array(
      z.looseObject({
        source_id: z.string(),
        kind: z.string(),
        url: z.string(),
        page: z.string().nullable(),
      }),
    ),
  }),
});

/** A place's budget rows as the export writes them: totals, table totals and lines. */
function budgetRows(placeId: string): number {
  const dir = join(ROOT, `data/budgets/${placeId}`);
  let rows = 0;
  for (const name of readdirSync(dir).filter((x) => x.startsWith("fy"))) {
    const c = validateBudgetCycle(json(join(dir, name)));
    for (const s of [...c.snapshots, ...(c.biennium?.snapshots ?? [])])
      rows += s.totals.length + s.tables.reduce((t, x) => t + 1 + x.lines.length, 0);
  }
  return rows;
}

const manifestSchema = z.looseObject({
  commit: z.string(),
  files: z.array(z.looseObject({ path: z.string(), bytes: z.number(), sha256: z.string() })),
  tables: z.array(z.looseObject({ name: z.string(), rows: z.number() })),
});
const dataPackage = z.looseObject({
  resources: z.array(
    z.looseObject({
      name: z.string(),
      path: z.string(),
      schema: z.looseObject({ fields: z.array(z.looseObject({ name: z.string() })) }),
    }),
  ),
});
const pq = (dir: string, t: string) => `read_parquet('${dir}/tables/${t}.parquet')`;
const one = async (sql: string): Promise<unknown> => (await query(sql))[0]?.[0];
const n = async (sql: string): Promise<number> => Number(await one(sql));

beforeAll(async () => {
  out = mkdtempSync(join(tmpdir(), "etd-export-test-"));
  again = mkdtempSync(join(tmpdir(), "etd-export-again-"));
  const options = {
    date: null,
    commit: "HEAD",
    data: ROOT,
    places: SUBSET,
    zip: true,
    log: () => undefined,
  };
  result = await runExport(ROOT, { ...options, out });
  await runExport(ROOT, { ...options, out: again });
  full = result.bundles[0]?.dir ?? "";
  safe = result.bundles[1]?.dir ?? "";
}, 300_000);

afterAll(() => {
  rmSync(out, { recursive: true, force: true });
  rmSync(again, { recursive: true, force: true });
});

describe("the files match the column definitions", () => {
  it("has a Parquet file and a gzipped CSV file per table, in both bundles", () => {
    for (const dir of [full, safe])
      for (const t of TABLES) {
        expect(existsSync(`${dir}/tables/${t.name}.parquet`), t.name).toBe(true);
        expect(existsSync(`${dir}/tables/${t.name}.csv.gz`), t.name).toBe(true);
      }
  });

  it("gives every Parquet file its table's columns and types, in order", async () => {
    for (const t of TABLES) {
      const rows = await query(`DESCRIBE SELECT * FROM ${pq(full, t.name)}`);
      expect(
        rows.map((r) => [r[0], r[1]]),
        t.name,
      ).toEqual(columnsOf(t).map((c) => [c.name, c.type]));
    }
  });

  it("gives every CSV file the same header", () => {
    for (const t of TABLES) {
      const text = gunzipSync(readFileSync(`${full}/tables/${t.name}.csv.gz`)).toString("utf8");
      expect(text.slice(0, text.indexOf("\n")), t.name).toBe(
        columnsOf(t)
          .map((c) => c.name)
          .join(","),
      );
    }
  });

  it("describes every table and field in datapackage.json, and nothing else", () => {
    const dp = checkJson(json(`${full}/datapackage.json`), dataPackage, "datapackage.json");
    for (const t of TABLES) {
      const r = dp.resources.find((x) => x.name === t.name);
      expect(r?.path).toBe(`tables/${t.name}.csv.gz`);
      expect(r?.schema.fields.map((f) => f.name)).toEqual(columnsOf(t).map((c) => c.name));
    }
    expect(dp.resources.length).toBe(TABLES.length * 2);
  });

  it("comments every table and column in etd.duckdb, with the views", async () => {
    const db = `${full}/etd.duckdb`;
    const missing = await query(
      "SELECT table_name, column_name FROM duckdb_columns() WHERE NOT internal AND database_name = 'etd' AND comment IS NULL AND table_name NOT LIKE '%_cited' AND table_name <> 'all_facts'",
      db,
    );
    expect(missing).toEqual([]);
    const views = (await query("SELECT view_name FROM duckdb_views() WHERE NOT internal", db)).map(
      (r) => r[0],
    );
    expect(views).toContain("all_facts");
    expect(views).toContain("facts_cited");
    const total = Number((await query("SELECT count(*) FROM all_facts", db))[0]?.[0]);
    const tables = result.tables.filter((t) => t.name !== "sources" && t.name !== "places");
    expect(total).toBe(tables.reduce((s, t) => s + t.rows, 0));
  });

  it("lists every file with its size and sha256 in the manifest, and the commit", () => {
    const m = checkJson(json(`${full}/manifest.json`), manifestSchema, "manifest.json");
    expect(m.commit).toBe(
      execFileSync("git", ["rev-parse", "HEAD"], { cwd: ROOT, encoding: "utf8" }).trim(),
    );
    for (const f of m.files) {
      const bytes = readFileSync(join(full, f.path));
      expect(bytes.length, f.path).toBe(f.bytes);
      expect(createHash("sha256").update(bytes).digest("hex"), f.path).toBe(f.sha256);
    }
    const listed = new Set(m.files.map((f) => f.path));
    const onDisk = readdirSync(full, { recursive: true, encoding: "utf8" }).filter(
      (f) => statSync(join(full, f)).isFile() && f !== "manifest.json",
    );
    expect(onDisk.filter((f) => !listed.has(f))).toEqual([]);
    for (const t of result.tables)
      expect(m.tables.find((x) => x.name === t.name)?.rows).toBe(t.rows);
  });
});

describe("the rows match the committed data", () => {
  it("has a census row per field of each record, and the records' figures", async () => {
    const f = validatePlaceFile(json(join(ROOT, "data/places/50.json")));
    const fields = f.records.reduce(
      (s, r) =>
        s + 3 + Object.keys(r.revenue.bySource).length + Object.keys(r.spending.byFunction).length,
      0,
    );
    expect(
      await n(
        `SELECT count(*) FROM ${pq(full, "census")} WHERE place_id = '50' AND measure <> 'population'`,
      ),
    ).toBe(fields);
    for (const r of f.records) {
      if (r.spending.total.kind !== "value") continue;
      expect(
        await n(
          `SELECT amount_usd FROM ${pq(full, "census")} WHERE place_id = '50' AND measure = 'spending.total' AND scope = '${r.scope}' AND fiscal_year = ${r.fiscalYear}`,
        ),
      ).toBe(r.spending.total.amount);
    }
  });

  it("has every payee-year of the payee ledger, and the ledger's lines", async () => {
    const l = validatePayeeLedger(json(join(ROOT, "data/checkbooks/payees/50.json")));
    const pairs = l.payees.reduce((s, p) => s + p[2].filter((a) => a !== 0).length, 0);
    expect(
      await n(`SELECT count(*) FROM ${pq(full, "checkbook_payees")} WHERE place_id = '50'`),
    ).toBe(pairs + 5 * l.years.length);
    for (const y of l.years)
      expect(
        await n(
          `SELECT sum(amount_usd) FROM ${pq(full, "checkbook_payees")} WHERE place_id = '50' AND fiscal_year = ${y.fiscalYear}`,
        ),
      ).toBe(y.total);
  });

  it("totals each checkbook year as the checkbook file does", async () => {
    for (const id of ["50", "0446000", "40"]) {
      const c = validateCheckbookFile(json(join(ROOT, `data/checkbooks/${id}.json`)));
      for (const y of c.years) {
        expect(
          await n(
            `SELECT amount_usd FROM ${pq(full, "checkbooks")} WHERE place_id = '${id}' AND measure = 'total' AND fiscal_year = ${y.fiscalYear}`,
          ),
        ).toBe(y.total);
        expect(
          await n(
            `SELECT count(*) FROM ${pq(full, "checkbooks")} WHERE place_id = '${id}' AND measure = 'byAgency' AND fiscal_year = ${y.fiscalYear}`,
          ),
        ).toBe(y.byAgency.length);
      }
    }
  });

  it("has every local unit's rows, and Census's published totals in dollars", async () => {
    const f = validateLocalFile(json(join(ROOT, "data/local/50.json")));
    const perFinance = 2 + 5 + LOCAL_REVENUE_KEYS.length + LOCAL_SPENDING_KEYS.length;
    const units = f.units.reduce(
      (s, u) => s + u.f.length * perFinance + u.e.length * 3 + u.s.length * 12,
      0,
    );
    const totals = f.totals.reduce(
      (s, t) => s + LOCAL_TYPES.filter((k) => k in t.byType).length * 6 + 3,
      0,
    );
    expect(
      await n(`SELECT count(*) FROM ${pq(full, "local")} WHERE state_id = '50' OR place_id = '50'`),
    ).toBe(units + totals);
    for (const t of f.totals)
      expect(
        await n(
          `SELECT amount_usd FROM ${pq(full, "local")} WHERE place_id = '50' AND measure = 'published.spending' AND fiscal_year = ${t.year}`,
        ),
      ).toBe(t.published.spending * 1000);
    const unitRows = await n(
      `SELECT count(DISTINCT place_id) FROM ${pq(full, "local")} WHERE place_kind = 'local_unit' AND state_id = '50'`,
    );
    expect(unitRows).toBe(f.units.filter((u) => u.f.length + u.e.length + u.s.length > 0).length);
  });

  it("has every budget total, table total and line", async () => {
    expect(await n(`SELECT count(*) FROM ${pq(full, "budgets")} WHERE place_id = '3712000'`)).toBe(
      budgetRows("3712000"),
    );
  });

  it("has each payroll year's headcount and wages", async () => {
    const f = validatePayrollFile(json(join(ROOT, "data/payroll/3712000.json")));
    for (const y of f.years) {
      expect(
        await n(
          `SELECT value FROM ${pq(full, "payroll")} WHERE place_id = '3712000' AND group_level = 'place' AND measure = 'headcount' AND fiscal_year = ${y.year}`,
        ),
      ).toBe(y.headcount);
      if (f.fields.wages)
        expect(
          await n(
            `SELECT amount_usd FROM ${pq(full, "payroll")} WHERE place_id = '3712000' AND group_level = 'place' AND measure = 'wages.total' AND fiscal_year = ${y.year}`,
          ),
        ).toBe(y.wages.total);
    }
  });

  it("says why a figure is missing, and never shows it as zero", async () => {
    for (const t of FACT_TABLES) {
      const bad = await n(
        `SELECT count(*) FROM ${pq(full, t.name)} WHERE value IS NULL AND missing IS NULL AND unit <> 'text'`,
      );
      expect(bad, t.name).toBe(0);
      expect(
        await n(
          `SELECT count(*) FROM ${pq(full, t.name)} WHERE value IS NOT NULL AND missing IS NOT NULL`,
        ),
        t.name,
      ).toBe(0);
    }
  });
});

describe("sources", () => {
  it("resolves every row's source_id and source_ids", async () => {
    for (const t of FACT_TABLES) {
      const unknown = await query(
        `SELECT DISTINCT id FROM (SELECT unnest(string_split(source_ids, ';')) AS id FROM ${pq(full, t.name)} UNION ALL SELECT source_id FROM ${pq(full, t.name)}) WHERE id NOT IN (SELECT source_id FROM ${pq(full, "sources")})`,
      );
      expect(unknown, t.name).toEqual([]);
    }
  });

  it("cites a known source, with its address and retrieval date, in every fact", () => {
    const lines = factLines(full);
    expect(lines.length).toBe(result.facts.full);
    for (const f of lines) {
      expect(f.source.url, f.text).toMatch(/^https:\/\//);
      expect(f.text, f.text).not.toMatch(/\d{4}-\d{2}-\d{2}|\u00a0/);
    }
  });

  it("has the source of every fact in the sources table", async () => {
    const ids = new Set(factLines(full).map((f) => f.source.id));
    const known = new Set(
      (await query(`SELECT source_id FROM ${pq(full, "sources")}`)).map((r) => r[0]),
    );
    expect([...ids].filter((id) => !known.has(id))).toEqual([]);
  });
});

describe("licenses", () => {
  it("carries each licensed file's license on its rows", async () => {
    const cls = async (table: string, file: string) =>
      (
        await query(
          `SELECT DISTINCT license_class FROM ${pq(full, table)} WHERE data_file = '${file}'`,
        )
      ).map((r) => r[0]);
    expect(await cls("checkbooks", "data/checkbooks/0446000.json")).toEqual(["noncommercial"]);
    expect(await cls("checkbook_payees", "data/checkbooks/payees/0446000.json")).toEqual([
      "noncommercial",
    ]);
    expect(await cls("payroll", "data/payroll/0446000.json")).toEqual(["noncommercial"]);
    expect(await cls("capital", "data/capital/0446000.json")).toEqual(["noncommercial"]);
    expect(await cls("budget_execution", "data/budgets/0446000/execution.json")).toEqual([
      "noncommercial",
    ]);
    expect(await cls("payroll", "data/payroll/3712000.json")).toEqual(["noncommercial"]);
    // A grants file's checkbook feeder is the checkbook's rows; its subawards are USAspending's.
    expect(await cls("grants_checkbook", "data/grants/0446000.json")).toEqual(["noncommercial"]);
    expect(await cls("grants_subawards", "data/grants/0446000.json")).not.toContain(
      "noncommercial",
    );
    expect(await cls("checkbooks", "data/checkbooks/50.json")).toEqual(["share_alike"]);
    expect(await cls("payroll", "data/payroll/50.json")).toEqual(["share_alike"]);

    expect(
      await one(
        `SELECT DISTINCT license FROM ${pq(full, "payroll")} WHERE data_file = 'data/payroll/3712000.json'`,
      ),
    ).toBe("CC BY-NC-SA 4.0");
    expect(
      await one(
        `SELECT DISTINCT license FROM ${pq(full, "census")} WHERE place_id = '50' AND measure = 'spending.total'`,
      ),
    ).toBe("Public domain");
  });

  it("holds no NoDerivatives row in either bundle, and says what it left out and where to get it", async () => {
    for (const dir of [full, safe]) {
      for (const t of TABLES.filter((x) => x !== PLACES))
        expect(
          await n(
            `SELECT count(*) FROM ${pq(dir, t.name)} WHERE license_class IN (${WITHHELD.map((c) => `'${c}'`).join(",")})`,
          ),
          t.name,
        ).toBe(0);
      expect(await n(`SELECT count(*) FROM ${pq(dir, "budgets")} WHERE place_id = '40'`)).toBe(0);
      for (const f of factLines(dir)) expect(WITHHELD).not.toContain(f.license_class);
      const m = checkJson(json(`${dir}/manifest.json`), withheldSchema, "manifest.json");
      expect(m.withheld.rows.budgets).toBe(budgetRows("40"));
      expect(
        m.withheld.sources.some((x) => x.source_id.startsWith("budgets-40-ok-executive-budget")),
      ).toBe(true);
      const readme = readFileSync(`${dir}/README.md`, "utf8");
      expect(readme).toContain("## Not in the bundle");
      for (const x of m.withheld.sources.filter((y) => y.kind === "receipt"))
        expect(readme).toContain(x.page ?? x.url);
    }
    // The crosswalk keeps Oklahoma's agencies matched without the books, and drops the rest.
    const ok = await query(
      `SELECT count(*), count(budget_keys) FROM ${pq(full, "agencies")} WHERE place_id = '40' AND measure = 'agency'`,
    );
    expect(Number(ok[0]?.[0])).toBeGreaterThan(0);
    expect(Number(ok[0]?.[1])).toBe(0);
    expect(
      await n(
        `SELECT count(*) FROM ${pq(full, "agencies")} WHERE place_id = '40' AND layer = 'budget'`,
      ),
    ).toBe(0);
  });

  it("leaves NonCommercial rows out of the commercial-safe bundle, and only them", async () => {
    const nc = NON_COMMERCIAL.map((c) => `'${c}'`).join(",");
    for (const t of TABLES.filter((x) => x !== PLACES)) {
      expect(
        await n(`SELECT count(*) FROM ${pq(safe, t.name)} WHERE license_class IN (${nc})`),
        t.name,
      ).toBe(0);
      const fullRows = await n(
        `SELECT count(*) FROM ${pq(full, t.name)} WHERE license_class NOT IN (${nc})`,
      );
      expect(await n(`SELECT count(*) FROM ${pq(safe, t.name)}`), t.name).toBe(fullRows);
    }
    for (const f of factLines(safe)) expect(NON_COMMERCIAL).not.toContain(f.license_class);
    expect(result.tables.some((t) => t.safeRows < t.rows)).toBe(true);
  });

  it("reads the license from a receipt's terms", () => {
    expect(licenseOfTerms("Public domain (US government work)").class).toBe("public_domain");
    expect(
      licenseOfTerms(
        "Open Data Commons Open Database License (ODbL) 1.0, as marked on data.vermont.gov",
      ).class,
    ).toBe("share_alike");
    expect(
      licenseOfTerms(
        "No license is marked on this dataset (the State's other compensation datasets on data.vermont.gov carry the Open Data Commons Open Database License)",
      ).class,
    ).toBe("public_record");
    expect(
      licenseOfTerms(
        "Published under a Creative Commons Attribution-NonCommercial-NoDerivs 3.0 Unported License (as the book states)",
      ).class,
    ).toBe("noncommercial_no_derivatives");
    expect(
      licenseOfTerms("Creative Commons Attribution-NonCommercial-ShareAlike 3.0 United States")
        .name,
    ).toBe("CC BY-NC-SA 3.0 US");
    expect(licenseOfTerms("Open Data Commons Attribution License (ODC-By) 1.0").class).toBe(
      "attribution",
    );
  });
});

describe("privacy, as the site keeps it", () => {
  it("lists payroll groups of 3 or more people only, and withholds the wages of a smaller remainder", async () => {
    expect(
      await n(
        `SELECT count(*) FROM ${pq(full, "payroll")} WHERE group_level <> 'place' AND group_level NOT LIKE '%other' AND group_level NOT LIKE '%unknown' AND group_n < ${MIN_GROUP}`,
      ),
    ).toBe(0);
    expect(
      await n(
        `SELECT count(*) FROM ${pq(full, "payroll")} WHERE unit IN ('usd', 'years') AND value IS NOT NULL AND group_n < ${MIN_GROUP}`,
      ),
    ).toBe(0);
    expect(await n(`SELECT count(*) FROM ${pq(full, "payroll")} WHERE group_n IS NULL`)).toBe(0);
  });

  it("names organizations and governments only, never a person, among payees, recipients and vendors", async () => {
    const names: [string, string][] = [];
    const add = async (
      table: string,
      col: string,
      where = "TRUE",
      kindCol: string | null = null,
    ) => {
      for (const r of await query(
        `SELECT DISTINCT ${col}, ${kindCol ?? "NULL"} FROM ${pq(full, table)} WHERE ${col} IS NOT NULL AND ${where}`,
      ))
        names.push([String(r[0]), String(r[1])]);
    };
    await add("checkbook_payees", "payee_name", "TRUE", "payee_kind");
    await add("checkbook_payer_payee", "payee_name", "TRUE", "payee_kind");
    await add("checkbook_grant_payments", "payee_name", "TRUE", "payee_kind");
    await add("grants_checkbook", "recipient_name", "TRUE", "recipient_kind");
    await add("grants_subawards", "recipient_name", "TRUE", "recipient_kind");
    await add("contracts", "item_name", "breakdown = 'vendor'", "vendor_kind");
    expect(names.length).toBeGreaterThan(1000);
    // A government on a place's reviewed list may carry a word the detector reads as a given name
    // ("MO DOT"): the pipeline's rule, and only for governments (tests/checkbooks/ledger.test.ts).
    const people = names.filter(([name, kind]) => {
      const v = classifyName(name);
      return (
        v.kind === "person" &&
        !(kind === "government" && ["given_name", "initial"].includes(v.rule))
      );
    });
    expect(people).toEqual([]);
    expect(names.some(([name]) => name === INDIVIDUALS_LABEL)).toBe(false);
  });

  it("keeps payments to people as one unnamed line a year", async () => {
    const lines = await query(
      `SELECT payee_name, count(*) FROM ${pq(full, "checkbook_payees")} WHERE line = 'individuals' GROUP BY 1`,
    );
    expect(lines.map((r) => r[0])).toEqual([null]);
  });
});

describe("the bundle", () => {
  it("is the same bytes when the same commit is built again", () => {
    const sums = (dir: string) =>
      readdirSync(dir, { recursive: true, encoding: "utf8" })
        .filter((f) => statSync(join(dir, f)).isFile())
        .sort()
        .map(
          (f) =>
            `${f} ${createHash("sha256")
              .update(readFileSync(join(dir, f)))
              .digest("hex")}`,
        );
    const a = sums(out);
    expect(a.length).toBeGreaterThan(100);
    expect(sums(again)).toEqual(a);
  });

  it("zips each bundle under GitHub's 2 GB limit, in a zip the standard tools read", () => {
    for (const b of result.bundles) {
      expect(b.zip).not.toBeNull();
      expect(b.zipBytes ?? Infinity).toBeLessThan(2 * 1024 ** 3);
      const listing = execFileSync(
        "python3",
        [
          "-I",
          "-c",
          "import sys,zipfile; z=zipfile.ZipFile(sys.argv[1]); print(z.testzip()); print(len(z.namelist()))",
          b.zip ?? "",
        ],
        { encoding: "utf8" },
      )
        .trim()
        .split("\n");
      expect(listing[0]).toBe("None");
    }
  });

  it("spells out the misuse rules and the two source dates in the datasheet", () => {
    const readme = readFileSync(`${full}/README.md`, "utf8");
    expect(readme).toContain(MISUSE);
    expect(readme).toMatch(
      /`retrieved`, the day the project downloaded or read it, and `source_updated`/,
    );
    expect(readme).toContain("not a full release");
    for (const h of [
      "## Motivation",
      "## Composition",
      "## Collection",
      "## Preprocessing",
      "## Uses",
      "## Distribution",
      "## Maintenance",
    ])
      expect(readme).toContain(h);
  });
});
