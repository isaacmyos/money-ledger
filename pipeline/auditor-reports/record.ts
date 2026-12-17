// Records the triage in offices.ts where the rest of the project reads it: the inventory item
// `auditor_reports` in each state's data/inventory/<fips>.json, and, for each state whose auditor's
// site itself refuses us, a reader-facing entry in data/gaps.json. Rerun after changing offices.ts.
//
//   npx tsx pipeline/auditor-reports/record.ts           # rewrite both
//   npx tsx pipeline/auditor-reports/record.ts --check   # fail if either is out of step
import type { Gap } from "../../schema/gaps.ts";
import { writeDatasetGaps } from "../lib/gaps-file.ts";
import { checkOnly } from "../lib/generated.ts";
import { writeInventoryItem } from "../lib/inventory-file.ts";
import { OFFICES } from "./offices.ts";
const CHECKED = "2026-12-17";

/** The gap's words for readers, by reason (schema/gaps.ts forbids working-note words). */
function gapText(office: string, reason: Gap["reason"]): string {
  if (reason === "blocks_automated")
    return `The ${office}'s website turns away automated requests, so its list of reports can't be collected here. Its reports are on its own site.`;
  return `The ${office}'s website has rules for automated tools that don't allow collecting its list of reports. Its reports are on its own site.`;
}

async function main(): Promise<void> {
  const check = checkOnly();
  for (const o of OFFICES) {
    const built = o.reader !== undefined;
    await writeInventoryItem(
      o.fips,
      "auditor_reports",
      () => ({
        exists: "yes",
        url: o.url,
        format: built
          ? "Report list read by pipeline/auditor-reports (data/auditor-reports/)"
          : "Report list on the office's website",
        machine_readable: built ? true : "unknown (see notes)",
        reachable_from_workspace:
          o.gap !== "blocks_automated" && o.note?.includes("Could not be reached") !== true,
        years: null,
        update_frequency: null,
        notes: built
          ? `Indexed: title, date, agency and link of each report (${CHECKED} triage, pipeline/auditor-reports/offices.ts).`
          : `${o.note ?? ""} (${CHECKED} triage, pipeline/auditor-reports/offices.ts)`,
        ...(o.gap === undefined ? {} : { blocked: true, blockedReason: o.note ?? o.gap }),
      }),
      check,
    );
  }
  const gaps: Gap[] = OFFICES.flatMap((o) =>
    o.gap === undefined
      ? []
      : [
          {
            placeId: o.fips,
            dataset: "auditor_reports" as const,
            reason: o.gap,
            text: gapText(o.office, o.gap),
            links: [{ label: o.office, url: o.url }],
            checked: CHECKED,
          },
        ],
  );
  await writeDatasetGaps("auditor_reports", gaps, check);
  if (!check)
    console.log(
      `inventory: ${OFFICES.length} states; gaps: ${gaps.length} auditor_reports entries`,
    );
}

await main();
