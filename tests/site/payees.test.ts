// The payee ledger's pages under the Payees tab (site/pages/payees.ts), rendered from the real
// data: the size budget for every place with a ledger, the table of every payee and its data
// files, payee and agency pages and the links among them, and Ask AI's payee tools, which must
// never surface a person.
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { INDIVIDUALS_LABEL } from "../../schema/checkbook.ts";
import { classifyName } from "../../pipeline/checkbooks/lib/person.ts";
import { askData } from "../../site/ask/facts.ts";
import { memoryFacts } from "../../site/ask/handler.ts";
import { isError, type Facts } from "../../site/ask/tools/define.ts";
import { runTool } from "../../site/ask/tools/index.ts";
import { loadSiteData } from "../../site/load.ts";
import type { SiteData } from "../../site/pages/data.ts";
import {
  CHUNK_ROWS,
  PAYEE_BUDGET,
  PAYEE_PAGES,
  STATIC_ROWS,
  payeeDataFiles,
  payeeLedger,
  payeePlan,
} from "../../site/pages/payees.ts";
import { renderPlace } from "../../site/pages/place-tabs.ts";
import { agencyWords } from "../../site/pages/agency-words.ts";
import { layerFiles } from "../../site/pages/extras-data.ts";
import { capture, entryOf, firstOf, lastOf } from "../../shared/must.ts";
import { z } from "zod";
import { parseJson } from "../../shared/read-json.ts";

const ROOT = join(import.meta.dirname, "..", "..");
let data: SiteData;
let files: Map<string, string>;
let mn: Map<string, string>;
let facts: Facts;

