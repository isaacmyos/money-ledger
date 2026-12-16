// Pictures in git stay few and small: screenshots made the larger part of the repository's history
// (code review, finding 4). The shot scripts write to docs/screenshots/, which is gitignored; a
// picture a doc shows goes in docs/images/, as a JPEG where it can be. Skipped outside a git
// checkout (a tarball has no index to read).
import { spawnSync } from "node:child_process";
import { statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = join(import.meta.dirname, "..");
const IMAGE = /\.(png|jpe?g|gif|webp|avif)$/i;
/** The largest picture git may hold. The README's hero is 75 KB. */
const MAX_BYTES = 300 * 1024;
/** Where pictures may live: docs/images/, and the site's own static files. */
const ELSEWHERE = /^(site\/static\/|docs\/images\/)/;
/**
 * Full-page shots from the redesign record (December 12), larger than the cap. They stay as they
 * are: shrinking them would add new copies to the history without removing the old ones.
 */
const GRANDFATHERED = new Set(
  [
    "06-overview-minneapolis-1280-dark-full",
    "06-overview-mn-1280-light-full",
    "10-agencies-mn-1280-light-full",
    "10-budget-minneapolis-1280-light-full",
    "10-debt-mn-1280-light-full",
    "10-overview-ny-1280-light-full",
  ].map((n) => `docs/images/redesign/steps/${n}.jpg`),
);

const listed = spawnSync("git", ["ls-files", "-z"], { cwd: ROOT, encoding: "utf8" });
const tracked = listed.status === 0 ? listed.stdout.split("\0").filter((f) => IMAGE.test(f)) : null;

describe.skipIf(tracked === null)("pictures in git", () => {
  const images = tracked ?? [];

  it("are in docs/images/ (or are the site's own), never under docs/screenshots/", () => {
    expect(images.filter((f) => !ELSEWHERE.test(f))).toEqual([]);
  });

  it(`are each under ${MAX_BYTES / 1024} KB`, () => {
    const big = images
      .map((f) => ({ f, bytes: statSync(join(ROOT, f), { throwIfNoEntry: false })?.size ?? 0 }))
      .filter(({ f, bytes }) => bytes > MAX_BYTES && !GRANDFATHERED.has(f))
      .map(({ f, bytes }) => `${f}: ${Math.round(bytes / 1024)} KB`);
    expect(big).toEqual([]);
  });
});
