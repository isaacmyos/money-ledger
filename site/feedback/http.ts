// The HTTP pieces both feedback functions share, as Ask AI's handler has them: JSON replies that
// are never cached, the same-site origin check, a size-capped JSON body, and the reader's
// address, which is only ever hashed with a secret salt (never stored or logged).
import { createHash } from "node:crypto";
import type { IncomingMessage, ServerResponse } from "node:http";
import { z } from "zod";
import { parseJson } from "../../shared/read-json.ts";
import { nonEmpty } from "../../shared/non-empty.ts";

export type Req = IncomingMessage & { body?: unknown };
type Env = Record<string, string | undefined>;

export function json(
  res: ServerResponse,
  status: number,
  body: unknown,
  extra: Record<string, string> = {},
): void {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Robots-Tag", "noindex, nofollow");
  for (const [k, v] of Object.entries(extra)) res.setHeader(k, v);
  res.end(JSON.stringify(body));
}

export const header = (req: Req, name: string): string => {
  const v = req.headers[name];
  return Array.isArray(v) ? (v[0] ?? "") : (v ?? "");
};

/** The request comes from a page of this site (or an origin ALLOWED_ORIGINS names). */
export function originOk(req: Req, env: Env): boolean {
  const o = header(req, "origin");
  if (o === "") return false;
  let host: string;
  try {
    host = new URL(o).host;
  } catch {
    return false;
  }
  const allowed = (env.ALLOWED_ORIGINS ?? "")
    .split(",")
    .map((x) => x.trim())
    .filter(Boolean);
  if (allowed.length > 0) return allowed.some((a) => a === o || a === host);
  return host === (header(req, "x-forwarded-host") || header(req, "host"));
}

const requestBody = z.record(z.string(), z.unknown());

/** The request's JSON object, read up to `max` characters. */
export async function readBody(req: Req, max: number): Promise<Record<string, unknown>> {
  if (req.body !== undefined && req.body !== null && typeof req.body === "object")
    return requestBody.parse(req.body);
  if (typeof req.body === "string") {
    if (req.body.length > max) throw Object.assign(new Error("too large"), { status: 413 });
    return parseJson(req.body, requestBody, "request body");
  }
  let raw = "";
  for await (const chunk of req) {
    raw += String(chunk);
    if (raw.length > max) throw Object.assign(new Error("too large"), { status: 413 });
  }
  return raw === "" ? {} : parseJson(raw, requestBody, "request body");
}

const sha = (x: string): string => createHash("sha256").update(x).digest("hex");

/**
 * The reader's address, salted and hashed, for counting their messages; the address itself is
 * never kept. The salt is FEEDBACK_SALT, or derived from the inbox token, so it's secret either way.
 */
export function addressHash(req: Req, env: Env, token: string): string {
  const ip = (
    header(req, "x-real-ip") ||
    header(req, "x-forwarded-for").split(",")[0] ||
    req.socket?.remoteAddress ||
    "unknown"
  ).trim();
  const salt = nonEmpty(env.FEEDBACK_SALT) ?? sha(`feedback-salt:${token}`);
  return sha(`ip:${ip}:${salt}`).slice(0, 24);
}
