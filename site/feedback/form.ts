// The footer's "Send feedback" form, on every page the frame draws when the build has an inbox
// token (config.ts). It needs JavaScript to send (form-client.ts, in ui.js), so without it the
// form stays hidden and the footer's "Report a problem" link is the way to write in. The note
// under it says what is kept and for how long, and points to the public GitHub issue forms.
import { REPO_URL } from "../repo.ts";
import { FEEDBACK_API, feedbackEnabled, KEEP_DAYS, MESSAGE_MAX } from "./config.ts";

type Env = Record<string, string | undefined>;

/** The repository's issue forms (.github/ISSUE_TEMPLATE), the public way to report. */
export const ISSUE_FORMS = {
  wrongNumber: `${REPO_URL}/issues/new?template=wrong-number.yml`,
  bug: `${REPO_URL}/issues/new?template=bug.yml`,
} as const;

const max = MESSAGE_MAX.toLocaleString("en-US");

/** Trusted HTML for the footer, or "" when this build has no inbox token. */
export function feedbackForm(env: Env = process.env): string {
  if (!feedbackEnabled(env)) return "";
  return `<section class="fb js-only" aria-labelledby="fb-h">
<h2 class="fb-h" id="fb-h">Send feedback</h2>
<form class="fb-form" data-feedback="${FEEDBACK_API}" novalidate>
<div class="fb-top"><label for="fb-msg">A wrong number, a broken page, a missing explanation</label><span class="fb-count" id="fb-count" aria-hidden="true">0 / ${max}</span></div>
<textarea id="fb-msg" name="message" rows="3" maxlength="${MESSAGE_MAX}" required aria-describedby="fb-left fb-note"></textarea>
<span class="sr" id="fb-left">Up to ${max} characters.</span>
<div class="fb-row"><label class="sr" for="fb-email">Email for a reply (optional)</label><input id="fb-email" name="email" type="email" autocomplete="email" maxlength="254" placeholder="Email for a reply (optional)" aria-describedby="fb-note"><button class="fb-send" type="submit">Send</button></div>
<p class="fb-hp" aria-hidden="true"><label>Leave this empty <input name="website" tabindex="-1" autocomplete="off"></label></p>
<p class="fb-status" role="status"></p>
<p class="fb-note" id="fb-note">We keep your message, the page’s address and any email you give for ${KEEP_DAYS} days, then delete them; we don’t keep your IP address. Only the site’s editor reads them. Please don’t include personal information. To report in public instead: <a href="${ISSUE_FORMS.wrongNumber}">a number looks wrong</a> or <a href="${ISSUE_FORMS.bug}">something is broken</a> (GitHub).</p>
</form>
</section>`;
}
