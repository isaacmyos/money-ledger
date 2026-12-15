// Cache Utah's payroll (config.ts) under data/raw/payroll/ut/: the State of Utah's compensation file
// for each fiscal year, as Transparent Utah's Compensation Downloader loads it (a static JSON file on
// storage.googleapis.com), 2 seconds apart.
//
// The State's files carry each employee's name on every pay line ("employee_name"), with no
// employee ID, and the site has no service that sums them, so the files must stream through. They
// are never stored as published: `withoutNames` rewrites each file as it arrives, into CSV without
// the name, putting in its place two numbers, the line's own number and the number of the first line
// in the same file with the same name (the person key, as `min(row) OVER (PARTITION BY name)` would
// give on a server). The names live only in one map in memory while a file streams, and are gone
// when it ends. The cached file, the manifest's sha256 and everything after are of the rewritten
// file; no name is written to disk. (Phoenix's adapter does the same with its CSV files.)
import { spawn } from "node:child_process";
import type { RawFileEntry } from "../../lib/manifest.ts";
import { userAgent } from "../../lib/useragent.ts";
import { cachePayrollFile, type PayrollFetchOptions } from "../lib/fetch.ts";
import { entitiesUrl, fileUrl, UT, UT_COLUMNS, UT_YEARS } from "./config.ts";

/** The key every pay line carries that names the person, and the columns put in its place. */
export const NAME_KEY = "employee_name";
export const KEY_COLUMNS = ["row", "person", "redacted"] as const;

/**
 * What the State writes in place of a name it withholds: "NOT PROVIDED" in fiscal 2015 to 2024 and
 * "REDACTED" in fiscal 2025 (with a few "REDACTED" lines before). Each year one such "person" held
 * 25 to 52 titles in 10 to 23 agencies, $4.9 million to $9.3 million of regular pay. They were
 * found by comparing a hash of the names tied to the most titles with a list of likely
 * placeholders, and by the shape of the names (every other name is written "LAST, FIRST"), so no
 * name was read. Lines with one are tied together by agency, unit and title instead (`redactedKey`).
 */
export const WITHHELD_NAMES: readonly string[] = ["NOT PROVIDED", "REDACTED"];

/** The key for a line whose name is withheld: its agency, units (org2 to org4) and title. */
export const redactedKey = (o: Record<string, unknown>) =>
  `\u0000${["org1", "org2", "org3", "org4", "title"].map((k) => String(o[k] ?? "")).join("\u0000")}`;

