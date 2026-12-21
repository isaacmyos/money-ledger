// Reading JSON at a boundary: every file read from disk or the network is checked against a zod
// schema, so an upstream change in shape fails here with the file and the field named, not as an
// `undefined` deep in a reader (code review, finding 8). No other imports, so the site build and
// the Ask AI function can use it without carrying the pipelines' dependencies.
import { readFileSync } from "node:fs";
import type { z } from "zod";

/** At most this many zod issues are listed; a wrong shape in a long array repeats one issue. */
const MAX_ISSUES = 10;

/** A file (or response) whose JSON doesn't have the shape its reader expects. */
export class JsonShapeError extends Error {
  constructor(where: string, error: z.ZodError) {
    const lines = error.issues
      .slice(0, MAX_ISSUES)
      .map((i) => `  ${i.path.map(String).join(".") || "(root)"}: ${i.message}`);
    const more = error.issues.length - MAX_ISSUES;
    if (more > 0) lines.push(`  ... and ${more} more`);
    super(`${where} does not have the expected shape:\n${lines.join("\n")}`);
    this.name = "JsonShapeError";
  }
}

/** JSON.parse, with `where` (a path or URL) named when the text isn't JSON. */
export function parseJsonText(text: string, where: string): unknown {
  try {
    return JSON.parse(text) as unknown;
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    throw new Error(`${where} is not JSON: ${reason}`, { cause: error });
  }
}

/** Checks a value already parsed against `schema`; errors name `where` and each zod issue. */
export function checkJson<S extends z.ZodType>(
  value: unknown,
  schema: S,
  where: string,
): z.output<S> {
  const result = schema.safeParse(value);
  if (!result.success) throw new JsonShapeError(where, result.error);
  return result.data;
}

/** Parses JSON text and checks it against `schema`; errors name `where` and each zod issue. */
export function parseJson<S extends z.ZodType>(
  text: string,
  schema: S,
  where: string,
): z.output<S> {
  return checkJson(parseJsonText(text, where), schema, where);
}

/** Reads a JSON file and checks it against `schema`; errors name the file and each zod issue. */
export function readJson<S extends z.ZodType>(path: string, schema: S): z.output<S> {
  return parseJson(readFileSync(path, "utf8"), schema, path);
}

/**
 * Reads a JSON file and checks it with one of schema/'s validators (`validatePlaceFile`), which
 * name the file in their errors.
 */
export function readValidated<T>(path: string, validate: (json: unknown, label: string) => T): T {
  return validate(parseJsonText(readFileSync(path, "utf8"), path), path);
}

/**
 * readJson for a file that is read, changed and written back: it returns the file's own value, not
 * zod's copy (which puts the schema's keys first and drops keys it doesn't name), so a rewrite keeps
 * the file's key order and its other keys. Only for schemas without transforms or defaults, whose
 * output is the input.
 */
export function readJsonKeepingKeys<S extends z.ZodType>(path: string, schema: S): z.output<S> {
  const value = parseJsonText(readFileSync(path, "utf8"), path);
  checkJson(value, schema, path);
  return value as z.output<S>;
}
