// Cache Salt Lake City's payroll (config.ts) under data/raw/payroll/saltlakecity/: the City's
// compensation for each fiscal year, as Transparent Utah's Compensation Downloader loads it (a GET to
// the site's query service, `getEntityCompensation`, for entity 571), 2 seconds apart, and the
// page's own list of entities.
//
// Like the State's files (pipeline/payroll/ut/fetch.ts), the City's carry each employee's name on
// every pay line ("employee_name"), with no employee ID, and nothing on the site sums them, so they
// must stream through. They are never stored as published: `withoutNames` rewrites each answer as
// it arrives, into CSV without the name, putting in its place the line's own number and the number
// of the first line in the same year with the same name (the person key). The names live only in one
// map in memory while a year streams, and are gone when it ends. The cached file, the manifest's
// sha256 and everything after are of the rewritten file; no name is written to disk.
import { spawn } from "node:child_process";
import type { RawFileEntry } from "../../lib/manifest.ts";
import { userAgent } from "../../lib/useragent.ts";
import { cachePayrollFile, type PayrollFetchOptions } from "../lib/fetch.ts";
// The JSON array reader is the State's; the City's answers have the same shape.
import { jsonArrayObjects } from "../ut/fetch.ts";
import {
  compensationUrl,
  entitiesUrl,
  SLC,
  SLC_COLUMNS,
  SLC_HELD_BACK,
  SLC_YEARS,
} from "./config.ts";

/** The key every pay line carries that names the person, and the columns put in its place. */
export const NAME_KEY = "employee_name";
export const KEY_COLUMNS = ["row", "person", "redacted"] as const;

/**
 * What the City writes in place of a name it withholds. "REDACTED" (Transparent Utah's own word)
 * stands on one or two small lines a year through fiscal 2023. From fiscal 2024 the City writes
 * "EMPLOYEE EMPLOYEE" (fiscal 2024 and 2026) or "POLICE POLICE" (fiscal 2025) on the pay lines of a
 * group of police officers, sergeants and lieutenants: $2.3 million to $2.9 million of wages a year
 * under one "name", on a few lines per title, where no named employee is paid more than $520,000.
 * They were found by comparing a hash of the names paid the most with a list of likely placeholders
 * (in fiscal 2024 to 2026 they are the only names whose words repeat that are paid more than
 * $25,000), so no name was read. Their lines are tied together by department and title instead (`redactedKey`).
 */
export const WITHHELD_NAMES: readonly string[] = ["REDACTED", "EMPLOYEE EMPLOYEE", "POLICE POLICE"];

/** The key for a line whose name is withheld: its department and title. */
export const redactedKey = (o: Record<string, unknown>) =>
  `\u0000${["org1", "title"].map((k) => String(o[k] ?? "")).join("\u0000")}`;

const quote = (s: string) => (/[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);

/**
 * CSV text without the name: "row,person,redacted,<SLC_COLUMNS>". Row counts pay lines from 1;
 * person is the row of the first line whose name, spaces collapsed and case ignored, is the same.
 * A withheld name (WITHHELD_NAMES) is tied by department and title instead, and redacted is 1; a
 * blank name ties nothing together: person is the line's own number. A line with a key other than
 * the name and SLC_COLUMNS, or without one of them, stops the download, so a new column (another
 * name, an ID) can't slip through. The City writes names "FIRST LAST"; a name of one word that isn't
 * a known placeholder may be a new placeholder that would tie many people together, so it stops the
 * download too (without saying the name). run.ts adds the other guard: no one person key may be
 * paid more than SLC.maxPersonWages in a year.
 */
export async function* withoutNames(chunks: AsyncIterable<string>): AsyncGenerator<string> {
  yield `${[...KEY_COLUMNS, ...SLC_COLUMNS].join(",")}\n`;
  const expected = new Set<string>([NAME_KEY, ...SLC_COLUMNS]);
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
    if (name !== "" && !redacted && !name.includes(" "))
      throw new Error(`Line ${row}: a name of one word that is not a known placeholder`);
    const key = redacted ? redactedKey(o) : name;
    let person = row;
    if (key !== "") {
      const seen = firstRow.get(key);
      if (seen === undefined) firstRow.set(key, row);
      else person = seen;
    }
    const cells = SLC_COLUMNS.map((k) => {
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
 * A fetch-shaped download through curl whose body is the answer without names (`withoutNames`).
 * The body errors if curl fails or the JSON ends early, so a cut answer is never cached.
 */
export const strippingFetch: typeof fetch = curlFetch(withoutNames);

/** The same through curl, the text as it comes (the entity list, which holds no names). */
export const plainFetch: typeof fetch = curlFetch(async function* (t) {
  yield* t;
});

export interface SlcRaw {
  years: { year: number; path: string; entry: RawFileEntry }[];
  entities: { path: string; entry: RawFileEntry };
}

export const csvPath = (y: number) => `${SLC.rawDir}/salt-lake-city-${y}.csv`;
export const entitiesPath = `${SLC.rawDir}/entities.json`;

/** Every year the run reads: the held-back years (for the notes) and the published ones. */
export const ALL_YEARS: readonly number[] = [...SLC_HELD_BACK, ...SLC_YEARS];

export async function fetchSaltLakeCity(
  o: PayrollFetchOptions,
  years: readonly number[] = ALL_YEARS,
): Promise<SlcRaw> {
  const opts: PayrollFetchOptions = {
    ...o,
    pauseMs: SLC.pauseMs,
    fetchImpl: o.fetchImpl ?? strippingFetch,
  };
  const out: SlcRaw["years"] = [];
  for (const y of years) {
    const { entry, path } = await cachePayrollFile(
      opts,
      compensationUrl(y),
      csvPath(y),
      `Salt Lake City compensation, fiscal ${y} (Transparent Utah, entity ${SLC.entity}), stored as CSV without the employee_name key (a person key in its place)`,
    );
    out.push({ year: y, path, entry });
  }
  const entities = await cachePayrollFile(
    { ...opts, fetchImpl: o.fetchImpl ?? plainFetch },
    entitiesUrl,
    entitiesPath,
    "Transparent Utah's list of entities and the fiscal years each has compensation for, as the Compensation Downloader loads it",
  );
  return { years: out, entities };
}

// npx tsx pipeline/payroll/saltlakecity/fetch.ts [years...]: download (or verify) the years, and
// record the manifest.
if (process.argv[1]?.endsWith("fetch.ts")) {
  const { payrollRunOptions, writeManifest } = await import("../lib/fetch.ts");
  const o = payrollRunOptions(SLC.code);
  const asked = process.argv
    .slice(2)
    .filter((a) => /^\d{4}$/.test(a))
    .map(Number);
  await fetchSaltLakeCity(o, asked.length > 0 ? asked : ALL_YEARS);
  writeManifest(o, SLC.code);
}
