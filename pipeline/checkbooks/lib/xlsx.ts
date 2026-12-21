// Stream the rows of an .xlsx workbook one at a time, without loading the workbook into memory and
// without unpacking it to disk. An .xlsx file is a zip of XML parts: this reads the zip's central
// directory, inflates each worksheet part as a stream (node:zlib) and cuts it into <row> elements.
// Shared by North Dakota and Washington. Only what their workbooks use is supported: shared strings, inline strings and
// plain values. The bytes are untrusted: they are parsed as text, never executed.
import { closeSync, openSync, readSync, statSync, createReadStream } from "node:fs";
import { createInflateRaw } from "node:zlib";
import { capture } from "../../../shared/must.ts";

interface ZipEntry {
  name: string;
  method: number;
  compressedSize: number;
  localHeaderOffset: number;
}

function readAt(fd: number, position: number, length: number): Buffer {
  const buf = Buffer.alloc(length);
  const read = readSync(fd, buf, 0, length, position);
  if (read !== length) throw new Error(`Short read at ${position}`);
  return buf;
}

/** The entries of a zip file, from its central directory. */
export function zipEntries(path: string): ZipEntry[] {
  const size = statSync(path).size;
  const fd = openSync(path, "r");
  try {
    const tailLength = Math.min(size, 65_557);
    const tail = readAt(fd, size - tailLength, tailLength);
    let eocd = -1;
    for (let i = tail.length - 22; i >= 0; i--)
      if (tail.readUInt32LE(i) === 0x06054b50) {
        eocd = i;
        break;
      }
    if (eocd < 0) throw new Error(`${path}: not a zip file (no end of central directory)`);
    const count = tail.readUInt16LE(eocd + 10);
    const dirSize = tail.readUInt32LE(eocd + 12);
    const dirOffset = tail.readUInt32LE(eocd + 16);
    if (dirOffset === 0xffffffff) throw new Error(`${path}: zip64 is not supported`);
    const dir = readAt(fd, dirOffset, dirSize);
    const entries: ZipEntry[] = [];
    let p = 0;
    for (let i = 0; i < count; i++) {
      if (dir.readUInt32LE(p) !== 0x02014b50) throw new Error(`${path}: bad central directory`);
      const method = dir.readUInt16LE(p + 10);
      const compressedSize = dir.readUInt32LE(p + 20);
      const nameLength = dir.readUInt16LE(p + 28);
      const extraLength = dir.readUInt16LE(p + 30);
      const commentLength = dir.readUInt16LE(p + 32);
      const localHeaderOffset = dir.readUInt32LE(p + 42);
      const name = dir.toString("utf8", p + 46, p + 46 + nameLength);
      entries.push({ name, method, compressedSize, localHeaderOffset });
      p += 46 + nameLength + extraLength + commentLength;
    }
    return entries;
  } finally {
    closeSync(fd);
  }
}

/** The uncompressed text of one zip entry, as a stream of UTF-8 chunks. */
export function zipEntryText(path: string, entry: ZipEntry): AsyncIterable<string> {
  const fd = openSync(path, "r");
  let start: number;
  try {
    const local = readAt(fd, entry.localHeaderOffset, 30);
    if (local.readUInt32LE(0) !== 0x04034b50) throw new Error(`${path}: bad local header`);
    start = entry.localHeaderOffset + 30 + local.readUInt16LE(26) + local.readUInt16LE(28);
  } finally {
    closeSync(fd);
  }
  if (entry.compressedSize === 0)
    return (async function* () {
      // a stored empty file: no bytes
    })();
  const raw = createReadStream(path, { start, end: start + entry.compressedSize - 1 });
  if (entry.method === 0) {
    raw.setEncoding("utf8");
    return raw;
  }
  if (entry.method !== 8) throw new Error(`${path}: ${entry.name} uses zip method ${entry.method}`);
  const inflate = createInflateRaw();
  raw.on("error", (e) => inflate.destroy(e));
  raw.pipe(inflate);
  inflate.setEncoding("utf8");
  return inflate;
}

async function entryString(path: string, entry: ZipEntry): Promise<string> {
  let text = "";
  for await (const chunk of zipEntryText(path, entry)) text += chunk;
  return text;
}

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };

/** XML text with its character and entity references resolved. */
export function xmlText(s: string): string {
  if (!s.includes("&")) return s;
  return s.replace(/&(#x[0-9a-fA-F]+|#\d+|[a-z]+);/g, (whole, ref: string) => {
    if (ref.startsWith("#x")) return String.fromCodePoint(Number.parseInt(ref.slice(2), 16));
    if (ref.startsWith("#")) return String.fromCodePoint(Number.parseInt(ref.slice(1), 10));
    return ENTITIES[ref] ?? whole;
  });
}

