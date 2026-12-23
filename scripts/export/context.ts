// What every extractor shares: the data folder it reads, the receipts (data/sources/ and
// data/raw-manifests/), the place directory, the license of each receipt, and the receipts the
// project writes for its own compiled files (gap notes, crosswalks, the inventory).
import { createHash } from "node:crypto";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { z } from "zod";
import { parseJsonText } from "../../shared/read-json.ts";
import { REPO_URL } from "../../site/repo.ts";
import { SITE_URL } from "../../site/seo/config.ts";
import type { LicenseClass } from "./columns.ts";
import { COMPILED, fileLicense, licenseOfTerms, stricter, type License } from "./license.ts";

/**
 * A receipt as data/sources/ holds it. Read loosely: `page` (the publisher's landing page) and
 * `sourceUpdated` (when the publisher last changed the data) are being added to every receipt, so
 * both are optional here and the export works before and after they land.
 */
const receiptSchema = z.looseObject({
  id: z.string().min(1),
  name: z.string().min(1),
  dataset: z.string().min(1),
  url: z.string().min(1),
  coversYear: z.number().int(),
  retrieved: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  sha256: z.string().nullable(),
  terms: z.string().min(1),
  page: z.string().min(1).nullable().optional(),
  pageWhy: z.string().min(1).optional(),
  sourceUpdated: z
    .looseObject({
      date: z.string().nullable().optional(),
      basis: z.string().min(1),
      detail: z.string().min(1).optional(),
      checked: z.string().optional(),
    })
    .optional(),
});

const manifestSchema = z.looseObject({
  worker: z.string().min(1),
  entries: z.array(
    z.looseObject({
      url: z.string().min(1),
      label: z.string().optional(),
      path: z.string().optional(),
      retrieved: z.string().optional(),
      sha256: z.string().nullable().optional(),
      bytes: z.number().nullable().optional(),
    }),
  ),
});

/** One row of the sources table. */
export interface SourceRow {
  source_id: string;
  /** receipt: a file or answer a figure was read from; raw_file: a download in a pipeline's
   *  manifest; compiled: a file the project itself keeps (gap notes, crosswalks). */
  kind: "receipt" | "raw_file" | "compiled";
  publisher: string;
  title: string;
  url: string;
  page: string | null;
  page_why: string | null;
  covers_year: number | null;
  retrieved: string | null;
  source_updated: string | null;
  source_updated_basis: string | null;
  source_updated_detail: string | null;
  source_updated_checked: string | null;
  sha256: string | null;
  bytes: number | null;
  terms: string;
  license: string;
  license_class: LicenseClass;
  receipts_file: string;
}

export interface PlaceInfo {
  id: string;
  name: string;
  kind: "federal" | "state" | "city" | "local_unit" | "national" | "territory" | "other";
  stateId: string | null;
  slug: string | null;
  /** Month the fiscal year starts (1 to 12), where the place file says. */
  fyStart: number | null;
  /** Local units: county, municipality, township, special_district, school_district. */
  type?: string;
  county?: string;
}

export interface Origin {
  /** The commit the data was read from. */
  commit: string;
  /** Its date, YYYY-MM-DD: the retrieval date of the compiled receipts. */
  commitDate: string;
}

/** A publisher's date as precise as it gives one: YYYY-MM-DD, YYYY-MM or YYYY. */
const publisherDate = (s: string | null | undefined): string | null =>
  s !== null && s !== undefined && /^\d{4}(-\d{2}(-\d{2})?)?$/.test(s) ? s : null;

const isoDay = (s: string | null | undefined): string | null =>
  s !== null && s !== undefined && /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : null;

export class Context {
  readonly sources = new Map<string, SourceRow>();
  readonly places = new Map<string, PlaceInfo>();

  constructor(
    /** The folder holding data/ (an extracted commit, or a test fixture). */
    readonly root: string,
    readonly origin: Origin,
    /** Place ids to read, for a quick run on a few places; null reads every file. */
    readonly only: ReadonlySet<string> | null = null,
  ) {
    this.loadReceipts();
    this.loadManifests();
    this.loadPlaces();
  }

  /** A data file's text and its path from the root, "data/flows/27.json". */
  path(...parts: string[]): string {
    return join(this.root, ...parts);
  }

  /** Whether a file or folder named for a place is read in this run. */
  wanted(name: string): boolean {
    if (this.only === null) return true;
    const id = /^(us|\d{2}|\d{7})(\.json)?$/.exec(name)?.[1];
    return id === undefined || this.only.has(id);
  }

