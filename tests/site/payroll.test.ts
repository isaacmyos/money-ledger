// The payroll layer of the Workforce tab and its pages (site/pages/payroll.ts), rendered from the
// real data: what the tab shows, that every agency, large division and job title has its page and
// every link among them resolves, the reader-text rules (dates in words, "per resident" never
// "per person", no annualized March payroll), no names or IDs, and the line a place without a
// payroll file shows. Ask AI's get_workforce reads the same file and passes the number check.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { validatePayrollFile } from "../../schema/payroll.ts";
import { askData } from "../../site/ask/facts.ts";
import { memoryFacts } from "../../site/ask/handler.ts";
import { isError, type Facts } from "../../site/ask/tools/define.ts";
import { runTool } from "../../site/ask/tools/index.ts";
import { allowedFrom, checkNumbers } from "../../site/ask/verify.ts";
import { loadSiteData } from "../../site/load.ts";
import type { SiteData } from "../../site/pages/data.ts";
import {
  DIVISION_PAGE_MIN,
  JOBS_FOLD,
  PAYROLL_BUDGET,
  pagePlan,
} from "../../site/pages/payroll.ts";
import { renderPlace } from "../../site/pages/place-tabs.ts";
import { gunzipSync, gzipSync } from "node:zlib";
import { layerFiles } from "../../site/pages/extras-data.ts";
import { capture, entryOf, firstOf, lastOf } from "../../shared/must.ts";
import { readValidated } from "../../shared/read-json.ts";

const ROOT = join(import.meta.dirname, "..", "..");
let data: SiteData;
let pages: Map<string, string>;
// A place that will stay without a payroll file: Milwaukee, whose portal turns away automated
// collection (a recorded gap in data/gaps.json).
let mke: Map<string, string>;
let facts: Facts;
/**
 * Each payroll place's Workforce pages, by place id, gzipped: held as text they were most of this
 * file's memory (every payroll place's up to 200 pages). workforceOf gives back [path, html].
 */
const workforce = new Map<string, Buffer>();
const workforceOf = (id: string): (readonly [string, string])[] => {
  const zipped = workforce.get(id);
  if (zipped === undefined) throw new Error(`No Workforce pages for ${id}`);
  const parsed: unknown = JSON.parse(gunzipSync(zipped).toString("utf8"));
  if (!Array.isArray(parsed)) throw new Error(`Workforce pages for ${id} are not a list`);
  return parsed.map((e) => {
    if (!Array.isArray(e) || typeof e[0] !== "string" || typeof e[1] !== "string")
      throw new Error(`Workforce pages for ${id}: not [path, html]`);
    return [e[0], e[1]] as const;
  });
};
const file = readValidated(join(ROOT, "data", "payroll", "27.json"), validatePayrollFile);

