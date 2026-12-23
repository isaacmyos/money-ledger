// The bundle's documentation, generated from the same column definitions as the files: the
// datasheet (README.md, after "Datasheets for Datasets", Gebru et al.), datapackage.json
// (Frictionless Data Package), CHANGES.md, CITATION.cff, the license notes and manifest.json
// (every file's size and sha256, each table's rows, the commit it was built from).
import { createHash } from "node:crypto";
import {
  copyFileSync,
  createReadStream,
  mkdirSync,
  readFileSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { isOneOf } from "../../shared/must.ts";
import { REPO_URL } from "../../site/repo.ts";
import { SITE_URL } from "../../site/seo/config.ts";
import {
  columnsOf,
  CORE,
  LICENSE_CLASSES,
  NON_COMMERCIAL,
  TYPES,
  type Row,
  type TableDef,
} from "./columns.ts";

export interface TableCount {
  name: string;
  rows: number;
  safeRows: number;
  /** Rows by license class, in the full bundle. */
  classes: Record<string, number>;
  /** The commercial-safe file is the full bundle's, copied (no row left out). */
  copied: boolean;
  /** Rows left out of both bundles (a NoDerivatives license, columns.ts WITHHELD). */
  withheld: number;
}

export interface DocsInput {
  dir: string;
  /** The repository root (CHANGES.md, CITATION.cff and the license notes are read from it). */
  root: string;
  /** The folder holding the commit's data/ (the license notes are read from it). */
  dataRoot: string;
  name: string;
  variant: "full" | "commercial-safe";
  date: string;
  commit: string;
  commitDate: string;
  tables: readonly TableDef[];
  counts: readonly TableCount[];
  facts: number;
  places: readonly string[] | null;
  /** The receipts whose rows are in neither bundle, as the sources table would have them. */
  withheldSources: readonly Row[];
}

export const CITATION_TEXT =
  "Every Tax Dollar (everytaxdollar.vercel.app). Bulk data export, <version>, built from commit <commit>. Licensed CC BY 4.0, except rows whose `license` column names another license.";

/** The misuse rules, the datasheet's own section, kept here so the tests can check it is there. */
export const MISUSE = `### Misuse: read these before adding anything up

1. **Never add across datasets.** Census spending, checkbook payments, budgets, payroll wages, federal award obligations, contract values and capital plans measure different things on different bases. A government's checkbook total is not its Census spending, and neither is its budget.
2. **Never add across scopes.** \`state_and_local\` already contains \`state_government\`; a city government is one of the local units in its state; state aid to local governments is counted by both. Rows of different \`scope\` values overlap.
3. **Never add or compare across years without the labels.** Fiscal years differ by place (July to June, October to September, calendar years), and each dataset keeps its own year (\`year_label\`, \`period_start\`, \`period_end\`). Figures from different years sit side by side; they are never summed or divided into each other.
4. **Contract values and capital amounts aren't spending.** A contract's value is a ceiling or an award over its life (\`value_kind\`), not money paid. A capital amount is a plan or a project's lifetime budget (\`column_label\`). A budget is a plan (\`status\` planned). None of them is what was spent.
5. **"So far" isn't final.** \`status\` so_far is a period still running, counted to \`as_of\`; in_progress is a closed period the publisher is still adding to; forecast is an estimate for a year not closed. Compare them only with figures of the same status.
6. **Missing means not published, never zero.** A null \`value\` has its reason in \`missing\` (not reported, not applicable, outside the accounting basis, below a stated floor, counted elsewhere, suppressed). A place absent from a table didn't publish that data in a form the site could use: the \`gaps\` table says why. Never fill a null or an absent place with 0.
7. **Local units are reconciled to Census, within 0.25%.** In Census of Governments years (ending in 2 and 7) every local government is listed, and each state's units add up to Census's own published totals for its local governments within a quarter of a percent (\`local\`, part published_total). Other years list a sample: adding a sample year's units doesn't give the state's local total.
8. **Tax breaks are estimated one at a time.** Each break's estimate assumes every other provision stays; the reports themselves say that adding them overstates what repealing them would raise.
9. **One month is not a year.** The workforce table's payroll is one month (March, Census ASPEP); the payroll table's wages are a whole year from the government's own files. Don't compare them.
10. **Federal awards are obligations by place of performance.** Not cash, not where the money ended up, not what a government received; direct payments (Social Security, Medicare) are only in the national total; money a state passes on to local governments is invisible.
11. **Dollars are nominal.** Every amount is in dollars of its own year. Adjust with the \`prices\` table (the site's CPI-U) if you need to, and divide by the population of the same year only.
12. **Duplicated views of one figure.** A budget year appears in several cycles and stages (proposed, adopted, restated, planned out-years): pick one snapshot. The federal summary repeats the federal records' totals. Breakdown rows add up to their totals within the stated \`precision\`; never add a total to its own breakdown.
13. **Payees and payroll are not about people.** Payees are organizations and governments only; payments to people are one line a year, never named. Payroll rows are groups of 3 or more people. Don't try to re-identify anyone from these aggregates.
14. **Census estimates and revisions.** Some city records are mostly Census's own estimate (\`mostly_estimated\`); some figures Census is known to understate (\`understated\`). Census revises recent years; the bundle has the release the site uses.
15. **Licenses travel with rows.** Check each row's \`license\`. NonCommercial rows are in the full bundle only; NoDerivatives sources are in neither ("Not in the bundle"). ShareAlike and NonCommercial rows stay under their own licenses inside the CC BY 4.0 compilation. Public-record and terms-of-use rows carry no license grant: the publisher's rights are reserved, and the commercial-safe bundle is "safe" only in leaving out NonCommercial licenses, not as legal advice.
16. **facts.jsonl is a list of separate facts.** Each sentence states one figure from one row, true as of its source's dates. Don't join sentences into sums or comparisons the site doesn't make, and cite the source given with each.`;

const fmtBytes = (n: number): string =>
  n >= 1e9
    ? `${(n / 1e9).toFixed(2)} GB`
    : n >= 1e6
      ? `${(n / 1e6).toFixed(1)} MB`
      : `${(n / 1e3).toFixed(0)} KB`;

function sha256(path: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const h = createHash("sha256");
    createReadStream(path)
      .on("data", (c) => h.update(c))
      .on("end", () => resolve(h.digest("hex")))
      .on("error", reject);
  });
}

