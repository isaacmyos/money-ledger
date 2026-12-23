// The two reference tables: sources (every receipt a row can cite, and every raw download the
// pipelines recorded) and places (every place a row names).
import { LICENSE_CLASSES, PLACE_KINDS, int, text, type Row, type TableDef } from "../columns.ts";
import { placeUrl, type Context } from "../context.ts";

export const SOURCES: TableDef = {
  name: "sources",
  title: "Sources",
  description:
    "Every receipt a fact row can cite (kind receipt), every file the project compiles itself (kind compiled: gap notes, crosswalks, the inventory, transparency evidence) and every raw download a pipeline recorded in its manifest (kind raw_file). A fact row's source_id is one of these.",
  method: "docs/ARCHITECTURE.md",
  reference: true,
  extra: [
    { ...text("source_id", "The receipt's id."), required: true },
    {
      ...text("kind", "receipt, compiled or raw_file."),
      required: true,
      values: ["receipt", "compiled", "raw_file"],
    },
    {
      ...text("publisher", "Who publishes it (for a raw file: the pipeline that downloaded it)."),
      required: true,
    },
    { ...text("title", "The table, file or query the figures were read from."), required: true },
    { ...text("url", "The exact file or API address that was read."), required: true },
    text(
      "page",
      "The publisher's own page for the dataset, document or report, for a reader (null where there is none, and page_why says why; null in a receipt not yet stamped).",
    ),
    text("page_why", "Why there is no page, where there is none."),
    {
      name: "covers_year",
      type: "INTEGER",
      description: "The year the source covers, as the receipt says.",
    },
    { name: "retrieved", type: "DATE", description: "The day the project downloaded or read it." },
    {
      name: "source_updated",
      type: "VARCHAR",
      description:
        "When the publisher last updated the data, as precisely as it states it (YYYY-MM-DD, YYYY-MM or YYYY): from the portal's own metadata, the server's Last-Modified header, a date printed in the document or a stated release date (source_updated_basis says which). Null when the publisher states none (basis not-stated) or the receipt isn't stamped yet. Not the day we read it: that is retrieved.",
    },
    text("source_updated_basis", "Where source_updated comes from, or not-stated."),
    text(
      "source_updated_detail",
      "Which field, header or printed line the date comes from, or where we looked when the publisher states none.",
    ),
    {
      name: "source_updated_checked",
      type: "DATE",
      description: "When we read the publisher's metadata or header, if not on the day retrieved.",
    },
    text("sha256", "SHA-256 of the file as downloaded, where one was kept."),
    int("bytes", "Size of the raw file, for raw downloads."),
    { ...text("terms", "The source's reuse terms, as the receipt records them."), required: true },
    {
      ...text(
        "license",
        "The terms in short: the license name, or the kind of terms when there is no license.",
      ),
      required: true,
    },
    {
      ...text("license_class", "The license in one word (see the fact tables' license_class)."),
      required: true,
      values: LICENSE_CLASSES,
    },
    {
      ...text("receipts_file", "The file in data/sources/ or data/raw-manifests/ that holds it."),
      required: true,
    },
  ],
};

export const PLACES: TableDef = {
  name: "places",
  title: "Places",
  description:
    "Every place a fact row names: the federal government, the states and the District of Columbia, the cities, every local government in the local-units table, and the territories and other rows of USAspending's national file.",
  method: "docs/ARCHITECTURE.md",
  reference: true,
  extra: [
    { ...text("place_id", "As in the fact tables."), required: true },
    { ...text("place_name", "The place's name."), required: true },
    { ...text("place_kind", "As in the fact tables."), required: true, values: PLACE_KINDS },
    text("state_id", "The state's FIPS code, for a city or local unit."),
    text("slug", "The place's address on the site."),
    text("url", "The place's page on the site."),
    {
      name: "fiscal_year_start_month",
      type: "INTEGER",
      description: "The month the place's fiscal year starts, where known (1 to 12).",
    },
    text(
      "local_type",
      "Local units: county, municipality, township, special_district or school_district.",
    ),
    text("county", "Local units: the county area Census files the government under."),
  ],
};

export function* sourceRows(ctx: Context): Generator<Row> {
  const ids = [...ctx.sources.keys()].sort();
  for (const id of ids) {
    const s = ctx.sources.get(id);
    if (s !== undefined) yield { ...s };
  }
}

export function* placeRows(ctx: Context): Generator<Row> {
  const kinds = new Map(PLACE_KINDS.map((k, i) => [k, i]));
  const all = [...ctx.places.values()].sort(
    (a, b) =>
      (kinds.get(a.kind) ?? 0) - (kinds.get(b.kind) ?? 0) ||
      (a.id < b.id ? -1 : a.id > b.id ? 1 : 0),
  );
  for (const p of all)
    yield {
      place_id: p.id,
      place_name: p.name,
      place_kind: p.kind,
      state_id: p.stateId,
      slug: p.slug,
      url: placeUrl(p),
      fiscal_year_start_month: p.fyStart,
      local_type: p.type ?? null,
      county: p.county ?? null,
    };
}
