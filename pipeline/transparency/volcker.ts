// Transparency criteria 13-16 from the Volcker Alliance's "Truth and Integrity in State Budgeting".
// Usage: npx tsx pipeline/transparency/volcker.ts [--offline]
// Downloads the Alliance's full data set workbook (latest edition: "Preparing for the Storm",
// March 2021, fiscal years 2015-2019), caches it under data/raw/transparency/volcker/, records its
// sha256 in data/raw-manifests/transparency.json and data/sources/transparency.json, and rewrites
// criteria 13-16 in data/transparency/<fips>.json from the workbook's Transparency indicators.
// States whose files are owned by a browser agent (see PENDING_FIPS) are written to
// data/transparency/volcker-and-acfr-pending.json instead of being edited in place.
// The workbook is untrusted data: it is only read as text cells, never executed.
// Needs `unzip` on the PATH. Behind an HTTPS proxy, run with NODE_USE_ENV_PROXY=1.
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { DC_FIPS, STATES } from "../census/states.ts";
import { sha256Hex } from "../lib/hash.ts";
import { writeJsonIfChanged } from "../lib/json.ts";
import { readManifest, sortedManifest } from "../lib/manifest.ts";
import { robotsFetch } from "../lib/fetch/robots.ts";
import { requestHeaders } from "../lib/useragent.ts";
import type { Source } from "../../schema/types.ts";
import { z } from "zod";
import { parseJsonText, readJsonKeepingKeys } from "../../shared/read-json.ts";
import { validateSources } from "../../schema/validate.ts";
import { evidenceSchema, type Evidence } from "../../schema/transparency-evidence.ts";
import { capture, entryOf, firstOf, itemAt, must } from "../../shared/must.ts";
import { stampReceipts } from "../lib/receipt-stamp.ts";

const ROOT = join(import.meta.dirname, "..", "..");
const MANIFEST = join(ROOT, "data/raw-manifests/transparency.json");
const SOURCES = join(ROOT, "data/sources/transparency.json");
const RAW_DIR = join(ROOT, "data/raw/transparency/volcker");
const RAW = join(RAW_DIR, "state-budgeting-full-data-set.xlsx");
const PENDING = join(ROOT, "data/transparency/volcker-and-acfr-pending.json");
const URL =
  "https://www.volckeralliance.org/sites/default/files/The%20Volcker%20Alliance%20-%20Truth%20and%20Integrity%20in%20State%20Budgeting%20FY%202015-2019%20-%20State%20Budgeting%20Category%20Grades%20and%20Indicator%20Results%20-%20Full%20Data%20Set_0.xlsx";
/** What the state did, in words, when the indicator was followed and when it wasn't. */
const DID: Record<number, readonly [string, string]> = {
  13: [
    "had one website for its budget documents",
    "had no single website for its budget documents",
  ],
  14: ["published debt tables", "did not publish debt tables"],
  15: [
    "disclosed the cost of replacing deferred infrastructure",
    "did not disclose the cost of replacing deferred infrastructure",
  ],
  16: ["published a tax expenditure report", "did not publish a tax expenditure report"],
};
const CHECKED = new Date().toISOString().slice(0, 10);

/** FIPS files that a browser agent owns; their results go to the pending file. */
const PENDING_FIPS = new Set(["45", "46", "47", "48", "49", "50", "51", "53", "54", "55", "56"]);

/** Volcker indicator id -> our criterion (consolidated budget website, debt tables, deferred
 *  infrastructure replacement costs, tax expenditures); DID says each in words. */
const INDICATORS: Record<number, { criterion: number }> = {
  15: { criterion: 13 },
  16: { criterion: 14 },
  17: { criterion: 15 },
  18: { criterion: 16 },
};

/** The workbook covers the 50 states, named as census/states.ts names them; DC isn't in it. */
const VOLCKER_STATES = STATES.filter((s) => s.fips !== DC_FIPS);

const unxml = (s: string) =>
  s
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, "&");

/** Read one worksheet of the xlsx as rows of strings (cells by column letter order). */
function readSheet(file: string, n: number): string[][] {
  const unzip = (p: string) =>
    execFileSync("unzip", ["-p", file, p], { maxBuffer: 256 * 1024 * 1024 }).toString("utf8");
  const shared = [...unzip("xl/sharedStrings.xml").matchAll(/<si>(.*?)<\/si>/gs)].map((m) =>
    unxml([...capture(m, 1).matchAll(/<t[^>]*>(.*?)<\/t>/gs)].map((t) => t[1]).join("")),
  );
  const rows: string[][] = [];
  for (const r of unzip(`xl/worksheets/sheet${n}.xml`).matchAll(/<row[^>]*>(.*?)<\/row>/gs)) {
    const row: string[] = [];
    for (const c of capture(r, 1).matchAll(/<c r="([A-Z]+)\d+"([^>]*?)(?:\/>|>(.*?)<\/c>)/gs)) {
      const col = capture(c, 1).charCodeAt(0) - 65;
      const v = /<v>(.*?)<\/v>/s.exec(c[3] ?? "")?.[1];
      row[col] =
        v === undefined
          ? ""
          : capture(c, 2).includes('t="s"')
            ? itemAt(shared, Number(v))
            : unxml(v);
    }
    rows.push(row);
  }
  return rows;
}

