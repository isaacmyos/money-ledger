// /api/feedback-admin against a mocked Upstash: the off switch, the bearer token (wrong, right,
// missing, and the lockout after ten wrong ones), the constant-time compare, and listing, marking
// read and deleting messages.
import * as crypto from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { makeAdminHandler, MAX_FAILURES, tokenMatches } from "../../site/feedback/admin.ts";
import { makeFeedbackHandler } from "../../site/feedback/handler.ts";
import { fakeUpstash, UPSTASH_ENV } from "./fake-upstash.ts";
import { request, send } from "./http-fakes.ts";

// timingSafeEqual, watched: the compare must go through it, with two buffers of one length.
vi.mock("node:crypto", async (actual) => {
  const real = await actual<typeof import("node:crypto")>();
  return { ...real, timingSafeEqual: vi.fn(real.timingSafeEqual) };
});

const TOKEN = "a-long-inbox-token-for-tests";
const ENV = { ...UPSTASH_ENV, FEEDBACK_ADMIN_TOKEN: TOKEN };
const auth = (t: string) => ({ authorization: `Bearer ${t}` });

async function withMessages(n: number) {
  const up = fakeUpstash();
  let id = 0;
  const post = makeFeedbackHandler({
    env: { ...ENV, FEEDBACK_PER_IP_HOUR: "99" },
    fetchFn: up.fetchFn,
    newId: () => `m${++id}`,
  });
  for (let i = 1; i <= n; i++)
    await send(post, request({ message: `Message number ${i} about a page.`, page: `/p${i}/` }));
  return { up, admin: makeAdminHandler({ env: ENV, fetchFn: up.fetchFn }) };
}

// In braces: a function returned from beforeEach would be called as its cleanup.
beforeEach(() => {
  vi.mocked(crypto.timingSafeEqual).mockClear();
});

describe("tokenMatches", () => {
  it("is true only for the token itself", () => {
    expect(tokenMatches(TOKEN, TOKEN)).toBe(true);
    expect(tokenMatches(`${TOKEN.slice(0, -1)}X`, TOKEN)).toBe(false);
    expect(tokenMatches("short", TOKEN)).toBe(false);
    expect(tokenMatches(`${TOKEN}${TOKEN}`, TOKEN)).toBe(false);
    expect(tokenMatches("", TOKEN)).toBe(false);
    expect(tokenMatches("", "")).toBe(false);
  });

  it("compares in constant time: timingSafeEqual on two 32-byte digests, whatever the lengths", () => {
    for (const given of ["x", TOKEN, "y".repeat(500)]) {
      vi.mocked(crypto.timingSafeEqual).mockClear();
      tokenMatches(given, TOKEN);
      const calls = vi.mocked(crypto.timingSafeEqual).mock.calls;
      expect(calls).toHaveLength(1);
      const [a, b] = calls[0] as [Buffer, Buffer];
      expect(a.length).toBe(32);
      expect(b.length).toBe(32);
    }
  });
});

describe("the inbox", () => {
  it("answers 503 without the inbox token, before looking at any request", async () => {
    const admin = makeAdminHandler({ env: UPSTASH_ENV, fetchFn: fakeUpstash().fetchFn });
    const r = await send(admin, request(undefined, auth("anything"), "GET"));
    expect(r).toMatchObject({ status: 503, json: { code: "off" } });
  });

  it("refuses a missing or wrong token, and lists messages for the right one", async () => {
    const { admin } = await withMessages(2);
    const none = await send(admin, request(undefined, {}, "GET"));
    expect(none.status).toBe(401);
    expect(none.json["items"]).toBeUndefined();
    const wrong = await send(admin, request(undefined, auth("not-the-token-at-all"), "GET"));
    expect(wrong.status).toBe(401);
    expect(wrong.headers["www-authenticate"]).toBe("Bearer");
    const right = await send(admin, request(undefined, auth(TOKEN), "GET"));
    expect(right.status).toBe(200);
    expect(right.headers["x-robots-tag"]).toBe("noindex, nofollow");
    expect(right.headers["cache-control"]).toBe("no-store");
    const items = right.json["items"] as { id: string; page: string; read: boolean }[];
    expect(items.map((i) => [i.id, i.page, i.read])).toEqual([
      ["m2", "/p2/", false],
      ["m1", "/p1/", false],
    ]);
    expect(vi.mocked(crypto.timingSafeEqual)).toHaveBeenCalled();
  });

  it("marks messages read and unread, keeping their lifetime, and deletes them", async () => {
    const { up, admin } = await withMessages(2);
    const ttl = up.ttl("feedback:msg:m1");
    const read = await send(admin, request({ action: "read", id: "m1", read: true }, auth(TOKEN)));
    expect(read).toMatchObject({ status: 200, json: { ok: true } });
    expect(up.ttl("feedback:msg:m1")).toBe(ttl);
    let items = (await send(admin, request(undefined, auth(TOKEN), "GET"))).json["items"] as {
      id: string;
      read: boolean;
    }[];
    expect(items.find((i) => i.id === "m1")?.read).toBe(true);
    const del = await send(admin, request({ action: "delete", id: "m2" }, auth(TOKEN)));
    expect(del.status).toBe(200);
    items = (await send(admin, request(undefined, auth(TOKEN), "GET"))).json[
      "items"
    ] as typeof items;
    expect(items.map((i) => i.id)).toEqual(["m1"]);
    expect(up.keys()).not.toContain("feedback:msg:m2");
    // Gone, unknown, or from another site.
    expect((await send(admin, request({ action: "delete", id: "m2" }, auth(TOKEN)))).status).toBe(
      404,
    );
    expect((await send(admin, request({ action: "archive", id: "m1" }, auth(TOKEN)))).status).toBe(
      400,
    );
    expect(
      (
        await send(
          admin,
          request(
            { action: "delete", id: "m1" },
            { ...auth(TOKEN), origin: "https://evil.example" },
          ),
        )
      ).status,
    ).toBe(403);
  });

  it(`locks an address out for an hour after ${MAX_FAILURES} wrong tokens, even with the right one`, async () => {
    const { up, admin } = await withMessages(1);
    for (let i = 0; i < MAX_FAILURES; i++)
      expect((await send(admin, request(undefined, auth(`guess-${i}`), "GET"))).status).toBe(401);
    const locked = await send(admin, request(undefined, auth(TOKEN), "GET"));
    expect(locked).toMatchObject({ status: 429, json: { code: "locked" } });
    // Another address still gets in; after the hour, so does this one.
    expect(
      (
        await send(
          admin,
          request(undefined, { ...auth(TOKEN), "x-real-ip": "198.51.100.7" }, "GET"),
        )
      ).status,
    ).toBe(200);
    up.advance(3601);
    expect((await send(admin, request(undefined, auth(TOKEN), "GET"))).status).toBe(200);
  });
});
