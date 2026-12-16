import { describe, expect, it } from "vitest";
import {
  BUILD_LIMIT_MS_PER_PAGE,
  BUILD_TARGET_MS_PER_PAGE,
  buildTimeLines,
  buildTimeReport,
} from "../../site/build-time.ts";

const PAGES = 10_000;
const at = (msPerPage: number) => msPerPage * PAGES;

describe("the build-time budget", () => {
  it("is quiet under the target, and states the page rate", () => {
    const r = buildTimeReport(at(1.6), PAGES, {});
    expect(r).toMatchObject({ warning: null, error: null });
    expect(r.summary).toBe(
      `10000 pages in 16.00 s without drawing preview images: 1.60 ms a page (target ${BUILD_TARGET_MS_PER_PAGE} ms)`,
    );
  });

  it("warns past the target, and CI annotates the run without failing it", () => {
    const r = buildTimeReport(at(3), PAGES, { CI: "true", GITHUB_ACTIONS: "true" });
    expect(r.error).toBeNull();
    expect(r.warning).toMatch(
      /^Warning: the build took 3\.00 ms a page .* over the 2\.5 ms target/,
    );
    const lines = buildTimeLines(r, { GITHUB_ACTIONS: "true" });
    expect(lines[1]).toMatch(/^::warning title=Build time::the build took 3\.00 ms a page/);
    expect(buildTimeLines(r, {})).toEqual([r.warning]);
  });

  it("fails past the limit only when asked to (ML_STRICT_BUILD_TIME=1)", () => {
    const slow = at(BUILD_LIMIT_MS_PER_PAGE + 1);
    expect(buildTimeReport(slow, PAGES, {}).error).toBeNull();
    expect(buildTimeReport(slow, PAGES, { ML_STRICT_BUILD_TIME: "1" }).error).toMatch(
      /^The build is too slow: .* over the 4 ms limit/,
    );
    // Strict, but between the target and the limit: a warning, not a failure.
    expect(buildTimeReport(at(3), PAGES, { ML_STRICT_BUILD_TIME: "1" }).error).toBeNull();
  });
});
