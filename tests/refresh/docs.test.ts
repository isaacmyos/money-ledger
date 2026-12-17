// docs/REFRESH.md's dataset table and notes, and the scheduled workflow's crons and group choices,
// are written from pipeline/layers.ts. `npm run refresh -- docs` rewrites them after a change.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { GROUPS, LAYERS } from "../../pipeline/layers.ts";
import { scheduledGroups, writeDocs, WORKFLOW } from "../../pipeline/refresh/docs.ts";

const ROOT = join(import.meta.dirname, "..", "..");

describe("generated docs and workflow", () => {
  it("are in step with the registry", async () => {
    expect(await writeDocs(ROOT, true)).toEqual([]);
  });

  it("schedule a cron for every group that has a dataset to run unattended", () => {
    const yml = readFileSync(join(ROOT, WORKFLOW), "utf8");
    for (const g of scheduledGroups())
      for (const s of GROUPS[g].schedule) expect(yml).toContain(`- cron: "${s.cron}"`);
    expect(yml.match(/- cron: /g)).toHaveLength(
      scheduledGroups().reduce((n, g) => n + GROUPS[g].schedule.length, 0),
    );
  });

  it("keep the workflow's safety properties", () => {
    const yml = readFileSync(join(ROOT, WORKFLOW), "utf8");
    // One refresh at a time, and only to the two review branches, never to main.
    expect(yml).toMatch(/concurrency:\n {2}group: data-refresh\n {2}cancel-in-progress: false/);
    expect(yml).not.toMatch(/refs\/heads\/main|push origin main|HEAD:main/);
    expect([...yml.matchAll(/refs\/heads\/\$branch/g)]).toHaveLength(2);
    expect(yml).toMatch(/branch=data-refresh\n/);
    expect(yml).toMatch(/branch=data-refresh-failed\n/);
    // Every check runs before anything is pushed.
    expect(yml).toContain("for script in check test:all build; do");
    expect(yml).toContain('npx tsx pipeline/refresh/cli.ts "$TARGET" --summary');
    expect(yml).toMatch(/^permissions:\n {2}contents: read$/m);
  });

  it("list every dataset in docs/REFRESH.md", () => {
    const doc = readFileSync(join(ROOT, "docs", "REFRESH.md"), "utf8");
    for (const l of LAYERS) expect(doc).toContain(`### ${l.id}\n`);
    expect(doc).not.toMatch(/NODE_USE_ENV_PROXY/);
  });
});
