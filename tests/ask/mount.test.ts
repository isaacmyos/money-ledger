// The Ask button and drawer, in both modes: with ANTHROPIC_API_KEY at build time every page has
// them, with questions that suit the page; without it (as in every other test) no page does.
import { join } from "node:path";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { askEnabled, askParts, SUGGESTIONS } from "../../site/ask/mount.ts";
import type { SiteData } from "../../site/pages/data.ts";
import { renderHome } from "../../site/pages/home.ts";
import { deriveIndex } from "../../site/pages/index-data.ts";
import { renderPlace } from "../../site/pages/place.ts";
import { renderInfoPages } from "../../site/pages/info.ts";
import { loadSiteData } from "../../site/load.ts";
import { askWhere, page } from "../../site/ui/components/frame.ts";

const KEY = "ANTHROPIC_API_KEY";
const saved = process.env[KEY];
afterEach(() => {
  if (saved === undefined) delete process.env[KEY];
  else process.env[KEY] = saved;
  delete process.env["ASK_ENABLED"];
});

const hasAsk = (html: string): boolean => html.includes('class="ibtn ask-open');

describe("the off switch", () => {
  it("is on only with a key, and ASK_ENABLED=0 turns it off", () => {
    expect(askEnabled({})).toBe(false);
    expect(askEnabled({ [KEY]: "  " })).toBe(false);
    expect(askEnabled({ [KEY]: "k" })).toBe(true);
    expect(askEnabled({ [KEY]: "k", ASK_ENABLED: "0" })).toBe(false);
    expect(askParts("place", {})).toEqual({ head: "", button: "", drawer: "" });
    expect(askParts(null, { [KEY]: "k" })).toEqual({ head: "", button: "", drawer: "" });
  });

  it("leaves the button, drawer and files out of a page built without a key", () => {
    delete process.env[KEY];
    const html = page({
      title: "T",
      description: "D",
      body: "<h1>T</h1>",
      tabs: "<nav>tabs</nav>",
    });
    expect(hasAsk(html)).toBe(false);
    expect(html).not.toContain("ask.js");
    expect(html).not.toContain("ask.css");
    expect(html).not.toContain('id="ask-ai"');
  });
});

describe("with a key", () => {
  it("puts the button before share, and the drawer, stylesheet and script on a place page", () => {
    process.env[KEY] = "test";
    const html = page({
      title: "T",
      description: "D",
      body: "<h1>T</h1>",
      tabs: "<nav>tabs</nav>",
    });
    expect(html).toMatch(
      /<a class="ibtn ask-open js-only" href="#ask-ai" data-drawer="ask-ai" aria-haspopup="dialog">[\s\S]*?<\/a>\n<button class="ibtn share/,
    );
    expect(html).toContain('<link rel="stylesheet" href="/ask.css">');
    expect(html).toContain('<script src="/ask.js" defer></script>');
    // A labelled modal dialog, with a labelled question box.
    expect(html).toContain('<dialog class="drawer" id="ask-ai" aria-labelledby="ask-ai-title"');
    expect(html).toContain('<h2 class="drawer-title" id="ask-ai-title">Ask AI</h2>');
    expect(html).toContain('<label class="sr" for="ask-q">Your question</label>');
    expect(html).toContain('<textarea id="ask-q"');
    for (const q of SUGGESTIONS.place) expect(html).toContain(q);
    // Strict CSP: no inline style or script.
    expect(html).not.toMatch(/\sstyle=/);
    expect(html).not.toMatch(/<script(?![^>]*\bsrc=)[^>]*>/);
  });

  it("shows on a page without tabs too, with questions for the whole country", () => {
    process.env[KEY] = "test";
    const plain = page({ title: "T", description: "D", body: "" });
    expect(hasAsk(plain)).toBe(true);
    for (const q of SUGGESTIONS.national) expect(plain).toContain(q.replace(/'/g, "&#39;"));
    const home = page({ title: "T", description: "D", body: "", ask: "home" });
    expect(hasAsk(home)).toBe(true);
    for (const q of SUGGESTIONS.home) expect(home).toContain(q.replace(/'/g, "&#39;"));
  });

  it("picks the questions from the page: tabs, then its section", () => {
    expect(askWhere({}, true)).toBe("place");
    expect(askWhere({ current: "federal" }, true)).toBe("place");
    expect(askWhere({ current: "about" }, false)).toBe("about");
    expect(askWhere({ current: "compare" }, false)).toBe("compare");
    expect(askWhere({ current: "transparency" }, false)).toBe("transparency");
    expect(askWhere({ current: "places" }, false)).toBe("national");
    expect(askWhere({}, false)).toBe("national");
    expect(askWhere({ ask: "home" }, false)).toBe("home");
    expect(askWhere({ ask: "workforce" }, true)).toBe("workforce");
  });

  it("suggests questions about the tab being read, and asks no question twice", () => {
    process.env[KEY] = "test";
    const tab = page({
      title: "T",
      description: "D",
      body: "",
      tabs: "<nav>t</nav>",
      ask: "workforce",
    });
    for (const q of SUGGESTIONS.workforce) expect(tab).toContain(q);
    for (const q of SUGGESTIONS.place) expect(tab).not.toContain(q);
    // Payee questions only where the place has payees (place-tabs.ts picks "payees" then).
    expect(SUGGESTIONS.place.some((q) => /payee/i.test(q))).toBe(false);
    expect(SUGGESTIONS.payees.every((q) => /payee|paid/i.test(q))).toBe(true);
  });
});

describe("the site's pages, both modes", () => {
  let data: SiteData;
  beforeAll(async () => {
    data = await loadSiteData(join(import.meta.dirname, "..", "..", "data"));
  }, 60_000);

  const render = () => {
    const mn = data.places.find((f) => f.place.id === "27");
    if (mn === undefined) throw new Error("no Minnesota");
    return {
      home: renderHome(data, deriveIndex(data.places)),
      place: renderPlace(data, mn).map((p) => p.html),
      info: renderInfoPages(data).map((p) => p.html),
    };
  };

  it("has Ask on the home page, every place page and the info pages with a key", () => {
    process.env[KEY] = "test";
    const r = render();
    expect(hasAsk(r.home)).toBe(true);
    expect(r.place.length).toBeGreaterThan(5);
    for (const html of r.place) expect(hasAsk(html)).toBe(true);
    expect(r.info.length).toBeGreaterThanOrEqual(5);
    for (const html of r.info) expect(hasAsk(html)).toBe(true);
    // How we count suggests questions about how the site counts.
    const methods = r.info.find((h) => h.includes("<title>How we count")) ?? "";
    expect(methods).toContain(SUGGESTIONS.about[0]);
  });

  it("has it on no page without a key", () => {
    delete process.env[KEY];
    const r = render();
    for (const html of [r.home, ...r.place, ...r.info]) expect(hasAsk(html)).toBe(false);
  });
});
