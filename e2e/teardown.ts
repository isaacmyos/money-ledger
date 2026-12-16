// Playwright's global teardown: removes the folder this run built into (playwright.config.ts
// names it per process). A prebuilt folder (ML_E2E_PREBUILT) belongs to whoever built it.
import { rm } from "node:fs/promises";

export default async function teardown(): Promise<void> {
  const dist = process.env["ML_E2E_DIST"];
  if (dist === undefined || process.env["ML_E2E_PREBUILT"] !== undefined) return;
  await rm(dist, { recursive: true, force: true });
}
