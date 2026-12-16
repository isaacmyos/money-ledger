// Every HTML page a build wrote, checked for the shared page shell (site/ui/components/frame.ts):
// the same header with the "Main" nav landmark and the sections' menu, the same footer, the skip
// link and <main>, and Ask AI's button, drawer and files exactly when the build has Ask on. Reads
// the files as written, so a page drawn without the frame, or a frame that varies by page type,
// fails here. Used by shell.spec.ts (the main e2e build, no key) and ask.spec.ts (a build with one).
import { readdir, readFile } from "node:fs/promises";
import { join, relative } from "node:path";

const ASK_IDS = ["ask-ai", "ask-ai-title", "ask-q", "ask-try"];
const SECTIONS = ["/places/", "/compare/", "/federal/", "/transparency/", "/about/"];

async function htmlFiles(dir: string): Promise<string[]> {
  const out: string[] = [];
  for (const e of await readdir(dir, { withFileTypes: true })) {
    // dist/_ask holds the function's data, not pages.
    if (e.isDirectory() && e.name !== "_ask") out.push(...(await htmlFiles(join(dir, e.name))));
    else if (e.isFile() && e.name.endsWith(".html")) out.push(join(dir, e.name));
  }
  return out;
}

const between = (html: string, from: string, to: string): string => {
  const a = html.indexOf(from);
  const b = a < 0 ? -1 : html.indexOf(to, a);
  return a < 0 || b < 0 ? "" : html.slice(a, b + to.length);
};

/** What one page gets wrong, if anything. */
function problems(html: string, ask: boolean): string[] {
  const out: string[] = [];
  const header = between(html, '<header class="top">', "</header>");
  if (header === "") return ['no <header class="top">'];
  const main = between(header, '<nav class="site-nav" aria-label="Main">', "</nav>");
  if (main === "") out.push("no Main nav landmark");
  const hrefs = [...main.matchAll(/<a href="([^"]+)"/g)].map((m) => m[1]);
  if (hrefs.join() !== SECTIONS.join()) out.push(`Main nav links ${hrefs.join(", ")}`);
  const menu = between(header, '<details class="menu">', "</details>");
  if (menu === "") out.push("no sections menu");
  const current = (s: string) => [...s.matchAll(/aria-current="page">([^<]+)</g)].map((m) => m[1]);
  if (current(main).length > 1) out.push("more than one current section");
  if (current(menu).join() !== current(main).join()) out.push("menu and nav disagree on current");
  if (!html.includes('<a class="skip" href="#main">')) out.push("no skip link");
  if (!/<main id="main" class="wrap main[^"]*" tabindex="-1">/.test(html)) out.push("no <main>");
  if (!html.includes('<footer class="site-foot">')) out.push("no site footer");
  if (!html.includes('<nav class="foot-nav" aria-label="Footer">')) out.push("no footer nav");
  const button = header.includes(
    'class="ibtn ask-open js-only" href="#ask-ai" data-drawer="ask-ai"',
  );
  const parts = {
    button,
    // Each of the drawer's ids once: an id the page also uses would break the drawer (How we
    // count has /methods/#ask, which is why the drawer isn't "ask").
    drawer:
      html.includes('<dialog class="drawer" id="ask-ai"') &&
      ASK_IDS.every((id) => html.split(`id="${id}"`).length === 2),
    script: html.includes('<script src="/ask.js" defer></script>'),
    style: html.includes('<link rel="stylesheet" href="/ask.css">'),
  };
  for (const [part, has] of Object.entries(parts))
    if (has !== ask) out.push(ask ? `no Ask ${part}` : `Ask ${part} without a key`);
  return out;
}

/** The header with what may differ by page taken out: the current section and the Ask button. */
const headerShape = (html: string): string =>
  between(html, '<header class="top">', "</header>")
    .replace(/ aria-current="page"/g, "")
    .replace(/<a class="ibtn ask-open[\s\S]*?<\/a>\n/, "");

export interface ShellReport {
  pages: number;
  /** "path: problem", one per problem. */
  problems: string[];
  /** Distinct header shapes across every page: one means the same header everywhere. */
  headers: number;
  footers: number;
}

export async function checkShell(dist: string, ask: boolean): Promise<ShellReport> {
  const files = await htmlFiles(dist);
  const out: string[] = [];
  const headers = new Set<string>();
  const footers = new Set<string>();
  // A few at a time: some pages are over a megabyte.
  for (let i = 0; i < files.length; i += 32) {
    const batch = files.slice(i, i + 32);
    const pages = await Promise.all(batch.map((f) => readFile(f, "utf8")));
    pages.forEach((html, j) => {
      const path = relative(dist, batch[j] ?? "");
      for (const p of problems(html, ask)) out.push(`${path}: ${p}`);
      headers.add(headerShape(html));
      footers.add(between(html, '<nav class="foot-nav"', "</nav>"));
    });
  }
  return { pages: files.length, problems: out, headers: headers.size, footers: footers.size };
}
