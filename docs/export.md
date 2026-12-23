# Bulk data export

`npm run export` aggregates everything the site publishes into one versioned, downloadable bundle for research and AI projects: a tidy table per dataset (Parquet and gzipped CSV), one DuckDB file with every table, plain-English facts with citations, a datasheet and a Frictionless data package. It is built from the committed `data/` folder only, never from `data/raw/`, and published as a GitHub release (`data-<date>`) by the lead.

The bundle's own datasheet (its `README.md`, written by `scripts/export/docs.ts`) is the reader's documentation: what every table holds, the licenses and the misuse rules. This page is for maintainers: how it is built, checked, refreshed and released.

## Running it

```bash
flock /tmp/ml-heavy.lock npm run export                    # everything, into export/ (gitignored)
npm run export -- --places 27,0446000 --no-zip           # a quick run: these places and the national files
```

| Flag | Default | What it does |
| --- | --- | --- |
| `--out <dir>` | `export` | Where the bundles go. |
| `--date <YYYY-MM-DD>` | the commit's date | The bundle's version and the date in its name and zip timestamps. |
| `--commit <rev>` | `HEAD` | The commit whose `data/` is read (through `git archive`, so uncommitted files never get in). |
| `--data <dir>` | none | Read `<dir>/data` as it is on disk instead (the tests use the working tree). |
| `--places <ids>` | every place | Only files named for these place ids, plus every national file. The datasheet then says "not a full release". |
| `--no-zip` | zips made | Skip the two zips. |

It writes, under `--out`:

- `etd-<date>-<shortsha>/`: the full bundle;
- `etd-<date>-<shortsha>-commercial-safe/`: the same without the rows whose source carries a NonCommercial license (City of Mesa and City of Charlotte, CC BY-NC-SA) and the files derived from them;
- `etd-<date>-<shortsha>.zip` and `etd-<date>-<shortsha>-commercial-safe.zip`.

The full run takes about 8 minutes on the 4-core, 7 GB development machine, with about 0.5 GB of memory: about 3.5 minutes to read `data/` and write the CSV files (the local-units table alone, 15 million rows, takes 2 of them), about 1.7 minutes for the full bundle's Parquet files and `etd.duckdb` and 1 minute for the commercial-safe bundle's (it copies every table it has whole), then the zips. For the commit of December 21, 2026 the full zip is 535 MB and the commercial-safe zip 533 MB, each about 0.9 GB unzipped; GitHub's limit for a release asset is 2 GB, and the release script refuses a larger zip.

## How it is built

`scripts/export/`:

| File | Does |
| --- | --- |
| `cli.ts` | The command: reads the commit's `data/`, runs each table's extractor, writes the CSV files, then Parquet, `etd.duckdb`, the documentation and the zips. |
| `columns.ts` | The column definitions every output is generated from: the core columns every fact table shares, the status, missing, unit and license vocabularies. |
| `tables/*.ts` | One extractor per table: reads its dataset's files through `schema/`'s validators and yields one row per fact; `fact()` gives a headline row its sentence. `tables/index.ts` lists them in bundle order. |
| `context.ts` | What the extractors share: the receipts (`data/sources/`, `data/raw-manifests/`), the place directory, each receipt's license, and receipts for the project's own compiled files (gap notes, crosswalks, inventory, transparency evidence). |
| `emit.ts` | Builds a row's core columns and checks them (a dollar figure in whole dollars, a null value with its reason, a known source). |
| `license.ts` | A receipt's license from its `terms`, and the files DATA-LICENSE.md names (and the files derived from them), which carry their source's license; the stricter one wins. |
| `facts.ts` | facts.jsonl's sentences, in the site's own words (`site/ui/format.ts`, `site/pages/names.ts`, `site/pages/labels.ts`). |
| `csv.ts`, `duck.ts`, `zip.ts` | Gzipped CSV (each row checked against its columns), Parquet and `etd.duckdb` through DuckDB, and a streaming zip. |
| `docs.ts` | The datasheet (with the misuse rules), `datapackage.json`, `CITATION.cff`, the license notes and `manifest.json`. |
| `CHANGES.md` | What each release changed; the release's notes. |
| `release.sh` | Builds and publishes a release (below). |

The export is not a dataset in `pipeline/layers.ts`: it writes nothing under `data/`, and the registry's tests require every output to be a validated file there. It reads every layer's committed outputs, so it runs after a refresh is merged, not as part of one.

### Rules it keeps

