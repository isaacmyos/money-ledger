// A zip archive written as a stream, the same bytes for the same files: entries in the order
// given, every timestamp the bundle's date, no extra fields. Files already compressed (gzip,
// Parquet) are stored; the rest are deflated. Sizes go in a data descriptor after each entry, so
// no file is held in memory. Without ZIP64, every offset and size must stay under 4 GB; the
// bundles stay under 2 GB (GitHub's limit for a release asset), and the writer refuses past 4 GB.
import { createReadStream, createWriteStream } from "node:fs";
import { once } from "node:events";
import { constants, createDeflateRaw, crc32 } from "node:zlib";
import { firstItems } from "../../shared/must.ts";

const LIMIT = 0xffffffff;

interface Entry {
  name: string;
  crc: number;
  compressed: number;
  size: number;
  method: number;
  offset: number;
}

function dosTime(isoDate: string): { time: number; date: number } {
  const [y, m, d] = firstItems(isoDate.split("-").map(Number), 3);
  return { time: 0, date: ((y - 1980) << 9) | (m << 5) | d };
}

const STORED = /\.(gz|parquet|zip|png|jpg)$/;

/** A stream's chunks, as the Buffers a stream without an encoding gives. */
async function* chunks(stream: AsyncIterable<unknown>): AsyncGenerator<Buffer> {
  for await (const chunk of stream) {
    if (!Buffer.isBuffer(chunk)) throw new Error("zip: a stream gave text, not bytes");
    yield chunk;
  }
}

/** Writes `files` ([path in the archive, path on disk]) to `out`; returns its size in bytes. */
export async function writeZip(
  out: string,
  files: readonly (readonly [string, string])[],
  isoDate: string,
): Promise<number> {
  const stream = createWriteStream(out);
  let offset = 0;
  const write = async (b: Buffer): Promise<void> => {
    offset += b.length;
    if (!stream.write(b)) await once(stream, "drain");
  };
  const { time, date } = dosTime(isoDate);
  const entries: Entry[] = [];
  for (const [name, path] of files) {
    const method = STORED.test(name) ? 0 : 8;
    const nameBytes = Buffer.from(name, "utf8");
    const start = offset;
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0x0808, 6); // sizes in a data descriptor; UTF-8 names
    local.writeUInt16LE(method, 8);
    local.writeUInt16LE(time, 10);
    local.writeUInt16LE(date, 12);
    local.writeUInt16LE(nameBytes.length, 26);
    await write(local);
    await write(nameBytes);
    let crc = 0;
    let size = 0;
    let compressed = 0;
    const source = createReadStream(path, { highWaterMark: 1 << 20 });
    if (method === 0) {
      for await (const chunk of chunks(source)) {
        crc = crc32(chunk, crc);
        size += chunk.length;
        compressed += chunk.length;
        await write(chunk);
      }
    } else {
      const deflate = createDeflateRaw({ level: constants.Z_BEST_COMPRESSION });
      const pump = (async () => {
        for await (const chunk of chunks(source)) {
          crc = crc32(chunk, crc);
          size += chunk.length;
          if (!deflate.write(chunk)) await once(deflate, "drain");
        }
        deflate.end();
      })();
      for await (const chunk of chunks(deflate)) {
        compressed += chunk.length;
        await write(chunk);
      }
      await pump;
    }
    if (size > LIMIT || offset > LIMIT)
      throw new Error(`zip: ${name} passes 4 GB; ZIP64 isn't written`);
    const descriptor = Buffer.alloc(16);
    descriptor.writeUInt32LE(0x08074b50, 0);
    descriptor.writeUInt32LE(crc >>> 0, 4);
    descriptor.writeUInt32LE(compressed, 8);
    descriptor.writeUInt32LE(size, 12);
    await write(descriptor);
    entries.push({ name, crc: crc >>> 0, compressed, size, method, offset: start });
  }
  const dirStart = offset;
  for (const e of entries) {
    const nameBytes = Buffer.from(e.name, "utf8");
    const h = Buffer.alloc(46);
    h.writeUInt32LE(0x02014b50, 0);
    h.writeUInt16LE(0x031e, 4); // made by: Unix, version 3.0
    h.writeUInt16LE(20, 6);
    h.writeUInt16LE(0x0808, 8);
    h.writeUInt16LE(e.method, 10);
    h.writeUInt16LE(time, 12);
    h.writeUInt16LE(date, 14);
    h.writeUInt32LE(e.crc, 16);
    h.writeUInt32LE(e.compressed, 20);
    h.writeUInt32LE(e.size, 24);
    h.writeUInt16LE(nameBytes.length, 28);
    h.writeUInt32LE((0o100644 << 16) >>> 0, 38); // a regular file, rw-r--r--
    h.writeUInt32LE(e.offset, 42);
    await write(h);
    await write(nameBytes);
  }
  const dirSize = offset - dirStart;
  if (offset > LIMIT || entries.length > 0xffff)
    throw new Error("zip: past what a zip without ZIP64 holds");
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(dirSize, 12);
  end.writeUInt32LE(dirStart, 16);
  await write(end);
  stream.end();
  await once(stream, "finish");
  return offset;
}
