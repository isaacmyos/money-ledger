// What a reader sends and what is kept. The request is checked with zod; then two checks zod's
// shapes can't say: the honeypot (a field people never see, so a filled one means a bot) and
// links-only spam (a message that is little more than links).
import { z } from "zod";
import { MESSAGE_MAX, MESSAGE_MIN } from "./config.ts";

// Control characters other than tab and newline: never part of a message someone typed.
// eslint-disable-next-line no-control-regex
const CONTROL = /[\u0000-\u0008\u000b-\u001f\u007f]/g;

// A cap before cleaning too (twice the limit), so a huge body is refused before it's scanned.
const text = (max: number, tooLong: string) =>
  z
    .string()
    .max(max * 2, tooLong)
    .transform((s) => s.replace(CONTROL, "").trim());

const TOO_LONG = `Please keep it under ${MESSAGE_MAX.toLocaleString("en-US")} characters.`;
const BAD_EMAIL = "That email address doesn't look right.";

/** The form's fields. Lengths are checked after control characters and edges are removed. */
export const feedbackInput = z.object({
  message: text(MESSAGE_MAX, TOO_LONG).pipe(
    z
      .string()
      .min(MESSAGE_MIN, `Please write at least ${MESSAGE_MIN} characters.`)
      .max(MESSAGE_MAX, TOO_LONG),
  ),
  // The page the reader was on: a path on this site, never another address.
  page: z
    .string()
    .max(200, "The page's address is too long.")
    .regex(/^\/(?!\/)[^\s\\]*$/, "The page must be a path on this site."),
  email: text(254, BAD_EMAIL)
    .pipe(z.union([z.literal(""), z.email(BAD_EMAIL).max(254, BAD_EMAIL)], { error: BAD_EMAIL }))
    .optional(),
  // The honeypot: hidden from people (CSS and aria-hidden), so only a bot fills it in.
  website: z.string().max(500).optional(),
});
export type FeedbackInput = z.infer<typeof feedbackInput>;

/** A message as stored: no address, no IP, nothing about the sender but the email they gave. */
export const storedMessage = z.object({
  id: z.string(),
  at: z.string(),
  page: z.string(),
  message: z.string(),
  email: z.string().optional(),
  read: z.boolean(),
});
export type StoredMessage = z.infer<typeof storedMessage>;

const LINK = /\b(?:https?:\/\/|www\.)\S+/gi;
/** Most links one message may carry. */
const MAX_LINKS = 3;

/**
 * Whether a message is mostly links: more than MAX_LINKS, or fewer than MESSAGE_MIN letters once
 * the links are taken out. A reader pointing at a source writes words around the link.
 */
export function linksOnly(message: string): boolean {
  const links = message.match(LINK)?.length ?? 0;
  if (links === 0) return false;
  if (links > MAX_LINKS) return true;
  const letters = message.replace(LINK, "").match(/\p{L}/gu)?.length ?? 0;
  return letters < MESSAGE_MIN;
}

/** The first problem with a request, in words for the reader, or the checked fields. */
export function readInput(
  body: unknown,
): { ok: true; input: FeedbackInput } | { ok: false; error: string } {
  const r = feedbackInput.safeParse(body);
  if (!r.success) {
    const issue = r.error.issues[0];
    const field = String(issue?.path[0] ?? "");
    // Every check above has its own words; zod's own (a wrong type, a missing field) aren't
    // for readers.
    const words =
      issue !== undefined &&
      issue.code !== "invalid_type" &&
      ["message", "email", "page"].includes(field)
        ? issue.message
        : "Bad request.";
    return { ok: false, error: words };
  }
  return { ok: true, input: r.data };
}
