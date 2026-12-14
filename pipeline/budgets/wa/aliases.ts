// Stage-label aliases for Washington (53), loaded by pipeline/budgets/lib/stage-aliases.ts. Each
// pattern matches a whole column header as pipeline/budgets/wa/53.ts records it: the edition of the
// operating budget bill, then the bill's own appropriation line.
//
// The Governor's budget is introduced in the Legislature as a bill "by request of Office of
// Financial Management" (in 2021, "by request of Office of the Governor"). Its lines read
// "General Fund—State Appropriation (FY 2026)", so the edition names the proposed stage
// ("introduced", "request") while the bill's own word "Appropriation" reads as the adopted stage in
// the general words; the alias says the introduced edition is the proposal. The enacted session law
// needs no alias: its header ("ESSB 5167, Chapter 424, Laws of 2025: General Fund—State
// Appropriation (FY 2026)") names only the adopted stage.
//
// APPROVED by the budgets lead 2026-12-12, as written (docs/budgets-requests.md, Washington 1).
//
// The Legislature's four-year outlook of the budget it passes ("Funds Subject to Outlook",
// fiscal.wa.gov) is titled for the conference budget: "2025-27 Omnibus Operating Budget, Conference
// Proposal (H-2387), Funds Subject to Outlook" (2021 to 2025), "2019-21 Omnibus Operating Budget,
// Proposed Final Budget, Funds Subject to Outlook" (2019), "OUTLOOK: June 30th Proposed
// Compromise, Near GF-S & Opportunity Pathways Account" (2017). Its "Forecasted Revenues" for a
// budget year are the official revenue forecast the enacted budget is built on, recorded as
// "Budgeted revenue estimate (...)" under the lead's revenue ruling (docs/budgets-requests.md,
// Ohio, 2026-12-12). The conference budget is the one both chambers passed, so the edition is the
// adopted budget; "Proposal" and "Proposed" would read as proposed in the general words, and
// "Forecasted" is refused by the "not a budget" words. Added under the worker prompt's rule for a
// new edition name; listed for the lead in docs/budgets-requests.md (Revenue backfill, December
// 14, 2026). Tests: tests/budgets/wa-bill.test.ts, including headers they must not match.
import type { StageAlias } from "../lib/stage-aliases.ts";

export const ALIASES: readonly StageAlias[] = [
  {
    pattern:
      /^(SB|HB) \d{4} as introduced, by request of (Office of Financial Management|Office of the Governor): General Fund—State Appropriation \(FY (19|20)\d{2}\)$/,
    stage: "proposed",
    publisher:
      "Washington State Legislature (the Governor's operating budget bill, introduced by request of the Office of Financial Management)",
    meaning:
      "A fiscal year's General Fund—State appropriation line of the Governor's operating budget bill as introduced: the Governor's proposal, before the Legislature acts",
    approved: "2026-12-12",
  },
  {
    pattern:
      /^20\d\d-\d\d Omnibus Operating Budget, (Conference Proposal \(?H-\d{4}\)?|Proposed Final Budget), Funds Subject to Outlook: FY 20\d\d$/,
    stage: "adopted",
    publisher:
      "The Washington Legislature's fiscal committee staff (four-year outlook of the conference operating budget, fiscal.wa.gov)",
    meaning:
      "A fiscal year's column of the Legislature's outlook of the conference operating budget both chambers passed: the revenue forecast the enacted budget is built on (the budgeted revenue estimate of the adopted budget)",
  },
  {
    pattern:
      /^OUTLOOK: June 30th Proposed Compromise, Near GF-S & Opportunity Pathways Account: FY 20\d\d$/,
    stage: "adopted",
    publisher:
      "The Washington Legislature's House fiscal committee staff (outlook of the June 30, 2017 compromise operating budget, fiscal.wa.gov)",
    meaning:
      "A fiscal year's column of the outlook of the compromise operating budget the Legislature passed on June 30, 2017 (SSB 5883): the revenue forecast the enacted budget is built on (the budgeted revenue estimate of the adopted budget)",
  },
];