/** The text of every <t> element in a fragment (a shared string or an inline string), joined. */
function textRuns(fragment: string): string {
  let out = "";
  for (const m of fragment.matchAll(/<t(?:\s[^>]*)?>([^<]*)<\/t>/g)) out += capture(m, 1);
  return xmlText(out);
}

/** Column index (0-based) of a cell reference's letters: "A" → 0, "L" → 11, "AA" → 26. */
export function columnIndex(letters: string): number {
  let n = 0;
  for (const ch of letters) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n - 1;
}

export interface SheetRow {
  sheet: string;
  /** The row number in its sheet (1-based). */
  row: number;
  /** Cell texts by column; missing cells are "". Numbers are as written in the XML. */
  cells: string[];
}

const CELL = /<c r="([A-Z]+)\d+"([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g;

function parseRow(xml: string, shared: readonly string[]): string[] {
  const cells: string[] = [];
  for (const m of xml.matchAll(CELL)) {
    const col = columnIndex(capture(m, 1));
    const attrs = capture(m, 2);
    const body = m[3] ?? "";
    const type = /\st="([^"]+)"/.exec(attrs)?.[1] ?? "n";
    let value: string;
    if (type === "inlineStr") value = textRuns(body);
    else {
      const v = /<v>([^<]*)<\/v>/.exec(body)?.[1] ?? "";
      if (type === "s") {
        const s = shared[Number.parseInt(v, 10)];
        if (s === undefined) throw new Error(`Shared string ${v} out of range`);
        value = s;
      } else value = xmlText(v);
    }
    while (cells.length < col) cells.push("");
    cells[col] = value;
  }
  return cells;
}

/**
 * Every row of every worksheet, in workbook order (the order of the sheet tabs), as text cells.
 * Memory use is the shared-string table plus one chunk of XML.
 */
export async function* xlsxRows(path: string): AsyncGenerator<SheetRow> {
  const entries = zipEntries(path);
  const byName = new Map(entries.map((e) => [e.name, e]));
  const part = (name: string) => {
    const e = byName.get(name);
    if (!e) throw new Error(`${path}: no ${name}`);
    return e;
  };
  const sharedEntry = byName.get("xl/sharedStrings.xml");
  const shared: string[] = [];
  if (sharedEntry) {
    const xml = await entryString(path, sharedEntry);
    for (const m of xml.matchAll(/<si>([\s\S]*?)<\/si>|<si\/>/g)) shared.push(textRuns(m[1] ?? ""));
  }
  const workbook = await entryString(path, part("xl/workbook.xml"));
  const rels = await entryString(path, part("xl/_rels/workbook.xml.rels"));
  const targets = new Map<string, string>();
  for (const m of rels.matchAll(/<Relationship\s[^>]*>/g)) {
    const id = /\sId="([^"]+)"/.exec(m[0])?.[1];
    const target = /\sTarget="([^"]+)"/.exec(m[0])?.[1];
    if (id && target) targets.set(id, target.replace(/^\/?(xl\/)?/, "xl/"));
  }
  const sheets = [...workbook.matchAll(/<sheet\s[^>]*>/g)].map((m) => ({
    name: xmlText(/\sname="([^"]*)"/.exec(m[0])?.[1] ?? ""),
    target: targets.get(/\sr:id="([^"]+)"/.exec(m[0])?.[1] ?? "") ?? "",
  }));
  for (const sheet of sheets) {
    const entry =
      byName.get(sheet.target) ??
      entries.find((e) => e.name.toLowerCase() === sheet.target.toLowerCase());
    if (!entry) throw new Error(`${path}: sheet ${sheet.name} has no part ${sheet.target}`);
    let rest = "";
    for await (const chunk of zipEntryText(path, entry)) {
      rest += chunk;
      let end = rest.indexOf("</row>");
      let from = 0;
      while (end >= 0) {
        const open = rest.lastIndexOf("<row ", end);
        if (open < from) throw new Error(`${path}: ${sheet.name}: </row> without <row>`);
        const head = rest.slice(open, rest.indexOf(">", open));
        const row = Number.parseInt(/\sr="(\d+)"/.exec(head)?.[1] ?? "0", 10);
        yield { sheet: sheet.name, row, cells: parseRow(rest.slice(open, end), shared) };
        from = end + 6;
        end = rest.indexOf("</row>", from);
      }
      rest = rest.slice(from);
    }
    if (/<row[\s>]/.test(rest)) throw new Error(`${path}: ${sheet.name} ends inside a row`);
  }
}

/** Calendar date (YYYY-MM-DD) of an Excel serial day number (1900 date system). */
export function excelDate(serial: string): string {
  const n = Number(serial);
  if (!Number.isFinite(n) || n < 1) throw new Error(`Not an Excel date: "${serial}"`);
  return new Date(Date.UTC(1899, 11, 30) + Math.floor(n) * 86_400_000).toISOString().slice(0, 10);
}
