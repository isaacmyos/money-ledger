// Read the cell text of one worksheet from an .xlsx file, without a spreadsheet dependency.
// Census tables are plain values (numbers and shared strings), which is all this handles.
import { readZip, type ZipEntry } from "./zip.ts";

export interface SheetRow {
  row: number;
  cells: Map<string, string>; // column letters ("A", "AB") -> cell text
}

function decodeXml(text: string): string {
  return text
    .replace(/&#x([0-9a-f]+);/gi, (_, hex: string) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec: string) => String.fromCodePoint(parseInt(dec, 10)))
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, "&");
}

function textRuns(xml: string): string {
  return [...xml.matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)].map((m) => decodeXml(m[1]!)).join("");
}

function entryText(entries: ZipEntry[], name: string): string | null {
  const entry = entries.find((e) => e.name === name);
  return entry ? entry.read().toString("utf8") : null;
}

function firstSheetPath(entries: ZipEntry[]): string {
  const workbook = entryText(entries, "xl/workbook.xml");
  const rels = entryText(entries, "xl/_rels/workbook.xml.rels");
  if (!workbook || !rels) throw new Error("Not an xlsx workbook");
  const rid = /<sheet\b[^>]*\br:id="([^"]+)"/.exec(workbook)?.[1];
  const relTag = [...rels.matchAll(/<Relationship\b[^>]*>/g)]
    .map((m) => m[0])
    .find((tag) => tag.includes(`Id="${rid}"`));
  const target = relTag ? /Target="([^"]+)"/.exec(relTag)?.[1] : undefined;
  if (!target) throw new Error("Workbook has no first sheet");
  return target.startsWith("/") ? target.slice(1) : `xl/${target}`;
}

/** Every non-empty row of the workbook's first sheet. */
export function readFirstSheet(bytes: Buffer): SheetRow[] {
  const entries = readZip(bytes);
  const shared = entryText(entries, "xl/sharedStrings.xml");
  const strings = shared
    ? [...shared.matchAll(/<si>([\s\S]*?)<\/si>/g)].map((m) => textRuns(m[1]!))
    : [];
  const sheet = entryText(entries, firstSheetPath(entries));
  if (!sheet) throw new Error("First sheet is missing");

  const rows: SheetRow[] = [];
  for (const rowMatch of sheet.matchAll(/<row\b([^>]*)>([\s\S]*?)<\/row>/g)) {
    const rowNumber = Number(/\br="(\d+)"/.exec(rowMatch[1]!)?.[1]);
    const cells = new Map<string, string>();
    for (const c of rowMatch[2]!.matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const attrs = c[1]!;
      const inner = c[2] ?? "";
      const column = /\br="([A-Z]+)\d+"/.exec(attrs)?.[1];
      if (!column) continue;
      const type = /\bt="(\w+)"/.exec(attrs)?.[1];
      const raw = /<v>([\s\S]*?)<\/v>/.exec(inner)?.[1];
      let value: string;
      if (type === "s" && raw !== undefined) value = strings[Number(raw)] ?? "";
      else if (type === "inlineStr") value = textRuns(inner);
      else value = raw === undefined ? "" : decodeXml(raw);
      if (value !== "") cells.set(column, value);
    }
    if (cells.size > 0) rows.push({ row: rowNumber, cells });
  }
  return rows;
}

export function columnNumber(letters: string): number {
  let n = 0;
  for (const ch of letters) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n;
}

export function columnLetters(n: number): string {
  let s = "";
  for (let rest = n; rest > 0; rest = Math.floor((rest - 1) / 26)) {
    s = String.fromCharCode(65 + ((rest - 1) % 26)) + s;
  }
  return s;
}
