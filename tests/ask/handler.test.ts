// /api/ask with a mocked Anthropic API and a store in memory: the off switch, the origin check,
// the limits, the streamed answer with its sources, and the answer cache.
import { EventEmitter } from "node:events";
import type { ServerResponse } from "node:http";
import { describe, expect, it } from "vitest";
import {
  configFrom,
  DEFAULT_MODEL,
  makeHandler,
  pageContext,
  placeOfPath,
  type Deps,
} from "../../site/ask/handler.ts";
import { memoryStore } from "../../site/ask/store.ts";
import { DATA, facts } from "./fixture.ts";
import { bodyText, jsonObject } from "../support/json.ts";

interface Sent {
  status: number;
  headers: Record<string, string>;
  body: string;
}

class FakeRes extends EventEmitter {
  statusCode = 200;
  headersSent = false;
  headers: Record<string, string> = {};
  chunks: string[] = [];
  done: Promise<Sent>;
  private finish!: (s: Sent) => void;
  constructor() {
    super();
    this.done = new Promise((r) => (this.finish = r));
  }
  setHeader(k: string, v: string) {
    this.headers[k.toLowerCase()] = v;
  }
  write(s: string) {
    this.headersSent = true;
    this.chunks.push(s);
    return true;
  }
  end(s?: string) {
    if (s !== undefined) this.chunks.push(s);
    this.headersSent = true;
    this.finish({ status: this.statusCode, headers: this.headers, body: this.chunks.join("") });
  }
}

const request = (body: unknown, headers: Record<string, string> = {}, method = "POST") => ({
  method,
  headers: {
    host: "every.example",
    origin: "https://every.example",
    "content-type": "application/json",
    "x-real-ip": "203.0.113.9",
    ...headers,
  },
  body,
  socket: {},
});

/** The Anthropic API, from a script of replies; counts calls. */
function api(...replies: unknown[]) {
  const seen: { url: string; key: string | null; body: Record<string, unknown> }[] = [];
  const fetchFn = (async (url: string, init: RequestInit) => {
    seen.push({
      url,
      key: new Headers(init.headers).get("x-api-key"),
      body: jsonObject(bodyText(init), "the request to the model"),
    });
    const next = replies.shift();
    if (next === undefined)
      return new Response(JSON.stringify({ error: { message: "overloaded" } }), { status: 529 });
    return new Response(JSON.stringify(next), { status: 200 });
  }) as typeof fetch;
  return { fetchFn, seen };
}

const reply = (text: string) => ({
  content: [{ type: "text", text }],
  stop_reason: "end_turn",
  usage: { input_tokens: 1000, output_tokens: 100 },
});
const lookup = {
  content: [{ type: "tool_use", id: "a", name: "get_finances", input: { place: "Testland" } }],
  stop_reason: "tool_use",
  usage: { input_tokens: 1000, output_tokens: 20 },
};

const ENV = { ANTHROPIC_API_KEY: "test-key", ASK_ALLOW_MEMORY: "1" };

async function call(
  deps: Partial<Deps> & { fetchFn: typeof fetch },
  req: ReturnType<typeof request>,
): Promise<Sent> {
  const handler = makeHandler({ env: ENV, facts: () => facts, store: memoryStore(), ...deps });
  const res = new FakeRes();
  await handler(req as never, res as unknown as ServerResponse);
  return res.done;
}

/** Server-sent events as [event, data] pairs. */
const events = (body: string) =>
  body
    .trim()
    .split("\n\n")
    .map((b) => {
      const ev = /event: (.*)/.exec(b)?.[1] ?? "";
      const data = jsonObject(/data: (.*)/.exec(b)?.[1] ?? "{}", "an event");
      return [ev, data] as const;
    });

