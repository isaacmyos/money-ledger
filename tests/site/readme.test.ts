import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { validateSources } from "../../schema/validate.ts";
import { readValidated } from "../../shared/read-json.ts";

const ROOT = join(import.meta.dirname, "..", "..");

describe("README", () => {
  it("lists a source for every national publisher in data/sources and points to files that exist", () => {
    const readme = readFileSync(join(ROOT, "README.md"), "utf8");
    const dir = join(ROOT, "data", "sources");
    const publishers = new Set<string>();
    // Each state's and city's own publications (checkbooks, budget books, payroll files) are too many to list one
    // by one; the README covers them in one row, checked below, and each page lists its own.
    const local = /^(checkbooks|budgets|budget-execution|payroll)\/|^(tax-breaks|capital)\.json$/;
    expect(readme).toContain("own checkbooks and budget books");
    expect(readme).toContain("grant lists");
    expect(readme).toContain("contract lists");
    expect(readme).toContain("tax expenditure reports and capital budgets");
    for (const file of readdirSync(dir, { recursive: true, encoding: "utf8" }).filter(
      (f) => f.endsWith(".json") && !local.test(f),
    )) {
      const sources = readValidated(join(dir, file), validateSources);
      // A place's own grant lists (grants-portal-*) and contract lists (contracts-*) are covered
      // by the same one row.
      for (const s of sources.filter(
        (x) => !x.id.startsWith("grants-portal-") && !x.id.startsWith("contracts-"),
      ))
        publishers.add(s.name.split(",")[0] ?? s.name);
    }
    for (const name of publishers) {
      const short = name
        .replace(/\(.*\)/, "")
        .replace("US ", "")
        .trim();
      expect(readme.includes(short), `README sources table lacks "${short}"`).toBe(true);
    }
    for (const rel of readme.matchAll(
      /\]\(((?:docs|data|site|CONTRIBUTING|LICENSE|SECURITY)[^)#]*)\)/g,
    )) {
      const target = rel[1] ?? "";
      expect(() => readFileSync(join(ROOT, target.replace(/\/$/, "")), "utf8"), target).not.toThrow(
        /ENOENT/,
      );
    }
  });
});
