// Every download goes through the fetch client (pipeline/lib/fetch/), so the guarantees it makes
// (robots.txt first, the honest User-Agent, the host's pace, the run's fetch mode, a sha256 receipt
// for every cached answer) hold for the whole project, not file by file. Outside the client no
// pipeline code calls fetch or curl, writes under data/raw/, or reaches into the client's files.
import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = join(import.meta.dirname, "..");
const CLIENT = "pipeline/lib/fetch/";

/**
 * Files not yet on the client, each with its reason. The list only shrinks: a file that no longer
 * needs its exception fails the last test until it is taken off.
 */
const NOT_YET: Readonly<Record<string, string>> = {
  "pipeline/checkbooks/az/fetch.ts":
    "streams multi-GB yearly files through curl with range resumes, summing them as they pass; only the sums are kept",
  "pipeline/checkbooks/ca/fetch.ts":
    "streams multi-GB yearly files, summing them as they pass; only the sums are kept",
  "pipeline/prices/run.ts":
    "paused (no allowed source); its manifest is keyed by label, so moving it changes its receipts",
  "pipeline/transparency/volcker.ts": "a one-off reader of one workbook, with no manifest",
};

function sources(dir: string): string[] {
  return readdirSync(join(ROOT, dir), { withFileTypes: true, recursive: true })
    .filter((e) => e.isFile() && e.name.endsWith(".ts"))
    .map((e) => relative(ROOT, join(e.parentPath, e.name)));
}

const pipelineFiles = sources("pipeline").filter((f) => !f.startsWith(CLIENT));

/** Code without its comments, so prose that mentions fetch or curl is ignored. */
function code(text: string): string {
  return text.replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g, "");
}

const RULES: readonly { what: string; pattern: RegExp }[] = [
  { what: "calls fetch", pattern: /(?<![\w.])fetch\(|globalThis\.fetch\b/ },
  { what: "runs curl", pattern: /["'`]curl["'`]/ },
  { what: "reads robots.txt itself", pattern: /\b(?:robotsFetch|assertRobotsAllowed)\b/ },
  {
    what: "imports the client's own files",
    pattern: /from "[./]*(?:lib\/)?fetch\/(?!index\.ts"|mode\.ts")[\w-]+\.ts"/,
  },
  {
    what: "writes under data/raw/",
    pattern:
      /(?:writeFileSync|createWriteStream|copyFileSync|renameSync|appendFileSync|rmSync|unlinkSync)\([^;]*(?:data\/raw|rawDir|RAW_|\.partial)/,
  },
];

describe("pipeline boundaries", () => {
  for (const { what, pattern } of RULES)
    it(`no pipeline file outside the fetch client ${what}`, () => {
      const offenders = pipelineFiles.filter(
        (f) => NOT_YET[f] === undefined && pattern.test(code(readFileSync(join(ROOT, f), "utf8"))),
      );
      expect(offenders).toEqual([]);
    });

  it("lists only files that still need their exception", () => {
    const needed = Object.keys(NOT_YET).filter((f) => {
      const text = code(readFileSync(join(ROOT, f), "utf8"));
      return RULES.some((r) => r.pattern.test(text));
    });
    expect(needed).toEqual(Object.keys(NOT_YET));
  });

  it("finds what it looks for", () => {
    const caught = (text: string) =>
      RULES.filter((r) => r.pattern.test(code(text))).map((r) => r.what);
    expect(caught("const r = await fetch(url, { headers });")).toEqual(["calls fetch"]);
    expect(caught('spawn("curl", args)')).toEqual(["runs curl"]);
    expect(caught('import { checkRobots } from "../../lib/fetch/robots.ts";')).toEqual([
      "imports the client's own files",
    ]);
    expect(caught("writeFileSync(join(ROOT, RAW_DIR, name), bytes);")).toEqual([
      "writes under data/raw/",
    ]);
    expect(caught('// fetch(url) in a comment; import from "../lib/fetch/index.ts"')).toEqual([]);
  });
});
