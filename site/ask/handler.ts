// POST /api/ask answers one question; GET /api/ask says whether Ask AI is on. Ported from the
// Minnesota site's api/ask.js: the same origin check, per-address and daily limits, spending
// caps and answer cache in Upstash, and progress streamed as server-sent events. What's new is the
// number check (answer.ts): an answer is sent only after every number in it is found in the tool
// results, or it is replaced by the tools' own sentences.
//
// The build bundles this file into dist/_ask/handler.mjs with the place files beside it
// (site/ask/build.ts); api/ask.js only re-exports it. Settings come from the environment, set by
// the owner in Vercel: ANTHROPIC_API_KEY (required), ASK_MODEL, the Upstash variables
// (store.ts) and the optional limits below. No key is ever in the code or the repo.
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import type { IncomingMessage, ServerResponse } from "node:http";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { z } from "zod";
import { checkJson, parseJson, readJson } from "../../shared/read-json.ts";
import { date } from "../ui/format.ts";
import {
  answer,
  type CallModel,
  type ModelRequest,
  type ModelResponse,
  type Usage,
} from "./answer.ts";
import type { AskData, AskIndexEntry, AskPayees, AskPlace } from "./facts.ts";
import type { AskLocal } from "./local-facts.ts";
import type { AskAgencies } from "./agency-facts.ts";
import { METHODS_FILE, methodsGuideSchema, type MethodsGuide } from "./methods.ts";
import { storeFor, type Store } from "./store.ts";
import type { Facts } from "./tools/define.ts";
import { statusOf } from "../../shared/http-status.ts";
import { nonEmpty } from "../../shared/non-empty.ts";

type Env = Record<string, string | undefined>;

export const DEFAULT_MODEL = "claude-haiku-5-5";
export const MAX_QUESTION = 300;
const MAX_HISTORY = 2;
const MAX_PRIOR_ANSWER = 1500;

export interface Config {
  enabled: boolean;
  apiKey: string;
  apiBase: string;
  model: string;
  maxTurns: number;
  maxTokens: number;
  perIpHour: number;
  perIpDay: number;
  globalDay: number;
  dailyUSD: number;
  monthlyUSD: number;
  cacheHours: number;
  allowMemory: boolean;
  allowedOrigins: string[];
  salt: string;
  /** US dollars per million tokens; the Minnesota site's defaults for Claude Haiku 5.5. */
  price: { in: number; out: number; cacheRead: number; cacheWrite: number };
}

const sha = (x: string): string => createHash("sha256").update(x).digest("hex");

export function configFrom(env: Env): Config {
  const num = (k: string, d: number): number => {
    const v = env[k];
    return v !== undefined && v !== "" && Number.isFinite(Number(v)) ? Number(v) : d;
  };
  const apiKey = (env.ANTHROPIC_API_KEY ?? "").trim();
  return {
    enabled: env.ASK_ENABLED !== "0",
    apiKey,
    apiBase: (nonEmpty(env.ANTHROPIC_BASE_URL) ?? "https://api.anthropic.com").replace(/\/$/, ""),
    model: nonEmpty(env.ASK_MODEL) ?? DEFAULT_MODEL,
    maxTurns: num("ASK_MAX_TURNS", 5),
    maxTokens: num("ASK_MAX_OUTPUT_TOKENS", 1200),
    perIpHour: num("ASK_PER_IP_HOUR", 10),
    perIpDay: num("ASK_PER_IP_DAY", 30),
    globalDay: num("ASK_GLOBAL_PER_DAY", 400),
    dailyUSD: num("ASK_DAILY_BUDGET_USD", 2),
    monthlyUSD: num("ASK_MONTHLY_BUDGET_USD", 20),
    cacheHours: num("ASK_CACHE_HOURS", 24),
    allowMemory: env.ASK_ALLOW_MEMORY === "1",
    allowedOrigins: (env.ALLOWED_ORIGINS ?? "")
      .split(",")
      .map((x) => x.trim())
      .filter(Boolean),
    salt: nonEmpty(env.ASK_SALT) ?? sha(`ask:${nonEmpty(apiKey) ?? "dev"}`),
    price: {
      in: num("PRICE_INPUT", 0.1),
      out: num("PRICE_OUTPUT", 0.5),
      cacheRead: num("PRICE_CACHE_READ", 0.01),
      cacheWrite: num("PRICE_CACHE_WRITE", 0.125),
    },
  };
}

