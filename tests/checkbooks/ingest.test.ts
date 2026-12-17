// Shared ingestion helpers: CSV streaming at any chunk boundary, Socrata paging and its cache,
// money parsing, rounding that reconciles, and fiscal calendars.
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { apportion, centsToDollars } from "../../pipeline/checkbooks/lib/apportion.ts";
import { csvRecords, csvRows } from "../../pipeline/checkbooks/lib/csv-stream.ts";
import {
  fiscalPeriodMonth,
  fiscalYearLabel,
  millionsToDollars,
  readableAgencyName,
} from "../../pipeline/checkbooks/lib/normalize.ts";
import { nameKey, slug } from "../../shared/names.ts";
import {
  fetchSoqlPages,
  pagedRecords,
  soqlText,
  soqlUrl,
  soqlString,
} from "../../pipeline/checkbooks/lib/socrata.ts";
import { filesDigest } from "../../pipeline/checkbooks/lib/sources.ts";
import { jsLiteralToJson, jsonObjectAt } from "../../pipeline/checkbooks/mn/fetch.ts";
import { setRobotsBody } from "../../pipeline/lib/fetch/robots.ts";
import { parseCents } from "../../pipeline/lib/money.ts";

async function* chunks(text: string, size: number): AsyncGenerator<string> {
  for (let i = 0; i < text.length; i += size) yield text.slice(i, i + size);
}
async function collect<T>(gen: AsyncGenerator<T>): Promise<T[]> {
  const out: T[] = [];
  for await (const x of gen) out.push(x);
  return out;
}

describe("csvRows", () => {
  const text = '﻿a,b,c\r\n1,"two, with comma","line\r\nbreak"\r\n"say ""hi""",,x\n';
  const expected = [
    ["a", "b", "c"],
    ["1", "two, with comma", "line\r\nbreak"],
    ['say "hi"', "", "x"],
  ];

  it("parses quotes, doubled quotes, embedded newlines, CRLF and a byte-order mark", async () => {
    expect(await collect(csvRows(chunks(text, 1 << 20)))).toEqual(expected);
  });

  it("gives the same rows whatever the chunk size", async () => {
    for (let size = 1; size <= text.length; size++)
      expect(await collect(csvRows(chunks(text, size))), `chunk size ${size}`).toEqual(expected);
  });

  it("keys records by the header", async () => {
    expect(await collect(csvRecords(chunks("x,y\n1,2\n3\n", 2)))).toEqual([
      { x: "1", y: "2" },
      { x: "3", y: "" },
    ]);
  });

  it("refuses a file that ends inside quotes", async () => {
    await expect(collect(csvRows(chunks('a,"open', 3)))).rejects.toThrow(/quoted/);
  });
});

