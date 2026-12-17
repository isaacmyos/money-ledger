// Boston: City of Boston Contract Awards, Procurement, on Analyze Boston (CKAN). One row per
// contract over $10,000: procurement contracts and other agreements (grants to nonprofits,
// government-to-government agreements and others), fiscal year 2019 on. The award value is the
// most a supplier can be paid over the contract's life. Counted by the fiscal year of the contract
// begin date, the dataset's own year field. Summed on the portal's server with two SQL queries,
// one grouped and one by year, which must agree.
import { z } from "zod";
import { checkJson, parseJsonText } from "../../../shared/read-json.ts";
import type { ContractRow } from "../lib/aggregate.ts";
import { buildDataset, checkTotals, totalsOf } from "../lib/build.ts";
import type { ContractsPlace } from "../lib/place.ts";
import { TERMS } from "../lib/terms.ts";
import { ckanRecords } from "../../lib/ckan.ts";
import { fetchPlaceFile } from "../../lib/place-layer.ts";
import { toCents } from "../../lib/money.ts";

const API = "https://data.boston.gov/api/3/action";
const PACKAGE = "city-of-boston-contract-award";
const RESOURCE = "fe05fdc4-ea9d-43b1-a3cc-a87b55c1d6d5";

const sqlUrl = (sql: string) =>
  `${API}/datastore_search_sql?${new URLSearchParams({ sql }).toString()}`;

const GROUPED = `SELECT fy_cntrct_begin_dt AS y, dept_tbl_descr_3_digit AS agency, vendor_name1 AS vendor, contract_method_subcategory AS method, sum(amt_cntrct_max::numeric) AS amount, count(*) AS n FROM "${RESOURCE}" GROUP BY 1, 2, 3, 4 ORDER BY 1, 2, 3, 4`;
const TOTALS = `SELECT fy_cntrct_begin_dt AS y, sum(amt_cntrct_max::numeric) AS amount, count(*) AS n FROM "${RESOURCE}" GROUP BY 1 ORDER BY 1`;

const text = z.string().nullable();
const record = z.object({
  y: text,
  agency: text.optional(),
  vendor: text.optional(),
  method: text.optional(),
  amount: z.union([z.string(), z.number()]).nullable(),
  n: z.union([z.string(), z.number()]),
});
const pkg = z.object({
  result: z.object({
    resources: z.array(z.object({ id: z.string(), last_modified: z.string().nullable() })),
  }),
});

function rowOf(r: z.output<typeof record>): ContractRow {
  return {
    year: r.y === null ? null : Number(r.y),
    cents: toCents(r.amount),
    count: Number(r.n),
    agency: r.agency ?? null,
    vendor: r.vendor ?? null,
    method: r.method ?? null,
  };
}

export const boston: ContractsPlace = {
  placeId: "2507000",
  name: "Boston",
  kind: "city",
  build: async (ctx) => {
    const p = await fetchPlaceFile(
      ctx,
      "boston",
      "package.json",
      `${API}/package_show?id=${PACKAGE}`,
      "Contract Awards: the dataset's record",
    );
    const res = checkJson(
      parseJsonText(p.bytes.toString("utf8"), PACKAGE),
      pkg,
      PACKAGE,
    ).result.resources.find((r) => r.id === RESOURCE);
    if (res?.last_modified == null) throw new Error(`${PACKAGE}: no date for ${RESOURCE}`);
    const grouped = await ckanRecords(
      ctx,
      "boston",
      "grouped",
      sqlUrl(GROUPED),
      "Contract Awards: summed by fiscal year, department, vendor and method",
    );
    const totals = await ckanRecords(
      ctx,
      "boston",
      "totals",
      sqlUrl(TOTALS),
      "Contract Awards: totals by fiscal year",
    );
    const rows = grouped.records.map((r, i) => rowOf(checkJson(r, record, `grouped ${i}`)));
    checkTotals(
      "boston",
      rows,
      totalsOf(totals.records.map((r, i) => rowOf(checkJson(r, record, `totals ${i}`)))),
    );
    return [
      buildDataset({
        rows,
        asOf: res.last_modified.slice(0, 10),
        startMonth: 7,
        rowWord: "contracts",
        words: {
          id: "boston-contract-awards",
          name: "City of Boston Contract Awards",
          publisher: "City of Boston, Procurement",
          url: `https://data.boston.gov/dataset/${PACKAGE}`,
          record: "contracts",
          basis: "started",
          yearKind: "fiscal",
          yearDefinition:
            "Contracts counted in the City's fiscal year (July to June) in which they begin, by the dataset's own fiscal year of the contract begin date.",
          value: "ceiling",
          valueDefinition:
            "The award value: the most a supplier can be paid, in total, over the life of the contract, as the City defines it. A ceiling, not money paid.",
          coverage:
            "Agreements over $10,000 to acquire supplies and services: procurement contracts and other agreements, such as grants to nonprofits, government-to-government agreements and revenue contracts. Some records have no department, which the City says was not recorded on the electronic record.",
          agencyField: "Department",
          methodField: "Contract method",
          terms: TERMS.boston,
          notes: [
            "Where the electronic contract record and the signed contract differ, the City says the signed document is the record of truth.",
          ],
        },
        receipt: {
          url: sqlUrl(GROUPED),
          dataset: `summed on the portal's server: ${GROUPED}`,
          entry: grouped.entry,
        },
      }),
    ];
  },
};
