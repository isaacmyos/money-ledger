// The fetch client (pipeline/lib/fetch/), with an injected transport and canned robots.txt
// bodies: no network. Each fetch mode, the maximum age, POST fingerprints and the answers the
// client must refuse.
import {
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  utimesSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  cacheFile,
  fetchCached,
  fetchModeEnv,
  type FetchContext,
  headRequest,
  HttpError,
  postJson,
  type Transport,
} from "../pipeline/lib/fetch/index.ts";
import { fetchModeFrom, maxAgeDaysFrom } from "../pipeline/lib/fetch/mode.ts";
import { clearRobotsCache, setRobotsBody } from "../pipeline/lib/fetch/robots.ts";
import { sha256Hex } from "../pipeline/lib/hash.ts";
import type { RawFileEntry } from "../pipeline/lib/manifest.ts";
import { DEFAULT_USER_AGENT } from "../pipeline/lib/useragent.ts";

const ORIGIN = "https://data.example.gov";
const URL_A = `${ORIGIN}/a.csv`;
const PATH_A = "data/raw/test/a.csv";
const DAY_MS = 86_400_000;
const NOW = new Date("2026-12-17T12:00:00Z");

let root: string;
let calls: { url: string; init: RequestInit }[];
let answers: (() => Response)[];

/** A transport that answers from `answers` in order and records each request. */
const transport: Transport = (url, init) => {
  calls.push({ url, init });
  const next = answers.shift();
  if (!next) throw new Error(`unexpected request for ${url}`);
  return Promise.resolve(next());
};
const ok = (body: string) => () => new Response(body, { status: 200 });
const status = (code: number) => () => new Response("no", { status: code });

function context(entries: RawFileEntry[] = [], extra: Partial<FetchContext> = {}): FetchContext {
  return {
    repoRoot: root,
    manifest: { worker: "test", entries },
    today: "2026-12-17",
    offline: false,
    transport,
    now: () => NOW,
    ...extra,
  };
}

/** A cached copy of `body` at PATH_A, last fetched `daysAgo` days ago, and its manifest entry. */
function cached(body: string, daysAgo = 0, retrieved = "2026-01-02"): RawFileEntry {
  const abs = join(root, PATH_A);
  mkdirSync(dirname(abs), { recursive: true });
  writeFileSync(abs, body);
  const when = new Date(NOW.getTime() - daysAgo * DAY_MS);
  utimesSync(abs, when, when);
  return {
    url: URL_A,
    label: "A",
    path: PATH_A,
    retrieved,
    sha256: sha256Hex(body),
    bytes: body.length,
  };
}

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "fetch-test-"));
  calls = [];
  answers = [];
  clearRobotsCache();
  setRobotsBody(ORIGIN, null);
});

afterEach(() => {
  vi.unstubAllEnvs();
  rmSync(root, { recursive: true, force: true });
});

describe("cache mode (the default)", () => {
  it("reuses a verified cached copy without a request, keeping its entry", async () => {
    const ctx = context([cached("old")]);
    const got = await fetchCached(ctx, URL_A, PATH_A, "A, relabeled");
    expect(calls).toEqual([]);
    expect(got.bytes.toString()).toBe("old");
    expect(got.path).toBe(join(root, PATH_A));
    expect(ctx.manifest.entries).toEqual([{ ...cached("old"), label: "A, relabeled" }]);
  });

  it("downloads a file it has not cached, with our User-Agent, and records today", async () => {
    answers.push(ok("new"));
    const ctx = context();
    const entry = await cacheFile(ctx, URL_A, PATH_A, "A");
    expect(calls[0]?.init.headers).toMatchObject({ "user-agent": DEFAULT_USER_AGENT });
    expect(entry).toEqual({
      url: URL_A,
      label: "A",
      path: PATH_A,
      retrieved: "2026-12-17",
      sha256: sha256Hex("new"),
      bytes: 3,
    });
    expect(ctx.manifest.entries).toEqual([entry]);
  });

  it("downloads again when the cached copy no longer matches the manifest", async () => {
    const entry = cached("old");
    writeFileSync(join(root, PATH_A), "tampered");
    answers.push(ok("old"));
    const log: string[] = [];
    const got = await fetchCached(
      context([entry], { log: (l) => log.push(l) }),
      URL_A,
      PATH_A,
      "A",
    );
    expect(got.bytes.toString()).toBe("old");
    expect(got.entry.retrieved).toBe("2026-01-02");
    expect(log[0]).toMatch(/does not match the manifest/);
  });

  it("refuses a path outside data/raw/", async () => {
    await expect(cacheFile(context(), URL_A, "data/other/a.csv", "A")).rejects.toThrow(/data\/raw/);
  });
});

