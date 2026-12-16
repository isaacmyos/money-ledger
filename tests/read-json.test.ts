import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import { parseJson, parseJsonText, readJson } from "../pipeline/lib/read-json.ts";

const shape = z.object({ features: z.array(z.object({ total: z.number() })) });

describe("readJson", () => {
  const dir = mkdtempSync(join(tmpdir(), "json-test-"));

  it("returns the checked value", () => {
    const path = join(dir, "ok.json");
    writeFileSync(path, '{"features":[{"total":3}]}');
    expect(readJson(path, shape)).toEqual({ features: [{ total: 3 }] });
  });

  it("names the file and the field when the shape is wrong", () => {
    const path = join(dir, "bad.json");
    writeFileSync(path, '{"features":[{"total":"3"}]}');
    expect(() => readJson(path, shape)).toThrow(
      `${path} does not have the expected shape:\n  features.0.total: Invalid input: expected number, received string`,
    );
  });

  it("names the file when the text isn't JSON", () => {
    expect(() => parseJsonText("<html>", "data/raw/x.json")).toThrow(
      /^data\/raw\/x\.json is not valid JSON: /,
    );
  });

  it("lists at most ten issues", () => {
    const text = JSON.stringify({ features: Array.from({ length: 25 }, () => ({ total: "x" })) });
    const message = (() => {
      try {
        parseJson(text, shape, "many");
        return "";
      } catch (error) {
        return error instanceof Error ? error.message : "";
      }
    })();
    expect(message.split("\n")).toHaveLength(12);
    expect(message).toMatch(/\.\.\. and 15 more$/);
  });
});
