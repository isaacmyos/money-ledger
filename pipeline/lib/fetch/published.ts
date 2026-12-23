// When a reader downloads a portal's metadata document (a Socrata view, an ArcGIS layer or item
// description, a CKAN package or resource), the client records the portal's date for the dataset
// on every manifest entry of that dataset: the queries the reader made before it and after it in
// the same run (entry.published). Nothing is fetched for this; a cached answer changes nothing,
// so a rebuild from the cache leaves the manifest as it was (docs/source-dates.md).
import { z } from "zod";
import type { Manifest, RawFileEntry } from "../manifest.ts";
import {
  metadataUrl,
  portalKeyOf,
  portalKeyString,
  readPortalDate,
  type PortalKey,
} from "../source-dates.ts";
import { parseJsonText } from "../../../shared/read-json.ts";

type Published = NonNullable<RawFileEntry["published"]>;

/** Portal dates learned in this run, by manifest and dataset. */
const learned = new WeakMap<Manifest, Map<string, Published>>();

/** Whether `url` is a dataset's metadata document rather than a query of its rows. */
function isMetadataUrl(url: string, k: PortalKey): boolean {
  const u = new URL(url);
  switch (k.kind) {
    case "socrata":
      return /^\/api\/views\/(metadata\/v1\/)?[a-z0-9]{4}-[a-z0-9]{4}(\.json)?$/.test(u.pathname);
    case "arcgis-layer":
      return url.split("?")[0] === k.url && /^p?json$/.test(u.searchParams.get("f") ?? "");
    case "arcgis-item":
      return url === metadataUrl(k);
    case "ckan-resource":
    case "ckan-package":
      return /\/api\/3\/action\/(package_show|resource_show)$/.test(u.pathname);
  }
}

const ckanPackage = z.looseObject({
  success: z.literal(true),
  result: z.looseObject({
    name: z.string(),
    resources: z.array(
      z.looseObject({ id: z.string(), last_modified: z.string().nullable().optional() }),
    ),
  }),
});

/** The portal dates a metadata document gives, by dataset: a CKAN package gives its resources'. */
function datesIn(url: string, k: PortalKey, bytes: Buffer, today: string): Map<string, Published> {
  const out = new Map<string, Published>();
  let json: unknown;
  try {
    json = parseJsonText(bytes.toString("utf8"), url);
  } catch {
    return out; // not JSON: the reader that asked for it will say so
  }
  const d = readPortalDate(k, json);
  if (d?.date != null && d.field !== null)
    out.set(portalKeyString(k), {
      date: d.date,
      field: d.field,
      from: url,
      ...(d.page === null ? {} : { page: d.page }),
      checked: today,
    });
  const pkg = k.kind === "ckan-package" ? ckanPackage.safeParse(json) : null;
  if (pkg?.success === true && k.kind === "ckan-package")
    for (const r of pkg.data.result.resources) {
      const date = r.last_modified?.slice(0, 10);
      if (date === undefined || !/^\d{4}-\d{2}-\d{2}$/.test(date)) continue;
      out.set(portalKeyString({ kind: "ckan-resource", host: k.host, id: r.id }), {
        date,
        field: "last_modified",
        from: url,
        page: `https://${k.host}/dataset/${pkg.data.result.name}`,
        checked: today,
      });
    }
  return out;
}

/**
 * After a download: if it was a metadata document, record its date on its dataset's entries;
 * if it was a query of a dataset whose date this run learned, record that date on it.
 */
export function notePublished(
  manifest: Manifest,
  entry: RawFileEntry,
  bytes: () => Buffer,
  today: string,
): void {
  const k = portalKeyOf(entry.url);
  if (k === null) return;
  let known = learned.get(manifest);
  if (known === undefined) {
    known = new Map();
    learned.set(manifest, known);
  }
  if (!isMetadataUrl(entry.url, k)) {
    const p = known.get(portalKeyString(k));
    if (p !== undefined) entry.published = p;
    return;
  }
  const found = datesIn(entry.url, k, bytes(), today);
  if (found.size === 0) return;
  for (const [key, p] of found) known.set(key, p);
  for (const e of manifest.entries) {
    const ek = portalKeyOf(e.url);
    const p = ek === null ? undefined : found.get(portalKeyString(ek));
    if (p !== undefined) e.published = p;
  }
}
