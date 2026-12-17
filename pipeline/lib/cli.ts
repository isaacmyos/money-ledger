// The flags the pipeline scripts share, read one way everywhere:
//   --place <place>   repeatable: an id, a slug or folder, a state's postal code or a name
//                     (pipeline/lib/places.ts); without it a script builds every place it covers
//   --year <year>     repeatable, for the scripts that build some years only
//   --offline, --check
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { loadPlaces, resolvePlace } from "./places.ts";

const ROOT = join(import.meta.dirname, "..", "..");

/** Every value given to a repeatable flag: `--place 27 --place=tx/austin` gives both. */
export function flagValues(argv: readonly string[], flag: string): string[] {
  return argv.flatMap((a, i) => {
    if (a.startsWith(`${flag}=`)) return [a.slice(flag.length + 1)];
    if (a !== flag) return [];
    const value = argv[i + 1];
    if (value === undefined || value.startsWith("--")) throw new Error(`${flag} needs a value`);
    return [value];
  });
}

/** The place ids given with --place, each spelling resolved to its id; [] for every place. */
export function placeArgs(argv: readonly string[] = process.argv, root: string = ROOT): string[] {
  const given = flagValues(argv, "--place");
  if (given.length === 0) return [];
  const places = loadPlaces(root);
  return [...new Set(given.map((text) => resolvePlace(places, text)))];
}

/** The years given with --year; [] for the script's own years. */
export function yearArgs(argv: readonly string[] = process.argv): number[] {
  return flagValues(argv, "--year").map((text) => {
    if (!/^\d{4}$/.test(text)) throw new Error(`--year takes a year, not "${text}"`);
    return Number(text);
  });
}

/**
 * True when the module is the script Node was started with (`npx tsx pipeline/x/run.ts`), false
 * when another module imports it: `if (isMain(import.meta)) await main();`.
 */
export function isMain(meta: ImportMeta): boolean {
  const script = process.argv[1];
  return script !== undefined && resolve(script) === fileURLToPath(meta.url);
}