/** Visible words: no tags, scripts or attribute values. */
const text = (html: string) =>
  html
    .replace(/<script[\s\S]*?<\/script>/g, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&#(\d+);/g, (_m, d: string) => String.fromCharCode(Number(d)))
    .replace(/&#x([0-9a-f]+);/gi, (_m, h: string) => String.fromCharCode(parseInt(h, 16)))
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&");

beforeAll(async () => {
  data = await loadSiteData(join(ROOT, "data"));
  const mn = data.places.find((f) => f.place.id === "27")!;
  pages = new Map(renderPlace(data, mn).map((p) => [p.path, p.html]));
  const milwaukee = data.places.find((f) => f.place.id === "5553000")!;
  mke = new Map(renderPlace(data, milwaukee).map((p) => [p.path, p.html]));
  facts = memoryFacts(askData(data));
  // Every place with a payroll file, rendered once here for the tests that check them all (the
  // size budget, the unpublished fields): each place's Workforce tab and its up to 200 pages.
  // That is most of this file's work and grows with every place added, so it sits in this hook,
  // with its long timeout, rather than in a test under vitest's 5-second default.
  for (const id of layerFiles(data, "payroll").keys()) {
    const f = data.places.find((x) => x.place.id === id)!;
    const base = `${f.place.slug}/workforce`;
    const all =
      id === "27" ? [...pages] : renderPlace(data, f).map((x) => [x.path, x.html] as const);
    const own = all.filter(([path]) => path === base || path.startsWith(`${base}/`));
    workforce.set(id, gzipSync(JSON.stringify(own), { level: 1 }));
  }
}, 120_000);

describe("the Workforce tab with a payroll file", () => {
  it("leads with the payroll's key figures and keeps Census as the comparison", () => {
    const html = entryOf(pages, "mn/workforce");
    const t = text(html);
    const y = lastOf(file.years);
    expect(t).toContain("60,373");
    expect(t).toContain("$85,796");
    expect(t).toContain("Median full-time salary");
    expect(t).toContain("Of wages were overtime");
    expect(t).toContain("Years since hire");
    expect(t).toContain("Full-time salary");
    expect(t).toContain("Schedule");
    expect(t).toContain("Most overtime, by agency");
    expect(t).toContain("By year");
    expect(t).toContain("Compared with Census");
    expect(t).toContain("How Minnesota compares with other states");
    expect(t).toContain("Age isn't in the state's files");
    expect(t).toContain("Benefits aren't in the payroll files");
    expect(t).toContain(`Payroll, ${y.label}`);
    // The payroll layer's own stylesheet, and only one h1.
    expect(html).toContain('href="/payroll.css"');
    expect(html.match(/<h1\b/g)?.length).toBe(1);
  });

  it("gives every agency a page, and the largest divisions and titles within the budget", () => {
    const L = file.latest;
    const plan = pagePlan(file);
    for (const a of L.agencies) {
      expect(pages.has(`mn/workforce/agency/${a.id}`), a.name).toBe(true);
      for (const d of a.divisions ?? [])
        expect(pages.has(`mn/workforce/agency/${a.id}/${d.id}`), d.name).toBe(
          d.n >= DIVISION_PAGE_MIN,
        );
    }
    for (const j of L.jobs)
      expect(pages.has(`mn/workforce/job/${j.id}`), j.name).toBe(plan.jobs.has(j.id));
    // The largest titles have pages; every title is a row on the list.
    const largest = [...L.jobs].sort((a, b) => b.n - a.n).slice(0, plan.jobs.size);
    expect(new Set(largest.map((j) => j.id))).toEqual(plan.jobs);
    expect(plan.jobs.size).toBeGreaterThan(50);
    expect(pages.has("mn/workforce/jobs")).toBe(true);
    const list = entryOf(pages, "mn/workforce/jobs");
    // Every title is a row; past the first JOBS_FOLD they wait behind "Show all".
    expect(list.match(/<tr><th scope="row">/g)?.length).toBe(L.jobs.length);
    expect(list).toContain('<table class="st-table pr-table pr-folded" id="pr-jobs-table">');
    // The stylesheet folds at the same row as the page says.
    expect(readFileSync(join(ROOT, "site", "ui", "payroll.css"), "utf8")).toContain(
      `tr:nth-child(n + ${JOBS_FOLD + 1})`,
    );
    expect(list).toContain(`Show all ${L.jobs.length.toLocaleString("en-US")} job titles`);
    expect(list).toContain('src="/payroll.js"');
  });

  it("links only to pages that exist", () => {
    const missing = new Set<string>();
    for (const [path, html] of pages) {
      if (!path.startsWith("mn/workforce")) continue;
      for (const m of html.matchAll(/href="\/(mn\/workforce[^"#?]*)\/"/g))
        if (!pages.has(capture(m, 1))) missing.add(`${path} -> ${m[1]}`);
    }
    expect([...missing].slice(0, 10)).toEqual([]);
  });

  it("follows the reader-text rules on every payroll page", () => {
    for (const [path, html] of pages) {
      if (!path.startsWith("mn/workforce")) continue;
      const t = text(html);
      expect(t, path).not.toMatch(/\b\d{4}-\d{2}-\d{2}\b/);
      expect(t, path).not.toMatch(/per person/);
      expect(t, path).not.toMatch(/\b\d{12}\b/);
      expect(html, path).not.toMatch(/style="/);
      expect(html, path).not.toMatch(/<script>(?!<\/script>)/);
    }
  });

  it("shows an agency's histograms, divisions, job titles and its years", () => {
    const a = file.latest.agencies.find((x) => x.divisions !== null && x.divisions.length > 3)!;
    const t = text(entryOf(pages, `mn/workforce/agency/${a.id}`));
    expect(t).toContain(a.name);
    expect(t).toContain("Years since hire");
    expect(t).toContain("Job titles");
    expect(t).toContain("divisions");
    expect(t).toContain("fiscal 2016");
    const j = firstOf(file.latest.jobs);
    const jt = text(entryOf(pages, `mn/workforce/job/${j.id}`));
    expect(jt).toContain("Where they work");
    expect(jt).toContain(firstOf(j.agencies).name);
  });
});

describe("size budget", () => {
  it(`keeps every place's payroll pages within ${PAYROLL_BUDGET.files} files and ${PAYROLL_BUDGET.bytes / 1e6} MB`, () => {
    // Every place with a payroll file, as the build renders it. The build adds link-preview tags
    // to each page's head later (site/seo/), counted here as 2 KB a page.
    const payroll = layerFiles(data, "payroll");
    expect(payroll.size).toBeGreaterThan(0);
    for (const id of payroll.keys()) {
      const f = data.places.find((x) => x.place.id === id)!;
      const own = workforceOf(id);
      const bytes = own.reduce((s, [, html]) => s + Buffer.byteLength(html) + 2048, 0);
      expect(own.length, f.place.name).toBeLessThanOrEqual(PAYROLL_BUDGET.files);
      expect(bytes, f.place.name).toBeLessThanOrEqual(PAYROLL_BUDGET.bytes);
      if (id === "27") expect(bytes).toBeLessThanOrEqual(PAYROLL_BUDGET.targetBytes);
    }
  });

  it("keeps Ask AI's summary compact: every agency, and only the leading job titles", () => {
    const place = facts.place("27")!;
    const p = place.payroll!;
    expect(p.agencies.length).toBe(file.latest.agencies.length);
    expect(p.jobs.length).toBeLessThanOrEqual(200);
    expect(p.jobTitles).toBe(file.latest.jobs.length);
    expect(JSON.stringify(place).length).toBeLessThan(250_000);
  });
});

describe("fields a file doesn't publish", () => {
  it("are left out or said not to be published, never shown as zero, on every place's pages", () => {
    const payroll = layerFiles(data, "payroll");
    const seen = new Set<string>();
    for (const [id, p] of payroll) {
      const f = data.places.find((x) => x.place.id === id)!;
      const own = workforceOf(id);
      for (const [path, html] of own) {
        const t = text(html.slice(html.indexOf("<main"), html.indexOf("</main>")));
        // The payroll layer only: the Census comparison, the notes on what the files can't show
        // (in the publisher's words) and Census's section have their own words.
        const ends = ['id="pr-compare"', "What the payroll files can&#39;t show", 'id="pr-census"']
          .map((m) => html.indexOf(m))
          .filter((i) => i >= 0);
        const pay =
          ends.length === 0 ? t : text(html.slice(html.indexOf("<main"), Math.min(...ends)));
        const where = `${p.name} ${path}`;
        if (!p.fields.temporary) expect(pay, where).not.toMatch(/are in temporary/);
        if (!p.fields.payRates)
          expect(pay, where).not.toMatch(/Full-time salary|No full-time positions|Highest-paid/);
        if (!p.fields.hireDates) expect(pay, where).not.toMatch(/Years since hire/);
        if (p.fields.schedule.kind === "none") expect(pay, where).not.toMatch(/Full-time \d/);
        if (p.fields.schedule.kind === "proxy") {
          expect(pay, where).not.toMatch(/Intermittent and other/);
          if (p.fields.schedule.labels.partTime === null)
            expect(pay, where).not.toMatch(/Part-time/);
        }
        // No unpublished figure as a measured zero: no "$0" in a file without wages (a chart axis's
        // "$0" tick and the salary histogram's "$0K" bin are scales, not figures), and nothing
        // about wages or overtime where the file has none. A $0 for a field the file publishes
        // (a title with no overtime) is a measurement and stays.
        expect(pay, where).not.toMatch(
          /(?<![\d,.])1 (employees|people|agencies|job titles|positions)\b/,
        );
        // A file with no pay at all shows no pay figure, label or stand-in.
        if (!p.fields.payRates && !p.fields.wages)
          expect(pay, where).not.toMatch(
            /Full-time positions|Salaries of \$150,000|Average full-time salary|No pay rate published|what they're paid|wages paid in the year/,
          );
        // A count whose day isn't published never prints one.
        if (p.fields.headcount.kind === "date" && p.fields.headcount.stated === false) {
          const [yy, mm, dd] = lastOf(p.years).headcountDate.split("-").map(Number);
          const day = new Date(Date.UTC(yy!, mm! - 1, dd)).toLocaleDateString("en-US", {
            month: "long",
            day: "numeric",
            timeZone: "UTC",
          });
          expect(pay, where).not.toContain(day);
          expect(pay, where).not.toMatch(/last day|Employees on |on the payroll on/);
          const labels = [...html.matchAll(/class="pop-label">([^<]*)</g)].map((m) => m[1]);
          expect(labels.join(" | "), `${where} popover labels`).not.toContain(day);
        }
        if (!p.fields.wages) expect(pay, where).not.toMatch(/\$0(?![\dK.,])(?!\s+\$)/);
        if (!p.fields.wages)
          expect(pay, where).not.toMatch(
            /Wages paid in|Wages paid each year|Paid to them|People paid in|Paid \$100K|Paid \$150,000|in wages\)|Overtime share|Of wages were overtime|Most overtime/,
          );
        if (!(p.fields.wages && p.fields.payTypes))
          expect(pay, where).not.toMatch(
            /Most overtime|Overtime share|Of wages were overtime|in overtime|Other pay/,
          );
        // A whole-year headcount never reads as one day's: no "December 31", no "last day", no
        // "on the payroll on" (popover labels included: they are read from the page's HTML too).
        if (p.fields.headcount.kind === "year") {
          const day = /last day|December 31|June 30|September 30|Employees on |on the payroll on/;
          // The publisher's own definitions and notes may explain why there's no one-day count
          // ("who was on the payroll on June 30 can't be told"): only the page's words are checked.
          const own = [
            ...Object.values(p.definitions),
            ...p.notes,
            ...p.gaps.map((g) => g.text),
            ...p.coverage.includes,
            ...p.coverage.excludes,
          ]
            .flatMap((t) => t.split(/(?<=\.) /))
            .map((t) => t.replace(/\.$/, ""))
            .filter((t) => t.length >= 15);
          const words = own.reduce((acc, t) => acc.split(t).join(" "), pay.replace(/\s+/g, " "));
          expect(words, where).not.toMatch(day);
          // Figures' popover labels too ("Wages paid in 2025 to the people..."); a source's own
          // period ("January 1 to December 31, 2025") is a span, not a headcount date.
          const labels = [...html.matchAll(/class="pop-label">([^<]*)</g)].map((m) => m[1]);
          expect(labels.join(" | "), `${where} popover labels`).not.toMatch(day);
        }
        // A card's caption offers bars to tap only when that card draws some.
        for (const [, cardHtml] of html.matchAll(
          /<section class="card[^"]*pr-org"([\s\S]*?)<\/section>/g,
        ))
          if (cardHtml!.includes("Hover or tap any bar"))
            expect(cardHtml, where).toMatch(/class="(hist|mix)-bar"/);
        // A file that counts something other than people (New York's filled positions) says so.
        if (p.labels.headcount !== undefined)
          expect(pay, where).not.toMatch(
            /\bEmployees (on|in|counted)\b|\b\d[\d,]* employees\b|people each/,
          );
        // The publisher's own groupings are marked, never ranked among the agencies.
        for (const g of p.groupings ?? []) {
          const name = p.latest.agencies.find((a) => a.id === g.agency)!.name;
          expect(pay, where).not.toContain(`most at ${name}`);
        }
        if (p.labels.job.one !== "job title") expect(pay, where).not.toMatch(/job title/i);
        // (A unit's own name, "Compliance Division", is the publisher's, not a label.)
        if (p.labels.division.one !== "division") {
          const names = p.latest.agencies.flatMap((g) => [
            g.name,
            ...(g.divisions ?? []).map((d) => d.name),
          ]);
          const bare = names
            .sort((x, y) => y.length - x.length)
            .reduce((t, n) => t.split(n).join(" "), pay);
          expect(bare, where).not.toMatch(/\bdivisions?\b/i);
        }
      }
      const tab = text(own.find(([path]) => path === `${f.place.slug}/workforce`)![1]);
      const missing = [
        !p.fields.wages,
        p.fields.wages && !p.fields.payTypes,
        !p.fields.payRates,
        !p.fields.hireDates,
        p.fields.schedule.kind === "none",
        !p.fields.temporary,
      ].some(Boolean);
      // The sentence names exactly the absent fields: a file with rates but no schedule
      // (Louisville) is never said to publish no pay rates.
      if (p.fields.ratesWithoutSchedule === true) {
        expect(tab, p.name).toMatch(
          /publishes pay rates but no (.*, )?(no )?full- or part-time field/,
        );
        expect(tab, p.name).not.toMatch(/no pay rates|No pay rate published/);
      }
      if (p.fields.payRates) expect(tab, p.name).not.toMatch(/no pay rates/);
      if (p.fields.hireDates) expect(tab, p.name).not.toMatch(/no hire dates/);
      if (p.fields.temporary) expect(tab, p.name).not.toMatch(/no appointment type/);
      if (p.fields.wages) expect(tab, p.name).not.toMatch(/no wages paid/);
      // (A stand-in schedule is said to stand in for a field the file doesn't have.)
      if (p.fields.schedule.kind === "published")
        expect(tab, p.name).not.toMatch(/no full- or part-time field/);
      if (p.fields.headcount.kind === "date" && p.fields.headcount.stated === false) {
        const sn = p.fields.headcount.snapshot;
        if (sn === undefined)
          expect(tab, p.name).toMatch(
            /counted once a year; the (City|State) doesn't publish the date/,
          );
        else {
          // A list the publisher keeps on a cadence, read once a year: said as what it is.
          expect(tab, p.name).toMatch(/lists its employees each \w+ and doesn't publish the day/);
          expect(tab, p.name).toContain(`'s ${sn.name} of `);
          expect(tab, p.name).not.toMatch(/counted once a year|the \d{4} count/);
        }
      }
      // A roster the publisher replaces: dated by its update (or the day read), with its cadence,
      // never "counted once a year".
      const hc = p.fields.headcount;
      if (hc.kind === "roster") {
        const [yy, mm, dd] = lastOf(p.years).headcountDate.split("-").map(Number);
        const day = new Date(Date.UTC(yy!, mm! - 1, dd)).toLocaleDateString("en-US", {
          month: "long",
          day: "numeric",
          year: "numeric",
          timeZone: "UTC",
        });
        const how = hc.updated === "read" ? "as read on" : "last updated";
        const plain = tab.replace(/\u00a0/g, " ");
        if (hc.asOf === undefined) expect(plain, p.name).toContain(`roster ${how} ${day}`);
        else {
          // A month-only date leads; the day it went up follows as a secondary fact.
          const month = new Date(`${hc.asOf}-01T00:00:00Z`).toLocaleDateString("en-US", {
            month: "long",
            year: "numeric",
            timeZone: "UTC",
          });
          expect(plain, p.name).toContain(
            `roster as of ${month}, ${hc.updated === "read" ? "read on" : "published"} ${day}`,
          );
          expect(plain, p.name).not.toContain(`last updated ${day}`);
        }
        if (hc.cadence === "annual")
          expect(plain, p.name).toContain("replaces its roster each year");
        expect(tab, p.name).toMatch(/replaces its roster (each|every|from|twice)/);
        expect(tab, p.name).not.toMatch(/counted once a year|on the last day of/i);
      }
      // Pay to date (a roster's year-to-date gross): "so far in 2026, through <date>", never a
      // year's wages, on every page of the place.
      if (p.fields.payToDate === true) {
        const yy = lastOf(p.years).year;
        expect(tab, p.name).toMatch(new RegExp(`so far in (calendar |fiscal )?${yy}, through`));
        for (const [path, html] of own) {
          const t = text(html).replace(/\u00a0/g, " ");
          expect(t, path).not.toMatch(
            /Wages paid in|Median wages paid|[Pp]aid (to them )?in (calendar |fiscal )?\d{4}|wages for the|the year's, paid/,
          );
        }
      }
      // The District: its own words, and the Census caveat said on the page.
      if (/^District\b/.test(p.name)) {
        expect(tab, p.name).toContain("the District's roster");
        expect(tab, p.name).not.toMatch(
          /(?<!Office of )\bthe State\b|State of District|District of Columbia's state government/,
        );
        expect(tab, p.name).toContain("Neither DCHR nor Census says why");
      }
      // A publisher named for a plural noun takes a bare apostrophe.
      expect(tab, p.name).not.toMatch(/(Resources|Services|Affairs)'s/);
      // No job level: no list or pages of job titles, and the sentence says so once.
      if (p.fields.jobs === false) {
        expect(tab, p.name).toMatch(/no job titles/);
        expect(
          own.some(([path]) => /\/workforce\/(jobs|job)(\/|$)/.test(path)),
          p.name,
        ).toBe(false);
        expect(tab, p.name).not.toMatch(/Job titles \d|see every one/);
      }
      // A count on a day the publisher names, not the year's last, never says "last day".
      if (p.fields.headcount.kind === "date" && p.fields.headcount.stated !== false)
        if (p.years.some((y) => y.headcountDate !== y.periodEnd))
          for (const [path, html] of own)
            expect(text(html), path).not.toMatch(
              /last day of (the|each) (year|calendar year|fiscal year)/,
            );
      if ((p.groupings ?? []).length > 0) {
        expect(tab, p.name).toContain("grouping, not an agency");
        const real = p.latest.agencies.length - p.groupings!.length;
        expect(tab, p.name).toContain(`${real} agencies`);
      }
      // A yearly average with no count day: said as an average, never a count or a day.
      if (p.fields.headcount.kind === "average") {
        expect(tab, p.name).toContain(`as ${p.fields.headcount.by} reports them`);
        expect(tab, p.name).toContain("not a count on any day");
        for (const [path, html] of own) {
          const at = html.indexOf('id="pr-census"');
          expect(text(at < 0 ? html : html.slice(0, at)), path).not.toMatch(
            /counted once a year|last day of|Employees (on|in) /,
          );
        }
      }
      // A year's budgeted positions, with no count day: said as the budget's, never a count.
      if (p.fields.headcount.kind === "budget") {
        expect(tab, p.name).toMatch(/as the (City|State)'s budget lists them/);
        // The payroll layer only: Census's section below has its own words.
        for (const [path, html] of own) {
          const at = html.indexOf('id="pr-census"');
          expect(text(at < 0 ? html : html.slice(0, at)), path).not.toMatch(
            /counted once a year|last day of|Employees (on|in) /,
          );
        }
      }
      // A file that counts something other than people says so in its privacy note too.
      if (p.labels.headcount !== undefined)
        expect(p.suppression.note, p.name).toContain(`fewer than 3 ${p.labels.headcount.many}`);
      // A file with no pay-type split never claims to check overtime.
      if (!p.fields.payTypes) expect(tab, p.name).not.toMatch(/wages and overtime equal/);
      // One year (or one roster): no trend, no change from or since an earlier year, no range.
      if (p.years.length === 1) {
        const y = String(firstOf(p.years).year);
        expect(tab, p.name).not.toMatch(new RegExp(`(since|than|as) ${y}\\b`));
        expect(tab, p.name).not.toMatch(/(\d+%) to \1|each year since|About the same as/);
        expect(
          own.find(([path]) => path === `${f.place.slug}/workforce`)![1],
          p.name,
        ).not.toContain('id="pr-trend"');
      }
      if (missing)
        expect(tab, p.name).toMatch(
          /(payroll )?file (from [^.<]+ )?publishes (no |salaries but no |pay rates but no |gross pay only, with no )/,
        );
      seen.add(p.name);
    }
    expect(seen.size).toBe(payroll.size);
  });
});

describe("the payroll pages read once, link onward and don't repeat themselves", () => {
  it("never shows the same figure twice at the top of a tab", () => {
    for (const id of workforce.keys()) {
      const own = workforceOf(id);
      const f = data.places.find((x) => x.place.id === id)!;
      const html = own.find(([path]) => path === `${f.place.slug}/workforce`)![1];
      // The key figures' labels, and the org card's: no label in both.
      const kpi = [...html.matchAll(/class="kpi-label">([^<]*)</g)].map((m) => m[1]);
      const org = html.slice(html.indexOf('id="pr-all"'), html.indexOf('id="pr-all"') + 20_000);
      const stats = [...org.matchAll(/<dt>([^<]*)<\/dt>/g)].map((m) => m[1]);
      expect(
        stats.filter((l) => kpi.includes(l)),
        f.place.slug,
      ).toEqual([]);
      // Every sentence that opens a list names something to open.
      expect(text(html), f.place.slug).not.toMatch(/for its \./);
    }
  });

  it("names an agency once at the top of its page, and links to what it paid", () => {
    const page = entryOf(pages, "mn/workforce/agency/human-services-dept");
    expect(page).toContain('<h2 class="card-h" id="pr-agency-title">At a glance</h2>');
    // The agency's joined page (pages/agencies.ts), which has who it paid, its budget and audits.
    expect(page).toContain(
      '<a href="/mn/agencies/department-of-human-services/">Everything the site has on it</a>',
    );
    // A grouping isn't an agency and has no payments of its own.
    for (const [path, html] of workforceOf("36"))
      if (path.includes("/agency/multiple-agencies"))
        expect(html, path).not.toMatch(/Who it paid|Everything the site has on it/);
  });
});

describe("a Workforce tab without a payroll file", () => {
  it("keeps Census's view and says why the city's payroll isn't here", () => {
    expect(layerFiles(data, "payroll").has("5553000")).toBe(false);
    const t = text(entryOf(mke, "wi/milwaukee/workforce"));
    expect(t).toContain("March payroll, a one-month figure");
    expect(t).toContain("Why there's no payroll file here");
    // Said at the top too, linked to the reason.
    expect(mke.get("wi/milwaukee/workforce")).toContain(
      'isn\'t on this site: <a href="#why-payroll">why</a>',
    );
    expect(t).toContain("the portal doesn't allow automated collection");
    expect(t).not.toContain("How Milwaukee compares with other cities");
    expect([...mke.keys()].some((k) => k.startsWith("wi/milwaukee/workforce/"))).toBe(false);
  });
});

describe("breakdowns by county, bargaining unit and tier", () => {
  it("puts Minnesota's three side by side on the Workforce tab, with what isn't listed said", () => {
    const html = entryOf(pages, "mn/workforce");
    const t = text(html);
    // Two columns: branch above county, beside the bargaining units.
    expect(html).toMatch(
      /<div class="g2"><div class="stack"><section class="card kcard" id="pr-by-tier"[\s\S]*?id="pr-by-county"[\s\S]*?<\/div><section class="card kcard" id="pr-by-union"/,
    );
    for (const title of [
      "By branch of government",
      "By work-location county",
      "By bargaining unit",
    ])
      expect(t).toContain(title);
    const b = file.latest.breakdowns!;
    const ramsey = firstOf(b.county!.rows);
    expect(t).toMatch(new RegExp(`Ramsey\\s+${ramsey.n.toLocaleString("en-US")}`));
    expect(t).toContain("(the file's LOCATION_COUNTY_NAME column)");
    expect(t).toContain(`Show all ${b.county!.rows.length} work-location counties`);
    expect(t).toMatch(/Plus 8 work-location counties with fewer than 3 employees each/);
    expect(t).toContain(
      `No work-location county in the file (${b.county!.unknown!.n.toLocaleString("en-US")} employees)`,
    );
    expect(t).toContain("Not every unit is a union");
    // Folded out-of-state counties of one person are never named.
    expect(t).not.toMatch(/\bWake\b|San Diego|Bernalillo/);
    // Labelled, scrollable tables, and no inline style.
    expect(html).toContain('aria-label="Employees by work-location county, fiscal 2026"');
    expect(html).not.toMatch(/\sstyle=/);
  });

  it("shows San Francisco's organization groups alone, with average pay, and no card where a file has none", () => {
    const tab = (id: string) => workforceOf(id).find(([path]) => path.endsWith("/workforce"))![1];
    const sf = tab("0667000");
    expect(text(sf)).toContain("By organization group");
    expect(sf).toContain('id="pr-by-tier"');
    expect(sf).not.toContain('id="pr-by-county"');
    expect(text(sf)).toContain("Average paid is wages for each person.");
    for (const id of layerFiles(data, "payroll").keys()) {
      if (id === "27" || id === "0667000") continue;
      expect(tab(id), id).not.toContain('id="pr-by-');
    }
  });

  it("answers get_workforce by county or unit, with numbers that pass the check", () => {
    const out = runTool(facts, "get_workforce", {
      place: "Minnesota",
      breakdown: "county",
      breakdown_value: "Hennepin County",
    });
    if (isError(out)) throw new Error(out.error);
    const b = out.breakdown as { is: string; rows: { name: string; employees: number }[] };
    expect(b.is).toBe("work-location county");
    expect(b.rows.map((r) => r.name)).toEqual(["Hennepin"]);
    const said = out.summary.join(" ");
    expect(said).toContain("By work-location county, fiscal 2026");
    expect(said).toContain("Hennepin: 4,455 employees");
    expect(checkNumbers(said, allowedFrom([out])).unsupported).toEqual([]);
    const units = runTool(facts, "get_workforce", {
      place: "Minnesota",
      breakdown: "union",
      limit: 3,
    });
    if (isError(units)) throw new Error(units.error);
    expect((units.breakdown as { rows: unknown[] }).rows).toHaveLength(3);
    expect(checkNumbers(units.summary.join(" "), allowedFrom([units])).unsupported).toEqual([]);
    // A file without the field says so.
    const sf = runTool(facts, "get_workforce", { place: "San Francisco", breakdown: "union" });
    if (isError(sf)) throw new Error(sf.error);
    expect(sf.summary.join(" ")).toContain("has no bargaining unit field");
    expect(sf.breakdowns_available).toEqual([{ breakdown: "tier", is: "organization group" }]);
  });
});

describe("Ask AI: get_workforce", () => {
  it("answers from the payroll file, with summary numbers that pass the number check", () => {
    const out = runTool(facts, "get_workforce", {
      place: "Minnesota",
      job_title: "corrections officer",
      list: "agencies_by_overtime",
    });
    if (isError(out)) throw new Error(out.error);
    expect(out.employees).toBe(60_373);
    expect(out.median_full_time_salary).toBe(85_796);
    const jobs = out.job_title_matches as { name: string }[];
    expect(jobs.map((j) => j.name)).toContain("Corr Officer 2");
    expect(JSON.stringify(out)).not.toMatch(/\b\d{12}\b/);
    const summary = out.summary.join(" ");
    expect(checkNumbers(summary, allowedFrom([out])).unsupported).toEqual([]);
    expect(out.sources.some((s) => s.href === "/mn/workforce/")).toBe(true);
  });

  it("gives a roster's pay to date as pay so far, and dates counts as the file does", () => {
    const il = runTool(facts, "get_workforce", { place: "Illinois", agency: "Human Services" });
    if (isError(il)) throw new Error(il.error);
    const said = il.summary.join(" ");
    expect(said).toContain("pay so far in the year, through December 13, 2026");
    expect(said).toContain("roster last updated December 13, 2026");
    expect(said).not.toMatch(/wages paid during the year|in wages\b|fiscal 2026/);
    expect(il.wages_are).toMatch(/not a whole year's pay/);
    expect(checkNumbers(said, allowedFrom([il])).unsupported).toEqual([]);
    // Austin's count day isn't published: the internal date never shows.
    const aus = runTool(facts, "get_workforce", { place: "Austin" });
    if (isError(aus)) throw new Error(aus.error);
    expect(aus.summary.join(" ")).toContain("doesn't say which day");
    expect(aus.summary.join(" ")).not.toMatch(/2024-09-30|September 30/);
    expect(aus.summary.join(" ")).toContain("publishes no pay figures");
  });

  it("counts New York's filled positions as positions", () => {
    const ny = runTool(facts, "get_workforce", { place: "New York" });
    if (isError(ny)) throw new Error(ny.error);
    const said = ny.summary.join(" ");
    expect(said).toContain("filled positions on the roster last updated");
    expect(said).toContain("twice a year");
    expect(said).not.toMatch(/\d employees/);
    expect(checkNumbers(said, allowedFrom([ny])).unsupported).toEqual([]);
  });

  it("says when a place has no payroll file, and gives Census's count", () => {
    const out = runTool(facts, "get_workforce", { place: "Milwaukee" });
    if (isError(out)) throw new Error(out.error);
    expect(out.payroll_file).toBe(false);
    expect(out.summary.join(" ")).toContain("doesn't allow automated collection");
    expect(out.summary.join(" ")).toContain("Census's survey counted");
  });
});
