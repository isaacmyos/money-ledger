// Writes the contracts triage (triage.ts) where readers and builders look for it:
// - each candidate's inventory item `contracts` (data/inventory/<id>.json): a dated triage note,
//   and `blocked` with its reason where the site refuses programs;
// - data/gaps.json, dataset "contracts": the reason a place's contracts aren't shown, for the
//   candidates that say so and for every place the inventory found publishing contracts only as
//   pages, documents or a search. Other datasets' entries are kept, in the shared order.
//
//   npx tsx pipeline/contracts/record.ts           # rewrite both
//   npx tsx pipeline/contracts/record.ts --check   # fail if either is out of step
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { GAP_REASON_LABELS, type Gap } from "../../schema/gaps.ts";
import { inventoryFileSchema, inventoryPlaceId } from "../../schema/inventory.ts";
import { readPlaces } from "../flows/places.ts";
import { checkJson, parseJsonText } from "../../shared/read-json.ts";
import { searchOnlyText, TRIAGE, TRIAGE_DATE, type ContractsTriage } from "./triage.ts";
import { GAPS_FILE, gapsWithDataset } from "../lib/gaps-file.ts";
import { checkOnly, writeGenerated } from "../lib/generated.ts";
import { INVENTORY_DIR, inventoryWithItem } from "../lib/inventory-file.ts";
import { isMain } from "../lib/cli.ts";

const MARK = `Triage ${TRIAGE_DATE} (pipeline/contracts/triage.ts):`;

const placeNames = new Map(
  [...readPlaces("state"), ...readPlaces("city")].map((p) => [p.id, p.name] as const),
);
const nameOf = (id: string): string => {
  const n = placeNames.get(id);
  if (n === undefined) throw new Error(`No place ${id}`);
  return n;
};

function note(t: ContractsTriage): string {
  return `${MARK} robots.txt ${t.robots}; terms: ${t.terms}; format: ${t.format}; fields: ${t.fields}; years: ${t.years || "not stated"}; data last changed: ${t.updated}; verdict: ${t.verdict}. ${t.why}.`;
}

/**
 * One inventory file's text with its contracts item carrying the triage: a dated note for a
 * candidate, and `blocked` with its reason for every place data/gaps.json gives a reason for
 * (the inventory's convention: a route with a reader-facing reason is one no pipeline reads).
 */
export async function inventoryText(text: string, where: string): Promise<string> {
  const id = inventoryPlaceId(checkJson(parseJsonText(text, where), inventoryFileSchema, where));
  const t = TRIAGE.find((x) => x.placeId === id);
  const gap = contractGaps().find((g) => g.placeId === id);
  if (t === undefined && gap === undefined) return text;
  return inventoryWithItem(text, where, "contracts", (item = {}) => {
    const { blocked: _blocked, blockedReason: _reason, ...next } = item;
    if (t !== undefined) {
      const before = typeof next.notes === "string" ? next.notes : "";
      const kept = before.includes(MARK)
        ? before.slice(0, before.indexOf(MARK)).trim()
        : before.trim();
      next.notes = kept === "" ? note(t) : `${kept} ${note(t)}`;
    }
    if (gap === undefined) return next;
    const reason = t?.verdict === "refused" ? t.robots : GAP_REASON_LABELS[gap.reason];
    return {
      ...next,
      blocked: true,
      blockedReason: `${reason} (contracts, checked ${gap.checked})`,
    };
  });
}

let gapCache: Gap[] | undefined;

/** The contracts entries of data/gaps.json, in inventory-file order. */
export function contractGaps(): Gap[] {
  if (gapCache !== undefined) return gapCache;
  const out: Gap[] = [];
  for (const f of readdirSync(INVENTORY_DIR)
    .filter((n) => n.endsWith(".json"))
    .sort()) {
    const path = join(INVENTORY_DIR, f);
    const inv = checkJson(
      parseJsonText(readFileSync(path, "utf8"), path),
      inventoryFileSchema,
      path,
    );
    const id = inventoryPlaceId(inv);
    const t = TRIAGE.find((x) => x.placeId === id);
    if (t !== undefined) {
      if (t.gap !== undefined)
        out.push({ placeId: id, dataset: "contracts", ...t.gap, checked: TRIAGE_DATE });
      continue;
    }
    const c = inv.items.contracts;
    // Only what the inventory found and read: contracts published, but not as a data file.
    if (c.machine_readable !== false || c.exists !== "yes") continue;
    const name = nameOf(id);
    const format = c.format ?? "";
    const label = /search|app\b|database|dashboard/i.test(format)
      ? `${name}'s contract search`
      : /pdf/i.test(format)
        ? `${name}'s contract reports`
        : `${name}'s contracts page`;
    const url = c.url ?? "";
    out.push({
      placeId: id,
      dataset: "contracts",
      reason: "search_only",
      text: searchOnlyText(name, format),
      links: url.startsWith("https://") ? [{ label, url }] : [],
      checked: inv.checked,
    });
  }
  gapCache = out;
  return out;
}

export const gapsText = (text: string): Promise<string> =>
  gapsWithDataset(text, "contracts", contractGaps());

async function main(): Promise<void> {
  const check = checkOnly();
  for (const f of readdirSync(INVENTORY_DIR).filter((n) => n.endsWith(".json"))) {
    const path = join(INVENTORY_DIR, f);
    writeGenerated(path, await inventoryText(readFileSync(path, "utf8"), path), check);
  }
  writeGenerated(GAPS_FILE, await gapsText(readFileSync(GAPS_FILE, "utf8")), check);
}

if (isMain(import.meta)) await main();
