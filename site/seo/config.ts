// Where the site lives and whether search engines may index it. Both are decided here, once.

/** The canonical base for every URL we write into a page, the sitemap and link previews. */
export const SITE_URL = (process.env["SITE_URL"] ?? "https://money-ledger.vercel.app").replace(
  /\/+$/,
  "",
);

/**
 * False until launch: robots.txt disallows everything and pages carry noindex, matching the
 * X-Robots-Tag header in vercel.json. docs/operations.md says how to launch.
 */
export const LAUNCHED = false;

export const SOCIAL_IMAGE = { width: 1200, height: 630 } as const;

/** URL for a page path as the build names it ("", "mn", "mn/state-and-local"). */
export const pageUrl = (path: string): string => `${SITE_URL}/${path === "" ? "" : `${path}/`}`;
