import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { sha256Hex } from "../../pipeline/lib/hash.ts";
import { manifestSchema, upsertEntry, type Manifest } from "../../pipeline/lib/manifest.ts";
import { readJson } from "../../shared/read-json.ts";
import type { BudgetFetchOptions } from "../../pipeline/budgets/lib/fetch.ts";
import {
  prefetchDocuments,
  type PrefetchDeps,
  type PrefetchDocument,
} from "../../pipeline/budgets/lib/prefetch.ts";
import { firstOf, itemAt } from "../../shared/must.ts";

const PLACE = "9999999";
const docs: PrefetchDocument[] = [
  { id: "a", url: "https://a.example/a.pdf", file: "a.pdf", title: "Book A" },
  { id: "b", url: "https://b.example/b.pdf", file: "b.pdf", title: "Book B" },
];

let root: string;
let events: string[];

const manifestPath = () => join(root, "data", "raw-manifests", "budgets", `${PLACE}.json`);
const readManifestFile = (): Manifest => readJson(manifestPath(), manifestSchema);

function cache(doc: PrefetchDocument, label: string): void {
  const bytes = Buffer.from(`cached ${doc.id}`);
  mkdirSync(join(root, "data", "raw", "budgets", PLACE), { recursive: true });
  writeFileSync(join(root, "data", "raw", "budgets", PLACE, doc.file), bytes);
  const manifest: Manifest = { worker: `budgets-${PLACE}`, entries: [] };
  try {
    manifest.entries.push(...readManifestFile().entries);
  } catch {
    // No manifest yet.
  }
  upsertEntry(manifest, {
    url: doc.url,
    label,
    path: `data/raw/budgets/${PLACE}/${doc.file}`,
    retrieved: "2026-01-01",
    sha256: sha256Hex(bytes),
    bytes: bytes.length,
  });
  mkdirSync(join(root, "data", "raw-manifests", "budgets"), { recursive: true });
  writeFileSync(manifestPath(), JSON.stringify(manifest));
}

/** A downloader that records each call; a cached document only has its label rewritten. */
function deps(failures = 0): Partial<PrefetchDeps> {
  let left = failures;
  return {
    repoRoot: root,
    today: "2026-12-16",
    sleep: async (ms) => void events.push(`sleep ${ms}`),
    readRobots: (url) => void events.push(`robots ${new URL(url).host}`),
    log: () => undefined,
    fetch: (options: BudgetFetchOptions, url, relPath, label) => {
      const known = options.manifest.entries.find((e) => e.url === url);
      if (known) {
        known.label = label;
        events.push(`relabel ${url}`);
        return;
      }
      if (left-- > 0) throw new Error("connection reset");
      events.push(`download ${url}`);
      upsertEntry(options.manifest, {
        url,
        label,
        path: relPath,
        retrieved: options.today,
        sha256: "0".repeat(64),
        bytes: 1,
      });
    },
  };
}

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "prefetch-test-"));
  events = [];
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

describe("prefetchDocuments", () => {
  it("waits before each download and saves the manifest", async () => {
    await prefetchDocuments({ placeId: PLACE, documents: docs, delayMs: 5, only: [] }, deps());
    expect(events).toEqual([
      "sleep 5",
      "download https://a.example/a.pdf",
      "sleep 5",
      "download https://b.example/b.pdf",
    ]);
    expect(readManifestFile().entries.map((e) => e.label)).toEqual(["Book A", "Book B"]);
  });

  it("does not wait for or fetch a cached document, and refreshes its label by default", async () => {
    cache(firstOf(docs), "Old title");
    await prefetchDocuments({ placeId: PLACE, documents: docs, delayMs: 5, only: [] }, deps());
    expect(events).toEqual([
      "relabel https://a.example/a.pdf",
      "sleep 5",
      "download https://b.example/b.pdf",
    ]);
    expect(readManifestFile().entries[0]?.label).toBe("Book A");
  });

  it("leaves a cached document's entry alone with refreshLabels: false", async () => {
    cache(firstOf(docs), "Old title");
    cache(itemAt(docs, 1), "Old B");
    const before = readFileSync(manifestPath(), "utf8");
    await prefetchDocuments(
      { placeId: PLACE, documents: docs, delayMs: 5, refreshLabels: false, only: [] },
      deps(),
    );
    expect(events).toEqual([]);
    expect(readFileSync(manifestPath(), "utf8")).toBe(before);
  });

  it("re-downloads a cached file whose sha256 no longer matches", async () => {
    cache(firstOf(docs), "Book A");
    writeFileSync(join(root, "data", "raw", "budgets", PLACE, "a.pdf"), "changed");
    await prefetchDocuments(
      { placeId: PLACE, documents: [firstOf(docs)], delayMs: 5, refreshLabels: false, only: [] },
      deps(),
    );
    // Not cached any more, so it waits first; the real downloader then sees the mismatch and
    // downloads again (the fake one only relabels a URL it knows).
    expect(events).toEqual(["sleep 5", "relabel https://a.example/a.pdf"]);
  });

  it("with spaceRobots, reads each host's robots.txt between two waits", async () => {
    const twoOnA = [
      ...docs,
      { id: "c", url: "https://a.example/c.pdf", file: "c.pdf", title: "C" },
    ];
    await prefetchDocuments(
      { placeId: PLACE, documents: twoOnA, delayMs: 7, spaceRobots: true, only: [] },
      deps(),
    );
    expect(events).toEqual([
      "sleep 7",
      "robots a.example",
      "sleep 7",
      "download https://a.example/a.pdf",
      "sleep 7",
      "robots b.example",
      "sleep 7",
      "download https://b.example/b.pdf",
      "sleep 7",
      "download https://a.example/c.pdf",
    ]);
  });

  it("retries a failed download after the retry delay, and gives up after the last attempt", async () => {
    const retry = { attempts: 3, delayMs: 45 };
    await prefetchDocuments(
      { placeId: PLACE, documents: [firstOf(docs)], delayMs: 5, retry, only: [] },
      deps(2),
    );
    expect(events).toEqual(["sleep 5", "sleep 45", "sleep 45", "download https://a.example/a.pdf"]);
    events = [];
    await expect(
      prefetchDocuments(
        { placeId: PLACE, documents: [itemAt(docs, 1)], delayMs: 5, retry, only: [] },
        deps(3),
      ),
    ).rejects.toThrow("connection reset");
  });

  it("without retry, a failed download stops the run", async () => {
    await expect(
      prefetchDocuments({ placeId: PLACE, documents: docs, delayMs: 5, only: [] }, deps(1)),
    ).rejects.toThrow("connection reset");
    expect(events).toEqual(["sleep 5"]);
  });

  it("fetches only the documents named", async () => {
    await prefetchDocuments({ placeId: PLACE, documents: docs, delayMs: 5, only: ["b"] }, deps());
    expect(events).toEqual(["sleep 5", "download https://b.example/b.pdf"]);
  });
});
