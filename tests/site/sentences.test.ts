// The generated words on every place page, checked over all 115 places at once: grammar for the
// District (one government), consolidated city-counties and Commonwealths; the headline's two
// largest categories against the "Of every $100" bar beside it; and one rounding for the bar and
// the category list (QA states-a, states-b, states-c, cities-a and cities-b, December 2026).
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { REVENUE_SOURCES, SPENDING_FUNCTIONS } from "../../schema/types.ts";
import { loadSiteData } from "../../site/load.ts";
import type { SiteData } from "../../site/pages/data.ts";
import { deriveIndex } from "../../site/pages/index-data.ts";
import { revenueLabel, spendingLabel } from "../../site/pages/labels.ts";
import { largest } from "../../site/pages/place.ts";
import { renderSite, type RenderedPage } from "../../site/pages/site.ts";
import { loadTransparency, type WithTransparency } from "../../site/pages/transparency-data.ts";
import { renderTransparency } from "../../site/pages/transparency.ts";
import { plainWords } from "../../site/ui/words.ts";

const ROOT = join(import.meta.dirname, "..", "..");
let data: SiteData;
let pages: RenderedPage[];
let placePages: { path: string; html: string; kind: "state" | "city"; scope: string }[];

beforeAll(async () => {
  // As the build renders: with the transparency data, so audit cards and evidence pages are in.
  const base = await loadSiteData(join(ROOT, "data"));
  const t = await loadTransparency(join(ROOT, "data"));
  if (t === null) throw new Error("no transparency data");
  const site: WithTransparency = { ...base, transparency: t };
  data = site;
  pages = [...renderSite(site, deriveIndex(site.places)), ...renderTransparency(site, t)];
  placePages = data.places
    .filter((f) => f.place.kind !== "federal")
    .flatMap((f) =>
      pages
        .filter((p) => p.path === f.place.slug || p.path === `${f.place.slug}/state-and-local`)
        .map((p) => ({
          path: p.path,
          html: joinPlace(pages, p.path),
          kind: f.place.kind as "state" | "city",
          scope:
            f.place.kind === "city"
              ? "city"
              : p.path.endsWith("/state-and-local") || f.place.id === "11"
                ? "state_and_local"
                : "state",
        })),
    );
  // The whole site (about 1,300 pages since the redesign's tabs) renders here: give it time
  // on a busy runner.
}, 60_000);

/** The tabs of a place's pages, after its address (redesign §4.1). */
const TAB_KEYS = [
  "revenue",
  "spending",
  "agencies",
  "workforce",
  "debt",
  "federal-money",
  "audit-findings",
  "transparency",
  "cities",
  "budget",
  "sources",
  // The federal government's own tabs.
  "this-year",
  "states",
];

/**
 * A place's pages in one scope, joined: the Overview and every tab. The redesign moved the
 * sections of the old single place page into tabs, so what a test read on /mn/ it now reads
 * across /mn/, /mn/spending/, /mn/debt/ and the rest.
 */
function joinPlace(all: readonly { path: string; html: string }[], path: string): string {
  const slug = path.replace(/\/state-and-local$/, "");
  const scoped = new Set(["revenue", "spending", "workforce", "debt"]);
  const mine = (p: { path: string }) =>
    p.path === path ||
    TAB_KEYS.some(
      (k) =>
        p.path === `${scoped.has(k) ? path : slug}/${k}` ||
        (!scoped.has(k) && p.path === `${slug}/${k}`),
    );
  const found = all.filter(mine);
  if (found.length === 0) throw new Error(`No pages for /${path}/`);
  return found.map((p) => p.html).join("\n");
}

