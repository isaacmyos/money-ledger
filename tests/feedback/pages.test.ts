// The footer form and the inbox page as the build draws them: the form only with an inbox token
// at build time, labelled and described, with markup the strict Content-Security-Policy allows;
// the inbox unlisted, linked from nowhere, and keeping its token out of storage.
import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it } from "vitest";
import { feedbackEnabled, MESSAGE_MAX } from "../../site/feedback/config.ts";
import { feedbackForm, ISSUE_FORMS } from "../../site/feedback/form.ts";
import { renderInbox } from "../../site/feedback/inbox-page.ts";
import { UNLISTED_PATHS } from "../../site/seo/config.ts";
import { withHead } from "../../site/seo/head.ts";
import { page } from "../../site/ui/components/frame.ts";

const KEY = "FEEDBACK_ADMIN_TOKEN";
const TOKEN = "a-long-inbox-token-for-tests";
const saved = process.env[KEY];
afterEach(() => {
  if (saved === undefined) delete process.env[KEY];
  else process.env[KEY] = saved;
});

const plain = () => page({ title: "T", description: "D", body: "<h1>T</h1>" });

/** No inline script, style or event handler: what the production CSP would block. */
function cspClean(html: string): void {
  expect(html).not.toMatch(/\sstyle=/);
  expect(html).not.toMatch(/<script(?![^>]*\bsrc=)[^>]*>/);
  expect(html).not.toMatch(/\son[a-z]+=/);
  expect(html).not.toMatch(/javascript:/);
}

describe("the off switch", () => {
  it("is on only with an inbox token of 16 characters or more", () => {
    expect(feedbackEnabled({})).toBe(false);
    expect(feedbackEnabled({ [KEY]: "   " })).toBe(false);
    expect(feedbackEnabled({ [KEY]: "fifteen-chars-x" })).toBe(false);
    expect(feedbackEnabled({ [KEY]: TOKEN })).toBe(true);
    expect(feedbackForm({})).toBe("");
  });

  it("leaves the form out of every page built without a token", () => {
    delete process.env[KEY];
    const html = plain();
    expect(html).not.toContain('class="fb');
    expect(html).not.toContain("foot-grid--fb");
    expect(html).not.toContain("data-feedback");
  });
});

describe("with a token", () => {
  it("puts a labelled, described form in the footer, CSP-clean", () => {
    process.env[KEY] = TOKEN;
    const html = plain();
    const foot = html.slice(html.indexOf('<footer class="site-foot">'), html.indexOf("</footer>"));
    expect(foot).toContain('<div class="wrap foot-grid foot-grid--fb">');
    expect(foot).toContain('<section class="fb js-only" aria-labelledby="fb-h">');
    expect(foot).toContain('<h2 class="fb-h" id="fb-h">Send feedback</h2>');
    expect(foot).toContain('<form class="fb-form" data-feedback="/api/feedback" novalidate>');
    // Each field has a label; the textarea's description and the status line exist.
    expect(foot).toMatch(/<label for="fb-msg">[^<]+<\/label>/);
    expect(foot).toContain(
      `<textarea id="fb-msg" name="message" rows="3" maxlength="${MESSAGE_MAX}" required aria-describedby="fb-left fb-note">`,
    );
    expect(foot).toContain('id="fb-left"');
    expect(foot).toContain('id="fb-note"');
    expect(foot).toMatch(
      /<label class="sr" for="fb-email">Email for a reply \(optional\)<\/label>/,
    );
    expect(foot).toContain('type="email" autocomplete="email"');
    expect(foot).toContain('<p class="fb-status" role="status"></p>');
    // The honeypot: out of sight, out of the tab order, out of the accessibility tree.
    expect(foot).toMatch(
      /<p class="fb-hp" aria-hidden="true"><label>Leave this empty <input name="website" tabindex="-1" autocomplete="off"><\/label><\/p>/,
    );
    // What is kept and for how long, and the public alternative.
    expect(foot).toContain("for 180 days, then delete them");
    expect(foot).toContain("we don’t keep your IP address");
    expect(foot).toContain("Please don’t include personal information.");
    expect(foot).toContain(`href="${ISSUE_FORMS.wrongNumber}"`);
    expect(foot).toContain(`href="${ISSUE_FORMS.bug}"`);
    expect(ISSUE_FORMS.wrongNumber).toMatch(/\/issues\/new\?template=wrong-number\.yml$/);
    cspClean(html);
    // Each id once.
    const ids = [...html.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("can be left off a page, and is never on the inbox", () => {
    process.env[KEY] = TOKEN;
    expect(page({ title: "T", description: "D", body: "", feedback: false })).not.toContain(
      "data-feedback",
    );
    expect(renderInbox()).not.toContain("data-feedback");
  });
});

describe("the inbox page", () => {
  it("is unlisted, noindex, and linked from no page", () => {
    expect(UNLISTED_PATHS.has("inbox")).toBe(true);
    const html = withHead({
      path: "inbox",
      html: renderInbox(),
      image: "/og/inbox.png",
      imageAlt: "Feedback inbox",
    });
    expect(html).toContain('<meta name="robots" content="noindex, nofollow">');
    process.env[KEY] = TOKEN;
    expect(plain()).not.toContain('href="/inbox');
  });

  it("asks for the token in a labelled password field, with its script as a file", () => {
    const html = renderInbox();
    expect(html).toContain('<label for="inbox-token">Inbox token</label>');
    expect(html).toContain('<input id="inbox-token" name="token" type="password"');
    expect(html).toContain('<p class="fb-status" id="inbox-status" role="status"></p>');
    expect(html).toContain('<script src="/inbox.js" defer></script>');
    expect(html).toContain('<link rel="stylesheet" href="/inbox.css">');
    cspClean(html);
  });

  it("keeps the token in memory only, and draws messages as text", () => {
    const src = readFileSync(
      new URL("../../site/feedback/inbox-client.ts", import.meta.url),
      "utf8",
    );
    // Comments may name what the script doesn't use; the code may not.
    const code = src.replace(/\/\/.*$/gm, "");
    for (const banned of [
      "localStorage",
      "sessionStorage",
      "document.cookie",
      "innerHTML",
      "history.",
    ])
      expect(code).not.toContain(banned);
  });
});
