// .prettierignore checks the code folders and leaves out generated data, so `npm run check` doesn't
// read hundreds of megabytes of JSON the pipelines already format. These checks keep it from
// hiding anything written by hand.
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = join(import.meta.dirname, "..");
const entries = readFileSync(join(ROOT, ".prettierignore"), "utf8")
  .split("\n")
  .map((l) => l.trim())
  .filter((l) => l !== "" && !l.startsWith("#"));

/** The folders and root files Prettier checks: everything at the root that holds code. */
const CHECKED = [
  "!/.github/",
  "!/api/",
  "!/data/",
  "!/e2e/",
  "!/pipeline/",
  "!/schema/",
  "!/scripts/",
  "!/shared/",
  "!/site/",
  "!/tests/",
  "!/*.js",
  "!/*.json",
  "!/*.md",
  "!/*.ts",
];
/** Data edited by hand or by agents, which Prettier must keep checking. */
const HAND_EDITED = [
  "data/transparency",
  "data/inventory",
  "data/gaps.json",
  "data/checkbooks/LICENSES.md",
];

describe(".prettierignore", () => {
  it("leaves out the root, then checks every code folder and root file again", () => {
    expect(entries[0]).toBe("/*");
    expect(entries.filter((e) => e.startsWith("!"))).toEqual(CHECKED);
  });

  it("otherwise lists only the lock file and generated data", () => {
    for (const e of entries.slice(1).filter((x) => !x.startsWith("!")))
      expect(e === "/package-lock.json" || e.startsWith("data/"), e).toBe(true);
  });

  it("keeps the hand-edited data checked", () => {
    for (const e of entries)
      for (const h of HAND_EDITED)
        expect(h === e || h.startsWith(`${e}/`), `${e} hides ${h}`).toBe(false);
  });

  it("hides no code: every ignored data path holds only JSON", () => {
    for (const e of entries.filter((x) => x.startsWith("data/"))) {
      if (e.endsWith("/*.json")) continue;
      const path = join(ROOT, e);
      if (!existsSync(path)) continue;
      const files = statSync(path).isDirectory()
        ? readdirSync(path, { recursive: true, encoding: "utf8" }).filter((f) =>
            statSync(join(path, f)).isFile(),
          )
        : [e];
      for (const f of files) expect(f.endsWith(".json"), join(e, f)).toBe(true);
    }
  });

  it("checks the same code folders as ESLint", () => {
    const eslint = readFileSync(join(ROOT, "eslint.config.js"), "utf8");
    const folders = [...eslint.matchAll(/"!([a-z]+)\/"/g)].map((m) => `!/${m[1] ?? ""}/`);
    expect(folders.length).toBeGreaterThan(0);
    for (const f of folders) expect(CHECKED, f).toContain(f);
  });
});
