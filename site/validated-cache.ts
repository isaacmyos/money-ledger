// A record of the data files that passed their schema, so an unchanged file isn't checked again
// on the next build: zod's checks and the copies it makes are a tenth of the build. A file is
// skipped only when all of these are as they were when it passed: its size and modification
// times, and the source of every schema, of the loader, of the layer registry and of this file.
// A file whose checked form differs from what it holds (a key a schema drops) is never recorded,
// so a skipped file is exactly what checking it would have returned. A fresh checkout (CI, a
// deploy) has no record and checks everything; ML_CHECK_ALL_DATA=1 does the same anywhere.
import { createHash } from "node:crypto";
import { mkdirSync, readdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { readFile, stat } from "node:fs/promises";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { z } from "zod";
import { parseJson, parseJsonText } from "../pipeline/lib/read-json.ts";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const FILE = join(ROOT, "node_modules", ".cache", "every-tax-dollar", "validated.json");

const recordSchema = z.object({ code: z.string(), files: z.record(z.string(), z.string()) });
type Record = z.infer<typeof recordSchema>;

/** The validators' source: any change to a schema checks every file again. */
function codeHash(): string {
  const hash = createHash("sha256");
  const dirs = [join(ROOT, "schema"), join(ROOT, "pipeline", "prices")];
  for (const dir of dirs)
    for (const name of readdirSync(dir)
      .filter((n) => n.endsWith(".ts"))
      .sort()) {
      hash.update(name);
      hash.update(readFileSync(join(dir, name)));
    }
  for (const file of ["load.ts", "layers.ts"]) hash.update(readFileSync(join(ROOT, "site", file)));
  hash.update(readFileSync(fileURLToPath(import.meta.url)));
  return hash.digest("hex");
}

let record: Record | null = null;
let changed = false;
const off = process.env["ML_CHECK_ALL_DATA"] === "1";

function load(): Record {
  if (record !== null) return record;
  const code = codeHash();
  try {
    const saved = parseJson(readFileSync(FILE, "utf8"), recordSchema, FILE);
    record = saved.code === code ? saved : { code, files: {} };
  } catch {
    record = { code, files: {} };
  }
  return record;
}

/** Same values, key order aside: what a schema returns against what the file holds. */
function same(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (typeof a !== "object" || typeof b !== "object" || a === null || b === null) return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  if (Array.isArray(a) && Array.isArray(b))
    return a.length === b.length && a.every((x, i) => same(x, b[i]));
  const ka = Object.keys(a);
  const kb = Object.keys(b);
  if (ka.length !== kb.length) return false;
  const ob = b as { [k: string]: unknown };
  return ka.every((k) => k in ob && same((a as { [k: string]: unknown })[k], ob[k]));
}

/** Reads a JSON data file and checks it with its validator, unless it passed unchanged before. */
export async function readChecked<T>(
  path: string,
  label: string,
  validate: (json: unknown, label: string) => T,
): Promise<T> {
  const [text, s] = await Promise.all([readFile(path, "utf8"), stat(path)]);
  const json = parseJsonText(text, label);
  if (off) return validate(json, label);
  const r = load();
  const key = relative(ROOT, path);
  const stamp = `${s.size}:${s.mtimeMs}:${s.ctimeMs}`;
  if (r.files[key] === stamp) return json as T;
  const checked = validate(json, label);
  // Checked against a fresh parse: some validators fill in their result from what they read.
  if (same(checked, JSON.parse(text))) {
    r.files[key] = stamp;
    changed = true;
  }
  return checked;
}

/** Saves the record, if anything new passed. A write that fails only costs the next build time. */
export function saveChecked(): void {
  if (!changed || record === null) return;
  try {
    mkdirSync(dirname(FILE), { recursive: true });
    const tmp = `${FILE}.${process.pid}`;
    writeFileSync(tmp, JSON.stringify(record));
    renameSync(tmp, FILE);
    changed = false;
  } catch {
    // Read-only node_modules: every build checks everything.
  }
}
