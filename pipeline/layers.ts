// Every dataset the site publishes, and how it is refreshed. This list is the one place that says
// which script builds a dataset, what it writes, what it is checked against, which settings move
// each year and who runs it. The refresh command (pipeline/refresh/), the scheduled workflow's
// groups (.github/workflows/refresh.yml) and the dataset table in docs/REFRESH.md are all read
// from it, and tests/refresh/ fails when a data file, receipt or entry point belongs to no entry.
//
// The command runs each layer's own entry point as it is, with that script's own flags: an entry
// here describes a pipeline, it doesn't change it.
import { validateAgencyCrosswalk } from "../schema/agencies.ts";
import { validateAuditorReportsFile } from "../schema/auditor-reports.ts";
import {
  validateBudgetCrosscheck,
  validateBudgetCycle,
  validateBudgetExecution,
} from "../schema/budgets.ts";
import { validateCapitalFile } from "../schema/capital.ts";
import { validateCheckbookGrants } from "../schema/checkbook-grants.ts";
import { validatePayeeLedger } from "../schema/checkbook-payees.ts";
import { validateCheckbookFile } from "../schema/checkbook.ts";
import { validateContractsFile } from "../schema/contracts.ts";
import {
  validateFederalFunctions,
  validateFederalSummary,
  validateFederalYtd,
} from "../schema/federal.ts";
import { validateFindingsSummary, validatePlaceFindings } from "../schema/findings.ts";
import {
  validateFlowsNationalFile,
  validateFlowsPlaceFile,
  validateFlowsTrendFile,
} from "../schema/flows.ts";
import { geoFileSchema } from "../schema/geo.ts";
import { validateGrantsFile } from "../schema/grants.ts";
import { inventoryFileSchema } from "../schema/inventory.ts";
import { validateLocalFile } from "../schema/local.ts";
import { validateMapping } from "../schema/mappings.ts";
import { validatePayrollFile } from "../schema/payroll.ts";
import {
  validateCityPensionFile,
  validatePublishedSummary,
  validateStatePensionFile,
} from "../schema/pensions.ts";
import { validateSubrecipientsFile } from "../schema/subrecipients.ts";
import { validateTaxBreaksFile } from "../schema/tax-breaks.ts";
import { validatePlaceFile } from "../schema/validate.ts";
import {
  publishedTotals,
  validateWorkforceFile,
  workforceFunctionTable,
} from "../schema/workforce.ts";
import { validateGapsFile } from "../schema/gaps.ts";
import { STATES } from "./census/states.ts";
import { cityList } from "./cities/list.ts";
import { PLACES as BUDGET_PLACES } from "./budgets/places.ts";
import { CAPITAL_PLACES } from "./capital/places.ts";
import { CONTRACT_PLACES } from "./contracts/places.ts";
import { TAX_BREAK_PLACES } from "./tax-breaks/places.ts";
import { checkJson } from "./lib/read-json.ts";
import { validateCpi } from "./prices/schema.ts";
import { checkedDates } from "./refresh/checked.ts";
import type { Series } from "./refresh/series.ts";
import {
  summarizeLocal,
  summarizePensions,
  summarizePlaceFile,
  summarizeWorkforce,
} from "./refresh/summaries/census.ts";
import {
  summarizeAgencies,
  summarizeAuditorReports,
  summarizeFederalSummary,
  summarizeFindings,
  summarizeFlowsPlace,
  summarizeFlowsTrend,
  summarizePrices,
  summarizeSubrecipients,
} from "./refresh/summaries/national.ts";
import {
  summarizeBudgetCycle,
  summarizeCapital,
  summarizeCheckbook,
  summarizeContracts,
  summarizeExecution,
  summarizeGrants,
  summarizePayroll,
  summarizeTaxBreaks,
} from "./refresh/summaries/spending.ts";
import { validateFacFile } from "./transparency/audits.ts";
import { validateEvidenceFile } from "./transparency/evidence.ts";
import { validateScores } from "./transparency/scores-schema.ts";
import { z } from "zod";

/**
 * How a dataset's data moves, which decides when the scheduled workflow reruns it:
 * - weekly, monthly, quarterly: the publisher adds data on that rhythm, and the pipeline picks it
 *   up by itself;
 * - yearly: a person moves a year setting (`knobs`) once a new year is out;
 * - release: on each publisher's own calendar (budget books, tax expenditure reports);
 * - derived: rebuilt from other datasets' outputs, and run after any of them;
 * - manual: evidence a person keeps (by hand, or in a browser session the owner runs). The command
 *   checks it and says how old it is, but never runs anything.
 */
export type Group =
  "weekly" | "monthly" | "quarterly" | "yearly" | "release" | "derived" | "manual";

/**
 * Who runs a refresh:
 * - ci: the scheduled workflow, unattended;
 * - local: a maintainer's machine (`why` says what it needs: a large download, a key, a person
 *   adding a document);
 * - person: nobody runs it; a person edits the files and the command checks them.
 */
export type Runner = "ci" | "local" | "person";

/** When the workflow runs a group; `only` narrows a second pass to some of its layers. */
export interface Schedule {
  cron: string;
  says: string;
  only?: readonly string[];
}

