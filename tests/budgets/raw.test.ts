// Re-extract every place from its cached budget books and confirm the result is byte-for-byte the
// committed data. Runs only where the raw files are cached (data/raw/budgets/, after a pipeline
// run) and poppler's pdftotext is installed; CI has neither and skips it.
import { describe, expect, it } from "vitest";
import { assembleCycles } from "../../pipeline/budgets/lib/assemble.ts";
import { contextFor, loadDocuments } from "../../pipeline/budgets/lib/context.ts";
import { hasPdfplumber } from "../../pipeline/lib/pdf.ts";
import { PLACES } from "../../pipeline/budgets/places.ts";
import { ROOT, committedCycle, committedFingerprints, rawCached } from "./raw-cache.ts";
import { hasCommand } from "../support/commands.ts";
import { validateBudgetCycle } from "../../schema/budgets.ts";

// A place that keeps a second-reading fingerprint (PlaceBudgetSpec.secondReadingFingerprint) is not
// read by pdfplumber again here: the fingerprint is recomputed from the figures and the books'
// bytes and must equal the committed one. tests/budgets/raw-slow.test.ts reads every page again.
describe("budgets re-extracted from the raw books", () => {
  for (const spec of PLACES) {
    const ready = rawCached(spec.placeId) && hasCommand("pdftotext");
    it.runIf(ready)(
      `${spec.placeId} ${spec.placeName} matches the committed files`,
      async () => {
        const { docs } = await loadDocuments(ROOT, spec, {
          offline: true,
          today: "2000-01-01",
          log: () => undefined,
        });
        const draftCycles = spec.cycles(contextFor(docs)).map((d) => d.cycle);
        const trusted = spec.secondReadingFingerprint
          ? committedFingerprints(spec.placeId, draftCycles)
          : new Map<string, string>();
        const files = assembleCycles(spec, docs, contextFor(docs), hasPdfplumber(), trusted);
        for (const file of files) {
          const committed = committedCycle(spec.placeId, file.cycle);
          // The second reading is recorded only where pdfplumber ran or a fingerprint vouches for
          // it; compare the rest, and the fingerprint itself.
          const strip = (f: { checks: { id: string }[] }) => ({
            ...f,
            checks: f.checks.filter((c) => c.id !== "second-reading"),
          });
          // Through JSON and the schema, as the file was written: undefined keys drop out.
          const written = validateBudgetCycle(JSON.parse(JSON.stringify(file)));
          expect(strip(written)).toEqual(strip(committed));
          const was = committed.checks.find((c) => c.id === "second-reading")?.fingerprint;
          const now = file.checks.find((c) => c.id === "second-reading")?.fingerprint;
          if (spec.secondReadingFingerprint && now !== undefined) expect(now).toBe(was);
        }
      },
      300_000,
    );
  }
});
