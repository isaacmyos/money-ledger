// The production response headers and redirects, read from vercel.json so the e2e server and the
// screenshot scripts never restate (and drift from) the Content-Security-Policy (review M19) or
// the moved addresses (redesign D4).
import { fileURLToPath } from "node:url";
import { z } from "zod";
import { readJson } from "../shared/read-json.ts";

/** The parts of vercel.json read here; the rest of the file is Vercel's to check. */
const vercelConfig = z.looseObject({
  headers: z.array(
    z.object({
      source: z.string(),
      headers: z.array(z.object({ key: z.string(), value: z.string() })),
    }),
  ),
  redirects: z
    .array(
      z.object({ source: z.string(), destination: z.string(), permanent: z.boolean().optional() }),
    )
    .optional(),
});

const vercel = readJson(fileURLToPath(new URL("../vercel.json", import.meta.url)), vercelConfig);

/** Lower-cased header names and their values, as vercel.json sends them on every path. */
export const PRODUCTION_HEADERS: Readonly<Record<string, string>> = Object.fromEntries(
  vercel.headers.flatMap((h) => h.headers).map((h) => [h.key.toLowerCase(), h.value]),
);

export interface Redirect {
  pattern: RegExp;
  to: (path: string) => string;
  status: 307 | 308;
}

/**
 * vercel.json's redirects as matchers. Sources use Vercel's path syntax: ":st([a-z]{2})" is a
 * named segment with its own pattern, ":st" any one segment.
 */
export const REDIRECTS: readonly Redirect[] = (vercel.redirects ?? []).map((r) => {
  const names: string[] = [];
  const body = r.source.replace(
    /:(\w+)(\(([^)]*)\))?|([.*+?^${}|[\]\\])/g,
    (_m, name: string | undefined, _p, re: string | undefined, special: string | undefined) => {
      if (special !== undefined) return `\\${special}`;
      names.push(name ?? "");
      return `(${re ?? "[^/]+"})`;
    },
  );
  const pattern = new RegExp(`^${body}$`);
  return {
    pattern,
    to: (path: string) => {
      const m = pattern.exec(path);
      return names.reduce((d, n, i) => d.replace(`:${n}`, m?.[i + 1] ?? ""), r.destination);
    },
    status: r.permanent === false ? 307 : 308,
  };
});
