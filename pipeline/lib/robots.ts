// robots.txt guard for every download the pipelines make. Before the first request to a host in a
// run, its /robots.txt is read once (honest User-Agent) and kept for the rest of the run; a URL
// whose path is disallowed for all agents ("*") or for our agent token is refused with an error.
// The only way past a Disallow is to get the file from a host that allows it, with one reviewed
// exception: the documented public APIs in API_EXEMPTIONS below. A host with no robots.txt (HTTP 404, and, as RFC 9309 says, any other 4xx) is allowed; a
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

/**
 * Our fetches are driven by Claude, so a robots.txt group naming one of Claude's agents applies to
 * us too: a Disallow there refuses the URL, like one in our own group. That includes allowlisted
 * API paths.
 */
export const CLAUDE_TOKENS = [
  "ClaudeBot",
  "Claude-User",
  "Claude-SearchBot",
  "Claude-Web",
  "anthropic-ai",
];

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

export type RobotsVerdict =
  { allowed: true; exemption?: ApiExemption } | { allowed: false; agent: string; rule: string };

// ---------------------------------------------------------------------------------------------
// Reviewed allowlist: documented public government open-data APIs.
//
// Ruling (site owner, in chat, 2026-12-12; recorded in docs/operations.md, "Network etiquette"):
// robots.txt governs crawling of web pages, forms and file downloads, and we keep obeying it
// there. A documented public API that the publisher (or its platform) offers for programmatic use
// is governed by its own terms: keys, rate limits. Many open-data portals' default robots.txt
// disallows /api/ only to keep search engines out, so for the exact host and path prefix of such
// an API, and nothing else, the guard skips the robots.txt rules of the "*" group.
//
// What still applies to an exempt URL:
// - a robots.txt group that names our own token (a publisher that singles us out is not the
//   search-engine default this ruling is about), and a robots.txt that cannot be read;
// - our honest User-Agent, the API's keys and terms, and its rate limit: at least
//   minIntervalMs between requests to the host (1 second unless the docs set another limit),
//   enforced by assertRobotsAllowed, robotsFetch and assertRobotsAllowedSync;
// - any bot block: a CloudFront, Akamai or Cloudflare 403 (or a challenge page) stops the run.
//   We never route around one.
// Not exempt: HTML pages, forms, file downloads and every other path on these hosts (including
// CKAN's /datastore/dump/, which CKAN documents as a download, not as part of the API), and other
// hosts entirely, such as drive.google.com, capitol.texas.gov, app.fac.gov and kanview.ks.gov.
//
// An entry is added only after its API documentation, from the publisher or its platform, has been
// read and confirms the path is offered for public programmatic use. Reviewed and left out on
// 2026-12-12: api.sf.gov (no API documentation found; our URLs there are PDF downloads),
// api.bls.gov /publicAPI/ (the documentation at www.bls.gov/developers/ answers our User-Agent
// with an Akamai 403 and data.bls.gov disallows all, so it could not be confirmed), and
// Socrata's /api/views/ (not in the SODA docs; they document /resource/ and /api/v3/views/).
// ---------------------------------------------------------------------------------------------

export interface ApiExemption {
  /** Exact host name, lower-case. */
  host: string;
  /** Narrow path prefix of the documented API, starting and ending with "/". */
  pathPrefix: string;
  /** The publisher's or platform's API documentation. */
  docs: string;
  /** One line: why this path is an API offered for public programmatic use. */
  reason: string;
  /** Minimum milliseconds between requests to this host. */
  minIntervalMs: number;
}

const CKAN_DOCS = "https://docs.ckan.org/en/latest/api/index.html";
const CKAN_REASON =
  "CKAN Action API (incl. DataStore datastore_* actions); the portal's robots.txt is the platform default that blocks /api/ for search engines";
const SODA_DOCS = "https://dev.socrata.com/docs/endpoints.html";

