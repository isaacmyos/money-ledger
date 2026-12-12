import { mkdirSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import { dirname } from "node:path";
import { format } from "prettier";

/** JSON text formatted exactly as `prettier --check` expects, so output is stable and lint-clean. */
export async function formatJson(value: unknown): Promise<string> {
  return format(JSON.stringify(value), { parser: "json", printWidth: 100 });
}

/** Write JSON only if it changed, so an unchanged rerun leaves files (and git) untouched. */
export async function writeJsonIfChanged(path: string, value: unknown): Promise<boolean> {
  const text = await formatJson(value);
  if (existsSync(path) && readFileSync(path, "utf8") === text) return false;
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, text);
  return true;
}
