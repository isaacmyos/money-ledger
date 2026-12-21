// Why a state's tax expenditure report isn't on the site, for readers: data/gaps.json, dataset
// "tax_breaks" (docs/tax-breaks-method.md has the working notes). Only states whose report was
// looked for and found unusable are listed; a state with no entry hasn't been read yet.
//
//   npx tsx pipeline/tax-breaks/gaps.ts           # rewrite the entries
//   npx tsx pipeline/tax-breaks/gaps.ts --check   # fail if data/gaps.json is out of step
import type { Gap } from "../../schema/gaps.ts";
import { writeDatasetGaps } from "../lib/gaps-file.ts";
import { checkOnly } from "../lib/generated.ts";
import { isMain } from "../lib/cli.ts";

const CHECKED = "2026-12-17";

export const TAX_BREAK_GAPS: readonly Gap[] = [
  {
    placeId: "04",
    dataset: "tax_breaks",
    reason: "rules_disallow",
    text: "Arizona's Department of Revenue publishes tax expenditure reports, but its website's rules for automated tools don't allow collecting them, so they can only be read there by a person.",
    links: [
      {
        label: "Arizona Department of Revenue: tax expenditure reports",
        url: "https://azdor.gov/reports-statistics-and-legal-research/tax-expenditure-reports",
      },
    ],
    checked: CHECKED,
  },
  {
    placeId: "08",
    dataset: "tax_breaks",
    reason: "blocks_automated",
    text: "Colorado's Department of Revenue website turns away automated requests, so its tax expenditure report couldn't be read for this site.",
    links: [
      { label: "Colorado Department of Revenue: taxation", url: "https://tax.colorado.gov/" },
    ],
    checked: CHECKED,
  },
  {
    placeId: "12",
    dataset: "tax_breaks",
    reason: "incomplete",
    text: "Florida's tax preferences are estimated in the Florida Tax Handbook, tax by tax across its chapters. The sales tax's list marks the items its total leaves out only by setting them in italics, which a reading of the text can't see, so the list couldn't be checked against the handbook's own totals.",
    links: [
      {
        label: "Florida Office of Economic and Demographic Research: Florida Tax Handbook",
        url: "https://edr.state.fl.us/Content/revenues/reports/tax-handbook/index.cfm",
      },
    ],
    checked: CHECKED,
  },
  {
    placeId: "13",
    dataset: "tax_breaks",
    reason: "incomplete",
    text: "Georgia's Tax Expenditure Report prints no total or subtotal of its estimates, only a few credits' sums across the taxes they reduce, so a reading of its tables couldn't be checked against the report's own figures.",
    links: [
      {
        label: "Georgia Governor's Office of Planning and Budget: tax expenditure reports",
        url: "https://opb.georgia.gov/budget-information/budget-documents/tax-expenditure-reports",
      },
    ],
    checked: CHECKED,
  },
  {
    placeId: "17",
    dataset: "tax_breaks",
    reason: "search_only",
    text: "The Illinois Comptroller's tax expenditure reports are reached only by choosing a year in a form on its website, which this site's tools don't fill in; they can be read there by a person.",
    links: [
      {
        label: "Illinois Comptroller: Tax Expenditure Report",
        url: "https://illinoiscomptroller.gov/financial-reports-data/find-a-report/tax-expenditure-report/",
      },
    ],
    checked: CHECKED,
  },
  {
    placeId: "26",
    dataset: "tax_breaks",
    reason: "blocks_automated",
    text: "Michigan's state website turns away automated requests, so the Treasury's report on tax credits, deductions and exemptions couldn't be read for this site.",
    links: [{ label: "Michigan Department of Treasury", url: "https://www.michigan.gov/treasury" }],
    checked: CHECKED,
  },
  {
    placeId: "34",
    dataset: "tax_breaks",
    reason: "incomplete",
    text: "New Jersey's Tax Expenditure Report prints no total or subtotal of its estimates, and its summary sets some figures on the line above their names, so a reading couldn't be checked against the report's own figures.",
    links: [
      {
        label: "New Jersey Division of Taxation: tax expenditure reports",
        url: "https://www.nj.gov/treasury/taxation/taxexpenditurereport.shtml",
      },
    ],
    checked: CHECKED,
  },
  {
    placeId: "42",
    dataset: "tax_breaks",
    reason: "incomplete",
    text: "Pennsylvania's Tax Expenditure Analysis says its estimates are not additive and prints no totals of them, so a reading of its pages couldn't be checked against the report's own figures.",
    links: [
      {
        label: "Pennsylvania Department of Revenue: tax expenditures",
        url: "https://www.pa.gov/agencies/revenue/resources/reports-and-statistics/tax-expenditures",
      },
    ],
    checked: CHECKED,
  },
  {
    placeId: "46",
    dataset: "tax_breaks",
    reason: "rules_disallow",
    text: "South Dakota publishes its tax expenditure estimates on Open SD, whose rules for automated tools don't allow collecting them; they can be looked up there by a person.",
    links: [
      { label: "Open SD: tax expenditures", url: "https://open.sd.gov/Tax_Expenditures.aspx" },
    ],
    checked: CHECKED,
  },
  {
    placeId: "51",
    dataset: "tax_breaks",
    reason: "not_published",
    text: "No Virginia tax expenditure report was found: the Volcker Alliance found none in fiscal 2015 to 2019, and none was found on the Department of Taxation's website on December 17, 2026.",
    links: [{ label: "Virginia Department of Taxation", url: "https://www.tax.virginia.gov/" }],
    checked: CHECKED,
  },
  {
    placeId: "53",
    dataset: "tax_breaks",
    reason: "blocks_automated",
    text: "Washington's Department of Revenue publishes a study of its tax exemptions, but its website turns away automated requests, so it couldn't be read for this site.",
    links: [
      {
        label: "Washington Department of Revenue: tax exemptions 2024",
        url: "https://dor.wa.gov/about/statistics-reports/tax-incentives/tax-exemptions-2024",
      },
    ],
    checked: CHECKED,
  },
];

if (isMain(import.meta)) await writeDatasetGaps("tax_breaks", TAX_BREAK_GAPS, checkOnly());
