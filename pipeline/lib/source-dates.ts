// When a publisher last updated what a receipt points to, and the publisher's own page for it
// (schema/types.ts SourceUpdated and Source.page). This file is pure: it names the open-data
// portal dataset behind a URL, the metadata document that says when it changed, and how to read
// that document; it ranks the kinds of evidence. The network side is pipeline/refresh/dates.ts
// (one metadata request per dataset, a HEAD request per file) and the fetch client's manifest
// entries (Last-Modified and ETag, recorded with every download).
import { z } from "zod";
import type { SourceUpdated, SourceUpdatedBasis } from "../../schema/types.ts";
import type { RawFileEntry } from "./manifest.ts";

/** An open-data portal's dataset, layer or item: one metadata document says when it changed. */
export type PortalKey =
  | { kind: "socrata"; host: string; id: string }
  | { kind: "arcgis-layer"; url: string }
  | { kind: "arcgis-item"; id: string }
  | { kind: "ckan-resource"; host: string; id: string }
  | { kind: "ckan-package"; host: string; id: string };

/** One string per dataset, for grouping receipts. */
export function portalKeyString(k: PortalKey): string {
  switch (k.kind) {
    case "socrata":
    case "ckan-resource":
    case "ckan-package":
      return `${k.kind}:${k.host}/${k.id}`;
    case "arcgis-layer":
      return `${k.kind}:${k.url}`;
    case "arcgis-item":
      return `${k.kind}:${k.id}`;
  }
}

