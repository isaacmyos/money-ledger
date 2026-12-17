// Ask AI's lookup for how the site counts: the sections of How we count (/methods/) and the
// glossary, as plain text, so a question like "how do you count Medicaid?" is answered from the
// site's own words rather than the model's memory. The build writes the text to
// dist/_ask/methods.json (methods-text.ts); this file only reads and searches it, so the
// function's bundle doesn't carry the page templates. Like every tool, it returns `summary`
// sentences and `sources` (answer.ts), so the number check and the links work the same way.
import { z } from "zod";
import type { AskLink } from "./facts.ts";
import type { ToolDef, ToolOutput } from "./tools/define.ts";

export const methodsGuideSchema = z.object({
  sections: z.array(
    z.object({
      /** The page and anchor: "/methods/#basis", "/glossary/#general-spending". */
      href: z.string(),
      title: z.string(),
      text: z.string(),
    }),
  ),
});
export type MethodsGuide = z.infer<typeof methodsGuideSchema>;
export type MethodsSection = MethodsGuide["sections"][number];

export const METHODS_FILE = "methods.json";
export const METHODS_TOOL_NAME = "site_methods";
const MAX_SECTIONS = 3;
const MAX_CHARS = 5000;

export const METHODS_TOOL: ToolDef = {
  name: METHODS_TOOL_NAME,
  description:
    "The site's own explanation of how it counts: its sources, what totals include, state government versus state and local, categories (which Census items go where, such as Medicaid in public welfare), missing data, Census estimates, per resident and inflation, fiscal years, revisions, federal money, checkbooks, budgets, workforce, why data is missing and how figures are checked, plus the glossary's definitions. Use for any question about how the site counts, defines, sources or checks something, or what a term means.",
  input_schema: {
    type: "object",
    properties: {
      topic: {
        type: "string",
        description:
          'The words to look up: "Medicaid", "per resident", "fiscal year", "Census estimates".',
      },
    },
    required: ["topic"],
  },
};

const STOP = new Set(
  "a an and are as at be by do does for from how i in is it of on or the this to we what when where which who why with you your site count counted counts".split(
    " ",
  ),
);

/** One word without its plural: "taxes" to "tax", "categories" to "category", "years" to "year". */
function singular(w: string): string {
  if (w.length <= 3) return w;
  if (w.endsWith("ies")) return `${w.slice(0, -3)}y`;
  if (/(s|x|z|ch|sh)es$/.test(w)) return w.slice(0, -2);
  if (w.endsWith("s") && !/(ss|us|is)$/.test(w)) return w.slice(0, -1);
  return w;
}

/** Lowercase words without their plurals, so "taxes" finds "tax" and "estimates" "estimate". */
export function words(text: string): string[] {
  return (text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [])
    .filter((w) => w.length > 1 && !STOP.has(w))
    .map(singular);
}

function score(section: MethodsSection, query: readonly string[]): number {
  const title = new Set(words(section.title));
  const body = words(section.text);
  let total = 0;
  for (const q of new Set(query)) {
    if (title.has(q)) total += 5;
    total += Math.min(body.filter((w) => w === q).length, 4);
  }
  return total;
}

/** The sections that best match the topic, best first; none when no word matches. */
export function findSections(guide: MethodsGuide, topic: string): MethodsSection[] {
  const query = words(topic);
  if (query.length === 0) return [];
  return guide.sections
    .map((s, i) => ({ s, i, n: score(s, query) }))
    .filter((x) => x.n > 0)
    .sort((a, b) => b.n - a.n || a.i - b.i)
    .slice(0, MAX_SECTIONS)
    .map((x) => x.s);
}

const label = (s: MethodsSection): string =>
  s.href.startsWith("/glossary/") ? `Glossary: ${s.title}` : `How we count: ${s.title}`;

/** The tool: the matching sections' text, with links to them. */
export function siteMethods(guide: MethodsGuide, input: Record<string, unknown>): ToolOutput {
  const topic = typeof input["topic"] === "string" ? input["topic"].slice(0, 120) : "";
  const found = findSections(guide, topic);
  const titles = guide.sections.filter((s) => s.href.startsWith("/methods/")).map((s) => s.title);
  if (found.length === 0)
    return {
      summary: [`How we count has sections on: ${titles.join("; ")}.`],
      sources: [{ label: "How we count", href: "/methods/" }],
      note: `Nothing on "${topic}" matched. Try one of these sections' words.`,
    };
  let room = MAX_CHARS;
  const sections = found.map((s) => {
    const text = s.text.length > room ? `${s.text.slice(0, Math.max(room, 200))} …` : s.text;
    room = Math.max(0, room - text.length);
    return { title: s.title, href: s.href, text };
  });
  const sources: AskLink[] = found.map((s) => ({ label: label(s), href: s.href }));
  return {
    summary: sections.map((s) => `${s.title}: ${s.text}`),
    sources,
    sections,
  };
}

export const methodsStep = (input: Record<string, unknown>): string => {
  const topic = typeof input["topic"] === "string" ? input["topic"].trim().slice(0, 30) : "";
  return topic === "" ? "Read How we count" : `Read How we count on “${topic}”`;
};
