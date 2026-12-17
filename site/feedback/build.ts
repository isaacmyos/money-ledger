// The feedback form's part of the build: the two functions bundled into dist/_feedback/ (which
// api/feedback.js and api/feedback-admin.js re-export, as api/ask.js does Ask AI's) and the
// inbox page's script, /inbox.js. Written whether or not this build shows the form: the
// functions answer 503 by themselves without the inbox token.
import { join } from "node:path";
import { build as bundle } from "esbuild";
import { INBOX_JS_PATH } from "./config.ts";

const HERE = import.meta.dirname;
export const FEEDBACK_DIR = "_feedback";

export async function writeFeedback(dist: string): Promise<void> {
  const node = (entry: string, out: string) =>
    bundle({
      entryPoints: [join(HERE, entry)],
      outfile: join(dist, FEEDBACK_DIR, out),
      bundle: true,
      platform: "node",
      format: "esm",
      target: "node22",
      logLevel: "silent",
    });
  await Promise.all([
    node("handler.ts", "feedback.mjs"),
    node("admin.ts", "admin.mjs"),
    bundle({
      entryPoints: [join(HERE, "inbox-client.ts")],
      outfile: join(dist, INBOX_JS_PATH.slice(1)),
      bundle: true,
      minify: true,
      format: "iife",
      target: "es2022",
      logLevel: "silent",
    }),
  ]);
}
