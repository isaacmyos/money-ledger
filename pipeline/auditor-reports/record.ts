// Records the triage in offices.ts where the rest of the project reads it: the inventory item
// `auditor_reports` in each state's data/inventory/<fips>.json, and, for each state whose auditor's
// site itself refuses us, a reader-facing entry in data/gaps.json. Rerun after changing offices.ts.
//
//   npx tsx pipeline/auditor-reports/record.ts
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import prettier from "prettier";
import { join } from "node:path";
import { orderGaps, validateGapsFile, type Gap } from "../../schema/gaps.ts";
import { inventoryFileSchema } from "../../schema/inventory.ts";
import { writeJsonIfChanged } from "../lib/json.ts";
import { parseJson } from "../lib/read-json.ts";
import { OFFICES } from "./offices.ts";

const ROOT = join(import.meta.dirname, "..", "..");
const CHECKED = "2026-12-17";

/** The gap's words for readers, by reason (schema/gaps.ts forbids working-note words). */
function gapText(office: string, reason: Gap["reason"]): string {
  if (reason === "blocks_automated")
    return `The ${office}'s website turns away automated requests, so its list of reports can't be collected here. Its reports are on its own site.`;
  return `The ${office}'s website has rules for automated tools that don't allow collecting its list of reports. Its reports are on its own site.`;
}

async function main(): Promise<void> {
  for (const o of OFFICES) {
    const path = join(ROOT, "data/inventory", `${o.fips}.json`);
    if (!existsSync(path)) throw new Error(`no inventory file for ${o.fips}`);
    const raw = JSON.parse(readFileSync(path, "utf8")) as {
      items: Record<string, unknown>;
    };
    const built = o.reader !== undefined;
    raw.items["auditor_reports"] = {
      exists: "yes",
      url: o.url,
      format: built
        ? "Report list read by pipeline/auditor-reports (data/auditor-reports/)"
        : "Report list on the office's website",
      machine_readable: built ? true : "unknown (see notes)",
      reachable_from_workspace:
        o.gap === "blocks_automated"
          ? false
          : o.note?.includes("Could not be reached") === true
            ? false
            : true,
      years: null,
      update_frequency: null,
      notes: built
        ? `Indexed: title, date, agency and link of each report (${CHECKED} triage, pipeline/auditor-reports/offices.ts).`
        : `${o.note ?? ""} (${CHECKED} triage, pipeline/auditor-reports/offices.ts)`,
      ...(o.gap === undefined ? {} : { blocked: true, blockedReason: o.note ?? o.gap }),
    };
    parseJson(JSON.stringify(raw), inventoryFileSchema, path);
    await writeJsonIfChanged(path, raw);
  }
  const gapsPath = join(ROOT, "data/gaps.json");
  const gaps = validateGapsFile(JSON.parse(readFileSync(gapsPath, "utf8")));
  const kept = gaps.gaps.filter((g) => g.dataset !== "auditor_reports");
  const added: Gap[] = OFFICES.flatMap((o) =>
    o.gap === undefined
      ? []
      : [
          {
            placeId: o.fips,
            dataset: "auditor_reports" as const,
            reason: o.gap,
            text: gapText(o.office, o.gap),
            links: [{ label: `${o.office}`, url: o.url }],
            checked: CHECKED,
          },
        ],
  );
  // In the shared order (schema/gaps.ts), so datasets added after this one stay after it.
  const next = validateGapsFile({ ...gaps, gaps: orderGaps([...kept, ...added]) });
  // Formatted as pipeline/payroll/gaps.ts formats it.
  const text = await prettier.format(JSON.stringify(next, null, 2), {
    parser: "json",
    filepath: gapsPath,
  });
  if (text !== readFileSync(gapsPath, "utf8")) writeFileSync(gapsPath, text);
  console.log(`inventory: ${OFFICES.length} states; gaps: ${added.length} auditor_reports entries`);
}

await main();
