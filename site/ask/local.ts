// Ask AI's view of a state's local governments (data/local/, pages/local.ts): a compact table in
// the state's Ask file, and the get_local tool that searches, ranks and summarizes it. The model
// only picks the inputs; every figure in the answer (totals, per-resident figures, changes, ranks,
// medians) is computed here, from the same rows the Local tab shows.
//
// This file is in the server's bundle, so it imports no schema or page code: the few words it
// needs are repeated here, and tests/local/ask.test.ts holds them to schema/local.ts.
import type { AskLink, AskPlace } from "./facts.ts";
import type { AskLocal } from "./local-facts.ts";
import type { Facts, ToolOutput } from "./tools.ts";

type LocalType = "county" | "municipality" | "township" | "special_district" | "school_district";
export const LOCAL_TYPES: readonly LocalType[] = [
  "county",
  "municipality",
  "township",
  "special_district",
  "school_district",
];
export const TYPE_WORDS: Readonly<Record<LocalType, { one: string; many: string }>> = {
  county: { one: "county", many: "counties" },
  municipality: { one: "city or town", many: "cities and towns" },
  township: { one: "township", many: "townships" },
  special_district: { one: "special district", many: "special districts" },
  school_district: { one: "school district", many: "school districts" },
};
export const TYPE_LETTER: Readonly<Record<LocalType, string>> = {
  county: "c",
  municipality: "m",
  township: "t",
  special_district: "s",
  school_district: "d",
};

// ---------- the tool ----------

const KINDS: Record<string, LocalType> = {
  county: "county",
  counties: "county",
  city: "municipality",
  cities: "municipality",
  town: "municipality",
  municipality: "municipality",
  township: "township",
  townships: "township",
  special_district: "special_district",
  special: "special_district",
  school_district: "school_district",
  school: "school_district",
  schools: "school_district",
};
const LETTER_TYPE = new Map(LOCAL_TYPES.map((t) => [TYPE_LETTER[t], t] as const));

export const RANK_MEASURES = [
  "spending",
  "spending_per_resident",
  "revenue",
  "debt",
  "debt_per_resident",
  "residents",
  "employees",
  "students",
  "spending_per_student",
] as const;
type Measure = (typeof RANK_MEASURES)[number];

