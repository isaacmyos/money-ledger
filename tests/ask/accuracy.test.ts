// Ask AI's accuracy set (PROJECT.md, phase 3 gate): questions a reader asks, the tool call that
// answers each, and the answer worked out straight from the raw data files by separate, simple
// code. The tools run on the build's own Ask data (askData), with no model, so any gap between
// what the site publishes and what Ask AI computes fails here.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { INDIVIDUALS_LABEL } from "../../schema/checkbook.ts";
import { askData } from "../../site/ask/facts.ts";
import { memoryFacts } from "../../site/ask/handler.ts";
import type { Facts } from "../../site/ask/tools/define.ts";
import { runTool } from "../../site/ask/tools/index.ts";
import { allowedFrom, checkNumbers } from "../../site/ask/verify.ts";
import { loadSiteData } from "../../site/load.ts";

const DATA = join(import.meta.dirname, "..", "..", "data");
const raw = <T>(path: string): T => JSON.parse(readFileSync(join(DATA, path), "utf8")) as T;

interface RawAmount {
  kind: string;
  amount?: number;
}
interface RawRecord {
  scope: string;
  fiscalYear: number;
  spending: { total: RawAmount };
  revenue: { total: RawAmount };
  debtOutstanding: RawAmount;
}
interface RawPlace {
  place: { name: string; kind: string; population: Record<string, number> };
  records: RawRecord[];
}
const record = (id: string, scope: string, year: number): RawRecord => {
  const r = raw<RawPlace>(`places/${id}.json`).records.find(
    (x) => x.scope === scope && x.fiscalYear === year,
  );
  if (r === undefined) throw new Error(`no ${scope} ${year} record for ${id}`);
  return r;
};
const amount = (a: RawAmount): number => {
  if (a.kind !== "value" || a.amount === undefined) throw new Error("not a value");
  return a.amount;
};
const pop = (id: string, year: number): number =>
  raw<RawPlace>(`places/${id}.json`).place.population[String(year)] ?? NaN;

let facts: Facts;
type Out = Record<string, unknown>;
const ask = (tool: string, input: Record<string, unknown>): Out => {
  const out = runTool(facts, tool, input) as Out;
  if ("error" in out) throw new Error(`${tool}: ${String(out["error"])}`);
  return out;
};

beforeAll(async () => {
  facts = memoryFacts(askData(await loadSiteData(DATA)));
}, 60_000);

interface Case {
  question: string;
  tool: string;
  input: Record<string, unknown>;
  /** Checks the tool's result against the answer computed from the raw files. */
  expect: (out: Out) => void;
}

const yearRow = (out: Out, year: number): Out =>
  (out["years"] as Out[]).find((y) => y["fiscal_year"] === year) ?? {};

