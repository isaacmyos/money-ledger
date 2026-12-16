// .prettierignore leaves out generated data so `npm run check` doesn't read hundreds of megabytes of
// JSON the pipelines already format. These checks keep it from hiding anything written by hand.
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = join(import.meta.dirname, "..");
const entries = readFileSync(join(ROOT, ".prettierignore"), "utf8")
  .split("\n")
  .map((l) => l.trim())
  .filter((l) => l !== "" && !l.startsWith("#"));

/** Build output, dependencies and the docs (Markdown, and review scripts kept as written). */
const NOT_DATA = [
  "dist",
  "node_modules",
  "package-lock.json",
  "playwright-report",
  "test-results",
  "docs",
];
/** Data edited by hand or by agents, which Prettier must keep checking. */
const HAND_EDITED = [
  "data/transparency",
  "data/inventory",
  "data/gaps.json",
  "data/checkbooks/LICENSES.md",
];

describe(".prettierignore", () => {
  it("lists only build output, docs and generated data", () => {
    for (const e of entries) expect(NOT_DATA.includes(e) || e.startsWith("data/"), e).toBe(true);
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
});
