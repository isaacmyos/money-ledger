// Read one named worksheet of an .xlsx file as rows of text keyed by the header row.
//
// pipeline/lib/xlsx.ts reads only a workbook's first sheet, and the Census government units list
// keeps dependent school systems on its fourth. This is a stopgap until lib offers a named-sheet
// reader (requested in docs/requests.md); it handles the same plain cells (shared strings, inline
// strings and numbers) and nothing more.
import { columnNumber } from "../lib/xlsx.ts";
import { readZip, type ZipEntry } from "../lib/zip.ts";
import { capture } from "../../shared/must.ts";

const decode = (text: string) =>
  text
    .replace(/&#x([0-9a-f]+);/gi, (_, hex: string) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec: string) => String.fromCodePoint(parseInt(dec, 10)))
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, "&");

const runs = (xml: string) =>
  [...xml.matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)].map((m) => decode(capture(m, 1))).join("");

function text(entries: ZipEntry[], name: string): string {
  const entry = entries.find((e) => e.name === name);
  if (!entry) throw new Error(`Workbook has no ${name}`);
  return entry.read().toString("utf8");
}

function sheetPath(entries: ZipEntry[], sheetName: string): string {
  const workbook = text(entries, "xl/workbook.xml");
  const tag = [...workbook.matchAll(/<sheet\b[^>]*>/g)]
    .map((m) => m[0])
    .find((t) => decode(/\bname="([^"]*)"/.exec(t)?.[1] ?? "") === sheetName);
  const rid = tag ? /\br:id="([^"]+)"/.exec(tag)?.[1] : undefined;
  const rel = [...text(entries, "xl/_rels/workbook.xml.rels").matchAll(/<Relationship\b[^>]*>/g)]
    .map((m) => m[0])
    .find((t) => t.includes(`Id="${rid}"`));
  const target = rel ? /Target="([^"]+)"/.exec(rel)?.[1] : undefined;
  if (!rid || !target) throw new Error(`Workbook has no sheet named ${sheetName}`);
  return target.startsWith("/") ? target.slice(1) : `xl/${target}`;
}

export function readSheetRecords(bytes: Buffer, sheetName: string): Record<string, string>[] {
  const entries = readZip(bytes);
  const shared = entries.some((e) => e.name === "xl/sharedStrings.xml")
    ? [...text(entries, "xl/sharedStrings.xml").matchAll(/<si>([\s\S]*?)<\/si>/g)].map((m) =>
        runs(capture(m, 1)),
      )
    : [];
  const rows: Map<number, string>[] = [];
  for (const row of text(entries, sheetPath(entries, sheetName)).matchAll(
    /<row\b[^>]*>([\s\S]*?)<\/row>/g,
  )) {
    const cells = new Map<number, string>();
    for (const c of capture(row, 1).matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const column = /\br="([A-Z]+)\d+"/.exec(capture(c, 1))?.[1];
      if (!column) continue;
      const type = /\bt="(\w+)"/.exec(capture(c, 1))?.[1];
      const raw = /<v>([\s\S]*?)<\/v>/.exec(c[2] ?? "")?.[1];
      const value =
        type === "s" && raw !== undefined
          ? (shared[Number(raw)] ?? "")
          : type === "inlineStr"
            ? runs(c[2] ?? "")
            : raw === undefined
              ? ""
              : decode(raw);
      cells.set(columnNumber(column), value);
    }
    rows.push(cells);
  }
  const [header, ...body] = rows;
  if (!header) throw new Error(`Sheet ${sheetName} is empty`);
  return body.map((cells) =>
    Object.fromEntries([...header].map(([col, name]) => [name, cells.get(col) ?? ""])),
  );
}