describe("Socrata", () => {
  const q = {
    domain: "data.example.gov",
    dataset: "abcd-1234",
    select: ["vendor", "sum(amount) AS amount"],
    where: `fiscal_year = 2025 AND vendor != ${soqlString("O'Brien")}`,
    group: ["vendor"],
    order: ["vendor"],
  };

  it("writes SoQL and receipt URLs", () => {
    expect(soqlText(q)).toBe(
      "SELECT vendor, sum(amount) AS amount WHERE fiscal_year = 2025 AND vendor != 'O''Brien' GROUP BY vendor ORDER BY vendor",
    );
    expect(soqlUrl(q)).toContain("https://data.example.gov/resource/abcd-1234.csv?$query=");
    expect(decodeURIComponent(soqlUrl(q, { size: 2, index: 3 }))).toMatch(/LIMIT 2 OFFSET 6$/);
  });

  const root = mkdtempSync(join(tmpdir(), "checkbooks-"));
  afterAll(() => rmSync(root, { recursive: true, force: true }));

  it("pages until a short page, caches each page, and reuses the cache offline", async () => {
    const pages = [
      "vendor,amount\nA,1\nB,2\n",
      "vendor,amount\nC,3\nD,4\n",
      "vendor,amount\nE,5\n",
    ];
    // The robots.txt guard reads no network in tests: this host has no robots.txt.
    setRobotsBody("https://data.example.gov", null);
    let calls = 0;
    const transport = (async (url: string | URL) => {
      calls++;
      const offset = Number(/OFFSET%20(\d+)/.exec(String(url))?.[1] ?? "0");
      return new Response(pages[offset / 2] ?? "vendor,amount\n");
    }) as typeof fetch;
    const manifest = { worker: "test", entries: [] };
    const options = { repoRoot: root, manifest, today: "2026-12-12", offline: false, transport };
    const paths = await fetchSoqlPages(options, q, "data/raw/checkbooks/test", "payees", 2);
    expect(paths).toHaveLength(3);
    expect(calls).toBe(3);
    expect(manifest.entries).toHaveLength(3);
    const records = await collect(pagedRecords(paths));
    expect(records.map((r) => r.vendor).join("")).toBe("ABCDE");

    const offline = { ...options, offline: true };
    expect(await fetchSoqlPages(offline, q, "data/raw/checkbooks/test", "payees", 2)).toEqual(
      paths,
    );
    expect(calls).toBe(3);

    writeFileSync(paths[0]!, "tampered");
    await expect(
      fetchSoqlPages(offline, q, "data/raw/checkbooks/test", "payees", 2),
    ).rejects.toThrow(/Offline/);
    expect(readFileSync(paths[1]!, "utf8")).toBe(pages[1]);
  });

  it("refuses to cache outside data/raw/", async () => {
    const options = {
      repoRoot: root,
      manifest: { worker: "t", entries: [] },
      today: "2026-12-12",
      offline: true,
    };
    await expect(fetchSoqlPages(options, q, "data/elsewhere", "x")).rejects.toThrow(/data\/raw\//);
  });
});

describe("money and names", () => {
  it("parses amounts to whole cents", () => {
    expect(parseCents("1234.5")).toBe(123450);
    expect(parseCents("-12")).toBe(-1200);
    expect(parseCents("$1,234.56")).toBe(123456);
    expect(parseCents("0.005")).toBe(1);
    expect(parseCents("29423882565.29")).toBe(2942388256529);
    expect(() => parseCents("n/a")).toThrow();
    expect(() => parseCents("")).toThrow();
  });

  it("converts millions with one decimal exactly", () => {
    expect(millionsToDollars(69633.0)).toBe(69_633_000_000);
    expect(millionsToDollars(0.1)).toBe(100_000);
    expect(millionsToDollars(13633.9)).toBe(13_633_900_000);
  });

  it("rounds cents to dollars half away from zero", () => {
    expect(centsToDollars(150)).toBe(2);
    expect(centsToDollars(-150)).toBe(-2);
    expect(centsToDollars(149)).toBe(1);
  });

  it("apportions rows to add up exactly to the rounded total", () => {
    const rows = [33_33, 33_33, 33_34, -10_49, 5_50];
    const dollars = apportion(rows);
    expect(dollars.reduce((a, b) => a + b, 0)).toBe(
      centsToDollars(rows.reduce((a, b) => a + b, 0)),
    );
    for (const [i, d] of dollars.entries()) expect(Math.abs(d - rows[i]! / 100)).toBeLessThan(1);
  });

  it("groups spellings and makes slugs", () => {
    expect(nameKey("The Acme Co., Inc.")).toBe(nameKey("ACME CO INC"));
    expect(nameKey("Smith & Sons")).toBe("SMITH AND SONS");
    expect(slug("Dept. of Social Services")).toBe("dept-of-social-services");
  });

  it("makes readable agency names", () => {
    expect(readableAgencyName("DEPT. OF ENERGY & ENVIRON PROT.")).toBe(
      "Department of Energy and Environmental Protection",
    );
    expect(readableAgencyName("Mmb Debt Service", new Set(["MMB"]))).toBe("MMB Debt Service");
  });

  it("labels fiscal years and maps fiscal periods to months", () => {
    expect(fiscalYearLabel(2025, 7)).toBe("State fiscal year 2025 (July 2024 to June 2025)");
    expect(fiscalYearLabel(2025, 10)).toBe(
      "State fiscal year 2025 (October 2024 to September 2025)",
    );
    expect(fiscalYearLabel(2025, 1)).toBe("State fiscal year 2025 (January to December 2025)");
    expect(fiscalYearLabel(2025, 1, "City")).toBe(
      "City fiscal year 2025 (January to December 2025)",
    );
    expect(fiscalYearLabel(2025, 7, "City")).toBe("City fiscal year 2025 (July 2024 to June 2025)");
    expect(fiscalPeriodMonth(2025, 1, 7)).toBe("2024-07");
    expect(fiscalPeriodMonth(2025, 6, 7)).toBe("2024-12");
    expect(fiscalPeriodMonth(2025, 7, 7)).toBe("2025-01");
    expect(fiscalPeriodMonth(2025, 12, 7)).toBe("2025-06");
    expect(() => fiscalPeriodMonth(2025, 13, 7)).toThrow();
  });

  it("digests a set of files the way sha256sum lists them", () => {
    const a = filesDigest([
      { path: "b", sha256: "2".repeat(64) },
      { path: "a", sha256: "1".repeat(64) },
    ]);
    const b = filesDigest([
      { path: "a", sha256: "1".repeat(64) },
      { path: "b", sha256: "2".repeat(64) },
    ]);
    expect(a).toBe(b);
  });
});

describe("Minnesota page data", () => {
  it("finds the object literal and turns JavaScript NaN into null, but not inside strings", () => {
    const html = 'x const D={"a":[1,NaN],"s":"NaN {}","b":{"c":2}};y';
    const literal = jsonObjectAt(html, html.indexOf("{"));
    expect(JSON.parse(jsLiteralToJson(literal))).toEqual({
      a: [1, null],
      s: "NaN {}",
      b: { c: 2 },
    });
  });
});
