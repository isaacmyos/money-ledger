// The robots.txt guard (pipeline/lib/robots.ts), with canned robots.txt bodies: no network.
import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, afterEach, beforeEach, describe, expect, it } from "vitest";
import { cacheFile } from "../pipeline/checkbooks/lib/stream-download.ts";
import {
  AGENT_TOKEN,
  assertRobotsAllowed,
  checkRobots,
  clearRobotsCache,
  parseRobots,
  RobotsDisallowedError,
  robotsVerdict,
  setRobotsBody,
} from "../pipeline/lib/robots.ts";

const ROOT = join(import.meta.dirname, "..");

/** https://app.fac.gov/robots.txt as served on 2026-12-12. */
const FAC_APP = "User-agent: *\nDisallow: /\n";

const allowed = (body: string, path: string) => robotsVerdict(body, path).allowed;

describe("robots.txt rules", () => {
  it("refuses everything on app.fac.gov but robots.txt itself", () => {
    expect(allowed(FAC_APP, "/dissemination/report/pdf/2025-12-GSAFAC-0000424030")).toBe(false);
    expect(allowed(FAC_APP, "/dissemination/summary/2025-06-GSAFAC-0000408110")).toBe(false);
    expect(allowed(FAC_APP, "/")).toBe(false);
    expect(allowed(FAC_APP, "/robots.txt")).toBe(true);
    expect(robotsVerdict(FAC_APP, "/x")).toEqual({ allowed: false, agent: "*", rule: "/" });
  });

  it("applies our own group, matched without regard to case", () => {
    const body = "User-agent: everytaxdollarbot\nDisallow: /private/\n";
    expect(allowed(body, "/private/file.csv")).toBe(false);
    expect(allowed(body, "/public/file.csv")).toBe(true);
    expect(robotsVerdict(body, "/private/x")).toMatchObject({ agent: AGENT_TOKEN });
  });

  it("refuses a path disallowed for * even when our own group allows it, and the reverse", () => {
    const star = "User-agent: *\nDisallow: /data/\n\nUser-agent: EveryTaxDollarBot\nAllow: /\n";
    expect(allowed(star, "/data/x.csv")).toBe(false);
    const own = "User-agent: *\nAllow: /\n\nUser-agent: EveryTaxDollarBot\nDisallow: /data/\n";
    expect(allowed(own, "/data/x.csv")).toBe(false);
    expect(allowed(own, "/other")).toBe(true);
  });

  it("ignores groups for other agents", () => {
    const body = "User-agent: GPTBot\nUser-agent: CCBot\nDisallow: /\n\nUser-agent: *\nDisallow:\n";
    expect(parseRobots(body)).toHaveLength(2);
    expect(allowed(body, "/anything")).toBe(true);
  });

  it("uses the longest match, with Allow winning a tie", () => {
    const body = "User-agent: *\nDisallow: /reports\nAllow: /reports/public\n";
    expect(allowed(body, "/reports/public/a.pdf")).toBe(true);
    expect(allowed(body, "/reports/internal/a.pdf")).toBe(false);
    expect(allowed(body, "/reportsX")).toBe(false);
    const tie = "User-agent: *\nDisallow: /a\nAllow: /a\n";
    expect(allowed(tie, "/a/b")).toBe(true);
  });

  it("understands * and $ in patterns, and matches the query string", () => {
    const body = "User-agent: *\nDisallow: /*.pdf$\nDisallow: /search?*q=\n";
    expect(allowed(body, "/files/a.pdf")).toBe(false);
    expect(allowed(body, "/files/a.pdf?download=1")).toBe(true);
    expect(allowed(body, "/search?lang=en&q=budget")).toBe(false);
    expect(allowed(body, "/search")).toBe(true);
  });

  it("treats an empty Disallow, comments and stray lines as no rule", () => {
    const body =
      "# hello\nSitemap: https://x.gov/sitemap.xml\nUser-agent: * # all\nDisallow:\nCrawl-delay: 5\n";
    expect(allowed(body, "/anything")).toBe(true);
    expect(allowed("", "/anything")).toBe(true);
    expect(allowed("<html><body>Not found</body></html>", "/anything")).toBe(true);
  });

  it("compares percent-encoded and plain characters alike", () => {
    const body = "User-agent: *\nDisallow: /~staff/\n";
    expect(allowed(body, "/%7Estaff/a")).toBe(false);
  });
});

