// The transparency pages and the cards on state and city pages, rendered from the real data, with
// scores published and (as the site ships until the criteria are approved) without them.
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { loadSiteData } from "../../site/load.ts";
import type { SiteData } from "../../site/pages/data.ts";
import type { RenderedPage } from "../../site/pages/site.ts";
import { renderPlace } from "../../site/pages/place.ts";
import {
  loadTransparency,
  type TransparencyData,
  type WithTransparency,
} from "../../site/pages/transparency-data.ts";
import { PUBLISH_TRANSPARENCY_SCORES } from "../../site/pages/transparency-publish.ts";
import { renderTransparency } from "../../site/pages/transparency.ts";

const DATA = join(import.meta.dirname, "..", "..", "data");
let t: TransparencyData;
let base: SiteData;

interface Rendered {
  pages: Map<string, string>;
  site: Map<string, string>;
}
const rendered = new Map<boolean, Rendered>();

const text = (html: string): string =>
  html
    .replace(/<svg[\s\S]*?<\/svg>/g, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ");

function render(publish: boolean): Rendered {
  const found = rendered.get(publish);
  if (found !== undefined) return found;
  const tt: TransparencyData = { ...t, publishScores: publish };
  const data: WithTransparency = { ...base, transparency: tt };
  const out = {
    pages: new Map(renderTransparency(data, tt).map((p: RenderedPage) => [p.path, p.html])),
    // The site's pages these tests read: Minnesota's and Minneapolis's, each with all its tabs,
    // exactly as renderSite renders them (it renders each place with renderPlace).
    site: new Map(
      data.places
        .filter((f) => f.place.slug === "mn" || f.place.slug === "mn/minneapolis")
        .flatMap((f) => renderPlace(data, f))
        .map((p) => [p.path, p.html]),
    ),
  };
  rendered.set(publish, out);
  return out;
}

beforeAll(async () => {
  const loaded = await loadTransparency(DATA);
  if (loaded === null) throw new Error("no transparency data");
  t = loaded;
  base = await loadSiteData(DATA);
  // Loading every place's data can take a while on a busy machine.
}, 60_000);

it("ships with scores unpublished until the criteria are approved (review B1)", () => {
  expect(PUBLISH_TRANSPARENCY_SCORES).toBe(false);
  expect(t.publishScores).toBe(PUBLISH_TRANSPARENCY_SCORES);
});

describe("/transparency/, either way", () => {
  for (const publish of [true, false]) {
    it(
      `has a city table, the method, what we couldn't check and a corrections link (publish: ${publish})`,
      { timeout: 60_000 },
      () => {
        const html = render(publish).pages.get("transparency") ?? "";
        for (const id of ['id="cities"', 'id="how"', 'id="gaps"']) expect(html).toContain(id);
        expect(html).toContain('href="https://github.com/isaacmyos/money-ledger/issues"');
        expect(html).not.toMatch(/mailto:|@[a-z0-9-]+\.[a-z]{2,}/i);
      },
    );

    it(`says how it works right under the intro, linking to the method and the gaps (publish: ${publish})`, () => {
      const html = render(publish).pages.get("transparency") ?? "";
      if (!publish) {
        // The evidence page leads with the picker and the map; the method and the gaps are one
        // fold below, with the Volcker Alliance's year, and a footnote links to the gaps.
        const fold = html.slice(html.indexOf('<details class="trx-more"'));
        expect(html.indexOf('id="trx-pick"')).toBeGreaterThan(html.indexOf('class="intro-lede"'));
        expect(fold).toContain('id="how"');
        expect(fold).toContain('id="gaps"');
        expect(text(fold)).toMatch(/fiscal 2019/);
        expect(html).toMatch(/class="trx-foot">[^<]*<a href="#gaps">/);
        return;
      }
      const summary = html.indexOf('class="tr-summary"');
      expect(summary).toBeGreaterThan(html.indexOf('class="intro-lede"'));
      expect(summary).toBeLessThan(html.indexOf('id="transparency-map"'));
      const box = html.slice(summary, html.indexOf("</div>", summary));
      expect(box).toContain('href="#how"');
      expect(box).toContain('href="#gaps"');
      expect(text(box)).toMatch(/fiscal 2019/);
    });

    it(`says which overdue audit a city's day count isn't about (publish: ${publish})`, () => {
      const html = render(publish).pages.get("transparency") ?? "";
      const cities = html.slice(html.indexOf('id="cities"'), html.indexOf('id="how"'));
      const overdue = cities.match(/<tr>.*?Next audit overdue.*?<\/tr>/g) ?? [];
      for (const row of overdue) {
        expect(text(row)).toMatch(/\d+ days \(late\)|\d+ days \(on time\)/);
        expect(text(row)).toMatch(/Fiscal \d{4} audit overdue/);
      }
    });
  }
});

describe("with scores published", () => {
  const pages = () => render(true).pages;
  const site = () => render(true).site;

  it("leads with one sentence and the map, then the ranked list", () => {
    const html = pages().get("transparency") ?? "";
    const lede = html.indexOf('class="intro-lede"');
    const map = html.indexOf('id="transparency-map"');
    const list = html.indexOf('id="ranking"');
    expect(lede).toBeGreaterThan(0);
    expect(map).toBeGreaterThan(lede);
    expect(list).toBeGreaterThan(map);
  });

  it("lists all 51 places, with words for each band, never color alone", () => {
    const html = pages().get("transparency") ?? "";
    const body = html.slice(html.indexOf('id="ranking"'), html.indexOf('id="cities"'));
    expect(body.match(/<tr><td class="tr-rank">/g)).toHaveLength(51);
    expect(body).toContain("Very high");
    expect(body).toContain('href="#how"');
  });

  it("shows how much of each category was checked, and a dash under half (review I3)", () => {
    const html = pages().get("transparency") ?? "";
    const row = (name: string): string =>
      new RegExp(`<tr><td class="tr-rank">(?:(?!</tr>).)*>${name}</a>.*?</tr>`).exec(html)?.[0] ??
      "";
    // Arizona's audits: 1 of 3 checked, so no share is shown for the group.
    expect(text(row("Arizona"))).toMatch(/Audits: 1 of 3 checked, too few to show a share/);
    expect(text(row("Arizona"))).not.toMatch(/Audits: 0\b/);
  });

  it("shows a state's score on its main page and links to its evidence", () => {
    const html = site().get("mn") ?? "";
    // The evidence is the state's Transparency tab now (redesign D4), linked from its Overview card.
    expect(html).toContain('href="/mn/transparency/"');
    expect(text(html)).toMatch(/Minnesota scores [\d.]+ of 100/);
  });

  it("drops the draft notice, since publishing means the criteria were approved", () => {
    expect(pages().get("transparency") ?? "").not.toContain("Draft criteria");
  });
});

describe("with scores unpublished (review B1)", () => {
  const pages = () => render(false).pages;
  const site = () => render(false).site;
  /** Anything that reads as a score, a rank, a band or a top/bottom list. */
  const SCORED =
    /\bof 100\b|\branked?\b|\brank(s|ing)\b|\btied for\b|\b(very )?(high|low)\b|\bmiddle\b|\btop \d|\bbottom \d|\bhighest\b|\blowest\b|\bpoints?\b|½/i;

  it("shows no score, rank, band or points on any transparency page", () => {
    for (const [path, page] of pages()) {
      let html = page;
      // The index explains how points will work once scores are published; that isn't a score.
      // Checkers' notes are evidence in their own words ("the portal points to it"), so they are
      // held only to the narrower rule: no score out of 100.
      const notes = [...html.matchAll(/<p class="tr-item-note[^"]*">([\s\S]*?)<\/p>/g)].map(
        (m) => m[1],
      );
      for (const note of notes) expect(text(note ?? ""), path).not.toMatch(/\bof 100\b/);
      html = html.replace(/<p class="tr-item-note[^"]*">[\s\S]*?<\/p>/g, "");
      const shown =
        path === "transparency"
          ? html.replace(/<section[^>]*id="how"[\s\S]*?<\/section>/, "")
          : html;
      const hit = SCORED.exec(text(shown));
      expect(
        hit === null ? "" : text(shown).slice(Math.max(0, hit.index - 80), hit.index + 40),
        path,
      ).toBe("");
    }
  });

  it("says the evidence comes first and scores follow, on the index and every state page", () => {
    for (const [path, html] of pages())
      expect(text(html), path).toContain(
        "We're publishing the evidence first. Scores will follow once the criteria are final.",
      );
  });

  it("lists every state and DC by name, each linked to its evidence, with how much we checked", () => {
    const html = pages().get("transparency") ?? "";
    expect(html).not.toContain('id="ranking"');
    const body = html.slice(html.indexOf('id="evidence"'), html.indexOf('id="cities"'));
    expect(body.match(/<tr><th scope="row"><a href="\/[a-z]{2}\/transparency\/">/g)).toHaveLength(
      51,
    );
    const names = [...body.matchAll(/<th scope="row"><a href="[^"]+">([^<]+)<\/a>/g)].map(
      (m) => m[1] ?? "",
    );
    expect(names).toEqual([...names].sort());
    // Every state's 16 answers, each linked to its row on the state's page.
    expect(body).toContain('href="/wa/transparency/#c16"');
    expect(body.match(/<td class="trx-[a-z0-9]+"><a href=/g)).toHaveLength(51 * 16);
  });

  it("colors the map by each state's answer to one criterion, counting answers, never a state's total", () => {
    const html = pages().get("transparency") ?? "";
    // Every state carries its answer to every criterion as a class the stylesheet colors.
    expect(html).toMatch(/class="map-state c1[ypnu] c2[ypnu] c3(f\d|u) /);
    expect(text(html)).toMatch(/\d+ states yes, \d+ partly, \d+ no/);
    expect(html.match(/<option value="\d+"/g)).toHaveLength(16);
  });

  it("keeps the criteria and the method", () => {
    const html = text(pages().get("transparency") ?? "");
    expect(html).toContain("Payment-level spending is searchable online");
    expect(html).toContain("Tax expenditure report with cost estimates");
    expect(html).toMatch(/Criteria we couldn't confirm will be left out/);
  });

  it("keeps every criterion's value, note, source and date on each state page", () => {
    for (const [path, html] of pages()) {
      if (path === "transparency") continue;
      expect(html.match(/<li class="tr-item/g), path).toHaveLength(16);
    }
    const wa = pages().get("wa/transparency") ?? "";
    for (const e of t.evidence.get("53") ?? [])
      if (e.value !== "unknown") expect(wa).toContain(`href="${e.url}"`);
  });

  it("shows the state card on the state's page without a score", () => {
    const html = site().get("mn") ?? "";
    // The Overview's Transparency link card (redesign §5.5).
    const card = html.slice(html.indexOf('class="card lk" href="/mn/transparency/"'));
    expect(html).toContain('href="/mn/transparency/"');
    expect(text(card.slice(0, 800))).not.toMatch(SCORED);
    expect(text(card.slice(0, 800))).toContain("We're publishing the evidence first.");
  });
});

describe("state evidence pages", () => {
  for (const publish of [true, false]) {
    it(`exist for every state and DC, with all 16 criteria, each dated or sourced (publish: ${publish})`, () => {
      const pages = render(publish).pages;
      expect([...pages.keys()].filter((p) => /^[a-z]{2}\/transparency$/.test(p))).toHaveLength(51);
      for (const [path, html] of pages) {
        if (path === "transparency") continue;
        expect(html.match(/<li class="tr-item/g), path).toHaveLength(16);
        // Each dated row carries its check date; the page head says the date most share, and a
        // row prints its own only when it differs.
        const dated = (
          html.match(/<li class="tr-item[^"]*" id="c\d+" data-checked="\d{4}-\d{2}-\d{2}"/g) ?? []
        ).length;
        expect(html, path).toMatch(/Every answer checked <time datetime="\d{4}-\d{2}-\d{2}">/);
        const volcker = (html.match(/From the Volcker Alliance's 2021 report/g) ?? []).length;
        // A criterion we haven't checked, with nothing to link, carries no check date (QA states-a).
        const unchecked = html
          .split('<li class="tr-item')
          .slice(1)
          .filter(
            (item) =>
              item.includes("tr-item--unknown") &&
              !item.includes("data-checked") &&
              !item.includes("From the Volcker Alliance's 2021 report"),
          ).length;
        expect(dated + volcker + unchecked, path).toBe(16);
      }
    });
  }

  it("don't print a check date under Volcker values from fiscal 2019 (review M9)", () => {
    const html = render(false).pages.get("mi/transparency") ?? "";
    const items = html.split('<li class="tr-item').slice(1);
    for (const [i, item] of items.entries())
      if (item.includes("Volcker Alliance data"))
        expect(item, `item ${i}`).not.toContain("Checked");
  });

  it("link raw addresses in notes instead of printing them, so they wrap (review I6)", () => {
    for (const [path, html] of render(false).pages)
      expect(text(html), path).not.toMatch(/https?:\/\/\S{30,}/);
  });

  it("use neutral words", () => {
    for (const publish of [true, false])
      for (const html of render(publish).pages.values())
        expect(text(html)).not.toMatch(/\bhid(es|den|ing)\b|\bsecret(ive|ly|s)?\b/i);
  });
});

describe("city card", () => {
  it("shows a city's single audit in one line", () => {
    const html = render(false).site.get("mn/minneapolis") ?? "";
    // "single audit" is a glossary term: a button whose definition popover sits right after it.
    expect(html).toMatch(
      /Federal <button type="button" class="term"[^>]*>single audit<\/button>[\s\S]*?: the fiscal \d{4} audit was accepted \d+ days/,
    );
  });
});
