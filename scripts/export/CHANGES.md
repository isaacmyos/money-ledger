# Changes to the bulk data

Each release of the bulk export (`npm run export`, docs/export.md) adds a section here, newest first: what was added, refreshed, corrected or removed since the release before, by table. The release script (`scripts/export/release.sh`) uses the newest section as the release's notes.

## December 23, 2026: first release

- First release: every dataset the site publishes, as one table each (Parquet and gzipped CSV), `etd.duckdb`, `facts.jsonl`, the datasheet and `datapackage.json`, in a full bundle and a commercial-safe bundle.
