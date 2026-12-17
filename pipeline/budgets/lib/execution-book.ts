// A budget book's own total (data/budgets/<placeId>/<cycle>.json, written by the budget pipeline),
// as the second figure a program table's budget is set against: a program breakdown from a
// publisher's dataset must add up to the total the adopted book prints for the same year.
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { validateBudgetCycle } from "../../../schema/budgets.ts";

const DATA = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "data");

/** The adopted spending total a cycle file records for a year, on one basis and scope. */
export function adoptedBookTotal(
  placeId: string,
  cycle: string,
  fiscalYear: number,
  basisKey: string,
  scope: "all_funds" | "general_fund" = "all_funds",
): { amount: number; sourceId: string; where: string } {
  const path = join(DATA, "budgets", placeId, `${cycle}.json`);
  const file = validateBudgetCycle(JSON.parse(readFileSync(path, "utf8")), path);
  const snap = file.snapshots.find(
    (s) => s.fiscalYear === fiscalYear && s.stage === "adopted" && s.role !== "prior_year_restated",
  );
  const total = snap?.totals.find(
    (t) => t.measure === "spending" && t.scope === scope && t.basisKey === basisKey,
  );
  if (snap === undefined || total === undefined)
    throw new Error(`${path}: no adopted ${scope} ${basisKey} total for fiscal ${fiscalYear}`);
  const r = total.value.receipt;
  const doc = file.documents.find((d) => d.id === r.doc);
  if (doc === undefined) throw new Error(`${path}: no document ${r.doc}`);
  return {
    amount: total.value.amount,
    sourceId: doc.sourceId,
    where: `${doc.title}, ${r.pageLabel}, table "${r.table}"${r.row === null ? "" : `, row "${r.row}"`}${r.column === null ? "" : `, column "${r.column}"`} (data/budgets/${placeId}/${cycle}.json)`,
  };
}
