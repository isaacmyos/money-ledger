// Write a place's checkbook outputs: the validated file data/checkbooks/<id>.json, its sources
// data/sources/checkbooks/<id>.json and the raw-file manifest data/raw-manifests/checkbooks/<id>.json.
// Nothing is written unless the checkbook file validates, so a failed check never lands in data/.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { validatePayeeLedger } from "../../../schema/checkbook-payees.ts";
import {
  validateCheckbookFile,
  type CheckbookFile,
  type CheckbookYear,
} from "../../../schema/checkbook.ts";
import type { Source } from "../../../schema/types.ts";
import { writeJsonIfChanged } from "../../lib/json.ts";
import { readManifest, sortedManifest, type Manifest } from "../../lib/manifest.ts";
import { validateCheckbookGrants } from "../../../schema/checkbook-grants.ts";
import { buildGrantRowsFile, grantRowsText, takeGrantRows } from "./grant-rows.ts";
import { buildLedgerFile, ledgerText, takeLedgerYears } from "./ledger.ts";
import type { FetchContext } from "../../lib/fetch/index.ts";
import { stampReceipts } from "../../lib/receipt-stamp.ts";

export const REPO_ROOT = join(import.meta.dirname, "..", "..", "..");

/**
 * A place's config, as far as its receipts need it: its id (a city's place id or a state's FIPS
 * code) and the short code its raw manifest is labeled with ("checkbooks-sf").
 */
export type CheckbookPlace =
  | { readonly placeId: string; readonly code: string }
  | { readonly fips: string; readonly st: string };

const idOf = (place: CheckbookPlace): string => ("placeId" in place ? place.placeId : place.fips);
const codeOf = (place: CheckbookPlace): string => ("code" in place ? place.code : place.st);

/** data/raw-manifests/checkbooks/<id>.json */
export const checkbookManifestPath = (place: CheckbookPlace): string =>
  join(REPO_ROOT, "data", "raw-manifests", "checkbooks", `${idOf(place)}.json`);

export function runOptions(
  place: CheckbookPlace,
  argv: readonly string[] = process.argv,
): FetchContext {
  const manifest = readManifest(checkbookManifestPath(place), `checkbooks-${codeOf(place)}`);
  return {
    repoRoot: REPO_ROOT,
    manifest,
    today: new Date().toISOString().slice(0, 10),
    offline: argv.includes("--offline"),
    log: (line) => console.log(line),
  };
}

/** Save the raw-file manifest now (sorted, and only if it changed), e.g. after each download. */
export const saveManifest = (place: CheckbookPlace, manifest: Manifest): Promise<boolean> =>
  writeJsonIfChanged(checkbookManifestPath(place), sortedManifest(manifest));

/**
 * With --review, print the names held back as unverified top payees, for a person to check and
 * add to the state's reviewed list. Console only: these names are never written to a file.
 */
export function printHeldForReview(
  fiscalYear: number,
  held: readonly { name: string; cents: number }[],
  argv: readonly string[] = process.argv,
): void {
  if (!argv.includes("--review")) return;
  for (const h of held)
    console.log(
      `review FY${fiscalYear}: $${Math.round(h.cents / 100).toLocaleString("en-US")}  ${h.name}`,
    );
}

/**
 * With --rules, prints every year's dollars by category, rule and code, then by agency (console
 * only), to check a place's category mapping and agency names by hand.
 */
export function printRuleTotals(
  years: readonly CheckbookYear[],
  argv: readonly string[] = process.argv,
): void {
  if (!argv.includes("--rules")) return;
  for (const y of years)
    if (Array.isArray(y.byCategory))
      for (const c of y.byCategory)
        for (const s of c.stateCategories)
          console.log(
            `FY${y.fiscalYear}\t${c.category}\t${s.rule}\t${s.code}\t${s.name}\t${s.amount}`,
          );
  for (const y of years)
    for (const a of y.byAgency) console.log(`${y.fiscalYear}\tagency\t${a.name}\t${a.amount}`);
}

/** How the payee ledger was built, when a run knows more than the shared defaults. */
export interface LedgerOptions {
  /** A line for the ledger's notes, e.g. where agency × payee comes from. */
  basisNote?: string;
  /** The source's own listing threshold in dollars, when it has one (Minnesota: $5,000). */
  sourceThreshold?: number;
}

export async function writeOutputs(
  place: CheckbookPlace,
  file: CheckbookFile,
  sources: Source[],
  manifest: Manifest,
  ledgerOptions: LedgerOptions = {},
): Promise<void> {
  // The manifest records what was downloaded, so it is kept even when a check below fails.
  await saveManifest(place, manifest);
  const st = codeOf(place);
  for (const r of file.reconciliation.filter((c) => c.status === "fail"))
    console.error(
      `FAILED ${r.check} FY${r.fiscalYear}: ours ${r.ours}, theirs ${r.theirs}. ${r.note}`,
    );
  const valid = validateCheckbookFile(file, `checkbook ${st}`);
  const sorted = stampReceipts(
    [...sources].sort((a, b) => a.id.localeCompare(b.id)),
    `data/sources/checkbooks/${idOf(place)}.json`,
  );
  const known = new Set(sorted.map((s) => s.id));
  for (const y of valid.years)
    for (const r of Object.values(y.receipts))
      if (r && !known.has(r.sourceId))
        throw new Error(`FY${y.fiscalYear}: unknown source ${r.sourceId}`);
  await writeJsonIfChanged(join(REPO_ROOT, "data", "checkbooks", `${valid.placeId}.json`), valid);
  // The payee ledger beside it: every organization, from the years this run assembled.
  const ledger = buildLedgerFile(valid, takeLedgerYears(), ledgerOptions);
  const checkedLedger = ledger === null ? null : validatePayeeLedger(ledger, `payee ledger ${st}`);
  if (checkedLedger !== null) {
    const checked = checkedLedger;
    const dir = join(REPO_ROOT, "data", "checkbooks", "payees");
    const path = join(dir, `${valid.placeId}.json`);
    const text = ledgerText(checked);
    if (!existsSync(path) || readFileSync(path, "utf8") !== text) {
      mkdirSync(dir, { recursive: true });
      writeFileSync(path, text);
    }
    console.log(
      `Payee ledger: ${checked.payees.length.toLocaleString("en-US")} payees, threshold $${checked.threshold.dollars.toLocaleString("en-US")}, ${checked.agencies.length} agencies × ${checked.agencyYears.length} years, ${(text.length / 1e6).toFixed(2)} MB`,
    );
  }
  // Grant payments by code, agency and payee, named by the ledger just written.
  const grants = buildGrantRowsFile(valid, checkedLedger, takeGrantRows());
  if (grants !== null) {
    const text = grantRowsText(validateCheckbookGrants(grants, `checkbook grants ${st}`));
    const path = join(REPO_ROOT, "data", "checkbooks", "grants", `${valid.placeId}.json`);
    if (!existsSync(path) || readFileSync(path, "utf8") !== text) {
      mkdirSync(join(REPO_ROOT, "data", "checkbooks", "grants"), { recursive: true });
      writeFileSync(path, text);
    }
    console.log(
      `Grant rows: ${grants.years.length} years, ${grants.payees.length.toLocaleString("en-US")} named payees, ${(text.length / 1e6).toFixed(2)} MB`,
    );
  }
  await writeJsonIfChanged(
    join(REPO_ROOT, "data", "sources", "checkbooks", `${idOf(place)}.json`),
    sorted,
  );
}