// ---------- the place files ----------

/**
 * Facts read from the build's files: the index at once, each place on first use. The same build
 * wrote them (facts.ts) from data that passed its schemas, so they are read as the types it wrote
 * them with, not checked again on every cold start.
 */
export function fileFacts(dir: string): Facts {
  const read = (name: string): unknown => JSON.parse(readFileSync(join(dir, name), "utf8"));
  const head = read("index.json") as Pick<AskData, "index" | "updated">;
  const cache = new Map<string, AskPlace | null>();
  const payeeCache = new Map<string, AskPayees | null>();
  const localCache = new Map<string, AskLocal | null>();
  const agencyCache = new Map<string, AskAgencies | null>();
  const ids = new Set(head.index.map((p) => p.id));
  return {
    index: head.index,
    updated: head.updated,
    payees: (id) => {
      if (!ids.has(id)) return null;
      let p = payeeCache.get(id);
      if (p === undefined) {
        try {
          p = read(`payees/${id}.json`) as AskPayees;
        } catch {
          p = null;
        }
        payeeCache.set(id, p);
      }
      return p;
    },
    local: (id) => {
      if (!ids.has(id)) return null;
      let l = localCache.get(id);
      if (l === undefined) {
        try {
          l = read(`local/${id}.json`) as AskLocal;
        } catch {
          l = null;
        }
        localCache.set(id, l);
      }
      return l;
    },
    agencies: (id) => {
      if (!ids.has(id)) return null;
      let a = agencyCache.get(id);
      if (a === undefined) {
        try {
          a = read(`agencies/${id}.json`) as AskAgencies;
        } catch {
          a = null;
        }
        agencyCache.set(id, a);
      }
      return a;
    },
    place: (id) => {
      if (!ids.has(id)) return null;
      let p = cache.get(id);
      if (p === undefined) {
        p = read(`places/${id}.json`) as AskPlace;
        cache.set(id, p);
      }
      return p;
    },
  };
}

/** Facts held in memory (tests, and the build's own checks). */
export function memoryFacts(data: AskData): Facts {
  const byId = new Map(data.places.map((p) => [p.id, p]));
  const payees = new Map((data.payees ?? []).map((p) => [p.id, p]));
  const local = new Map((data.local ?? []).map((l) => [l.id, l]));
  const agencies = new Map((data.agencies ?? []).map((a) => [a.id, a]));
  return {
    index: data.index,
    updated: data.updated,
    place: (id) => byId.get(id) ?? null,
    payees: (id) => payees.get(id) ?? null,
    local: (id) => local.get(id) ?? null,
    agencies: (id) => agencies.get(id) ?? null,
  };
}

// ---------- the reader's page ----------

const TAB_WORDS: Record<string, string> = {
  revenue: "Where it comes from",
  spending: "Where it goes",
  budget: "Budget",
  agencies: "Payees",
  workforce: "Workforce",
  debt: "Debt",
  "federal-money": "Federal money",
  "audit-findings": "Audits",
  transparency: "Transparency",
  cities: "Cities",
  sources: "Sources",
  "this-year": "This year so far",
  states: "Money to states",
};

/** The place a page address belongs to, if any: the longest slug the path starts with. */
export function placeOfPath(
  index: readonly AskIndexEntry[],
  path: string,
): { place: AskIndexEntry; rest: string } | null {
  const clean = `/${path.replace(/[?#].*$/, "").replace(/^\/+|\/+$/g, "")}/`;
  let best: AskIndexEntry | null = null;
  for (const p of index)
    if (clean.startsWith(`/${p.slug}/`) && (best === null || p.slug.length > best.slug.length))
      best = p;
  return best === null
    ? null
    : { place: best, rest: clean.slice(best.slug.length + 2).replace(/\/$/, "") };
}