const CASES: Case[] = [
  {
    question: "How much did Minnesota's state government spend in fiscal 2023?",
    tool: "get_finances",
    input: { place: "Minnesota", first_year: 2023, last_year: 2023 },
    expect: (out) =>
      expect(yearRow(out, 2023)["spending"]).toBe(
        amount(record("27", "state_government", 2023).spending.total),
      ),
  },
  {
    question: "What did Minnesota's state government spend per resident in fiscal 2024?",
    tool: "get_finances",
    input: { place: "MN", last_year: 2024 },
    expect: (out) =>
      expect(yearRow(out, 2024)["spending_per_resident"]).toBe(
        Math.round(amount(record("27", "state_government", 2024).spending.total) / pop("27", 2024)),
      ),
  },
  {
    question: "How much debt did California's state and local governments have in fiscal 2022?",
    tool: "get_finances",
    input: { place: "California", scope: "state_and_local", first_year: 2022, last_year: 2022 },
    expect: (out) => {
      expect(out["level_of_government"]).toBe("State and local");
      expect(yearRow(out, 2022)["debt"]).toBe(
        amount(record("06", "state_and_local", 2022).debtOutstanding),
      );
    },
  },
  {
    question: "By what percent did Minnesota's state revenue change from 2015 to 2024?",
    tool: "get_finances",
    input: { place: "Minnesota", first_year: 2015, last_year: 2024 },
    expect: (out) => {
      const a = amount(record("27", "state_government", 2015).revenue.total);
      const b = amount(record("27", "state_government", 2024).revenue.total);
      const c = (out["changes"] as Out[]).find((x) => x["measure"] === "revenue");
      expect(c?.["change_percent"]).toBe(Math.round((b / a - 1) * 1000) / 10);
    },
  },
  {
    question: "How big was the federal deficit in fiscal 2025?",
    tool: "get_finances",
    input: { place: "the federal government", first_year: 2025, last_year: 2025 },
    expect: (out) => {
      const r = record("us", "federal", 2025);
      expect(yearRow(out, 2025)["deficit"]).toBe(
        amount(r.spending.total) - amount(r.revenue.total),
      );
      expect(out["debt_kind"]).toBe("held by the public");
    },
  },
  {
    question: "Which state government spent the most per resident in fiscal 2024?",
    tool: "rank_places",
    input: { kind: "state", measure: "spending", per_resident: true, fiscal_year: 2024, limit: 3 },
    expect: (out) => {
      const ids = readStates();
      const best = ids
        .map((id) => {
          const p = raw<RawPlace>(`places/${id}.json`);
          const r = p.records.find((x) => x.scope === "state_government" && x.fiscalYear === 2024);
          const v = r?.spending.total;
          return v?.kind === "value" && v.amount !== undefined
            ? { name: p.place.name, per: Math.round(v.amount / pop(id, 2024)) }
            : null;
        })
        .filter((x): x is { name: string; per: number } => x !== null)
        .sort((a, b) => b.per - a.per)[0];
      const top = (out["rows"] as Out[])[0];
      expect(top?.["place"]).toBe(best?.name);
      expect(top?.["value"]).toBe(best?.per);
      // One level of government: DC's state and local figures aren't ranked with state governments.
      expect(out["left_out_other_level_of_government"]).toContain("District of Columbia");
    },
  },
  {
    question: "How does Minnesota's spending per resident compare with Iowa's?",
    tool: "compare_places",
    input: {
      places: ["Iowa", "Minnesota"],
      measure: "spending",
      per_resident: true,
      fiscal_year: 2024,
    },
    expect: (out) => {
      const ia = Math.round(
        amount(record("19", "state_government", 2024).spending.total) / pop("19", 2024),
      );
      const mn = Math.round(
        amount(record("27", "state_government", 2024).spending.total) / pop("27", 2024),
      );
      expect((out["rows"] as Out[]).map((r) => r["value"])).toEqual([ia, mn]);
      const c = (out["comparisons"] as Out[])[0];
      expect(c?.["difference"]).toBe(mn - ia);
      expect(c?.["percent_more_or_less"]).toBe(Math.round((mn / ia - 1) * 1000) / 10);
    },
  },
  {
    question: "Who was the largest payee in Minnesota's checkbook in fiscal 2025?",
    tool: "get_checkbook",
    input: { place: "Minnesota", fiscal_year: 2025 },
    expect: (out) => {
      const y = raw<{
        years: {
          fiscalYear: number;
          total: number;
          payees: { rows: { name: string; amount: number }[] };
        }[];
      }>("checkbooks/27.json").years.find((x) => x.fiscalYear === 2025);
      const top = (out["largest_payees"] as Out[])[0];
      expect(top?.["name"]).toBe(y?.payees.rows[0]?.name);
      expect(top?.["amount"]).toBe(y?.payees.rows[0]?.amount);
      expect(out["total_paid"]).toBe(y?.total);
    },
  },
  {
    question: "Which Minnesota agency paid the most in fiscal 2026?",
    tool: "get_checkbook",
    input: { place: "Minnesota", fiscal_year: 2026 },
    expect: (out) => {
      const y = raw<{
        years: { fiscalYear: number; byAgency: { name: string; amount: number }[] }[];
      }>("checkbooks/27.json").years.find((x) => x.fiscalYear === 2026);
      const best = [...(y?.byAgency ?? [])].sort((a, b) => b.amount - a.amount)[0];
      expect((out["largest_agencies"] as Out[])[0]?.["name"]).toBe(best?.name);
    },
  },
  {
    question: "How much federal money went to Minneapolis, and how much to the city government?",
    tool: "get_federal_money",
    input: { place: "Minneapolis" },
    expect: (out) => {
      const f = raw<{ byType: { total: number }; headline: number }>("flows/2743000.json");
      expect(out["total_awards"]).toBe(f.byType.total);
      expect(out["city_government_received"]).toBe(f.headline);
    },
  },
  {
    question: "What was Minnesota's largest federal grant program?",
    tool: "get_federal_money",
    input: { place: "Minnesota" },
    expect: (out) => {
      const f = raw<{ grants: { byProgram: { rows: { name: string; amount: number }[] } } }>(
        "flows/27.json",
      );
      expect((out["largest_grant_programs"] as Out[])[0]).toEqual({
        name: f.grants.byProgram.rows[0]?.name,
        amount: f.grants.byProgram.rows[0]?.amount,
      });
    },
  },
  {
    question: "How has federal money to Minnesota changed since 2019?",
    tool: "get_federal_money",
    input: { place: "Minnesota" },
    expect: (out) => {
      const t = raw<{
        years: { fiscalYear: number; status: string }[];
        places: { placeId: string; amounts: { total: number[] } }[];
      }>("flows/trend.json");
      const totals = t.places.find((p) => p.placeId === "27")?.amounts.total ?? [];
      const settled = t.years.filter((y) => y.status === "complete");
      const first = t.years.indexOf(settled[0]!);
      const last = t.years.indexOf(settled.at(-1)!);
      const rows = out["by_federal_fiscal_year"] as Out[];
      expect(rows.map((r) => r["total_awards"])).toEqual(totals);
      const change = out["change"] as Out;
      expect(change["from"]).toBe(totals[first]);
      expect(change["to"]).toBe(totals[last]);
      expect(change["change_percent"]).toBe(
        Math.round((totals[last]! / totals[first]! - 1) * 1000) / 10,
      );
      // The year still being reported is marked and never used in the change.
      const open = rows.find((r) => r["status"] !== "complete");
      expect(String(open?.["status"])).toMatch(/^still being reported/);
      expect(change["to_year"]).toBe(settled.at(-1)?.fiscalYear);
    },
  },
  {
    question: "Why doesn't the site show Ohio's rainy-day fund?",
    tool: "why_missing",
    input: { place: "Ohio", dataset: "fiscal_condition" },
    expect: (out) => {
      const g = raw<{ gaps: { placeId: string; dataset: string; text: string }[] }>(
        "gaps.json",
      ).gaps.find((x) => x.placeId === "39" && x.dataset === "fiscal");
      const m = (out["missing"] as Out[])[0];
      expect(m?.["dataset"]).toBe("fiscal_condition");
      expect(m?.["explanation"]).toBe(g?.text);
    },
  },
  {
    question: "What is Minnesota's adopted all-funds spending budget for fiscal 2027?",
    tool: "get_budget",
    input: { place: "Minnesota", fiscal_year: 2027 },
    expect: (out) => {
      const cycle = raw<{
        snapshots: {
          fiscalYear: number;
          stage: string;
          totals: { measure: string; scope: string; value: { amount: number } }[];
        }[];
      }>("budgets/27/fy2026-2027.json");
      const want = cycle.snapshots
        .find((s) => s.fiscalYear === 2027 && s.stage === "adopted")
        ?.totals.find((t) => t.measure === "spending" && t.scope === "all_funds")?.value.amount;
      const got = (
        out["cycles"] as { snapshots: { fiscal_year: number; stage: string; totals: Out[] }[] }[]
      )
        .flatMap((c) => c.snapshots)
        .filter((s) => s.fiscal_year === 2027)
        .flatMap((s) => s.totals)
        .map((t) => t["amount"]);
      expect(want).toBeDefined();
      expect(got).toContain(want);
    },
  },
  {
    question: "Why doesn't Texas have a checkbook on this site?",
    tool: "why_missing",
    input: { place: "Texas", dataset: "checkbook" },
    expect: (out) => {
      const g = raw<{ gaps: { placeId: string; dataset: string; text: string }[] }>(
        "gaps.json",
      ).gaps.find((x) => x.placeId === "48" && x.dataset === "checkbook");
      const m = (out["missing"] as Out[])[0];
      expect(m?.["explanation"]).toBe(g?.text);
      // Dates in words.
      expect(String(m?.["checked"])).toMatch(/^[A-Z][a-z]+ \d{1,2}, \d{4}$/);
    },
  },
  {
    question: "Which Portland?",
    tool: "find_places",
    input: { query: "Portland" },
    expect: (out) =>
      expect((out["matches"] as Out[]).map((m) => m["name"])).toEqual([
        "Portland, ME",
        "Portland, OR",
      ]),
  },
];

