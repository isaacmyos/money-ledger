// Shape of data/gaps.json: why a place has no checkbook, budget, payroll, local-government or
// fiscal-condition (General Fund and rainy-day fund balances) file on the site, in words for
// readers. The working notes behind each entry (the inventory's `blockedReason`, the checkbook
// triage and the requests logs) are written for the people building the site; this file says the
// same thing for the public, with the official page where anyone can look for themselves.
//
// A place with no entry and no data is one nobody has tried yet: its tab says so plainly.
import { z } from "zod";
import { ValidationError } from "./validate.ts";

/**
 * "grants": a place's own grant-award dataset (the Grants page's third record, docs/grants-method.md).
 * "auditor_reports": a state auditor's own report list (the Audits page, docs/findings-method.md).
 * "contracts": a place's own contract or purchasing data (the Contracts page, docs/contracts-method.md).
 * "tax_breaks": a state's tax expenditure report (the Tax breaks page, docs/tax-breaks-method.md).
 * "capital": a place's own capital budget, plan or project data (the Capital page, docs/capital-method.md).
 */
export const GAP_DATASETS = [
  "checkbook",
  "budget",
  "payroll",
  "local",
  "fiscal",
  "grants",
  "auditor_reports",
  "contracts",
  "tax_breaks",
  "capital",
] as const;
export type GapDataset = (typeof GAP_DATASETS)[number];

/**
 * The order data/gaps.json keeps: grouped by dataset in GAP_DATASETS order, each group in its own
 * order. Every writer (pipeline/payroll/gaps.ts, pipeline/local/gaps.ts) and anyone adding entries
 * by hand ends up with the same file, so each writer's --check agrees with the others'.
 */
export function orderGaps<T extends { dataset: GapDataset }>(gaps: readonly T[]): T[] {
  const rank = (d: GapDataset): number => GAP_DATASETS.indexOf(d);
  return gaps
    .map((g, i) => ({ g, i }))
    .sort((a, b) => rank(a.g.dataset) - rank(b.g.dataset) || a.i - b.i)
    .map(({ g }) => g);
}

/** Why the data isn't here, in a few categories a reader can understand. */
export const GAP_REASONS = [
  "search_only", // published only as a search or dashboard, one query at a time; no file to download
  "blocks_automated", // the website turns away automated requests
  "rules_disallow", // the site's published rules for automated tools don't allow collecting it
  "needs_login", // shown only after signing in
  "no_payee_names", // payments are published, but without who was paid
  "not_published", // the government doesn't publish it (or publishes only totals)
  "incomplete", // published, but leaving out too much, or changing too much, to total honestly
  "pending_terms", // built, and waiting on a decision about the terms that come with the data
  "terms_required", // reading it means first agreeing to terms (a disclaimer to accept, conditions binding by use)
  "not_reconciled", // the publisher's own detail and its own published totals don't yet agree
] as const;
export type GapReason = (typeof GAP_REASONS)[number];

/** Each category as a reader would put it. */
export const GAP_REASON_LABELS: Record<GapReason, string> = {
  search_only: "Not published as a downloadable file",
  blocks_automated: "The website doesn't allow automated collection",
  rules_disallow: "The site's rules for automated tools don't allow collecting it",
  needs_login: "Available only after signing in",
  no_payee_names: "Published without payee names",
  not_published: "Not published",
  incomplete: "Published, but too incomplete to add up",
  pending_terms: "Built, waiting on a decision about the data's terms",
  terms_required: "Available only after agreeing to terms of use",
  not_reconciled: "The publisher's detail doesn't yet match its own totals",
};

/**
 * Words that belong in working notes, not on a public page: who or what did the checking, and
 * the names of the services that guard a site. A reason says what a reader can act on.
 */
export const INTERNAL_WORDS =
  /\b(claude\w*|anthropic|agents?|ai crawlers?|cloudflare|akamai|cloudfront|imperva|incapsula|aws|waf|turnstile|robots(\.txt)?|workspace|proxy|bots?|crawlers?|user-agent|tls|curl|qlik\w*|tableau|socrata|ckan|arcgis|businessobjects|opengov|safety system|lead ruling|triage)\b/i;

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

const publicText = (min: number, max: number) =>
  z
    .string()
    .min(min)
    .max(max)
    .refine((s) => !INTERNAL_WORDS.test(s), {
      message: "uses working-note words (agents, vendor names, robots.txt): say it for readers",
    })
    .refine((s) => !/\d{4}-\d{2}-\d{2}/.test(s), { message: "write dates in words" });

export const gapLinkSchema = z.strictObject({
  /** What the page is, as a reader would look for it: "Texas Comptroller's spending dashboard". */
  label: publicText(3, 120),
  url: z.string().url().startsWith("https://"),
});
export type GapLink = z.infer<typeof gapLinkSchema>;

export const gapSchema = z.strictObject({
  placeId: z.string().regex(/^(\d{2}|\d{7})$/),
  dataset: z.enum(GAP_DATASETS),
  reason: z.enum(GAP_REASONS),
  /** One or two plain sentences for readers. */
  text: publicText(40, 400),
  /** The official pages where a person can look themselves; empty when none is known. */
  links: z.array(gapLinkSchema).max(3),
  /** When the source was last checked (shown in words). */
  checked: isoDate,
});
export type Gap = z.infer<typeof gapSchema>;

export const gapsFileSchema = z
  .strictObject({
    about: z.string().min(1),
    gaps: z.array(gapSchema),
  })
  .superRefine((file, ctx) => {
    const seen = new Set<string>();
    file.gaps.forEach((g, i) => {
      const key = `${g.placeId} ${g.dataset}`;
      if (seen.has(key))
        ctx.addIssue({ code: "custom", path: ["gaps", i], message: `two entries for ${key}` });
      seen.add(key);
    });
  });
export type GapsFile = z.infer<typeof gapsFileSchema>;

export function validateGapsFile(input: unknown, label = "data/gaps.json"): GapsFile {
  const result = gapsFileSchema.safeParse(input);
  if (!result.success) throw new ValidationError(label, result.error);
  return result.data;
}
