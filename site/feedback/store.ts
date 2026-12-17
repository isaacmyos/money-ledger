// Where feedback is kept: the Upstash database Ask AI uses (the same variables, store.ts there),
// under the `feedback:` prefix so the two never share a key. Each message is its own key with a
// lifetime (KEEP_DAYS), so Upstash deletes it on time even if nobody opens the inbox; a capped
// list of ids, newest first, orders them. Without the Upstash variables, a map in memory, which
// only tests and local runs may use (FEEDBACK_ALLOW_MEMORY=1).
import { parseJson } from "../../pipeline/lib/read-json.ts";
import { redisConfig, redisRunner, type RedisRun } from "../ask/store.ts";
import { storedMessage, type StoredMessage } from "./message.ts";

type Env = Record<string, string | undefined>;

export const KEY_PREFIX = "feedback:";
const IDS = `${KEY_PREFIX}ids`;
const msgKey = (id: string): string => `${KEY_PREFIX}msg:${id}`;

export interface FeedbackStore {
  readonly redis: boolean;
  /** Adds n to a counter, giving it a lifetime on first use; returns the new value. */
  incr(key: string, n: number, ttlSec: number): Promise<number>;
  /** Keeps a message for ttlSec, newest first, and deletes the oldest past `cap`. */
  add(m: StoredMessage, ttlSec: number, cap: number): Promise<void>;
  /** Every message still kept, newest first. */
  list(): Promise<StoredMessage[]>;
  /** Marks a message read or unread, keeping its lifetime; false if it's gone. */
  setRead(id: string, read: boolean): Promise<boolean>;
  /** Deletes a message; false if it was already gone. */
  remove(id: string): Promise<boolean>;
}

function parsed(text: unknown, id: string): StoredMessage | null {
  if (typeof text !== "string") return null;
  try {
    return parseJson(text, storedMessage, msgKey(id));
  } catch {
    return null;
  }
}

export function redisFeedbackStore(run: RedisRun): FeedbackStore {
  return {
    redis: true,
    incr: async (key, n, ttl) => {
      const [v] = await run([
        ["INCRBY", key, String(n)],
        ["EXPIRE", key, String(ttl), "NX"],
      ]);
      return Number(v);
    },
    add: async (m, ttl, cap) => {
      const [, , over] = await run([
        ["SET", msgKey(m.id), JSON.stringify(m), "EX", String(ttl)],
        ["LPUSH", IDS, m.id],
        ["LRANGE", IDS, String(cap), "-1"],
        ["LTRIM", IDS, "0", String(cap - 1)],
        ["EXPIRE", IDS, String(ttl)],
      ]);
      const old = Array.isArray(over) ? over.map(String) : [];
      if (old.length > 0) await run([["DEL", ...old.map(msgKey)]]);
    },
    list: async () => {
      const [ids] = await run([["LRANGE", IDS, "0", "-1"]]);
      const all = Array.isArray(ids) ? ids.map(String) : [];
      if (all.length === 0) return [];
      const [vals] = await run([["MGET", ...all.map(msgKey)]]);
      const texts = Array.isArray(vals) ? vals : [];
      const kept: StoredMessage[] = [];
      const gone: string[] = [];
      all.forEach((id, i) => {
        const m = parsed(texts[i], id);
        if (m === null) gone.push(id);
        else kept.push(m);
      });
      // Ids whose message has expired: tidy the list as it's read.
      if (gone.length > 0) await run(gone.map((id) => ["LREM", IDS, "0", id]));
      return kept;
    },
    setRead: async (id, read) => {
      const [text] = await run([["GET", msgKey(id)]]);
      const m = parsed(text, id);
      if (m === null) return false;
      await run([["SET", msgKey(id), JSON.stringify({ ...m, read }), "KEEPTTL"]]);
      return true;
    },
    remove: async (id) => {
      const [n] = await run([
        ["DEL", msgKey(id)],
        ["LREM", IDS, "0", id],
      ]);
      return Number(n) > 0;
    },
  };
}

/** A store in memory, for tests and local runs. */
export function memoryFeedbackStore(now: () => number = Date.now): FeedbackStore {
  const counters = new Map<string, { v: number; exp: number }>();
  const messages = new Map<string, { m: StoredMessage; exp: number }>();
  let ids: string[] = [];
  const live = (id: string): StoredMessage | null => {
    const e = messages.get(id);
    if (e === undefined || e.exp < now()) return null;
    return e.m;
  };
  return {
    redis: false,
    incr: async (key, n, ttl) => {
      const old = counters.get(key);
      const fresh = old === undefined || old.exp < now();
      const v = (fresh ? 0 : old.v) + n;
      counters.set(key, { v, exp: fresh ? now() + ttl * 1000 : old.exp });
      return v;
    },
    add: async (m, ttl, cap) => {
      messages.set(m.id, { m, exp: now() + ttl * 1000 });
      ids = [m.id, ...ids];
      for (const old of ids.slice(cap)) messages.delete(old);
      ids = ids.slice(0, cap);
    },
    list: async () => {
      ids = ids.filter((id) => live(id) !== null);
      return ids.flatMap((id) => live(id) ?? []);
    },
    setRead: async (id, read) => {
      const e = messages.get(id);
      if (e === undefined || live(id) === null) return false;
      messages.set(id, { m: { ...e.m, read }, exp: e.exp });
      return true;
    },
    remove: async (id) => {
      const had = live(id) !== null;
      messages.delete(id);
      ids = ids.filter((x) => x !== id);
      return had;
    },
  };
}

export function feedbackStoreFor(env: Env, fetchFn: typeof fetch = fetch): FeedbackStore {
  const c = redisConfig(env);
  return c === null
    ? memoryFeedbackStore()
    : redisFeedbackStore(redisRunner(c.url, c.token, fetchFn));
}
