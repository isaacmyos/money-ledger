# Money Ledger

A nonpartisan site showing how the federal government, every US state and the big cities raise and spend public money, with a source receipt for every number. See [docs/PROJECT.md](docs/PROJECT.md) for what we are building and why, and [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for how the code is organized.

## Quick start

Requires Node 22.

```sh
npm ci            # install
npm run build     # build the static site into dist/
npm test          # unit tests
npm run check     # types, lint, format check
npm run e2e       # Playwright smoke and accessibility tests (uses /usr/bin/google-chrome locally)
```

## Refreshing data

```sh
npm run pipeline:census
npm run pipeline:federal
```

Pipelines write validated JSON to `data/`. The build reads only data that passes `schema/validate.ts`.

## License

MIT. See [LICENSE](LICENSE).