/** The reviewed allowlist. Change it only with a reviewed ruling, and update docs/operations.md. */
export const API_EXEMPTIONS: readonly ApiExemption[] = Object.freeze([
  {
    host: "data.ok.gov",
    pathPrefix: "/api/3/action/",
    docs: CKAN_DOCS,
    reason: `Oklahoma open-data portal: ${CKAN_REASON}`,
    minIntervalMs: 1000,
  },
  {
    host: "data.boston.gov",
    pathPrefix: "/api/3/action/",
    docs: CKAN_DOCS,
    reason: `Analyze Boston (City of Boston): ${CKAN_REASON}`,
    minIntervalMs: 1000,
  },
  {
    host: "data.houstontx.gov",
    pathPrefix: "/api/3/action/",
    docs: CKAN_DOCS,
    reason: `City of Houston open-data portal: ${CKAN_REASON}`,
    minIntervalMs: 1000,
  },
  {
    host: "azprod.ogopendata.com",
    pathPrefix: "/api/3/action/",
    docs: CKAN_DOCS,
    reason: `Arizona open-data portal (OpenGov-hosted CKAN): ${CKAN_REASON}`,
    minIntervalMs: 1000,
  },
  {
    host: "southdakota.spending.socrata.com",
    pathPrefix: "/resource/",
    docs: SODA_DOCS,
    reason:
      "Socrata SODA endpoint, which Socrata documents for every dataset on its platform; no published per-request limit without an app token, so 1 second",
    minIntervalMs: 1000,
  },
]);

/** The allowlist entry covering `url`, or undefined. Only plain https URLs on the exact host. */
export function apiExemption(url: string): ApiExemption | undefined {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return undefined;
  }
  if (u.protocol !== "https:" || u.port !== "" || u.username !== "" || u.password !== "")
    return undefined;
  // new URL() has already resolved dot segments; refuse anything that could still reach another
  // path once the server decodes it.
  if (/%2f|%5c|%2e|\\/i.test(u.pathname)) return undefined;
  const host = u.hostname.toLowerCase();
  return API_EXEMPTIONS.find((e) => e.host === host && u.pathname.startsWith(e.pathPrefix));
}

/** When the last request to each allowlisted host was (or is) due, in ms since the epoch. */
const lastApiRequest = new Map<string, number>();

/**
 * Book the next request to `url`'s host and return how many milliseconds to wait before making
 * it: 0 for a host not on the allowlist, otherwise whatever keeps minIntervalMs between requests.
 * Every request to an allowlisted host is paced, API or not.
 */
export function reserveApiSlot(url: string, now: number = Date.now()): number {
  const host = new URL(url).hostname.toLowerCase();
  const entry = API_EXEMPTIONS.find((e) => e.host === host);
  if (!entry) return 0;
  const last = lastApiRequest.get(host);
  const due = last === undefined ? now : Math.max(now, last + entry.minIntervalMs);
  lastApiRequest.set(host, due);
  return due - now;
}

function sleepSync(ms: number): void {
  if (ms > 0) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}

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
 * Whether `pathAndQuery` may be fetched under this robots.txt. The rules of the "*" groups, of the
 * groups naming our token and of the groups naming one of Claude's agents are each read on their
 * own; a Disallow in any of them refuses the URL. With `ownGroupOnly` (allowlisted API paths) the
 * "*" groups are skipped, but our own and Claude's are still read.
 */
export function robotsVerdict(
  body: string,
  pathAndQuery: string,
  token: string = AGENT_TOKEN,
  ownGroupOnly = false,
): RobotsVerdict {
  if (pathAndQuery === "/robots.txt") return { allowed: true };
  const groups = parseRobots(body);
  const named = [token, ...CLAUDE_TOKENS];
  const sets: [string, RobotsRule[]][] = named.map((t) => [
    t,
    groups.filter((g) => g.agents.includes(t.toLowerCase())).flatMap((g) => g.rules),
  ]);
  if (!ownGroupOnly)
    sets.unshift(["*", groups.filter((g) => g.agents.includes("*")).flatMap((g) => g.rules)]);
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
  lastApiRequest.clear();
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
  const exemption = apiExemption(url);
  if (body === null) return exemption ? { allowed: true, exemption } : { allowed: true };
  const u = new URL(url);
  const verdict = robotsVerdict(body, `${u.pathname}${u.search}`, AGENT_TOKEN, !!exemption);
  return verdict.allowed && exemption ? { allowed: true, exemption } : verdict;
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

/**
 * Throw a RobotsDisallowedError when robots.txt disallows `url`. Call it right before the request:
 * for an allowlisted host it also waits out the host's minimum interval between requests.
 */
export async function assertRobotsAllowed(url: string, options: RobotsOptions = {}): Promise<void> {
  refuseIfDisallowed(url, await checkRobots(url, options));
  const wait = reserveApiSlot(url);
  if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait));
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

/** The same check (and pacing) for synchronous (curl) downloads. */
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
  sleepSync(reserveApiSlot(url));
}
