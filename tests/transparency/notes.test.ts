// The transparency evidence notes are public text: they say what a state publishes, in plain
// words, and never how we worked or what is left to do (QA states-a row 10 and pattern 10, states-b
// pattern 1, states-c rows 4, 5, 6 and 8, December 2026).
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { isVolcker } from "../../schema/transparency-evidence.ts";
import { readEvidenceDir } from "../../shared/transparency.ts";

const evidence = readEvidenceDir(join(import.meta.dirname, "..", "..", "data", "transparency"));
const entries = [...evidence].flatMap(([fips, list]) => list.map((e) => ({ fips, e })));

/** Internal to-dos, review references, tools and errors: none belongs in a public note. */
const BANNED =
  /needs? (?:a )?browser|\bbrowser\b|in this pass|not (?:separately |individually )?(?:checked|verified|opened|reviewed)|criteria doc|\bOCR\b|automated|\bqueried\b|date used|\bFYE\b|\b[a-z]+_[a-z_]+\b|\bR\d-[A-Z]\d+|review round|our script|\bshell\b|summary tool|\b(?:returned|error) (?:a )?(?:40\d|50\d)\b|\b(?:403|404|502) (?:error|Forbidden)|Forbidden|bot check|our own check|could not be fetched|refuses automated|Partial until/i;

/** A note without its web addresses, which may hold anything. */
const words = (s: string): string =>
  s.replace(/https?:\/\/\S+|\b[\w.-]+\.(?:gov|org|com|us)\/\S*/g, "");

const NUMBERS =
  "zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty".split(
    " ",
  );

describe("transparency notes", () => {
  it("use no internal or process language, in any of the 51 files", () => {
    const hits = entries.flatMap(({ fips, e }) =>
      [e.note, e.ownCheck ?? ""]
        .filter((t) => BANNED.test(words(t)))
        .map((t) => `${fips} #${e.criterion}: ${t}`),
    );
    expect(hits).toEqual([]);
  });

  it("start with a capital letter", () => {
    for (const { fips, e } of entries)
      expect(e.note, `${fips} #${e.criterion}`).toMatch(/^(?:[A-Z0-9“"']|[a-z]+[A-Z])/);
  });

  it("keep our own later look beside a Volcker value, never inside its sentence", () => {
    for (const { fips, e } of entries) {
      if (e.ownCheck !== undefined) expect(isVolcker(e), `${fips} #${e.criterion}`).toBe(true);
      if (isVolcker(e)) {
        expect(e.note, `${fips} #${e.criterion}`).toMatch(
          /^In its 2021 report, Preparing for the Storm/,
        );
        expect(e.note).not.toMatch(/\([^()]*\(/);
      }
    }
  });

  it("say plainly when a criterion wasn't checked, with no value or evidence link", () => {
    const unchecked = entries.filter(({ e }) =>
      /^(?:We haven't checked|The Volcker Alliance's study covered)/.test(e.note),
    );
    expect(unchecked.map(({ fips, e }) => `${fips} #${e.criterion}`).sort()).toEqual(
      ["11 #13", "11 #14", "11 #15", "11 #16", "30 #3", "32 #3"].sort(),
    );
    for (const { e } of unchecked) {
      expect(e.value).toBe("unknown");
      expect(e.url).toBe("");
    }
  });

  it("give the same number of years as the value (criterion 4)", () => {
    for (const { fips, e } of entries) {
      if (e.criterion !== 4 || typeof e.value !== "number") continue;
      const n = e.value;
      const says = new RegExp(`\\b(?:${n}|${NUMBERS[n] ?? "-"})\\b`, "i");
      expect(e.note, `${fips} #4 is ${n}`).toMatch(says);
    }
  });
});
