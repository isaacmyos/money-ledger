// A faster CSV row reader for Open FI$Cal's files (about 1.4 GB and 3.8 million lines a month).
// It reads a line at a time and splits it with indexOf instead of looking at every character, so
// a month streams at network speed on one core. It follows RFC 4180 like lib/csv-stream.ts
// (quoted fields, doubled quotes, CRLF or LF, a byte-order mark, newlines inside quotes) and
// refuses anything else, such as text after a closing quote; tests/checkbooks/ca.test.ts checks
// that both readers give the same rows.

/** Fields of one line, or null when the line ends inside a quoted field (a newline in a value). */
export function splitCsvLine(line: string): string[] | null {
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
        field += line.slice(j, q);
        i = q + 1;
        break;
      }
      out.push(field);
      if (i >= n) return out;
      if (line.charCodeAt(i) !== 44)
        throw new Error(`CSV: text after a closing quote at column ${i}: ${line.slice(0, 200)}`);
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

/** Rows of fields from a stream of bytes or text. Blank lines are skipped. */
export async function* fastCsvRows(
  chunks: AsyncIterable<Uint8Array | string>,
): AsyncGenerator<string[]> {
  const decoder = new TextDecoder("utf-8", { fatal: false });
  let carry = "";
  let first = true;
  let open = ""; // a line that ended inside quotes, waiting for its continuation
  const emit = function* (rawLine: string): Generator<string[]> {
    const line = rawLine.endsWith("\r") ? rawLine.slice(0, -1) : rawLine;
    const text = open === "" ? line : `${open}\n${line}`;
    const row = splitCsvLine(text);
    if (row === null) {
      open = text;
      return;
    }
    open = "";
    if (row.length > 1 || row[0] !== "") yield row;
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
