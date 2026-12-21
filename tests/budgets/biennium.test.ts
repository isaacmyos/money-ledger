// Decisions of 2026-12-12 on the shared budgets code: two-year totals (Washington) kept apart from
// the fiscal years, committee-report and floor-vote events (Massachusetts), authorized positions
// (a cap) as their own measure, and the second reading's fingerprint (Virginia).
import { describe, expect, it } from "vitest";
import {
  MEASURE_LABELS,
  validateBudgetCycle,
  type BudgetBienniumSnapshot,
  type BudgetCite,
  type BudgetCycleFile,
  type BudgetEvent,
  type BudgetSnapshot,
  type BudgetTable,
  type BudgetTotal,
} from "../../schema/budgets.ts";
import { figureFingerprint } from "../../pipeline/budgets/lib/fingerprint.ts";
import { checkCycle, failures } from "../../pipeline/budgets/lib/checks.ts";
import { firstOf } from "../../shared/must.ts";

const cite = (
  row: string | null,
  column = "ESSB 5167, Chapter 424, Laws of 2025: Total Appropriation",
): BudgetCite => ({
  doc: "act",
  page: 3,
  pageLabel: "printed page 3",
  table: "Appropriations by section",
  row,
  column,
});

function table(
  id: string,
  lines: [string, number][],
  total: number,
  opts: Partial<BudgetTable> = {},
): BudgetTable {
  return {
    id,
    measure: "spending",
    scope: "all_funds",
    dimension: "department",
    basisKey: "total-appropriation",
    precision: 1,
    title: "Appropriations by section",
    total: { amount: total, receipt: cite("Total") },
    lines: lines.map(([name, amount]) => ({
      key: name.toLowerCase(),
      name,
      original: name.toUpperCase(),
      amount,
      receipt: cite(name.toUpperCase()),
    })),
    ...opts,
  };
}

const totalOf = (t: BudgetTable): BudgetTotal => ({
  measure: t.measure,
  scope: t.scope,
  basisKey: t.basisKey,
  basis: "all funds, both years of the biennium",
  value: t.total,
});

function yearSnapshot(fy: number, general: number): BudgetSnapshot {
  const t = table("general", [["Senate", general]], general, {
    scope: "general_fund",
    basisKey: "general-fund-state",
  });
  return {
    id: `fy${fy}-adopted`,
    fiscalYear: fy,
    stage: "adopted",
    stageLabel: "Enacted",
    role: "biennium_year",
    columnLabel: `ESSB 5167, Chapter 424, Laws of 2025: General Fund—State Appropriation (FY ${fy})`,
    totals: [totalOf(t)],
    tables: [t],
    notes: [],
  };
}

function biennium(all: number): BudgetBienniumSnapshot {
  const t = table(
    "all",
    [
      ["Senate", all - 10],
      ["House", 10],
    ],
    all,
  );
  return {
    id: "biennium-2025-27-adopted",
    stage: "adopted",
    stageLabel: "Enacted",
    columnLabel: "ESSB 5167, Chapter 424, Laws of 2025: Total Appropriation",
    totals: [totalOf(t)],
    tables: [t],
    notes: ["Two-year figures"],
  };
}

function cycle(
  over: Partial<Omit<BudgetCycleFile, "checks">> = {},
): Omit<BudgetCycleFile, "checks"> {
  return {
    schemaVersion: 1,
    placeId: "53",
    placeName: "Washington",
    cycle: "fy2026-2027",
    cycleLabel: "Biennium 2025-27",
    fiscalYearStartMonth: 7,
    cadence: "biennial",
    documents: [
      {
        id: "act",
        title: "Chapter 424, Laws of 2025",
        publisher: "Washington State Legislature",
        url: "https://example.gov/act.pdf",
        format: "pdf",
        sha256: "a".repeat(64),
        bytes: 1,
        retrieved: "2026-12-12",
        pages: 10,
        sourceId: "budgets-53-act",
      },
    ],
    events: [],
    snapshots: [yearSnapshot(2026, 40), yearSnapshot(2027, 45)],
    biennium: { label: "2025-27", snapshots: [biennium(200)] },
    notes: [],
    ...over,
  };
}