const words = (html: string): string =>
  html
    .replace(/<svg[\s\S]*?<\/svg>/g, "")
    .replace(/<[^>]+>/g, "")
    .replace(/&amp;/g, "&")
    .replace(/&#39;/g, "'")
    .replace(/\u00a0/g, " ")
    .trim();

const between = (html: string, open: RegExp, close: string): string[] =>
  [...html.matchAll(new RegExp(`${open.source}([\\s\\S]*?)${close}`, "g"))].map((m) => m[1] ?? "");

/** The rows of one "Of every $100" bar: label and whole dollars, in order. */
function barRows(html: string, title: RegExp): { label: string; dollars: number }[] {
  const section = html
    .split('<section class="block per100">')
    .slice(1)
    .find((s) => title.test(words(s.slice(0, s.indexOf("</header>")))));
  if (section === undefined) return [];
  return [
    ...section.matchAll(
      /<span class="legend-label">([\s\S]*?)(?:<span class="legend-note">[\s\S]*?<\/span>)?<\/span><span class="legend-value">([^<]*)<\/span>/g,
    ),
  ].map((m) => ({ label: words(m[1] ?? ""), dollars: Number((m[2] ?? "").replace(/^\$/, "")) }));
}

/** The rows of one category list: label and whole percent, in order. */
/**
 * The rows of the Overview's "Where it comes from" card (redesign §5.3), each with its whole
 * share of revenue: "31% of revenue".
 */
function listRows(html: string): { label: string; percent: string }[] {
  const at = html.indexOf('id="where-it-comes-from"');
  if (at < 0) return [];
  // Up to the card's footer: the $100 bar inside is a section of its own.
  const section = html.slice(at, html.indexOf('class="card-end"', at));
  return section
    .split(/<li class="row[^"]*">/)
    .slice(1)
    .map((row) => {
      // The visible name only: a glossary term's definition popover follows it.
      const name =
        (row.split("<small>")[0] ?? "").split(/<div|<span class="sr">|<span class="pop/)[0] ?? "";
      return {
        label: plainWords(name.replace(/<[^>]+>/g, ""))
          .replace(/&amp;/g, "&")
          .trim(),
        percent: /(\d+%) of revenue/.exec(row)?.[1] ?? "",
      };
    });
}

describe("the District, consolidated governments and Commonwealths", () => {
  it("speaks of the District as one government, by its name in a sentence", () => {
    for (const path of ["dc", "dc/audit-findings", "dc/transparency"]) {
      const html = pages.find((p) => p.path === path)?.html;
      if (html === undefined) throw new Error(`no page at /${path}/`);
      const main = words(html.slice(html.indexOf("<main"), html.indexOf("</main>")));
      expect(main, path).not.toMatch(
        /\b(They took|They spent|they took in|they spent|they run|their own budget)\b/,
      );
      // "The" is capital only where a sentence or a heading starts.
      expect(main, path).not.toMatch(/[a-z,;:] The District\b/);
      expect(main, path).not.toMatch(/(?<!the |The )District of Columbia's/);
      expect(main, path).not.toMatch(/\b(in|of|for|with|Compare) District of Columbia\b/);
    }
    const dc = words(joinPlace(pages, "dc"));
    expect(dc).toContain("The District of Columbia's government spent");
    expect(dc).toMatch(/It took in \$[\d.]+ billion/);
    expect(dc).toContain("Of every $100 it took in");
    expect(dc).toContain("Everything the District of Columbia's government owed");
    expect(dc).toContain("Money the District passes on to schools");
    expect(dc).not.toContain("State and local governments combined");
  });

  it("names consolidated city-counties by their government", () => {
    const headline = (path: string) =>
      words(between(pages.find((p) => p.path === path)?.html ?? "", /<h1[^>]*>/, "</h1>")[0] ?? "");
    expect(headline("co/denver")).toMatch(/^The City and County of Denver spent/);
    expect(headline("hi/honolulu")).toMatch(/^The City and County of Honolulu spent/);
    expect(headline("ca/san-francisco")).toMatch(/^The City and County of San Francisco spent/);
    expect(headline("ak/anchorage")).toMatch(/^The Municipality of Anchorage spent/);
    expect(headline("ky/louisville")).toMatch(/^Louisville Metro Government spent/);
    expect(headline("tn/nashville")).toMatch(/^Nashville's metro government spent/);
    expect(headline("ny/new-york-city")).toMatch(/^New York City's government spent/);
    const nashville = words(pages.find((p) => p.path === "tn/nashville")?.html ?? "");
    expect(nashville).toContain("Nashville, Tennessee · Metro government");
    expect(nashville).not.toContain("city government's");
  });

  it("writes FAC's auditee names in sentence case, Commonwealths included", () => {
    expect(plainWords("FAC accepted the Commonwealth Of Virginia FY2025 single audit")).toBe(
      "FAC accepted the Commonwealth of Virginia fiscal 2025 single audit",
    );
    expect(
      plainWords("the State Of Texas C/O Comptroller Of Public Accounts FY2025 single audit"),
    ).toBe("the State of Texas fiscal 2025 single audit");
    for (const p of pages) {
      expect(words(p.html), p.path).not.toMatch(/\b(State|Commonwealth) Of\b/);
      // "C/O" is a care-of mailing line in a payee or auditee name, but in a payroll job title
      // (Massachusetts's "C/O Utility Maintenance") it is the employer's own abbreviation.
      if (!p.path.includes("/workforce")) expect(words(p.html), p.path).not.toMatch(/C\/O /);
    }
    // Reads every built page (over 9,000), so it needs more than vitest's 5-second default.
  }, 120_000);
});

describe("every place page's first screen", () => {
  it("covers all 115 places", () => {
    const slugs = new Set(placePages.map((p) => p.path.replace(/\/state-and-local$/, "")));
    expect(slugs.size).toBe(115);
  });

  it("starts each headline with a capital and never capitalizes 'The' mid-sentence", () => {
    for (const p of placePages) {
      const h1 = words(between(p.html, /<h1[^>]*>/, "</h1>")[0] ?? "");
      expect(h1, p.path).toMatch(/^[A-Z]/);
      const main = words(p.html.slice(p.html.indexOf("<main"), p.html.indexOf("</main>")));
      expect(main, p.path).not.toMatch(/[a-z,] The (District|City and County|Municipality)\b/);
      expect(main, p.path).not.toMatch(/[^\s] {2}[^\s]/);
    }
  });

  it("names the bar's two largest rows in the headline, with the preposition repeated around an 'and'", () => {
    const phrases = (kind: "state" | "city") =>
      new Map<string, string>([
        ...SPENDING_FUNCTIONS.map(
          (f) => [spendingLabel(f, kind).list, spendingLabel(f, kind).phrase] as const,
        ),
        ...REVENUE_SOURCES.map(
          (s) => [revenueLabel(s, kind).list, revenueLabel(s, kind).phrase] as const,
        ),
      ]);
    let checked = 0;
    for (const p of placePages) {
      // The lede closes the hero's sentence (redesign §5.1).
      const lede = words(between(p.html, /<p class="hero-detail">/, "</p>")[0] ?? "");
      // A hero with no lede (an estimate, a count known to be short) names no largest rows.
      if (!/took in|spent/.test(lede)) continue;
      const names = phrases(p.kind);
      for (const [title, preposition] of [
        [/^Of every \$100 (it|they) took in$/, "from"],
        [/^Of every \$100 (it|they) spent$/, "on"],
      ] as const) {
        const rows = barRows(p.html, title).filter((r) => r.label !== "Everything else");
        const [a, b] = rows.map((r) => names.get(r.label));
        if (a === undefined || b === undefined) continue;
        // The same rule the page uses, by the bar's own rows: "from A and from B and C" is
        // never written as "from A and B and C".
        const expected = largest(0, [a, b], preposition).replace(/^, the most /, "");
        expect(lede.replace(/ mostly /g, " the most "), p.path).toContain(expected);
        checked += 1;
      }
    }
    expect(checked).toBeGreaterThan(200);
  });

  it("uses one rounding for the bar and the list: the same whole share, summing to 100", () => {
    let compared = 0;
    for (const p of placePages) {
      for (const [bar, list] of [
        [/^Of every \$100 (it|they) took in/, "revenue"],
        [/^Of every \$100 (it|they) spent/, "spending"],
      ] as const) {
        const rows = barRows(p.html, bar);
        if (rows.length === 0) continue;
        expect(
          rows.reduce((sum, r) => sum + r.dollars, 0),
          p.path,
        ).toBe(100);
        expect(
          rows.every((r) => r.dollars >= 1),
          `${p.path}: a row under $1`,
        ).toBe(true);
        // The revenue rows give each source's whole share, from the bar's one rounding.
        if (list !== "revenue") continue;
        const shares = new Map(listRows(p.html).map((r) => [r.label, r.percent]));
        for (const r of rows.filter((x) => x.label !== "Everything else")) {
          expect(shares.get(r.label), `${p.path}: ${r.label}`).toBe(`${r.dollars}%`);
          compared += 1;
        }
      }
    }
    expect(compared).toBeGreaterThan(700);
  });

  it("says the first screen's change is per resident", () => {
    for (const p of placePages) {
      // The hero's sentence: "That's $X per resident, 4.3% more than fiscal 2023 …".
      const detail = words(between(p.html, /<p class="hero-detail">/, "</p>")[0] ?? "");
      if (!/than fiscal \d{4}|same as fiscal \d{4}/.test(detail)) continue;
      expect(detail, p.path).toMatch(
        /per resident, (?:about the same as|[\d.]+% (?:more|less) than) fiscal \d{4}/,
      );
    }
  });
});

describe("transparency evidence", () => {
  it("never says we haven't checked under our own check of the state's pages (QA states-c 4)", () => {
    let own = 0;
    // The evidence pages are each state's Transparency tab now (redesign D4).
    for (const p of pages.filter((x) => /^[a-z]{2}\/transparency$/.test(x.path))) {
      for (const item of p.html.split('<li class="tr-item').slice(1)) {
        if (!item.includes("tr-own-check")) continue;
        own += 1;
        expect(words(item), p.path).toContain("The answer is still the Volcker Alliance's");
        expect(words(item), p.path).not.toContain("haven't checked the state's own pages");
      }
    }
    expect(own).toBeGreaterThan(0);
  });

  it("counts a No as an answer, never as a gap (QA states-b P2, states-c 3)", () => {
    for (const p of pages.filter((x) => /^transparency\/[a-z]{2}$/.test(x.path))) {
      const lede = words(between(p.html, /<p class="intro-lede">/, "</p>")[0] ?? "");
      expect(lede, p.path).toMatch(
        /We could check (all 16|\d+ of the 16) criteria; (none of the answers is no|1 of the answers is no|\d+ of the answers are no)\./,
      );
      expect(lede, p.path).not.toContain("evidence for");
    }
  });
});

describe("notes on the years a chart shows (QA states-c P1, cities-a I9 and I10)", () => {
  const figure = (path: string, id: string): string => {
    const html = joinPlace(pages, path);
    const at = html.indexOf(`id="${id}"`);
    if (at < 0) throw new Error(`no ${id} on /${path}/`);
    // The chart and the notes listed under it, up to the next section or chart pair.
    return html.slice(at, html.indexOf("</section>", at));
  };

  it("rings the noted years and lists each note under its chart", () => {
    const ohioDebt = figure("oh/state-and-local", "trend-debt");
    expect(ohioDebt).toContain('class="dot-noted"');
    expect(words(ohioDebt)).toMatch(
      /2022 Census stopped counting debt issued for private borrowers/,
    );
    // Screen readers hear it in the chart's own label.
    expect(ohioDebt).toContain("One year has a note under the chart: 2022.");
    const mpls = figure("mn/minneapolis", "trend-spending");
    // Minneapolis's housing undercount, ringed where it begins (QA cities-a I10).
    expect(words(mpls)).toMatch(/2021 Census's housing and community development spending/);
    expect(mpls).toContain('<span class="note-flag">(note)</span>');
  });

  it("lists one chart's own measure, merges yearly revisions and leaves routine notes off", () => {
    const spending = words(figure("wv", "trend-spending"));
    expect(spending).toContain("revised these years' general expenditure");
    expect(spending).not.toContain("general revenue $");
    expect(words(figure("tn/nashville", "trend-spending"))).not.toContain(
      "Metro Nashville Public Schools",
    );
    expect(words(figure("oh/state-and-local", "trend-spending")).match(/revised/g)).toHaveLength(1);
  });
});

describe("the data's own flags and notes, read by the page (docs/qa/handoff.md)", () => {
  /** A place's pages, all tabs joined (the sections moved into tabs). */
  const page = (path: string): string => joinPlace(pages, path);
  /** The hero's text: eyebrow, figure, headline, caveat and sentence. */
  const answer = (path: string): string =>
    page(path).split('<div class="hero-body">')[1]?.split('<div class="hero-chart">')[0] ?? "";
  const debtCard = (path: string): string => {
    const html = page(path);
    const at = html.indexOf('id="debt"');
    return html.slice(at, html.indexOf("</section>", at));
  };

  it("mutes only the debt change when the debt is Census's estimate or known to be short", () => {
    // Memphis 2024: the debt is Census's estimate; Louisville: debt understated in 2022–2023.
    expect(words(debtCard("tn/memphis"))).not.toMatch(/(more|less) than the end of fiscal/);
    for (const path of ["ky/louisville"]) {
      const records = data.places.find((f) => f.place.slug === path)?.records ?? [];
      const debtOnly = records.some((r) =>
        r.understates?.some((u) => u.field === "debtOutstanding"),
      );
      if (!debtOnly) continue;
      expect(answer(path), path).toContain('class="compare-tap"');
    }
  });

  it("points to a latest-year note on a large one-year change, and to the pass-through tax", () => {
    expect(words(answer("ct/bridgeport"))).toContain("figures changes sharply in fiscal 2024");
    expect(words(answer("mn/minneapolis"))).not.toContain("changes sharply");
    expect(words(page("mn"))).toMatch(
      /Corporate income taxes[^.]*?Likely includes the state's pass-through entity tax, from fiscal 2022/,
    );
    expect(words(page("tx"))).not.toContain("pass-through entity tax, from");
  });

  it("says a state's Census debt is more than its general obligation debt", () => {
    expect(words(debtCard("mn"))).toContain("larger than the state's general obligation debt");
    expect(words(debtCard("mn/state-and-local"))).not.toContain("general obligation debt");
  });
});

describe("federal money on city pages (QA cities-a I7, I8; cities-b rows 1–3)", () => {
  const federal = (path: string): string => {
    const html = joinPlace(pages, path);
    const at = html.indexOf('id="federal-money"');
    // Up to the next page section: the program list inside is a section of its own.
    return html.slice(at, html.indexOf('<section class="section"', at));
  };

  it("cites the city's own population file, never the state totals", () => {
    for (const f of data.places.filter((p) => p.place.kind === "city")) {
      const block = federal(f.place.slug);
      if (block === "") continue;
      expect(block, f.place.slug).not.toContain("NST-EST2025");
      expect(block, f.place.slug).toContain("SUB-EST2025");
    }
  });

  it("says how much of a capital's awards went to state agencies, and where pass-through is counted", () => {
    let capitals = 0;
    for (const f of data.places.filter((p) => p.place.kind === "city")) {
      const flows = data.flows.byPlace.get(f.place.id) as
        { byRecipient?: { stateCapital?: boolean } } | undefined;
      if (flows?.byRecipient?.stateCapital !== true) continue;
      capitals += 1;
      const text = words(federal(f.place.slug));
      expect(text, f.place.slug).toMatch(
        /is [A-Z][\w ]+'s capital: \$[\d.]+ (billion|million) of this \((under 1|\d+)%\) went to state agencies based here/,
      );
      expect(text, f.place.slug).toContain("which in a state capital is here");
    }
    expect(capitals).toBe(20);
    expect(words(federal("nc/raleigh"))).toContain(
      "so the amount per resident isn't money residents receive",
    );
    expect(words(federal("nc/raleigh"))).toContain(
      "This may miss awards recorded under other names",
    );
  });
});

describe("dates (polish pass, December 2026)", () => {
  it("are written out in words on every page, never as ISO dates, though the data keeps ISO", () => {
    const found: string[] = [];
    for (const p of pages) {
      // Most pages have no such digits at all: only those are read word by word.
      if (!/\d{4}-\d{2}-\d{2}/.test(p.html)) continue;
      const body = p.html.slice(p.html.indexOf("<body"));
      // Visible words only: no tags, attributes, scripts or the fingerprints' digits.
      const text = words(body.replace(/<script[\s\S]*?<\/script>/g, ""));
      const at = text.search(/\b\d{4}-\d{2}-\d{2}\b/);
      if (at >= 0) found.push(`/${p.path}/: ${text.slice(Math.max(0, at - 40), at + 20)}`);
    }
    expect(found).toEqual([]);
  }, 60_000);
});
