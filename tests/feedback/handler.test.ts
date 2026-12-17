// POST /api/feedback against a mocked Upstash (fake-upstash.ts): the off switch, the checks on
// each field, the honeypot, links-only spam, the limits per address and per day, and what is
// written: the message with its lifetime under the feedback: prefix, and never the IP address.
import { describe, expect, it } from "vitest";
import { KEEP_DAYS, MAX_MESSAGES, MESSAGE_MAX } from "../../site/feedback/config.ts";
import { makeFeedbackHandler } from "../../site/feedback/handler.ts";
import { linksOnly } from "../../site/feedback/message.ts";
import { memoryFeedbackStore, redisFeedbackStore } from "../../site/feedback/store.ts";
import { redisRunner } from "../../site/ask/store.ts";
import { fakeUpstash, UPSTASH_ENV } from "./fake-upstash.ts";
import { request, send } from "./http-fakes.ts";

const TOKEN = "a-long-inbox-token-for-tests";
const ENV = { ...UPSTASH_ENV, FEEDBACK_ADMIN_TOKEN: TOKEN };
const NOW = new Date("2026-12-17T15:04:00Z");
const GOOD = { message: "The 2024 payroll total looks doubled.", page: "/mn/workforce/" };

function setup(env: Record<string, string> = ENV) {
  const up = fakeUpstash();
  let n = 0;
  const handler = makeFeedbackHandler({
    env,
    fetchFn: up.fetchFn,
    now: () => NOW,
    newId: () => `id-${++n}`,
  });
  return { up, handler };
}

describe("the off switch", () => {
  it("answers 503 without the inbox token, or with one too short to be safe", async () => {
    for (const env of [UPSTASH_ENV, { ...UPSTASH_ENV, FEEDBACK_ADMIN_TOKEN: "short" }]) {
      const { up, handler } = setup(env);
      const r = await send(handler, request(GOOD));
      expect(r.status).toBe(503);
      expect(r.json["code"]).toBe("off");
      expect(up.commands).toEqual([]);
      expect((await send(handler, request(undefined, {}, "GET"))).json).toEqual({ enabled: false });
    }
  });

  it("says it's on, and answers 503 without storage unless memory is allowed", async () => {
    const { handler } = setup();
    expect((await send(handler, request(undefined, {}, "GET"))).json).toEqual({ enabled: true });
    const bare = makeFeedbackHandler({ env: { FEEDBACK_ADMIN_TOKEN: TOKEN } });
    expect((await send(bare, request(GOOD))).json["code"]).toBe("not_configured");
    const local = makeFeedbackHandler({
      env: { FEEDBACK_ADMIN_TOKEN: TOKEN, FEEDBACK_ALLOW_MEMORY: "1" },
      store: memoryFeedbackStore(),
    });
    expect((await send(local, request(GOOD))).status).toBe(200);
  });
});

describe("requests", () => {
  it("takes only POST from the site itself, as JSON", async () => {
    const { handler } = setup();
    expect((await send(handler, request(GOOD, {}, "PUT"))).status).toBe(405);
    expect((await send(handler, request(GOOD, { origin: "https://evil.example" }))).status).toBe(
      403,
    );
    expect((await send(handler, request(GOOD, { origin: "" }))).status).toBe(403);
    expect((await send(handler, request(GOOD, { "content-type": "text/plain" }))).status).toBe(415);
    expect((await send(handler, request("{not json"))).status).toBe(400);
  });

  it("checks each field with words a reader understands", async () => {
    const { up, handler } = setup();
    const cases: [unknown, RegExp][] = [
      [{ page: "/mn/" }, /Bad request/],
      [{ ...GOOD, message: "too short" }, /at least 10 characters/],
      [{ ...GOOD, message: "   \u0000\u0007 short   " }, /at least 10/],
      [{ ...GOOD, message: "x".repeat(MESSAGE_MAX + 1) }, /under 2,000 characters/],
      [{ ...GOOD, email: "not an email" }, /email address/],
      [{ ...GOOD, page: "https://evil.example/" }, /path on this site/],
      [{ ...GOOD, page: "//evil.example/" }, /path on this site/],
      [{ ...GOOD, page: `/${"a".repeat(250)}` }, /too long/],
      [{ ...GOOD, email: `${"e".repeat(600)}@x.org` }, /email address/],
      [{ ...GOOD, message: 42 }, /Bad request/],
    ];
    for (const [body, words] of cases) {
      const r = await send(handler, request(body));
      expect(r.status, JSON.stringify(body).slice(0, 80)).toBe(400);
      expect(String(r.json["error"])).toMatch(words);
    }
    expect(up.keys()).toEqual([]);
    // The longest message, and an empty email, are fine.
    expect(
      (await send(handler, request({ ...GOOD, message: "y".repeat(MESSAGE_MAX), email: "" })))
        .status,
    ).toBe(200);
  });

  it("answers a filled honeypot as if it worked, and keeps nothing", async () => {
    const { up, handler } = setup();
    const r = await send(handler, request({ ...GOOD, website: "https://spam.example" }));
    expect(r).toMatchObject({ status: 200, json: { ok: true } });
    expect(up.commands).toEqual([]);
  });

  it("refuses messages that are only links", async () => {
    expect(linksOnly("https://a.example/x")).toBe(true);
    expect(linksOnly("see www.spam.example and http://x.example ok")).toBe(true);
    expect(
      linksOnly(
        "a https://1.example b https://2.example c https://3.example d https://4.example with words around them all",
      ),
    ).toBe(true);
    expect(linksOnly("The budget book https://mn.gov/x.pdf says 4.2 billion on page 12")).toBe(
      false,
    );
    expect(linksOnly("No links at all")).toBe(false);
    const { up, handler } = setup();
    const r = await send(handler, request({ ...GOOD, message: "https://buy.example/now !!" }));
    expect(r).toMatchObject({ status: 400, json: { code: "links" } });
    expect(up.keys()).toEqual([]);
  });
});

