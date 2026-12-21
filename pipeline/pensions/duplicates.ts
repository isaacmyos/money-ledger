// Census's unit file sometimes lists one large fund twice under two ids: Illinois's Firefighters'
// Pension Investment Fund appears as 250759 and 251547 in 2023-2025 with the same benefits paid
// to the dollar, and Colorado's FPPA statewide plan as 244176 and 252446 in 2025. Census's state
// totals then count it twice. We keep Census's numbers and say so.
//
// Only large funds with reported (not estimated) figures are compared: Census's imputation gives
// many small systems the same estimated figures, which is not the same thing.
import type { PensionLevel, PensionSystem } from "../../schema/pensions.ts";
import { itemAt } from "../../shared/must.ts";

/** Funds this large are compared. */
const MIN_ASSETS = 1_000_000_000;
/** Cash and investments within this share of each other, with identical benefits paid. */
const ASSET_TOLERANCE = 0.01;

type Year = PensionSystem["years"][number];

export interface Duplicate {
  year: number;
  level: PensionLevel;
  a: PensionSystem;
  b: PensionSystem;
  benefits: number;
}

const value = (y: Year, m: "assets" | "benefitsPaid") =>
  y[m].kind === "value" && !y.estimated.includes(m) ? y[m].amount : null;

/** Pairs of systems in one state that look like the same fund listed twice. */
export function findDuplicates(systems: readonly PensionSystem[]): Duplicate[] {
  const out: Duplicate[] = [];
  const years = new Set(systems.flatMap((s) => s.years.map((y) => y.surveyYear)));
  for (const year of [...years].sort()) {
    const rows = systems.flatMap((s) => {
      const y = s.years.find((x) => x.surveyYear === year);
      const assets = y ? value(y, "assets") : null;
      const benefits = y ? value(y, "benefitsPaid") : null;
      return y && assets !== null && benefits !== null && benefits > 0 && assets >= MIN_ASSETS
        ? [{ s, assets, benefits }]
        : [];
    });
    for (let i = 0; i < rows.length; i++) {
      for (let j = i + 1; j < rows.length; j++) {
        const [p, q] = [itemAt(rows, i), itemAt(rows, j)];
        const close =
          Math.abs(p.assets - q.assets) <= ASSET_TOLERANCE * Math.max(p.assets, q.assets);
        if (p.benefits !== q.benefits || !close) continue;
        const level: PensionLevel =
          p.s.administeredBy === q.s.administeredBy ? p.s.administeredBy : "state_and_local";
        out.push({ year, level, a: p.s, b: q.s, benefits: p.benefits });
      }
    }
  }
  return out;
}

const LEVEL_WORDS: Readonly<Record<PensionLevel, string>> = {
  state: "state-administered systems",
  local: "locally administered systems",
  state_and_local: "all systems in the state",
};

export function duplicateNote(d: Duplicate): string {
  return `Census's ${d.year} unit file lists ${d.a.name.trim()} (id ${d.a.censusId}) and ${d.b.name.trim()} (id ${d.b.censusId}) with the same benefits paid ($${d.benefits.toLocaleString("en-US")}) and nearly the same cash and investments. They look like one fund listed twice, so Census's ${d.year} totals for ${LEVEL_WORDS[d.level]} may count it twice. We show Census's totals as published.`;
}
