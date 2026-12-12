// robots.txt guard for every download the pipelines make. Before the first request to a host in a
// run, its /robots.txt is read once (honest User-Agent) and kept for the rest of the run; a URL
// whose path is disallowed for all agents ("*") or for our agent token is refused with an error.
// Nothing is allow-listed: the only way past a Disallow is to get the file from a host that allows
// it. A host with no robots.txt (HTTP 404, and, as RFC 9309 says, any other 4xx) is allowed; a
// robots.txt that cannot be read (5xx, network error) refuses the host, as RFC 9309 says.
// Offline runs never reach this: the download helpers serve the cache before asking, and a run
// started with --offline that gets here anyway is stopped before any network check.
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { requestHeaders, userAgent } from "./useragent.ts";

/** The product token in our User-Agent ("EveryTaxDollarBot/1.0 (+...)"). */
export const AGENT_TOKEN = "EveryTaxDollarBot";

export interface RobotsRule {
  allow: boolean;
  /** The rule's path pattern as written ("/dissemination/", "/*.pdf$"). */
  pattern: string;
}

export interface RobotsGroup {
  /** User-agent lines of the group, lower-cased. */
  agents: string[];
  rules: RobotsRule[];
}

export type RobotsVerdict = { allowed: true } | { allowed: false; agent: string; rule: string };

export class RobotsDisallowedError extends Error {
  constructor(
    readonly url: string,
    readonly agent: string,
    readonly rule: string,
  ) {
    super(
      `robots.txt of ${new URL(url).origin} disallows ${url} for User-agent "${agent}" (Disallow: ${rule}). ` +
        `We respect robots.txt: get this file from a source that allows it.`,
    );
    this.name = "RobotsDisallowedError";
  }
}

