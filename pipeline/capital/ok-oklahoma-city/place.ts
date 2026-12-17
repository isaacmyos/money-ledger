// Oklahoma City: Public Infrastructure Projects (ArcGIS layer Infrastructure_Projects_OD), kept by
// the City's Public Works Department: each project's estimated cost, by project type. One period:
// the projects not yet complete (planned through closeout) as of the layer's last data edit.
// Segments of one project with one name are added together. Rows with no estimated budget, and
// completed projects, are left out and counted in the notes.
import { arcgisCapital } from "../lib/arcgis.ts";
import type { CapitalPlace } from "../lib/place.ts";
import { TERMS } from "../lib/terms.ts";

const NOT_COMPLETE = "projphase <> '6'";
const HAS_BUDGET = "estcost > 0";

export const oklahomaCity: CapitalPlace = {
  placeId: "4055000",
  name: "Oklahoma City",
  kind: "city",
  async build(ctx) {
    const built = await arcgisCapital(ctx, {
      folder: "oklahoma-city",
      layer:
        "https://services5.arcgis.com/2mOVdIcRtNH2JsSF/arcgis/rest/services/Infrastructure_Projects_OD/FeatureServer/0",
      item: "d5e6fb99125c44a6b5165336607fe199",
      agency: "projtype",
      name: "projname",
      amount: "estcost",
      where: `${NOT_COMPLETE} AND ${HAS_BUDGET}`,
      quotes: [
        "Estimated Budget - Estimated project cost in USD.",
        "Project Phase - Current phase of project.",
        "Expenditures - Actual amount spent of on project in USD.",
        "This dataset does not include projects managed by trusts such as OCWUT (Utilities Department)",
      ],
      leftOut: [
        {
          where: `${NOT_COMPLETE} AND (estcost IS NULL OR estcost = 0)`,
          words: (n) =>
            `Left out: ${n.toLocaleString("en-US")} mapped segments of projects not yet complete that have no estimated budget in the layer (empty or zero), which this page doesn't count as zero.`,
        },
        {
          where: "projphase = '6'",
          words: (n) =>
            `Left out: ${n.toLocaleString("en-US")} mapped segments of completed projects (phase “Complete”).`,
        },
      ],
      period: (asOf) => {
        const [y, m] = asOf.split("-").map(Number) as [number, number];
        const fy = m >= 7 ? y + 1 : y;
        return {
          year: fy,
          label: `Projects planned or under way, fiscal ${fy} (July ${fy - 1} to June ${fy})`,
          planned: false,
        };
      },
      words: {
        id: "okc-public-infrastructure-projects",
        name: "Public Infrastructure Projects",
        publisher: "City of Oklahoma City, Public Works Department",
        publisherShort: "City of Oklahoma City, Public Works Department",
        url: "https://data.okc.gov/datasets/d5e6fb99125c44a6b5165336607fe199",
        record: "active_projects",
        amountLabel: "Estimated budget",
        amountDefinition:
          "Estimated Budget: “Estimated project cost in USD” (the dataset's data dictionary). A project's mapped segments that share its name are added together here.",
        yearDefinition:
          "One list of the City's public infrastructure projects in the phases before completion (plan, predesign, design, construction and closeout), as of the date the layer's data was last edited; “Project Phase - Current phase of project” in the data dictionary. It is named by the City's fiscal year (July to June) under way at that date. Estimated costs are for each project's whole life, not for one year.",
        coverage:
          "Public infrastructure projects for streets, bridges, traffic, drainage, parks and facilities, funded by the City's general obligation bonds, sales tax programs and other sources. The data dictionary says the dataset “does not include projects managed by trusts such as OCWUT (Utilities Department)”. The department field is empty for most projects, so lines are grouped by the layer's project type, as the City records it.",
        agencyField: "Project type",
        terms: TERMS.oklahomaCity,
        notes: [
          "The layer also has an Expenditures column (“Actual amount spent of on project in USD”), but it is filled for few projects, so no spending figure is shown.",
          "The layer is a map of projects that the Public Works Department updates “on an as needed basis”; its estimated budgets are the City's estimates, not appropriations.",
        ],
      },
    });
    return { datasets: [built.dataset], sources: built.sources };
  },
};
