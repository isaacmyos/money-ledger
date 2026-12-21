// Where the site lives and whether search engines may index it. Both are decided here, once.
// Where the code lives is in site/repo.ts.
import { setting } from "../../shared/setting.ts";

/**
 * The canonical base for every URL we write into a page, the sitemap and link previews.
 * SITE_URL (env) wins, for when a custom domain is set. Otherwise it's the Vercel address
 * everytaxdollar.vercel.app. (money-ledger.vercel.app belongs to someone else.)
 */
export const SITE_URL = (process.env.SITE_URL ?? "https://everytaxdollar.vercel.app").replace(
  /\/+$/,
  "",
);

/**
 * False until launch: robots.txt disallows everything and pages carry noindex, matching the
 * X-Robots-Tag header in vercel.json. docs/operations.md says how to launch.
 */
export const LAUNCHED = setting(false);

/**
 * Pages that are built but never listed or indexed, even after launch: the style guide is the
 * design system's living reference, with demo figures, not a page for readers, and
 * the inbox is the owner's page for reading the feedback form's messages (site/feedback/).
 */
export const UNLISTED_PATHS: ReadonlySet<string> = new Set(["styleguide", "inbox"]);

export const SOCIAL_IMAGE = { width: 1200, height: 630 } as const;

/** URL for a page path as the build names it ("", "mn", "mn/state-and-local"). */
export const pageUrl = (path: string): string => `${SITE_URL}/${path === "" ? "" : `${path}/`}`;
