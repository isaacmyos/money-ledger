// What an Ask AI tool is. Each tool is one file in this folder: its name, what it does in words
// the model reads, its line in the system prompt, its input as a zod schema (the JSON Schema the
// model is sent comes from it), the step the reader sees while it runs, and the code that runs it.
// The model only picks a tool and its inputs; the code reads the place's figures (facts.ts) and
// computes every number an answer may use. Each result carries `summary` sentences written by
// code (the fallback answer quotes them when the model's text fails the number check) and
// `sources`, the site's own pages the figures are on.
import { z } from "zod";
import type { AskAgencies } from "../agency-facts.ts";
import type { AskIndexEntry, AskLink, AskPayees, AskPlace } from "../facts.ts";
import type { AskLocal } from "../local-facts.ts";

/** Where the tools read places from: the build's files on the server, memory in tests. */
export interface Facts {
  index: readonly AskIndexEntry[];
  place(id: string): AskPlace | null;
  /** The place's payee ledger (every payee), when the site has one. */
  payees?(id: string): AskPayees | null;
  /** A state's local governments (get_local), when the site has them. */
  local?(id: string): AskLocal | null;
  /** A place's agencies joined across its records (get_agency), when the site has them. */
  agencies?(id: string): AskAgencies | null;
  /** When the data was last refreshed, in words. */
  updated: string;
}

export interface ToolResult {
  summary: string[];
  sources: AskLink[];
  [key: string]: unknown;
}

export interface ToolError {
  error: string;
  [key: string]: unknown;
}

export type ToolOutput = ToolResult | ToolError;

export const isError = (r: ToolOutput): r is ToolError => "error" in r;

/** A tool as the model is sent it. */
export interface ToolDef {
  name: string;
  description: string;
  input_schema: Record<string, unknown>;
}

interface ToolSpec<S extends z.ZodRawShape> {
  name: string;
  /** What the tool returns, for the model. */
  description: string;
  /** Its line in the system prompt: when to call it, and how to use what it returns. */
  prompt: string;
  input: S;
  /** What the reader sees while it runs: "Looked up Minnesota's finances". */
  step: (input: z.output<z.ZodObject<S>>) => string;
  run: (facts: Facts, input: z.output<z.ZodObject<S>>) => ToolOutput;
}

/** A tool, ready to offer: its definition for the model, and its step and run on raw input. */
export interface AskTool {
  def: ToolDef;
  prompt: string;
  step(input: unknown): string;
  /** Never throws: a bad input becomes an error the model can read and correct. */
  run(facts: Facts, input: unknown): ToolOutput;
}

export function defineTool<S extends z.ZodRawShape>(spec: ToolSpec<S>): AskTool {
  const schema = z.object(spec.input);
  const read = (input: unknown) =>
    schema.safeParse(input !== null && typeof input === "object" ? input : {});
  return {
    def: { name: spec.name, description: spec.description, input_schema: jsonSchema(schema) },
    prompt: spec.prompt,
    step: (input) => {
      const parsed = read(input);
      return parsed.success ? spec.step(parsed.data) : "Looked something up";
    },
    run: (facts, input) => {
      const parsed = read(input);
      if (!parsed.success)
        return {
          error: `Check the input: ${parsed.error.issues
            .map((i) => `${i.path.join(".") || "input"}: ${i.message}`)
            .join("; ")}.`,
        };
      try {
        return spec.run(facts, parsed.data);
      } catch (e) {
        return { error: `The lookup failed: ${e instanceof Error ? e.message : "unknown error"}.` };
      }
    },
  };
}

/** The JSON Schema the model reads: zod's, without the bounds it gives every integer. */
function jsonSchema(schema: z.ZodType): Record<string, unknown> {
  const { $schema: _, ...out } = z.toJSONSchema(schema, { io: "input", unrepresentable: "any" });
  const unbound = (v: unknown): unknown => {
    if (Array.isArray(v)) return v.map(unbound);
    if (v === null || typeof v !== "object") return v;
    return Object.fromEntries(
      Object.entries(v)
        .filter(([k, x]) => !(/^(minimum|maximum)$/.test(k) && Math.abs(Number(x)) === MAX_INT))
        .map(([k, x]) => [k, unbound(x)]),
    );
  };
  return unbound(out) as Record<string, unknown>;
}

const MAX_INT = Number.MAX_SAFE_INTEGER;

// ---------- input fields ----------

/** Text the model writes, cut to a length no name needs. */
export const text = (description?: string) => {
  const t = z.preprocess((v) => (typeof v === "string" ? v.slice(0, 120) : v), z.string());
  return description === undefined ? t : t.describe(description);
};

/** A whole number; one written as text, or with a fraction, is read as the nearest. */
export const whole = (description?: string) => {
  const n = z.preprocess((v) => {
    const x = typeof v === "string" && v.trim() !== "" ? Number(v) : v;
    return typeof x === "number" && Number.isFinite(x) ? Math.round(x) : v;
  }, z.int());
  return description === undefined ? n : n.describe(description);
};

/** One of a list; "School District" is read as "school_district". */
export const oneOf = <const T extends readonly [string, ...string[]]>(
  values: T,
  description?: string,
) => {
  const e = z.preprocess(
    (v) => (typeof v === "string" ? v.trim().toLowerCase().replace(/\s+/g, "_") : v),
    z.enum(values),
  );
  return description === undefined ? e : e.describe(description);
};

/** A place, as people name it. */
export const placeName = text(
  'A place name: "Minnesota", "Minneapolis", "Portland, OR", "federal government".',
);

const SCOPES = ["state_government", "state_and_local", "city_government", "federal"] as const;

/** A level of government. */
export const scopeName = oneOf(
  SCOPES,
  "Level of government. States default to the state government alone; state_and_local adds every local government in the state.",
);

/** A number the model gave, kept within bounds; the fallback when it gave none. */
export const within = (n: number | undefined, lo: number, hi: number, fallback: number): number =>
  n === undefined ? fallback : Math.min(hi, Math.max(lo, n));

/** Text for a step label, short enough for one line. */
export const clip = (s: string | undefined, max = 40): string => (s ?? "").slice(0, max);
