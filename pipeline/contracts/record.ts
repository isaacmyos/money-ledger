// Writes the contracts triage (triage.ts) where readers and builders look for it:
// - each candidate's inventory item `contracts` (data/inventory/<id>.json): a dated triage note,
//   and `blocked` with its reason where the site refuses programs;
// - data/gaps.json, dataset "contracts": the reason a place's contracts aren't shown, for the
//   candidates that say so and for every place the inventory found publishing contracts only as
//   pages, documents or a search. Other datasets' entries are kept, in the shared order.
//
//   npx tsx pipeline/contracts/record.ts           # rewrite both
//   npx tsx pipeline/contracts/record.ts --check   # fail if either is out of step
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import prettier from "prettier";
import { GAP_REASON_LABELS, orderGaps, validateGapsFile, type Gap } from "../../schema/gaps.ts";
import { inventoryFileSchema, inventoryPlaceId } from "../../schema/inventory.ts";
import { readPlaces } from "../flows/places.ts";
import { formatJson } from "../lib/json.ts";
import { checkJson, parseJsonText } from "../lib/read-json.ts";
import { ROOT } from "./config.ts";
import { searchOnlyText, TRIAGE, TRIAGE_DATE, type ContractsTriage } from "./triage.ts";

const INVENTORY = join(ROOT, "data", "inventory");
const GAPS = join(ROOT, "data", "gaps.json");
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
  const json = parseJsonText(text, where) as { items: { contracts: Record<string, unknown> } };
  const file = checkJson(json, inventoryFileSchema, where);
  const id = inventoryPlaceId(file);
  const t = TRIAGE.find((x) => x.placeId === id);
  const gap = contractGaps().find((g) => g.placeId === id);
  if (t === undefined && gap === undefined) return text;
  const item = json.items.contracts;
  if (t !== undefined) {
    const before = typeof item.notes === "string" ? item.notes : "";
    const kept = before.includes(MARK)
      ? before.slice(0, before.indexOf(MARK)).trim()
      : before.trim();
    item.notes = kept === "" ? note(t) : `${kept} ${note(t)}`;
  }
  delete item.blocked;
  delete item.blockedReason;
  if (gap !== undefined) {
    item.blocked = true;
    item.blockedReason = `${t?.verdict === "refused" ? t.robots : GAP_REASON_LABELS[gap.reason]} (contracts, checked ${gap.checked})`;
  }
  checkJson(json, inventoryFileSchema, where);
  return formatJson(json);
}

let gapCache: Gap[] | undefined;

/** The contracts entries of data/gaps.json, in inventory-file order. */
export function contractGaps(): Gap[] {
  if (gapCache !== undefined) return gapCache;
  const out: Gap[] = [];
  for (const f of readdirSync(INVENTORY)
    .filter((n) => n.endsWith(".json"))
    .sort()) {
    const path = join(INVENTORY, f);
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

export async function gapsText(text: string): Promise<string> {
  const current = validateGapsFile(parseJsonText(text, GAPS));
  const next = validateGapsFile({
    about: current.about,
    gaps: orderGaps([...current.gaps.filter((g) => g.dataset !== "contracts"), ...contractGaps()]),
  });
  // The same formatting as the other gaps writers (pipeline/local/gaps.ts, pipeline/payroll/gaps.ts).
  return prettier.format(JSON.stringify(next, null, 2), { parser: "json", filepath: GAPS });
}

async function main(): Promise<void> {
  const check = process.argv.includes("--check");
  const stale: string[] = [];
  const write = (path: string, before: string, after: string) => {
    if (before === after) return;
    if (check) stale.push(path);
    else writeFileSync(path, after);
  };
  for (const f of readdirSync(INVENTORY).filter((n) => n.endsWith(".json"))) {
    const path = join(INVENTORY, f);
    const before = readFileSync(path, "utf8");
    write(path, before, await inventoryText(before, path));
  }
  const before = readFileSync(GAPS, "utf8");
  write(GAPS, before, await gapsText(before));
  if (stale.length > 0) {
    console.error(`Out of step; run npx tsx pipeline/contracts/record.ts:\n${stale.join("\n")}`);
    process.exit(1);
  }
}

if (import.meta.url === `file://${process.argv[1]}`) await main();