async function fetchRaw(offline: boolean): Promise<Buffer> {
  if (existsSync(RAW)) return readFileSync(RAW);
  if (offline) throw new Error(`--offline and no cached file at ${RAW}`);
  const res = await robotsFetch(URL, { headers: requestHeaders() });
  if (!res.ok) throw new Error(`${URL}: HTTP ${res.status}`);
  const buf = Buffer.from(await res.arrayBuffer());
  mkdirSync(RAW_DIR, { recursive: true });
  writeFileSync(RAW, buf);
  return buf;
}

async function main() {
  const buf = await fetchRaw(process.argv.includes("--offline"));
  const sha = sha256Hex(buf);

  // Indicator Credit sheet: State Name, State Code, FY, Category, Indicator ID, Indicator, Result, Credit
  const credit = new Map<string, Map<number, number>>(); // "state|id" -> fy -> credit
  for (const r of readSheet(RAW, 3).slice(1)) {
    const id = Number(r[4]);
    if (!INDICATORS[id]) continue;
    const key = `${r[0]}|${id}`;
    if (!credit.has(key)) credit.set(key, new Map());
    entryOf(credit, key).set(Number(r[2]), Number(r[7]));
  }
  // Category grades sheet: State Name, FY, Category, Grade
  const grades = new Map<string, Map<number, string>>();
  for (const r of readSheet(RAW, 1).slice(1)) {
    if (r[2] !== "Transparency") continue;
    if (!grades.has(firstOf(r))) grades.set(firstOf(r), new Map());
    entryOf(grades, firstOf(r)).set(Number(r[1]), itemAt(r, 3));
  }

  const pending: Record<string, Evidence[]> = {};
  let changed = 0;
  for (const { fips, name } of VOLCKER_STATES) {
    const found: Evidence[] = [];
    for (const [idStr, { criterion }] of Object.entries(INDICATORS)) {
      const byYear = credit.get(`${name}|${idStr}`);
      if (!byYear?.has(2019)) continue;
      const latest = entryOf(byYear, 2019);
      const years = [...byYear.keys()].sort();
      const varies = new Set(byYear.values()).size > 1;
      const grade = grades.get(name)?.get(2019);
      found.push({
        criterion,
        value: latest ? "yes" : "no",
        url: URL,
        checked: CHECKED,
        // QA states-a and states-c: one plain sentence, no nested parentheses (fiscal 2015 to 2019).
        note:
          `In its 2021 report, Preparing for the Storm (fiscal 2015 to 2019), the Volcker Alliance found that the state ${must(DID[criterion], `DID[${criterion}]`)[latest ? 0 : 1]} in fiscal 2019` +
          (varies
            ? `; year by year from fiscal 2015 to 2019: ${years.map((y) => (byYear.get(y) ? "yes" : "no")).join(", ")}.`
            : latest
              ? ", as in every year from fiscal 2015."
              : ", or in any year from fiscal 2015.") +
          (grade
            ? ` Its overall transparency grade for the state in fiscal 2019 was ${grade}.`
            : ""),
      });
    }
    if (PENDING_FIPS.has(fips)) {
      pending[fips] = found;
      continue;
    }
    const path = join(ROOT, `data/transparency/${fips}.json`);
    if (!existsSync(path)) continue;
    const rows: Evidence[] = readJsonKeepingKeys(path, z.array(evidenceSchema));
    for (const e of found) {
      const i = rows.findIndex((x) => x.criterion === e.criterion);
      if (i >= 0) rows[i] = e;
      else rows.push(e);
    }
    rows.sort((a, b) => a.criterion - b.criterion);
    if (await writeJsonIfChanged(path, rows)) changed++;
  }

  // Merge into the pending file without losing the ACFR findings another step may have added.
  const prior = existsSync(PENDING)
    ? readJsonKeepingKeys(PENDING, z.record(z.string(), z.array(evidenceSchema)))
    : {};
  const merged: Record<string, Evidence[]> = { ...prior };
  for (const [fips, ev] of Object.entries(pending)) {
    const keep = (merged[fips] ?? []).filter((x) => x.criterion < 13 || x.criterion > 16);
    merged[fips] = [...keep, ...ev].sort((a, b) => a.criterion - b.criterion);
  }
  await writeJsonIfChanged(PENDING, merged);

  const manifest = readManifest(MANIFEST, "transparency");
  manifest.entries = manifest.entries.filter((e) => e.url !== URL);
  manifest.entries.push({
    url: URL,
    label: "Volcker Alliance, Truth and Integrity in State Budgeting FY2015-2019: full data set",
    path: "data/raw/transparency/volcker/state-budgeting-full-data-set.xlsx",
    retrieved: CHECKED,
    sha256: sha,
    bytes: buf.length,
  });
  await writeJsonIfChanged(MANIFEST, sortedManifest(manifest));

  const source: Source = {
    id: "volcker-state-budgeting-2021",
    name: "The Volcker Alliance, Truth and Integrity in State Budgeting: Preparing for the Storm",
    dataset: "State Budgeting Category Grades and Indicator Results, full data set (FY2015-2019)",
    url: URL,
    coversYear: 2019,
    retrieved: CHECKED,
    sha256: sha,
    terms:
      "Published by the Volcker Alliance; cited with attribution, indicator results restated in our own words",
  };
  const sources: Source[] = existsSync(SOURCES)
    ? validateSources(parseJsonText(readFileSync(SOURCES, "utf8"), SOURCES), SOURCES)
    : [];
  await writeJsonIfChanged(
    SOURCES,
    stampReceipts([...sources.filter((s) => s.id !== source.id), source], SOURCES),
  );
  console.log(
    `volcker: ${changed} state files updated, ${Object.keys(pending).length} pending, sha256 ${sha}`,
  );
}

await main();