// Pages that aren't about one place, by their first path segment: what the reader is looking at.
const SITE_PAGES: Record<string, string> = {
  methods:
    "the site's How we count page (Methods), which explains its sources, what the totals include, categories, missing data, per-resident figures, fiscal years and how figures are checked. For how the site counts or defines something, call site_methods and answer from its text",
  glossary:
    "the site's Glossary, which defines the budget terms it uses. For what a term means, call site_methods",
  about:
    "the site's About page: what the site is and the rules it follows. For how the site counts something, call site_methods",
  corrections: "the site's Corrections page, which lists fixes and data updates",
  data: "the site's Data downloads page",
  places: "the list of every place on the site",
  compare: "the Compare page, where states are set side by side",
  transparency:
    "the Transparency page: what each state publishes (payment records, budget books, payroll files and audits), not how much it spends. For one state's records call get_checkbook, get_budget or why_missing",
  "audit-findings":
    "the national What auditors found page, of findings in federal single audits; for one place's findings, its subrecipients' audits and its state auditor's reports call get_audits",
  styleguide: "the site's style guide, whose figures are samples, not data",
};

const NATIONAL =
  "No place is selected, so a question that names no place is about the country as a whole: rank or compare the states, or use the federal government's figures.";

/** The page key for a page that isn't about one place: "methods", "compare/ia-mn", or "" for home. */
export function sitePageOf(path: string): string {
  return path
    .replace(/[?#].*$/, "")
    .replace(/^\/+|\/+$/g, "")
    .split("/")
    .slice(0, 2)
    .join("/")
    .toLowerCase()
    .slice(0, 60);
}

/** What the reader is looking at on a page that isn't about one place. */
function sitePageContext(index: readonly AskIndexEntry[], path: string): string {
  const key = sitePageOf(path);
  if (key === "") return "The reader is on the site's home page.";
  const [first = "", second = ""] = key.split("/");
  const known = SITE_PAGES[first];
  if (known === undefined)
    return `The reader is on a page of the site that isn't about one place. ${NATIONAL}`;
  // A comparison of two states: "/compare/ia-mn/".
  if (first === "compare" && second !== "") {
    const names = second
      .split("-")
      .map((code) => index.find((p) => p.kind === "state" && p.slug === code)?.name);
    if (names.length >= 2 && names.every((n) => n !== undefined))
      return `The reader is on the Compare page for ${names.join(" and ")}, so "these places" or "both" means ${names.join(" and ")}. Use compare_places for figures side by side.`;
  }
  return `The reader is on ${known}. ${NATIONAL}`;
}

export function pageContext(index: readonly AskIndexEntry[], path: string): string {
  const hit = placeOfPath(index, path);
  if (hit === null) return sitePageContext(index, path);
  const { place, rest } = hit;
  const name =
    place.kind === "city"
      ? `${place.name}, ${place.code ?? ""} (city)`
      : place.kind === "federal"
        ? "the federal government"
        : `${place.name} (state)`;
  const scope = rest.startsWith("state-and-local") ? ", state and local governments together" : "";
  const tab = TAB_WORDS[rest.replace(/^state-and-local\/?/, "")] ?? "Overview";
  return `The reader is on the ${tab} page for ${name}${scope}, so "here" or "this place" means ${place.kind === "federal" ? "the federal government" : place.name}.`;
}

// ---------- HTTP ----------

type Req = IncomingMessage & { body?: unknown };

function json(
  res: ServerResponse,
  status: number,
  body: unknown,
  extra: Record<string, string> = {},
): void {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  for (const [k, v] of Object.entries(extra)) res.setHeader(k, v);
  res.end(JSON.stringify(body));
}

const header = (req: Req, name: string): string => {
  const v = req.headers[name];
  return Array.isArray(v) ? (v[0] ?? "") : (v ?? "");
};

function originOk(req: Req, c: Config): boolean {
  const o = header(req, "origin");
  if (o === "") return false;
  let host: string;
  try {
    host = new URL(o).host;
  } catch {
    return false;
  }
  if (c.allowedOrigins.length > 0) return c.allowedOrigins.some((a) => a === o || a === host);
  return host === (header(req, "x-forwarded-host") || header(req, "host"));
}

/** A request body is a JSON object; its fields are each checked where they are read. */
const requestBody = z.record(z.string(), z.unknown());

async function readBody(req: Req): Promise<Record<string, unknown>> {
  if (req.body !== undefined && req.body !== null && typeof req.body === "object")
    return requestBody.parse(req.body);
  if (typeof req.body === "string") return parseJson(req.body, requestBody, "request body");
  let raw = "";
  for await (const chunk of req) {
    raw += String(chunk);
    if (raw.length > 12000) throw Object.assign(new Error("too large"), { status: 413 });
  }
  return raw === "" ? {} : parseJson(raw, requestBody, "request body");
}

const clientIp = (req: Req): string =>
  (
    header(req, "x-real-ip") ||
    header(req, "x-forwarded-for").split(",")[0] ||
    req.socket?.remoteAddress ||
    "unknown"
  ).trim();

export const normalizeQuestion = (q: string): string =>
  q
    .toLowerCase()
    .replace(/[^\p{L}\p{N}$%]+/gu, " ")
    .trim();

/** A Messages API content block: text and tool calls are read; any other kind passes through. */
const block = z.union([
  z.looseObject({ type: z.literal("text"), text: z.string() }),
  z.looseObject({
    type: z.literal("tool_use"),
    id: z.string(),
    name: z.string(),
    input: z.unknown(),
  }),
  z.looseObject({ type: z.string().refine((t) => t !== "text" && t !== "tool_use") }),
]);
const tokens = z.number().optional();
/** The Messages API's answer, as answer.ts reads it. */
const modelAnswer = z.object({
  content: z.array(block),
  stop_reason: z.string().nullable(),
  usage: z
    .object({
      input_tokens: tokens,
      output_tokens: tokens,
      cache_read_input_tokens: tokens,
      cache_creation_input_tokens: tokens,
    })
    .optional(),
});
/** Its answer to a refused request: the message, when there is one. */
const modelRefusal = z.object({ error: z.object({ message: z.string() }) });

function modelCaller(c: Config, fetchFn: typeof fetch): CallModel {
  return async (body: ModelRequest): Promise<ModelResponse> => {
    const r = await fetchFn(`${c.apiBase}/v1/messages`, {
      method: "POST",
      headers: {
        "x-api-key": c.apiKey,
        "anthropic-version": "2023-06-01",
        "content-type": "application/json",
      },
      body: JSON.stringify(body),
    });
    const d: unknown = await r.json().catch(() => ({}));
    if (!r.ok) {
      const refusal = modelRefusal.safeParse(d);
      const message = refusal.success ? refusal.data.error.message : `API ${r.status}`;
      throw Object.assign(new Error(message), { status: r.status });
    }
    return checkJson(d, modelAnswer, "the model's answer");
  };
}

const cachedAnswer = z.object({
  text: z.string(),
  sources: z.array(z.object({ label: z.string(), href: z.string() })),
  steps: z.array(z.string()),
  check: z.string(),
});
export type CachedAnswer = z.infer<typeof cachedAnswer>;

/** The reader's earlier questions and answers, as the drawer sends them; any other turn is dropped. */
const priorTurns = z.array(z.unknown());
const priorTurn = z.looseObject({ q: z.string(), a: z.string() });

export interface Deps {
  env: Env;
  facts: () => Facts;
  /** How we count and the glossary, for site_methods (methods.ts); null if the file is missing. */
  methods?: () => MethodsGuide | null;
  store?: Store;
  fetchFn?: typeof fetch;
  now?: () => Date;
}

export function makeHandler(deps: Deps): (req: Req, res: ServerResponse) => Promise<void> {
  const c = configFrom(deps.env);
  const fetchFn = deps.fetchFn ?? fetch;
  const store = deps.store ?? storeFor(deps.env, fetchFn);
  const now = deps.now ?? (() => new Date());
  const callModel = modelCaller(c, fetchFn);

  return async (req, res) => {
    if (req.method === "GET") return json(res, 200, { enabled: c.enabled && c.apiKey !== "" });
    if (req.method !== "POST")
      return json(res, 405, { error: "Method not allowed" }, { Allow: "GET, POST" });
    if (!c.enabled || c.apiKey === "")
      return json(res, 503, { error: "Ask AI is turned off right now.", code: "off" });
    if (!store.redis && !c.allowMemory)
      return json(res, 503, {
        error: "Ask AI isn't set up yet (no question counter).",
        code: "not_configured",
      });
    if (!originOk(req, c))
      return json(res, 403, { error: "Questions only work from the site itself.", code: "origin" });
    if (!header(req, "content-type").includes("application/json"))
      return json(res, 415, { error: "Send JSON." });

    let body: Record<string, unknown>;
    try {
      body = await readBody(req);
    } catch (e) {
      return json(res, statusOf(e) ?? 400, { error: "Bad request." });
    }
    const q = typeof body.q === "string" ? body.q.replace(/\s+/g, " ").trim() : "";
    if (q === "") return json(res, 400, { error: "Ask a question." });
    if (q.length > MAX_QUESTION)
      return json(res, 400, {
        error: `Please keep questions under ${MAX_QUESTION} characters.`,
        code: "too_long",
      });
    const history = (priorTurns.safeParse(body.history).data ?? [])
      .slice(-MAX_HISTORY)
      .flatMap((h) => {
        const x = priorTurn.safeParse(h).data;
        return x !== undefined && x.q.trim() !== "" && x.a.trim() !== ""
          ? [{ q: x.q.slice(0, MAX_QUESTION), a: x.a.slice(0, MAX_PRIOR_ANSWER) }]
          : [];
      });
    const path = typeof body.page === "string" ? body.page.slice(0, 200) : "/";

    const t = now();
    const day = t.toISOString().slice(0, 10);
    const month = day.slice(0, 7);
    const hour = t.toISOString().slice(0, 13);
    const ipHash = sha(`ip:${clientIp(req)}:${c.salt}`).slice(0, 24);

    let facts: Facts;
    try {
      facts = deps.facts();
    } catch (e) {
      console.error("ask: data missing", e);
      return json(res, 503, { error: "Ask AI's data isn't available right now.", code: "no_data" });
    }
    const where = placeOfPath(facts.index, path);
    // The page matters off a place too: "how do you count this" on How we count, or "these places"
    // on a comparison.
    const pageKey = where?.place.slug ?? `site:${sitePageOf(path)}`;
    const cacheKey = `ask:ans:v2:${sha(`${c.model}|${pageKey}|${normalizeQuestion(q)}`)}`;

    try {
      const [dayUsd, monthUsd] = (
        await store.getMany([`ask:spend:d:${day}`, `ask:spend:m:${month}`])
      ).map((v) => Number(v ?? 0) / 1e6);
      const cached = history.length > 0 ? null : await store.getJSON(cacheKey, cachedAnswer);
      if (cached === null) {
        if ((dayUsd ?? 0) >= c.dailyUSD || (monthUsd ?? 0) >= c.monthlyUSD)
          return json(res, 429, {
            error: `Ask AI has reached its spending limit for now. It resets ${(monthUsd ?? 0) >= c.monthlyUSD ? "next month" : "tomorrow"}.`,
            code: "budget",
          });
        const [h, d, g] = await Promise.all([
          store.incr(`ask:ip:h:${ipHash}:${hour}`, 1, 3600),
          store.incr(`ask:ip:d:${ipHash}:${day}`, 1, 86400),
          store.incr(`ask:all:d:${day}`, 1, 86400),
        ]);
        if (h > c.perIpHour || d > c.perIpDay)
          return json(res, 429, {
            error: `You've asked a lot of questions. Try again ${d > c.perIpDay ? "tomorrow" : "in an hour"}.`,
            code: "ip_limit",
          });
        if (g > c.globalDay)
          return json(res, 429, {
            error: "Ask AI has answered all the questions it can for today. Try again tomorrow.",
            code: "daily_limit",
          });
      }

      res.statusCode = 200;
      res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
      res.setHeader("Cache-Control", "no-store, no-transform");
      res.setHeader("X-Accel-Buffering", "no");
      let closed = false;
      res.on("close", () => {
        closed = true;
      });
      const send = (event: string, data: unknown) => {
        if (!closed) res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
      };

      if (cached !== null) {
        for (const label of cached.steps) send("step", { label });
        send("answer", {
          text: cached.text,
          sources: cached.sources,
          check: cached.check,
          cached: true,
        });
        send("done", {});
        res.end();
        return;
      }

      const usd = (u: Usage) =>
        ((u.input_tokens ?? 0) * c.price.in +
          (u.output_tokens ?? 0) * c.price.out +
          (u.cache_read_input_tokens ?? 0) * c.price.cacheRead +
          (u.cache_creation_input_tokens ?? 0) * c.price.cacheWrite) /
        1e6;
      try {
        const out = await answer(
          {
            question: q,
            history,
            pageContext: pageContext(facts.index, path),
            today: date(day).replace(/\u00a0/g, " "),
          },
          {
            facts,
            methods: deps.methods?.() ?? null,
            callModel,
            model: c.model,
            maxTurns: c.maxTurns,
            maxTokens: c.maxTokens,
            onStep: (label) => send("step", { label }),
            onUsage: async (u) => {
              const micro = Math.round(usd(u) * 1e6);
              await Promise.all([
                store.incr(`ask:spend:d:${day}`, micro, 3 * 86400),
                store.incr(`ask:spend:m:${month}`, micro, 40 * 86400),
              ]).catch(() => undefined);
            },
          },
        );
        if (out.check === "fallback")
          console.warn("ask: number check failed twice", out.unsupported);
        send("answer", {
          text: out.text,
          sources: out.sources,
          check: out.check,
          truncated: out.truncated,
        });
        if (
          history.length === 0 &&
          out.check !== "fallback" &&
          !out.truncated &&
          out.text.length > 40
        ) {
          const keep: CachedAnswer = {
            text: out.text,
            sources: out.sources,
            steps: out.steps,
            check: out.check,
          };
          await store.setJSON(cacheKey, keep, c.cacheHours * 3600).catch(() => undefined);
        }
      } catch (e) {
        const status = statusOf(e);
        const busy = status === 429 || status === 529 || status === 503;
        send("error", {
          error: busy
            ? "Ask AI is busy. Try again in a minute."
            : "Something went wrong getting an answer. Try again.",
          code: busy ? "busy" : "failed",
        });
        console.error("ask failed", status, e instanceof Error ? e.message : e);
      }
      send("done", {});
      res.end();
    } catch (e) {
      console.error("ask error", e);
      if (!res.headersSent) return json(res, 500, { error: "Something went wrong. Try again." });
      res.end();
    }
  };
}

/** The place files sit beside the bundle (dist/_ask/); in the repo, under dist/_ask/. */
function dataDir(): string {
  try {
    const here = dirname(fileURLToPath(import.meta.url));
    if (here.endsWith("_ask")) return here;
  } catch {
    // Not a file URL: fall through to the working directory.
  }
  return join(process.cwd(), "dist", "_ask");
}

let factsCache: Facts | null = null;
let methodsCache: MethodsGuide | null | undefined;

/** The build's methods.json, read once; null when it's missing, so the tool is left out. */
function fileMethods(dir: string): MethodsGuide | null {
  try {
    return readJson(join(dir, METHODS_FILE), methodsGuideSchema);
  } catch (e) {
    console.error("ask: methods text missing", e instanceof Error ? e.message : e);
    return null;
  }
}

const handler = makeHandler({
  env: process.env,
  facts: () => (factsCache ??= fileFacts(dataDir())),
  methods: () =>
    methodsCache === undefined ? (methodsCache = fileMethods(dataDir())) : methodsCache,
});

export default handler;