export const GROUPS: Readonly<Record<Group, { says: string; schedule: readonly Schedule[] }>> = {
  weekly: {
    says: "FAC adds single audits every week",
    schedule: [{ cron: "47 5 * * 1", says: "Mondays, 05:47 UTC" }],
  },
  monthly: {
    says: "monthly releases (Treasury, USAspending) and place datasets whose periods move with the data",
    schedule: [
      {
        cron: "17 7 12 * *",
        says: "the 12th, 07:17 UTC, after Treasury's monthly statement (about the 8th business day)",
      },
      {
        cron: "17 7 20 * *",
        says: "the 20th, 07:17 UTC: Treasury again, in case it was late",
        only: ["federal"],
      },
    ],
  },
  quarterly: {
    says: "Census finance releases",
    schedule: [{ cron: "13 4 5 1,4,7,10 *", says: "the 5th of Jan, Apr, Jul and Oct, 04:13 UTC" }],
  },
  yearly: {
    says: "a person moves a year setting when a new year is out; the schedule reruns the unattended ones to catch upstream corrections",
    schedule: [{ cron: "29 4 5 2,5,8,11 *", says: "the 5th of Feb, May, Aug and Nov, 04:29 UTC" }],
  },
  release: {
    says: "on each publisher's own calendar; the schedule reruns the unattended ones to catch a replaced file",
    schedule: [
      { cron: "43 5 15 1,4,7,10 *", says: "the 15th of Jan, Apr, Jul and Oct, 05:43 UTC" },
    ],
  },
  derived: { says: "rebuilt from other datasets' outputs, after any of them runs", schedule: [] },
  manual: { says: "evidence a person keeps; checked, never run", schedule: [] },
};

/** A validator from schema/: returns the typed file or throws with the file and the field named. */
type Validate<T> = (json: unknown, label: string) => T;

/** Files a layer writes, checked against one schema and summarized for the change summary. */
export interface Output {
  /** A glob from the repository root: "data/capital/*.json". */
  glob: string;
  validate: Validate<unknown>;
  summarize?: (file: never, path: string) => readonly Series[];
}

/** Ties a glob to its validator and summary, typed together (the registry erases the type). */
function output<T>(
  glob: string,
  validate: Validate<T>,
  summarize?: (file: T, path: string) => readonly Series[],
): Output {
  return { glob, validate, ...(summarize === undefined ? {} : { summarize }) } as Output;
}

/** A file with no schema of its own yet: it must be JSON, and the layer's tests read the rest. */
const anyJson: Validate<unknown> = (json, label) => checkJson(json, z.json(), label);
/** A Markdown report a pipeline writes; read by people, so only its presence is checked. */
const report = (glob: string): Output => ({ glob, validate: () => undefined });

/** A command run with the layer: a gaps writer with --check, a spot check. */
export interface Command {
  script: string;
  args?: readonly string[];
}

/** A script a person runs as part of a refresh, which the command doesn't run by itself. */
export interface Tool extends Command {
  says: string;
}

/** A setting a person changes for a new year or a new release. `{folder}` names a place folder. */
export interface Knob {
  file: string;
  name: string;
  says: string;
}

/**
 * When the next period is due, counted from the end (or the start) of the latest period in the
 * data. The lag is our allowance for the publisher, never a date it promised, so `status` says
 * "due" only as a prompt to look.
 */
export interface DueRule {
  from: "end" | "start";
  lagMonths: number;
  basis: string;
}

/** How a layer's script names places. */
export interface PlaceArgs {
  args: (id: string) => readonly string[];
  /** The script takes several places in one run (`--place a --place b`, `MN WI`). */
  many: boolean;
  /** Without places the script builds only a default; pass every place it has built instead. */
  always?: boolean;
}

export interface Run {
  /** The entry point. In a per-place layer, `{folder}` is the place's folder. */
  script: string;
  place?: PlaceArgs;
  /** Per-place layers: place id to folder, one script each. */
  folders?: Readonly<Record<string, string>>;
  /** The script takes --offline (true unless said otherwise). */
  offline?: false;
}

export type Need = "pdftotext" | "python3" | "pdfplumber" | "unzip" | "FAC_API_KEY";

export interface Layer {
  /** The CLI name and, mostly, the data/ folder: "capital". */
  id: string;
  title: string;
  group: Group;
  runner: Runner;
  /** Why a run needs a maintainer's machine or a person; required unless runner is "ci". */
  why?: string;
  /** Layers whose outputs or caches this one reads: a run of several layers runs them first. */
  after?: readonly string[];
  /** Why the layer is not run at all (prices: no allowed source). */
  paused?: string;
  run?: Run;
  /**
   * The places it has a pipeline for, by id (per-place layers). The site's Sources tab says
   * "Coming" for a place listed here whose data isn't built yet.
   */
  places?: () => readonly string[];
  /** What it writes. Two layers' globs never match the same file (a test checks). */
  outputs: readonly Output[];
  receipts?: { sources: readonly string[]; manifests: readonly string[] };
  /** Its datasets in data/gaps.json ("capital", "tax_breaks"). */
  gaps?: readonly string[];
  /** Its raw cache, under data/raw/ (not committed). */
  raw?: readonly string[];
  /** Vitest files run after it is refreshed; a leading "!" leaves files out. */
  tests: readonly string[];
  /** For one place: its own test files, beside the layer's shared ones. */
  placeTests?: (id: string, folder: string | undefined) => readonly string[];
  /** Run with --check after the pipeline: fail when a file written from code is out of step. */
  checks?: readonly Command[];
  tools?: readonly Tool[];
  /** Where the method (and its "Refreshing" notes, where written) is documented. */
  method: string;
  knobs?: readonly Knob[];
  /** The human part of a refresh, in order: shown in docs/REFRESH.md. */
  steps?: readonly string[];
  needs?: readonly Need[];
  due?: DueRule;
  /** Hand-kept evidence: when each place was last checked, and how old is too old. */
  checked?: {
    days: number;
    dates: (root: string) => readonly { placeId: string; checked: string }[];
  };
  /** How old a cached answer may be before a `cache` run fetches it again (ML_FETCH_MAX_AGE_DAYS). */
  maxAgeDays?: number;
  /**
   * The layer reads ML_FETCH_MODE (pipeline/lib/fetch/mode.ts), so `--fresh` refetches its
   * cached answers. Set as each layer moves to the shared fetch client.
   */
  fetchModes?: true;
}

// Place ids in file names: a state's two-digit FIPS code, a city's seven-digit Census place code.
const STATE = "[0-9][0-9]";
const CITY = "[0-9][0-9][0-9][0-9][0-9][0-9][0-9]";
const PLACE = `{${STATE},${CITY}}`;

