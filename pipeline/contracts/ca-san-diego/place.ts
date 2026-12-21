// San Diego: Goods and Services Contract Spending, Purchasing & Contracting, on data.sandiego.gov.
// One row per contract for goods and services (the dataset's description: the contracts the City has
// with its vendors, with what has been spent against each), expired ones included. The total
// contract value is "Total value of the contract" (the data dictionary): a ceiling, not spending.
// Counted by the fiscal year (July to June) of the contract start date. The file has no totals of
// its own, so every row must hold together: its total value equals its spent value plus its
// remaining value, to the cent, and no contract ID appears twice.
import { csvRecords } from "../../lib/csv.ts";
import type { ContractRow } from "../lib/aggregate.ts";
import { buildDataset } from "../lib/build.ts";
import type { ContractsPlace } from "../lib/place.ts";
import { TERMS } from "../lib/terms.ts";
import { yearOf } from "../lib/years.ts";
import { fetchPlaceFile } from "../../lib/place-layer.ts";
import { toCents } from "../../lib/money.ts";
import { MONTHS } from "../../../shared/months.ts";
import { capture } from "../../../shared/must.ts";

const PAGE = "https://data.sandiego.gov/datasets/goods-and-services-contract-spend/";
const CSV =
  "https://seshat.datasd.org/purchasing_contracting/goods_and_services_contract_spend_datasd.csv";
const DICTIONARY =
  "https://seshat.datasd.org/purchasing_contracting/goods_and_services_contract_spend_dictionary_datasd.csv";

const ABBREVIATIONS = MONTHS.map((m) => m.slice(0, 3));

/** The page's "Updated Dec 15, 2026" as an ISO date. */
export function updatedDate(html: string): string {
  const m = /Updated (\w{3}) (\d{1,2}), (\d{4})/.exec(html);
  const month = m === null ? -1 : ABBREVIATIONS.indexOf(capture(m, 1));
  if (m === null || month < 0) throw new Error(`${PAGE}: no "Updated" date`);
  return `${m[3]}-${String(month + 1).padStart(2, "0")}-${capture(m, 2).padStart(2, "0")}`;
}

/** The file's rows, each checked to hold together; keys lower-cased (the file's are upper). */
export function contractRows(text: string): ContractRow[] {
  const seen = new Set<string>();
  return csvRecords(text).map((raw, i) => {
    const r = Object.fromEntries(Object.entries(raw).map(([k, v]) => [k.toLowerCase(), v]));
    const id = r.ariba_parent_contract ?? "";
    if (id === "" || seen.has(id)) throw new Error(`San Diego row ${i + 2}: contract ID "${id}"`);
    seen.add(id);
    const total = toCents(r.total_contract_value);
    if (total !== toCents(r.contract_spent_value) + toCents(r.remaining_contract_value))
      throw new Error(`San Diego ${id}: total isn't spent plus remaining`);
    const start = r.contract_start_date ?? "";
    return {
      year: /^\d{4}-\d{2}-\d{2}$/.test(start) ? yearOf(start, 7) : null,
      cents: total,
      count: 1,
      agency: r.contract_department_name ?? null,
      vendor: r.contract_vendor_name ?? null,
      method: null,
    };
  });
}

export const sanDiego: ContractsPlace = {
  placeId: "0666000",
  name: "San Diego",
  kind: "city",
  build: async (ctx) => {
    const page = await fetchPlaceFile(ctx, "san-diego", "page.html", PAGE, "The dataset's page");
    const dict = await fetchPlaceFile(
      ctx,
      "san-diego",
      "dictionary.csv",
      DICTIONARY,
      "The data dictionary",
    );
    if (!/total_contract_value[^\n]*Total value of the contract/.test(dict.bytes.toString("utf8")))
      throw new Error("San Diego's data dictionary no longer defines total_contract_value");
    const file = await fetchPlaceFile(
      ctx,
      "san-diego",
      "contracts.csv",
      CSV,
      "Goods and Services Contract Spending",
    );
    const rows = contractRows(file.bytes.toString("utf8"));
    return [
      buildDataset({
        rows,
        asOf: updatedDate(page.bytes.toString("utf8")),
        startMonth: 7,
        rowWord: "contracts",
        words: {
          id: "san-diego-goods-services-contracts",
          name: "Goods and Services Contract Spending",
          publisher: "City of San Diego, Purchasing & Contracting",
          url: PAGE,
          record: "contracts",
          basis: "started",
          yearKind: "fiscal",
          yearDefinition:
            "Contracts counted in the City's fiscal year (July to June) in which they start, by the contract start date, which the data dictionary defines as the start date of the contract.",
          value: "ceiling",
          valueDefinition:
            'The total contract value: "Total value of the contract", as the data dictionary defines it, the most the City agreed to buy under it. A ceiling, not money paid; what has been spent against each contract is in the same dataset and is not shown here.',
          coverage:
            'Contracts for goods and services purchased by the City of San Diego (the dataset\'s description), expired ones included, one row per contract. Some contracts are recorded for several or all departments together ("Multi-Department", "All Departments").',
          agencyField: "Department",
          methodField: null,
          terms: TERMS.sanDiego,
          notes: [
            "The file has no totals of its own; every row holds together (its total value is its spent value plus its remaining value, to the cent) and no contract appears twice.",
            "Early fiscal years hold fewer contracts than later ones; the dataset doesn't say whether contracts that ended before its records begin are in it.",
          ],
        },
        receipt: {
          url: CSV,
          dataset: `the dataset's CSV file (${CSV}), one row per contract, with its data dictionary (${DICTIONARY})`,
          entry: file.entry,
        },
      }),
    ];
  },
};
