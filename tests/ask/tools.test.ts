// The tool list (site/ask/tools/): every tool names itself in its own line of the system prompt,
// shows the reader a step, and sends the model a JSON Schema that its zod input accepts back, so
// the definitions, the prompt and the dispatch can't drift apart.
import { describe, expect, it } from "vitest";
import { SYSTEM_PROMPT } from "../../site/ask/answer.ts";
import { isError } from "../../site/ask/tools/define.ts";
import { runTool, stepLabel, TOOL_DEFS, TOOLS } from "../../site/ask/tools/index.ts";
import { facts } from "./fixture.ts";

interface JsonProperty {
  type?: string;
  enum?: readonly string[];
  items?: JsonProperty;
}

/** An input every property of the schema describes, filled with a value of its type. */
function sampleInput(schema: Record<string, unknown>): Record<string, unknown> {
  const properties = schema["properties"] as Record<string, JsonProperty>;
  const value = (p: JsonProperty): unknown =>
    p.enum !== undefined
      ? p.enum[0]
      : p.type === "integer"
        ? 2024
        : p.type === "boolean"
          ? true
          : p.type === "array"
            ? [value(p.items ?? {}), value(p.items ?? {})]
            : "Testland";
  return Object.fromEntries(Object.entries(properties).map(([k, p]) => [k, value(p)]));
}

describe("the tool list", () => {
  it("names each tool once", () => {
    const names = TOOL_DEFS.map((d) => d.name);
    expect(new Set(names).size).toBe(names.length);
    for (const name of names) expect(name).toMatch(/^[a-z]+(_[a-z]+)*$/);
  });

  it.each(TOOLS.map((t) => [t.def.name, t] as const))(
    "%s has its own line in the system prompt",
    (name, tool) => {
      expect(tool.prompt).toContain(`call ${name}`);
      expect(SYSTEM_PROMPT).toContain(`\n- ${tool.prompt}\n`);
    },
  );

  it.each(TOOLS.map((t) => [t.def.name, t] as const))(
    "%s describes its input as an object whose schema its parser accepts back",
    (name, tool) => {
      const schema = tool.def.input_schema;
      expect(schema["type"]).toBe("object");
      expect(schema["$schema"]).toBeUndefined();
      expect(JSON.stringify(schema)).not.toContain(String(Number.MAX_SAFE_INTEGER));
      const required = (schema["required"] ?? []) as string[];
      expect(required.every((k) => k in (schema["properties"] as object))).toBe(true);
      const out = runTool(facts, name, sampleInput(schema));
      expect(isError(out) ? out.error : "").not.toMatch(/^Check the input/);
    },
  );

  it.each(TOOLS.map((t) => [t.def.name, t] as const))(
    "%s shows the reader a step",
    (name, tool) => {
      const label = stepLabel(name, sampleInput(tool.def.input_schema));
      expect(label).not.toBe("Looked something up");
      expect(label).not.toMatch(/undefined|null/);
    },
  );
});

describe("running a tool", () => {
  it("answers an unknown tool, and an input it can't read, with an error the model can act on", () => {
    expect(runTool(facts, "get_weather", {})).toEqual({ error: 'Unknown tool "get_weather".' });
    const out = runTool(facts, "rank_places", { kind: "county", measure: "spending" });
    expect(isError(out) && out.error).toMatch(/^Check the input: kind: /);
    expect(stepLabel("rank_places", { kind: "county" })).toBe("Looked something up");
  });

  it("reads numbers written as text and names written loosely", () => {
    const loose = runTool(facts, "get_finances", { place: "Testland", first_year: "2022" });
    const strict = runTool(facts, "get_finances", { place: "Testland", first_year: 2022 });
    expect(loose).toEqual(strict);
    expect(isError(runTool(facts, "why_missing", { place: "Testland", dataset: "Any" }))).toBe(
      false,
    );
  });
});
