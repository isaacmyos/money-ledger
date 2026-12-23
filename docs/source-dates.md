# Source pages and publishers' dates

Every receipt in `data/sources/` says three things about where a figure came from, beside what it already said (the publisher, the table, the address we read, the year it covers, the day we retrieved it, its sha256 and its reuse terms):

- **`page`**: the publisher's own page for the dataset, document or report, for a reader to open: a Socrata, ArcGIS or CKAN dataset page, a budget office's page listing the book, a report's landing page. `url` stays the file or API address we downloaded. Where the address we read is itself such a page, the two are the same. Where we found no page, `page` is null and **`pageWhy`** says so.
- **`sourceUpdated`**: when the publisher last updated it, `{ date, basis, detail?, checked? }`. The date is as precise as the source gives it (a day, a month or a year). `checked` is the day we read the portal's metadata or the server's header, when that was not the day we retrieved the data.

`retrieved` is still the day we read the data. The two dates are different facts: a portal can update a dataset the day after we read it, and a budget book printed in January can be downloaded in December.

## How the date is known (`basis`)

| Basis | What it is | Words on the site |
| --- | --- | --- |
| `portal-metadata` | The portal's own record: Socrata `rowsUpdatedAt`; ArcGIS `editingInfo.dataLastEditDate` (or `lastEditDate`), or an item's `modified`; CKAN `last_modified` of the resource (or the package's `metadata_modified`); Treasury Fiscal Data's `last_updated` for the table; USAspending's `/api/v2/awards/last_updated/` | data portal's record |
| `release` | The publisher's stated release date | publisher's release date |
| `document-date` | A date printed in the document: after "Released", "Published", "Issued", "Revised", "Updated" and the like on its first three pages, or a date alone on a line of its title page; `detail` quotes it and names the page | date printed in the document |
| `http-last-modified` | The `Last-Modified` header of the file on the publisher's server | file date on the publisher's server |
| `not-stated` | None of these was found; `detail` says where we looked | not stated by the publisher |

When several apply, a receipt keeps the most authoritative: portal metadata, then a stated release, then a printed date, then Last-Modified (`bestUpdated` in `pipeline/lib/source-dates.ts`). Of two of the same kind, the one checked last; of a receipt that sums several files, the newest. Nothing is guessed: no date from a file name, a URL, a fiscal year or a PDF's internal metadata.

## Where the dates come from

- **Every download.** The fetch client (`pipeline/lib/fetch/`) records each answer's `Last-Modified` (as `lastModified`, an ISO date and time) and `ETag` in the raw-file manifest.
- **Every receipt written.** Each pipeline builds its receipts as before and writes them through `stampReceipts` (`pipeline/lib/receipt-stamp.ts`), which fills in `page` and `sourceUpdated` from the manifests (a portal date in an entry's `published`, or its `lastModified`), from the receipt as last written (its page, and its date while its file's sha256 is unchanged, or while it is a portal's date), and from the place's inventory (`data/inventory/`, the page listing a file). With none of these, the date is `not-stated`.
- **`npm run refresh -- dates [<dataset>...]`** (`pipeline/refresh/dates.ts`) checks again without downloading any data: one metadata request per portal dataset (grouped, so 4,041 receipts need a few hundred requests), Fiscal Data's and USAspending's metadata endpoints, a HEAD request for each other file (at most 12 per receipt), and the printed date of each PDF in `data/raw/`. Every request goes through the fetch client: robots.txt first (a Crawl-delay is kept), the honest User-Agent, a pause between requests to one host, a 403 or 429 stops requests to that host for the run. Answers are cached under `data/raw/source-dates/`. It asks again by default; `--cache` reuses what it cached and `--offline` asks for nothing. It prints counts by basis for each dataset and the receipts whose publisher updated them after we retrieved them, and rewrites `data/sources/` only where something changed.

## "Source updated since we retrieved"

A receipt whose publisher's own system (portal metadata, or Last-Modified) dates an update on a later day than our retrieval may have newer data than we read (`updatedSinceRetrieved` in `shared/source-updated.ts`, the one rule every reader of it uses). That is the signal for a re-up:

- `npm run refresh -- status` lists them under each dataset;
- the change summary of a refresh counts them among the receipts;
- the site says "after we retrieved it" beside the publisher's date.

A printed date or a release date never triggers it: a book's printed date is about the book, not about a newer edition.

## On the site

Every receipt popover shows "Updated by publisher: December 20, 2026 (data portal's record)", "Retrieved: December 12, 2026", and links "View source page" and "File" (one link when they are the same). Each place's Sources tab lists every source behind its pages, sortable by the publisher's date, by our retrieval or by name, with both links.

## For the bulk export

The export's `sources` table should carry `page`, `page_why`, `source_updated` (the date as given: a day, a month or a year, never padded to a day), `source_updated_basis`, `source_updated_detail`, `source_updated_checked` and `retrieved`, and its cited views `source_page` and `source_updated`. `page` is null where `pageWhy` says why, so a reader of receipts must accept a null page.
