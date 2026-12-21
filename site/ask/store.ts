// Counters and cached answers for Ask AI, ported from the Minnesota site's lib/store.js. Upstash
// Redis over REST when its variables are set (UPSTASH_REDIS_REST_URL and _TOKEN, or the
// KV_REST_API_URL and _TOKEN that Vercel's Upstash integration adds); otherwise a map in memory,
// which only local runs and tests may use (the handler refuses to answer without Redis unless
// ASK_ALLOW_MEMORY=1).
import { z } from "zod";
import { checkJson, parseJson } from "../../shared/read-json.ts";
import { nonEmpty } from "../../shared/non-empty.ts";

export interface Store {
  readonly redis: boolean;
  /** Adds n to a counter, giving it a lifetime on first use; returns the new value. */
  incr(key: string, n: number, ttlSec: number): Promise<number>;
  getMany(keys: readonly string[]): Promise<(string | null)[]>;
  /** The value at `key` if it has `schema`'s shape; an entry from an older deploy is a miss. */
  getJSON<S extends z.ZodType>(key: string, schema: S): Promise<z.output<S> | null>;
  setJSON(key: string, value: unknown, ttlSec: number): Promise<void>;
}

type Env = Record<string, string | undefined>;

function cachedValue<S extends z.ZodType>(
  text: string,
  schema: S,
  key: string,
): z.output<S> | null {
  try {
    return parseJson(text, schema, key);
  } catch {
    return null;
  }
}

export function redisConfig(env: Env): { url: string; token: string } | null {
  const url = nonEmpty(env.UPSTASH_REDIS_REST_URL) ?? env.KV_REST_API_URL ?? "";
  const token = nonEmpty(env.UPSTASH_REDIS_REST_TOKEN) ?? env.KV_REST_API_TOKEN ?? "";
  return url !== "" && token !== "" ? { url: url.replace(/\/$/, ""), token } : null;
}

/** Runs Redis commands in one Upstash REST pipeline request; each command's result, in order. */
export type RedisRun = (commands: string[][]) => Promise<unknown[]>;

/** Upstash's answer to a pipeline: one result or error per command, in order. */
const pipelineAnswer = z.array(
  z.object({ result: z.unknown().optional(), error: z.string().optional() }),
);

/** The pipeline runner Ask's store uses; the feedback form's store (site/feedback/) shares it. */
export function redisRunner(url: string, token: string, fetchFn: typeof fetch): RedisRun {
  return async (commands) => {
    const r = await fetchFn(`${url}/pipeline`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify(commands),
    });
    if (!r.ok) throw new Error(`Redis HTTP ${r.status}`);
    const out = checkJson(await r.json(), pipelineAnswer, "Redis's answer");
    return out.map((x) => {
      if (x.error !== undefined) throw new Error(`Redis: ${x.error}`);
      return x.result;
    });
  };
}

function redisStore(url: string, token: string, fetchFn: typeof fetch): Store {
  const run = redisRunner(url, token, fetchFn);
  const getMany = async (keys: readonly string[]): Promise<(string | null)[]> => {
    const [vals] = await run([["MGET", ...keys]]);
    return (Array.isArray(vals) ? vals : []).map((v) => (v == null ? null : String(v)));
  };
  return {
    redis: true,
    incr: async (key, n, ttl) => {
      const [v] = await run([
        ["INCRBY", key, String(n)],
        ["EXPIRE", key, String(ttl), "NX"],
      ]);
      return Number(v);
    },
    getMany,
    getJSON: async (key, schema) => {
      const [v] = await getMany([key]);
      return v == null ? null : cachedValue(v, schema, key);
    },
    setJSON: async (key, value, ttl) => {
      await run([["SET", key, JSON.stringify(value), "EX", String(ttl)]]);
    },
  };
}

/** A store in memory, for local runs and tests. */
export function memoryStore(now: () => number = Date.now): Store {
  const mem = new Map<string, { v: string; exp: number }>();
  const get = (k: string): string | null => {
    const e = mem.get(k);
    if (e === undefined) return null;
    if (e.exp < now()) {
      mem.delete(k);
      return null;
    }
    return e.v;
  };
  return {
    redis: false,
    incr: async (key, n, ttl) => {
      const old = mem.get(key);
      const v = Number(get(key) ?? 0) + n;
      mem.set(key, {
        v: String(v),
        exp: old !== undefined && old.exp > now() ? old.exp : now() + ttl * 1000,
      });
      return v;
    },
    getMany: async (keys) => keys.map(get),
    getJSON: async (key, schema) => {
      const v = get(key);
      return v === null ? null : cachedValue(v, schema, key);
    },
    setJSON: async (key, value, ttl) => {
      mem.set(key, { v: JSON.stringify(value), exp: now() + ttl * 1000 });
    },
  };
}

export function storeFor(env: Env, fetchFn: typeof fetch = fetch): Store {
  const c = redisConfig(env);
  return c === null ? memoryStore() : redisStore(c.url, c.token, fetchFn);
}
