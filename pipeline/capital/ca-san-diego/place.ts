// San Diego: Capital Improvements Program (CIP) Budget by fiscal year, Department of Finance, on
// the City's open data portal: adopted (and some proposed) CIP budgets by project, fund and
// expense account, with the department that owns each asset. Only the adopted rows are shown,
// one period per fiscal year; a project's accounts and funds are added together.
import type { CapitalDataset } from "../../../schema/capital.ts";
import { csvRecords } from "../../lib/csv.ts";
import { periodOf, type CapitalLine } from "../lib/aggregate.ts";
import type { CapitalPlace } from "../lib/place.ts";
import { TERMS } from "../lib/terms.ts";
import { fetchPlaceFile } from "../../lib/place-layer.ts";
import { sourceOf } from "../../lib/receipts.ts";
import { toCents } from "../../lib/money.ts";
import { MONTHS } from "../../../shared/months.ts";
import { capture, entryOf, lastOf } from "../../../shared/must.ts";

const PAGE = "https://data.sandiego.gov/datasets/cip-fy-budget/";
const CSV = "https://seshat.datasd.org/cip_fy_budget/budget_capital_fy_datasd.csv";
const DICTIONARY = "https://seshat.datasd.org/cip_fy_budget/capital_budget_dictionary_datasd.csv";
const PUBLISHER = "City of San Diego, Department of Finance";
const YEARS = 12;

export const sanDiego: CapitalPlace = {
  placeId: "0666000",
  name: "San Diego",
  kind: "city",
  async build(ctx) {
    const page = await fetchPlaceFile(
      ctx,
      "san-diego",
      "dataset.html",
      PAGE,
      "CIP Budget by fiscal year: dataset page",
    );
    const csv = await fetchPlaceFile(
      ctx,
      "san-diego",
      "budget_capital_fy_datasd.csv",
      CSV,
      "CIP Budget by fiscal year (CSV)",
    );
    const dict = await fetchPlaceFile(
      ctx,
      "san-diego",
      "capital_budget_dictionary_datasd.csv",
      DICTIONARY,
      "CIP Budget data dictionary (CSV)",
    );
    const text = page.bytes
      .toString("utf8")
      .replace(/<[^>]+>/g, " ")
      .replace(/\s+/g, " ");
    const updated = /Updated (\w{3}) (\d{1,2}), (\d{4})/.exec(text);
    if (updated === null) throw new Error("No date on the dataset page");
    const month =
      ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"].indexOf(
        capture(updated, 1),
      ) + 1;
    if (month === 0) throw new Error(`Not a month: ${updated[1]}`);
    const asOf = `${updated[3]}-${String(month).padStart(2, "0")}-${capture(updated, 2).padStart(2, "0")}`;
    const defs = new Map(
      csvRecords(dict.bytes.toString("utf8")).map((r) => [
        r.field ?? r.Field ?? "",
        r.description ?? r.Description ?? "",
      ]),
    );
    if (defs.get("amount") !== "Amount budgeted")
      throw new Error(`amount is now: ${defs.get("amount")}`);
    const rows = csvRecords(csv.bytes.toString("utf8"));
    const byYear = new Map<number, CapitalLine[]>();
    for (const r of rows) {
      if (r.budget_cycle !== "adopted") continue;
      const y = 2000 + Number(r.report_fy);
      if (!Number.isInteger(y)) throw new Error(`Not a year: ${r.report_fy}`);
      const list = byYear.get(y) ?? [];
      list.push({
        agency: r.asset_owning_dept ?? "",
        code: r.project_number || null,
        name: r.project_name ?? "",
        cents: toCents(r.amount),
        second: null,
      });
      byYear.set(y, list);
    }
    const years = [...byYear.keys()].sort((a, b) => a - b).slice(-YEARS);
    const dataset: CapitalDataset = {
      id: "san-diego-cip-budget",
      name: "Capital Improvements Program (CIP) Budget by fiscal year",
      publisher: PUBLISHER,
      url: PAGE,
      record: "capital_budget",
      amountLabel: "Adopted budget",
      amountDefinition: `The adopted CIP budget: “${defs.get("amount")}” (the data dictionary), from “Adopted budgets for the City's Capital Improvements Program by fiscal year. The CIP budget estimates costs to build and upgrade City infrastructure” (the dataset's description). A project's expense accounts and funds are added together here.`,
      secondLabel: null,
      secondDefinition: null,
      yearDefinition:
        "By the City's fiscal year (July to June), the year the dataset reports each adopted budget in. “Some CIP projects span multiple fiscal years”: each year shows what was budgeted that year. The dataset's proposed rows are left out.",
      coverage:
        "Every Capital Improvements Program project with an adopted budget, with the City department that owns the asset. The operating budget is a separate dataset. The latest adopted year in the dataset is the one shown last.",
      agencyField: "Asset-owning department",
      asOf,
      periods: years.map((y) =>
        periodOf(
          {
            year: y,
            label: `Fiscal year ${y} (July ${y - 1} to June ${y}), adopted`,
            planned: false,
          },
          entryOf(byYear, y),
          false,
        ),
      ),
      checks: [],
      sourceIds: ["capital-san-diego-cip-budget"],
      notes: [
        `The dataset was updated on ${MONTHS[month - 1]} ${Number(updated[2])}, ${updated[3]}, but its latest adopted year is fiscal ${years.at(-1)}.`,
      ],
    };
    const sources = [
      sourceOf(
        "capital-san-diego-cip-budget",
        {
          publisher: PUBLISHER,
          dataset: `Capital Improvements Program (CIP) Budget by fiscal year (CSV ${CSV} and its data dictionary), adopted rows`,
          url: PAGE,
          coversYear: lastOf(years),
          terms: TERMS.sanDiego,
        },
        csv.entry,
      ),
    ];
    return { datasets: [dataset], sources };
  },
};
