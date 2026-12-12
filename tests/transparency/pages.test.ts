// The transparency pages and the cards on state and city pages, rendered from the real data.
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { loadSiteData } from "../../site/load.ts";
import { deriveIndex } from "../../site/pages/index-data.ts";
import { renderSite, type RenderedPage } from "../../site/pages/site.ts";
import {
  loadTransparency,
  type TransparencyData,
  type WithTransparency,
} from "../../site/pages/transparency-data.ts";
import { renderTransparency } from "../../site/pages/transparency.ts";

const DATA = join(import.meta.dirname, "..", "..", "data");
let t: TransparencyData;
let pages: Map<string, string>;
let site: Map<string, string>;

const text = (html: string): string => html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");

beforeAll(async () => {
  const loaded = await loadTransparency(DATA);
  if (loaded === null) throw new Error("no transparency data");
  t = loaded;
  const data: WithTransparency = { ...(await loadSiteData(DATA)), transparency: t };
  pages = new Map(renderTransparency(data, t).map((p: RenderedPage) => [p.path, p.html]));
  site = new Map(renderSite(data, deriveIndex(data.places)).map((p) => [p.path, p.html]));
});

describe("/transparency/", () => {
  it("leads with one sentence and the map, then the ranked list", () => {
    const html = pages.get("transparency") ?? "";
    const lede = html.indexOf('class="intro-lede"');
    const map = html.indexOf('id="transparency-map"');
    const list = html.indexOf('id="ranking"');
    expect(lede).toBeGreaterThan(0);
    expect(map).toBeGreaterThan(lede);
    expect(list).toBeGreaterThan(map);
  });

  it("lists all 51 places, with words for each band, never color alone", () => {
    const html = pages.get("transparency") ?? "";
    const body = html.slice(html.indexOf('id="ranking"'), html.indexOf('id="cities"'));
    expect(body.match(/<tr><td class="tr-rank">/g)).toHaveLength(51);
    expect(body).toContain("Very high");
  });

  it("has a city table, how we score, what we couldn't check and a GitHub corrections link", () => {
    const html = pages.get("transparency") ?? "";
    for (const id of ['id="cities"', 'id="how"', 'id="gaps"']) expect(html).toContain(id);
    expect(html).toContain('href="https://github.com/isaacmyos/money-ledger/issues"');
    expect(html).not.toMatch(/mailto:|@[a-z0-9-]+\.[a-z]{2,}/i);
  });
});

describe("state evidence pages", () => {
  it("exist for every state and DC, with all 16 criteria, each dated", () => {
    expect([...pages.keys()].filter((p) => p.startsWith("transparency/"))).toHaveLength(51);
    for (const [path, html] of pages) {
      if (path === "transparency") continue;
      expect(html.match(/<li class="tr-item/g), path).toHaveLength(16);
      expect(html.match(/Checked <time/g), path).toHaveLength(16);
    }
  });

  it("link every known value to its evidence", () => {
    const html = pages.get("transparency/wa") ?? "";
    const evidence = t.evidence.get("53") ?? [];
    for (const e of evidence) if (e.value !== "unknown") expect(html).toContain(`href="${e.url}"`);
  });

  it("use neutral words", () => {
    for (const html of pages.values())
      expect(text(html)).not.toMatch(/\bhid(es|den|ing)\b|\bsecret(ive|ly|s)?\b/i);
  });
});

describe("cards on place pages", () => {
  it("show a state's score on its main page and link to its evidence", () => {
    const html = site.get("mn") ?? "";
    expect(html).toContain('href="/transparency/mn/"');
    expect(text(html)).toMatch(/Minnesota scores [\d.]+ of 100/);
    expect(site.get("mn/state-and-local") ?? "").not.toContain('href="/transparency/mn/"');
  });

  it("show a city's single audit in one line", () => {
    const html = site.get("mn/minneapolis") ?? "";
    // "single audit" is a glossary term: a button whose definition popover sits right after it.
    expect(html).toMatch(
      /Federal <button type="button" class="term"[^>]*>single audit<\/button>[\s\S]*?: the fiscal \d{4} audit was accepted \d+ days/,
    );
  });
});
