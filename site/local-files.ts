// The states' local-government files (data/local/<fips>.json), read when a page needs one rather
// than all at once: together they are about 65 MB of JSON and 200 MB in memory, more than the
// rest of the site's data. The loader checks every file against its schema first (load.ts), so a
// broken file still stops the build before anything renders; after that each file is read again
// on first use, and only the last few read are kept. The build and the tests go state by state,
// so each state is read about three times a build (its pages, the table's JSON, Ask AI's file).
import { readFileSync } from "node:fs";
import type { LocalFile } from "../schema/local.ts";

/** Files kept in memory at once. */
const KEEP = 2;

export class LocalFiles implements ReadonlyMap<string, LocalFile> {
  private readonly kept = new Map<string, LocalFile>();

  /** `paths`: state id -> path of a file that already passed its schema. */
  constructor(private readonly paths: ReadonlyMap<string, string>) {}

  get size(): number {
    return this.paths.size;
  }

  has(id: string): boolean {
    return this.paths.has(id);
  }

  get(id: string): LocalFile | undefined {
    const path = this.paths.get(id);
    if (path === undefined) return undefined;
    let file = this.kept.get(id);
    if (file !== undefined) this.kept.delete(id);
    else file = JSON.parse(readFileSync(path, "utf8")) as LocalFile;
    this.kept.set(id, file);
    for (const old of this.kept.keys()) {
      if (this.kept.size <= KEEP) break;
      this.kept.delete(old);
    }
    return file;
  }

  keys(): MapIterator<string> {
    return this.paths.keys();
  }

  *values(): MapIterator<LocalFile> {
    for (const id of this.paths.keys()) yield this.get(id)!;
  }

  *entries(): MapIterator<[string, LocalFile]> {
    for (const id of this.paths.keys()) yield [id, this.get(id)!];
  }

  [Symbol.iterator](): MapIterator<[string, LocalFile]> {
    return this.entries();
  }

  forEach(fn: (file: LocalFile, id: string, map: ReadonlyMap<string, LocalFile>) => void): void {
    for (const [id, file] of this.entries()) fn(file, id, this);
  }
}
