// Re-extract every place from its cached budget books and confirm the result is byte-for-byte the
// committed data. Runs only where the raw files are cached (data/raw/budgets/, after a pipeline
// run) and poppler's pdftotext is installed; CI has neither and skips it.
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { assembleCycles } from "../../pipeline/budgets/lib/assemble.ts";
import { contextFor, loadDocuments } from "../../pipeline/budgets/lib/context.ts";
import { hasPdfplumber } from "../../pipeline/budgets/lib/pdf.ts";
import { PLACES } from "../../pipeline/budgets/places/index.ts";
import type { Manifest } from "../../pipeline/lib/manifest.ts";

const ROOT = join(import.meta.dirname, "..", "..");

function hasPdftotext(): boolean {
  try {
    execFileSync("pdftotext", ["-v"], { stdio: "ignore" });
    return true;
  } catch {
    return false;
  }
}

function rawCached(placeId: string): boolean {
  const path = join(ROOT, "data", "raw-manifests", `budgets-${placeId}.json`);
  if (!existsSync(path)) return false;
  const manifest = JSON.parse(readFileSync(path, "utf8")) as Manifest;
  return manifest.entries.every((e) => existsSync(join(ROOT, e.path)));
}

describe("budgets re-extracted from the raw books", () => {
  for (const spec of PLACES) {
    const ready = rawCached(spec.placeId) && hasPdftotext();
    it.skipIf(!ready)(
      `${spec.placeId} ${spec.placeName} matches the committed files`,
      () => {
        const { docs } = loadDocuments(ROOT, spec, {
          offline: true,
          today: "2000-01-01",
          log: () => undefined,
        });
        const files = assembleCycles(spec, docs, contextFor(docs), hasPdfplumber());
        for (const file of files) {
          const committed = JSON.parse(
            readFileSync(join(ROOT, "data", "budgets", spec.placeId, `${file.cycle}.json`), "utf8"),
          ) as unknown;
          // The second reading is recorded only where pdfplumber ran; compare the rest.
          const strip = (f: { checks: { id: string }[] }) => ({
            ...f,
            checks: f.checks.filter((c) => c.id !== "second-reading"),
          });
          expect(strip(JSON.parse(JSON.stringify(file)) as typeof file)).toEqual(
            strip(committed as typeof file),
          );
        }
      },
      300_000,
    );
  }
});