/** The datasheet's "Not in the bundle": what neither bundle holds, why, and where to get it. */
function notInBundle(i: DocsInput): string {
  const rows = i.counts.filter((c) => c.withheld > 0);
  const docs = i.withheldSources.filter((r) => r.kind === "receipt");
  if (rows.length === 0 && docs.length === 0)
    return "Every row of every table is here; nothing was left out for its license in this build.";
  const tables = rows.map((c) => `\`${c.name}\` ${c.withheld.toLocaleString("en-US")}`).join(", ");
  const list = docs
    .map((r) => `- ${String(r.publisher)}, ${String(r.title)}: <${String(r.page ?? r.url)}>`)
    .join("\n");
  return `The State of Oklahoma publishes its executive budget books under a Creative Commons Attribution-NonCommercial-NoDerivs license, which doesn't allow sharing the figures rearranged into tables like these. The site cites those figures as a public record, with attribution, but neither bundle holds them: the rows read from the books (${tables}; the agency crosswalk's rows that name agencies from the books are among them), and the books' receipts and raw-file records in \`sources\`. Get the figures from the publisher:

${list}

\`manifest.json\` (\`withheld\`) lists the same.`;
}

function datasheet(i: DocsInput, sizes: Map<string, number>): string {
  const counts = new Map(i.counts.map((c) => [c.name, c]));
  const rowsOf = (n: string) => {
    const c = counts.get(n);
    return c === undefined ? 0 : i.variant === "full" ? c.rows : c.safeRows;
  };
  const blob = (p: string) => `${REPO_URL}/blob/${i.commit}/${p}`;
  const tableLines = i.tables
    .map(
      (t) =>
        `| \`${t.name}\` | ${t.title} | ${rowsOf(t.name).toLocaleString("en-US")} | ${fmtBytes(sizes.get(`tables/${t.name}.parquet`) ?? 0)} | [method](${blob(t.method)}) |`,
    )
    .join("\n");
  const coreLines = CORE.map((c) => `| \`${c.name}\` | ${c.type} | ${c.description} |`).join("\n");
  const excluded = i.counts.reduce((s, c) => s + (c.rows - c.safeRows), 0);
  const scope =
    i.places === null
      ? "every place the site covers"
      : `a test subset only (places ${i.places.join(", ")} and the national files): **not a full release**`;
  return `# Every Tax Dollar: bulk data (${i.variant === "full" ? "full bundle" : "commercial-safe bundle"})

Version ${i.date}, built from commit [\`${i.commit.slice(0, 12)}\`](${REPO_URL}/commit/${i.commit}) (${i.commitDate}) of [${REPO_URL}](${REPO_URL}). Covers ${scope}.

Everything [Every Tax Dollar](${SITE_URL}) publishes about how the federal government, every US state and the largest cities raise and spend public money, as tidy tables with a receipt for every figure. This file is the dataset's datasheet, after "Datasheets for Datasets" (Gebru et al., 2021).

${i.variant === "full" ? `This is the **full bundle**. The commercial-safe bundle beside it leaves out the ${excluded.toLocaleString("en-US")} rows whose sources carry a NonCommercial license.` : `This is the **commercial-safe bundle**: the full bundle without the rows whose sources carry a NonCommercial license (CC BY-NC-SA: the City of Mesa, the City of Charlotte) and without the files derived from them. Everything else is the same.`} Neither bundle holds the sources under a NoDerivatives license: see "Not in the bundle".

## Quick start

\`\`\`sql
-- DuckDB: one file holds every table, with comments on every column.
ATTACH 'etd.duckdb' (READ_ONLY); USE etd;
SELECT place_name, fiscal_year, amount_usd, source_url
FROM census_cited
WHERE measure = 'spending.total' AND scope = 'state_government' AND place_id = '27'
ORDER BY fiscal_year;
\`\`\`

\`\`\`python
import pandas as pd
census = pd.read_parquet("tables/census.parquet")
sources = pd.read_parquet("tables/sources.parquet")
\`\`\`

## Files

| File | What it is |
| --- | --- |
| \`tables/<table>.parquet\` | One table, Parquet (zstd). |
| \`tables/<table>.csv.gz\` | The same table, gzipped CSV (UTF-8, header row, empty field for null). |
| \`etd.duckdb\` | Every table, with table and column comments; views \`all_facts\` (every fact table's core columns), \`facts_cited\` (joined to sources and places) and \`<table>_cited\`. |
| \`facts.jsonl\` | ${i.facts.toLocaleString("en-US")} plain-English sentences, one per headline figure, each with its row's fields and its citation. |
| \`datapackage.json\` | Frictionless Data Package: every table's schema, with field descriptions. |
| \`manifest.json\` | Every file's size and SHA-256, each table's rows by license, and the commit. |
| \`CHANGES.md\`, \`CITATION.cff\` | What changed between releases; how to cite. |
| \`LICENSES/\` | The project's DATA-LICENSE.md and the checkbook license notes. |

## Motivation

- **Why it was made.** Public finance data is spread across hundreds of publishers, formats and fiscal calendars. The site gathers it with a receipt for every number; this bundle hands the same data, in one download, to researchers, journalists and AI projects, so they don't have to scrape the site or the sources again.
- **Who made it.** The Every Tax Dollar project (${REPO_URL}), from official sources only: the Census Bureau, Treasury, USAspending, the Federal Audit Clearinghouse, the Bureau of Labor Statistics, and states' and cities' own files.
- **Funding.** None; the site is free, carries no ads and sells nothing.

## Composition

- **Instances.** Each row of a fact table is one figure (one fact): a place, a measure, a period, a value and its unit, a status, the receipt it comes from (\`source_id\`) and the license it carries. Reference tables list the sources and the places.
- **Tables.**

| Table | What | Rows | Parquet | Method |
| --- | --- | ---: | ---: | --- |
${tableLines}

- **Columns every fact table has**, in this order (each table adds its own after them; datapackage.json and the DuckDB comments describe every column):

| Column | Type | Meaning |
| --- | --- | --- |
${coreLines}

- **Missing values.** Never zero: a null \`value\` comes with a reason in \`missing\`. A place without a dataset is in the \`gaps\` table with the reason.
- **Sources: two dates, two links.** Each source has \`retrieved\`, the day the project downloaded or read it, and \`source_updated\`, when the publisher says it last updated the data, as precisely as it says it (a day, a month or a year), from the portal's own metadata, the server's Last-Modified header, a date printed in the document or a stated release date (\`source_updated_basis\` says which; it is null with basis not-stated when the publisher gives none, and \`source_updated_detail\` says where we looked). \`retrieved\` tells you how fresh our copy is; \`source_updated\` tells you how fresh the publisher's data was when we read it: a file retrieved yesterday can hold data last updated years ago. \`url\` is the exact file or API address that was read; \`page\` is the publisher's own page for the dataset or document, for a person (null with \`page_why\` where there is none). Every fact row reaches both through its \`source_id\`; facts.jsonl carries them in each citation.
- **Confidential or personal data.** None beyond what the site publishes. Payroll is aggregates of groups of 3 or more people, with no names or IDs. Payees are organizations and governments, by positive evidence; payments to people are one line a year. Audit excerpts have private people and firms redacted. Names of public bodies, officials' offices and vendors that are organizations are public records.
- **Not included.** Raw downloads (their receipts are in \`sources\`, kind raw_file), the site's transparency scores (not published until the criteria are approved), the inventory's working notes, and the sources under a NoDerivatives license (below).

## Collection

Every figure comes from an official source through the project's pipelines: the fetch client honors robots.txt and each site's terms, identifies itself honestly, caches each download with its SHA-256, and records a receipt (\`sources\` table). Each dataset's method is documented in the repository:

${[...new Set(i.tables.map((t) => t.method))].map((m) => `- [${m}](${blob(m)})`).join("\n")}

Pipelines reconcile their totals with each source's own published totals (to the dollar after unit conversion) or fail. The data was read on the dates in \`sources.retrieved\`; this bundle reads the committed \`data/\` folder of commit \`${i.commit.slice(0, 12)}\`, never the raw downloads.

## Preprocessing

- Amounts are whole nominal dollars; Census unit files' thousands are multiplied out (\`precision\` 1000).
- Categories are the site's own where it maps a source to them (Census lines to spending functions, checkbook codes to 14 categories), with the source's own codes kept beside them (\`items\`, \`state_category\` rows, \`original_name\`).
- Names are cleaned for reading (\`line_name\`), with the source's spelling kept (\`original_name\`, \`other_spellings\`).
- The bundle is generated by \`npm run export\` from the committed data; nothing is edited by hand. The same commit gives the same bytes, apart from the build date (\`manifest.json\` \`built\` and the bundle's name).

## Not in the bundle

${notInBundle(i)}

## Uses

- **Good uses.** Research on public finance across places and years with the labels kept; checking a figure against its source (every row has the address); training or grounding AI systems with cited facts (facts.jsonl); building tools that explain public budgets.
- **Before you use it,** read the misuse rules below and the method doc for each table you use.

${MISUSE}

## Distribution

- **Where.** GitHub Releases of ${REPO_URL} (tag \`data-<date>\`), with this datasheet, the manifest and both bundles.
- **License.** The compilation (the tables' structure, the selection and arrangement, the mappings, crosswalks and receipts, and the wording of facts.jsonl) is under **Creative Commons Attribution 4.0 International (CC BY 4.0)**: credit "Every Tax Dollar (everytaxdollar.vercel.app)". Each row also carries its source's own license or terms in \`license\` and \`license_class\`, and those terms apply to that row's data: public domain (US government works and PDDL), public records without a license, attribution licenses (CC BY, ODC-By), share-alike (Vermont's ODbL: derived databases stay ODbL), NonCommercial (City of Mesa CC BY-NC-SA 3.0 US, City of Charlotte CC BY-NC-SA 4.0) (NoDerivatives sources are not in the bundle: see above). ShareAlike and NonCommercial rows (Vermont's ODbL; Mesa's and Charlotte's CC BY-NC-SA) stay under their own licenses inside the CC BY 4.0 compilation: reusing them means following both. See \`LICENSES/DATA-LICENSE.md\`.
- **Rows by license class** in this bundle: ${LICENSE_CLASSES.map((c) => `${c} ${i.counts.reduce((s, t) => s + (i.variant === "full" || !isOneOf(NON_COMMERCIAL, c) ? (t.classes[c] ?? 0) : 0), 0).toLocaleString("en-US")}`).join("; ")}.
- **Cite as:** ${CITATION_TEXT.replace("<version>", i.date).replace("<commit>", i.commit.slice(0, 12))} (CITATION.cff has the same.)

## Maintenance

- **Who.** The Every Tax Dollar project; issues and corrections at ${REPO_URL}/issues. Corrections are listed on ${SITE_URL}/corrections/.
- **Updates.** A new release follows a data refresh (docs/REFRESH.md, docs/export.md): \`npm run export\` at the refreshed commit, then a release tagged \`data-<date>\`. CHANGES.md says what changed. Older releases stay on the releases page.
- **Errors.** Report them on the issue list with the row's \`source_id\` and the figure you compared it with.
`;
}

