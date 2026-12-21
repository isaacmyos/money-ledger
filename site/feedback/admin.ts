// /api/feedback-admin: the owner's inbox (the /inbox/ page). Ported from the Minnesota site's
// api/feedback-admin.js. Every request carries the inbox token as "Authorization: Bearer <token>";
// it's compared with FEEDBACK_ADMIN_TOKEN in constant time (both hashed to the same length, then
// timingSafeEqual), and after ten wrong tokens from one address that address is locked out for an
// hour.
//   GET                                  -> { items }: every message kept, newest first
//   POST { action: "read", id, read }    -> marks a message read or unread
//   POST { action: "delete", id }        -> deletes a message
// The build bundles this file into dist/_feedback/admin.mjs; api/feedback-admin.js re-exports it.
import { createHash, timingSafeEqual } from "node:crypto";
import type { ServerResponse } from "node:http";
import { z } from "zod";
import { adminToken } from "./config.ts";
import { addressHash, header, json, originOk, readBody, type Req } from "./http.ts";
import { feedbackStoreFor, KEY_PREFIX, type FeedbackStore } from "./store.ts";
import { statusOf } from "../../shared/http-status.ts";

type Env = Record<string, string | undefined>;

/** Wrong tokens one address may send in an hour before it's locked out for the hour. */
export const MAX_FAILURES = 10;

const digest = (s: string): Buffer => createHash("sha256").update(s).digest();

/**
 * Whether `given` is the token, in time that doesn't depend on where they differ: both are
 * hashed to 32 bytes first, so timingSafeEqual never sees two lengths (and never throws).
 */
export function tokenMatches(given: string, token: string): boolean {
  if (token === "") return false;
  const same = timingSafeEqual(digest(given), digest(token));
  return same && given.length > 0;
}

const bearer = (req: Req): string =>
  header(req, "authorization")
    .replace(/^Bearer\s+/i, "")
    .trim();

const action = z.discriminatedUnion("action", [
  z.object({ action: z.literal("read"), id: z.string().min(1).max(100), read: z.boolean() }),
  z.object({ action: z.literal("delete"), id: z.string().min(1).max(100) }),
]);

export interface AdminDeps {
  env: Env;
  store?: FeedbackStore;
  fetchFn?: typeof fetch;
}

export function makeAdminHandler(
  deps: AdminDeps,
): (req: Req, res: ServerResponse) => Promise<void> {
  const env = deps.env;
  const token = adminToken(env);
  const store = deps.store ?? feedbackStoreFor(env, deps.fetchFn ?? fetch);

  return async (req, res) => {
    if (req.method !== "GET" && req.method !== "POST")
      return json(res, 405, { error: "Method not allowed" }, { Allow: "GET, POST" });
    if (token === "")
      return json(res, 503, {
        error: "The inbox is turned off: FEEDBACK_ADMIN_TOKEN isn't set.",
        code: "off",
      });
    if (!store.redis && env.FEEDBACK_ALLOW_MEMORY !== "1")
      return json(res, 503, {
        error: "The inbox has no storage connected.",
        code: "not_configured",
      });

    try {
      // A locked-out address is refused before its token is compared, so a right guess made
      // during the lockout can't be told from a wrong one.
      const fails = `${KEY_PREFIX}admin:fail:${addressHash(req, env, token)}`;
      if ((await store.incr(fails, 0, 3600)) >= MAX_FAILURES)
        return json(res, 429, {
          error: "Too many wrong tokens. Try again in an hour.",
          code: "locked",
        });
      if (!tokenMatches(bearer(req), token)) {
        await store.incr(fails, 1, 3600);
        return json(
          res,
          401,
          { error: "That token isn't right.", code: "token" },
          {
            "WWW-Authenticate": "Bearer",
          },
        );
      }

      if (req.method === "GET") return json(res, 200, { items: await store.list() });

      if (!originOk(req, env))
        return json(res, 403, { error: "Use the inbox page on this site.", code: "origin" });
      let body: Record<string, unknown>;
      try {
        body = await readBody(req, 2000);
      } catch (e) {
        return json(res, statusOf(e) ?? 400, { error: "Bad request." });
      }
      const a = action.safeParse(body);
      if (!a.success) return json(res, 400, { error: "Unknown action." });
      const done =
        a.data.action === "read"
          ? await store.setRead(a.data.id, a.data.read)
          : await store.remove(a.data.id);
      return done
        ? json(res, 200, { ok: true })
        : json(res, 404, { error: "That message is gone (deleted or expired)." });
    } catch (e) {
      console.error("feedback inbox failed", e instanceof Error ? e.message : e);
      return json(res, 500, { error: "Something went wrong. Please try again." });
    }
  };
}

const handler = makeAdminHandler({ env: process.env });
export default handler;
