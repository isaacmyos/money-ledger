// Vitest global setup: one empty folder per run, where the first site test that needs the whole
// site's pages writes them, and every other test file reads them (tests/site/site-pages.ts).
// Removed when the run ends.
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { TestProject } from "vitest/node";

declare module "vitest" {
  export interface ProvidedContext {
    sitePagesDir: string;
  }
}

export default function setup(project: TestProject): () => void {
  const dir = mkdtempSync(join(tmpdir(), "etd-site-pages-"));
  project.provide("sitePagesDir", dir);
  return () => rmSync(dir, { recursive: true, force: true });
}
