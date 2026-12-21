// The payroll publisher as sentences name it (site/pages/publisher.ts): never the "Org, Unit" form
// or an aside in parentheses, which read badly in "from ... payroll files".
import { readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { publisherInSentence } from "../../site/pages/publisher.ts";
import { z } from "zod";
import { readJson } from "../../shared/read-json.ts";

const DIR = join(import.meta.dirname, "..", "..", "data", "payroll");
const publishers = readdirSync(DIR)
  .filter((f) => f.endsWith(".json"))
  .map((f) => readJson(join(DIR, f), z.looseObject({ publisher: z.string() })).publisher);

describe("publisherInSentence", () => {
  it.each([
    [
      "City of Seattle, Seattle Department of Human Resources",
      "the Seattle Department of Human Resources",
    ],
    [
      "City of Mesa, Human Resources Department",
      "the Human Resources Department of the City of Mesa",
    ],
    [
      "City of Chicago, Office of Budget and Management",
      "the Office of Budget and Management of the City of Chicago",
    ],
    [
      "Massachusetts Office of the Comptroller (CTHRU)",
      "the Massachusetts Office of the Comptroller",
    ],
    [
      "New Jersey Office of Management and Budget (Treasury)",
      "the New Jersey Office of Management and Budget",
    ],
    ["Minnesota Management and Budget", "Minnesota Management and Budget"],
    ["Austin Human Resources", "Austin Human Resources"],
    ["City of Boston", "the City of Boston"],
    ["Texas State Auditor's Office", "the Texas State Auditor's Office"],
    ["Los Angeles City Controller", "the Los Angeles City Controller"],
  ])("%s", (publisher, expected) => {
    expect(publisherInSentence(publisher)).toBe(expected);
  });

  it("gives every payroll file's publisher without a comma join or parentheses", () => {
    expect(publishers.length).toBeGreaterThan(30);
    for (const p of publishers) {
      const s = publisherInSentence(p);
      expect(s, p).not.toMatch(/[()]/);
      expect(s, p).not.toMatch(/^(City|County|Metropolitan Government) of [^,]+, /);
    }
  });
});
