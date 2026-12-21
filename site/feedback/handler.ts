// POST /api/feedback: one message from the footer's form. Ported from the Minnesota site's
// api/feedback.js, with zod for the fields, a links-only check, per-address limits by the hour
// and the day plus a daily total, and messages that expire (KEEP_DAYS) in a capped list
// (store.ts). The reader's address is only hashed with a secret salt, for the limits; a message
// keeps the page, the text and an email only if the reader gave one.
//
// The build bundles this file into dist/_feedback/feedback.mjs (build.ts) and api/feedback.js
// re-exports it. Settings come from the environment, set by the owner in Vercel:
// FEEDBACK_ADMIN_TOKEN (the off switch, config.ts), the Upstash variables Ask AI uses, and the
// optional limits below.
import { randomUUID } from "node:crypto";
import type { ServerResponse } from "node:http";
import { adminToken, KEEP_DAYS, MAX_MESSAGES } from "./config.ts";
import { addressHash, header, json, originOk, readBody, type Req } from "./http.ts";
import { linksOnly, readInput, type StoredMessage } from "./message.ts";
import { feedbackStoreFor, KEY_PREFIX, type FeedbackStore } from "./store.ts";
import { statusOf } from "../../shared/http-status.ts";

type Env = Record<string, string | undefined>;

export interface Limits {
  perIpHour: number;
  perIpDay: number;
  allPerDay: number;
}

export function limitsFrom(env: Env): Limits {
  const num = (k: string, d: number): number => {
    const v = env[k];
    return v !== undefined && v !== "" && Number.isFinite(Number(v)) ? Number(v) : d;
  };
  return {
    perIpHour: num("FEEDBACK_PER_IP_HOUR", 3),
    perIpDay: num("FEEDBACK_PER_IP_DAY", 10),
    allPerDay: num("FEEDBACK_PER_DAY", 200),
  };
}

export interface Deps {
  env: Env;
  store?: FeedbackStore;
  fetchFn?: typeof fetch;
  now?: () => Date;
  newId?: () => string;
}

export function makeFeedbackHandler(deps: Deps): (req: Req, res: ServerResponse) => Promise<void> {
  const env = deps.env;
  const token = adminToken(env);
  const limits = limitsFrom(env);
  const store = deps.store ?? feedbackStoreFor(env, deps.fetchFn ?? fetch);
  const now = deps.now ?? (() => new Date());
  const newId = deps.newId ?? randomUUID;

  return async (req, res) => {
    if (req.method === "GET") return json(res, 200, { enabled: token !== "" });
    if (req.method !== "POST")
      return json(res, 405, { error: "Method not allowed" }, { Allow: "GET, POST" });
    if (token === "")
      return json(res, 503, { error: "The feedback form is turned off.", code: "off" });
    if (!store.redis && env.FEEDBACK_ALLOW_MEMORY !== "1")
      return json(res, 503, {
        error: "The feedback form isn't set up yet (no storage).",
        code: "not_configured",
      });
    if (!originOk(req, env))
      return json(res, 403, { error: "Send this from the site itself.", code: "origin" });
    if (!header(req, "content-type").includes("application/json"))
      return json(res, 415, { error: "Send JSON." });

    let body: Record<string, unknown>;
    try {
      body = await readBody(req, 8000);
    } catch (e) {
      return json(res, statusOf(e) ?? 400, { error: "Bad request." });
    }
    const read = readInput(body);
    if (!read.ok) return json(res, 400, { error: read.error, code: "invalid" });
    const input = read.input;
    // A bot filled the hidden field: answer as if it worked, so it learns nothing, and keep nothing.
    if ((input.website ?? "").trim() !== "") return json(res, 200, { ok: true });
    if (linksOnly(input.message))
      return json(res, 400, {
        error: "Please describe the problem in words; a message of links alone can't be read.",
        code: "links",
      });

    const t = now();
    const day = t.toISOString().slice(0, 10);
    const hour = t.toISOString().slice(0, 13);
    const who = addressHash(req, env, token);
    try {
      const [h, d, all] = await Promise.all([
        store.incr(`${KEY_PREFIX}ip:h:${who}:${hour}`, 1, 3600),
        store.incr(`${KEY_PREFIX}ip:d:${who}:${day}`, 1, 86400),
        store.incr(`${KEY_PREFIX}all:d:${day}`, 1, 86400),
      ]);
      if (h > limits.perIpHour || d > limits.perIpDay)
        return json(res, 429, {
          error: `You've sent several messages. Please try again ${d > limits.perIpDay ? "tomorrow" : "in an hour"}.`,
          code: "ip_limit",
        });
      if (all > limits.allPerDay)
        return json(res, 429, {
          error: "The form has had many messages today. Please try again tomorrow.",
          code: "daily_limit",
        });
      const email = input.email ?? "";
      const message: StoredMessage = {
        id: newId(),
        at: t.toISOString(),
        page: input.page,
        message: input.message,
        ...(email === "" ? {} : { email }),
        read: false,
      };
      await store.add(message, KEEP_DAYS * 86400, MAX_MESSAGES);
      return json(res, 200, { ok: true });
    } catch (e) {
      console.error("feedback failed", e instanceof Error ? e.message : e);
      return json(res, 500, { error: "Something went wrong. Please try again." });
    }
  };
}

const handler = makeFeedbackHandler({ env: process.env });
export default handler;
