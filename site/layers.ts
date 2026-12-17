// The datasets a place's pages read beyond Census finances, one entry each: the folder of its
// files under data/ (one per place, named by place id), the schema every file must pass, and the
// pages it adds under one of a place's tabs. site/load.ts reads every entry's folder and the
// place's pages (pages/place-tabs.ts) write every entry's pages, so adding a dataset to the site
// is an entry here plus its page module. Pages read a layer's files with layerFile() and
// layerFiles() (pages/extras-data.ts).
//
// Budgets are read by load.ts itself: a place's budget is a folder of cycles, not one file.
import { validateAgencyCrosswalk } from "../schema/agencies.ts";
import { validateAuditorReportsFile } from "../schema/auditor-reports.ts";
import { validateCapitalFile } from "../schema/capital.ts";
import { validatePayeeLedger } from "../schema/checkbook-payees.ts";
import { validateCheckbookFile } from "../schema/checkbook.ts";
import { validateContractsFile } from "../schema/contracts.ts";
import { validateGrantsFile } from "../schema/grants.ts";
import { validateLocalFile } from "../schema/local.ts";
import { validatePayrollFile } from "../schema/payroll.ts";
import {
  validateCityPensionFile,
  validateStatePensionFile,
  type CityPensionFile,
  type StatePensionFile,
} from "../schema/pensions.ts";
import { validateSubrecipientsFile } from "../schema/subrecipients.ts";
import { validateTaxBreaksFile } from "../schema/tax-breaks.ts";
import { validateWorkforceFile } from "../schema/workforce.ts";
import { agencyPages } from "./pages/agencies.ts";
import { capitalPage } from "./pages/capital.ts";
import { contractsPage } from "./pages/contracts.ts";
import { grantsPage } from "./pages/grants.ts";
import { localPages } from "./pages/local.ts";
import { payeePages } from "./pages/payees.ts";
import { payrollPages } from "./pages/payroll.ts";
import type { Context, SubPage } from "./pages/place.ts";
import type { TabKey } from "./pages/tabs.ts";
import { taxBreaksPage } from "./pages/tax-breaks.ts";

export interface SiteLayer<F> {
  /** Its folder under data/, when that isn't the layer's id. */
  dir?: string;
  /** The schema every file must pass; the build stops on a file that fails. */
  validate: (json: unknown, label: string) => F;
  /** Source ids a file names outside its receipts; the build checks each is in data/sources/. */
  sourceIds?(file: F): readonly string[];
  /**
   * Read again from disk when a page needs a file, rather than held: the files are checked when
   * the build starts like the others, but together they are too large to keep (reread-files.ts).
   */
  reread?: true;
  /** The pages it adds under one of a place's tabs, written only where that tab is. */
  pages?: {
    tab: TabKey;
    build: (c: Context) => SubPage | readonly SubPage[] | null;
  };
}

/** An entry, with its file type taken from its schema. */
const layer = <F>(l: SiteLayer<F>): SiteLayer<F> => l;

/** A state's pension file covers its levels of government, a city's its own systems. */
function validatePensionFile(json: unknown, label: string): StatePensionFile | CityPensionFile {
  return /\d{7}\.json$/.test(label)
    ? validateCityPensionFile(json, label)
    : validateStatePensionFile(json, label);
}

/** Every layer, by id: the pipelines' name for it. A tab's pages are written in this order. */
const SITE_LAYERS = {
  checkbooks: layer({ validate: validateCheckbookFile }),
  workforce: layer({ validate: validateWorkforceFile }),
  pensions: layer({ validate: validatePensionFile }),
  payroll: layer({
    validate: validatePayrollFile,
    pages: { tab: "workforce", build: payrollPages },
  }),
  local: layer({
    validate: validateLocalFile,
    reread: true,
    pages: { tab: "local", build: localPages },
  }),
  grants: layer({ validate: validateGrantsFile, pages: { tab: "agencies", build: grantsPage } }),
  contracts: layer({
    validate: validateContractsFile,
    pages: { tab: "agencies", build: contractsPage },
  }),
  "tax-breaks": layer({
    validate: validateTaxBreaksFile,
    pages: { tab: "revenue", build: taxBreaksPage },
  }),
  capital: layer({ validate: validateCapitalFile, pages: { tab: "budget", build: capitalPage } }),
  payees: layer({
    dir: "checkbooks/payees",
    validate: validatePayeeLedger,
    pages: { tab: "agencies", build: payeePages },
  }),
  agencies: layer({
    validate: validateAgencyCrosswalk,
    pages: { tab: "agencies", build: agencyPages },
  }),
  subrecipients: layer({ validate: validateSubrecipientsFile, sourceIds: (f) => f.sourceIds }),
  "auditor-reports": layer({
    validate: validateAuditorReportsFile,
    sourceIds: (f) => f.sourceIds,
  }),
};

export type LayerId = keyof typeof SITE_LAYERS;

/** What a layer's files hold once checked. */
export type LayerFile<K extends LayerId> = ReturnType<(typeof SITE_LAYERS)[K]["validate"]>;

/** Every layer with its id and folder, in the registry's order. */
export const LAYERS: readonly (SiteLayer<unknown> & { id: LayerId; dir: string })[] = (
  Object.keys(SITE_LAYERS) as LayerId[]
).map((id) => ({ ...SITE_LAYERS[id], id, dir: SITE_LAYERS[id].dir ?? id }));

/** The pages the layers add under one of a place's tabs, in the registry's order. */
export function layerPages(c: Context, tab: TabKey): SubPage[] {
  return LAYERS.flatMap((l) => (l.pages?.tab === tab ? [l.pages.build(c) ?? []].flat() : []));
}
