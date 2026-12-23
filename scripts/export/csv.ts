// Gzipped CSV, written as rows arrive: RFC 4180 quoting, an empty field for null, numbers as
// JavaScript prints them, true and false. Every row is checked against its table's columns (no
// unknown key, no null in a required column, an enumerated column holds one of its values), so a
// typo in an extractor fails the export instead of leaving an empty column.
import { createWriteStream, type WriteStream } from "node:fs";
import { createGzip, type Gzip } from "node:zlib";
import type { Cell, Column, Row } from "./columns.ts";

/** Bytes of CSV text held before they are handed to gzip. */
const CHUNK = 1 << 22;

function field(v: Cell): string {
  if (v === null) return "";
  if (typeof v === "number") return String(v);
  if (typeof v === "boolean") return v ? "true" : "false";
  if (v === "" || /[",\r\n]/.test(v) || v.trim() !== v) return `"${v.replace(/"/g, '""')}"`;
  return v;
}

export class CsvGz {
  rows = 0;
  private parts: string[] = [];
  private held = 0;
  private readonly gzip: Gzip;
  private readonly file: WriteStream;
  private readonly names: readonly string[];
  private readonly known: ReadonlySet<string>;
  private readonly checks: readonly {
    name: string;
    required: boolean;
    values: ReadonlySet<string> | null;
  }[];

  constructor(
    readonly path: string,
    readonly label: string,
    columns: readonly Column[],
  ) {
    this.names = columns.map((c) => c.name);
    this.known = new Set(this.names);
    this.checks = columns
      .filter((c) => c.required === true || c.values !== undefined)
      .map((c) => ({
        name: c.name,
        required: c.required === true,
        values: c.values === undefined ? null : new Set(c.values),
      }));
    this.gzip = createGzip({ level: 6 });
    this.file = createWriteStream(path);
    this.gzip.pipe(this.file);
    this.parts.push(`${this.names.join(",")}\n`);
  }

  /** Adds a row; true when the caller should await flush() before the next. */
  add(row: Row): boolean {
    for (const k in row)
      if (!this.known.has(k)) throw new Error(`export: ${this.label}: unknown column ${k}`);
    for (const c of this.checks) {
      const v = row[c.name] ?? null;
      if (v === null) {
        if (c.required)
          throw new Error(
            `export: ${this.label}: ${c.name} is null (${JSON.stringify(row).slice(0, 300)})`,
          );
      } else if (c.values !== null && !c.values.has(String(v)))
        throw new Error(`export: ${this.label}: ${c.name} "${String(v)}" isn't one of its values`);
    }
    const line = `${this.names.map((n) => field(row[n] ?? null)).join(",")}\n`;
    this.parts.push(line);
    this.held += line.length;
    this.rows++;
    return this.held >= CHUNK;
  }

  async flush(): Promise<void> {
    if (this.parts.length === 0) return;
    const text = this.parts.join("");
    this.parts = [];
    this.held = 0;
    if (!this.gzip.write(text)) await new Promise<void>((r) => this.gzip.once("drain", r));
  }

  async close(): Promise<void> {
    await this.flush();
    await new Promise<void>((resolve, reject) => {
      this.file.once("finish", resolve);
      this.file.once("error", reject);
      this.gzip.end();
    });
  }
}
