// /inbox/: the owner's feedback inbox. Built on every build, never listed (UNLISTED_PATHS keeps it
// out of the sitemap and gives it noindex) and linked from no page. The owner pastes the inbox
// token; inbox-client.ts keeps it in a variable only (never localStorage or sessionStorage), so
// closing or reloading the tab forgets it. No inline script or style: the strict CSP applies.
import { page } from "../ui/components/frame.ts";
import { INBOX_JS_PATH, KEEP_DAYS } from "./config.ts";

export function renderInbox(): string {
  const body = `<div class="inbox" data-inbox>
<h1>Feedback inbox</h1>
<p class="inbox-lede">Messages sent with the feedback form in the footer, newest first. Each is deleted ${KEEP_DAYS} days after it was sent. Paste the inbox token (the FEEDBACK_ADMIN_TOKEN setting) to read them; this tab keeps it in memory only, so reloading forgets it.</p>
<noscript><p>The inbox needs JavaScript.</p></noscript>
<form class="inbox-login js-only" id="inbox-login" autocomplete="off">
<label for="inbox-token">Inbox token</label>
<div class="fb-row"><input id="inbox-token" name="token" type="password" autocomplete="off" spellcheck="false" required><button class="fb-send" type="submit">Open</button></div>
</form>
<p class="fb-status" id="inbox-status" role="status"></p>
<section class="inbox-box" id="inbox-box" aria-labelledby="inbox-count" hidden>
<div class="inbox-bar"><h2 class="fb-h" id="inbox-count">Messages</h2><button class="fb-btn" type="button" id="inbox-reload">Refresh</button><button class="fb-btn" type="button" id="inbox-lock">Lock</button></div>
<ol class="inbox-list" id="inbox-list"></ol>
</section>
</div>
<script src="${INBOX_JS_PATH}" defer></script>`;
  return page({
    title: "Feedback inbox",
    description: "The editor's inbox for the site's feedback form.",
    body,
    feedback: false,
  });
}
