// Austin: Contracts (84ih-p28j), Austin Financial Services, on data.austintexas.gov. The City's
// active long-term contracts (Master Agreements and Purchase Contracts), with each one's
// authorized spending limit; contracts leave the dataset when they end, so it is one list, named
// by the date the City last changed the data. A contract with several vendors has one row per
// vendor line, each repeating the contract's whole limit, so each contract is counted once here:
// the publisher's server sums the rows by contract, every contract's rows must carry one limit,
// and the contract-level list must add up to the row list read in full. A limit shared by several
// vendors can't be split among them, so those contracts are not put under any vendor's name.
import { z } from "zod";
import { checkJson } from "../../../shared/read-json.ts";
import type { ContractRow } from "../lib/aggregate.ts";
import { buildDataset, checkTotals, totalsOf } from "../lib/build.ts";
import type { ContractsPlace } from "../lib/place.ts";
import { TERMS } from "../lib/terms.ts";
import { sodaMetadata, sodaQuery } from "../../lib/soda.ts";
import { toCents } from "../../lib/money.ts";
import { firstOf } from "../../../shared/must.ts";

const HOST = "https://data.austintexas.gov";
const DATASET = "84ih-p28j";

const ROWS =
  "SELECT doc_id, doc_vend_ln_no, lgl_nm, rpt_dscr, ma_prch_lmt_am ORDER BY doc_id, doc_vend_ln_no LIMIT 50000";
const BY_CONTRACT =
  "SELECT doc_id, count(*) AS n, min(ma_prch_lmt_am) AS lo, max(ma_prch_lmt_am) AS hi, count(distinct rpt_dscr) AS methods GROUP BY doc_id ORDER BY doc_id LIMIT 50000";

const line = z.object({
  doc_id: z.string(),
  lgl_nm: z.string().optional(),
  rpt_dscr: z.string().optional(),
  ma_prch_lmt_am: z.string().optional(),
});
const contract = z.object({
  doc_id: z.string(),
  n: z.string(),
  lo: z.string().optional(),
  hi: z.string().optional(),
  methods: z.string(),
});

/** One row per contract from its vendor lines: the limit once, the vendor only when it is one. */
export function contractRows(lines: readonly z.output<typeof line>[]): {
  rows: ContractRow[];
  shared: { count: number; cents: number };
} {
  const byDoc = new Map<string, z.output<typeof line>[]>();
  for (const l of lines) byDoc.set(l.doc_id, [...(byDoc.get(l.doc_id) ?? []), l]);
  const shared = { count: 0, cents: 0 };
  const rows = [...byDoc.values()].map((ls): ContractRow => {
    const limits = new Set(ls.map((l) => l.ma_prch_lmt_am ?? ""));
    if (limits.size !== 1)
      throw new Error(`Austin ${firstOf(ls).doc_id}: vendor lines with different limits`);
    const vendors = new Set(ls.map((l) => (l.lgl_nm ?? "").trim()));
    const cents = toCents(firstOf(ls).ma_prch_lmt_am);
    if (vendors.size > 1) {
      shared.count += 1;
      shared.cents += cents;
    }
    return {
      year: 0,
      cents,
      count: 1,
      agency: null,
      vendor: vendors.size === 1 ? firstOf([...vendors]) : null,
      method: firstOf(ls).rpt_dscr ?? null,
    };
  });
  return { rows, shared };
}

const usd = (cents: number) => `$${Math.round(cents / 100).toLocaleString("en-US")}`;

export const austin: ContractsPlace = {
  placeId: "4805000",
  name: "Austin",
  kind: "city",
  build: async (ctx) => {
    const meta = await sodaMetadata(ctx, "austin", HOST, DATASET);
    const all = await sodaQuery(
      ctx,
      "austin",
      DATASET,
      HOST,
      DATASET,
      ROWS,
      "Contracts: every vendor line",
    );
    const byContract = await sodaQuery(
      ctx,
      "austin",
      `${DATASET}-by-contract`,
      HOST,
      DATASET,
      BY_CONTRACT,
      "Contracts: summed by contract",
    );
    const lines = all.rows.map((r, i) => checkJson(r, line, `austin line ${i}`));
    const groups = byContract.rows.map((r, i) => checkJson(r, contract, `austin contract ${i}`));
    for (const g of groups)
      if (g.lo !== g.hi || g.methods !== "1")
        throw new Error(`Austin ${g.doc_id}: one contract's lines differ in limit or method`);
    if (groups.reduce((s, g) => s + Number(g.n), 0) !== lines.length)
      throw new Error("Austin: the contract sums don't count every vendor line");
    const { rows, shared } = contractRows(lines);
    checkTotals(
      "austin",
      rows,
      totalsOf(
        groups.map((g) => ({
          year: 0,
          cents: toCents(g.hi),
          count: 1,
          agency: null,
          vendor: null,
          method: null,
        })),
      ),
    );
    return [
      buildDataset({
        rows,
        asOf: meta.asOf,
        startMonth: 1,
        active: true,
        rowWord: "contracts",
        words: {
          id: "austin-contracts",
          name: "Contracts",
          publisher: "City of Austin, Financial Services",
          url: `${HOST}/d/${DATASET}`,
          record: "contracts",
          basis: "active",
          yearKind: "calendar",
          yearDefinition:
            "One list: the City's long-term contracts that are active on the date of the data. The City says contracts are visible in the dataset only while active, so earlier years can't be shown.",
          value: "ceiling",
          valueDefinition:
            "The City's authorized spending limit for the contract over its life (the purchase limit of a Master Agreement or Purchase Contract), as the dataset describes it: a ceiling, not money paid. The dataset's columns carry no definitions of their own.",
          coverage:
            "Long-term (multi-year) contracts for goods and services, and contracts for construction, that the City calls Master Agreements and Purchase Contracts. Each contract is counted once, though the dataset repeats its limit on every vendor line. The dataset names the issuing department only by a code, mostly the purchasing office's, so no departments are shown.",
          agencyField: null,
          methodField: "Procurement method (report description)",
          terms: TERMS.austin,
          notes: [
            `${shared.count.toLocaleString("en-US")} contracts (${usd(shared.cents)}) were awarded to several vendors under one shared limit, which can't be split among them, so they are in the "not named" line rather than under any vendor.`,
            "The amount ordered to date under each contract is also in the dataset; it is not shown here.",
          ],
        },
        receipt: {
          url: byContract.url,
          dataset: `every vendor line of the dataset (${all.url}), counted once per contract and checked against the publisher's own sums by contract (${BY_CONTRACT})`,
          entry: byContract.entry,
        },
      }),
    ];
  },
};
