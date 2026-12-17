// The full second reading, for the places that keep a fingerprint: every PDF page the data cites is
// read again with pdfplumber (no fingerprint is trusted) and the result must equal the committed
// data, fingerprint included. It takes minutes per place, so it is skipped unless asked for:
//
//   BUDGETS_FULL_REREAD=1 npx vitest run tests/budgets/raw-slow.test.ts
//
// It also needs the cached books (data/raw/budgets/, after a pipeline run), poppler's pdftotext and
// pdfplumber. docs/budgets-method.md ("The second reading and its fingerprint") says when to run it.
import { describe, expect, it } from "vitest";
import { assembleCycles } from "../../pipeline/budgets/lib/assemble.ts";
import { contextFor, loadDocuments } from "../../pipeline/budgets/lib/context.ts";
import { hasPdfplumber } from "../../pipeline/lib/pdf.ts";
import { PLACES } from "../../pipeline/budgets/places.ts";
import { ROOT, committedCycle, rawCached } from "./raw-cache.ts";
import { hasCommand } from "../support/commands.ts";

const asked = process.env["BUDGETS_FULL_REREAD"] === "1";

describe("budgets with a second-reading fingerprint, every page read again", () => {
  // One test, so the file always has one (no place sets the flag until one asks for it).
  it.runIf(asked && hasCommand("pdftotext") && hasPdfplumber())(
    "pdfplumber confirms every figure of every place that keeps a fingerprint, and the fingerprints match",
    async () => {
      for (const spec of PLACES.filter((p) => p.secondReadingFingerprint)) {
        // A place whose books are not cached cannot be read again: say so, do not pass silently.
        expect(rawCached(spec.placeId), `${spec.placeId} raw books are cached`).toBe(true);
        const { docs } = await loadDocuments(ROOT, spec, {
          offline: true,
          today: "2000-01-01",
          log: () => undefined,
        });
        const files = assembleCycles(spec, docs, contextFor(docs), true);
        for (const file of files) {
          const second = file.checks.find((c) => c.id === "second-reading");
          const was = committedCycle(spec.placeId, file.cycle).checks.find(
            (c) => c.id === "second-reading",
          )?.fingerprint;
          expect(second?.fingerprint, `${spec.placeId} ${file.cycle} fingerprint`).toBe(was);
        }
      }
    },
    3_600_000,
  );
});