describe("maximum age", () => {
  it("reuses a copy fetched within the layer's maxAgeDays, and refetches an older one", async () => {
    const recent = context([cached("same", 3)], { maxAgeDays: 25 });
    await cacheFile(recent, URL_A, PATH_A, "A");
    expect(calls).toHaveLength(0);

    answers.push(ok("same"));
    const old = context([cached("same", 30)], { maxAgeDays: 25 });
    const entry = await cacheFile(old, URL_A, PATH_A, "A");
    expect(calls).toHaveLength(1);
    // Unchanged bytes keep their first retrieval date; the copy counts as fetched today.
    expect(entry.retrieved).toBe("2026-01-02");
    expect(Date.now() - statSync(join(root, PATH_A)).mtimeMs).toBeLessThan(60_000);
  });

  it("takes ML_FETCH_MAX_AGE_DAYS over the layer's own setting", async () => {
    vi.stubEnv("ML_FETCH_MAX_AGE_DAYS", "2");
    answers.push(ok("same"));
    await cacheFile(context([cached("same", 3)], { maxAgeDays: 25 }), URL_A, PATH_A, "A");
    expect(calls).toHaveLength(1);
  });

  it("never expires a copy when no maximum age is set", async () => {
    await cacheFile(context([cached("same", 3000)]), URL_A, PATH_A, "A");
    expect(calls).toHaveLength(0);
  });
});

describe("fresh mode", () => {
  beforeEach(() => vi.stubEnv("ML_FETCH_MODE", "fresh"));

  it("fetches again and keeps the retrieval date when the bytes are unchanged", async () => {
    answers.push(ok("same"));
    const entry = await cacheFile(context([cached("same")]), URL_A, PATH_A, "A");
    expect(calls).toHaveLength(1);
    expect(entry.retrieved).toBe("2026-01-02");
  });

  it("records today, and says so, when the source changed", async () => {
    answers.push(ok("changed"));
    const log: string[] = [];
    const ctx = context([cached("same")], { log: (l) => log.push(l) });
    const entry = await cacheFile(ctx, URL_A, PATH_A, "A");
    expect(entry).toMatchObject({ retrieved: "2026-12-17", sha256: sha256Hex("changed") });
    expect(log).toContain(`upstream file changed since 2026-01-02: ${URL_A}`);
    expect(ctx.manifest.entries).toHaveLength(1);
  });
});

describe("the publisher's dates (docs/source-dates.md)", () => {
  const dated = () => () =>
    new Response("new", {
      status: 200,
      headers: { "last-modified": "Tue, 14 Jan 2025 18:22:05 GMT", etag: '"abc"' },
    });

  it("records the answer's Last-Modified and ETag in the manifest entry", async () => {
    answers.push(dated());
    const entry = await cacheFile(context(), URL_A, PATH_A, "A");
    expect(entry).toMatchObject({ lastModified: "2025-01-14T18:22:05Z", etag: '"abc"' });
  });

  it("records neither when the server sends neither", async () => {
    answers.push(ok("new"));
    const entry = await cacheFile(context(), URL_A, PATH_A, "A");
    expect(entry).not.toHaveProperty("lastModified");
    expect(entry).not.toHaveProperty("etag");
  });

  it("records a portal's date on its dataset's entries when a reader downloads its metadata", async () => {
    const query = `${ORIGIN}/resource/abcd-1234.json?%24query=SELECT%20sum(x)`;
    const meta = `${ORIGIN}/api/views/abcd-1234.json`;
    answers.push(ok("[]"), ok(JSON.stringify({ id: "abcd-1234", rowsUpdatedAt: 1734652800 })));
    const ctx = context();
    await cacheFile(ctx, query, "data/raw/test/q.json", "Q");
    await cacheFile(ctx, meta, "data/raw/test/m.json", "M");
    const published = {
      date: "2024-12-20",
      field: "rowsUpdatedAt",
      from: meta,
      page: `${ORIGIN}/d/abcd-1234`,
      checked: "2026-12-17",
    };
    expect(ctx.manifest.entries.map((e) => e.published)).toEqual([published, published]);
  });

  it("asks HEAD for a file's date, obeying robots.txt, and caches the answer", async () => {
    vi.stubEnv("ML_FETCH_MODE", "cache");
    answers.push(dated());
    const head = { repoRoot: root, today: "2026-12-23", paceMs: 0, transport };
    const a = await headRequest(head, URL_A);
    expect(calls[0]?.init.method).toBe("HEAD");
    expect(calls[0]?.init.headers).toMatchObject({ "user-agent": DEFAULT_USER_AGENT });
    expect(a).toMatchObject({
      status: 200,
      lastModified: "2025-01-14T18:22:05Z",
      checked: "2026-12-23",
    });
    expect(await headRequest(head, URL_A)).toEqual(a);
    expect(calls).toHaveLength(1);
    setRobotsBody("https://blocked.example.gov", "User-agent: *\nDisallow: /");
    const refused = await headRequest(head, "https://blocked.example.gov/f.pdf");
    expect(refused).toMatchObject({ status: 0, lastModified: null });
    expect(refused.note).toMatch(/^robots\.txt/);
    expect(calls).toHaveLength(1);
  });
});