// How each script names a place (finding R1: six spellings). The command takes one spelling,
// `--place <id, slug, postal code or name>`, and turns it into the script's own here.
const placeFlag: PlaceArgs = { args: (id) => ["--place", id], many: false };
const placeFlags: PlaceArgs = { args: (id) => ["--place", id], many: true };

/** The checkbook pipelines: one folder (and run.ts) per place. */
export const CHECKBOOK_FOLDERS: Readonly<Record<string, string>> = {
  "0203000": "ak-anchorage",
  "04": "az",
  "0446000": "az-mesa",
  "0455000": "az-phoenix",
  "06": "ca",
  "0644000": "ca-los-angeles",
  "0664000": "ca-sacramento",
  "0667000": "ca-san-francisco",
  "0820000": "co-denver",
  "09": "ct",
  "11": "dc",
  "10": "de",
  "1714000": "il-chicago",
  "2148003": "ky-louisville",
  "25": "ma",
  "2507000": "ma-boston",
  "24": "md",
  "2404000": "md-baltimore",
  "2622000": "mi-detroit",
  "27": "mn",
  "29": "mo",
  "2938000": "mo-kansas-city",
  "37": "nc",
  "38": "nd",
  "3345140": "nh-manchester",
  "34": "nj",
  "35": "nm",
  "32": "nv",
  "3240000": "nv-las-vegas",
  "36": "ny",
  "40": "ok",
  "41": "or",
  "4459000": "ri-providence",
  "46": "sd",
  "4805000": "tx-austin",
  "4819000": "tx-dallas",
  "4827000": "tx-fort-worth",
  "4835000": "tx-houston",
  "51": "va",
  "50": "vt",
  "53": "wa",
};

/** The payroll pipelines: one folder (and run.ts) per place. */
export const PAYROLL_FOLDERS: Readonly<Record<string, string>> = {
  "0446000": "az-mesa",
  "0455000": "az-phoenix",
  "0644000": "ca-los-angeles",
  "0664000": "ca-sacramento",
  "0667000": "ca-san-francisco",
  "09": "ct",
  "11": "dc",
  "10": "de",
  "17": "il",
  "1714000": "il-chicago",
  "2148003": "ky-louisville",
  "25": "ma",
  "2507000": "ma-boston",
  "24": "md",
  "2404000": "md-baltimore",
  "27": "mn",
  "29": "mo",
  "2938000": "mo-kansas-city",
  "3712000": "nc-charlotte",
  "34": "nj",
  "35": "nm",
  "3240000": "nv-las-vegas",
  "36": "ny",
  "3651000": "ny-new-york-city",
  "40": "ok",
  "41": "or",
  "4260000": "pa-philadelphia",
  "4748000": "tn-memphis",
  "4752004": "tn-nashville",
  "48": "tx",
  "4805000": "tx-austin",
  "4835000": "tx-houston",
  "49": "ut",
  "4967000": "ut-salt-lake-city",
  "5182000": "va-virginia-beach",
  "50": "vt",
  "53": "wa",
  "5363000": "wa-seattle",
};

const FETCH_NOTE =
  "Cached answers are reused while their sha256 matches and they are younger than the layer's maxAgeDays; `--fresh` fetches every one again.";

