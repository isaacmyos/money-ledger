// Why a state's tax expenditure report isn't on the site, for readers: data/gaps.json, dataset
// "tax_breaks" (docs/tax-breaks-method.md has the working notes). Only states whose report was
// looked for and found unusable are listed; a state with no entry hasn't been read yet.
//
//   npx tsx pipeline/tax-breaks/gaps.ts           # rewrite the entries
//   npx tsx pipeline/tax-breaks/gaps.ts --check   # fail if data/gaps.json is out of step
import type { Gap } from "../../schema/gaps.ts";
import { writeDatasetGaps } from "../lib/gaps-file.ts";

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
    placeId: "26",
    dataset: "tax_breaks",
    reason: "blocks_automated",
    text: "Michigan's state website turns away automated requests, so the Treasury's report on tax credits, deductions and exemptions couldn't be read for this site.",
    links: [{ label: "Michigan Department of Treasury", url: "https://www.michigan.gov/treasury" }],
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

if (import.meta.url === `file://${process.argv[1]}`)
  await writeDatasetGaps("tax_breaks", TAX_BREAK_GAPS, process.argv.includes("--check"));