describe("what is kept", () => {
  it(`stores the message under feedback: for ${KEEP_DAYS} days, without the IP address`, async () => {
    const { up, handler } = setup();
    const r = await send(handler, request({ ...GOOD, email: " reader@example.org " }));
    expect(r).toMatchObject({ status: 200, json: { ok: true } });
    expect(r.headers["cache-control"]).toBe("no-store");
    for (const k of up.keys()) expect(k.startsWith("feedback:")).toBe(true);
    expect(up.ttl("feedback:msg:id-1")).toBe(KEEP_DAYS * 86400);
    const stored = JSON.parse(String(up.commands.find((c) => c[0] === "SET")?.[2])) as Record<
      string,
      unknown
    >;
    expect(stored).toEqual({
      id: "id-1",
      at: NOW.toISOString(),
      page: "/mn/workforce/",
      message: GOOD.message,
      email: "reader@example.org",
      read: false,
    });
    // The address appears nowhere: not in a value, not in a key.
    expect(JSON.stringify(up.commands)).not.toContain("203.0.113.9");
  });

  it("keeps a capped list, deleting the oldest messages past the cap", async () => {
    const up = fakeUpstash();
    const store = redisFeedbackStore(
      redisRunner(UPSTASH_ENV.UPSTASH_REDIS_REST_URL, "fake-token", up.fetchFn),
    );
    const msg = (id: string) => ({
      id,
      at: NOW.toISOString(),
      page: "/",
      message: "m",
      read: false,
    });
    for (const id of ["a", "b", "c", "d"]) await store.add(msg(id), 60, 3);
    expect((await store.list()).map((m) => m.id)).toEqual(["d", "c", "b"]);
    expect(up.keys()).not.toContain("feedback:msg:a");
    expect(MAX_MESSAGES).toBeGreaterThan(0);
    // Expired messages drop out of the list as it's read.
    up.advance(61);
    expect(await store.list()).toEqual([]);
  });
});

describe("limits", () => {
  it("allows 3 messages an hour from one address, 10 a day, and 200 a day in all", async () => {
    const { handler } = setup();
    for (let i = 0; i < 3; i++) expect((await send(handler, request(GOOD))).status).toBe(200);
    const fourth = await send(handler, request(GOOD));
    expect(fourth).toMatchObject({ status: 429, json: { code: "ip_limit" } });
    expect(String(fourth.json["error"])).toContain("in an hour");
    // Another address isn't held back.
    expect((await send(handler, request(GOOD, { "x-real-ip": "198.51.100.4" }))).status).toBe(200);
    const tight = setup({ ...ENV, FEEDBACK_PER_DAY: "1" });
    expect((await send(tight.handler, request(GOOD))).status).toBe(200);
    expect(
      (await send(tight.handler, request(GOOD, { "x-real-ip": "198.51.100.5" }))).json["code"],
    ).toBe("daily_limit");
  });

  it("answers 500, not a stack trace, when Upstash fails", async () => {
    const { up, handler } = setup();
    up.failNext(502);
    const r = await send(handler, request(GOOD));
    expect(r).toMatchObject({ status: 500 });
    expect(String(r.json["error"])).toMatch(/try again/);
  });
});
