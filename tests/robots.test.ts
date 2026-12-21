// The robots.txt guard (pipeline/lib/fetch/robots.ts), with canned robots.txt bodies: no network.
import { readdirSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { cacheFile } from "../pipeline/lib/fetch/index.ts";
import {
  AGENT_TOKEN,
  API_EXEMPTIONS,
  apiExemption,
  assertRobotsAllowed,
  checkRobots,
  clearRobotsCache,
  parseRobots,
  reserveApiSlot,
  RobotsDisallowedError,
  robotsVerdict,
  setRobotsBody,
} from "../pipeline/lib/fetch/robots.ts";
import { suiteDir } from "./support/temp.ts";
import { z } from "zod";
import { readJson } from "../shared/read-json.ts";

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

  it("honors a group naming one of Claude's agents, since our fetches are Claude-driven (Iowa, Anchorage)", () => {
    const iowa =
      "User-agent: *\nAllow: /\n\nUser-agent: ClaudeBot\nDisallow: /\n\nUser-agent: anthropic-ai\nDisallow: /\n";
    expect(allowed(iowa, "/dataset/1021")).toBe(false);
    expect(robotsVerdict(iowa, "/x")).toMatchObject({ allowed: false, agent: "ClaudeBot" });
    // Even on an allowlisted API path (own groups only), Claude's group still refuses.
    expect(robotsVerdict(iowa, "/resource/x.json", AGENT_TOKEN, true).allowed).toBe(false);
    // A site that names Claude only to allow it changes nothing.
    expect(allowed("User-agent: *\nAllow: /\n\nUser-agent: Claude-Web\nAllow: /\n", "/x")).toBe(
      true,
    );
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
    const transport = fakeFetch(200, "User-agent: *\nDisallow: /private/\n", calls);
    await assertRobotsAllowed("https://data.example.gov/public/a.csv", { transport });
    await assertRobotsAllowed("https://data.example.gov/public/b.csv", { transport });
    await expect(
      assertRobotsAllowed("https://data.example.gov/private/c.csv", { transport }),
    ).rejects.toThrow(RobotsDisallowedError);
    expect(calls).toEqual(["https://data.example.gov/robots.txt"]);
  });

  it("refuses app.fac.gov with a clear error", async () => {
    const calls: string[] = [];
    const url = "https://app.fac.gov/dissemination/report/pdf/2025-12-GSAFAC-0000424030";
    const error = await assertRobotsAllowed(url, { transport: fakeFetch(200, FAC_APP, calls) })
      .then(() => null)
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(RobotsDisallowedError);
    expect(String(error)).toMatch(/robots\.txt of https:\/\/app\.fac\.gov disallows .* "\*"/);
  });

  it("allows a host with no robots.txt", async () => {
    const calls: string[] = [];
    const v = await checkRobots("https://www.example.gov/a.pdf", {
      transport: fakeFetch(404, "Not found", calls),
    });
    expect(v.allowed).toBe(true);
  });

  it("refuses a host whose robots.txt cannot be read", async () => {
    const calls: string[] = [];
    await expect(
      assertRobotsAllowed("https://down.example.gov/a.csv", {
        transport: fakeFetch(503, "busy", calls),
      }),
    ).rejects.toThrow(/Could not read https:\/\/down\.example\.gov\/robots\.txt \(HTTP 503\)/);
    const failing = (async () => {
      throw new Error("ECONNRESET");
    }) as typeof fetch;
    await expect(
      assertRobotsAllowed("https://gone.example.gov/a.csv", { transport: failing }),
    ).rejects.toThrow(/Could not read/);
  });

  it("makes no network check in an --offline run", async () => {
    process.argv = [...argv, "--offline"];
    const calls: string[] = [];
    await expect(
      assertRobotsAllowed("https://data.example.gov/a.csv", {
        transport: fakeFetch(404, "", calls),
      }),
    ).rejects.toThrow(/Offline run/);
    expect(calls).toEqual([]);
  });

  describe("in the shared checkbook downloader", () => {
    const root = suiteDir("robots");

    it("refuses before downloading, and serves a verified cache offline without asking", async () => {
      setRobotsBody("https://app.fac.gov", FAC_APP);
      setRobotsBody("https://data.example.gov", null);
      const calls: string[] = [];
      const transport = fakeFetch(200, "a,b\n1,2\n", calls);
      const manifest = { worker: "test", entries: [] };
      const options = { repoRoot: root, manifest, today: "2026-12-12", offline: false, transport };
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

/** The rules of https://data.ok.gov/robots.txt that matter here, as served on 2026-12-12 (the
 * OpenGov CKAN default, also served by data.boston.gov, data.houstontx.gov, azprod.ogopendata.com). */
const OPENGOV_CKAN =
  "User-agent: *\nDisallow: /dataset/activity/*\nDisallow: /datastore/*\nDisallow: /user/*\n" +
  "Disallow: /api/\nDisallow: /*.gz$\n\nUser-agent: *\nCrawl-delay: 10\n\nUser-agent: AhrefsBot\nDisallow: /\n";
/** drive.google.com/robots.txt, 2026-12-12: the rules that refuse /uc downloads. */
const DRIVE =
  "User-agent: *\nCrawl-delay: 1\nAllow: /$\nAllow: /file\nDisallow: /open\nDisallow: /\n";
/** kanview.ks.gov/robots.txt, 2026-12-12. */
const KANVIEW = "User-agent: *\nDisallow: /\n";
/** capitol.texas.gov/robots.txt, 2026-12-12 (excerpt). */
const TEXAS = "User-agent: *\nDisallow: /BillLookup/\nDisallow: /Reports/\nDisallow: /Search/\n";
/** api.sf.gov/robots.txt, 2026-12-12. */
const ALL = "User-agent: *\nDisallow: /\n";

describe("documented-API allowlist", () => {
  beforeEach(() => clearRobotsCache());
  afterEach(() => clearRobotsCache());

  const OK_SQL =
    "https://data.ok.gov/api/3/action/datastore_search_sql?sql=SELECT%20count(*)%20FROM%20%22x%22";

  it("lets an allowlisted API path through the host's default /api/ block", async () => {
    setRobotsBody("https://data.ok.gov", OPENGOV_CKAN);
    expect(robotsVerdict(OPENGOV_CKAN, "/api/3/action/package_show?id=x").allowed).toBe(false);
    const v = await checkRobots(OK_SQL);
    expect(v).toMatchObject({ allowed: true, exemption: { host: "data.ok.gov" } });
    await expect(assertRobotsAllowed(OK_SQL)).resolves.toBeUndefined();
    for (const host of ["data.boston.gov", "data.houstontx.gov", "azprod.ogopendata.com"]) {
      setRobotsBody(`https://${host}`, OPENGOV_CKAN);
      expect((await checkRobots(`https://${host}/api/3/action/package_show?id=x`)).allowed).toBe(
        true,
      );
    }
    setRobotsBody("https://southdakota.spending.socrata.com", ALL);
    expect(
      (await checkRobots("https://southdakota.spending.socrata.com/resource/7uwr-juaf.json"))
        .allowed,
    ).toBe(true);
  });

  it("refuses every other path on an allowlisted host", async () => {
    setRobotsBody("https://data.ok.gov", OPENGOV_CKAN);
    setRobotsBody("https://southdakota.spending.socrata.com", ALL);
    for (const url of [
      "https://data.ok.gov/api/action/package_show?id=x",
      "https://data.ok.gov/api/2/rest/dataset/x",
      "https://data.ok.gov/api/3/action", // no trailing slash: not the prefix
      "https://data.ok.gov/api/3/action/../../datastore/dump/abc",
      "https://data.ok.gov/api/3/action/%2e%2e/%2e%2e/datastore/dump/abc",
      "https://data.ok.gov/api/3/action/x%2F..%2F..%2Fuser%2Fx",
      "https://data.ok.gov/datastore/dump/4206af0f-8ef1-4cb7-9d8d-b46906213f02",
      "https://data.ok.gov/dataset/activity/x",
      "https://data.ok.gov/user/login",
      "https://southdakota.spending.socrata.com/api/totals.json?child_entity=expense_category",
      "https://southdakota.spending.socrata.com/api/views/7uwr-juaf/rows.csv",
      "https://southdakota.spending.socrata.com/",
    ])
      await expect(assertRobotsAllowed(url), url).rejects.toThrow(RobotsDisallowedError);
    expect(apiExemption("http://data.ok.gov/api/3/action/package_show")).toBeUndefined();
    expect(apiExemption("https://data.ok.gov:8443/api/3/action/package_show")).toBeUndefined();
    expect(apiExemption("https://evil.data.ok.gov/api/3/action/package_show")).toBeUndefined();
    expect(apiExemption("https://data.ok.gov.evil.com/api/3/action/package_show")).toBeUndefined();
  });

  it("still obeys a robots.txt group that names us, and a robots.txt that cannot be read", async () => {
    const own = `${OPENGOV_CKAN}\nUser-agent: EveryTaxDollarBot\nDisallow: /api/\n`;
    setRobotsBody("https://data.ok.gov", own);
    await expect(assertRobotsAllowed(OK_SQL)).rejects.toThrow(/"EveryTaxDollarBot"/);
    clearRobotsCache();
    const transport = (async () => new Response("busy", { status: 503 })) as typeof fetch;
    await expect(assertRobotsAllowed(OK_SQL, { transport })).rejects.toThrow(/Could not read/);
  });

  it("keeps app.fac.gov, kanview.ks.gov, drive.google.com, capitol.texas.gov and api.sf.gov refused", async () => {
    const refused: [string, string][] = [
      ["https://app.fac.gov/dissemination/report/pdf/2025-12-GSAFAC-0000424030", FAC_APP],
      ["https://app.fac.gov/api/3/action/package_show?id=x", FAC_APP],
      ["https://kanview.ks.gov/DataDownload.aspx", KANVIEW],
      ["https://kanview.ks.gov/api/3/action/package_show?id=x", KANVIEW],
      ["https://drive.google.com/uc?export=download&id=107s5Poa_QScaKEnYxbdKtZzIJw6CkBVw", DRIVE],
      ["https://capitol.texas.gov/BillLookup/History.aspx?LegSess=89R&Bill=SB1", TEXAS],
      ["https://api.sf.gov/documents/10951/AAO_FY2024-25__FY2025-26_-_FINAL_7.31.24.pdf", ALL],
    ];
    for (const [url, body] of refused) {
      setRobotsBody(new URL(url).origin, body);
      expect(apiExemption(url), url).toBeUndefined();
      await expect(assertRobotsAllowed(url), url).rejects.toThrow(RobotsDisallowedError);
    }
    const hosts = API_EXEMPTIONS.map((e) => e.host);
    for (const host of [
      "app.fac.gov",
      "kanview.ks.gov",
      "drive.google.com",
      "capitol.texas.gov",
      "api.sf.gov",
      "api.bls.gov",
    ])
      expect(hosts).not.toContain(host);
  });

  it("records docs, a reason and a narrow prefix for every entry", () => {
    for (const e of API_EXEMPTIONS) {
      expect(e.host).toMatch(/^[a-z0-9.-]+$/);
      expect(e.pathPrefix).toMatch(/^\/[^*$?]+\/$/);
      expect(e.pathPrefix).not.toBe("/");
      expect(e.docs).toMatch(/^https:\/\//);
      expect(e.reason.length).toBeGreaterThan(20);
      expect(e.reason).not.toMatch(/\n/);
      expect(e.minIntervalMs).toBeGreaterThanOrEqual(1000);
    }
  });

  it("paces requests to an allowlisted host at least a second apart", () => {
    expect(reserveApiSlot(OK_SQL, 10_000)).toBe(0);
    expect(reserveApiSlot("https://data.ok.gov/api/3/action/package_show?id=x", 10_200)).toBe(800);
    // A third request booked at the same moment waits for the second one's slot too.
    expect(reserveApiSlot("https://data.ok.gov/dataset/x/resource/y/download/z.csv", 10_200)).toBe(
      1800,
    );
    expect(reserveApiSlot(OK_SQL, 20_000)).toBe(0);
    // Other hosts, allowlisted or not, keep their own clocks.
    expect(reserveApiSlot("https://data.boston.gov/api/3/action/package_show?id=x", 20_000)).toBe(
      0,
    );
    expect(reserveApiSlot("https://data.example.gov/a.csv", 20_000)).toBe(0);
    expect(reserveApiSlot("https://data.example.gov/b.csv", 20_000)).toBe(0);
  });
});

/** What every manifest has, the federal one (which keeps no files) included: each entry's URL. */
const manifestUrls = z.looseObject({
  entries: z.array(z.looseObject({ url: z.string() })).optional(),
});

describe("raw-file manifests", () => {
  // Hosts whose robots.txt is known to disallow us: no manifest may record a download from them.
  const KNOWN: Record<string, string> = { "https://app.fac.gov": FAC_APP };

  it("record no download that a known robots.txt disallows", () => {
    const dir = join(ROOT, "data", "raw-manifests");
    const refused: string[] = [];
    for (const f of readdirSync(dir, { recursive: true, encoding: "utf8" }).filter((n) =>
      n.endsWith(".json"),
    )) {
      const m = readJson(join(dir, f), manifestUrls);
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
