// Every tool Ask AI offers the model, in the order it reads them. Adding a tool is its file in this
// folder and a line here: the definitions the model is sent, the tools' lines in the system prompt,
// the steps the reader sees and the dispatch all come from this list.
import { agencyPayees } from "./agency-payees.ts";
import { getAgency } from "./agency.ts";
import { getAudits } from "./audits.ts";
import { getBudget } from "./budget.ts";
import { getCheckbook } from "./checkbook.ts";
import { comparePlaces } from "./compare.ts";
import { getContracts } from "./contracts.ts";
import type { AskTool, Facts, ToolDef, ToolOutput } from "./define.ts";
import { getFederalMoney } from "./federal-money.ts";
import { getFinances } from "./finances.ts";
import { findPlaces } from "./find-places.ts";
import { getGrants } from "./grants.ts";
import { getLocal } from "./local.ts";
import { rankPlaces } from "./rank.ts";
import { searchPayees } from "./search-payees.ts";
import { getTaxBreaks } from "./tax-breaks.ts";
import { whyMissing } from "./why-missing.ts";
import { getWorkforce } from "./workforce.ts";

export const TOOLS: readonly AskTool[] = [
  getFinances,
  getBudget,
  getCheckbook,
  searchPayees,
  agencyPayees,
  getWorkforce,
  getLocal,
  getAgency,
  getGrants,
  getContracts,
  getTaxBreaks,
  getAudits,
  getFederalMoney,
  comparePlaces,
  rankPlaces,
  whyMissing,
  findPlaces,
];

const BY_NAME = new Map(TOOLS.map((t) => [t.def.name, t]));

/** The tools as the model is sent them. */
export const TOOL_DEFS: readonly ToolDef[] = TOOLS.map((t) => t.def);

/** Each tool's line in the system prompt, as a bullet. */
export const TOOL_PROMPT_LINES: readonly string[] = TOOLS.map((t) => `- ${t.prompt}`);

/** A short label for the reader while a tool runs: "Looked up Minnesota's finances". */
export function stepLabel(name: string, input: unknown): string {
  return BY_NAME.get(name)?.step(input) ?? "Looked something up";
}

/** Runs one tool. Never throws: a bad name or input becomes an error the model can read. */
export function runTool(facts: Facts, name: string, input: unknown): ToolOutput {
  return BY_NAME.get(name)?.run(facts, input) ?? { error: `Unknown tool "${name}".` };
}
