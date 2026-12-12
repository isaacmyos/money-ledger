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

/** A California summary schedule column: "SCHEDULE 9 AT 2026 BUDGET ACT: Estimated 2026-27 / Budget Total". */
function CA_SCHEDULE_COLUMN(edition: string): RegExp {
  return new RegExp(
    `^SCHEDULE \\d{1,2} ${edition}: ((Estimated|Proposed) )?(19|20)\\d{2}-\\d{2}\\*? / ` +
      "(General Fund|Special Funds|Selected Bond Funds|Budget Total|Federal Funds|Total|Expenditure Totals|Positions)$",
  );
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
  // California's Department of Finance heads the budget year's column "Estimated 2026-27" (Schedule
  // 4: "Proposed 2026-27*") in both editions of its summary schedules; only the schedule's title
  // names the edition. The California place file records each column as "<schedule title>:
  // <column header> / <fund>", so the stage comes from the edition, never from the header alone.
  {
    pattern: CA_SCHEDULE_COLUMN("AT (19|20)\\d{2}-\\d{2} GOVERNOR'S BUDGET"),
    stage: "proposed",
    publisher: "California Department of Finance",
    meaning:
      "The budget year's column of a summary schedule printed at the Governor's Budget (January)",
  },
  {
    pattern: CA_SCHEDULE_COLUMN("AT (19|20)\\d{2} BUDGET ACT"),
    stage: "adopted",
    publisher: "California Department of Finance",
    meaning:
      "The budget year's column of a summary schedule printed at the Budget Act (the enacted budget), whatever its header says",
  },
  {
    pattern: /^May Revision Total (State|General|Special|Bond) Fund\*$/,
    stage: "proposed",
    publisher: "California Department of Finance (eBudget)",
    meaning:
      "The Governor's May Revision of the proposed budget, before the Legislature acts (not a revised enacted budget)",
  },
  // Connecticut's budget acts head their two columns with the bare fiscal year ("2025-2026"). The
  // Connecticut place file records each column as "<act>: <column header>"; a bill receives a Public
  // Act or Special Act number only once both chambers have passed it, so the act names the stage.
  {
    pattern: /^(Public|Special) Act No\. \d{2}-\d{1,3}: (19|20)\d{2}-(19|20)\d{2}$/,
    stage: "adopted",
    publisher: "Connecticut General Assembly",
    meaning:
      "A fiscal year's column of the appropriation sections of an enacted Connecticut budget act (public or special act)",
  },
  // Florida's Governor's recommended act and the enacted General Appropriations Act print the same
  // summary schedules, headed "GOV REC FY 2026-27" or "CR/HB 5001E 2026" (CR: the conference
  // report), and the same act total. The Florida place file records each column as "<edition
  // printed at the top of the page>: <column header> / <column>", so the stage comes from the
  // edition: the Governor's recommended act, or the enrolled act as both chambers passed it.
  {
    pattern:
      /^FISCAL YEAR (19|20)\d{2}-((19|20)\d{2}|\d{2}) GOVERNOR[’']S RECOMMENDED GENERAL APPROPRIATIONS ACT: (GOV RECS? FY (19|20)\d{2}-\d{2} \/ (GEN REVENUE|TRUST FUNDS|ALL FUNDS|GENERAL REVENUE|LOTTERY|PECO|TOBACCO|OTHER TRUST|POSITIONS)|TOTAL THIS GENERAL APPROPRIATION ACT)$/,
    stage: "proposed",
    publisher: "Executive Office of the Governor of Florida",
    meaning:
      "A column, or the act total, of the Governor's recommended General Appropriations Act (GOV REC: the Governor's recommendation), before the Legislature acts",
  },
  {
    pattern:
      /^ENROLLED ((19|20)\d{2} LEGISLATURE (SB|HB) \d{4}[A-Z]?, (FIRST|SECOND|THIRD|1ST|2ND|3RD) ENGROSSED|(SB|HB) \d{4}[A-Z]?, ENGROSSED \d (19|20)\d{2} LEGISLATURE): (CR\/(SB|HB) \d{4}[A-Z]?( FY ?((19|20)\d{2}|\d{2})-\d{2}| (19|20)\d{2})? \/ (GEN REVENUE|TRUST FUNDS|ALL FUNDS|GENERAL REVENUE|LOTTERY|PECO|TOBACCO|OTHER TRUST|POSITIONS)|TOTAL THIS GENERAL APPROPRIATION ACT)$/,
    stage: "adopted",
    publisher: "Florida Legislature",
    meaning:
      "A column, or the act total, of the enrolled General Appropriations Act: the conference report (CR) as both chambers passed it and presented it to the Governor, before line-item vetoes",
  },
  // Pennsylvania's Governor's Executive Budget (the book, with its General Fund tracking run) heads
  // the budget year's column "2026-27 Budget" (the Department Funding Summary heads its columns
  // with fund names only), and the Office of the Budget's enacted General Fund run of 2026-27
  // heads it the same way. The Pennsylvania place file records each proposed column as
  // "Governor's Executive Budget <edition>, <table>: <column header>", so the stage comes from
  // the edition; the "Budget" header must be the edition's own year.
  {
    pattern:
      /^Governor's Executive Budget ((19|20)\d{2})-(\d{2}), (Summary of Revenues and Expenditures for the Operating Program|General Fund Revenue Summary|Authorized Salaried Complement by Agency|General Fund Tracking Run|Department Funding Summary): (\1-\3 Budget|General Fund|Motor License Fund|Lottery Fund|Federal Funds|Augmentations|Restricted|Other Funds)$/,
    stage: "proposed",
    publisher: "Pennsylvania Office of the Budget",
    meaning:
      "The budget year's column of a table in the Governor's Executive Budget (the Governor's proposal to the General Assembly), or a fund column of its Department Funding Summary",
  },
  // Illinois's Governor's Operating Budget book heads the budget year's column of Table I-A
  // "FY 2027 Recommended Appropriation": the Governor's recommendation, before the General
  // Assembly acts. The general words read "Appropriation" as the adopted stage, so the header
  // names both. The prior years' columns in the same table read "FY 2026 Enacted Appropriation".
  {
    pattern: /^FY (19|20)\d{2} Recommended Appropriation$/,
    stage: "proposed",
    publisher: "Illinois Governor's Office of Management and Budget",
    meaning:
      "The Governor's recommended appropriation for the fiscal year, in Table I-A of the proposed Operating Budget book",
  },
];

/** The stage a column header names through an approved alias, or null. */
export function aliasStage(column: string): BudgetStage | null {
  const trimmed = column.trim();
  return STAGE_ALIASES.find((a) => a.pattern.test(trimmed))?.stage ?? null;
}
