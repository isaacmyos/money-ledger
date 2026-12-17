// A capital dataset on an ArcGIS feature layer: its lines summed by agency and project on the
// publisher's server (a statistics query), and the server's own sum over the same rows, which the
// lines must equal to the cent. The amount's definition is quoted from the layer's item page (its
// data dictionary), and the run stops if the quote is no longer there. The as-of date is the
// layer's own date of its last data edit.
import { z } from "zod";
import type { CapitalDataset } from "../../../schema/capital.ts";
import type { Source } from "../../../schema/types.ts";
import { checkJson, parseJsonText } from "../../../shared/read-json.ts";
import { checkTotal, periodOf, type CapitalLine } from "./aggregate.ts";
import { fetchPlaceFile, type PlaceContext } from "../../lib/place-layer.ts";
import { sourceOf } from "../../lib/receipts.ts";
import { toCents } from "../../lib/money.ts";
import { type Fetched } from "../../lib/fetch/index.ts";
import { scalarText } from "../../../shared/must.ts";

export interface ArcgisCapital {
  folder: string;
  /** The layer's REST address, ending in /FeatureServer/<n>. */
  layer: string;
  /** The layer's ArcGIS Online item, whose description holds the data dictionary. */
  item: string;
  agency: string;
  name: string;
  amount: string;
  where: string;
  /** Quotes that must be in the item's description, spaces aside (the amount's definition). */
  quotes: readonly string[];
  /** Counts of the rows left out, each a `where` of its own, said in the notes. */
  leftOut: readonly { where: string; words: (n: number) => string }[];
  period: (asOf: string) => { year: number; label: string; planned: boolean };
  words: Omit<
    CapitalDataset,
    "periods" | "asOf" | "sourceIds" | "checks" | "notes" | "secondLabel" | "secondDefinition"
  > & { notes: string[]; terms: string; publisherShort: string };
}

const layerShape = z.object({
  editingInfo: z.object({ dataLastEditDate: z.number().int().positive() }),
});
const itemShape = z.object({ title: z.string(), description: z.string() });
const statsShape = z.object({
  exceededTransferLimit: z.boolean().optional(),
  features: z.array(z.object({ attributes: z.record(z.string(), z.unknown()) })),
});
const countShape = z.object({ count: z.number().int().nonnegative() });

const stats = (amount: string) =>
  JSON.stringify([
    { statisticType: "sum", onStatisticField: amount, outStatisticFieldName: "amount" },
    { statisticType: "count", onStatisticField: "OBJECTID", outStatisticFieldName: "rows" },
  ]);

const plain = (html: string): string =>
  html
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ");

export async function arcgisCapital(
  ctx: PlaceContext,
  s: ArcgisCapital,
): Promise<{ dataset: CapitalDataset; sources: Source[] }> {
  const json = <T>(f: Fetched, shape: z.ZodType<T>, url: string): T =>
    checkJson(parseJsonText(f.bytes.toString("utf8"), url), shape, url);
  const layerUrl = `${s.layer}?f=json`;
  const layer = json(
    await fetchPlaceFile(
      ctx,
      s.folder,
      "layer.json",
      layerUrl,
      `${s.words.name}: the layer's fields and last edit`,
    ),
    layerShape,
    layerUrl,
  );
  const asOf = new Date(layer.editingInfo.dataLastEditDate).toISOString().slice(0, 10);
  const itemUrl = `https://www.arcgis.com/sharing/rest/content/items/${s.item}?f=json`;
  const item = json(
    await fetchPlaceFile(
      ctx,
      s.folder,
      "item.json",
      itemUrl,
      `${s.words.name}: the item page and its data dictionary`,
    ),
    itemShape,
    itemUrl,
  );
  const described = plain(item.description);
  for (const q of s.quotes)
    if (!described.includes(q))
      throw new Error(`${s.words.name}: not in the item's description: "${q}"`);

  const query = (params: Record<string, string>) =>
    `${s.layer}/query?${new URLSearchParams({ ...params, f: "json" }).toString()}`;
  const group = [s.agency, s.name].join(",");
  const linesUrl = query({
    where: s.where,
    outStatistics: stats(s.amount),
    groupByFieldsForStatistics: group,
    orderByFields: group,
  });
  const linesFile = await fetchPlaceFile(
    ctx,
    s.folder,
    "lines.json",
    linesUrl,
    `${s.words.name}: sums by ${s.agency} and ${s.name}`,
  );
  const lines = json(linesFile, statsShape, linesUrl);
  if (lines.exceededTransferLimit === true) throw new Error(`${linesUrl}: the answer was cut off`);
  const totalUrl = query({ where: s.where, outStatistics: stats(s.amount) });
  const total = json(
    await fetchPlaceFile(
      ctx,
      s.folder,
      "total.json",
      totalUrl,
      `${s.words.name}: the sum over the same rows`,
    ),
    statsShape,
    totalUrl,
  );
  const t = total.features[0]?.attributes;
  if (t === undefined || total.features.length !== 1) throw new Error(`${totalUrl}: not one total`);

  const text = (v: unknown): string =>
    v === null || v === undefined ? "" : scalarText(v, "a field");
  const ls: CapitalLine[] = lines.features.map(({ attributes: a }) => ({
    agency: text(a[s.agency]),
    code: null,
    name: text(a[s.name]),
    cents: toCents(a.amount),
    second: null,
  }));
  const rows = lines.features.reduce((n, f) => n + Number(f.attributes.rows), 0);
  if (rows !== Number(t.rows))
    throw new Error(`${s.words.name}: ${rows} rows in the lines, ${String(t.rows)} in the total`);
  checkTotal(s.words.name, ls, toCents(t.amount));
  const p = periodOf(s.period(asOf), ls, false);

  const leftOut: string[] = [];
  for (const [k, l] of s.leftOut.entries()) {
    const url = query({ where: l.where, returnCountOnly: "true" });
    const n = json(
      await fetchPlaceFile(
        ctx,
        s.folder,
        `left-out-${k + 1}.json`,
        url,
        `${s.words.name}: rows left out (${k + 1})`,
      ),
      countShape,
      url,
    );
    leftOut.push(l.words(n.count));
  }
  const { terms, publisherShort, notes, ...words } = s.words;
  const id = `capital-${s.folder}-${s.item}`;
  const dataset: CapitalDataset = {
    ...words,
    secondLabel: null,
    secondDefinition: null,
    asOf,
    periods: [p],
    // The lines equal the server's sum to the cent (above); in whole dollars each project is
    // rounded once, so the file's total may differ from the server's by half a dollar a project.
    checks: [
      {
        what: `${p.label}: the lines against the layer's own sum`,
        printed: Math.round(toCents(t.amount) / 100),
        extracted: p.total,
        tolerance: p.count,
        differs: null,
      },
    ],
    sourceIds: [id],
    notes: [...notes, ...leftOut],
  };
  const sources = [
    sourceOf(
      id,
      {
        publisher: publisherShort,
        dataset: `${item.title} (ArcGIS layer ${s.layer.replace(/^https:\/\//, "")}, data last edited ${asOf}): summed on the publisher's server, ${s.amount} by ${s.agency} and ${s.name} where ${s.where}`,
        url: linesUrl,
        coversYear: p.year,
        terms,
      },
      linesFile.entry,
    ),
  ];
  return { dataset, sources };
}
