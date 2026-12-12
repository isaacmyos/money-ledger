// Stage-label aliases for Nevada (32): this publisher's shorthand for a budget stage, approved by
// the budgets lead (docs/budgets-requests.md, Nevada, 2026-12-12) and loaded by
// pipeline/budgets/lib/stage-aliases.ts. Each pattern matches a whole column header as the place
// file records it.
import type { StageAlias } from "../lib/stage-aliases.ts";

export const ALIASES: readonly StageAlias[] = [
  // The Governor's Executive Budget heads the General Fund column of its summary tables "General
  // Fund Appropriations" (under "FY 2026"), which the general words read as the adopted stage. The
  // Nevada place file records those columns as "<table title as printed>: <header>", and the title
  // ("... EXECUTIVE BUDGET APPROPRIATIONS AND AUTHORIZATIONS BY FUNCTION") names the Governor's
  // book. The Fiscal Analysis Division's tables of the approved budget never match it.
  {
    pattern:
      /^(19|20)\d{2} - (19|20)\d{2} EXECUTIVE BUDGET APPROPRIATIONS AND AUTHORIZATIONS BY (FUNCTION|DEPARTMENT): FY (19|20)\d{2} General Fund Appropriations$/,
    stage: "proposed",
    publisher: "Nevada Governor's Finance Office, Budget Division",
    meaning:
      "The General Fund column of the Governor's Executive Budget summary tables, before the Legislature acts",
    approved: "2026-12-12",
  },
];
