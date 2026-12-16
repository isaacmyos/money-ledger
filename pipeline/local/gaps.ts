// Writes data/gaps.json's local-government entries (dataset "local"): one for each state whose
// local layer the pipeline held back because Census's own files don't agree (pipeline/local/run.ts,
// "held back"). The Local tab then says why, instead of nothing. Entries for other datasets are
// kept as they are, in the same order, so the payroll writer's check (pipeline/payroll/gaps.ts)
// still finds the file in step.
//
// Evidence (December 16, 2026): Census revised its 2022 Individual Unit File (item file dated
// July 15, 2026; zip posted August 4, 2026) after making the 2022 state-by-level file inside the
// same zip, and its newest published local totals (GS00LOCALFIN, posted September 24, 2026) carry
// the same unrevised figures, so neither release matches the revised unit file for these states:
// - Illinois, townships' debt: $74.4 million in the unit file, $76.2 million published.
// - Pennsylvania, townships' general revenue and spending: 99.7% and 99.65% of the published totals.
// - California, cities' general revenue: 99.72% of the published total.
// - New Jersey, employees: the 2022 ASPEP unit file has 384,085 local government employees and
//   157,454 for the state government; Census's published tables (GS00EMP01 and GS00EMP02, on the
//   Workforce tab) have 397,170 and 144,369, the same people counted at a different level.
// - Oklahoma, cities' general revenue: 99.33%; the unit file has their special assessments (U20)
//   at -$18.9 million, the published total at $24.4 million.
// - Iowa, cities' general revenue: 99.2%; the unit file has its cities' special assessments
//   (U20) at -$15.4 million, the published total at $36.6 million.
//
//   npx tsx pipeline/local/gaps.ts           # rewrite the local entries
//   npx tsx pipeline/local/gaps.ts --check   # fail if data/gaps.json is out of step
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import prettier from "prettier";
import { validateGapsFile, type Gap } from "../../schema/gaps.ts";
import { STATES } from "../census/states.ts";

const ROOT = join(import.meta.dirname, "..", "..");
const GAPS = join(ROOT, "data", "gaps.json");
const CHECKED = "2026-12-16";

/** States held back, with what doesn't match: a kind of government, or the employee count. */
export const HELD: Record<string, string> = {
  "06": "cities",
  "17": "townships",
  "19": "cities",
  "34": "employee count",
  "40": "cities",
  "42": "townships",
};

const FINANCES_PAGE = {
  label: "Census Bureau: State and Local Government Finances",
  url: "https://www.census.gov/programs-surveys/gov-finances.html",
};

export function localGaps(): Gap[] {
  return Object.entries(HELD).map(([fips, kind]) => {
    const state = STATES.find((s) => s.fips === fips);
    if (state === undefined) throw new Error(`No state ${fips}`);
    if (existsSync(join(ROOT, "data", "local", `${fips}.json`)))
      throw new Error(`${state.name} has a local file and a gap: remove one`);
    return {
      placeId: fips,
      dataset: "local",
      reason: "not_reconciled",
      text: `Census's 2022 file for ${state.name}'s local governments doesn't yet match its own published totals (for its ${kind}), so this tab waits for Census to reconcile them.`,
      links: [FINANCES_PAGE],
      checked: CHECKED,
    };
  });
}

async function main(): Promise<void> {
  const current = validateGapsFile(JSON.parse(readFileSync(GAPS, "utf8")));
  const others = current.gaps.filter((g) => g.dataset !== "local");
  // Local entries go before the payroll entries, which pipeline/payroll/gaps.ts writes last.
  const next = validateGapsFile({
    about: current.about,
    gaps: [
      ...others.filter((g) => g.dataset !== "payroll"),
      ...localGaps(),
      ...others.filter((g) => g.dataset === "payroll"),
    ],
  });
  const text = await prettier.format(JSON.stringify(next, null, 2), {
    parser: "json",
    filepath: GAPS,
  });
  if (process.argv.includes("--check")) {
    if (text !== readFileSync(GAPS, "utf8")) {
      console.error("data/gaps.json is out of step: run npx tsx pipeline/local/gaps.ts");
      process.exit(1);
    }
    return;
  }
  writeFileSync(GAPS, text);
  console.log(`data/gaps.json: ${localGaps().length} local entries`);
}

if (import.meta.url === `file://${process.argv[1]}`) await main();
