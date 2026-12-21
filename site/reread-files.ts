// A site layer's files read when a page needs one rather than all at once (site/layers.ts,
// `reread`): the states' local-government files are about 65 MB of JSON and 200 MB in memory,
// more than the rest of the site's data. The loader checks every file against its schema first
// (load.ts), so a broken file still stops the build before anything renders; after that each file
// is read again on first use, and only the last few read are kept. The build and the tests go
// place by place, so each file is read about three times a build (its pages, the table's JSON,
// Ask AI's file).
import { readFileSync } from "node:fs";

/** Files kept in memory at once. */
const KEEP = 2;

export class RereadFiles<F> implements ReadonlyMap<string, F> {
  private readonly kept = new Map<string, F>();

  /** `paths`: place id -> path of a file that already passed its schema. */
  constructor(private readonly paths: ReadonlyMap<string, string>) {}

  get size(): number {
    return this.paths.size;
  }

  has(id: string): boolean {
    return this.paths.has(id);
  }

  get(id: string): F | undefined {
    const path = this.paths.get(id);
    return path === undefined ? undefined : this.read(id, path);
  }

  /** The file at `path`, kept, or read again (and kept, letting the oldest go). */
  private read(id: string, path: string): F {
    let file = this.kept.get(id);
    if (file !== undefined) this.kept.delete(id);
    // Checked when the build started, so the file holds what its schema returns.
    else file = JSON.parse(readFileSync(path, "utf8")) as F;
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

  *values(): MapIterator<F> {
    for (const [id, path] of this.paths) yield this.read(id, path);
  }

  *entries(): MapIterator<[string, F]> {
    for (const [id, path] of this.paths) yield [id, this.read(id, path)];
  }

  [Symbol.iterator](): MapIterator<[string, F]> {
    return this.entries();
  }

  forEach(fn: (file: F, id: string, map: ReadonlyMap<string, F>) => void): void {
    for (const [id, file] of this.entries()) fn(file, id, this);
  }
}
