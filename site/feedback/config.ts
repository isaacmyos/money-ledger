// The feedback form's settings, shared by the footer form (form.ts, form-client.ts), the two
// functions (handler.ts, admin.ts) and the inbox page. No imports and nothing read at load time,
// so the browser bundle can include it.
//
// The off switch, like Ask AI's: the build and the functions read FEEDBACK_ADMIN_TOKEN, the
// owner's inbox token. Without it (or with one shorter than MIN_TOKEN), no page shows the form
// and both functions answer 503, so no page offers something nobody can read.

type Env = Record<string, string | undefined>;

/** Longest message, in characters (the textarea's maxlength counts the same way). */
export const MESSAGE_MAX = 2000;
/** Shortest message: a few words, so a stray click doesn't send an empty note. */
export const MESSAGE_MIN = 10;
/** Days a message is kept before Upstash deletes it. */
export const KEEP_DAYS = 180;
/** Most messages kept; past this, the oldest are deleted first. */
export const MAX_MESSAGES = 500;
/** Shortest inbox token the switch accepts: a short one could be guessed. */
export const MIN_TOKEN = 16;

export const FEEDBACK_API = "/api/feedback";
export const FEEDBACK_ADMIN_API = "/api/feedback-admin";
export const INBOX_PATH = "inbox";
export const INBOX_JS_PATH = "/inbox.js";

/** The owner's inbox token, or "" when it isn't set or is too short to use. */
export function adminToken(env: Env): string {
  const t = (env["FEEDBACK_ADMIN_TOKEN"] ?? "").trim();
  return t.length >= MIN_TOKEN ? t : "";
}

/** Whether this build shows the form, and the functions take messages. */
export function feedbackEnabled(env: Env = process.env): boolean {
  return adminToken(env) !== "";
}
