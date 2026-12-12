// A CSV row reader for the Arizona downloads. The files follow RFC 4180 (quoted fields, doubled
// quotes, CRLF or LF, newlines inside quotes) except that some text fields escape a quote with a
// backslash instead of doubling it (FY2018: `"OFC DEPOT 1/2\" RING BINDERS"`), and a few leave a
// quote bare inside a quoted field (FY2021: `"IU NB"?"`). Each line is split the RFC way first; when
// that fails or gives the wrong number of fields, it is split again with `\"` read as a quote, and
// then with a quote that is not followed by a comma or the end of the line read as text. A line
// that no reading splits into the header's width is an error, so a misread line cannot shift
// amounts into the wrong column. It reads a line at a time and splits
// with indexOf, so multi-gigabyte files stream on one core (the approach of ca/fast-csv.ts).

/** Fields of one line; null when it ends inside a quoted field; "bad" when it cannot be split. */
export type SplitMode = "rfc" | "backslash" | "bare";

export function splitLine(line: string, mode: SplitMode): string[] | null | "bad" {
  const out: string[] = [];
  const n = line.length;
  let i = 0;
  for (;;) {
    if (i < n && line.charCodeAt(i) === 34) {
      let field = "";
      let j = i + 1;
      for (;;) {
        const q = line.indexOf('"', j);
        if (q < 0) return null;
        if (line.charCodeAt(q + 1) === 34) {
          field += line.slice(j, q + 1);
          j = q + 2;
          continue;
        }
        if (mode === "backslash" && q > j - 1 && line.charCodeAt(q - 1) === 92) {
          field += `${line.slice(j, q - 1)}"`;
          j = q + 1;
          continue;
        }
        if (mode === "bare" && q + 1 < n && line.charCodeAt(q + 1) !== 44) {
          field += line.slice(j, q + 1);
          j = q + 1;
          continue;
        }
        field += line.slice(j, q);
        i = q + 1;
        break;
      }
      out.push(field);
      if (i >= n) return out;
      if (line.charCodeAt(i) !== 44) return "bad";
      i += 1;
    } else {
      const c = line.indexOf(",", i);
      if (c < 0) {
        out.push(line.slice(i));
        return out;
      }
      out.push(line.slice(i, c));
      i = c + 1;
    }
  }
}

/** One line (or a line joined with its continuation) as fields of the expected width. */
function splitRow(text: string, width: number): [string[], SplitMode] | null | "bad" {
  let open = false;
  for (const mode of ["rfc", "backslash", "bare"] as const) {
    const row = splitLine(text, mode);
    if (Array.isArray(row) && (width === 0 || row.length === width)) return [row, mode];
    if (row === null) open = true;
  }
  return open ? null : "bad";
}

export interface RowStats {
  /** Lines read with backslash-escaped quotes. */
  backslashLines: number;
  /** Lines read with a bare quote inside a quoted field. */
  bareQuoteLines: number;
}

/**
 * Rows of fields from a stream of bytes. The first row (the header) sets the width every later row
 * must have. Blank lines are skipped. `stats` counts the lines that needed another reading.
 */
export async function* azCsvRows(
  chunks: AsyncIterable<Uint8Array | string>,
  stats: RowStats = { backslashLines: 0, bareQuoteLines: 0 },
): AsyncGenerator<string[]> {
  const decoder = new TextDecoder("utf-8", { fatal: false });
  let carry = "";
  let first = true;
  let open = "";
  let width = 0;
  let lineNo = 0;
  const emit = function* (rawLine: string): Generator<string[]> {
    lineNo += 1;
    const line = rawLine.endsWith("\r") ? rawLine.slice(0, -1) : rawLine;
    const text = open === "" ? line : `${open}\n${line}`;
    if (open === "" && text === "") return;
    const split = splitRow(text, width);
    if (split === null) {
      if (text.length > 1_000_000) throw new Error(`CSV: unterminated quote near line ${lineNo}`);
      open = text;
      return;
    }
    if (split === "bad")
      throw new Error(
        `CSV: line ${lineNo} does not split into ${width} fields: ${text.slice(0, 300)}`,
      );
    const [row, mode] = split;
    if (mode === "backslash") stats.backslashLines += 1;
    if (mode === "bare") stats.bareQuoteLines += 1;
    open = "";
    if (width === 0) width = row.length;
    yield row;
  };
  for await (const chunk of chunks) {
    let text = typeof chunk === "string" ? chunk : decoder.decode(chunk, { stream: true });
    if (first && text.length > 0) {
      if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
      first = false;
    }
    text = carry + text;
    let start = 0;
    for (;;) {
      const nl = text.indexOf("\n", start);
      if (nl < 0) break;
      yield* emit(text.slice(start, nl));
      start = nl + 1;
    }
    carry = text.slice(start);
  }
  carry += decoder.decode();
  if (carry !== "") yield* emit(carry);
  if (open !== "") throw new Error("CSV ends inside a quoted field");
}
