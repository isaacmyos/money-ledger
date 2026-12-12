// The category rule engine; each state's own rules are tested in tests/checkbooks/<st>.test.ts.
import { describe, expect, it } from "vitest";
import {
  checkRules,
  mapCategory,
  UNMAPPED_RULE,
} from "../../pipeline/checkbooks/lib/category-map.ts";

describe("mapCategory", () => {
  const rules = [
    { id: "a", category: "pensions", when: { codes: ["1"] } },
    { id: "b", category: "construction", when: { codeRanges: [[10, 20]] as const } },
    {
      id: "c",
      category: "aid_to_schools",
      when: { codeRanges: [[10, 20]] as const, agency: /Education/ },
    },
  ] as const;

  it("takes the first matching rule", () => {
    expect(mapCategory(rules, { code: "15", name: "x", agency: "Education" })).toEqual({
      category: "construction",
      rule: "b",
    });
  });

  it("puts unmatched codes in other, under the unmapped rule", () => {
    expect(mapCategory(rules, { code: "99", name: "x" })).toEqual({
      category: "other",
      rule: UNMAPPED_RULE,
    });
  });

  it("rejects duplicate ids and empty conditions", () => {
    expect(() => checkRules([...rules, rules[0]])).toThrow(/Duplicate/);
    expect(() => checkRules([{ id: "z", category: "other", when: {} }])).toThrow(/no condition/);
  });
});
