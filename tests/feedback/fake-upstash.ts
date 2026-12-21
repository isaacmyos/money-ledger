// A stand-in for Upstash's REST pipeline endpoint: the Redis commands the feedback store sends,
// kept in maps with lifetimes on a clock the test controls. Every command is recorded, so a test
// can check what was written (and that no IP address ever was).
import { z } from "zod";
import { parseJson } from "../../shared/read-json.ts";
import { bodyText } from "../support/json.ts";

/** What a pipeline request carries: Redis commands, each a list of words. */
const commandBatch = z.array(z.array(z.string()));

interface Entry {
  v: string | string[];
  exp: number;
}

export interface FakeUpstash {
  fetchFn: typeof fetch;
  commands: string[][];
  /** The lifetime left on a key, in seconds, or -1 without one, or -2 if it's gone. */
  ttl(key: string): number;
  keys(): string[];
  advance(seconds: number): void;
  /** Makes the next request fail with this HTTP status. */
  failNext(status: number): void;
}

export const UPSTASH_ENV = {
  UPSTASH_REDIS_REST_URL: "https://fake-upstash.example",
  UPSTASH_REDIS_REST_TOKEN: "fake-token",
};

export function fakeUpstash(): FakeUpstash {
  let clock = 1_800_000_000_000;
  let fail = 0;
  const db = new Map<string, Entry>();
  const commands: string[][] = [];
  const live = (k: string): Entry | undefined => {
    const e = db.get(k);
    if (e !== undefined && e.exp !== 0 && e.exp <= clock) {
      db.delete(k);
      return undefined;
    }
    return e;
  };
  const list = (k: string): string[] => {
    const e = live(k);
    return e !== undefined && Array.isArray(e.v) ? e.v : [];
  };
  const range = (l: string[], a: number, b: number): string[] => {
    const n = l.length;
    const s = a < 0 ? Math.max(n + a, 0) : a;
    const t = b < 0 ? n + b : Math.min(b, n - 1);
    return s > t ? [] : l.slice(s, t + 1);
  };
  const run = (c: string[]): unknown => {
    const [op = "", k = "", ...rest] = c;
    switch (op) {
      case "INCRBY": {
        const e = live(k);
        const v = Number(e?.v ?? 0) + Number(rest[0]);
        db.set(k, { v: String(v), exp: e?.exp ?? 0 });
        return v;
      }
      case "EXPIRE": {
        const e = live(k);
        if (e === undefined || (rest[1] === "NX" && e.exp !== 0)) return 0;
        e.exp = clock + Number(rest[0]) * 1000;
        return 1;
      }
      case "SET": {
        const old = live(k);
        const exp =
          rest[1] === "EX"
            ? clock + Number(rest[2]) * 1000
            : rest[1] === "KEEPTTL"
              ? (old?.exp ?? 0)
              : 0;
        db.set(k, { v: rest[0] ?? "", exp });
        return "OK";
      }
      case "GET": {
        const e = live(k);
        return e === undefined ? null : e.v;
      }
      case "MGET":
        return [k, ...rest].map((x) => {
          const e = live(x);
          return e === undefined ? null : e.v;
        });
      case "LPUSH": {
        const l = [...rest].reverse().concat(list(k));
        db.set(k, { v: l, exp: live(k)?.exp ?? 0 });
        return l.length;
      }
      case "LRANGE":
        return range(list(k), Number(rest[0]), Number(rest[1]));
      case "LTRIM": {
        const e = live(k);
        if (e !== undefined) e.v = range(list(k), Number(rest[0]), Number(rest[1]));
        return "OK";
      }
      case "LREM": {
        const l = list(k);
        const kept = l.filter((x) => x !== rest[1]);
        if (live(k) !== undefined) db.set(k, { v: kept, exp: live(k)?.exp ?? 0 });
        return l.length - kept.length;
      }
      case "DEL":
        return [k, ...rest].filter((x) => live(x) !== undefined && db.delete(x)).length;
      default:
        return { error: `unknown command ${op}` };
    }
  };
  const fetchFn = (async (url: string | URL | Request, init?: RequestInit) => {
    const address = url instanceof Request ? url.url : url.toString();
    if (address !== `${UPSTASH_ENV.UPSTASH_REDIS_REST_URL}/pipeline`)
      throw new Error(`unexpected URL ${address}`);
    if (new Headers(init?.headers).get("Authorization") !== "Bearer fake-token")
      return new Response("unauthorized", { status: 401 });
    if (fail !== 0) {
      const status = fail;
      fail = 0;
      return new Response("down", { status });
    }
    const batch = parseJson(bodyText(init), commandBatch, "a Redis pipeline");
    commands.push(...batch);
    return Response.json(batch.map((c) => ({ result: run(c) })));
  }) as typeof fetch;
  return {
    fetchFn,
    commands,
    ttl: (k) => {
      const e = live(k);
      return e === undefined ? -2 : e.exp === 0 ? -1 : Math.round((e.exp - clock) / 1000);
    },
    keys: () => [...db.keys()].filter((k) => live(k) !== undefined),
    advance: (s) => {
      clock += s * 1000;
    },
    failNext: (status) => {
      fail = status;
    },
  };
}