function datapackage(i: DocsInput, files: Map<string, { bytes: number; sha256: string }>): unknown {
  const counts = new Map(i.counts.map((c) => [c.name, c]));
  const fields = (t: TableDef) =>
    columnsOf(t).map((c) => ({
      name: c.name,
      type: TYPES[c.type],
      description: c.description,
      ...(c.required === true || c.values !== undefined
        ? {
            constraints: {
              ...(c.required ? { required: true } : {}),
              ...(c.values ? { enum: [...c.values] } : {}),
            },
          }
        : {}),
    }));
  const resources = i.tables.flatMap((t) => {
    const csv = `tables/${t.name}.csv.gz`;
    const pq = `tables/${t.name}.parquet`;
    const c = counts.get(t.name);
    const rows = c === undefined ? null : i.variant === "full" ? c.rows : c.safeRows;
    const schema = {
      fields: fields(t),
      ...(t.reference ? { primaryKey: [t.name === "sources" ? "source_id" : "place_id"] } : {}),
    };
    return [
      {
        name: t.name,
        title: t.title,
        description: t.description,
        path: csv,
        format: "csv",
        mediatype: "text/csv",
        compression: "gz",
        encoding: "utf-8",
        dialect: { delimiter: ",", quoteChar: '"', doubleQuote: true, header: true },
        bytes: files.get(csv)?.bytes,
        hash: `sha256:${files.get(csv)?.sha256 ?? ""}`,
        ...(rows === null ? {} : { "x-rows": rows }),
        schema,
      },
      {
        name: `${t.name}-parquet`,
        title: `${t.title} (Parquet)`,
        path: pq,
        format: "parquet",
        mediatype: "application/vnd.apache.parquet",
        bytes: files.get(pq)?.bytes,
        hash: `sha256:${files.get(pq)?.sha256 ?? ""}`,
        schema,
      },
    ];
  });
  return {
    profile: "tabular-data-package",
    name: i.variant === "full" ? "every-tax-dollar" : "every-tax-dollar-commercial-safe",
    title: `Every Tax Dollar: bulk data${i.variant === "full" ? "" : " (commercial-safe)"}`,
    description:
      "How the federal government, every US state and the largest cities raise and spend public money, with the official source behind every figure. See README.md, the datasheet, before use.",
    version: i.date,
    created: i.date,
    homepage: SITE_URL,
    sources: [{ title: "Every Tax Dollar", path: REPO_URL }],
    licenses: [
      {
        name: "CC-BY-4.0",
        title:
          "Creative Commons Attribution 4.0 International (the compilation; each row's `license` column gives its source's terms)",
        path: "https://creativecommons.org/licenses/by/4.0/",
      },
    ],
    contributors: [{ title: "Every Tax Dollar", path: REPO_URL, role: "author" }],
    "x-commit": i.commit,
    resources,
  };
}

