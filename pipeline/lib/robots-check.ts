// Dry check: run the robots.txt guard against every URL in data/raw-manifests/*.json, reading each
// host's robots.txt once, and list the URLs it would refuse, and how many fall under the
// documented-API allowlist (API_EXEMPTIONS in robots.ts). Downloads nothing else.
// Usage: NODE_USE_ENV_PROXY=1 npx tsx pipeline/lib/robots-check.ts   (exits 1 when any is refused)
import { readdirSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import { readJson } from "../../shared/read-json.ts";
import { checkRobots } from "./fetch/index.ts";

const DIR = join(import.meta.dirname, "..", "..", "data", "raw-manifests");

const urls = new Map<string, string[]>();
for (const f of readdirSync(DIR, { recursive: true, encoding: "utf8" })
  .filter((n) => n.endsWith(".json"))
  .sort()) {
  const m = readJson(join(DIR, f), z.object({ entries: z.array(z.object({ url: z.string() })) }));
  for (const e of m.entries) urls.set(e.url, [...(urls.get(e.url) ?? []), f]);
}

const refused: string[] = [];
const exempt = new Map<string, number>();
const unreadable = new Map<string, string>();
const origins = new Set<string>();
for (const [url, files] of urls) {
  const origin = new URL(url).origin;
  origins.add(origin);
  if (unreadable.has(origin)) continue;
  try {
    const v = await checkRobots(url);
    if (v.allowed && v.exemption) {
      const key = `${v.exemption.host}${v.exemption.pathPrefix}`;
      exempt.set(key, (exempt.get(key) ?? 0) + 1);
    }
    if (!v.allowed)
      refused.push(`${files.join(", ")}: ${url} (User-agent "${v.agent}", Disallow: ${v.rule})`);
  } catch (error) {
    unreadable.set(origin, error instanceof Error ? error.message : String(error));
  }
}

console.log(`${urls.size} URLs on ${origins.size} hosts`);
for (const [prefix, n] of exempt) console.log(`EXEMPT (documented API allowlist) ${prefix}: ${n}`);
for (const line of refused) console.log(`REFUSED ${line}`);
for (const [origin, why] of unreadable) console.log(`UNREADABLE ${origin}: ${why}`);
if (refused.length === 0 && unreadable.size === 0) console.log("No manifest URL is disallowed.");
if (refused.length > 0 || unreadable.size > 0) process.exitCode = 1;
