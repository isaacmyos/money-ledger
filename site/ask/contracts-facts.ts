// Contracts and purchasing for Ask AI's get_contracts (site/ask/contracts-tool.ts), from the same
// file as the Contracts page (data/contracts/<id>.json, site/pages/contracts.ts): each dataset's
// definitions and years, and for each year the largest vendors, agencies and methods.
// Organizations only. Where the place has no contract data, the reason from data/gaps.json.
import type { ContractDataset, ContractGroup } from "../../schema/contracts.ts";
import type { PlaceFile } from "../../schema/types.ts";
import type { SiteData } from "../pages/data.ts";
import { contractsFile, contractsGap, contractsHref } from "../pages/contracts-data.ts";

/** Rows kept per list: enough to answer from; the page has the rest. */
const ASK_ROWS = 10;

export interface AskContractYear {
  year: number;
  label: string;
  complete: boolean;
  count: number;
  total: number;
  /** [name, amount, count], largest first. */
  vendors: [string, number, number][];
  otherVendors: number;
  notNamed: number;
  agencies: [string, number, number][] | null;
  methods: [string, number, number][] | null;
}

export interface AskContractDataset {
  name: string;
  publisher: string;
  record: ContractDataset["record"];
  basis: ContractDataset["basis"];
  value: ContractDataset["value"];
  yearDefinition: string;
  valueDefinition: string;
  coverage: string;
  asOf: string;
  methodField: string | null;
  years: AskContractYear[];
}

export type AskContracts =
  { href: string; datasets: AskContractDataset[] } | { href: null; why: string; links: string[] };

const top = (xs: readonly ContractGroup[]): [string, number, number][] =>
  xs.slice(0, ASK_ROWS).map((x) => [x.name, x.amount, x.count]);

export function askContracts(data: SiteData, file: PlaceFile): AskContracts | null {
  const f = contractsFile(data, file.place.id);
  if (f === null) {
    const gap = contractsGap(data, file.place.id);
    return gap === undefined
      ? null
      : { href: null, why: gap.text, links: gap.links.map((l) => l.url) };
  }
  return {
    href: contractsHref({ file }),
    datasets: f.datasets.map((d) => ({
      name: d.name,
      publisher: d.publisher,
      record: d.record,
      basis: d.basis,
      value: d.value,
      yearDefinition: d.yearDefinition,
      valueDefinition: d.valueDefinition,
      coverage: d.coverage,
      asOf: d.asOf,
      methodField: d.methodField,
      years: d.periods.map((p) => ({
        year: p.year,
        label: p.label,
        complete: p.complete,
        count: p.count,
        total: p.total,
        vendors: top(p.vendors.rows),
        otherVendors:
          p.vendors.otherNamed + p.vendors.rows.slice(ASK_ROWS).reduce((s, x) => s + x.amount, 0),
        notNamed: p.vendors.notNamed,
        agencies: p.byAgency === null ? null : top(p.byAgency),
        methods: p.byMethod === null ? null : top(p.byMethod.rows),
      })),
    })),
  };
}