describe("robots.txt guard", () => {
  const argv = process.argv;
  beforeEach(() => clearRobotsCache());
  afterEach(() => {
    process.argv = argv;
    clearRobotsCache();
  });

  const fakeFetch = (status: number, body: string, calls: string[]) =>
    (async (url: string | URL) => {
      calls.push(String(url));
      return new Response(body, { status });
    }) as typeof fetch;

  it("reads each host's robots.txt once per run", async () => {
    const calls: string[] = [];
    const fetchImpl = fakeFetch(200, "User-agent: *\nDisallow: /private/\n", calls);
    await assertRobotsAllowed("https://data.example.gov/public/a.csv", { fetchImpl });
    await assertRobotsAllowed("https://data.example.gov/public/b.csv", { fetchImpl });
    await expect(
      assertRobotsAllowed("https://data.example.gov/private/c.csv", { fetchImpl }),
    ).rejects.toThrow(RobotsDisallowedError);
    expect(calls).toEqual(["https://data.example.gov/robots.txt"]);
  });

  it("refuses app.fac.gov with a clear error", async () => {
    const calls: string[] = [];
    const url = "https://app.fac.gov/dissemination/report/pdf/2025-12-GSAFAC-0000424030";
    const error = await assertRobotsAllowed(url, { fetchImpl: fakeFetch(200, FAC_APP, calls) })
      .then(() => null)
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(RobotsDisallowedError);
    expect(String(error)).toMatch(/robots\.txt of https:\/\/app\.fac\.gov disallows .* "\*"/);
  });

  it("allows a host with no robots.txt", async () => {
    const calls: string[] = [];
    const v = await checkRobots("https://www.example.gov/a.pdf", {
      fetchImpl: fakeFetch(404, "Not found", calls),
    });
    expect(v.allowed).toBe(true);
  });

  it("refuses a host whose robots.txt cannot be read", async () => {
    const calls: string[] = [];
    await expect(
      assertRobotsAllowed("https://down.example.gov/a.csv", {
        fetchImpl: fakeFetch(503, "busy", calls),
      }),
    ).rejects.toThrow(/Could not read https:\/\/down\.example\.gov\/robots\.txt \(HTTP 503\)/);
    const failing = (async () => {
      throw new Error("ECONNRESET");
    }) as typeof fetch;
    await expect(
      assertRobotsAllowed("https://gone.example.gov/a.csv", { fetchImpl: failing }),
    ).rejects.toThrow(/Could not read/);
  });

  it("makes no network check in an --offline run", async () => {
    process.argv = [...argv, "--offline"];
    const calls: string[] = [];
    await expect(
      assertRobotsAllowed("https://data.example.gov/a.csv", {
        fetchImpl: fakeFetch(404, "", calls),
      }),
    ).rejects.toThrow(/Offline run/);
    expect(calls).toEqual([]);
  });

  describe("in the shared checkbook downloader", () => {
    const root = mkdtempSync(join(tmpdir(), "robots-"));
    afterAll(() => rmSync(root, { recursive: true, force: true }));

    it("refuses before downloading, and serves a verified cache offline without asking", async () => {
      setRobotsBody("https://app.fac.gov", FAC_APP);
      setRobotsBody("https://data.example.gov", null);
      const calls: string[] = [];
      const fetchImpl = fakeFetch(200, "a,b\n1,2\n", calls);
      const manifest = { worker: "test", entries: [] };
      const options = { repoRoot: root, manifest, today: "2026-12-12", offline: false, fetchImpl };
      await expect(
        cacheFile(
          options,
          "https://app.fac.gov/dissemination/report/pdf/x",
          "data/raw/checkbooks/t/x.pdf",
          "x",
        ),
      ).rejects.toThrow(RobotsDisallowedError);
      expect(calls).toEqual([]);

      await cacheFile(
        options,
        "https://data.example.gov/a.csv",
        "data/raw/checkbooks/t/a.csv",
        "a",
      );
      expect(calls).toEqual(["https://data.example.gov/a.csv"]);

      clearRobotsCache();
      process.argv = [...argv, "--offline"];
      await cacheFile(
        { ...options, offline: true },
        "https://data.example.gov/a.csv",
        "data/raw/checkbooks/t/a.csv",
        "a",
      );
      expect(calls).toHaveLength(1);
    });
  });
});

describe("raw-file manifests", () => {
  // Hosts whose robots.txt is known to disallow us: no manifest may record a download from them.
  const KNOWN: Record<string, string> = { "https://app.fac.gov": FAC_APP };

  it("record no download that a known robots.txt disallows", () => {
    const dir = join(ROOT, "data", "raw-manifests");
    const refused: string[] = [];
    for (const f of readdirSync(dir).filter((n) => n.endsWith(".json"))) {
      const m = JSON.parse(readFileSync(join(dir, f), "utf8")) as { entries?: { url: string }[] };
      for (const e of m.entries ?? []) {
        const u = new URL(e.url);
        const body = KNOWN[u.origin];
        if (body && !robotsVerdict(body, `${u.pathname}${u.search}`).allowed)
          refused.push(`${f}: ${e.url}`);
      }
    }
    expect(refused).toEqual([]);
  });
});
