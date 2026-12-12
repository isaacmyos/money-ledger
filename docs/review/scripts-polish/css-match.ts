// Polish pass: which of ui.css's selectors match nothing on a broad sample of built pages, with
// and without JavaScript. Dynamic states (:hover, :focus, :checked, [open], :popover-open...) are
// stripped first, so a rule for a state counts as used when its element exists.
// Usage: npx tsx docs/review/scripts-polish/css-match.ts <baseURL> <distDir> > unused.txt
import { readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { chromium } from "playwright";

const BASE = process.argv[2] ?? "http://localhost:4173";
const DIST = process.argv[3] ?? "dist";

function pages(dir: string): string[] {
  const out: string[] = [];
  for (const n of readdirSync(dir)) {
    const p = join(dir, n);
    if (statSync(p).isDirectory()) out.push(...pages(p));
    else if (n === "index.html") out.push(`/${relative(DIST, dir)}/`.replace(/^\/\/$/, "/"));
  }
  return out;
}

// Every page type: the tabs of a few places of each kind, and every national page.
const all = pages(DIST).map((p) => (p === "/./" ? "/" : p));
const pick = all.filter(
  (p) =>
    /^\/(mn|ca|ny|tx|dc|wy|vt|az)\//.test(p) ||
    /^\/(mn\/minneapolis|il\/chicago|ny\/new-york-city|ak\/anchorage|tx\/houston)\//.test(p) ||
    !/^\/[a-z]{2}\//.test(p),
);

const DYNAMIC =
  /:(hover|focus|focus-visible|focus-within|active|checked|popover-open|visited|target|disabled|placeholder-shown|first-child|last-child|empty|open)\b(\([^)]*\))?|::?(before|after|backdrop|placeholder|marker|-webkit-[a-z-]+|selection|first-letter|first-line)|\[open\]|\[aria-pressed="(true|false)"\]|\[aria-expanded="(true|false)"\]|\[hidden\]/g;

async function main(): Promise<void> {
  const browser = await chromium.launch({ executablePath: "/usr/bin/google-chrome" });
  const used = new Set<string>();
  let selectors: string[] = [];
  for (const js of [true, false]) {
    const ctx = await browser.newContext({ javaScriptEnabled: js });
    const page = await ctx.newPage();
    for (const p of pick) {
      await page.goto(BASE + p, { waitUntil: "load" });
      // Passed as text: the bundler's helpers don't exist in the page.
      const r = (await page.evaluate(`(() => {
        const re = new RegExp(${JSON.stringify(DYNAMIC.source)}, "g");
        const sels = [];
        const walk = (rules) => {
          for (const rule of Array.from(rules)) {
            if (rule instanceof CSSStyleRule) sels.push(...rule.selectorText.split(/,(?![^(]*\\))/));
            else if ("cssRules" in rule) walk(rule.cssRules);
          }
        };
        for (const sheet of Array.from(document.styleSheets))
          if ((sheet.href || "").endsWith("/ui.css")) walk(sheet.cssRules);
        const hits = [];
        for (const s of sels) {
          const t = s.trim();
          let q = t.replace(re, "").replace(/\\s+>\\s*$/, "").trim() || "*";
          q = q.replace(/:not\\(\\s*\\)/g, "");
          try {
            if (document.querySelector(q) !== null) hits.push(t);
          } catch (e) {
            hits.push(t);
          }
        }
        return { sels: sels.map((s) => s.trim()), hits };
      })()`)) as { sels: string[]; hits: string[] };
      if (r.sels.length > 0) selectors = r.sels;
      for (const h of r.hits) used.add(h);
    }
    await ctx.close();
  }
  await browser.close();
  const unused = [...new Set(selectors)].filter((s) => !used.has(s));
  console.log(unused.join("\n"));
  console.error(`${pick.length} pages, ${selectors.length} selectors, ${unused.length} never match`);
}
main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
