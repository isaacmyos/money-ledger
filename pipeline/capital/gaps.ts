// Why a place's own capital data isn't on the site, for readers: data/gaps.json, dataset
// "capital" (docs/capital-method.md has the triage of every machine-readable candidate). Places
// whose data is usable but not built yet have no entry: their page says it hasn't been added.
//
//   npx tsx pipeline/capital/gaps.ts           # rewrite the entries
//   npx tsx pipeline/capital/gaps.ts --check   # fail if data/gaps.json is out of step
import type { Gap } from "../../schema/gaps.ts";
import { writeDatasetGaps } from "../lib/gaps-file.ts";

const CHECKED = "2026-12-17";

const debtOnly = (placeId: string, name: string, label: string, url: string): Gap => ({
  placeId,
  dataset: "capital",
  reason: "search_only",
  text: `${name} publishes its debt as data, but its capital budget and projects only inside its budget documents, not as a file that can be read line by line.`,
  links: [{ label, url }],
  checked: CHECKED,
});

const outdated = (placeId: string, text: string, label: string, url: string): Gap => ({
  placeId,
  dataset: "capital",
  reason: "incomplete",
  text,
  links: [{ label, url }],
  checked: CHECKED,
});

export const CAPITAL_GAPS: readonly Gap[] = [
  debtOnly("02", "Alaska", "Alaska open data", "https://stateofalaska.data.socrata.com/"),
  debtOnly("09", "Connecticut", "Connecticut open data", "https://data.ct.gov/"),
  debtOnly(
    "36",
    "New York State",
    "New York State open data: debt of state authorities",
    "https://data.ny.gov/resource/f7ju-wpvk",
  ),
  debtOnly("48", "Texas", "Texas Bond Review Board", "https://www.brb.texas.gov/"),
  outdated(
    "40",
    "Oklahoma's open data portal has capital plan submissions only for fiscal year 2015, so it can't show the State's current capital plans.",
    "Oklahoma capital improvements plan submittals, fiscal 2015",
    "https://data.ok.gov/dataset/capital-improvements-plan-project-submittals-fiscal-year-2015",
  ),
  {
    placeId: "0666000",
    dataset: "capital",
    reason: "terms_required",
    text: "San Diego publishes its capital budget and spending as downloadable files, but the City's open data terms say that downloading the data means agreeing to them, and this site hasn't accepted those terms.",
    links: [
      {
        label: "San Diego open data: capital budget",
        url: "https://data.sandiego.gov/datasets/cip-fy-budget/",
      },
    ],
    checked: CHECKED,
  },
  outdated(
    "3755000",
    "Raleigh's capital projects data is the five-year plan adopted for fiscal 2017 to 2021 and hasn't been updated since 2018, so it can't show the City's current plans.",
    "Raleigh open data",
    "https://data.raleighnc.gov/",
  ),
  outdated(
    "4819000",
    "Dallas's capital improvement program dataset was last uploaded in 2021; its newer bond data are project locations without budgets, so the City's current plans can't be shown.",
    "Dallas open data: capital improvement program",
    "https://www.dallasopendata.com/d/vtsj-956s",
  ),
  outdated(
    "4835000",
    "Houston's capital improvement plan spreadsheet on its open data portal was last uploaded in 2023, so it can't show the City's current plan.",
    "Houston open data: capital improvement plan",
    "https://data.houstontx.gov/dataset/city-of-houston-capital-improvement-plan",
  ),
  {
    placeId: "5363000",
    dataset: "capital",
    reason: "incomplete",
    text: "Seattle publishes its capital budget as a dataset, but the dataset doesn't say what its amounts are (adopted, proposed or planned), so they can't be labeled honestly.",
    links: [
      { label: "Seattle open data: capital budget", url: "https://data.seattle.gov/d/m6va-m4qe" },
    ],
    checked: CHECKED,
  },
];

if (import.meta.url === `file://${process.argv[1]}`)
  await writeDatasetGaps("capital", CAPITAL_GAPS, process.argv.includes("--check"));