const FOUR_BY_FOUR = "[a-z0-9]{4}-[a-z0-9]{4}";
const UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
const SOCRATA_PATH = new RegExp(
  `^/(?:resource|api/views|api/id|d|api/views/metadata/v1)/(${FOUR_BY_FOUR})(?:[./?]|$)|^/(?:[^/]+/){2}(${FOUR_BY_FOUR})(?:/|$)`,
);
const ARCGIS_LAYER = /^(https:\/\/[^?#]+?\/(?:FeatureServer|MapServer)\/\d+)(?:[/?#]|$)/i;
const ARCGIS_ITEM = /\/(?:content\/items|items|datasets)\/([0-9a-f]{32})(?:[_/?#]|$)/;

/**
 * The portal dataset `url` reads, when it is one we know how to ask about: a Socrata query, view
 * or permalink; an ArcGIS layer, item or Hub dataset; a CKAN resource, DataStore query or package.
 */
export function portalKeyOf(url: string): PortalKey | null {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return null;
  }
  if (u.protocol !== "https:") return null;
  const host = u.hostname.toLowerCase();
  const layer = ARCGIS_LAYER.exec(url);
  if (layer?.[1] !== undefined) return { kind: "arcgis-layer", url: layer[1] };
  const item = ARCGIS_ITEM.exec(u.pathname);
  if (item?.[1] !== undefined && host.endsWith("arcgis.com"))
    return { kind: "arcgis-item", id: item[1] };
  if (u.pathname.startsWith("/api/3/action/")) {
    const action = u.pathname.slice("/api/3/action/".length);
    const id = u.searchParams.get("resource_id") ?? u.searchParams.get("id");
    if (action.startsWith("datastore_search_sql")) {
      const from = new RegExp(`FROM\\s+"(${UUID})"`, "i").exec(u.searchParams.get("sql") ?? "");
      return from?.[1] === undefined ? null : { kind: "ckan-resource", host, id: from[1] };
    }
    if (action.startsWith("package_show") && id !== null) return { kind: "ckan-package", host, id };
    if (id !== null && new RegExp(`^${UUID}$`).test(id)) return { kind: "ckan-resource", host, id };
    return null;
  }
  const ckanFile = new RegExp(`/dataset/[^/]+/resource/(${UUID})`).exec(u.pathname);
  if (ckanFile?.[1] !== undefined) return { kind: "ckan-resource", host, id: ckanFile[1] };
  const ckanPackage = /^\/dataset\/([a-z0-9_-]+)\/?$/.exec(u.pathname);
  if (ckanPackage?.[1] !== undefined && !/^[0-9a-f]{32}/.test(ckanPackage[1]))
    return { kind: "ckan-package", host, id: ckanPackage[1] };
  const socrata = SOCRATA_PATH.exec(u.pathname);
  const id = socrata?.[1] ?? socrata?.[2];
  if (id !== undefined) return { kind: "socrata", host, id };
  return null;
}

/**
 * Portal datasets a receipt's words name without a URL: "(data.ct.gov ajdm-rvz7)",
 * "ArcGIS item d9db8b64...". A receipt that sums several files names its dataset this way.
 */
export function portalKeysInWords(words: string): PortalKey[] {
  const keys: PortalKey[] = [];
  const socrata = new RegExp(
    `\\b((?:[a-z0-9-]+\\.)+[a-z]{2,})(?:,? dataset)? (${FOUR_BY_FOUR})\\b`,
    "g",
  );
  for (const m of words.matchAll(socrata))
    if (m[1] !== undefined && m[2] !== undefined && /[0-9]/.test(m[2]) && /[a-z]/.test(m[2]))
      keys.push({ kind: "socrata", host: m[1].toLowerCase(), id: m[2] });
  for (const m of words.matchAll(/\bArcGIS item ([0-9a-f]{32})\b/g))
    if (m[1] !== undefined) keys.push({ kind: "arcgis-item", id: m[1] });
  for (const m of words.matchAll(/https:\/\/[^\s),;"']+/g)) {
    const k = portalKeyOf(m[0]);
    if (k !== null) keys.push(k);
  }
  return keys;
}

/** The document that says when the dataset last changed. */
export function metadataUrl(k: PortalKey): string {
  switch (k.kind) {
    case "socrata":
      return `https://${k.host}/api/views/${k.id}.json`;
    case "arcgis-layer":
      return `${k.url}?f=json`;
    case "arcgis-item":
      return `https://www.arcgis.com/sharing/rest/content/items/${k.id}?f=json`;
    case "ckan-resource":
      return `https://${k.host}/api/3/action/resource_show?id=${k.id}`;
    case "ckan-package":
      return `https://${k.host}/api/3/action/package_show?id=${k.id}`;
  }
}

/** What a portal's metadata says: when the data last changed, by which field, and its page. */
export interface PortalDate {
  /** ISO date (UTC) of the change; null when the metadata has no such field. */
  date: string | null;
  /** The metadata field read: "rowsUpdatedAt", "editingInfo.dataLastEditDate", "last_modified". */
  field: string | null;
  /** The dataset's page for readers, when the metadata gives or implies one. */
  page: string | null;
  /** The portal's name for the dataset, as its metadata gives it. */
  name: string | null;
  /** An ArcGIS layer's item, whose page is the human one. */
  itemId?: string;
}

const isoOfEpoch = (value: number, unit: "s" | "ms"): string =>
  new Date(unit === "s" ? value * 1000 : value).toISOString().slice(0, 10);

const socrataView = z.looseObject({
  id: z.string(),
  name: z.string().optional(),
  rowsUpdatedAt: z.number().optional(),
  dataUpdatedAt: z.union([z.number(), z.string()]).optional(),
});
const arcgisLayerMeta = z.looseObject({
  name: z.string().optional(),
  serviceItemId: z.string().optional(),
  editingInfo: z
    .looseObject({ dataLastEditDate: z.number().optional(), lastEditDate: z.number().optional() })
    .optional(),
});
const arcgisItemMeta = z.looseObject({
  id: z.string().optional(),
  title: z.string().optional(),
  modified: z.number().optional(),
});
const ckanAnswer = z.looseObject({ success: z.boolean(), result: z.unknown().optional() });
const ckanResource = z.looseObject({
  name: z.string().nullable().optional(),
  package_id: z.string().optional(),
  last_modified: z.string().nullable().optional(),
  metadata_modified: z.string().nullable().optional(),
});
const ckanPackage = z.looseObject({
  name: z.string(),
  title: z.string().optional(),
  metadata_modified: z.string().nullable().optional(),
  resources: z.array(ckanResource).optional(),
});

const isoDay = (s: string | null | undefined): string | null =>
  s !== null && s !== undefined && /^\d{4}-\d{2}-\d{2}/.test(s) ? s.slice(0, 10) : null;

/** An ArcGIS error answer: HTTP 200 with an `error` member. */
const hasError = (json: unknown): boolean =>
  typeof json === "object" && json !== null && "error" in json;

/** ArcGIS Online's page for an item. */
export const arcgisItemPage = (id: string): string =>
  `https://www.arcgis.com/home/item.html?id=${id}`;

/**
 * Reads a metadata document (`metadataUrl`), or null when it says nothing about when the data
 * changed. An answer that is an error (ArcGIS's HTTP 200 with `error`, CKAN's success false) is
 * null too.
 */
export function readPortalDate(k: PortalKey, json: unknown): PortalDate | null {
  switch (k.kind) {
    case "socrata": {
      const v = socrataView.safeParse(json);
      if (!v.success) return null;
      const page = `https://${k.host}/d/${k.id}`;
      const name = v.data.name ?? null;
      if (v.data.rowsUpdatedAt !== undefined)
        return { date: isoOfEpoch(v.data.rowsUpdatedAt, "s"), field: "rowsUpdatedAt", page, name };
      const d = v.data.dataUpdatedAt;
      if (typeof d === "number")
        return { date: isoOfEpoch(d, "s"), field: "dataUpdatedAt", page, name };
      const day = isoDay(d);
      return day === null
        ? { date: null, field: null, page, name }
        : { date: day, field: "dataUpdatedAt", page, name };
    }
    case "arcgis-layer": {
      const v = arcgisLayerMeta.safeParse(json);
      if (!v.success || hasError(json)) return null;
      const item = v.data.serviceItemId;
      const page = item !== undefined && /^[0-9a-f]{32}$/.test(item) ? arcgisItemPage(item) : null;
      const base = {
        page,
        name: v.data.name ?? null,
        ...(item === undefined ? {} : { itemId: item }),
      };
      const e = v.data.editingInfo;
      if (e?.dataLastEditDate !== undefined)
        return {
          ...base,
          date: isoOfEpoch(e.dataLastEditDate, "ms"),
          field: "editingInfo.dataLastEditDate",
        };
      if (e?.lastEditDate !== undefined)
        return {
          ...base,
          date: isoOfEpoch(e.lastEditDate, "ms"),
          field: "editingInfo.lastEditDate",
        };
      return { ...base, date: null, field: null };
    }
    case "arcgis-item": {
      const v = arcgisItemMeta.safeParse(json);
      if (!v.success || hasError(json)) return null;
      const base = { page: arcgisItemPage(k.id), name: v.data.title ?? null };
      return v.data.modified === undefined
        ? { ...base, date: null, field: null }
        : { ...base, date: isoOfEpoch(v.data.modified, "ms"), field: "modified" };
    }
    case "ckan-resource": {
      const a = ckanAnswer.safeParse(json);
      if (!a.success || !a.data.success) return null;
      const r = ckanResource.safeParse(a.data.result);
      if (!r.success) return null;
      const page =
        r.data.package_id === undefined ? null : `https://${k.host}/dataset/${r.data.package_id}`;
      const name = r.data.name ?? null;
      const last = isoDay(r.data.last_modified);
      if (last !== null) return { date: last, field: "last_modified", page, name };
      const meta = isoDay(r.data.metadata_modified);
      return meta === null
        ? { date: null, field: null, page, name }
        : { date: meta, field: "metadata_modified", page, name };
    }
    case "ckan-package": {
      const a = ckanAnswer.safeParse(json);
      if (!a.success || !a.data.success) return null;
      const p = ckanPackage.safeParse(a.data.result);
      if (!p.success) return null;
      const page = `https://${k.host}/dataset/${p.data.name}`;
      const name = p.data.title ?? p.data.name;
      const meta = isoDay(p.data.metadata_modified);
      return meta === null
        ? { date: null, field: null, page, name }
        : { date: meta, field: "metadata_modified", page, name };
    }
  }
}

/** The portal's words for each field, for a receipt's detail. */
const PORTAL_WORDS: Record<PortalKey["kind"], string> = {
  socrata: "Socrata",
  "arcgis-layer": "ArcGIS layer",
  "arcgis-item": "ArcGIS item",
  "ckan-resource": "CKAN resource",
  "ckan-package": "CKAN dataset",
};

/** A portal date as a receipt's sourceUpdated, or null when the metadata has none. */
export function portalUpdated(k: PortalKey, d: PortalDate, checked: string): SourceUpdated | null {
  if (d.date === null || d.field === null) return null;
  return {
    date: d.date,
    basis: "portal-metadata",
    detail: `${PORTAL_WORDS[k.kind]} metadata ${d.field} (${metadataUrl(k)})`,
    checked,
  };
}

/** An HTTP Last-Modified header ("Tue, 14 Jan 2025 18:22:05 GMT") as an ISO date-time, or null. */
export function lastModifiedIso(header: string | null | undefined): string | null {
  if (header === null || header === undefined || header.trim() === "") return null;
  const t = Date.parse(header);
  return Number.isFinite(t) ? new Date(t).toISOString().replace(/\.000Z$/, "Z") : null;
}

/** A manifest entry's Last-Modified (recorded with the download) as a sourceUpdated. */
export function entryUpdated(
  entry: Pick<RawFileEntry, "url" | "lastModified" | "published">,
): SourceUpdated | null {
  if (entry.published !== undefined)
    return {
      date: entry.published.date,
      basis: "portal-metadata",
      detail: `${entry.published.field} in the portal's metadata (${entry.published.from})`,
      checked: entry.published.checked,
    };
  if (entry.lastModified === undefined) return null;
  return {
    date: entry.lastModified.slice(0, 10),
    basis: "http-last-modified",
    detail: `Last-Modified header of ${entry.url} when it was downloaded`,
  };
}

/** How much a basis says, most first: portal metadata, then the publisher's own dates. */
const RANK: Record<SourceUpdatedBasis, number> = {
  "portal-metadata": 4,
  release: 3,
  "document-date": 2,
  "http-last-modified": 1,
  "not-stated": 0,
};

/**
 * The most authoritative of `candidates`: portal metadata, a stated release, a date printed in the
 * document, then Last-Modified. Of two of the same kind, the one checked last, then the later date
 * (a receipt that sums several files was last updated when its newest file was).
 */
export function bestUpdated(
  candidates: readonly (SourceUpdated | null | undefined)[],
): SourceUpdated | null {
  let best: SourceUpdated | null = null;
  for (const c of candidates) {
    if (c === null || c === undefined) continue;
    if (best === null) {
      best = c;
      continue;
    }
    const byRank = RANK[c.basis] - RANK[best.basis];
    if (byRank > 0) best = c;
    else if (byRank === 0) {
      const byChecked = (c.checked ?? "").localeCompare(best.checked ?? "");
      if (byChecked > 0 || (byChecked === 0 && (c.date ?? "").localeCompare(best.date ?? "") > 0))
        best = c;
    }
  }
  return best;
}
