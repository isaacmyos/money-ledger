import { createHash } from "node:crypto";

/** Hex sha256 of raw bytes or text, the fingerprint recorded for every source file. */
export function sha256Hex(data: Uint8Array | string): string {
  return createHash("sha256").update(data).digest("hex");
}