describe("/api/ask", () => {
  it("reads its settings from the environment, with the default model", () => {
    expect(configFrom({}).model).toBe(DEFAULT_MODEL);
    expect(DEFAULT_MODEL).toBe("claude-haiku-5-5");
    expect(configFrom({ ASK_MODEL: "other" }).model).toBe("other");
    expect(configFrom({}).apiKey).toBe("");
  });

  it("says whether it's on, and refuses questions without a key", async () => {
    const { fetchFn } = api();
    const on = await call({ fetchFn }, request(undefined, {}, "GET"));
    expect(JSON.parse(on.body)).toEqual({ enabled: true });
    const off = await call({ fetchFn, env: {} }, request({ q: "Hi" }));
    expect(off.status).toBe(503);
    expect(JSON.parse(off.body)).toMatchObject({ code: "off" });
  });

  it("refuses to run without Upstash unless memory limits are allowed", async () => {
    const { fetchFn } = api();
    const r = await call({ fetchFn, env: { ANTHROPIC_API_KEY: "k" } }, request({ q: "Hi" }));
    expect(r.status).toBe(503);
    expect(JSON.parse(r.body)).toMatchObject({ code: "not_configured" });
  });

  it("answers only questions from the site itself, in JSON, of a sensible length", async () => {
    const { fetchFn, seen } = api();
    expect(
      (await call({ fetchFn }, request({ q: "Hi" }, { origin: "https://elsewhere.example" })))
        .status,
    ).toBe(403);
    expect((await call({ fetchFn }, request({ q: "Hi" }, { origin: "" }))).status).toBe(403);
    expect(
      (await call({ fetchFn }, request({ q: "Hi" }, { "content-type": "text/plain" }))).status,
    ).toBe(415);
    expect((await call({ fetchFn }, request({ q: "" }))).status).toBe(400);
    expect((await call({ fetchFn }, request({ q: "x".repeat(301) }))).status).toBe(400);
    // A body that is JSON but not an object, or not JSON at all, is a bad request.
    for (const body of ["null", "[1]", '"q"', "{"])
      expect((await call({ fetchFn }, request(body))).status, body).toBe(400);
    expect(seen).toHaveLength(0);
  });

  it("streams the steps and a checked answer with its sources, and sends the key only to the API", async () => {
    const { fetchFn, seen } = api(lookup, reply("Testland spent $12.3 billion in fiscal 2023."));
    const r = await call(
      { fetchFn },
      request({ q: "What did Testland spend?", page: "/tl/spending/" }),
    );
    expect(r.status).toBe(200);
    expect(r.headers["content-type"]).toContain("text/event-stream");
    const ev = events(r.body);
    expect(ev.map(([e]) => e)).toEqual(["step", "answer", "done"]);
    const ans = ev[1]?.[1] as { text: string; check: string; sources: { href: string }[] };
    expect(ans.text).toBe("Testland spent $12.3 billion in fiscal 2023.");
    expect(ans.check).toBe("verified");
    expect(ans.sources[0]?.href).toBe("/tl/");
    expect(seen[0]?.url).toBe("https://api.anthropic.com/v1/messages");
    expect(seen[0]?.key).toBe("test-key");
    expect(seen[0]?.body.model).toBe(DEFAULT_MODEL);
    // The page the reader is on goes to the model in words.
    const first = (seen[0]?.body.messages as { content: string }[])[0]?.content;
    expect(first).toContain("The reader is on the Where it goes page for Testland (state)");
  });

  it("serves a repeated question from the cache without calling the model", async () => {
    const store = memoryStore();
    const { fetchFn, seen } = api(lookup, reply("Testland spent $12.3 billion in fiscal 2023."));
    const handler = makeHandler({ env: ENV, facts: () => facts, store, fetchFn });
    for (const q of ["What did Testland spend?", "what did testland spend"]) {
      const res = new FakeRes();
      await handler(request({ q, page: "/tl/" }) as never, res as unknown as ServerResponse);
      const ev = events((await res.done).body);
      expect((ev[1]?.[1] as { text: string }).text).toBe(
        "Testland spent $12.3 billion in fiscal 2023.",
      );
    }
    expect(seen).toHaveLength(2);
  });

  it("doesn't cache an answer that failed the number check", async () => {
    const store = memoryStore();
    const { fetchFn, seen } = api(
      lookup,
      reply("It was $99 billion."),
      reply("It was $98 billion."),
      lookup,
      reply("Testland spent $12.3 billion in fiscal 2023."),
    );
    const handler = makeHandler({ env: ENV, facts: () => facts, store, fetchFn });
    const results: string[] = [];
    for (let i = 0; i < 2; i++) {
      const res = new FakeRes();
      await handler(request({ q: "Spending?" }) as never, res as unknown as ServerResponse);
      results.push((events((await res.done).body)[1]?.[1] as { check: string }).check);
    }
    expect(results).toEqual(["fallback", "verified"]);
    expect(seen).toHaveLength(5);
  });

  it("limits questions per address per hour, and in all per day", async () => {
    const store = memoryStore();
    const replies = Array.from({ length: 4 }, () => reply("Hello."));
    const { fetchFn } = api(...replies);
    const env = { ...ENV, ASK_PER_IP_HOUR: "2", ASK_GLOBAL_PER_DAY: "3" };
    const handler = makeHandler({ env, facts: () => facts, store, fetchFn });
    const ask = async (q: string, ip: string) => {
      const res = new FakeRes();
      await handler(request({ q }, { "x-real-ip": ip }) as never, res as unknown as ServerResponse);
      return res.done;
    };
    expect((await ask("a", "1.1.1.1")).status).toBe(200);
    expect((await ask("b", "1.1.1.1")).status).toBe(200);
    const third = await ask("c", "1.1.1.1");
    expect(third.status).toBe(429);
    expect(JSON.parse(third.body)).toMatchObject({ code: "ip_limit" });
    // The fourth question today, from anyone.
    const g = await ask("d", "2.2.2.2");
    expect(g.status).toBe(429);
    expect(JSON.parse(g.body)).toMatchObject({ code: "daily_limit" });
  });

  it("stops at the spending cap", async () => {
    const store = memoryStore();
    await store.incr(`ask:spend:d:${new Date().toISOString().slice(0, 10)}`, 3_000_000, 60);
    const { fetchFn, seen } = api();
    const r = await call({ fetchFn, store }, request({ q: "Anything?" }));
    expect(r.status).toBe(429);
    expect(JSON.parse(r.body)).toMatchObject({ code: "budget" });
    expect(seen).toHaveLength(0);
  });

  it("says the service is busy when the API is overloaded", async () => {
    const { fetchFn } = api();
    const r = await call({ fetchFn }, request({ q: "Anything?" }));
    const ev = events(r.body);
    expect(ev.map(([e]) => e)).toEqual(["error", "done"]);
    expect(ev[0]?.[1].code).toBe("busy");
  });
});

describe("the reader's page", () => {
  it("finds the place and tab from the address", () => {
    expect(placeOfPath(DATA.index, "/tl/budget/")?.place.id).toBe("99");
    expect(placeOfPath(DATA.index, "/")).toBeNull();
    expect(pageContext(DATA.index, "/")).toBe("The reader is on the site's home page.");
    expect(pageContext(DATA.index, "/tl/agencies/")).toContain("Payees page for Testland (state)");
  });
});