const quote = (s: string) => (/[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);

/**
 * The objects of a JSON array of flat objects, one at a time, from a stream of text chunks. Only
 * the nesting and strings are tracked to find where each object ends; each object is then read
 * with JSON.parse. Anything but an array of objects whose values are strings, numbers, booleans
 * or null stops the read.
 */
export async function* jsonArrayObjects(
  chunks: AsyncIterable<string>,
): AsyncGenerator<Record<string, unknown>> {
  let state = "start" as "start" | "between" | "object" | "end";
  let buf = "";
  let inString = false;
  let escaped = false;
  for await (const chunk of chunks) {
    let from = 0;
    for (let i = 0; i < chunk.length; i++) {
      const ch = chunk.charCodeAt(i);
      if (state === "object") {
        if (inString) {
          if (escaped) escaped = false;
          else if (ch === 92 /* \ */) escaped = true;
          else if (ch === 34 /* " */) inString = false;
          continue;
        }
        if (ch === 34) inString = true;
        else if (ch === 123 /* { */ || ch === 91 /* [ */)
          throw new Error("A nested object or array in a pay line");
        else if (ch === 125 /* } */) {
          buf += chunk.slice(from, i + 1);
          const value = JSON.parse(buf) as unknown;
          buf = "";
          state = "between";
          yield value as Record<string, unknown>;
        }
        continue;
      }
      if (ch === 32 || ch === 10 || ch === 13 || ch === 9 || ch === 0xfeff) continue;
      if (state === "start") {
        if (ch !== 91) throw new Error("The file is not a JSON array");
        state = "between";
      } else if (state === "between") {
        if (ch === 44 /* , */) continue;
        if (ch === 93 /* ] */) state = "end";
        else if (ch === 123) {
          state = "object";
          from = i;
        } else throw new Error(`Unexpected "${String.fromCharCode(ch)}" between pay lines`);
      } else throw new Error("Text after the end of the array");
    }
    if (state === "object") buf += chunk.slice(from);
  }
  if (state !== "end") throw new Error("The JSON array ends early");
}

/**
 * CSV text without the name: "row,person,redacted,<UT_COLUMNS>". Row counts pay lines from 1;
 * person is the row of the first line whose name, spaces collapsed and case ignored, is the same.
 * A withheld name (WITHHELD_NAMES) is tied by agency, units and title instead, and redacted is 1; a
 * blank name ties nothing together: person is the line's own number. A line with a key other than the name
 * and UT_COLUMNS, or without one of them, stops the download, so a new column (another name, an
 * ID) can't slip through.
 */
export async function* withoutNames(chunks: AsyncIterable<string>): AsyncGenerator<string> {
  yield `${[...KEY_COLUMNS, ...UT_COLUMNS].join(",")}\n`;
  const expected = new Set<string>([NAME_KEY, ...UT_COLUMNS]);
  const firstRow = new Map<string, number>();
  let row = 0;
  for await (const o of jsonArrayObjects(chunks)) {
    row++;
    const keys = Object.keys(o);
    const odd = keys.filter((k) => !expected.has(k));
    if (odd.length > 0 || keys.length !== expected.size)
      throw new Error(`Line ${row}: keys ${keys.join(", ")}`);
    const raw = o[NAME_KEY];
    const name = typeof raw === "string" ? raw.replace(/\s+/g, " ").trim().toUpperCase() : "";
    const redacted = WITHHELD_NAMES.includes(name);
    // Every name is "LAST, FIRST"; anything else may be a placeholder that would tie many people
    // together, so it stops the download (without saying the name).
    if (name !== "" && !redacted && !name.includes(","))
      throw new Error(`Line ${row}: a name not written "LAST, FIRST" and not a known placeholder`);
    const key = redacted ? redactedKey(o) : name;
    let person = row;
    if (key !== "") {
      const seen = firstRow.get(key);
      if (seen === undefined) firstRow.set(key, row);
      else person = seen;
    }
    const cells = UT_COLUMNS.map((k) => {
      const v = o[k];
      if (v === null || v === undefined) return "";
      if (typeof v === "object") throw new Error(`Line ${row}: ${k} is not a plain value`);
      return String(v);
    });
    yield `${[String(row), String(person), redacted ? "1" : "0", ...cells].map(quote).join(",")}\n`;
  }
}

/** curl's output as text chunks (honest User-Agent, HTTP errors fail the stream). */
function curlText(url: string): { text: () => AsyncGenerator<string>; kill: () => void } {
  const child = spawn(
    "curl",
    ["--silent", "--show-error", "--location", "--fail", "--user-agent", userAgent(), url],
    { stdio: ["ignore", "pipe", "pipe"] },
  );
  let stderr = "";
  child.stderr.on("data", (d: Buffer) => (stderr += d.toString()));
  const exited = new Promise<number>((resolve) => child.on("close", (code) => resolve(code ?? 1)));
  async function* text(): AsyncGenerator<string> {
    const decoder = new TextDecoder("utf-8", { fatal: true });
    for await (const chunk of child.stdout) yield decoder.decode(chunk as Buffer, { stream: true });
    yield decoder.decode();
    const code = await exited;
    if (code !== 0) throw new Error(`curl exited ${code} for ${url}: ${stderr.trim()}`);
  }
  return { text, kill: () => child.kill() };
}

/** A fetch-shaped download through curl whose body is `transform` of the text. */
function curlFetch(transform: (t: AsyncIterable<string>) => AsyncGenerator<string>): typeof fetch {
  return async (input) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    const curl = curlText(url);
    const encoder = new TextEncoder();
    const lines = transform(curl.text());
    const body = new ReadableStream<Uint8Array>({
      async pull(controller) {
        try {
          let batch = "";
          for (let i = 0; i < 2000; i++) {
            const next = await lines.next();
            if (next.done) {
              if (batch !== "") controller.enqueue(encoder.encode(batch));
              controller.close();
              return;
            }
            batch += next.value;
          }
          controller.enqueue(encoder.encode(batch));
        } catch (error) {
          curl.kill();
          controller.error(error);
        }
      },
    });
    return new Response(body, { status: 200 });
  };
}

/**
 * A fetch-shaped download through curl whose body is the file without names (`withoutNames`). The
 * body errors if curl fails or the JSON ends early, so a cut file is never cached.
 */
export const strippingFetch: typeof fetch = curlFetch(withoutNames);

/** The same through curl, the text as it comes (the entity list, which holds no names). */
export const plainFetch: typeof fetch = curlFetch(async function* (t) {
  yield* t;
});

export interface UtRaw {
  years: { year: number; path: string; entry: RawFileEntry }[];
  entities: { path: string; entry: RawFileEntry };
}

export const csvPath = (y: number) => `${UT.rawDir}/state-of-utah-${y}.csv`;
export const entitiesPath = `${UT.rawDir}/entities.json`;

export async function fetchUtah(
  o: PayrollFetchOptions,
  years: readonly number[] = UT_YEARS,
): Promise<UtRaw> {
  const opts: PayrollFetchOptions = {
    ...o,
    pauseMs: UT.pauseMs,
    fetchImpl: o.fetchImpl ?? strippingFetch,
  };
  const out: UtRaw["years"] = [];
  for (const y of years) {
    const { entry, path } = await cachePayrollFile(
      opts,
      fileUrl(y),
      csvPath(y),
      `State of Utah compensation, fiscal ${y} (Transparent Utah), stored as CSV without the employee_name key (a person key in its place)`,
    );
    out.push({ year: y, path, entry });
  }
  const entities = await cachePayrollFile(
    { ...opts, fetchImpl: o.fetchImpl ?? plainFetch },
    entitiesUrl,
    entitiesPath,
    "Transparent Utah's list of entities and the fiscal years each has compensation for",
  );
  return { years: out, entities };
}

// npx tsx pipeline/payroll/ut/fetch.ts [years...]: download (or verify) the years, and record the
// manifest.
if (process.argv[1]?.endsWith("fetch.ts")) {
  const { payrollRunOptions, writeManifest } = await import("../lib/fetch.ts");
  const o = payrollRunOptions(UT.code);
  const asked = process.argv
    .slice(2)
    .filter((a) => /^\d{4}$/.test(a))
    .map(Number);
  await fetchUtah(o, asked.length > 0 ? asked : UT_YEARS);
  writeManifest(o, UT.code);
}