- **One row per fact,** with the same core columns in every fact table (`columns.ts`, `CORE`): place, scope, measure, year and period, value and unit, `amount_usd` for dollars, `missing` for a null value's reason, `status` (final, so_far, in_progress, planned, forecast), the receipt (`source_id`, `source_ids`), the license (`license`, `license_class`) and the file it came from (`data_file`).
- **Missing is never zero.** A null value has its reason; a row may not have both a value and a reason (checked as rows are written).
- **Every source resolves.** A row names a receipt in `data/sources/`, or a compiled receipt the export writes for a file the project keeps itself (kind `compiled`, its URL the file at the commit, its sha256 the file's).
- **Licenses travel with rows.** A row carries its receipt's license, or its file's when DATA-LICENSE.md names the file (or the files it is built from: an agency crosswalk row carries its layers'), whichever is stricter. NoDerivatives rows are left out of both bundles (`WITHHELD`).
- **Privacy is the site's.** Payroll is groups of 3 or more people; an "Other" remainder under 3 keeps its count and loses its wages. Payees, recipients and vendors are the organizations the site names; payments to people are one unnamed line. The inventory's working notes and the transparency scores (unpublished) are left out.
- **Deterministic.** The same commit gives the same bytes: rows in file order, DuckDB on one thread, gzip without timestamps, zip entries in a fixed order with the bundle's date, and DuckDB's random file identifier replaced by one derived from the commit (`duck.ts`, `fixIdentifier`). The only input that changes the bytes, besides the data, is `--date`.

### Adding a dataset

Add an extractor in `scripts/export/tables/` (a `TableDef` with its own columns after the core ones, a `rows()` generator, and `fact()` for headline sentences if it has any), list it in `tables/index.ts`, and add its row checks to `tests/export/export.test.ts`. A file with its own license goes in `license.ts`'s `FILE_LICENSES`, with the files derived from it.

## Checks

`tests/export/export.test.ts` (in `npm test`) builds the export twice for a few places chosen for their licenses and datasets (Vermont, Mesa, Oklahoma, Charlotte, Boston, Ohio, the District of Columbia) and every national file, and checks:

- each Parquet and CSV file, `datapackage.json` and `etd.duckdb`'s comments against the column definitions; the manifest's sizes and hashes;
- rows against the committed files (a census record's fields and totals, the payee ledger's payee-years and yearly totals, checkbook totals and agencies, every local unit row and Census's published totals, every budget line, payroll headcounts and wages), and that no row has a zero for a missing figure;
- every `source_id` and `source_ids` entry, and every fact's source, in the sources table;
- the licensed files' licenses on their rows, and that that no NoDerivatives row is in either bundle, and that the commercial-safe bundle is exactly the full bundle without NonCommercial rows (tables and facts);
- the payroll groups-of-3 rule, and that no payee, recipient or vendor name reads as a person's (the checkbook pipeline's own detector, `pipeline/checkbooks/lib/person.ts`, with the same exception for reviewed governments as `tests/checkbooks/ledger.test.ts`);
- that the second build is the same bytes, the zips open with standard tools and stay under 2 GB, and the datasheet has the misuse rules and the two source dates.

It takes about 2 minutes. CI's `build` job also runs `npm run export -- --places 27,0446000 --no-zip` after the site build, as a smoke test that the command works on a clean checkout; the full run is too long for CI.

## Refreshing and releasing

After a data refresh is merged into `main` ([REFRESH.md](REFRESH.md)):

1. Add a section to `scripts/export/CHANGES.md` for the release's date (replace "Unreleased"): what was added, refreshed, corrected or removed, by table.
2. Commit it, run `npm run verify`, and push.
3. `npm run export:release` (or `bash scripts/export/release.sh <date>`). It refuses an unclean tree, a commit not on origin, an existing tag or a zip of 2 GB or more; builds the export at HEAD with today's date; and creates the release `data-<date>` on `isaacmyos/money-ledger` at that commit with both zips, both manifests and the datasheet as assets, and the newest CHANGES.md section as its notes. It needs `gh` signed in with permission to create releases. Without that locally, run the **Publish bulk data** workflow instead (Actions tab → Publish bulk data → Run workflow, on main): it runs the same script on GitHub with the repository's own token (`.github/workflows/release-data.yml`).
4. The Data downloads page links to the latest release once `PUBLISH_BULK_DATA` in `site/pages/info.ts` is `true` (it is `false` until the first release exists).

## Decisions

- The compiled dataset is CC BY 4.0 (DATA-LICENSE.md, the owner's decision); rows keep their sources' licenses.
- Releases are hosted on GitHub Releases of this repository.
- The full bundle includes NonCommercial and ShareAlike rows (Mesa, Charlotte, Vermont), tagged per row: they stay under their own licenses inside the CC BY 4.0 compilation. The commercial-safe bundle leaves out the NonCommercial ones.
- Sources under a NoDerivatives license (Oklahoma's budget books, CC BY-NC-ND) are in neither bundle, nor are the agency crosswalk's rows that name agencies from them: that license doesn't allow sharing the figures rearranged into tables. The datasheet's "Not in the bundle" and the manifest's `withheld` list them, with the publisher's links (the lead's decision, December 2026). Rows under public-record or terms-of-use terms are in both: those carry no license grant, and the datasheet says so.
