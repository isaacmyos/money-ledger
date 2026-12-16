// The text Ask AI's site_methods lookup reads (methods.ts), taken at build time from the How we
// count page as the site renders it, and from the glossary. Read from the page rather than
// restated, so the answers and the page can't drift apart, and a new section is picked up as soon
// as the page has it.
import type { SiteData } from "../pages/data.ts";
import { renderInfoPages } from "../pages/info.ts";
import { GLOSSARY } from "../pages/labels.ts";
import type { MethodsGuide, MethodsSection } from "./methods.ts";

const ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
  ndash: "–",
  mdash: "—",
  rarr: "→",
};

function decode(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, e: string) => {
    if (e.startsWith("#x") || e.startsWith("#X"))
      return String.fromCodePoint(Number.parseInt(e.slice(2), 16));
    if (e.startsWith("#")) return String.fromCodePoint(Number(e.slice(1)));
    return ENTITIES[e.toLowerCase()] ?? whole;
  });
}

/** A section's HTML as plain text: paragraphs and list items on their own lines, table rows as "a: b; c". */
export function htmlText(html: string): string {
  return decode(
    html
      .replace(/<caption[\s\S]*?<\/caption>/g, "")
      .replace(/<thead[\s\S]*?<\/thead>/g, "")
      .replace(/<span class="sr">[\s\S]*?<\/span>/g, "")
      .replace(/<\/t[hd]>\s*<t[hd][^>]*>/g, ": ")
      .replace(/<li[^>]*>/g, "\n- ")
      .replace(/<\/(p|tr|ul|ol|summary|li)>|<br\s*\/?>/g, "\n")
      .replace(/<[^>]+>/g, ""),
  )
    .replace(/[\u00a0\u202f]/g, " ")
    .split("\n")
    .map((l) => l.replace(/\s+/g, " ").trim())
    .filter((l) => l !== "")
    .join("\n");
}

/** How we count's sections, from the rendered page: one per <h2 id> in its body. */
export function methodsSections(html: string): MethodsSection[] {
  const start = html.indexOf('<div class="ref-body">');
  const end = html.indexOf("</main>");
  if (start < 0 || end < 0) throw new Error("How we count has no ref-body to read for Ask AI");
  const body = html.slice(start, end);
  const out: MethodsSection[] = [];
  const heads = [...body.matchAll(/<h2 id="([^"]+)">([\s\S]*?)<\/h2>/g)];
  heads.forEach((h, i) => {
    const id = h[1] ?? "";
    const from = (h.index ?? 0) + h[0].length;
    const to = heads[i + 1]?.index ?? body.length;
    const text = htmlText(body.slice(from, to));
    if (id === "brief-title" || text === "") return;
    const title = htmlText((h[2] ?? "").replace(/<a class="ref-anchor"[\s\S]*?<\/a>/g, ""));
    out.push({ href: `/methods/#${id}`, title, text });
  });
  return out;
}

/** Everything site_methods searches: How we count, then the glossary. */
export function methodsGuide(data: SiteData): MethodsGuide {
  const methods = renderInfoPages(data).find((p) => p.path === "methods");
  if (methods === undefined) throw new Error("No How we count page to read for Ask AI");
  const glossary = Object.entries(GLOSSARY).map(([id, g]) => ({
    href: `/glossary/#${id}`,
    title: g.term.charAt(0).toUpperCase() + g.term.slice(1),
    text: g.definition,
  }));
  return { sections: [...methodsSections(methods.html), ...glossary] };
}
