// Where the site lives and whether search engines may index it. Both are decided here, once.
// Where the code lives is in site/repo.ts.

/**
 * The canonical base for every URL we write into a page, the sitemap and link previews.
 * SITE_URL wins (set it once a domain is chosen). On Vercel, the project's production address
 * comes from VERCEL_PROJECT_PRODUCTION_URL, which Vercel sets on every build. Note that
 * money-ledger.vercel.app belongs to someone else, so it must never be the default.
 */
const vercelProduction = process.env["VERCEL_PROJECT_PRODUCTION_URL"];
export const SITE_URL = (
  process.env["SITE_URL"] ??
  (vercelProduction ? `https://${vercelProduction}` : "https://money-ledger-isaacmyos.vercel.app")
).replace(/\/+$/, "");

/**
 * False until launch: robots.txt disallows everything and pages carry noindex, matching the
 * X-Robots-Tag header in vercel.json. docs/operations.md says how to launch.
 */
export const LAUNCHED = false;

/**
 * Pages that are built but never listed or indexed, even after launch: the style guide is the
 * design system's living reference, with demo figures, not a page for readers (review M15).
 */
export const UNLISTED_PATHS: ReadonlySet<string> = new Set(["styleguide"]);

export const SOCIAL_IMAGE = { width: 1200, height: 630 } as const;

/** URL for a page path as the build names it ("", "mn", "mn/state-and-local"). */
export const pageUrl = (path: string): string => `${SITE_URL}/${path === "" ? "" : `${path}/`}`;
