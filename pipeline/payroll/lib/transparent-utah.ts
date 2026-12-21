// Transparent Utah's compensation files (the State's and Salt Lake City's): JSON arrays of pay
// lines, each carrying the employee's name ("employee_name") and no employee ID, with nothing on
// the site that sums them, so they must stream through. They are never stored as published:
// `namesStripper` rewrites each answer as it arrives, into CSV without the name, putting in its
// place the line's own number and the number of the first line in the same file with the same name
// (the person key, as `min(row) OVER (PARTITION BY name)` would give on a server). The names live
// only in one map in memory while a file streams, and are gone when it ends. The cached file, the
// manifest's sha256 and everything after are of the rewritten file; no name is written to disk.
import type { RawFileEntry } from "../../lib/manifest.ts";
import { curl, textTransform, type Transport } from "../../lib/fetch/index.ts";
import { scalarText } from "../../../shared/must.ts";
import { cachePayrollFile, type PayrollFetchOptions } from "./fetch.ts";

/** The key every pay line carries that names the person, and the columns put in its place. */
export const NAME_KEY = "employee_name";
export const KEY_COLUMNS = ["row", "person", "redacted"] as const;

/** Where the reader is: before the array, between objects, inside one, after the array. */
type ReadState = "start" | "between" | "object" | "end";
// Typed as the union, so the checks in the loop aren't narrowed to the first value.
const START: ReadState = "start";

const isRecord = (v: unknown): v is Record<string, unknown> =>
  v !== null && typeof v === "object" && !Array.isArray(v);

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
  let state = START;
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
          const value: unknown = JSON.parse(buf);
          buf = "";
          state = "between";
          if (!isRecord(value)) throw new Error("A pay line that is not an object");
          yield value;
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

/** How a publisher's files name people, and what they put in place of a name they withhold. */
export interface NameRules {
  /** The columns kept, in order, after the key columns. */
  columns: readonly string[];
  /** What the publisher writes in place of a name it withholds (upper case). */
  withheld: readonly string[];
  /** The fields that tie together the lines of a withheld name instead (agency, title, ...). */
  withheldKey: readonly string[];
  /**
   * Whether a name has the shape every real name has ("LAST, FIRST"); one that doesn't may be a
   * new placeholder that would tie many people together, so it stops the download, saying `odd`
   * (never the name).
   */
  isName: (name: string) => boolean;
  odd: string;
}

/**
 * CSV text without the name: "row,person,redacted,<columns>". Row counts pay lines from 1; person
 * is the row of the first line whose name, spaces collapsed and case ignored, is the same. A
 * withheld name is tied by `withheldKey` instead, and redacted is 1; a blank name ties nothing
 * together: person is the line's own number. A line with a key other than the name and the
 * columns, or without one of them, stops the download, so a new column (another name, an ID)
 * can't slip through.
 */
export function namesStripper(
  rules: NameRules,
): (chunks: AsyncIterable<string>) => AsyncGenerator<string> {
  const withheldKey = (o: Record<string, unknown>) =>
    `\u0000${rules.withheldKey.map((k) => scalarText(o[k] ?? "", k)).join("\u0000")}`;
  return async function* withoutNames(chunks) {
    yield `${[...KEY_COLUMNS, ...rules.columns].join(",")}\n`;
    const expected = new Set<string>([NAME_KEY, ...rules.columns]);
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
      const redacted = rules.withheld.includes(name);
      if (name !== "" && !redacted && !rules.isName(name))
        throw new Error(`Line ${row}: ${rules.odd}`);
      const key = redacted ? withheldKey(o) : name;
      let person = row;
      if (key !== "") {
        const seen = firstRow.get(key);
        if (seen === undefined) firstRow.set(key, row);
        else person = seen;
      }
      const cells = rules.columns.map((k) => {
        const v = o[k];
        if (v === null || v === undefined) return "";
        return scalarText(v, `line ${row}'s ${k}`);
      });
      yield `${[String(row), String(person), redacted ? "1" : "0", ...cells].map(quote).join(",")}\n`;
    }
  };
}

/** The cached years without names, and the site's list of entities. */
export interface TransparentUtahFiles {
  years: { year: number; path: string; entry: RawFileEntry }[];
  entities: { path: string; entry: RawFileEntry };
}

/**
 * Each year's compensation through curl, its body the answer without names (the names never reach
 * the disk; the body errors if curl fails or the JSON ends early, so a cut answer is never cached),
 * and the entity list as it comes (it holds no names), `pauseMs` apart.
 */
export async function fetchTransparentUtah(
  o: PayrollFetchOptions,
  from: {
    years: readonly number[];
    pauseMs: number;
    stripper: (chunks: AsyncIterable<string>) => AsyncGenerator<string>;
    year: (y: number) => { url: string; path: string; label: string };
    entities: { url: string; path: string; label: string };
  },
): Promise<TransparentUtahFiles> {
  const stripping: Transport = curl({ transform: textTransform(from.stripper) });
  const opts: PayrollFetchOptions = {
    ...o,
    pauseMs: from.pauseMs,
    transport: o.transport ?? stripping,
  };
  const years: TransparentUtahFiles["years"] = [];
  for (const y of from.years) {
    const f = from.year(y);
    const { entry, path } = await cachePayrollFile(opts, f.url, f.path, f.label);
    years.push({ year: y, path, entry });
  }
  const entities = await cachePayrollFile(
    { ...opts, transport: o.transport ?? curl() },
    from.entities.url,
    from.entities.path,
    from.entities.label,
  );
  return { years, entities };
}