describe("offline mode", () => {
  it("serves a verified copy and never asks the network", async () => {
    vi.stubEnv("ML_FETCH_MODE", "offline");
    const got = await fetchCached(
      context([cached("old", 3000)], { maxAgeDays: 1 }),
      URL_A,
      PATH_A,
      "A",
    );
    expect(got.bytes.toString()).toBe("old");
    expect(calls).toHaveLength(0);
  });

  it("stops on a missing or altered copy, from the environment or the --offline flag", async () => {
    vi.stubEnv("ML_FETCH_MODE", "offline");
    await expect(cacheFile(context(), URL_A, PATH_A, "A")).rejects.toThrow(/Offline/);
    vi.unstubAllEnvs();
    const entry = cached("old");
    writeFileSync(join(root, PATH_A), "tampered");
    await expect(
      cacheFile(context([entry], { offline: true }), URL_A, PATH_A, "A"),
    ).rejects.toThrow(/Offline and no verified cached copy/);
    expect(calls).toHaveLength(0);
  });
});

describe("the environment contract with the refresh command", () => {
  it("round-trips the mode and maximum age", () => {
    const env = fetchModeEnv("fresh", 25);
    expect(env).toEqual({ ML_FETCH_MODE: "fresh", ML_FETCH_MAX_AGE_DAYS: "25" });
    expect(fetchModeFrom(env)).toBe("fresh");
    expect(maxAgeDaysFrom(env)).toBe(25);
    expect(fetchModeFrom({})).toBe("cache");
    expect(maxAgeDaysFrom({})).toBeUndefined();
  });

  it("refuses values it doesn't know", () => {
    expect(() => fetchModeFrom({ ML_FETCH_MODE: "stale" })).toThrow(/cache, fresh, offline/);
    expect(() => maxAgeDaysFrom({ ML_FETCH_MAX_AGE_DAYS: "-1" })).toThrow(/whole number/);
  });
});

describe("POST requests", () => {
  it("are recorded under the endpoint with a fragment naming the request, the body in the label", async () => {
    const request = postJson(`${ORIGIN}/api/search`, { year: 2025 });
    answers.push(ok("{}"));
    const entry = await cacheFile(context(), request, "data/raw/test/p.json", "Search");
    const hash = sha256Hex(`${ORIGIN}/api/search\n{"year":2025}`);
    expect(entry.url).toBe(`${ORIGIN}/api/search#request=${hash.slice(0, 16)}`);
    expect(entry.label).toBe('Search; POST body {"year":2025}');
    expect(calls[0]?.init).toMatchObject({ method: "POST", body: '{"year":2025}' });
    expect(calls[0]?.init.headers).toMatchObject({ "content-type": "application/json" });
  });
});

describe("answers the client refuses", () => {
  it("stops at once on a 403, a block it never works around", async () => {
    answers.push(status(403), ok("x"));
    await expect(cacheFile(context(), URL_A, PATH_A, "A")).rejects.toThrow(/treated as a block/);
    expect(calls).toHaveLength(1);
  });

  it("tries a server error again, and a missing file only once", async () => {
    answers.push(status(503), ok("x"));
    const entry = await cacheFile(context(), URL_A, PATH_A, "A", { retryDelayMs: 1 });
    expect(entry.bytes).toBe(1);
    answers.length = 0;
    answers.push(status(404));
    await expect(cacheFile(context(), `${ORIGIN}/b`, "data/raw/test/b", "B")).rejects.toThrow(
      HttpError,
    );
    expect(calls).toHaveLength(3);
  });

  it("refuses an answer over maxBytes and keeps no partial file", async () => {
    answers.push(ok("x".repeat(100)));
    await expect(cacheFile(context(), URL_A, PATH_A, "A", { maxBytes: 10 })).rejects.toThrow(
      /larger than 10 bytes/,
    );
    expect(readdirSync(join(root, "data/raw/test"))).toEqual([]);
    expect(calls).toHaveLength(1);
  });

  it("refuses what `verify` refuses, asks again, and caches nothing", async () => {
    answers.push(ok("<html>"), ok("<html>"));
    const verify = (path: string) => {
      if (!readFileSync(path, "latin1").startsWith("%PDF-")) throw new Error("not a PDF");
    };
    const request = { verify, attempts: 2, retryDelayMs: 1 };
    await expect(cacheFile(context(), URL_A, PATH_A, "A", request)).rejects.toThrow(/not a PDF/);
    expect(readdirSync(join(root, "data/raw/test"))).toEqual([]);
    expect(calls).toHaveLength(2);
  });

  it("keeps to the hours a host's robots.txt asks for (Visit-time)", async () => {
    await expect(
      cacheFile(context(), URL_A, PATH_A, "A", { visitHoursUtc: [1, 5] }),
    ).rejects.toThrow(/between 1:00 and 5:00 UTC/);
    expect(calls).toHaveLength(0);
  });

  it("obeys robots.txt before any request", async () => {
    setRobotsBody(ORIGIN, "User-agent: *\nDisallow: /\n");
    await expect(cacheFile(context(), URL_A, PATH_A, "A")).rejects.toThrow(/disallows/);
    expect(calls).toHaveLength(0);
  });
});