/** Every state's id (DC included: its place file says "state"). */
function readStates(): string[] {
  return readdirSync(join(DATA, "places"))
    .filter((n) => /^\d{2}\.json$/.test(n))
    .map((n) => n.slice(0, 2))
    .filter((id) => raw<RawPlace>(`places/${id}.json`).place.kind === "state");
}

describe("Ask AI accuracy set", () => {
  for (const c of CASES)
    it(c.question, () => {
      const out = ask(c.tool, c.input);
      c.expect(out);
      // Every number the tool's own sentences use passes the number check against its result.
      const summary = (out["summary"] as string[]).join(" ");
      expect(checkNumbers(summary, allowedFrom([out])).unsupported).toEqual([]);
      // Every source is one of the site's pages.
      for (const s of out["sources"] as { href: string }[])
        expect(s.href).toMatch(/^\/[a-z0-9/-]*$/);
    });

  it("never names a person: payee rows are organizations, people are one total", () => {
    for (const e of facts.index) {
      const p = facts.place(e.id);
      for (const y of p?.checkbook?.years ?? []) {
        if (y.payees === null) continue;
        expect(y.payees.individuals.label).toBe(INDIVIDUALS_LABEL);
        for (const r of y.payees.rows) expect(["organization", "government"]).toContain(r.kind);
      }
    }
    const out = ask("get_checkbook", { place: "Minnesota" });
    expect((out["payments_to_individuals"] as Out)["label"]).toBe(INDIVIDUALS_LABEL);
  });

  it("says when a place isn't covered, and asks which one when a name is shared", () => {
    expect(runTool(facts, "get_finances", { place: "Atlantis" })).toMatchObject({
      error: expect.stringContaining("no place"),
    });
    expect(runTool(facts, "get_finances", { place: "Charleston" })).toMatchObject({
      candidates: ["Charleston, SC", "Charleston, WV"],
    });
    expect(ask("get_finances", { place: "Charleston, West Virginia" })["place"]).toBe("Charleston");
    expect(ask("get_finances", { place: "New York City" })["level_of_government"]).toBe(
      "City government",
    );
    expect(ask("get_finances", { place: "New York" })["level_of_government"]).toBe(
      "State government",
    );
    for (const [q, name] of [
      ["West Virginia", "West Virginia"],
      ["Virginia", "Virginia"],
      ["Washington", "Washington"],
      ["Washington, DC", "District of Columbia"],
      ["Kansas City", "Kansas City"],
      ["St. Louis", null],
      ["Portland, Oregon", "Portland"],
      ["state of Minnesota", "Minnesota"],
    ] as const) {
      const r = runTool(facts, "get_finances", { place: q }) as Out;
      expect(r["place"] ?? null, q).toBe(name);
    }
  });
});
