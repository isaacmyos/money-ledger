import { closeSync, openSync, readSync } from "node:fs";

/** The first `n` bytes of a file as text: enough to tell a CSV from an error page. */
export function firstBytes(path: string, n: number): string {
  const fd = openSync(path, "r");
  try {
    const buf = Buffer.alloc(n);
    const read = readSync(fd, buf, 0, n, 0);
    return buf.subarray(0, read).toString("utf8");
  } finally {
    closeSync(fd);
  }
}
