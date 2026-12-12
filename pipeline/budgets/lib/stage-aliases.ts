// Column headers that name a budget stage in a publisher's own shorthand, which the general stage
// words in checks.ts do not recognise. Each entry is approved by the budgets lead for one
// publisher, says which stage the shorthand means, and is matched against a whole column header.
// A header matching an alias names that stage, and only that stage; the general "not a budget"
// words (actual, estimate, forecast...) are not applied to it, because the alias was approved
// knowing what the publisher's label says.
import type { BudgetStage } from "../../../schema/budgets.ts";

export interface StageAlias {
  /** Matches the whole column header, as printed. */
  pattern: RegExp;
  stage: BudgetStage;
  /** Whose shorthand this is and what it means. */
  publisher: string;
  meaning: string;
}

export const STAGE_ALIASES: readonly StageAlias[] = [
  {
    pattern: /^(Gov Rec|Governor's Rec) (19|20)\d{2}$/,
    stage: "proposed",
    publisher: "Minnesota Management and Budget",
    meaning: "The Governor's budget recommendation for the fiscal year",
  },
  {
    pattern: /^EOS \d{2} Fcst (19|20)\d{2}$/,
    stage: "adopted",
    publisher: "Minnesota Management and Budget",
    meaning:
      "End of Session forecast: Minnesota Management and Budget's end-of-session estimate of the enacted budget",
  },
  {
    pattern: /^Appropriations Recommended (19|20)\d{2}-\d{2}$/,
    stage: "proposed",
    publisher: "New York State Division of the Budget",
    meaning:
      'Appropriations recommended in the Governor\'s Executive Budget for the fiscal year (the general stage words read the noun "Appropriations" as the adopted stage)',
  },
];

/** The stage a column header names through an approved alias, or null. */
export function aliasStage(column: string): BudgetStage | null {
  const trimmed = column.trim();
  return STAGE_ALIASES.find((a) => a.pattern.test(trimmed))?.stage ?? null;
}
