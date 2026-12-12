// Read CSV records one at a time from a file of any size (RFC 4180: quoted fields, doubled quotes,
// newlines inside quotes, CRLF or LF, an optional byte-order mark). Memory use is one record.
import { createReadStream } from "node:fs";

/** Rows of fields from a stream of text chunks. */
export async function* csvRows(chunks: AsyncIterable<string>): AsyncGenerator<string[]> {
  let row: string[] = [];
  let field = "";
  let quoted = false;
  let pendingQuote = false; // a quote seen inside a quoted field: either a doubled quote or the end
  let pendingCR = false;
  let first = true;
  for await (let chunk of chunks) {
    if (first) {
      if (chunk.charCodeAt(0) === 0xfeff) chunk = chunk.slice(1);
      first = false;
    }
    for (let i = 0; i < chunk.length; i++) {
      const ch = chunk[i]!;
      if (pendingCR) {
        pendingCR = false;
        if (ch === "\n") continue;
      }
      if (pendingQuote) {
        pendingQuote = false;
        if (ch === '"') {
          field += '"';
          continue;
        }
        quoted = false;
      }
      if (quoted) {
        if (ch === '"') pendingQuote = true;
        else field += ch;
      } else if (ch === '"') quoted = true;
      else if (ch === ",") {
        row.push(field);
        field = "";
      } else if (ch === "\n" || ch === "\r") {
        pendingCR = ch === "\r";
        row.push(field);
        if (row.length > 1 || row[0] !== "") yield row;
        row = [];
        field = "";
      } else field += ch;
    }
  }
  if (quoted && !pendingQuote) throw new Error("CSV ends inside a quoted field");
  if (field !== "" || row.length > 0) {
    row.push(field);
    if (row.length > 1 || row[0] !== "") yield row;
  }
}

/** Records keyed by the header row, from a stream of text chunks. */
export async function* csvRecords(
  chunks: AsyncIterable<string>,
): AsyncGenerator<Record<string, string>> {
  let header: string[] | null = null;
  for await (const row of csvRows(chunks)) {
    if (!header) {
      header = row.map((h) => h.trim());
      continue;
    }
    const record: Record<string, string> = {};
    header.forEach((h, i) => (record[h] = row[i] ?? ""));
    yield record;
  }
}

/** Records from a CSV file on disk, streamed. */
export function csvFileRecords(path: string): AsyncGenerator<Record<string, string>> {
  return csvRecords(createReadStream(path, { encoding: "utf8", highWaterMark: 1 << 20 }));
}