const text = (html: string) =>
  html
    .replace(/<script[\s\S]*?<\/script>/g, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ");

beforeAll(async () => {
  data = await loadSiteData(join(ROOT, "data"));
  files = new Map(payeeDataFiles(data).map((f) => [f.path, f.body]));
  const f = data.places.find((x) => x.place.id === "27")!;
  mn = new Map(renderPlace(data, f).map((p) => [p.path, p.html]));
  facts = memoryFacts(askData(data));
}, 120_000);

/** The table's index and chunks (payees.ts, PayeeIndex and PayeeChunk), as far as these tests read. */
const payeeIndex = z.looseObject({
  count: z.number(),
  chunks: z.number(),
  agencies: z.array(z.tuple([z.string(), z.string()])),
});
const payeeChunk = z.looseObject({ n: z.string(), k: z.string() });

describe("size budget", () => {
  it(`keeps each place's payee layer within ${PAYEE_BUDGET.files} pages and ${PAYEE_BUDGET.bytes / 1e6} MB, and all within ${PAYEE_BUDGET.totalBytes / 1e6} MB`, () => {
    // Every place with a ledger, as the build renders it: the pages under the Payees tab (not
    // the tab itself, which was there before), the table's JSON and Ask AI's payee file. The build
    // adds link-preview tags to each page's head later (site/seo/), counted here as 2 KB a page.
    const ledgers = layerFiles(data, "payees");
    expect(ledgers.size).toBeGreaterThan(0);
    const ask = new Map((askData(data).payees ?? []).map((p) => [p.id, JSON.stringify(p)]));
    let total = 0;
    let max = { name: "", bytes: 0 };
    for (const id of ledgers.keys()) {
      const f = data.places.find((x) => x.place.id === id)!;
      const all =
        id === "27" ? [...mn] : renderPlace(data, f).map((p) => [p.path, p.html] as const);
      const base = `${f.place.slug}/agencies`;
      // The payee pages only: the agency pages under the same tab have their own budget
      // (tests/site/agencies.test.ts).
      const own = all.filter(([path]) => path.startsWith(`${base}/payee`));
      const html = own.reduce((s, [, h]) => s + Buffer.byteLength(h) + 2048, 0);
      const json = [...files]
        .filter(([path]) => path.startsWith(`${base}/`))
        .reduce((s, [, b]) => s + Buffer.byteLength(b), 0);
      const bytes = html + json + Buffer.byteLength(ask.get(id) ?? "");
      expect(own.length, f.place.name).toBeLessThanOrEqual(PAYEE_BUDGET.files);
      expect(bytes, f.place.name).toBeLessThanOrEqual(PAYEE_BUDGET.bytes);
      total += bytes;
      if (bytes > max.bytes) max = { name: f.place.name, bytes };
    }
    console.log(
      `Payee layer: ${(total / 1e6).toFixed(1)} MB in all; largest ${max.name}, ${(max.bytes / 1e6).toFixed(2)} MB`,
    );
    expect(total).toBeLessThanOrEqual(PAYEE_BUDGET.totalBytes);
  }, 400_000);
});

describe("Minnesota's payee pages", () => {
  it("has the table of every payee, with the largest drawn in the page and the rest in chunks", () => {
    const html = entryOf(mn, "mn/agencies/payees");
    expect(html).toContain('<script src="/payees.js" defer></script>');
    expect(html).toContain('class="pe"');
    expect(
      (
        html.match(
          /<tr><th scope="row"><a class="pe-nm"|<tr><th scope="row"><span class="pe-nm"/g,
        ) ?? []
      ).length,
    ).toBe(STATIC_ROWS);
    const t = text(html);
    expect(t).toContain("Every payee");
    expect(t).toContain("BLUE PLUS");
    expect(t).toContain(INDIVIDUALS_LABEL);
    expect(t).toContain("Who each agency paid");
    const index = parseJson(
      entryOf(files, "mn/agencies/payees/data/index.json"),
      payeeIndex,
      "index",
    );
    const l = payeeLedger(data, "27")!;
    expect(index.count).toBe(l.payees.length);
    expect(index.chunks).toBe(Math.ceil(l.payees.length / CHUNK_ROWS));
    let rows = 0;
    for (let k = 0; k < index.chunks; k++)
      rows += parseJson(entryOf(files, `mn/agencies/payees/data/p${k}.json`), payeeChunk, `p${k}`).k
        .length;
    expect(rows).toBe(l.payees.length);
    for (const [id] of index.agencies)
      expect(files.has(`mn/agencies/payees/data/a/${id}.json`)).toBe(true);
  });

  it(`gives the ${PAYEE_PAGES} largest payees pages, and every link among them resolves`, () => {
    const l = payeeLedger(data, "27")!;
    const plan = payeePlan(l);
    expect(plan.payees.size).toBe(PAYEE_PAGES);
    const blue = text(entryOf(mn, `mn/agencies/payee/${entryOf(plan.payees, 0)}`));
    expect(blue).toContain("By year");
    expect(blue).toContain("Department of Human Services");
    for (const [path, html] of mn) {
      if (!path.startsWith("mn/agencies")) continue;
      for (const m of html.matchAll(/href="\/(mn\/agencies\/[^"?#]*)\/(?:[?#][^"]*)?"/g))
        expect(mn.has(capture(m, 1)), `${path} links to /${m[1]}/`).toBe(true);
    }
  });

  it("links the tab's tables to the new pages", () => {
    const tab = entryOf(mn, "mn/agencies");
    expect(tab).toContain('href="/mn/agencies/payees/"');
    // An agency the crosswalk joins opens its own page (pages/agencies.ts), which links on to who
    // it paid; one it doesn't, the table filtered to it.
    expect(tab).toContain('href="/mn/agencies/department-of-human-services/"');
    expect(tab).toMatch(/href="\/mn\/agencies\/payees\/\?agency=[a-z0-9-]+#pe-all"/);
  });

  it("names no person in any data file", () => {
    for (const [path, body] of files) {
      if (!/\/p\d+\.json$/.test(path)) continue;
      const c = parseJson(body, payeeChunk, path);
      const rows = c.n.split("\n").map((n, j) => [n, c.k[j]] as const);
      expect(
        rows.filter((r) => {
          const v = classifyName(r[0]);
          // A reviewed government may carry a word read as a given name ("MO DOT").
          return (
            v.kind === "person" && !(r[1] === "g" && ["given_name", "initial"].includes(v.rule))
          );
        }),
        path,
      ).toEqual([]);
    }
  }, 120_000);
});

describe("Ask AI's payee tools", () => {
  it("search_payees finds any payee by name, with yearly amounts and a page", () => {
    const r = runTool(facts, "search_payees", { place: "Minnesota", query: "medica" });
    expect(isError(r)).toBe(false);
    const m = (r as unknown as { matches: { payee: string; page: string }[] }).matches;
    expect(m.length).toBeGreaterThan(0);
    expect(firstOf(m).payee).toContain("MEDICA");
    expect(firstOf(m).page).toMatch(/^\/mn\/agencies\//);
    // A small payee, far below the checkbook file's top 100, is found too.
    const l = payeeLedger(data, "27")!;
    const small = lastOf(l.payees)[0];
    const r2 = runTool(facts, "search_payees", { place: "Minnesota", query: small });
    expect((r2 as unknown as { match_count: number }).match_count).toBeGreaterThan(0);
  });

  it("agency_payees lists who an agency paid", () => {
    const r = runTool(facts, "agency_payees", { place: "Minnesota", agency: "Human Services" });
    expect(isError(r)).toBe(false);
    const x = r as unknown as { agency: string; largest_payees: { payee: string }[] };
    expect(x.agency).toBe("Department of Human Services");
    expect(firstOf(x.largest_payees).payee).toBe("BLUE PLUS");
  });

  it("never surfaces a person", () => {
    for (const q of ["john", "smith", "mary", "md", "dds"]) {
      const r = runTool(facts, "search_payees", { place: "Minnesota", query: q });
      const m = (r as { matches?: { payee: string }[] }).matches ?? [];
      expect(
        m.filter((x) => classifyName(x.payee).kind === "person"),
        q,
      ).toEqual([]);
    }
  });
});

describe("Kansas City's cost centers", () => {
  // The City's file names cost centers, not departments (data/checkbooks/2938000.json,
  // agencyUnit): the pages call them that and say why, once.
  it("calls the rows cost centers on the Payees tab, its pages and the Overview", () => {
    const f = data.places.find((x) => x.place.id === "2938000")!;
    const pages = new Map(renderPlace(data, f).map((p) => [p.path, p.html]));
    const base = `${f.place.slug}/agencies`;
    const tab = text(entryOf(pages, base));
    expect(tab).toContain("Cost centers and payees");
    expect(tab).toContain("Every cost center");
    expect(tab).toContain("It doesn't say which department each cost center belongs to");
    expect(tab).not.toMatch(/Every department|Departments and payees/);
    const table = text(entryOf(pages, `${base}/payees`));
    expect(table).toContain("Every cost center");
    expect(table).toContain("Who each cost center paid");
    expect(text(entryOf(pages, f.place.slug))).toMatch(
      /by [\d,]+ cost centers, from the checkbook/,
    );
  });

  it("Ask AI's tools call them cost centers too, and say why", () => {
    const kc = { place: "2938000" };
    const book = runTool(facts, "get_checkbook", kc);
    expect(isError(book)).toBe(false);
    expect(book.payers_are).toBe("cost centers");
    expect(book.payers_note).toMatch(/doesn't say which department each cost center/);
    const summary = (book.summary as string[]).join(" ");
    expect(summary).toMatch(/by [\d,]+ cost centers\. The cost center that paid the most was /);
    expect(summary).not.toMatch(/agenc|department/i);
    const snow = runTool(facts, "agency_payees", { ...kc, agency: "Snow And Ice Removal" });
    expect(snow.agency).toBe("Snow And Ice Removal");
    expect(snow.payer_is_a).toBe("cost center");
    const none = runTool(facts, "agency_payees", { ...kc, agency: "zzzz" });
    expect(none.error).toMatch(/^No cost center of Kansas City/);
    // Elsewhere the words stay a state's agencies and a city's departments.
    expect(runTool(facts, "get_checkbook", { place: "Minnesota" }).payers_are).toBe("agencies");
    expect(runTool(facts, "get_checkbook", { place: "0455000" }).payers_are).toBe("departments");
    expect(runTool(facts, "get_checkbook", { place: "Minnesota" }).payers_note).toBeUndefined();
  });

  it("leaves other cities' departments and states' agencies as they are", () => {
    expect(agencyWords(null, true)).toMatchObject({ one: "department", a: "a", why: null });
    expect(agencyWords(null, false)).toMatchObject({ many: "agencies", a: "an" });
  });
});
