// The footer's feedback form in the browser (form.ts draws it), bundled into ui.js. It counts
// characters as the reader types, says when the limit is near through the form's status line (a
// polite live region, so screen readers hear it without losing their place), checks the fields,
// and posts JSON to /api/feedback. While a message is on its way the button is marked busy with
// aria-disabled, not disabled, so keyboard focus stays on it.
import { MESSAGE_MAX, MESSAGE_MIN } from "./config.ts";

const fmt = (n: number): string => n.toLocaleString("en-US");
/** Characters left at which the reader is told how many remain. */
const NEAR = 100;

export function initFeedback(form: HTMLFormElement): void {
  const msg = form.querySelector<HTMLTextAreaElement>("textarea[name=message]");
  const email = form.querySelector<HTMLInputElement>("input[name=email]");
  const trap = form.querySelector<HTMLInputElement>("input[name=website]");
  const count = form.querySelector<HTMLElement>(".fb-count");
  const status = form.querySelector<HTMLElement>(".fb-status");
  const send = form.querySelector<HTMLButtonElement>("button[type=submit]");
  const url = form.dataset.feedback;
  if (!msg || !email || !count || !status || !send || url === undefined) return;

  const say = (text: string, bad = false): void => {
    status.textContent = text;
    status.classList.toggle("is-bad", bad);
  };
  // The last threshold announced (NEAR, then 0), so each is said once on the way down.
  let told = Infinity;
  const update = (): void => {
    const left = MESSAGE_MAX - msg.value.length;
    count.textContent = `${fmt(msg.value.length)} / ${fmt(MESSAGE_MAX)}`;
    count.classList.toggle("is-near", left <= NEAR);
    const mark = left <= 0 ? 0 : left <= NEAR ? NEAR : Infinity;
    if (mark < told)
      say(left <= 0 ? "That’s the most this form takes." : `${fmt(left)} characters left.`);
    told = mark;
  };
  msg.addEventListener("input", update);

  const invalid = (field: HTMLElement, text: string): void => {
    field.setAttribute("aria-invalid", "true");
    say(text, true);
    field.focus();
  };
  let sending = false;
  const submit = async (e: SubmitEvent): Promise<void> => {
    e.preventDefault();
    if (sending) return;
    msg.removeAttribute("aria-invalid");
    email.removeAttribute("aria-invalid");
    const text = msg.value.trim();
    if (text.length < MESSAGE_MIN)
      return invalid(msg, `Please write at least ${MESSAGE_MIN} characters.`);
    if (!email.checkValidity()) return invalid(email, "That email address doesn’t look right.");
    sending = true;
    send.setAttribute("aria-disabled", "true");
    say("Sending…");
    try {
      const r = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          message: text,
          email: email.value.trim(),
          page: location.pathname.slice(0, 200),
          website: trap?.value ?? "",
        }),
      });
      // Not parsed with a schema (zod would not fit a page's 50 KB of JavaScript): the one field
      // read is checked where it is used.
      const d = (await r.json().catch(() => ({}))) as { error?: unknown };
      if (!r.ok) {
        say(
          typeof d.error === "string" ? d.error : "Something went wrong. Please try again.",
          true,
        );
        return;
      }
      form.reset();
      update();
      say("Thank you. Your message was sent.");
    } catch {
      say("It couldn’t be sent. Check your connection and try again.", true);
    } finally {
      sending = false;
      send.removeAttribute("aria-disabled");
    }
  };
  form.addEventListener("submit", (e) => void submit(e));
}