  /** Every file in a data folder matching `pattern`, sorted, as paths from the root. */
  files(dir: string, pattern: RegExp): string[] {
    const abs = this.path(dir);
    let names: string[];
    try {
      names = readdirSync(abs);
    } catch {
      return [];
    }
    return names
      .filter((n) => pattern.test(n) && this.wanted(n) && statSync(join(abs, n)).isFile())
      .sort()
      .map((n) => `${dir}/${n}`);
  }

  /** Subfolders of a data folder, sorted. */
  dirs(dir: string): string[] {
    try {
      return readdirSync(this.path(dir))
        .filter((n) => this.wanted(n) && statSync(this.path(dir, n)).isDirectory())
        .sort();
    } catch {
      return [];
    }
  }

  exists(rel: string): boolean {
    try {
      statSync(this.path(rel));
      return true;
    } catch {
      return false;
    }
  }

  /** Reads a data file through one of schema/'s validators. */
  read<T>(rel: string, validate: (json: unknown, label: string) => T): T {
    return validate(parseJsonText(readFileSync(this.path(rel), "utf8"), rel), rel);
  }

  place(id: string): PlaceInfo {
    const p = this.places.get(id);
    if (p === undefined) throw new Error(`export: unknown place ${id}`);
    return p;
  }

  /** Registers a place a dataset knows that the place files don't (local units, territories). */
  addPlace(p: PlaceInfo): PlaceInfo {
    const key = p.kind === "local_unit" ? p.id : `${p.kind}:${p.id}`;
    const had = this.places.get(key);
    if (had !== undefined) return had;
    this.places.set(key, p);
    return p;
  }

  /** The license a row from `dataFile` citing `sourceId` carries. */
  license(sourceId: string, dataFile: string): License {
    const s = this.sources.get(sourceId);
    if (s === undefined) throw new Error(`export: ${dataFile} cites unknown source ${sourceId}`);
    const own: License = { name: s.license, class: s.license_class };
    const file = fileLicense(dataFile);
    return file === null ? own : stricter(own, file);
  }

  /** A receipt for a file the project keeps itself, so its rows have a source like every other. */
  compiled(dataFile: string, title: string): string {
    const id = `etd-${dataFile
      .replace(/^data\//, "")
      .replace(/\.json$/, "")
      .replace(/[^a-z0-9]+/gi, "-")
      .toLowerCase()}`;
    if (!this.sources.has(id)) {
      const bytes = readFileSync(this.path(dataFile));
      const url = `${REPO_URL}/blob/${this.origin.commit}/${dataFile}`;
      this.sources.set(id, {
        source_id: id,
        kind: "compiled",
        publisher: "Every Tax Dollar",
        title,
        url,
        page: `${SITE_URL}/data/`,
        page_why: null,
        covers_year: null,
        retrieved: this.origin.commitDate,
        source_updated: this.origin.commitDate,
        source_updated_basis: "commit",
        source_updated_detail: `the date of commit ${this.origin.commit.slice(0, 12)}`,
        source_updated_checked: null,
        sha256: createHash("sha256").update(bytes).digest("hex"),
        bytes: bytes.length,
        terms: `Compiled by Every Tax Dollar (${SITE_URL}) from the sources its notes cite; ${COMPILED.name}.`,
        license: COMPILED.name,
        license_class: COMPILED.class,
        receipts_file: dataFile,
      });
    }
    return id;
  }

  /** Every .json under a folder, recursively, as paths from the root, sorted. */
  private walk(dir: string): string[] {
    const abs = this.path(dir);
    let names: string[];
    try {
      names = readdirSync(abs, { recursive: true, encoding: "utf8" });
    } catch {
      return [];
    }
    return names
      .filter((n) => n.endsWith(".json"))
      .sort()
      .map((n) => relative(this.root, join(abs, n)));
  }