export const LAYERS: readonly Layer[] = [
  {
    id: "census",
    fetchModes: true,
    title: "State finances (Census)",
    group: "quarterly",
    runner: "ci",
    run: { script: "pipeline/census/run.ts" },
    outputs: [
      output(`data/places/${STATE}.json`, validatePlaceFile, summarizePlaceFile),
      output("data/census/published-lines.json", anyJson),
      output("data/mappings/*.json", validateMapping),
    ],
    receipts: {
      sources: ["data/sources/census.json"],
      manifests: ["data/raw-manifests/census.json"],
    },
    raw: ["data/raw/census/"],
    tests: ["tests/census/*.test.ts", "tests/schema.test.ts"],
    method: "docs/census-mapping.md",
    knobs: [
      {
        file: "pipeline/census/years.ts",
        name: "unitZips",
        says: "add each new survey year's Individual Unit File when Census publishes it (about two years after the fiscal year)",
      },
      {
        file: "pipeline/census/years.ts",
        name: "POPULATION_FILES",
        says: "the population vintage; keep it in step with pipeline/cities/config.ts and pipeline/federal/config.ts",
      },
    ],
    steps: [
      'Census revises its recent years when it adds one; revised records get a "Census revised this figure" note by themselves (docs/census-mapping.md, "Revisions"). A revision of more than a few percent deserves a line in docs/data-anomalies.md.',
    ],
    needs: ["unzip"],
    due: {
      from: "end",
      lagMonths: 21,
      basis: "Census publishes state finances about two years after the fiscal year",
    },
  },
  {
    id: "cities",
    fetchModes: true,
    title: "City finances (Census)",
    group: "quarterly",
    runner: "ci",
    after: ["census"],
    run: { script: "pipeline/cities/run.ts" },
    outputs: [
      output(`data/places/${CITY}.json`, validatePlaceFile, summarizePlaceFile),
      output("data/cities.json", (json, label) => checkJson(json, cityList, label)),
    ],
    receipts: {
      sources: ["data/sources/cities.json"],
      manifests: ["data/raw-manifests/cities.json"],
    },
    raw: ["data/raw/cities/"],
    tests: ["tests/cities/*.test.ts"],
    method: "docs/cities-method.md",
    knobs: [
      {
        file: "pipeline/cities/config.ts",
        name: "FINANCE_YEARS",
        says: "add the new survey year after census has it",
      },
    ],
    due: {
      from: "end",
      lagMonths: 21,
      basis: "Census publishes local finances about two years after the fiscal year",
    },
  },
  {
    id: "federal",
    fetchModes: true,
    title: "Federal budget (Treasury)",
    group: "monthly",
    runner: "ci",
    run: { script: "pipeline/federal/run.ts" },
    outputs: [
      output("data/places/us.json", validatePlaceFile, summarizePlaceFile),
      output("data/federal/summary.json", validateFederalSummary, summarizeFederalSummary),
      output("data/federal/ytd.json", validateFederalYtd),
      output("data/federal/functions-*.json", validateFederalFunctions),
    ],
    receipts: {
      sources: ["data/sources/federal.json"],
      manifests: ["data/raw-manifests/federal.json"],
    },
    tests: ["tests/federal/*.test.ts"],
    method: "docs/federal-spot-checks.md",
    knobs: [
      {
        file: "pipeline/federal/config.ts",
        name: "CENSUS_2025_URL",
        says: "the population vintage, when Census publishes a new one",
      },
    ],
  },
  {
    id: "prices",
    title: "Consumer prices (BLS CPI-U)",
    group: "monthly",
    runner: "ci",
    paused:
      'no allowed source serves BLS\'s values (docs/operations.md, "Documented public APIs"); an online run keeps the committed file and says SKIPPED',
    run: { script: "pipeline/prices/run.ts" },
    outputs: [output("data/prices/cpi-u.json", validateCpi, summarizePrices)],
    receipts: {
      sources: ["data/sources/prices.json"],
      manifests: ["data/raw-manifests/prices.json"],
    },
    raw: ["data/raw/prices/"],
    tests: ["tests/prices/*.test.ts"],
    method: "docs/operations.md",
    steps: ["Resume only through an allowed source, and record the ruling in docs/operations.md."],
  },
  {
    id: "flows",
    fetchModes: true,
    title: "Federal awards (USAspending)",
    group: "monthly",
    runner: "ci",
    run: { script: "pipeline/flows/run.ts" },
    outputs: [
      output("data/flows/national.json", validateFlowsNationalFile),
      output("data/flows/trend.json", validateFlowsTrendFile, summarizeFlowsTrend),
      output(`data/flows/${PLACE}.json`, validateFlowsPlaceFile, summarizeFlowsPlace),
    ],
    receipts: {
      sources: ["data/sources/flows.json"],
      manifests: ["data/raw-manifests/flows.json"],
    },
    raw: ["data/raw/flows/"],
    tests: ["tests/flows/*.test.ts"],
    tools: [
      {
        script: "pipeline/flows/trend-spotcheck.ts",
        says: "after FISCAL_YEAR moves: compares every year with USAspending's Spending over Time and rewrites section 6 of docs/flows-spotchecks.md; a row off by more than a dollar needs an explanation there",
      },
      {
        script: "pipeline/flows/spotcheck.ts",
        says: "the place spot checks in docs/flows-spotchecks.md",
      },
    ],
    method: "docs/flows-spotchecks.md",
    knobs: [
      {
        file: "pipeline/flows/config.ts",
        name: "FISCAL_YEAR",
        says: "and PERIOD: move once the next year's submissions are certified and its population estimate exists (the comment there explains the timing)",
      },
    ],
    steps: [
      "The run rewrites the trend (data/flows/trend.json) from 2019 to FISCAL_YEAR and refuses to write unless the new year equals the year's state files to the dollar.",
      `Agencies correct past years late. ${FETCH_NOTE}`,
    ],
    due: {
      from: "end",
      lagMonths: 9,
      basis: "a federal fiscal year needs certified submissions and a Census population estimate",
    },
    maxAgeDays: 25,
  },
  {
    id: "geo",
    fetchModes: true,
    title: "State boundaries (Census)",
    group: "yearly",
    runner: "ci",
    run: { script: "pipeline/geo/run.ts" },
    outputs: [
      output("data/geo/states.json", (json, label) => checkJson(json, geoFileSchema, label)),
    ],
    receipts: { sources: ["data/sources/geo.json"], manifests: ["data/raw-manifests/geo.json"] },
    raw: ["data/raw/geo/"],
    tests: [],
    method: "docs/ARCHITECTURE.md",
  },
  {
    id: "findings",
    fetchModes: true,
    title: "Audit findings (FAC)",
    group: "weekly",
    runner: "ci",
    after: ["transparency-fac"],
    run: { script: "pipeline/findings/run.ts" },
    outputs: [
      output("data/findings/summary.json", validateFindingsSummary),
      output(`data/findings/${PLACE}.json`, validatePlaceFindings, summarizeFindings),
    ],
    receipts: {
      sources: ["data/sources/findings.json"],
      manifests: ["data/raw-manifests/findings.json"],
    },
    raw: ["data/raw/findings/"],
    tests: ["tests/findings/findings.test.ts"],
    tools: [
      {
        script: "pipeline/findings/spotcheck.ts",
        says: "prints the spot-check table for docs/findings-method.md",
      },
      {
        script: "pipeline/findings/aln-titles.ts",
        says: "rewrites the program titles (aln-titles.json) from the flows cache",
      },
    ],
    method: "docs/findings-method.md#refreshing",
    needs: ["FAC_API_KEY"],
  },
  {
    id: "transparency-fac",
    fetchModes: true,
    title: "Single audit dates (FAC)",
    group: "weekly",
    runner: "ci",
    run: { script: "pipeline/transparency/fac.ts" },
    outputs: [output("data/transparency/fac-single-audit.json", validateFacFile)],
    receipts: {
      sources: ["data/sources/transparency.json"],
      manifests: ["data/raw-manifests/transparency.json"],
    },
    raw: ["data/raw/transparency/"],
    tests: ["tests/transparency/fac-audits.test.ts"],
    method: "docs/transparency-criteria.md",
    needs: ["FAC_API_KEY"],
  },
  {
    id: "transparency-scores",
    title: "Transparency scores",
    group: "derived",
    runner: "ci",
    after: ["transparency-fac", "transparency-evidence"],
    run: { script: "pipeline/transparency/score.ts", offline: false },
    outputs: [output("data/transparency/scores.json", validateScores)],
    tests: ["tests/transparency/score.test.ts"],
    method: "docs/transparency-criteria.md",
  },
  {
    id: "transparency-evidence",
    title: "Transparency evidence",
    group: "manual",
    runner: "person",
    why: "each state's criteria are read by a person in a browser, with the dates they checked",
    outputs: [
      output(`data/transparency/${STATE}.json`, validateEvidenceFile),
      output("data/transparency/volcker-and-acfr-pending.json", anyJson),
      report("docs/transparency-normalization.md"),
    ],
    tests: ["tests/transparency/normalize.test.ts", "tests/transparency/notes.test.ts"],
    tools: [
      {
        script: "pipeline/transparency/normalize.ts",
        says: "applies one rule per criterion to every state and lists each change; --write applies them and rewrites docs/transparency-normalization.md",
      },
      {
        script: "pipeline/transparency/volcker.ts",
        says: "criteria 13 to 16 from the Volcker Alliance's workbook, when a new edition is out",
      },
    ],
    method: "docs/transparency-normalization.md",
    checked: { days: 365, dates: (root) => checkedDates(root, "transparency") },
  },
  {
    id: "subrecipients",
    fetchModes: true,
    title: "Subrecipients' single audits (FAC)",
    group: "yearly",
    runner: "local",
    why: "the public DEMO_KEY takes hours; it needs a FAC_API_KEY",
    after: ["findings"],
    run: { script: "pipeline/findings/subrecipients/run.ts" },
    outputs: [
      output("data/subrecipients/*.json", validateSubrecipientsFile, summarizeSubrecipients),
      report("docs/findings-subrecipients-report.md"),
    ],
    receipts: {
      sources: ["data/sources/findings-subrecipients.json"],
      manifests: [
        "data/raw-manifests/findings-subrecipients.json",
        "data/raw-manifests/findings-subrecipients-spotcheck.json",
      ],
    },
    raw: ["data/raw/findings-subrecipients/"],
    tests: ["tests/findings/subrecipients.test.ts"],
    tools: [
      {
        script: "pipeline/findings/subrecipients/spotcheck.ts",
        says: "the spot-check table in docs/findings-method.md",
      },
    ],
    method: "docs/findings-method.md#subrecipients",
    knobs: [
      {
        file: "pipeline/findings/subrecipients/fetch.ts",
        name: "YEARS",
        says: "move once a new audit year has filled in (most audits are due nine months after the fiscal year ends)",
      },
    ],
    steps: ["Review new names in docs/findings-subrecipients-report.md into aliases.json."],
    needs: ["FAC_API_KEY"],
    due: {
      from: "end",
      lagMonths: 15,
      basis:
        "single audits are due nine months after the fiscal year, and a year fills in after that",
    },
  },
  {
    id: "auditor-reports",
    fetchModes: true,
    title: "State auditors' reports",
    group: "yearly",
    runner: "local",
    why: "each office's robots.txt and terms are reread by a person before a run",
    run: {
      script: "pipeline/auditor-reports/run.ts",
      place: { args: (id) => [`--state=${id}`], many: false },
    },
    outputs: [
      output("data/auditor-reports/*.json", validateAuditorReportsFile, summarizeAuditorReports),
    ],
    receipts: {
      sources: ["data/sources/auditor-reports.json"],
      manifests: ["data/raw-manifests/auditor-reports.json"],
    },
    gaps: ["auditor_reports"],
    raw: ["data/raw/auditor-reports/"],
    tests: ["tests/auditor-reports/*.test.ts"],
    tools: [
      {
        script: "pipeline/auditor-reports/record.ts",
        says: "after changing offices.ts: records the triage in data/inventory/ and data/gaps.json",
      },
    ],
    method: "docs/findings-method.md#state-auditor-reports",
    knobs: [
      {
        file: "pipeline/auditor-reports/offices.ts",
        name: "OFFICES",
        says: "each office's lists, robots.txt and terms",
      },
    ],
    steps: [`The lists change as reports come out. ${FETCH_NOTE}`],
    maxAgeDays: 90,
  },
  {
    id: "workforce",
    fetchModes: true,
    title: "Public employment (Census ASPEP)",
    group: "yearly",
    runner: "ci",
    run: { script: "pipeline/workforce/run.ts" },
    outputs: [
      output(`data/workforce/${PLACE}.json`, validateWorkforceFile, summarizeWorkforce),
      output("data/workforce/functions.json", (json, label) =>
        checkJson(json, workforceFunctionTable, label),
      ),
      output("data/workforce/published-totals.json", (json, label) =>
        checkJson(json, publishedTotals, label),
      ),
    ],
    receipts: {
      sources: ["data/sources/workforce.json"],
      manifests: ["data/raw-manifests/workforce.json"],
    },
    raw: ["data/raw/workforce/"],
    tests: ["tests/workforce/*.test.ts"],
    method: "docs/workforce-method.md",
    knobs: [
      { file: "pipeline/workforce/config.ts", name: "LAST_YEAR", says: "the newest ASPEP year" },
    ],
    steps: ["The run fails unless the new year equals Census's published tables."],
    due: {
      from: "end",
      lagMonths: 11,
      basis: "the 2025 survey (March 2025) was published by December 2026",
    },
  },
  {
    id: "pensions",
    fetchModes: true,
    title: "Public pensions (Census ASPP)",
    group: "yearly",
    runner: "ci",
    run: { script: "pipeline/pensions/run.ts" },
    outputs: [
      output("data/pensions/census-summary-tables.json", validatePublishedSummary),
      output(`data/pensions/${STATE}.json`, validateStatePensionFile, summarizePensions),
      output(`data/pensions/${CITY}.json`, validateCityPensionFile),
    ],
    receipts: {
      sources: ["data/sources/pensions.json"],
      manifests: ["data/raw-manifests/pensions.json"],
    },
    raw: ["data/raw/pensions/"],
    tests: ["tests/pensions/*.test.ts"],
    method: "docs/pensions-method.md",
    knobs: [
      {
        file: "pipeline/pensions/sources.ts",
        name: "LATEST_YEAR",
        says: "the newest ASPP survey year",
      },
    ],
    due: {
      from: "end",
      lagMonths: 11,
      basis: "the 2025 survey was published by December 2026",
    },
  },
  {
    id: "local",
    fetchModes: true,
    title: "Local governments (Census)",
    group: "yearly",
    runner: "local",
    why: "it reads the cities and workforce pipelines' raw caches, which only a machine that ran them has",
    after: ["cities", "workforce"],
    run: {
      script: "pipeline/local/run.ts",
      place: { args: (id) => [postalOf(id)], many: true, always: true },
    },
    outputs: [output("data/local/*.json", validateLocalFile, summarizeLocal)],
    receipts: {
      sources: ["data/sources/local.json"],
      manifests: ["data/raw-manifests/local.json"],
    },
    gaps: ["local"],
    raw: ["data/raw/local/"],
    tests: ["tests/local/*.test.ts"],
    checks: [{ script: "pipeline/local/gaps.ts", args: ["--check"] }],
    method: "docs/agents/local-place.md",
    knobs: [
      {
        file: "pipeline/local/config.ts",
        name: "EMPLOYEE_YEARS",
        says: "and SCHOOL_YEARS; finance years follow pipeline/census/years.ts",
      },
    ],
  },
  {
    id: "budgets",
    fetchModes: true,
    title: "Budgets (budget books)",
    group: "release",
    runner: "local",
    why: "a person adds each new book to the place's file once it is published; reading PDFs needs pdftotext and pdfplumber",
    after: ["census"],
    run: { script: "pipeline/budgets/run.ts", place: placeFlags },
    places: () => BUDGET_PLACES.map((p) => p.placeId),
    outputs: [
      output("data/budgets/*/fy*.json", validateBudgetCycle, summarizeBudgetCycle),
      output("data/budgets/*/census-crosscheck.json", validateBudgetCrosscheck),
    ],
    receipts: {
      sources: ["data/sources/budgets/*.json"],
      manifests: ["data/raw-manifests/budgets/*.json"],
    },
    gaps: ["budget"],
    raw: ["data/raw/budgets/"],
    tests: ["tests/budgets/*.test.ts", "!tests/budgets/execution*.test.ts"],
    placeTests: () => ["tests/budgets/data.test.ts", "tests/budgets/lib.test.ts"],
    method: "docs/budgets-method.md",
    knobs: [
      {
        file: "pipeline/budgets/{folder}/{id}.ts",
        name: "cycles",
        says: 'add the proposed book when it is released and the adopted book after passage (docs/budgets-adding-a-place.md, "Write the place file")',
      },
    ],
    steps: [
      "docs/agents/budget-place.md is the step-by-step version. A blocked place writes nothing; its downloads are kept for the next run.",
    ],
    needs: ["pdftotext", "python3", "pdfplumber"],
    due: {
      from: "start",
      lagMonths: 0,
      basis: "a fiscal year's adopted budget is passed before the year begins",
    },
  },
  {
    id: "budget-execution",
    fetchModes: true,
    title: "Budget and spending so far",
    group: "monthly",
    runner: "ci",
    after: ["budgets", "checkbooks"],
    run: { script: "pipeline/budgets/run-execution.ts", place: placeFlags },
    outputs: [output("data/budgets/*/execution.json", validateBudgetExecution, summarizeExecution)],
    receipts: {
      sources: ["data/sources/budget-execution/*.json"],
      manifests: ["data/raw-manifests/budget-execution/*.json"],
    },
    raw: ["data/raw/budgets/*/execution/"],
    tests: ["tests/budgets/execution*.test.ts"],
    method: "docs/budgets-method.md#budget-and-spending-so-far",
    knobs: [
      {
        file: "pipeline/budgets/{folder}/execution.ts",
        name: "YEARS",
        says: "add the new fiscal year when the dataset has it (Austin: FY and QUARTER; Boston: FY and the quoted definition; San Diego: FIRST, LAST and NOT_IN_ACTUALS)",
      },
    ],
    steps: [
      "Read each comparison line the run prints: a difference that grows needs a reason in the place's spec before merging, and a newer annual report can move a comparison year.",
      FETCH_NOTE,
    ],
    needs: ["pdftotext"],
    due: {
      from: "start",
      lagMonths: 2,
      basis: "a dataset usually adds the new fiscal year within its first months",
    },
    maxAgeDays: 25,
  },
  {
    id: "checkbooks",
    // Arizona and California keep only the sums of their yearly files, made as they stream, so
    // --fresh streams them again only once their sums are deleted.
    fetchModes: true,
    title: "Checkbooks (payments)",
    group: "yearly",
    runner: "local",
    why: "a full run downloads gigabytes behind crawl delays (Baltimore asks for 60 seconds between requests)",
    after: ["census"],
    run: { script: "pipeline/checkbooks/{folder}/run.ts", folders: CHECKBOOK_FOLDERS },
    places: () => Object.keys(CHECKBOOK_FOLDERS),
    outputs: [
      output("data/checkbooks/*.json", validateCheckbookFile, summarizeCheckbook),
      output("data/checkbooks/payees/*.json", validatePayeeLedger),
      output("data/checkbooks/grants/*.json", validateCheckbookGrants),
      report("data/checkbooks/LICENSES.md"),
    ],
    receipts: {
      sources: ["data/sources/checkbooks/*.json"],
      manifests: [
        "data/raw-manifests/checkbooks/*.json",
        "data/raw-manifests/checkbooks-names.json",
      ],
    },
    gaps: ["checkbook"],
    raw: ["data/raw/checkbooks/"],
    tests: ["tests/checkbooks/*.test.ts"],
    placeTests: (_id, folder) => [
      `tests/checkbooks/${folder}.test.ts`,
      "tests/checkbooks/data.test.ts",
      "tests/checkbooks/schema.test.ts",
    ],
    method: "docs/checkbooks-method.md",
    knobs: [
      {
        file: "pipeline/checkbooks/{folder}/config.ts",
        name: "lastYear",
        says: "the latest complete fiscal year, once the portal has all of it",
      },
    ],
    steps: [
      "Read the run's reconciliation lines: the year's total against the portal's own total, against Census, and against the audited financial report where there is one. A year still being posted belongs in the next refresh.",
    ],
    due: {
      from: "end",
      lagMonths: 3,
      basis: "a portal posts a year's last payments within a few months of the year's end",
    },
  },
  {
    id: "payroll",
    fetchModes: true,
    title: "Payroll",
    group: "yearly",
    runner: "local",
    why: "it downloads large files behind crawl delays and visit hours",
    after: ["workforce"],
    run: { script: "pipeline/payroll/{folder}/run.ts", folders: PAYROLL_FOLDERS },
    places: () => Object.keys(PAYROLL_FOLDERS),
    outputs: [output("data/payroll/*.json", validatePayrollFile, summarizePayroll)],
    receipts: {
      sources: ["data/sources/payroll/*.json"],
      manifests: ["data/raw-manifests/payroll/*.json"],
    },
    gaps: ["payroll"],
    raw: ["data/raw/payroll/"],
    tests: ["tests/payroll/*.test.ts"],
    placeTests: (_id, folder) => [
      `tests/payroll/${folder}.test.ts`,
      "tests/payroll/aggregate.test.ts",
    ],
    checks: [{ script: "pipeline/payroll/gaps.ts", args: ["--check"] }],
    method: "docs/workforce-method.md",
    knobs: [
      {
        file: "pipeline/payroll/{folder}/config.ts",
        name: "lastYear",
        says: "or the year list, once the publisher has the year",
      },
    ],
    steps: ["Watch the size budgets in docs/agents/payroll-place.md."],
    due: {
      from: "end",
      lagMonths: 4,
      basis: "a payroll file usually has a year within a few months of its end",
    },
  },
  {
    id: "grants",
    fetchModes: true,
    title: "Grants",
    group: "monthly",
    runner: "ci",
    after: ["checkbooks", "flows"],
    run: { script: "pipeline/grants/run.ts", place: placeFlag },
    outputs: [output("data/grants/*.json", validateGrantsFile, summarizeGrants)],
    receipts: {
      sources: ["data/sources/grants.json"],
      manifests: ["data/raw-manifests/grants.json", "data/raw-manifests/grants-spotcheck.json"],
    },
    gaps: ["grants"],
    raw: ["data/raw/grants/"],
    tests: ["tests/grants/*.test.ts"],
    tools: [
      {
        script: "pipeline/grants/spotcheck.ts",
        says: "the subaward spot check; update its table in docs/grants-method.md",
      },
    ],
    method: "docs/grants-method.md",
    knobs: [
      {
        file: "pipeline/grants/config.ts",
        name: "SUBAWARD_LAST_YEAR",
        says: "and SUBAWARD_SETTLED_THROUGH, when a federal year closes",
      },
      {
        file: "pipeline/grants/portals.ts",
        name: "csvFiles",
        says: "California's Grants Portal posts one award file a fiscal year: add its address, read from the dataset's page",
      },
    ],
    steps: [`Primes report subawards for past years late. ${FETCH_NOTE}`],
    due: {
      from: "end",
      lagMonths: 12,
      basis: "primes report a federal year's subawards over the following year",
    },
    maxAgeDays: 25,
  },
  {
    id: "contracts",
    fetchModes: true,
    title: "Contracts and purchasing",
    group: "monthly",
    runner: "ci",
    run: { script: "pipeline/contracts/run.ts", place: placeFlag },
    places: () => CONTRACT_PLACES.map((p) => p.placeId),
    outputs: [output("data/contracts/*.json", validateContractsFile, summarizeContracts)],
    receipts: {
      sources: ["data/sources/contracts.json"],
      manifests: ["data/raw-manifests/contracts.json"],
    },
    gaps: ["contracts"],
    raw: ["data/raw/contracts/"],
    tests: ["tests/contracts/*.test.ts"],
    checks: [{ script: "pipeline/contracts/record.ts", args: ["--check"] }],
    tools: [
      {
        script: "pipeline/contracts/record.ts",
        says: "after rereading the candidates' robots.txt and terms and updating triage.ts (and its date)",
      },
    ],
    method: "docs/contracts-method.md",
    knobs: [
      {
        file: "pipeline/contracts/la/place.ts",
        name: "LA_YEARS",
        says: "when Louisiana's Office of State Procurement posts a new year's workbook and annual report; the other datasets' years move with their data",
      },
    ],
    steps: [`Each run stops unless its sums equal the publisher's totals by year. ${FETCH_NOTE}`],
    needs: ["pdftotext"],
    maxAgeDays: 25,
  },
  {
    id: "capital",
    fetchModes: true,
    title: "Capital budgets",
    group: "monthly",
    runner: "ci",
    run: { script: "pipeline/capital/run.ts", place: placeFlag },
    places: () => CAPITAL_PLACES.map((p) => p.placeId),
    outputs: [output("data/capital/*.json", validateCapitalFile, summarizeCapital)],
    receipts: {
      sources: ["data/sources/capital.json"],
      manifests: ["data/raw-manifests/capital.json"],
    },
    gaps: ["capital"],
    raw: ["data/raw/capital/"],
    tests: ["tests/capital/*.test.ts"],
    checks: [{ script: "pipeline/capital/gaps.ts", args: ["--check"] }],
    method: "docs/capital-method.md",
    knobs: [
      {
        file: "pipeline/capital/ma-boston/place.ts",
        name: "resource ids",
        says: "Boston posts each spring's plan as a new file",
      },
    ],
    steps: [
      `The periods move with each dataset (New York City adds each July's adopted budget, San Francisco each summer's two-year budget, San Diego each adopted year), and each period must equal the portal's own sum. ${FETCH_NOTE}`,
    ],
    needs: ["pdftotext"],
    maxAgeDays: 25,
  },
  {
    id: "tax-breaks",
    fetchModes: true,
    title: "Tax breaks (tax expenditure reports)",
    group: "release",
    runner: "ci",
    run: { script: "pipeline/tax-breaks/run.ts", place: placeFlag },
    places: () => TAX_BREAK_PLACES.map((p) => p.placeId),
    outputs: [output("data/tax-breaks/*.json", validateTaxBreaksFile, summarizeTaxBreaks)],
    receipts: {
      sources: ["data/sources/tax-breaks.json"],
      manifests: ["data/raw-manifests/tax-breaks.json"],
    },
    gaps: ["tax_breaks"],
    raw: ["data/raw/tax-breaks/"],
    tests: ["tests/tax-breaks/*.test.ts"],
    checks: [{ script: "pipeline/tax-breaks/gaps.ts", args: ["--check"] }],
    method: "docs/tax-breaks-method.md",
    knobs: [
      {
        file: "pipeline/tax-breaks/{folder}/place.ts",
        name: "the report's address",
        says: "a new edition has a new address (and new year words); Massachusetts reads a new fy folder of its budget site",
      },
    ],
    steps: [
      "The run stops if a quoted definition is no longer in the report, a column changed, or a line doesn't match the report's printed totals (a new difference in the report's own arithmetic has to be named in the reader).",
    ],
    needs: ["pdftotext"],
    due: {
      from: "end",
      lagMonths: 12,
      basis: "states publish a new edition every year or two",
    },
  },
  {
    id: "agencies",
    title: "Agency crosswalk",
    group: "derived",
    runner: "ci",
    after: ["budgets", "checkbooks", "payroll", "findings"],
    run: { script: "pipeline/agencies/run.ts", place: placeFlag, offline: false },
    outputs: [
      output("data/agencies/*.json", validateAgencyCrosswalk, summarizeAgencies),
      report("docs/agencies-report.md"),
    ],
    tests: ["tests/agencies/*.test.ts"],
    method: "docs/agencies-method.md",
    steps: [
      "A new name needs a person: read docs/agencies-report.md and add aliases to pipeline/agencies/aliases/<id>.json.",
    ],
  },
  {
    id: "anomalies",
    title: "Census anomaly scan",
    group: "derived",
    runner: "ci",
    after: ["census", "cities"],
    run: { script: "pipeline/census/anomalies-run.ts", offline: false },
    outputs: [report("docs/data-anomalies.md"), report("docs/archive/data-anomalies-*.md")],
    tests: ["tests/anomalies/*.test.ts"],
    tools: [
      {
        script: "pipeline/census/anomalies-run.ts",
        args: ["--classify"],
        says: "redrafts tests/anomalies/allowlist.json once every new case has been looked at (needs data/raw)",
      },
    ],
    method: "docs/census-mapping.md",
  },
  {
    id: "fiscal",
    title: "Fiscal condition (not available)",
    group: "manual",
    runner: "person",
    why: "there is no usable national source; a person rereads NASBO's terms and Pew's robots.txt",
    outputs: [],
    gaps: ["fiscal"],
    tests: ["tests/fiscal/*.test.ts"],
    method: "docs/fiscal-method.md",
    knobs: [
      {
        file: "data/gaps.json",
        name: "checked",
        says: "the dates of the fiscal entries, once rechecked",
      },
    ],
    checked: { days: 365, dates: (root) => checkedDates(root, "fiscal") },
  },
  {
    id: "inventory",
    title: "Source inventory and build queue",
    group: "manual",
    runner: "person",
    why: "each place's sources are surveyed by a person or an agent (docs/agents/inventory-place.md)",
    outputs: [
      output("data/inventory/*.json", (json, label) => checkJson(json, inventoryFileSchema, label)),
      report("docs/agents/queue.md"),
    ],
    tests: ["tests/inventory.test.ts"],
    tools: [
      { script: "scripts/queue.ts", says: "regenerates docs/agents/queue.md from data/inventory/" },
    ],
    method: "docs/agents/inventory-place.md",
    checked: { days: 365, dates: (root) => checkedDates(root, "inventory") },
  },
];

