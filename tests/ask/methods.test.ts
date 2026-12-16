// Ask AI off a place's pages: the site_methods lookup answers "how do you count X" from the How
// we count page's own text, and the server tells the model which page the reader is on, with the
// whole country as the default scope.
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { answer, type ModelRequest, type ModelResponse } from "../../site/ask/answer.ts";
import { pageContext, sitePageOf } from "../../site/ask/handler.ts";
import { findSections, siteMethods, words, type MethodsGuide } from "../../site/ask/methods.ts";
import { htmlText, methodsGuide } from "../../site/ask/methods-text.ts";
import { loadSiteData } from "../../site/load.ts";
import { DATA, facts } from "./fixture.ts";

let guide: MethodsGuide;
beforeAll(async () => {
  guide = methodsGuide(await loadSiteData(join(import.meta.dirname, "..", "..", "data")));
}, 60_000);

describe("the text of How we count", () => {
  it("has every section of the page, in order, with its anchor, and the glossary", () => {
    const methods = guide.sections.filter((s) => s.href.startsWith("/methods/#"));
    expect(methods.map((s) => s.href.slice("/methods/#".length))).toEqual(
      expect.arrayContaining(["sources", "basis", "scope", "mapping", "missing", "per-resident"]),
    );
    expect(methods.find((s) => s.href === "/methods/#basis")?.title).toBe(
      "What the totals include",
    );
    // No markup, no screen-reader-only words and no in-brief summary.
    for (const s of guide.sections) {
      expect(s.text).not.toMatch(/<|&[a-z#0-9]+;/i);
      expect(s.title).not.toMatch(/#|Link to this section/);
    }
    expect(methods.some((s) => s.title === "In brief")).toBe(false);
    expect(guide.sections.some((s) => s.href.startsWith("/glossary/#"))).toBe(true);
  });

  it("reads tables as rows and lists as lines", () => {
    expect(
      htmlText(
        '<table><caption class="sr">x</caption><thead><tr><th>A</th><th>B</th></tr></thead><tbody><tr><th scope="row">Not reported</th><td>No figure &amp; a gap</td></tr></tbody></table><ul><li>One</li><li>Two</li></ul>',
      ),
    ).toBe("Not reported: No figure & a gap\n- One\n- Two");
  });
});

describe("site_methods", () => {
  it("finds the section that answers how the site counts Medicaid, with a link to it", () => {
    const r = siteMethods(guide, { topic: "Medicaid" });
    expect("error" in r).toBe(false);
    const sources = r["sources"] as { href: string }[];
    expect(sources[0]?.href).toBe("/methods/#mapping");
    expect((r["summary"] as string[])[0]).toContain("Medicaid is in public welfare");
  });

  it("finds per resident and fiscal years, and words with their plurals", () => {
    expect(findSections(guide, "per resident")[0]?.href).toBe("/methods/#per-resident");
    expect(findSections(guide, "When do fiscal years start?")[0]?.href).toBe("/methods/#years");
    expect(words("Census estimates taxes categories")).toEqual([
      "census",
      "estimate",
      "tax",
      "category",
    ]);
  });

  it("lists the sections when nothing matches, rather than guessing", () => {
    const r = siteMethods(guide, { topic: "zebras" });
    expect((r["summary"] as string[])[0]).toMatch(/^How we count has sections on: Sources;/);
    expect(r["sources"]).toEqual([{ label: "How we count", href: "/methods/" }]);
  });
});

describe("the answer loop with How we count", () => {
  const toolUse = (input: unknown): ModelResponse => ({
    content: [{ type: "tool_use", id: "m1", name: "site_methods", input }],
    stop_reason: "tool_use",
  });
  const say = (text: string): ModelResponse => ({
    content: [{ type: "text", text }],
    stop_reason: "end_turn",
  });

  it("offers site_methods, runs it in code and links the section it read", async () => {
    const calls: ModelRequest[] = [];
    const replies = [
      toolUse({ topic: "Medicaid" }),
      say(
        "Medicaid is counted in public welfare, as Census classes it. See [Categories](/methods/#mapping).",
      ),
    ];
    const steps: string[] = [];
    const out = await answer(
      {
        question: "How do you count Medicaid?",
        history: [],
        pageContext: pageContext(DATA.index, "/methods/"),
        today: "December 16, 2026",
      },
      {
        facts,
        methods: guide,
        model: "m",
        onStep: (s) => steps.push(s),
        callModel: async (body) => {
          calls.push(structuredClone(body));
          const next = replies.shift();
          if (next === undefined) throw new Error("called too often");
          return next;
        },
      },
    );
    const names = (calls[0]?.tools ?? []).map((t) => (t as { name: string }).name);
    expect(names).toContain("site_methods");
    expect(names).toContain("get_finances");
    expect(steps).toEqual(["Read How we count on “Medicaid”"]);
    expect(out.check).toBe("verified");
    expect(out.text).toContain("[Categories](/methods/#mapping)");
    expect(out.sources[0]).toEqual({
      label: "How we count: Categories",
      href: "/methods/#mapping",
    });
    const first = calls[0]?.messages[0]?.content;
    expect(typeof first === "string" ? first : "").toContain("How we count page");
  });

  it("leaves the tool out when the build's text is missing", async () => {
    const calls: ModelRequest[] = [];
    await answer(
      { question: "Hi", history: [], pageContext: "x", today: "December 16, 2026" },
      {
        facts,
        model: "m",
        callModel: async (body) => {
          calls.push(structuredClone(body));
          return say("I can only help with this site's figures.");
        },
      },
    );
    const names = (calls[0]?.tools ?? []).map((t) => (t as { name: string }).name);
    expect(names).not.toContain("site_methods");
  });
});

describe("the reader's page, off a place", () => {
  it("names the page and sets the whole country as the scope", () => {
    expect(pageContext(DATA.index, "/")).toBe("The reader is on the site's home page.");
    const methods = pageContext(DATA.index, "/methods/#mapping");
    expect(methods).toContain("How we count page");
    expect(methods).toContain("call site_methods");
    expect(methods).toContain("the country as a whole");
    expect(pageContext(DATA.index, "/glossary/")).toContain("Glossary");
    expect(pageContext(DATA.index, "/transparency/")).toContain("what each state publishes");
    // An address the site doesn't have (the 404 page): still the whole country.
    expect(pageContext(DATA.index, "/no-such-page/")).toContain("isn't about one place");
    // A place's pages keep their own context.
    expect(pageContext(DATA.index, "/tl/")).toContain("Testland");
  });

  it("names the two states on a comparison", () => {
    const index = [
      ...DATA.index,
      { id: "98", name: "Otherland", kind: "state" as const, slug: "ol", state: null, code: "OL" },
    ];
    expect(pageContext(index, "/compare/ol-tl/")).toBe(
      'The reader is on the Compare page for Otherland and Testland, so "these places" or "both" means Otherland and Testland. Use compare_places for figures side by side.',
    );
    expect(pageContext(index, "/compare/")).toContain("Compare page");
  });

  it("keys the page for the answer cache", () => {
    expect(sitePageOf("/")).toBe("");
    expect(sitePageOf("/methods/#basis")).toBe("methods");
    expect(sitePageOf("/compare/IA-MN/?x=1")).toBe("compare/ia-mn");
  });
});