/** Groups of a robots.txt body (RFC 9309): consecutive user-agent lines, then their rules. */
export function parseRobots(body: string): RobotsGroup[] {
  const groups: RobotsGroup[] = [];
  let current: RobotsGroup | null = null;
  let lastWasAgent = false;
  for (const raw of body.split(/\r\n|\r|\n/)) {
    const line = raw.replace(/#.*$/, "").trim();
    const colon = line.indexOf(":");
    if (colon < 0) continue;
    const key = line.slice(0, colon).trim().toLowerCase();
    const value = line.slice(colon + 1).trim();
    if (key === "user-agent") {
      if (!current || !lastWasAgent) {
        current = { agents: [], rules: [] };
        groups.push(current);
      }
      current.agents.push(value.toLowerCase());
      lastWasAgent = true;
    } else if (key === "allow" || key === "disallow") {
      lastWasAgent = false;
      // An empty Disallow allows everything: it is no rule at all.
      if (current && value !== "") current.rules.push({ allow: key === "allow", pattern: value });
    } else {
      // Sitemap, Crawl-delay and other lines do not end a group's user-agent list in practice,
      // but they are not rules either.
      if (key !== "sitemap") lastWasAgent = false;
    }
  }
  return groups;
}

function patternRegex(pattern: string): RegExp {
  const anchored = pattern.endsWith("$");
  const body = anchored ? pattern.slice(0, -1) : pattern;
  const escaped = body
    .split("*")
    .map((part) => part.replace(/[.+?^${}()|[\]\\]/g, "\\$&"))
    .join(".*");
  return new RegExp(`^${escaped}${anchored ? "$" : ""}`);
}

/** Percent-encoding normalized the same way on both sides, so "%7E" and "~" compare equal. */
function normalize(text: string): string {
  return text.replace(/%[0-9a-fA-F]{2}/g, (m) => {
    const c = String.fromCharCode(Number.parseInt(m.slice(1), 16));
    return /[A-Za-z0-9\-._~]/.test(c) ? c : m.toUpperCase();
  });
}

/** The longest matching rule (an Allow wins a tie), or undefined when none matches. */
export function matchingRule(rules: RobotsRule[], path: string): RobotsRule | undefined {
  let best: RobotsRule | undefined;
  for (const rule of rules) {
    if (!patternRegex(normalize(rule.pattern)).test(normalize(path))) continue;
    const longer = !best || rule.pattern.length > best.pattern.length;
    const tieAllow = best && rule.pattern.length === best.pattern.length && rule.allow;
    if (longer || tieAllow) best = rule;
  }
  return best;
}

/**
 * Whether `pathAndQuery` may be fetched under this robots.txt. The rules of the "*" groups and of
 * the groups naming our token are each read on their own; a Disallow in either refuses the URL.
 */
export function robotsVerdict(
  body: string,
  pathAndQuery: string,
  token: string = AGENT_TOKEN,
): RobotsVerdict {
  if (pathAndQuery === "/robots.txt") return { allowed: true };
  const groups = parseRobots(body);
  const own = token.toLowerCase();
  const sets: [string, RobotsRule[]][] = [
    ["*", groups.filter((g) => g.agents.includes("*")).flatMap((g) => g.rules)],
    [token, groups.filter((g) => g.agents.includes(own)).flatMap((g) => g.rules)],
  ];
  for (const [agent, rules] of sets) {
    const rule = matchingRule(rules, pathAndQuery);
    if (rule && !rule.allow) return { allowed: false, agent, rule: rule.pattern };
  }
  return { allowed: true };
}

/** robots.txt bodies by origin for this run; null when the host has none. */
const bodies = new Map<string, string | null>();
const pending = new Map<string, Promise<string | null>>();

/** Forget every robots.txt read in this run (tests). */
export function clearRobotsCache(): void {
  bodies.clear();
  pending.clear();
}

/**
 * Give the guard a robots.txt body for an origin without fetching it (tests, with canned bodies);
 * null records a host with no robots.txt.
 */
export function setRobotsBody(origin: string, body: string | null): void {
  bodies.set(new URL(origin).origin, body);
}

function bodyFromStatus(origin: string, status: number, text: () => string): string | null {
  if (status >= 200 && status < 300) return text();
  if (status >= 400 && status < 500) return null;
  throw new Error(
    `Could not read ${origin}/robots.txt (HTTP ${status}); refusing to fetch from ${origin} until it can be read`,
  );
}

function assertNotOffline(url: string): void {
  if (process.argv.includes("--offline"))
    throw new Error(`Offline run tried to reach ${url}; offline runs make no network requests`);
}

async function readRobots(origin: string, fetchImpl: typeof fetch): Promise<string | null> {
  let response: Response;
  try {
    response = await fetchImpl(`${origin}/robots.txt`, {
      headers: requestHeaders({ accept: "text/plain, */*;q=0.5" }),
      redirect: "follow",
      signal: AbortSignal.timeout(60_000),
    });
  } catch (error) {
    throw new Error(`Could not read ${origin}/robots.txt; refusing to fetch from ${origin}`, {
      cause: error,
    });
  }
  const text = await response.text();
  return bodyFromStatus(origin, response.status, () => text);
}

function verdictFor(url: string, body: string | null): RobotsVerdict {
  if (body === null) return { allowed: true };
  const u = new URL(url);
  return robotsVerdict(body, `${u.pathname}${u.search}`);
}

function refuseIfDisallowed(url: string, verdict: RobotsVerdict): void {
  if (!verdict.allowed) throw new RobotsDisallowedError(url, verdict.agent, verdict.rule);
}

export interface RobotsOptions {
  /** Used for robots.txt only; defaults to global fetch. */
  fetchImpl?: typeof fetch;
}

/** The verdict for `url`, reading its host's robots.txt once per run. */
export async function checkRobots(
  url: string,
  options: RobotsOptions = {},
): Promise<RobotsVerdict> {
  const origin = new URL(url).origin;
  if (!bodies.has(origin)) {
    assertNotOffline(url);
    let p = pending.get(origin);
    if (!p) {
      p = readRobots(origin, options.fetchImpl ?? fetch);
      pending.set(origin, p);
    }
    try {
      bodies.set(origin, await p);
    } finally {
      pending.delete(origin);
    }
  }
  return verdictFor(url, bodies.get(origin) ?? null);
}

/** Throw a RobotsDisallowedError when robots.txt disallows `url`. */
export async function assertRobotsAllowed(url: string, options: RobotsOptions = {}): Promise<void> {
  refuseIfDisallowed(url, await checkRobots(url, options));
}

/** fetch() behind the robots.txt guard. */
export async function robotsFetch(
  input: string | URL,
  init?: RequestInit,
  options: RobotsOptions = {},
): Promise<Response> {
  await assertRobotsAllowed(String(input), options);
  return (options.fetchImpl ?? fetch)(input, init);
}

/** The same check for synchronous (curl) downloads. */
export function assertRobotsAllowedSync(url: string): void {
  const origin = new URL(url).origin;
  if (!bodies.has(origin)) {
    assertNotOffline(url);
    const dir = mkdtempSync(join(tmpdir(), "robots-"));
    const out = join(dir, "robots.txt");
    try {
      let status: number;
      try {
        status = Number(
          execFileSync(
            "curl",
            [
              "-sS",
              "-L",
              "--max-time",
              "60",
              "-A",
              userAgent(),
              "-o",
              out,
              "-w",
              "%{http_code}",
              `${origin}/robots.txt`,
            ],
            { stdio: ["ignore", "pipe", "pipe"] },
          ).toString(),
        );
      } catch (error) {
        throw new Error(`Could not read ${origin}/robots.txt; refusing to fetch from ${origin}`, {
          cause: error,
        });
      }
      bodies.set(
        origin,
        bodyFromStatus(origin, status, () => readFileSync(out, "utf8")),
      );
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }
  refuseIfDisallowed(url, verdictFor(url, bodies.get(origin) ?? null));
}
