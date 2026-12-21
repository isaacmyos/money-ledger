// The Grants page under the Payees tab (site/pages/grants.ts), rendered from the real data: every
// state and city has one, it labels each record and says they are never added together, it links
// recipients to payee pages only on the same name, the Payees tab and the place's search index
// lead to it, and Ask AI's get_grants answers from the same file without naming a person.
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { classifyName } from "../../pipeline/checkbooks/lib/person.ts";
import { nameKey } from "../../shared/names.ts";
import { askData } from "../../site/ask/facts.ts";
import { memoryFacts } from "../../site/ask/handler.ts";
import { isError, type Facts } from "../../site/ask/tools/define.ts";
import { runTool } from "../../site/ask/tools/index.ts";
import { loadSiteData } from "../../site/load.ts";
import type { SiteData } from "../../site/pages/data.ts";
import { grantsFile } from "../../site/pages/grants.ts";
import { placeSearchIndex } from "../../site/pages/place-search.ts";
import { payeeLedger, payeePlan } from "../../site/pages/payees.ts";
import { renderPlace } from "../../site/pages/place-tabs.ts";
import { capture, entryOf, itemAt } from "../../shared/must.ts";

const ROOT = join(import.meta.dirname, "..", "..");
let data: SiteData;
let facts: Facts;
const pagesOf = new Map<string, Map<string, string>>();

const text = (html: string) =>
  html
    .replace(/<script[\s\S]*?<\/script>/g, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ");

function pages(id: string): Map<string, string> {
  let m = pagesOf.get(id);
  if (m === undefined) {
    const f = data.places.find((x) => x.place.id === id)!;
    m = new Map(renderPlace(data, f).map((p) => [p.path, p.html]));
    pagesOf.set(id, m);
  }
  return m;
}

beforeAll(async () => {
  data = await loadSiteData(join(ROOT, "data"));
  facts = memoryFacts(askData(data));
}, 180_000);

describe("the Grants page", () => {
  it("exists for every state and city with a grants file", () => {
    for (const id of ["50", "48", "4835000", "27"]) {
      const f = data.places.find((x) => x.place.id === id)!;
      expect(grantsFile(data, id), id).not.toBeNull();
      expect(pages(id).has(`${f.place.slug}/agencies/grants`), id).toBe(true);
    }
  });

  it("labels each record, states its years and never adds them together", () => {
    const html = entryOf(pages("50"), "vt/agencies/grants");
    const t = text(html);
    expect(t).toContain("Grants to organizations");
    expect(t).toContain("From Vermont's checkbook");
    expect(t).toContain("Federal grant money Vermont's state agencies passed on");
    expect(t).toContain("State of Vermont Grants Issued");
    expect(t).toContain("never added together");
    expect(t).toMatch(/Federal fiscal year 2025 \(October 2024 to September 2025\)/);
    expect(t).toContain("Still being reported");
    expect(t).toContain("incomplete");
  });

  it("links a recipient to a payee page only when the names are the same", () => {
    const l = payeeLedger(data, "50")!;
    const plan = payeePlan(l);
    const withPages = new Set([...plan.payees.keys()].map((i) => nameKey(itemAt(l.payees, i)[0])));
    const html = entryOf(pages("50"), "vt/agencies/grants");
    for (const m of html.matchAll(/<a href="\/vt\/agencies\/payee\/[^"]+\/">([^<]+)<\/a>/g))
      expect(
        withPages.has(nameKey(capture(m, 1).replace(/&amp;/g, "&").replace(/&#39;/g, "'"))),
      ).toBe(true);
  });

  it("says why when the place has no checkbook", () => {
    const t = text(entryOf(pages("48"), "tx/agencies/grants"));
    expect(t).toContain("aren't on this site yet");
    expect(t).toContain("Federal grant money Texas's state agencies passed on");
  });

  it("is linked from the Payees tab and the place's search index", () => {
    expect(entryOf(pages("50"), "vt/agencies")).toContain('href="/vt/agencies/grants/"');
    expect(entryOf(pages("48"), "tx/agencies")).toContain('href="/tx/agencies/grants/"');
    const vt = data.places.find((x) => x.place.id === "50")!;
    const index = placeSearchIndex(data, vt)!;
    expect(
      index.rows.some((r) => r[1] === "Grants to organizations" && r[3] === "agencies/grants/"),
    ).toBe(true);
  });

  it("names no person anywhere on the page", () => {
    for (const id of ["50", "4835000"]) {
      // The recipient tables: the summary table's rows are the records' names.
      const html = [...pages(id).entries()]
        .find(([p]) => p.endsWith("/agencies/grants"))![1]
        .replace(/<table class="[^"]*gr-summary[\s\S]*?<\/table>/, "");
      for (const m of html.matchAll(/<th scope="row">(?:<a [^>]+>)?([^<]+)/g)) {
        const name = capture(m, 1).trim();
        if (/^(Every other|Not named|Fiscal|Federal|State fiscal|Award year)/.test(name)) continue;
        expect(classifyName(name).kind, name).not.toBe("person");
      }
    }
  });
});

describe("Ask AI's get_grants", () => {
  it("answers from the same file, keeping the records apart", () => {
    const out = runTool(facts, "get_grants", { place: "Vermont" });
    expect(isError(out)).toBe(false);
    const records = (
      out as unknown as { records: { record: string; years: { amount: number }[] }[] }
    ).records;
    expect(records.map((r) => r.record)).toEqual([
      "Checkbook payments under the source's own grant codes",
      "Federal grant subawards reported to USAspending",
      "State of Vermont Grants Issued (Vermont Department of Finance and Management)",
    ]);
    const g = grantsFile(data, "50")!;
    expect(itemAt(records, 1).years.map((y) => y.amount)).toEqual(
      g.subawards!.years.map((y) => y.total),
    );
    expect((out as { summary: string[] }).summary.join(" ")).toContain("never add them together");
  });

  it("says when a place's checkbook can't separate grants by its own codes", () => {
    const out = runTool(facts, "get_grants", { place: "Maryland" }) as unknown as {
      summary: string[];
    };
    expect(out.summary.join(" ")).toContain("can't separate grants");
  });
});