const norm = (s: string): string =>
  s
    .toLowerCase()
    .replace(/\bsaint\b/g, "st")
    .replace(/[^a-z0-9 ]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
const usd = (thousands: number): string => {
  const n = thousands * 1000;
  const abs = Math.abs(n);
  const body =
    abs >= 1e9
      ? `$${(abs / 1e9).toFixed(1)} billion`
      : abs >= 1e6
        ? `$${(abs / 1e6).toFixed(1)} million`
        : `$${Math.round(abs).toLocaleString("en-US")}`;
  return `${n < 0 ? "-" : ""}${body}`;
};
const whole = (n: number): string => `$${Math.round(n).toLocaleString("en-US")}`;
const num = (n: number): string => n.toLocaleString("en-US");

interface Unit {
  i: number;
  name: string;
  type: LocalType;
  county: string;
  page: string;
}

function unitsOf(l: AskLocal): Unit[] {
  const names = l.names.split("\n");
  const counties = l.counties.split("\n");
  const links = new Map(l.links);
  return names.map((name, i) => ({
    i,
    name,
    type: LETTER_TYPE.get(l.types[i] ?? "") ?? "special_district",
    county: counties[l.county[i] ?? -1] ?? "",
    page: links.get(i) ?? `${l.href}?q=${encodeURIComponent(name)}`,
  }));
}

/** Each unit's rows, [year, residents, revenue, spending, debt], decoded once per file. */
const decoded = new WeakMap<AskLocal, number[][][]>();
function rowsOf(l: AskLocal): number[][][] {
  let out = decoded.get(l);
  if (out === undefined) {
    const rows: number[][][] = l.types.split("").map(() => []);
    for (const c of l.y) {
      let at = 0;
      c.i.forEach((gap, j) => {
        at += gap;
        rows[at]?.push([c.year, c.p[j]!, c.r[j]!, c.x[j]!, c.d[j]!]);
      });
    }
    out = rows;
    decoded.set(l, out);
  }
  return out;
}
const rowIn = (l: AskLocal, i: number, year: number) => rowsOf(l)[i]?.find((r) => r[0] === year);

/** One government's figures, every year, with per-resident figures and the change. */
function unitFacts(l: AskLocal, u: Unit) {
  const rows = rowsOf(l)[u.i] ?? [];
  const years = rows.map((r) => ({
    year: r[0]!,
    spending: r[3]! * 1000,
    revenue: r[2]! * 1000,
    debt: r[4]! * 1000,
    residents:
      r[1]! > 0 && u.type !== "school_district" && u.type !== "special_district" ? r[1]! : null,
    spending_per_resident:
      r[1]! > 0 && u.type !== "school_district" && u.type !== "special_district"
        ? Math.round((r[3]! * 1000) / r[1]!)
        : null,
    every_government_listed: l.complete.includes(r[0]!),
  }));
  const first = rows[0];
  const last = rows.at(-1);
  const change =
    first !== undefined && last !== undefined && first !== last && first[3]! > 0
      ? Math.round((last[3]! / first[3]! - 1) * 1000) / 10
      : null;
  const e = l.e[u.i] ?? [];
  const s = l.s[u.i] ?? [];
  return {
    name: u.name,
    kind: TYPE_WORDS[u.type].one,
    county: u.county === "" ? null : u.county,
    page: u.page,
    years,
    spending_change_pct:
      change === null ? null : { from: first![0], to: last![0], percent: change },
    employees:
      e.length === 0
        ? null
        : { march: e[0], full_time: e[1], part_time: e[2], total: e[1]! + e[2]! },
    school:
      s.length === 0
        ? null
        : { fiscal_year: s[0], students: s[1], current_spending_per_student: s[2] },
    largest_spending: (l.top[u.i] ?? []).map(([k, amount]) => ({
      category: l.keys[k] ?? "other",
      amount: amount * 1000,
    })),
  };
}

function valueOf(l: AskLocal, u: Unit, m: Measure, year: number): number | null {
  const r = rowIn(l, u.i, year);
  const general = u.type !== "school_district" && u.type !== "special_district";
  const pop = r !== undefined && general && r[1]! > 0 ? r[1]! : null;
  switch (m) {
    case "spending":
      return r === undefined ? null : r[3]! * 1000;
    case "revenue":
      return r === undefined ? null : r[2]! * 1000;
    case "debt":
      return r === undefined ? null : r[4]! * 1000;
    case "spending_per_resident":
      return r === undefined || pop === null ? null : (r[3]! * 1000) / pop;
    case "debt_per_resident":
      return r === undefined || pop === null ? null : (r[4]! * 1000) / pop;
    case "residents":
      return pop;
    case "employees": {
      const e = l.e[u.i] ?? [];
      return e.length === 0 ? null : e[1]! + e[2]!;
    }
    case "students": {
      const s = l.s[u.i] ?? [];
      return s.length === 0 ? null : s[1]!;
    }
    case "spending_per_student": {
      const s = l.s[u.i] ?? [];
      return s.length === 0 ? null : s[2]!;
    }
  }
}

const clamp = (v: unknown, lo: number, hi: number, d: number): number => {
  const n = typeof v === "number" ? v : typeof v === "string" ? Number(v) : NaN;
  return Number.isFinite(n) ? Math.min(hi, Math.max(lo, Math.round(n))) : d;
};
const text = (v: unknown, max = 80): string => (typeof v === "string" ? v.slice(0, max) : "");

/**
 * get_local: a state's local governments. With `query`, the governments whose names match; with
 * `rank_by`, a ranking (optionally of one kind, in one year, above a population); with neither, the
 * state's totals by kind and its largest governments.
 */
export function getLocal(
  facts: Facts,
  input: Record<string, unknown>,
  resolve: (
    facts: Facts,
    q: string,
  ) => { place: { id: string } } | { error: string; candidates: string[] },
): ToolOutput {
  const got = resolve(facts, text(input["place"], 80));
  if ("error" in got) return { error: got.error, candidates: got.candidates };
  const stateId = got.place.id.slice(0, 2);
  const state: AskPlace | null = facts.place(stateId);
  if (state === null) return { error: "No such state." };
  const l = facts.local?.(stateId) ?? null;
  if (l === null) {
    const gap = state.gaps.find((g) => g.dataset === "local");
    return {
      error: `${gap === undefined ? `The site doesn't have ${state.name}'s local governments yet.` : gap.text} Census's state-and-local totals (get_finances with scope state_and_local) include them.`,
      ...(gap === undefined
        ? {}
        : {
            sources: [{ label: `${state.name}: local governments`, href: `${state.href}local/` }],
          }),
    };
  }
  const units = unitsOf(l);
  const kindIn = text(input["kind"], 30).toLowerCase().replace(/\s+/g, "_");
  const kind = kindIn === "" ? null : (KINDS[kindIn] ?? null);
  if (kindIn !== "" && kind === null)
    return {
      error: `Unknown kind "${kindIn}". Use county, city, township, special_district or school_district.`,
    };
  const sources: AskLink[] = [{ label: `${state.name}: local governments`, href: l.href }];
  const notes = [
    `Census figures. ${l.complete.join(", ")} list every local government; other years list a sample (the largest, and every school district).`,
    "Amounts in whole dollars. General revenue and spending: utilities, liquor stores and pension funds are outside them.",
  ];

  const query = text(input["query"]);
  if (query !== "") {
    const find = (words: string[]) =>
      units
        .filter((u) => kind === null || u.type === kind)
        .filter((u) => {
          const n = ` ${norm(`${u.name} ${u.county}`)} `;
          return words.length > 0 && words.every((w) => n.includes(w));
        })
        .sort((a, b) => (rowIn(l, b.i, l.lead)?.[3] ?? 0) - (rowIn(l, a.i, l.lead)?.[3] ?? 0));
    const all = norm(query).split(" ").filter(Boolean);
    let hits = find(all);
    // "Duluth city", "city of Duluth": Census writes the kind its own way, so try without it.
    if (hits.length === 0)
      hits = find(
        all.filter((w) => !["city", "of", "the", "county", "town", "township"].includes(w)),
      );
    if (hits.length === 0)
      return {
        error: `No local government in ${state.name} matches "${query}". Census spells names its own way ("St" for Saint): try one distinctive word.`,
      };
    const matches = hits.slice(0, clamp(input["limit"], 1, 5, 3)).map((u) => unitFacts(l, u));
    const summary = matches.map((m) => {
      const last = m.years.at(-1);
      if (last === undefined) return `${m.name}: no finances in Census's files.`;
      const per =
        last.spending_per_resident === null
          ? ""
          : ` (${whole(last.spending_per_resident)} per resident)`;
      const ch =
        m.spending_change_pct === null
          ? ""
          : ` Spending changed ${m.spending_change_pct.percent > 0 ? "+" : ""}${m.spending_change_pct.percent}% from ${m.spending_change_pct.from} to ${m.spending_change_pct.to}, before inflation.`;
      const emp =
        m.employees === null
          ? ""
          : ` ${num(m.employees.total)} employees in March ${m.employees.march}.`;
      return `${m.name} (${m.kind}) spent ${usd(last.spending / 1000)}${per} in Census's ${last.year} survey, with revenue of ${usd(last.revenue / 1000)} and debt of ${usd(last.debt / 1000)}.${ch}${emp}`;
    });
    return {
      state: state.name,
      match_count: hits.length,
      matches,
      notes,
      summary,
      sources: [...sources, ...matches.slice(0, 2).map((m) => ({ label: m.name, href: m.page }))],
    };
  }

  const rank = text(input["rank_by"], 30) as Measure;
  const year = (() => {
    const y = clamp(input["year"], 2000, 2100, l.lead);
    return l.years.includes(y) ? y : l.lead;
  })();
  if (rank !== ("" as Measure)) {
    if (!RANK_MEASURES.includes(rank))
      return { error: `rank_by must be one of: ${RANK_MEASURES.join(", ")}.` };
    const minPop = clamp(input["min_population"], 0, 1e8, 0);
    const order = text(input["order"]) === "asc" ? 1 : -1;
    const limit = clamp(input["limit"], 1, 25, 10);
    const list = units
      .filter((u) => kind === null || u.type === kind)
      .filter((u) => minPop === 0 || (rowIn(l, u.i, year)?.[1] ?? 0) >= minPop)
      .map((u) => ({ u, v: valueOf(l, u, rank, year) }))
      .filter((x): x is { u: Unit; v: number } => x.v !== null && Number.isFinite(x.v))
      .sort((a, b) => order * (a.v - b.v) || a.u.i - b.u.i);
    const vals = list.map((x) => x.v).sort((a, b) => a - b);
    const mid =
      vals.length === 0
        ? null
        : vals.length % 2
          ? vals[(vals.length - 1) / 2]!
          : (vals[vals.length / 2 - 1]! + vals[vals.length / 2]!) / 2;
    const money = !["residents", "employees", "students"].includes(rank);
    const fmt = (v: number) =>
      money ? (rank.includes("per_") ? whole(v) : usd(v / 1000)) : num(Math.round(v));
    const results = list.slice(0, limit).map((x, k) => ({
      rank: k + 1,
      name: x.u.name,
      kind: TYPE_WORDS[x.u.type].one,
      county: x.u.county === "" ? null : x.u.county,
      value: Math.round(x.v),
      page: x.u.page,
    }));
    const what = kind === null ? "local governments" : TYPE_WORDS[kind].many;
    const yearWords = ["employees", "students", "spending_per_student"].includes(rank)
      ? "their latest year"
      : `Census's ${year} survey`;
    return {
      state: state.name,
      measure: rank,
      year: yearWords,
      order: order === 1 ? "lowest first" : "highest first",
      count_considered: list.length,
      median: mid === null ? null : Math.round(mid),
      results,
      notes: [
        ...notes,
        ...(l.complete.includes(year)
          ? []
          : [`${year} lists a sample: governments Census didn't survey that year aren't ranked.`]),
      ],
      summary: [
        `Of ${num(list.length)} ${what} in ${state.name} with a figure (${yearWords}), ${order === 1 ? "lowest" : "highest"} ${rank.replace(/_/g, " ")}: ${results
          .slice(0, 5)
          .map((r) => `${r.name} ${fmt(r.value)}`)
          .join("; ")}.${mid === null ? "" : ` The median is ${fmt(mid)}.`}`,
      ],
      sources: [...sources, ...results.slice(0, 2).map((r) => ({ label: r.name, href: r.page }))],
    };
  }

  // The state's overview.
  const pub = l.published.find((p) => p[0] === year)!;
  const byKind = LOCAL_TYPES.map((t) => {
    const inYear = units.filter((u) => u.type === t && rowIn(l, u.i, year) !== undefined);
    return {
      kind: TYPE_WORDS[t].many,
      count: inYear.length,
      spending: inYear.reduce((a, u) => a + rowIn(l, u.i, year)![3]!, 0) * 1000,
    };
  }).filter((x) => x.count > 0);
  const largest = units
    .map((u) => ({ u, v: rowIn(l, u.i, year)?.[3] ?? 0 }))
    .sort((a, b) => b.v - a.v)
    .slice(0, 5);
  return {
    state: state.name,
    year,
    every_government_listed: l.complete.includes(year),
    census_total: { revenue: pub[1]! * 1000, spending: pub[2]! * 1000, debt: pub[3]! * 1000 },
    by_kind: byKind,
    largest: largest.map((x) => ({ name: x.u.name, spending: x.v * 1000, page: x.u.page })),
    notes: [
      ...notes,
      "The kinds' own totals include money passed to other local governments; Census's total counts it once.",
    ],
    summary: [
      `In Census's ${year} survey, ${state.name}'s local governments spent ${usd(pub[2]!)} (money passed between them counted once), and owed ${usd(pub[3]!)}.`,
      `By kind: ${byKind.map((k) => `${num(k.count)} ${k.kind} spent ${usd(k.spending / 1000)}`).join("; ")}.`,
      `Largest: ${largest.map((x) => `${x.u.name} ${usd(x.v)}`).join("; ")}.`,
    ],
    sources,
  };
}

export const LOCAL_TOOL = {
  name: "get_local",
  description:
    "A state's local governments (counties, cities and towns, townships, special districts, school districts) from Census: with query, one government's spending, revenue, debt, residents, employees and (schools) students and spending per student, every year Census lists it; with rank_by, a ranking within the state (optionally of one kind, one year, above a population), with the median; with neither, the state's local totals by kind and the largest. Give a state, or a city to mean its state.",
  input_schema: {
    type: "object",
    properties: {
      place: { type: "string", description: 'A state: "Minnesota", "MN".' },
      query: {
        type: "string",
        description:
          'One or two words of the government\'s name: "Hennepin", "Anoka-Hennepin", "Duluth".',
      },
      kind: {
        type: "string",
        enum: ["county", "city", "township", "special_district", "school_district"],
      },
      rank_by: { type: "string", enum: [...RANK_MEASURES] },
      order: { type: "string", enum: ["desc", "asc"] },
      year: {
        type: "integer",
        description: "A Census survey year; defaults to the latest that lists every government.",
      },
      min_population: { type: "integer" },
      limit: { type: "integer" },
    },
    required: ["place"],
  },
} as const;
