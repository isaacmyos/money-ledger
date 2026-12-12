// The production response headers, read from vercel.json so the e2e server and the screenshot
// scripts never restate (and drift from) the Content-Security-Policy (review M19).
import { readFileSync } from "node:fs";

interface VercelConfig {
  headers: { source: string; headers: { key: string; value: string }[] }[];
}

const vercel = JSON.parse(
  readFileSync(new URL("../vercel.json", import.meta.url), "utf8"),
) as VercelConfig;

/** Lower-cased header names and their values, as vercel.json sends them on every path. */
export const PRODUCTION_HEADERS: Readonly<Record<string, string>> = Object.fromEntries(
  vercel.headers.flatMap((h) => h.headers).map((h) => [h.key.toLowerCase(), h.value]),
);
