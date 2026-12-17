// Boston: the City's FY27-31 Five Year Capital Plan on Analyze Boston, one row per project with
// its department, its total project budget and its planned spending by year, and a data
// dictionary that defines each column. One period: the plan. Each project's total budget is
// checked against the sum of the authorizations and grants the dictionary says it is made of.
import { execFileSync } from "node:child_process";
import { join } from "node:path";
import { z } from "zod";
import type { CapitalDataset } from "../../../schema/capital.ts";
import { csvRecords } from "../../lib/csv.ts";
import { checkJson, parseJsonText } from "../../lib/read-json.ts";
import { RAW_REL_DIR, ROOT } from "../config.ts";
import { periodOf, type CapitalLine } from "../lib/aggregate.ts";
import { get, sourceOf, toCents } from "../lib/fetch.ts";
import type { CapitalPlace } from "../lib/place.ts";

const PACKAGE = "https://data.boston.gov/api/3/action/package_show?id=capital-budget";
const PAGE = "https://data.boston.gov/dataset/capital-budget";
const CSV_ID = "c62d666e-27ea-4c03-9cb1-d3a81a1fb641";
const DICT_ID = "6dc98699-e7fe-454b-8d52-9afb38e31809";
const PUBLISHER = "City of Boston, Office of Budget Management";
const TERMS =
  'Open Data Commons Public Domain Dedication and License (PDDL), the dataset\'s license on Analyze Boston. The City of Boston\'s Terms of Use (https://www.boston.gov/government/cabinets/innovation-and-technology/terms-use-and-privacy-policy-city-boston-digital) say "By using Boston.gov or any digital City service, you agree to our Terms of Use" and ask the user to "indemnify, hold harmless, and assume the defense of the City"; they were accepted by the site owner on December 15, 2026 (docs/data-terms.md, class B). The package was read through the CKAN API (reviewed exemption in pipeline/lib/robots.ts). Nothing was clicked or submitted.';

const packageShow = z.object({
  success: z.literal(true),
  result: z.object({
    resources: z.array(
      z.object({ id: z.string(), url: z.string().url(), last_modified: z.string().nullable() }),
    ),
  }),
});

/** A resource of the package: its download address and when it last changed. */
function resource(body: unknown, id: string): { url: string; modified: string } {
  const hit = checkJson(body, packageShow, PACKAGE).result.resources.find((x) => x.id === id);
  if (hit === undefined) throw new Error(`Analyze Boston: resource ${id} is gone`);
  return { url: hit.url, modified: (hit.last_modified ?? "").slice(0, 10) };
}

/** The dictionary's text, to check each quoted definition against. */
function pdfText(rel: string): string {
  return execFileSync("pdftotext", ["-layout", join(ROOT, rel), "-"], { encoding: "utf8" });
}

function quoted(text: string, quote: string): string {
  if (!text.replace(/\s+/g, " ").includes(quote))
    throw new Error(`Not in the dictionary: ${quote}`);
  return quote;
}

const COMPONENTS = [
  "Authorization_Existing",
  "Authorization_FY",
  "Authorization_Future",
  "OC_Existing",
  "OC_FY",
  "OC_Future",
  "Grant_Existing",
  "Grant_FY",
  "Grant_Future",
  "External_Funds",
] as const;
const YEAR_ONE = ["CapitalYear_1", "OC_Year_1", "Grant_Year_1"] as const;

export const boston: CapitalPlace = {
  placeId: "2507000",
  name: "Boston",
  kind: "city",
  async build(ctx) {
    const pkg = await get(ctx, "boston", "package.json", PACKAGE, "Capital Plan: package");
    const body = parseJsonText(pkg.bytes.toString("utf8"), PACKAGE);
    const csvRes = resource(body, CSV_ID);
    const dictRes = resource(body, DICT_ID);
    const csv = await get(
      ctx,
      "boston",
      "capital-plan.csv",
      csvRes.url,
      "FY27-31 Adopted Capital Plan (CSV)",
    );
    const dict = await get(
      ctx,
      "boston",
      "data-dictionary.pdf",
      dictRes.url,
      "Capital Plan data dictionary (PDF)",
    );
    const dictText = pdfText(`${RAW_REL_DIR}/boston/data-dictionary.pdf`);
    const rows = csvRecords(csv.bytes.toString("utf8").replace(/^\uFEFF/, ""));
    if (rows.length < 250) throw new Error(`Only ${rows.length} projects`);

    let printed = 0;
    let parts = 0;
    const lines: CapitalLine[] = rows.map((r) => {
      const total = toCents(r.Total_Project_Budget);
      const sum = COMPONENTS.reduce((s, k) => s + toCents(r[k]), 0);
      printed += total;
      parts += sum;
      return {
        agency: r.Department ?? "",
        code: r["Proj ID"] || null,
        name: r.Project_Name ?? "",
        cents: total,
        second: YEAR_ONE.reduce((s, k) => s + toCents(r[k]), 0),
      };
    });
    const asOf = csvRes.modified;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(asOf)) throw new Error("No date on the CSV");

    const dataset: CapitalDataset = {
      id: "boston-capital-plan",
      name: "Capital Plan (FY27-31 Adopted Capital Plan)",
      publisher: PUBLISHER,
      url: PAGE,
      record: "capital_plan",
      amountLabel: "Total project budget",
      amountDefinition: `Total project budget, in the data dictionary's words: “${quoted(dictText, "The sum of all authorizations and grants associated with a project, including External Funds.")}”`,
      secondLabel: "Planned in fiscal 2027",
      secondDefinition: `Planned spending in the plan's first year from City bonds, other City funds and grants together; the dictionary defines each as “${quoted(dictText, "Planned capital bond expenditures proposed in the new fiscal year (Year 1 of the five-year capital plan).")}”, and the same for other City funds and grants.`,
      yearDefinition:
        "One period: the five-year capital plan for fiscal years 2027 to 2031 (July 2026 to June 2031), as adopted. A project's total budget covers its whole life, including money authorized before the plan and money still to be proposed.",
      coverage:
        "Every project in the City's adopted five-year capital plan, including annual programs, with the department responsible for the asset once complete. Debt service and the operating budget are not in it.",
      agencyField: "Department",
      asOf,
      periods: [
        periodOf(
          { year: 2027, label: "Five-year capital plan, fiscal 2027 to 2031", planned: false },
          lines,
          true,
        ),
      ],
      checks: [
        {
          what: "Total project budget against the sum of its authorizations and grants, every project",
          printed: Math.round(printed / 100),
          extracted: Math.round(parts / 100),
          tolerance: 0,
          differs: null,
        },
      ],
      sourceIds: ["capital-boston-plan", "capital-boston-dictionary"],
      notes: [
        "The dataset's description calls this “a $4.4 Billion plan”; its projects' total budgets add to $4.47 billion, the figure shown here.",
      ],
    };
    const sources = [
      sourceOf(
        "capital-boston-plan",
        {
          publisher: PUBLISHER,
          dataset: `FY27-31 Adopted Capital Plan (CSV on Analyze Boston, resource ${CSV_ID}, updated ${asOf})`,
          url: PAGE,
          coversYear: 2027,
          terms: TERMS,
        },
        csv.entry,
      ),
      sourceOf(
        "capital-boston-dictionary",
        {
          publisher: PUBLISHER,
          dataset:
            "FY27-31 Capital Plan data dictionary (PDF on Analyze Boston), for the columns' definitions",
          url: PAGE,
          coversYear: 2027,
          terms: TERMS,
        },
        dict.entry,
      ),
    ];
    return { datasets: [dataset], sources };
  },
};