  private loadReceipts(): void {
    for (const file of this.walk("data/sources")) {
      const list = z
        .array(receiptSchema)
        .parse(parseJsonText(readFileSync(this.path(file), "utf8"), file));
      for (const r of list) {
        if (this.sources.has(r.id)) throw new Error(`export: source ${r.id} twice (${file})`);
        const license = licenseOfTerms(r.terms);
        this.sources.set(r.id, {
          source_id: r.id,
          kind: "receipt",
          publisher: r.name,
          title: r.dataset,
          url: r.url,
          page: r.page ?? null,
          page_why: r.pageWhy ?? null,
          covers_year: r.coversYear,
          retrieved: r.retrieved,
          source_updated: publisherDate(r.sourceUpdated?.date),
          source_updated_basis: r.sourceUpdated?.basis ?? null,
          source_updated_detail: r.sourceUpdated?.detail ?? null,
          source_updated_checked: isoDay(r.sourceUpdated?.checked),
          sha256: r.sha256,
          bytes: null,
          terms: r.terms,
          license: license.name,
          license_class: license.class,
          receipts_file: file,
        });
      }
    }
  }

  /**
   * Raw downloads, from the manifests. A manifest says nothing of terms: each entry carries its
   * receipt's license when a receipt has its address, otherwise the strictest license among the
   * receipts file of the same name (data/raw-manifests/checkbooks/
   * 0446000.json beside data/sources/checkbooks/0446000.json), or a public record's when none.
   */
  private loadManifests(): void {
    const byFile = new Map<string, License>();
    for (const s of this.sources.values()) {
      const key = s.receipts_file.replace(/^data\/sources\//, "");
      const own: License = { name: s.license, class: s.license_class };
      const had = byFile.get(key);
      byFile.set(key, had === undefined ? own : stricter(had, own));
    }
    const near = (key: string): License | undefined => {
      if (byFile.has(key)) return byFile.get(key);
      const stem = key.replace(/(-spotcheck|-names)?\.json$/, ".json");
      return byFile.get(stem);
    };
    const byUrl = new Map<string, License>();
    for (const s of this.sources.values()) {
      const own: License = { name: s.license, class: s.license_class };
      const had = byUrl.get(s.url);
      byUrl.set(s.url, had === undefined ? own : stricter(had, own));
    }
    for (const file of this.walk("data/raw-manifests")) {
      const m = manifestSchema.parse(parseJsonText(readFileSync(this.path(file), "utf8"), file));
      const key = file.replace(/^data\/raw-manifests\//, "");
      const fileLicense = near(key) ?? {
        name: "Public record (no license stated)",
        class: "public_record" as const,
      };
      m.entries.forEach((e, i) => {
        // A download that is itself a receipt's file (same address) carries that receipt's license.
        const same = byUrl.get(e.url);
        const license = same ?? fileLicense;
        const tag = e.sha256 ?? `n${i}`;
        const id = `raw-${key
          .replace(/\.json$/, "")
          .replace(/[^a-z0-9]+/gi, "-")
          .toLowerCase()}-${tag.slice(0, 16)}`;
        if (this.sources.has(id)) return; // the same file listed twice in one manifest
        this.sources.set(id, {
          source_id: id,
          kind: "raw_file",
          publisher: m.worker,
          title: e.label ?? e.path ?? e.url,
          url: e.url,
          page: null,
          page_why: null,
          covers_year: null,
          retrieved: isoDay(e.retrieved),
          source_updated: null,
          source_updated_basis: null,
          source_updated_detail: null,
          source_updated_checked: null,
          sha256: e.sha256 ?? null,
          bytes: e.bytes ?? null,
          terms: `A file downloaded by the ${m.worker} pipeline; its terms are those of the receipts in data/sources/${key}.`,
          license: license.name,
          license_class: license.class,
          receipts_file: file,
        });
      });
    }
  }

  private loadPlaces(): void {
    const placeFile = z.looseObject({
      place: z.looseObject({
        id: z.string(),
        kind: z.enum(["federal", "state", "city"]),
        name: z.string(),
        stateId: z.string().nullable(),
        slug: z.string(),
        fiscalYear: z.looseObject({ startMonth: z.number() }),
      }),
    });
    // Every place, whatever the run reads: other datasets' rows name them.
    const all = readdirSync(this.path("data/places")).filter((n) => n.endsWith(".json"));
    for (const file of all.sort().map((n) => `data/places/${n}`)) {
      const { place } = placeFile.parse(parseJsonText(readFileSync(this.path(file), "utf8"), file));
      this.places.set(place.id, {
        id: place.id,
        name: place.name,
        kind: place.kind,
        stateId: place.stateId,
        slug: place.slug,
        fyStart: place.fiscalYear.startMonth,
      });
    }
  }
}

/** A place's page on the site, or null. */
export function placeUrl(p: PlaceInfo): string | null {
  return p.slug === null ? null : `${SITE_URL}/${p.slug}/`;
}