function citation(i: DocsInput): string {
  const base = readFileSync(join(i.root, "CITATION.cff"), "utf8").trimEnd();
  return `${base}\nversion: "${i.date}"\ndate-released: "${i.date}"\ncommit: "${i.commit}"\n`;
}

/** Writes the documentation into the bundle; returns every file of the bundle, in zip order. */
export async function writeDocs(i: DocsInput): Promise<string[]> {
  const tableFiles = i.tables.flatMap((t) => [
    `tables/${t.name}.parquet`,
    `tables/${t.name}.csv.gz`,
  ]);
  const dataFiles = [...tableFiles, "etd.duckdb", "facts.jsonl"];
  mkdirSync(join(i.dir, "LICENSES"), { recursive: true });
  copyFileSync(join(i.root, "DATA-LICENSE.md"), join(i.dir, "LICENSES/DATA-LICENSE.md"));
  const cbLicenses = join(i.dataRoot, "data/checkbooks/LICENSES.md");
  copyFileSync(cbLicenses, join(i.dir, "LICENSES/checkbooks-LICENSES.md"));
  copyFileSync(join(i.root, "scripts/export/CHANGES.md"), join(i.dir, "CHANGES.md"));
  writeFileSync(join(i.dir, "CITATION.cff"), citation(i));
  const files = new Map<string, { bytes: number; sha256: string }>();
  for (const f of dataFiles) {
    const p = join(i.dir, f);
    files.set(f, { bytes: statSync(p).size, sha256: await sha256(p) });
  }
  writeFileSync(
    join(i.dir, "datapackage.json"),
    `${JSON.stringify(datapackage(i, files), null, 2)}\n`,
  );
  const sizes = new Map([...files].map(([k, v]) => [k, v.bytes]));
  writeFileSync(join(i.dir, "README.md"), datasheet(i, sizes));
  const docs = [
    "README.md",
    "datapackage.json",
    "CHANGES.md",
    "CITATION.cff",
    "LICENSES/DATA-LICENSE.md",
    "LICENSES/checkbooks-LICENSES.md",
  ];
  for (const f of docs) {
    const p = join(i.dir, f);
    files.set(f, { bytes: statSync(p).size, sha256: await sha256(p) });
  }
  const counts = new Map(i.counts.map((c) => [c.name, c]));
  const manifest = {
    name: i.variant === "full" ? i.name : `${i.name}-commercial-safe`,
    variant: i.variant,
    built: i.date,
    commit: i.commit,
    commit_date: i.commitDate,
    places: i.places ?? "all",
    generator: "npm run export (scripts/export/cli.ts)",
    facts: i.facts,
    withheld: {
      why: "NoDerivatives license (CC BY-NC-ND): sharing its figures rearranged into tables isn't allowed, so neither bundle holds them; get them from the publisher.",
      rows: Object.fromEntries(
        i.counts.filter((c) => c.withheld > 0).map((c) => [c.name, c.withheld]),
      ),
      sources: i.withheldSources.map((r) => ({
        source_id: r.source_id,
        kind: r.kind,
        title: r.title,
        url: r.url,
        page: r.page ?? null,
      })),
    },
    tables: i.tables.map((t) => {
      const c = counts.get(t.name);
      const classes = Object.fromEntries(
        Object.entries(c?.classes ?? {}).filter(
          ([k]) => i.variant === "full" || !isOneOf(NON_COMMERCIAL, k),
        ),
      );
      return {
        name: t.name,
        rows: c === undefined ? 0 : i.variant === "full" ? c.rows : c.safeRows,
        rows_by_license_class: classes,
      };
    }),
    files: [...docs, ...dataFiles].map((f) => ({ path: f, ...files.get(f) })),
  };
  writeFileSync(join(i.dir, "manifest.json"), `${JSON.stringify(manifest, null, 2)}\n`);
  return ["README.md", "manifest.json", ...docs.slice(1), ...dataFiles];
}
