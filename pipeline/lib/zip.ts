// A small in-memory zip reader (stored and deflate entries), enough for Census .zip and .xlsx
// files. Nothing is written to disk, so entry names can't escape a folder, and every entry has a
// size cap so a hostile archive can't exhaust memory.
import { inflateRawSync } from "node:zlib";
import { firstOf } from "../../shared/must.ts";

const EOCD = 0x06054b50;
const CENTRAL = 0x02014b50;
const LOCAL = 0x04034b50;
const MAX_ENTRY_BYTES = 512 * 1024 * 1024;

export interface ZipEntry {
  name: string;
  compressedSize: number;
  size: number;
  read(): Buffer;
}

function findEndOfCentralDirectory(buf: Buffer): number {
  const stop = Math.max(0, buf.length - 0xffff - 22);
  for (let i = buf.length - 22; i >= stop; i--) {
    if (buf.readUInt32LE(i) === EOCD) return i;
  }
  throw new Error("Not a zip file (no end-of-central-directory record)");
}

export function readZip(buf: Buffer): ZipEntry[] {
  const eocd = findEndOfCentralDirectory(buf);
  const count = buf.readUInt16LE(eocd + 10);
  let offset = buf.readUInt32LE(eocd + 16);
  if (count === 0xffff || offset === 0xffffffff)
    throw new Error("ZIP64 archives are not supported");

  const entries: ZipEntry[] = [];
  for (let n = 0; n < count; n++) {
    if (buf.readUInt32LE(offset) !== CENTRAL) throw new Error("Corrupt zip central directory");
    const method = buf.readUInt16LE(offset + 10);
    const compressedSize = buf.readUInt32LE(offset + 20);
    const size = buf.readUInt32LE(offset + 24);
    const nameLength = buf.readUInt16LE(offset + 28);
    const extraLength = buf.readUInt16LE(offset + 30);
    const commentLength = buf.readUInt16LE(offset + 32);
    const localOffset = buf.readUInt32LE(offset + 42);
    const name = buf.subarray(offset + 46, offset + 46 + nameLength).toString("utf8");
    offset += 46 + nameLength + extraLength + commentLength;

    if (name.endsWith("/")) continue;
    if (size > MAX_ENTRY_BYTES) throw new Error(`Zip entry ${name} is too large (${size} bytes)`);
    entries.push({
      name,
      compressedSize,
      size,
      read: () => {
        if (buf.readUInt32LE(localOffset) !== LOCAL) throw new Error(`Corrupt zip entry ${name}`);
        const start =
          localOffset +
          30 +
          buf.readUInt16LE(localOffset + 26) +
          buf.readUInt16LE(localOffset + 28);
        const data = buf.subarray(start, start + compressedSize);
        const out =
          method === 0
            ? Buffer.from(data)
            : method === 8
              ? inflateRawSync(data, { maxOutputLength: MAX_ENTRY_BYTES })
              : null;
        if (out === null) throw new Error(`Zip entry ${name} uses unsupported method ${method}`);
        if (out.length !== size) throw new Error(`Zip entry ${name} has the wrong size`);
        return out;
      },
    });
  }
  return entries;
}

/** The one entry whose base name matches `pattern`; fails if there are none or several. */
export function findEntry(entries: ZipEntry[], pattern: RegExp): ZipEntry {
  const matches = entries.filter((e) => pattern.test(e.name.split("/").pop() ?? ""));
  if (matches.length !== 1) {
    const names = entries.map((e) => e.name).join(", ");
    throw new Error(
      `Expected one zip entry matching ${pattern}, found ${matches.length}: ${names}`,
    );
  }
  return firstOf(matches);
}
