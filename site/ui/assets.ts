// The design system's two shipped files. The build writes uiCss() to /ui.css and uiJs() to /ui.js
// (see UI_CSS_PATH and UI_JS_PATH in components/frame.ts). One stylesheet and one script per page.
import { readFileSync } from "node:fs";
import { transformSync } from "esbuild";
import { fontFaces } from "./fonts.ts";

const read = (name: string): string => readFileSync(new URL(name, import.meta.url), "utf8");

/** Font faces, tokens, then components, the frame and page layout, as one stylesheet. */
export function uiCss(): string {
  return `${fontFaces()}\n${read("./tokens.css")}\n${read("./components.css")}\n${read("./frame.css")}\n${read("./kit.css")}\n${read("./pages.css")}`;
}

/** interactions.ts, with types removed and minified. */
export function uiJs(): string {
  return transformSync(read("./interactions.ts"), {
    loader: "ts",
    minify: true,
    target: "es2022",
    format: "iife",
  }).code;
}
