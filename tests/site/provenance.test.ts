// Whether a build may use uncommitted inputs: CI refuses unless the refresh job opts in, and the
// opt-in is never silent (review I9). Unknown cleanliness is null, never "clean" (review M18).
import { describe, expect, it } from "vitest";
import { buildInfo, inputsVerdict } from "../../site/provenance.ts";

const dirty = { commit: "abc1234def", uncommitted: ["data/prices/cpi-u.json"] };
const clean = { commit: "abc1234def", uncommitted: [] };
const unknown = { commit: null, uncommitted: null };

describe("inputsVerdict", () => {
  it("refuses uncommitted inputs in CI", () => {
    expect(inputsVerdict(dirty, { CI: "true" }).error).toMatch(
      /CI builds only from a clean checkout; uncommitted: data\/prices\/cpi-u.json/,
    );
  });

  it("lets the refresh job build its own new data when it opts in, and says so", () => {
    const v = inputsVerdict(dirty, { CI: "true", ML_ALLOW_UNCOMMITTED: "1" });
    expect(v.error).toBeUndefined();
    expect(v.allowedUncommitted).toBe(true);
    expect(v.warning).toMatch(/ML_ALLOW_UNCOMMITTED.*data\/prices\/cpi-u.json/);
  });

  it("only warns locally, and is quiet for a clean checkout", () => {
    expect(inputsVerdict(dirty, {}).error).toBeUndefined();
    expect(inputsVerdict(dirty, {}).warning).toMatch(/uncommitted/);
    expect(inputsVerdict(clean, { CI: "true" })).toEqual({ allowedUncommitted: false });
  });

  it("warns when it can't tell whether the inputs are committed", () => {
    expect(inputsVerdict(unknown, { CI: "true" }).warning).toMatch(/can't tell/);
  });
});

describe("buildInfo", () => {
  it("records clean as null when git couldn't say, never true", () => {
    expect(buildInfo(unknown, false).clean).toBeNull();
    expect(buildInfo(clean, false).clean).toBe(true);
    expect(buildInfo(dirty, true)).toEqual({
      commit: "abc1234def",
      clean: false,
      uncommitted: ["data/prices/cpi-u.json"],
      allowedUncommitted: true,
    });
  });
});
