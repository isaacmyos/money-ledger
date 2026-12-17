// The design system's two shipped files. The build writes uiCss() to /ui.css and uiJs() to /ui.js
// (see UI_CSS_PATH and UI_JS_PATH in components/frame.ts). One stylesheet and one script per page.
//
// ui.css is every page's, and stays under UI_CSS_BUDGET minified. Rules only a few pages use are
// kept out of it, in parts: extra.css (the US map, the place finder, area cards, the budget
// timeline), compare.css (the compare page) and payroll.css (the payroll layer of Workforce) are
// second stylesheets the frame links where a page
// needs them (PART_SHEETS in components/frame.ts); go-deeper.css joins the transparency and
// findings pages' own stylesheets, and styleguide.css the style guide's, which has every part.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { buildSync } from "esbuild";
import { fontFaces } from "./fonts.ts";

const read = (name: string): string => readFileSync(new URL(name, import.meta.url), "utf8");

/** Font faces, tokens, then components, the frame and page layout, as one stylesheet. */
export function uiCss(): string {
  return `${fontFaces()}\n${read("./tokens.css")}\n${read("./components.css")}\n${read("./frame.css")}\n${read("./kit.css")}\n${read("./pages.css")}`;
}

/** Bytes the minified ui.css may weigh: 60 KB, counted as the reviews count (1 KB = 1,000). */
export const UI_CSS_BUDGET = 60_000;

export type CssPart =
  "compare" | "extra" | "go-deeper" | "inbox" | "local" | "payees" | "payroll" | "styleguide";

/** A part some pages add after ui.css. */
export function cssPart(name: CssPart): string {
  return read(`./${name}.css`);
}

/** The style guide's stylesheet: ui.css and every part, since it shows every component. */
export function styleguideCss(): string {
  return [
    uiCss(),
    ...(
      [
        "extra",
        "compare",
        "go-deeper",
        "payroll",
        "payees",
        "local",
        "inbox",
        "styleguide",
      ] as const
    ).map(cssPart),
  ].join("\n");
}

/** interactions.ts with the helpers it imports, types removed and minified, as one file. */
export function uiJs(): string {
  const out = buildSync({
    entryPoints: [fileURLToPath(new URL("./interactions.ts", import.meta.url))],
    bundle: true,
    write: false,
    minify: true,
    target: "es2022",
    format: "iife",
    logLevel: "silent",
  });
  return out.outputFiles[0]?.text ?? "";
}