const withChecks = (f: Omit<BudgetCycleFile, "checks">, extra: object[] = []) => ({
  ...f,
  checks: [{ id: "x", description: "x", passed: true }, ...extra],
});

describe("biennium table", () => {
  it("holds two-year figures labeled with the biennium, and the file validates", () => {
    const file = validateBudgetCycle(withChecks(cycle()));
    expect(file.biennium?.label).toBe("2025-27");
    expect(failures(checkCycle(cycle()))).toEqual([]);
    // Nothing in it says a fiscal year.
    expect(Object.keys(file.biennium?.snapshots[0] ?? {})).not.toContain("fiscalYear");
  });

  it("is optional: a cycle without one validates as before", () => {
    const plain = { ...cycle(), biennium: undefined } as unknown as Omit<BudgetCycleFile, "checks">;
    delete plain.biennium;
    expect(() => validateBudgetCycle(withChecks(plain))).not.toThrow();
  });

  it("belongs to a biennial cycle named for the same two years", () => {
    expect(() => validateBudgetCycle(withChecks(cycle({ cadence: "annual" })))).toThrow(
      /biennial cycle/,
    );
    expect(() => validateBudgetCycle(withChecks(cycle({ cycle: "fy2024-2025" })))).toThrow(
      /not the cycle/,
    );
    const bad = cycle({ biennium: { label: "2026-27", snapshots: [biennium(200)] } });
    expect(() => validateBudgetCycle(withChecks(bad))).toThrow(/not the cycle/);
  });

  it("records money only, and its snapshot ids are unique among the cycle's snapshots", () => {
    const counted = biennium(200);
    const t = table("fte", [["Senate", 2.5]], 2.5, { measure: "positions", precision: 0.01 });
    const positions = { ...counted, tables: [t], totals: [totalOf(t)] };
    expect(() =>
      validateBudgetCycle(
        withChecks(cycle({ biennium: { label: "2025-27", snapshots: [positions] } })),
      ),
    ).toThrow(/money, not positions/);
    const clash = { ...biennium(200), id: "fy2026-adopted" };
    expect(() =>
      validateBudgetCycle(
        withChecks(cycle({ biennium: { label: "2025-27", snapshots: [clash] } })),
      ),
    ).toThrow(/duplicate snapshot/);
  });

  it("runs the same arithmetic and stage checks as a year, and blocks what does not add up", () => {
    const bad = biennium(200);
    const broken = {
      ...bad,
      tables: [
        table(
          "all",
          [
            ["Senate", 100],
            ["House", 10],
          ],
          200,
        ),
      ],
    };
    expect(
      failures(checkCycle(cycle({ biennium: { label: "2025-27", snapshots: [broken] } }))).join(
        "\n",
      ),
    ).toMatch(/add up to 110/);
    const proposed = { ...biennium(200), stage: "proposed" as const };
    expect(
      failures(checkCycle(cycle({ biennium: { label: "2025-27", snapshots: [proposed] } }))).join(
        "\n",
      ),
    ).toMatch(/is not a proposed column/);
  });

  it("is at least the years' General Fund added together", () => {
    const small = cycle({ biennium: { label: "2025-27", snapshots: [biennium(80)] } });
    expect(failures(checkCycle(small)).join("\n")).toMatch(/less than the years' General Fund 85/);
    expect(failures(checkCycle(cycle()))).toEqual([]);
  });
});

describe("event kinds for legislative steps", () => {
  const quote = { ...cite(null), column: null, quote: "q" };
  const event = (kind: BudgetEvent["kind"], date: string): BudgetEvent => ({
    kind,
    date,
    label: `${kind} ${date}`,
    status: "held",
    receipt: quote,
  });

  it("accept committee reports and floor votes, in the order two chambers take them", () => {
    const events = [
      event("proposed_filed", "2026-01-28"),
      event("committee_report", "2026-04-22"),
      event("floor_vote", "2026-04-30"),
      event("committee_report", "2026-05-12"),
      event("floor_vote", "2026-05-21"),
      event("adopted", "2026-07-09"),
    ];
    const file = cycle({ events });
    expect(failures(checkCycle(file))).toEqual([]);
    expect(() => validateBudgetCycle(withChecks(file))).not.toThrow();
  });

  it("still put them between the proposal and adoption", () => {
    const file = cycle({
      events: [event("floor_vote", "2026-08-01"), event("adopted", "2026-07-09")],
    });
    expect(failures(checkCycle(file)).join("\n")).toMatch(/comes after/);
    const early = cycle({
      events: [event("committee_report", "2026-01-01"), event("proposed_filed", "2026-01-28")],
    });
    expect(failures(checkCycle(early)).join("\n")).toMatch(/comes after/);
  });
});

describe("authorized positions (cap)", () => {
  it("is its own measure, labeled, kept to the hundredth, and never compared with actual FTE", () => {
    expect(MEASURE_LABELS.authorized_positions).toBe("Authorized positions (cap)");
    expect(MEASURE_LABELS.positions).not.toBe(MEASURE_LABELS.authorized_positions);
    const cap = table("cap", [["Senate", 100.5]], 100.5, {
      measure: "authorized_positions",
      precision: 0.01,
      basisKey: "fte-cap",
    });
    const s = yearSnapshot(2027, 45);
    const base = cycle();
    delete base.biennium;
    const file = {
      ...base,
      snapshots: [{ ...s, tables: [...s.tables, cap], totals: [...s.totals, totalOf(cap)] }],
    };
    expect(failures(checkCycle(file))).toEqual([]);
    expect(() => validateBudgetCycle(withChecks(file))).not.toThrow();
  });
});

describe("second reading fingerprint", () => {
  const docs = new Map([["act", { format: "pdf", sha256: "a".repeat(64) }]]);
  const a = [yearSnapshot(2026, 40), biennium(200)];

  it("hashes the PDF figures with their page and the document's bytes", () => {
    const f = figureFingerprint(a, docs);
    expect(f).toMatch(/^[0-9a-f]{64}$/);
    expect(figureFingerprint([...a].reverse(), docs)).toBe(f);
  });

  it("changes when a figure, its page or the document changes", () => {
    const f = figureFingerprint(a, docs);
    expect(figureFingerprint([yearSnapshot(2026, 41), biennium(200)], docs)).not.toBe(f);
    expect(
      figureFingerprint(a, new Map([["act", { format: "pdf", sha256: "b".repeat(64) }]])),
    ).not.toBe(f);
    const moved = structuredClone(a);
    firstOf((moved[1] as BudgetBienniumSnapshot).totals).value.receipt.page = 4;
    expect(figureFingerprint(moved, docs)).not.toBe(f);
  });

  it("is null when nothing is read from a PDF, and ignores derived figures", () => {
    expect(
      figureFingerprint(a, new Map([["act", { format: "json", sha256: "a".repeat(64) }]])),
    ).toBeNull();
    const derived = structuredClone(a);
    for (const s of derived)
      for (const t of s.tables) {
        t.total.receipt.derived = { method: "adopted sum", inputs: [cite("x")] };
        for (const l of t.lines) l.receipt.derived = { method: "adopted sum", inputs: [cite("x")] };
      }
    for (const s of derived)
      for (const t of s.totals)
        t.value.receipt.derived = { method: "adopted sum", inputs: [cite("x")] };
    expect(figureFingerprint(derived, docs)).toBeNull();
  });

  it("is allowed on the second-reading check only", () => {
    const f = "c".repeat(64);
    expect(() =>
      validateBudgetCycle(
        withChecks(cycle(), [
          { id: "second-reading", description: "d", passed: true, fingerprint: f },
        ]),
      ),
    ).not.toThrow();
    expect(() =>
      validateBudgetCycle(
        withChecks(cycle(), [{ id: "other", description: "d", passed: true, fingerprint: f }]),
      ),
    ).toThrow(/only the second reading/);
  });
});
