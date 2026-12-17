// docs/README.md is the index of the docs: every document is listed there under a heading, and
// every link in it leads to a file that exists. The reviewers' scripts (docs/review/scripts*/) and
// the gitignored screenshots aren't documents.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join, normalize, relative } from "node:path";
import { describe, expect, it } from "vitest";

const DOCS = join(import.meta.dirname, "..", "docs");
const INDEX = join(DOCS, "README.md");
const NOT_DOCS = /^(review\/scripts[^/]*|screenshots)\//;

const documents = readdirSync(DOCS, { recursive: true, encoding: "utf8" })
  .map((f) => f.split("\\").join("/"))
  .filter((f) => f.endsWith(".md") && f !== "README.md" && !NOT_DOCS.test(f));

const index = readFileSync(INDEX, "utf8");
const links = [...index.matchAll(/\]\(([^)#\s]+)\)/g)].map((m) => m[1] ?? "");

describe("docs/README.md", () => {
  it("lists every document", () => {
    const linked = new Set(links.map((l) => relative(DOCS, normalize(join(DOCS, l)))));
    expect(documents.length).toBeGreaterThan(40);
    for (const doc of documents)
      expect(linked.has(doc), `${doc} is not in docs/README.md`).toBe(true);
  });

  it("links only to files that exist", () => {
    for (const link of links.filter((l) => !/^[a-z]+:/.test(l)))
      expect(existsSync(join(dirname(INDEX), link)), link).toBe(true);
  });
});