/**
 * Files several layers write: each layer's gaps and record scripts keep their own entries in
 * data/gaps.json (`gaps` above) and their own items in data/inventory/<id>.json.
 */
export const SHARED_OUTPUTS: readonly Output[] = [
  output("data/gaps.json", validateGapsFile),
  output("data/inventory/*.json", (json, label) => checkJson(json, inventoryFileSchema, label)),
];

/** Tests of the files every layer shares, run once with any refresh. */
export const SHARED_TESTS: readonly string[] = [
  "tests/manifest.test.ts",
  "tests/gaps-order.test.ts",
];

export function layerById(id: string): Layer | undefined {
  return LAYERS.find((l) => l.id === id);
}

/** Layers whose scripts the scheduled workflow may run unattended. */
export const unattended = (l: Layer): boolean =>
  l.runner === "ci" && l.run !== undefined && l.paused === undefined;

/** "27" -> "MN", for the local pipeline's positional states. */
function postalOf(fips: string): string {
  const postal = POSTAL_BY_FIPS[fips];
  if (postal === undefined) throw new Error(`local takes states only; ${fips} is not a state`);
  return postal;
}

const POSTAL_BY_FIPS: Readonly<Record<string, string>> = Object.fromEntries(
  STATES.map((s) => [s.fips, s.postal]),
);
