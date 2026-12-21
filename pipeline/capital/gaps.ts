// Why a place's own capital data isn't on the site, for readers: data/gaps.json, dataset
// "capital" (docs/capital-method.md has the triage of every machine-readable candidate). Places
// whose data is usable but not built yet have no entry: their page says it hasn't been added.
//
//   npx tsx pipeline/capital/gaps.ts           # rewrite the entries
//   npx tsx pipeline/capital/gaps.ts --check   # fail if data/gaps.json is out of step
import type { Gap } from "../../schema/gaps.ts";
import { writeDatasetGaps } from "../lib/gaps-file.ts";
import { checkOnly } from "../lib/generated.ts";
import { isMain } from "../lib/cli.ts";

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

const undefinedAmounts = (placeId: string, text: string, label: string, url: string): Gap => ({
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
  undefinedAmounts(
    "2148003",
    "Louisville's open data has a Capital Projects layer, but it lists only 14 projects funded with American Rescue Plan money, not Louisville Metro's capital budget or plan, so it can't stand for the city's capital projects.",
    "Louisville open data: capital projects",
    "https://data.louisvilleky.gov/",
  ),
  undefinedAmounts(
    "2938000",
    "Kansas City's GO KC capital project table names its amount columns (current budget, original budget, actuals and two dozen more) without defining them, and its rows were last updated in October 2022, so its figures can't be labeled honestly.",
    "Kansas City open data: GO KC capital projects",
    "https://data.kcmo.org/d/5kdn-nmb7",
  ),
  undefinedAmounts(
    "3712000",
    "Charlotte maps its capital investment projects with a total project budget field, but the layers don't define it and split projects across point, line and polygon layers, so their figures can't be labeled or added honestly.",
    "Charlotte open data: capital improvement projects",
    "https://data.charlottenc.gov/",
  ),
  undefinedAmounts(
    "4159000",
    "Portland maps its capital improvement projects with budget and estimated-cost fields, but neither the layers nor their metadata define those fields, and projects are split across line and polygon layers, so their figures can't be labeled honestly.",
    "Portland Maps: capital improvement projects metadata",
    "https://www.portlandmaps.com/metadata/index.cfm?action=DisplayLayer&LayerID=53345",
  ),
  undefinedAmounts(
    "4513330",
    "Charleston maps its capital projects from the City budget with an estimated budget field, but the layer and its metadata don't define it (it is kept as text), so its figures can't be labeled honestly.",
    "Charleston open data: capital projects",
    "https://data-charleston-sc.opendata.arcgis.com/",
  ),
  undefinedAmounts(
    "4752004",
    "Nashville's capital projects map has project budget and cost-to-date fields, but neither the layer nor its description defines them, and its data was last edited in November 2022, so its figures can't be labeled honestly.",
    "Nashville open data: capital projects",
    "https://data.nashville.gov/",
  ),
  {
    placeId: "4865000",
    dataset: "capital",
    reason: "blocks_automated",
    text: "San Antonio's open data portal, which holds its bond project data, turns away automated requests, so the data couldn't be read for this site.",
    links: [
      {
        label: "San Antonio open data: bond projects",
        url: "https://data.sanantonio.gov/dataset/bond-project",
      },
    ],
    checked: CHECKED,
  },
  {
    placeId: "0668000",
    dataset: "capital",
    reason: "not_published",
    text: "San Jose's open data maps its capital improvement projects by location, phase and status, without any amounts, so there is no capital budget to show.",
    links: [
      {
        label: "San Jose open data: capital improvement project points",
        url: "https://data.sanjoseca.gov/dataset/capital-improvement-project-points",
      },
    ],
    checked: CHECKED,
  },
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

if (isMain(import.meta)) await writeDatasetGaps("capital", CAPITAL_GAPS, checkOnly());
